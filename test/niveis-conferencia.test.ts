/**
 * Conferências, testes de antes e recibo (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T2.1b). Sem modelo e sem rede: o Chefe é um roteiro
 * escrito aqui; a pasta e o `npm test` são de verdade. A foto e o diff também, num teste; nos outros, a pasta é comparada aqui, sem git.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fauxAssistantMessage, fauxToolCall, type Context, type FauxContentBlock } from "@earendil-works/pi-ai";
import type { TurnResult } from "../src/agent/loop.js";
import { bashSoLe, Conferencia, impressaoDosComandos } from "../src/conversa/conferencia.js";
import { Conversa, type HostConversa } from "../src/conversa/conversa.js";
import { roteiroEspecialista } from "../src/conversa/demo.js";
import { lerEspecialista, type Especialista } from "../src/conversa/especialistas.js";
import { RegistroConversa } from "../src/conversa/registro.js";
import { novoCtx, type CapacidadesDesktop, type NivelConversa, type TrabalhoSalvo } from "../src/conversa/tipos.js";
import { RepositorioMemoria } from "../src/conversa/trabalho.js";
import { ROOT } from "../src/core/config.js";
import { createSnapshot, diffSnapshot } from "../src/workbench/git-snapshot.js";

const pastas: string[] = [];
const pasta = () => {
  const d = mkdtempSync(join(tmpdir(), "armes-conferencia-"));
  pastas.push(d);
  return d;
};
after(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

async function ate<T>(f: () => T | undefined | null | false, oque: string, ms = 15_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 5))) {
    const v = f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

const turno = (blocos: string | FauxContentBlock[]): TurnResult => ({
  message: fauxAssistantMessage(blocos, { stopReason: Array.isArray(blocos) && blocos.some((b) => b.type === "toolCall") ? "toolUse" : "stop" }),
  usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, costUsd: 0.001 },
});
const grava = (path: string, content: string) => fauxToolCall("write_file", { path, content });
const bash = (command: string) => fauxToolCall("bash", { command });

type Pasta = Map<string, string>;
const fotografar = (dir: string): Pasta =>
  new Map((readdirSync(dir, { recursive: true }) as string[]).filter((f) => !f.startsWith(".") && statSync(join(dir, f)).isFile()).map((f) => [f.replace(/\\/g, "/"), readFileSync(join(dir, f), "utf8")]));
function comparar(antes: Pasta, depois: Pasta): string {
  const linhas = (t: string | undefined, sinal: string) => (t ? t.replace(/\n$/, "").split("\n").map((l) => `${sinal}${l}\n`) : []);
  return [...new Set([...antes.keys(), ...depois.keys()])]
    .filter((f) => antes.get(f) !== depois.get(f))
    .map((f) => {
      const [a, b] = [linhas(antes.get(f), "-"), linhas(depois.get(f), "+")];
      return `diff --git a/${f} b/${f}\n--- ${antes.has(f) ? `a/${f}` : "/dev/null"}\n+++ b/${f}\n@@ -${a.length ? 1 : 0},${a.length} +1,${b.length} @@\n${a.join("")}${b.join("")}`;
    })
    .join("");
}

type Msg = Parameters<HostConversa["mensagem"]>[0];
interface Opcoes {
  roteiro: (agente: string, ctx: Context, n: number) => TurnResult | Promise<TurnResult>;
  modo?: "default" | "acceptEdits" | "plan" | "autonomous";
  nivel?: () => NivelConversa;
  /** nomes dos testes que falham no começo; o "teste" lê esta lista em falhas.txt */
  falhas?: string[];
  testes?: string[];
  semComparar?: boolean;
  semTrabalhos?: boolean;
  /** foto e diff de verdade, com git */
  comGit?: boolean;
  especialistas?: Especialista[];
  desktop?: CapacidadesDesktop;
  askTimeoutMs?: number;
  /** resposta de cada cartão de permissão; undefined = ninguém responde */
  responde?: (m: Msg) => string | undefined;
}

const SEMPRE = "Sempre neste projeto";
const VEZ = "Só desta vez";
const NAO = "Não";

function chat(o: Opcoes) {
  const dir = pasta();
  // a contagem fica fora do projeto, para não entrar no diff
  const conta = join(pasta(), "rodadas.txt");
  const poe = (arq: string, texto: string) => {
    mkdirSync(dirname(join(dir, arq)), { recursive: true });
    writeFileSync(join(dir, arq), texto);
  };
  poe("package.json", JSON.stringify({ type: "module", scripts: { test: "node teste.mjs" } }));
  poe(
    "teste.mjs",
    `import { appendFileSync, readFileSync } from "node:fs";
appendFileSync(${JSON.stringify(conta)}, "x");
const falhas = readFileSync("falhas.txt", "utf8").split("\\n").filter(Boolean);
for (const f of falhas) console.log("✖ " + f + " (" + (Math.random() * 9).toFixed(3) + "ms)");
process.exit(falhas.length ? 1 : 0);
`,
  );
  poe("falhas.txt", (o.falhas ?? []).join("\n"));
  const fotos: Pasta[] = [];
  const repo = new RepositorioMemoria();
  const registro = new RegistroConversa(":memory:");
  const mensagens: Msg[] = [];
  const fechados: [string, string, string | undefined][] = [];
  const m = { chamadas: 0, pedidos: [] as Context[], liberada: undefined as string | undefined };
  let conv: Conversa;
  const host: HostConversa = {
    projeto: "p",
    dir: () => dir,
    nomeChefe: () => "Chefe",
    modoPermissao: () => o.modo ?? "autonomous",
    nivel: o.nivel ?? (() => "medio"),
    conselho: () => false,
    memoria: () => undefined,
    driver: (spec) => ({
      model: spec.agente,
      turn: async (ctx) => {
        if (spec.agente === "principal") {
          m.chamadas++;
          m.pedidos.push({ ...ctx, messages: [...ctx.messages] });
        }
        return o.roteiro(spec.agente, ctx, m.chamadas);
      },
    }),
    especialistas: () => o.especialistas ?? [],
    skills: () => ({ indice: () => [], carregar: () => "" }),
    mcp: () => [],
    snapshot: async (rotulo) => {
      if (!o.comGit) return String(fotos.push(fotografar(dir)) - 1);
      const s = await createSnapshot(dir, rotulo);
      return s.ok ? s.id : undefined;
    },
    diff: async (id) => {
      if (!o.comGit) return comparar(fotos[Number(id)], fotografar(dir));
      const d = await diffSnapshot(dir, id);
      return d.ok ? d.patch : undefined;
    },
    // o npm leva um segundo para subir: só onde o que se testa é a permissão dele
    comandosDeTeste: () => o.testes ?? [o.modo ? "npm test" : "node teste.mjs"],
    ...(o.semComparar ? {} : { compararTestes: true, conferenciaLiberada: (i: string) => m.liberada === i, liberarConferencia: (i: string) => void (m.liberada = i) }),
    ...(o.semTrabalhos ? {} : { trabalhos: repo }),
    ...(o.desktop ? { desktop: o.desktop } : {}),
    ...(o.askTimeoutMs ? { askTimeoutMs: o.askTimeoutMs } : {}),
    registro,
    mensagem: (x) => {
      mensagens.push(x);
      const r = x.ask?.kind === "permission" ? o.responde?.(x) : undefined;
      if (r) setImmediate(() => conv.responder(x.ask!.id, [r], ""));
    },
    fecharCartao: (id, escolha, nota) => fechados.push([id, escolha, nota]),
    evento: () => {},
    custo: () => {},
  };
  conv = new Conversa(host);
  const fim = () => ate(() => !conv.estaOcupada, "fim da execução", 60_000);
  return {
    conv, dir, m, mensagens, fechados, registro, fim, poe, repo,
    falar: async (texto: string, extra: Parameters<Conversa["enviar"]>[1] = {}) => {
      m.chamadas = 0;
      conv.enviar(texto, extra);
      await fim();
    },
    t: () => repo.listar("p")[0],
    cartoes: (kind = "permission") => mensagens.filter((x) => x.ask?.kind === kind).map((x) => x.ask!),
    rodadas: () => (existsSync(conta) ? readFileSync(conta, "utf8").length : 0),
    ultima: () => mensagens.filter((x) => x.from === "ai" && !x.ask).at(-1)!,
    chegou: (n: number) => JSON.stringify(m.pedidos[n]?.messages.at(-1) ?? ""),
  };
}
const item = (c: ReturnType<typeof chat>, s: string) => c.t().recibo!.itens.filter((i) => i.situacao === s);
/** grava e encerra, em toda mensagem */
const simples = (_a: string, _c: Context, n: number) => turno(n === 1 ? [grava(`src/a${Math.random()}.mjs`, "export const x = 1;\n")] : "Feito.");
const especialista = (id: string) => {
  const e = lerEspecialista(join(ROOT, "agentes", `${id}.md`), "armes");
  assert.equal(typeof e, "object", String(e));
  return e as Especialista;
};

// ---------------------------------------------------------------- o cartão dos comandos

test("acceptEdits com teste já quebrado: um cartão com os comandos exatos; “Sempre” não pergunta de novo; a falha antiga vai para o recibo sem voltar ao Chefe", async () => {
  const c = chat({ modo: "acceptEdits", falhas: ["velho"], roteiro: simples, responde: () => SEMPRE });
  await c.falar("faça o x");
  const [cartao, ...outros] = c.cartoes();
  assert.equal(outros.length, 0, "um cartão só, para o começo e o fim");
  assert.match(cartao.q, /^Para conferir o trabalho, posso rodar estes comandos do projeto\? npm test$/);
  assert.match(cartao.texto, /- `npm test`[\s\S]*- test: `node teste\.mjs`/, "mostra o que o script roda");
  assert.deepEqual(cartao.opts, [SEMPRE, VEZ, NAO]);
  assert.equal(c.rodadas(), 2, "uma vez antes e uma depois");
  assert.equal(c.m.chamadas, 2, "a falha antiga não voltou");
  assert.equal(c.t().estado, "concluido");
  assert.equal(c.t().contadores.correcoes, 0);
  assert.deepEqual(c.t().ctx.testesDeAntes, [{ comando: "npm test", situacao: "falhou", assinatura: ["teste: velho"] }]);
  assert.match(item(c, "já falhava antes")[0].detalhe!, /“velho”/);
  assert.match(c.ultima().t, /^Feito\.\n\n[\s\S]*\*\*Já falhava antes:\*\*/);
  assert.doesNotMatch(c.ultima().t, /Ficou em aberto/);
  assert.equal(c.cartoes("limite").length, 0);

  await c.falar("faça o y");
  assert.equal(c.cartoes().length, 1, "o trabalho seguinte não perguntou");
  assert.equal(c.rodadas(), 4);
});

test("“Não”: nada roda, não pergunta de novo no mesmo trabalho e o recibo diz; o trabalho seguinte pergunta", async () => {
  const c = chat({ modo: "acceptEdits", roteiro: simples, responde: () => NAO });
  await c.falar("faça o x");
  assert.equal(c.cartoes().length, 1);
  assert.equal(c.rodadas(), 0);
  assert.deepEqual(c.t().ctx.recusados, ["npm test"]);
  assert.equal(c.t().ctx.testesDeAntes![0].situacao, "nao-rodou");
  assert.match(item(c, "não conferido")[0].detalhe!, /não foi liberado: npm test/);
  assert.equal(c.m.chamadas, 2);
  await c.falar("faça o y");
  assert.equal(c.cartoes().length, 2);
});

test("cinco minutos sem resposta valem como “Não”; Parar com o cartão aberto não vale como resposta", async () => {
  const semResposta = chat({ modo: "acceptEdits", roteiro: simples, askTimeoutMs: 30 });
  await semResposta.falar("faça o x");
  assert.equal(semResposta.cartoes().length, 1);
  assert.deepEqual(semResposta.fechados.map(([, e, n]) => [e, n]), [["Não", "sem resposta a tempo: não rodei"]]);
  assert.equal(semResposta.rodadas(), 0);

  let quer: string | undefined;
  const c = chat({ modo: "acceptEdits", roteiro: (_a, _x, n) => turno(n === 1 ? [grava("src/a.mjs", "1;\n")] : "Feito."), responde: () => quer });
  c.conv.enviar("faça o x");
  await ate(() => c.cartoes().length, "cartão");
  c.conv.parar();
  await c.fim();
  assert.equal(c.t().estado, "parado");
  assert.deepEqual(c.t().ctx.recusados, []);
  assert.equal(c.t().ctx.testesDeAntes, undefined);
  assert.equal(existsSync(join(c.dir, "src/a.mjs")), false, "parado antes de gravar, não grava");
  quer = VEZ;
  c.m.chamadas = 0;
  assert.deepEqual(c.conv.agir(c.t().id, "continuar"), { ok: true });
  await c.fim();
  assert.equal(c.cartoes().length, 2, "ao continuar, pergunta");
  assert.equal(c.t().ctx.testesDeAntes![0].situacao, "passou");
});

test("script de teste mudado pelo agente derruba a liberação, e o cartão diz que mudou; “Só desta vez” vale um trabalho", async () => {
  const outro = JSON.stringify({ type: "module", scripts: { test: "node teste.mjs --outro" } });
  const c = chat({ modo: "acceptEdits", roteiro: (a, x, n) => (/mude o script/.test(JSON.stringify(x.messages.at(-2)) + JSON.stringify(x.messages.at(-1))) && n === 1 ? turno([grava("package.json", outro)]) : simples(a, x, n)), responde: () => SEMPRE });
  await c.falar("mude o script");
  const [antes, depois] = c.cartoes();
  assert.equal(c.cartoes().length, 2);
  assert.doesNotMatch(antes.texto, /mudou durante/);
  assert.match(depois.texto, /test: `node teste\.mjs --outro`[\s\S]*mudou durante o trabalho/);
  assert.equal(c.m.liberada, impressaoDosComandos(c.dir, ["npm test"]), "vale a de agora");

  const vez = chat({ modo: "acceptEdits", roteiro: simples, responde: () => VEZ });
  await vez.falar("faça o x");
  assert.equal(vez.cartoes().length, 1);
  assert.equal(vez.rodadas(), 2, "a mesma resposta vale para o fim");
  assert.equal(vez.m.liberada, undefined);
  await vez.falar("faça o y");
  assert.equal(vez.cartoes().length, 2);
});

test("autonomous: sem cartão; duas gravações no mesmo turno esperam a mesma rodada; só ler não roda nada", async () => {
  const c = chat({ falhas: ["velho"], roteiro: (_a, _x, n) => turno(n === 1 ? [grava("src/a.mjs", "1;\n"), bash("echo 2 > src/b.mjs")] : n === 2 ? [grava("src/c.mjs", "3;\n")] : "Feito.") });
  await c.falar("faça o x");
  assert.equal(c.cartoes().length, 0);
  assert.equal(c.rodadas(), 2);
  assert.equal(c.t().estado, "concluido");
  const le = chat({ roteiro: (_a, _x, n) => turno(n === 1 ? [bash("ls"), fauxToolCall("list_dir", { path: "." })] : "Vi.") });
  await le.falar("olhe");
  assert.equal(le.rodadas(), 0);
  assert.equal(le.ultima().t, "Vi.");
});

test("delegar para quem grava também espera os testes de antes; para quem só lê, não", async () => {
  const delega = (agente: string) => (a: string, _x: Context, n: number) =>
    a !== "principal" ? turno([fauxToolCall("entregar", { estado: "parcial", resumo: "nada", nao_conferido: ["tudo"] })]) : turno(n === 1 ? [fauxToolCall("delegar", { agente, tarefa: "faça a parte dele", pronto_quando: "pronto" })] : "Ok.");
  const constroi = chat({ especialistas: [especialista("implementador")], roteiro: delega("implementador") });
  await constroi.falar("@implementador faça");
  assert.equal(constroi.rodadas(), 1);
  assert.equal(constroi.t().ctx.testesDeAntes!.length, 1);
  const le = chat({ especialistas: [especialista("explorador")], roteiro: delega("explorador") });
  await le.falar("ache");
  assert.equal(le.rodadas(), 0);
});

test("comando de teste com npm publish é negado na hora, sem cartão, e o que sobra roda; no modo plano nada roda nem pergunta", async () => {
  const c = chat({ modo: "acceptEdits", testes: ["npm test && npm publish", "npm test"], roteiro: simples, responde: () => VEZ });
  await c.falar("faça o x");
  assert.equal(c.cartoes().length, 1);
  assert.doesNotMatch(c.cartoes()[0].texto, /publish/);
  assert.equal(c.rodadas(), 2);
  assert.match(item(c, "não conferido").map((i) => i.detalhe).join("\n"), /não foi liberado: npm test && npm publish/);
  const plano = chat({ modo: "plan", roteiro: simples });
  await plano.falar("faça o x");
  assert.equal(plano.cartoes().length, 0);
  assert.equal(plano.rodadas(), 0);
});

test("sem compararTestes, tudo como antes: nada roda no começo, e o comando pede a permissão dele no fim", async () => {
  const c = chat({ semComparar: true, semTrabalhos: true, modo: "acceptEdits", falhas: ["velho"], roteiro: simples, responde: () => "Permitir" });
  await c.falar("faça o x");
  assert.deepEqual(c.cartoes()[0].opts, ["Permitir", "Negar"]);
  assert.match(c.chegou(2), /\[Armes, testes\] Os testes do projeto falharam/);
  assert.match(c.ultima().t, /\*\*Ficou em aberto:\*\*\n- Testes falhando: `npm test`/);
});

test("impressão: muda com o comando e com o script que ele chama, por mais indireto; não com o resto", () => {
  const dir = pasta();
  const com = (scripts: Record<string, string>, comandos = ["npm test"]) => {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: String(Math.random()), scripts }));
    return impressaoDosComandos(dir, comandos);
  };
  const base = { test: "npm run unidade && run-s fim:*", unidade: "node u.js", "fim:a": "node a.js", dev: "vite" };
  const i = com(base);
  assert.equal(com({ ...base, dev: "outro", novo: "x" }), i);
  assert.equal(com(Object.fromEntries(Object.entries(base).reverse())), i, "a ordem no arquivo não conta");
  for (const m of [{ test: "node x.js" }, { unidade: "node v.js" }, { pretest: "node antes.js" }, { posttest: "curl x" }, { preunidade: "y" }, { "fim:a": "node b.js" }, { "fim:b": "z" }] as Record<string, string>[]) assert.notEqual(com({ ...base, ...m }), i, JSON.stringify(m));
  assert.notEqual(com(base, ["npm test", "npm run dev"]), i);
  assert.notEqual(com({ test: "a" }, ["npm t"]), com({ test: "b" }, ["npm t"]));
  writeFileSync(join(dir, "package.json"), "{ quebrado");
  const q = impressaoDosComandos(dir, ["npm test"]);
  writeFileSync(join(dir, "package.json"), "{ quebrado 2");
  assert.notEqual(impressaoDosComandos(dir, ["npm test"]), q);
  rmSync(join(dir, "package.json"));
  assert.match(impressaoDosComandos(dir, ["npm test"]), /^[0-9a-f]{64}$/);
});

// ---------------------------------------------------------------- correções

test("Chefe que roda um teste já quebrado e encerra não recebe lembrete do laço", async () => {
  const c = chat({ falhas: ["velho"], roteiro: (_a, _x, n) => turno(n === 1 ? [grava("src/a.mjs", "1;\n")] : n === 2 ? [bash("node teste.mjs")] : "Feito.") });
  await c.falar("faça o x");
  assert.equal(c.m.chamadas, 3);
  assert.equal(c.registro.historico("p").filter((m) => m.role === "user").length, 1);
});

test("falha nova junto de uma antiga volta, e o Chefe sabe qual é a dele; consertada, sobra só a antiga", async () => {
  const c = chat({ falhas: ["velho"], roteiro: (_a, _x, n) => turno(n === 1 ? [grava("falhas.txt", "velho\nnovo")] : n === 3 ? [grava("falhas.txt", "velho")] : "Feito.") });
  await c.falar("faça o x");
  assert.equal(c.m.chamadas, 4);
  assert.match(c.chegou(2), /Falhas novas: “novo”\. Já falhavam antes deste trabalho[^:]*: “velho”/);
  assert.equal(c.t().contadores.correcoes, 1);
  assert.equal(c.t().estado, "concluido");
  assert.equal(item(c, "não concluído").length, 0);
});

test("falha antiga num comando não esconde a nova do comando seguinte", async () => {
  const c = chat({ testes: ["echo '✖ tipo velho'; exit 1", "node teste.mjs"], roteiro: (_a, _x, n) => turno(n === 1 ? [grava("falhas.txt", "novo")] : "Feito.") });
  await c.falar("faça o x");
  assert.match(c.chegou(2), /falharam \(`node teste\.mjs`\)/);
  assert.equal(item(c, "já falhava antes").length, 1);
  assert.equal(item(c, "não concluído").length, 1);
});

test("mesma falha duas vezes encerra antes da cota, com o cartão; Continuar dá outra chance", async () => {
  const c = chat({ roteiro: (_a, _x, n) => turno(n === 1 ? [grava("falhas.txt", "novo")] : "Feito.") });
  await c.falar("faça o x");
  assert.equal(c.m.chamadas, 3, "voltou uma vez, embora o Médio dê duas");
  assert.equal(c.t().contadores.correcoes, 1);
  assert.equal(c.t().limite, "correcoes");
  assert.equal(c.t().estado, "esperando_resposta");
  const cartao = c.cartoes("limite")[0];
  assert.equal(cartao.limite!.uso, "1 de 2");
  assert.match(cartao.texto, /depois de 1 tentativa de conserto/);
  c.conv.responder(cartao.id, ["Continuar"], "");
  await c.fim();
  assert.equal(c.t().contadores.correcoes, 2, "a contagem da mesma falha recomeçou");
});

test("falha sem resultado de antes volta ao Chefe com o aviso, e o recibo diz que não sabe; sem teste nenhum antes, ela é nova", async () => {
  const rodar = async (antes: string[]) => {
    let testes = antes;
    const c = chat({ falhas: ["quem sabe"], roteiro: (_a, _x, n) => turno(n === 1 ? [grava("src/a.mjs", "1;\n")] : ((testes = ["node teste.mjs"]), "Feito.")) });
    (c.conv as unknown as { h: HostConversa }).h.comandosDeTeste = () => testes;
    await c.falar("faça o x");
    return c;
  };
  const c = await rodar([`node -e ""`]);
  assert.match(c.chegou(2), /Não sei se isto já falhava antes/);
  assert.match(item(c, "não concluído")[0].detalhe!, /Não sei se já falhava antes/);
  // o package.json nasce no trabalho: antes dele não havia o que rodar, e a falha só pode ser daqui
  const d = await rodar([]);
  assert.deepEqual(d.t().ctx.testesDeAntes, []);
  assert.match(d.chegou(2), /quem sabe/);
  assert.doesNotMatch(d.chegou(2) + JSON.stringify(d.t().recibo), /Não sei se/);
  assert.equal(d.t().recibo!.estado, "nao_concluido");
});

test("segredo que continua dá exatamente três disparos de portão, em qualquer nível, sem gastar correção, e nunca sai concluído", async () => {
  const chave = "sk-or-v1-" + "1234567890abcdef".repeat(2);
  for (const nivel of ["baixo", "medio", "alto"] as const) {
    const c = chat({ nivel: () => nivel, roteiro: (_a, _x, n) => turno(n === 1 ? [grava("src/env.ts", `export const KEY = "${chave}";\n`)] : "Pronto.") });
    await c.falar("configure a chave");
    assert.equal(c.registro.arvore("p", 5)[0].disparos.filter((d) => d.startsWith("portão")).length, 3, nivel);
    assert.equal(c.t().contadores.correcoes, 0);
    assert.equal(c.t().estado, "nao_concluido");
    assert.match(c.ultima().t, /\*\*Não concluído\.\*\*[\s\S]*senha ou chave ficou escrita/);
    assert.ok(!c.ultima().t.includes(chave));
  }
});

// ---------------------------------------------------------------- recibo e nível do trabalho

test("gravação por bash aparece no diff: conta no recibo e dispara os testes", async () => {
  const c = chat({ comGit: true, roteiro: (_a, _x, n) => turno(n === 1 ? [bash("mkdir -p src && echo 'export const x = 1;' > src/a.mjs")] : "Feito.") });
  await c.falar("faça o x");
  assert.equal(c.t().recibo!.arquivos, 1);
  assert.equal(c.rodadas(), 2);
  assert.equal(item(c, "conferido por comando").length, 1);
  assert.equal(c.ultima().t, "Feito.", "sem nada em aberto, o recibo fica só no campo dele");
});

test("área sensível: no Baixo e no Médio o recibo diz que ninguém revisou, e por quê", async () => {
  const c = chat({ nivel: () => "baixo", roteiro: (_a, _x, n) => turno(n === 1 ? [grava("src/login.ts", "export function login(password: string) { return checkPassword(password); }\n")] : "Feito.") });
  await c.falar("faça o login");
  assert.match(item(c, "não revisado")[0].texto, /mexe em login/);
  assert.match(c.ultima().t, /mexe em login/);
});

test("quem decide a revisão é o nível do trabalho, e não o do projeto", async () => {
  const chamados: string[] = [];
  const roteiro = (a: string, x: Context, n: number) => {
    chamados.push(a);
    return a === "revisor-codigo" ? turno([fauxToolCall("entregar", { estado: "parcial", resumo: "nenhum defeito", nao_conferido: ["tudo"] })]) : simples(a, x, n);
  };
  const c = chat({ nivel: () => "forte", especialistas: [especialista("revisor-codigo")], roteiro });
  await c.falar("faça o x", { nivel: "baixo", soNesta: true });
  assert.ok(!chamados.includes("revisor-codigo"));
  const d = chat({ nivel: () => "economica", especialistas: [especialista("revisor-codigo")], roteiro });
  await d.falar("faça o x", { nivel: "alto", soNesta: true });
  assert.ok(chamados.includes("revisor-codigo"));
});

test("pergunta no meio: sem recibo ainda, e o que ficou em aberto é dito; parado: o recibo vai no campo dele", async () => {
  const c = chat({ falhas: [], roteiro: (_a, _x, n) => turno(n === 1 ? [grava("falhas.txt", "novo")] : [fauxToolCall("perguntar", { pergunta: "A ou B?", opcoes: ["A", "B"], recomendada: "A" })]) });
  await c.falar("faça o x");
  assert.equal(c.t().recibo, undefined);
  assert.match(c.ultima().t, /Testes falhando: `node teste\.mjs`/);

  const p = chat({ roteiro: (_a, _x, n) => (n === 1 ? turno([grava("src/a.mjs", "1;\n")]) : (p.conv.parar(), turno("tarde"))) });
  await p.falar("faça o x");
  assert.match(p.ultima().t, /^O que já foi gravado continua na pasta\./);
  assert.equal(p.ultima().recibo!.estado, "parado");
  assert.deepEqual(item(p, "não conferido")[0], { texto: "Os testes do projeto não rodaram", situacao: "não conferido" }, "que parou, o estado já diz");
});

test("tela: só conta a captura do próprio projeto feita depois da última gravação", async () => {
  const desktop = { capturar: async (x: { url: string }) => ({ url: x.url, titulo: "t", alturaTotal: 10, partes: [{ n: 1, png: "iVBORw0KGgo=" }], erros: [] }) } as unknown as CapacidadesDesktop;
  const pagina = grava("index.html", "<h1>Oi</h1>\n");
  const captura = fauxToolCall("capturar_tela", { url: "http://localhost:5173/" });
  const com = async (ordem: FauxContentBlock[], d?: CapacidadesDesktop) => {
    const c = chat({ ...(d ? { desktop: d } : {}), roteiro: (_a, _x, n) => turno(ordem[n - 1] ? [ordem[n - 1]] : "Feito.") });
    await c.falar("faça a página");
    return c;
  };
  assert.equal(item(await com([pagina, captura], desktop), "conferido na tela").length, 1);
  const antes = await com([captura, pagina], desktop);
  assert.equal(item(antes, "conferido na tela").length, 0);
  assert.ok(item(antes, "não conferido").some((i) => i.texto === "Tela não conferida"));
  const sem = await com([pagina]);
  assert.match(item(sem, "não conferido").map((i) => i.detalhe).join(), /Este app não consegue abrir a tela/);
});

// ---------------------------------------------------------------- revisão da T2.1

test("teste que a pessoa quebrou enquanto a pergunta esperava não é cobrado do Chefe como falha dele", async () => {
  const pergunta = [fauxToolCall("perguntar", { pergunta: "A ou B?", opcoes: ["A", "B"], recomendada: "A" })];
  const c = chat({ falhas: ["velho"], roteiro: (_a, _x, n) => turno(n === 1 ? [grava("src/a.mjs", "1;\n")] : n === 2 ? pergunta : n === 3 ? [grava("src/b.mjs", "2;\n")] : "Feito.") });
  await c.falar("faça o x");
  assert.equal(c.t().ctx.testesDeAntes![0].situacao, "falhou");
  c.poe("da-pessoa.txt", "mexi");
  c.conv.responder(c.cartoes("question")[0].id, ["A"], "");
  await c.fim();
  assert.equal(item(c, "já falhava antes").length, 1, "o que já se sabia continua valendo");

  // gravando depois da resposta, a falha volta sem culpar o Chefe
  const e = chat({ roteiro: (_a, _x, n) => turno(n === 1 || n === 3 ? [grava(`src/${n}.mjs`, "1;\n")] : n === 2 ? pergunta : "Feito.") });
  await e.falar("faça o x");
  e.poe("falhas.txt", "da pessoa");
  e.conv.responder(e.cartoes("question")[0].id, ["A"], "");
  await e.fim();
  assert.match(e.chegou(4), /Não sei se isto já falhava antes/);
  assert.match(item(e, "não concluído")[0].detalhe!, /Não sei se já falhava antes/);

  // nada gravado ainda: dá para medir de novo, e aí se sabe
  const f = chat({ roteiro: (_a, _x, n) => turno(n === 1 ? [bash("node -v")] : n === 2 ? pergunta : n === 3 ? [grava("src/a.mjs", "1;\n")] : "Feito.") });
  await f.falar("faça o x");
  f.poe("falhas.txt", "da pessoa");
  f.conv.responder(f.cartoes("question")[0].id, ["A"], "");
  await f.fim();
  assert.equal(f.t().estado, "concluido");
  assert.equal(item(f, "já falhava antes").length, 1);
});

test("bashSoLe: comando de leitura que grava por uma opção ou por dentro de outro não passa por leitura", () => {
  for (const c of ["ls -la | sort", "cat a 2>/dev/null | uniq -c", "git log --oneline -5 && git diff", "grep -o x a", "sort -k2 -t: a", "uniq a", "tree -L 2", "grep -o sort a b", "cat notas-ok.md", "ls | sort\nuniq a\nls b"]) assert.equal(bashSoLe(c), true, c);
  for (const c of ["cat <(touch a)", "ls | sort -o a", "sort -o a b", "sort -uo a b", "sort --output=a b", "uniq a b", "tree -o a", "git diff --output=a", "git log -p --output a", "find . -fls a", "find . -ok rm {} ;", "rg --pre ./x.sh a", "rg --hostname-bin ./x.sh a", "sort --compress-program=./x.sh a"]) assert.equal(bashSoLe(c), false, c);
});

test("teste que grava na pasta não faz a conferência do fim rodar duas vezes", async () => {
  const c = chat({ testes: ["node teste.mjs && echo $RANDOM$RANDOM > cobertura.txt"], roteiro: simples });
  await c.falar("faça o x");
  assert.equal(c.rodadas(), 2, "uma antes e uma no fim");
});

test("prazo estourado: antes da mudança não diz nada; no fim é falha", async () => {
  const h = { dir: () => "", modoPermissao: () => "autonomous", comandosDeTeste: () => ["npm test"], compararTestes: true, evento: () => {}, diff: async () => "diff --git a/a.ts b/a.ts\n+1\n" } as unknown as HostConversa;
  const conf = new Conferencia({ h, workspace: () => ({ execAsync: async () => "[tempo esgotado]" }) } as unknown as ConstructorParameters<typeof Conferencia>[0]);
  const trabalho = { id: "t", ctx: {} } as TrabalhoSalvo;
  const ctx = { ...novoCtx("m", "p-m", "faça"), trabalho };
  const { signal } = new AbortController();
  await conf.testarAntes(ctx, signal);
  assert.deepEqual(trabalho.ctx.testesDeAntes, [{ comando: "npm test", situacao: "nao-rodou", assinatura: [] }]);
  const { falha } = await conf.conferir("s1", ctx, signal);
  assert.match(falha!.texto, /Não sei se isto já falhava antes/);
});

test("demo: especialista cuja primeira área é um arquivo só grava numa pasta dele, ou no próprio arquivo", () => {
  const escreve = (areas: string) => {
    const r = roteiroEspecialista("produto", { systemPrompt: `Áreas de gravação: ${areas}. Gravar fora delas é recusado.`, messages: [{ role: "user", content: "faça", timestamp: 0 }], tools: [{ name: "write_file" }] } as unknown as Context) as FauxContentBlock[];
    return r.flatMap((b) => (b.type === "toolCall" ? [b.arguments.path] : []))[0];
  };
  assert.equal(escreve("`plano/produto.md`, `plano/produto/**`"), "plano/produto/demo-produto.md");
  assert.equal(escreve("`plano/produto.md`"), "plano/produto.md");
  assert.equal(escreve("`src/**`, `package.json`"), "src/demo-produto.md");
});
