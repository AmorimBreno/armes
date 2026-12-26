/**
 * O nível Máximo de ponta a ponta (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seções 5.8 e 5.9, T6.1): plano, crítico, cartão, ok, partes,
 * marcos, conferência, conferente e entrega; e a lista de muitos itens. Sem modelo e sem rede: quando o teste não escreve o turno, quem responde é o roteiro do modo demo. A pasta e o
 * teste do projeto são de verdade; a foto e o diff são comparados aqui, sem git.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fauxAssistantMessage, fauxToolCall, type Context, type FauxContentBlock } from "@earendil-works/pi-ai";
import type { TurnResult } from "../src/agent/loop.js";
import { Conversa, type HostConversa } from "../src/conversa/conversa.js";
import { carregarEspecialistas, type Especialista } from "../src/conversa/especialistas.js";
import { MCP_SO_LE } from "../src/conversa/mcp.js";
import { TABELA_NIVEIS } from "../src/conversa/niveis.js";
import { RegistroConversa } from "../src/conversa/registro.js";
import type { CapacidadesDesktop, McpDoChat, Nivel, SpecDriver } from "../src/conversa/tipos.js";
import { RepositorioMemoria } from "../src/conversa/trabalho.js";
import { ROOT } from "../src/core/config.js";
import type { ExtraToolCtx } from "../src/core/session.js";
import { LimiteMensal } from "../src/tecnicas/limite-mensal.js";

const pastas: string[] = [];
const pasta = () => {
  const d = mkdtempSync(join(tmpdir(), "armes-maximo-"));
  pastas.push(d);
  return d;
};
after(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

async function ate<T>(f: () => T | undefined | null | false, oque: string, ms = 20_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 5))) {
    const v = f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

type Blocos = string | FauxContentBlock[];
const turno = (blocos: Blocos, custo = 0.01): TurnResult => ({
  message: fauxAssistantMessage(blocos, { stopReason: Array.isArray(blocos) && blocos.some((b) => b.type === "toolCall") ? "toolUse" : "stop" }),
  usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, costUsd: custo },
});
const grava = (path: string, content: string) => fauxToolCall("write_file", { path, content });
const bash = (command: string) => fauxToolCall("bash", { command });
const relata = (achados: object[] = []) => [fauxToolCall("relatar_revisao", { estado: "ok", achados, nao_conferido: [] })];
const PERGUNTA = [fauxToolCall("perguntar", { pergunta: "A ou B?", opcoes: ["A", "B"], recomendada: "A" })];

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

const { lista: TODOS } = carregarEspecialistas([{ dir: join(ROOT, "agentes"), origem: "armes" }]);
const so = (...ids: string[]) => TODOS.filter((e) => ids.includes(e.id));

const TIME = ["explorador", "produto", "designer", "implementador", "api", "revisor-codigo", "seguranca", "critico-plano", "conferente"];

type Msg = Parameters<HostConversa["mensagem"]>[0];
interface Opcoes {
  /** turno de cada agente; `undefined` = responde o roteiro do modo demo. `n`: a chamada deste agente, desde o começo do chat */
  roteiro?: (agente: string, ctx: Context, n: number, spec: SpecDriver) => TurnResult | undefined | Promise<TurnResult>;
  nivel?: Nivel;
  /** o teste do projeto falha */
  quebrado?: boolean;
  especialistas?: Especialista[];
  mes?: LimiteMensal;
  desktop?: CapacidadesDesktop;
  mcpChat?: McpDoChat;
  segundo?: HostConversa["segundoRevisor"];
  conselho?: boolean;
  teto?: () => string | undefined;
  /** roda os testes antes da primeira gravação */
  compara?: boolean;
  /** o modo que pergunta antes de rodar `npm` */
  pergunta?: boolean;
  modo?: ReturnType<HostConversa["modoPermissao"]>;
  /** abre de novo o que outro chat deixou */
  antes?: { dir: string; repo: RepositorioMemoria; registro: RegistroConversa; fotos: Pasta[] };
}

function chat(o: Opcoes = {}) {
  const dir = o.antes?.dir ?? pasta();
  const poe = (arq: string, texto: string) => {
    mkdirSync(dirname(join(dir, arq)), { recursive: true });
    writeFileSync(join(dir, arq), texto);
  };
  if (!o.antes) {
    poe("package.json", JSON.stringify({ type: "module", scripts: { test: "node teste.mjs" } }));
    poe("teste.mjs", `import { existsSync } from "node:fs";\nif (existsSync("quebrado.txt")) { console.log("✖ soma"); process.exit(1); }\nconsole.log("✔ soma");\n`);
  }
  const fotos = o.antes?.fotos ?? [];
  const repo = o.antes?.repo ?? new RepositorioMemoria();
  const registro = o.antes?.registro ?? new RegistroConversa(":memory:");
  const mensagens: Msg[] = [];
  const fechados: [string, string][] = [];
  const chamadas: Record<string, Context[]> = {};
  const specs: SpecDriver[] = [];
  const custos: Parameters<HostConversa["custo"]>[0][] = [];
  const m = { nivel: o.nivel ?? ("maximo" as Nivel) };
  const host: HostConversa = {
    projeto: "p",
    dir: () => dir,
    nomeChefe: () => "Chefe",
    modoPermissao: () => o.modo ?? (o.pergunta ? "acceptEdits" : "autonomous"),
    ...(o.pergunta ? { compararTestes: true, conferenciaLiberada: () => false, liberarConferencia: () => {} } : {}),
    ...(o.compara ? { compararTestes: true } : {}),
    nivel: () => m.nivel,
    conselho: () => !!o.conselho,
    memoria: () => undefined,
    driver: (spec) => {
      specs.push(spec);
      return {
        model: spec.modelo ?? spec.agente,
        turn: async (ctx, t) => {
          const n = (chamadas[spec.agente] ??= []).push({ ...ctx, messages: [...ctx.messages], ...(ctx.tools ? { tools: [...ctx.tools] } : {}) });
          const r = (await o.roteiro?.(spec.agente, ctx, n, spec)) ?? turno(spec.roteiro!(ctx) as Blocos);
          if (t.signal?.aborted) throw new Error("abortado");
          if (spec.reservaMes) o.mes?.registrar({ usd: r.usage.costUsd, agente: spec.agente, modelo: "m", projeto: "p", reserva: spec.reservaMes });
          for (const p of r.message.content) if (p.type === "text") t.onDelta?.(p.text);
          return r;
        },
      };
    },
    especialistas: () => o.especialistas ?? so(...TIME),
    skills: () => ({ indice: () => [], carregar: () => "" }),
    mcp: () => [],
    snapshot: async () => String(fotos.push(fotografar(dir)) - 1),
    diff: async (id) => comparar(fotos[Number(id)], fotografar(dir)),
    comandosDeTeste: () => ["node teste.mjs"],
    trabalhos: repo,
    ...(o.mes ? { mes: o.mes } : {}),
    ...(o.desktop ? { desktop: o.desktop } : {}),
    ...(o.mcpChat ? { mcpChat: o.mcpChat } : {}),
    ...(o.teto ? { tetoAtingido: o.teto } : {}),
    ...(o.segundo ? { segundoRevisor: o.segundo } : {}),
    registro,
    mensagem: (x) => void mensagens.push(x),
    fecharCartao: (id, escolha) => void fechados.push([id, escolha]),
    evento: () => {},
    custo: (x) => void custos.push(x),
  };
  const conv = new Conversa(host);
  const fim = () => ate(() => !conv.estaOcupada, "fim da execução", 60_000);
  if (o.quebrado) poe("quebrado.txt", "");
  return {
    conv, dir, m, custos, mensagens, fechados, registro, repo, chamadas, specs, fim, poe, fotos,
    falar: async (texto: string, extra: Parameters<Conversa["enviar"]>[1] = {}) => {
      conv.enviar(texto, extra);
      await fim();
    },
    /** o trabalho mais novo */
    t: () => repo.listar("p")[0],
    antes: () => ({ dir, repo, registro, fotos }),
    ultima: () => mensagens.filter((x) => x.from === "ai" && !x.ask).at(-1)!,
    /** tudo o que o agente leu na chamada `n` (de 1) */
    leu: (agente: string, n: number) => JSON.stringify(chamadas[agente]?.[n - 1]?.messages ?? ""),
    vezes: (agente: string) => chamadas[agente]?.length ?? 0,
    textos: () => mensagens.filter((x) => x.from === "ai").map((x) => x.t).join("\n"),
  };
}
type Chat = ReturnType<typeof chat>;
const itens = (c: Chat, s: string) => c.t().recibo!.itens.filter((i) => i.situacao === s);
const conta = (limite: number) => new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });
/** o Chefe segue estes turnos, e depois só diz “Feito.”; os outros agentes, o que `outros` disser */
const chefe = (turnos: Blocos[], outros: Opcoes["roteiro"] = () => undefined): NonNullable<Opcoes["roteiro"]> => (a, ctx, n, spec) => (a === "principal" ? turno(turnos[n - 1] ?? "Feito.") : outros(a, ctx, n, spec));

const imagem = "iVBORw0KGgo=";
const desktop = { capturar: async (p: { url: string }) => ({ url: p.url, titulo: "t", alturaTotal: 10, partes: [{ n: 1, png: imagem }], erros: [] }) } as unknown as CapacidadesDesktop;
const captura = fauxToolCall("capturar_tela", { url: "http://localhost:3000/" });

// ---------------------------------------------------------------- peças do plano

const parte = (id: string, o: Record<string, unknown> = {}) => ({ id, titulo: `parte ${id}`, autor: "chefe", arquivos: [`src/${id.toLowerCase()}.mjs`], teste: "node --check", depende: [], marco: 1, ...o });
const item = (n: number, comando: string, marco = 1) => ({ comportamento: `faz ${n}`, prova: { tipo: "comando", comando }, marco });
const NO_PLANO = TIME.filter((id) => id !== "critico-plano" && id !== "conferente");
/** Um marco: P1 é do Implementador, P2 é do Chefe. `serve`: quem entra. */
function plano(o: { partes?: object[]; itens?: object[]; marcos?: number; serve?: string[]; muda?: Record<string, unknown> } = {}) {
  const partes = o.partes ?? [parte("P1", { autor: "implementador", interface: "a()" }), parte("P2", { depende: ["P1"] })];
  const serve = o.serve ?? ["implementador"];
  return fauxToolCall("propor_plano", {
    resumo: "uma soma",
    contrato: { itens: o.itens ?? [item(1, "test -f src/p1.mjs"), item(2, "test -f src/p2.mjs"), item(3, "node teste.mjs")], fora: [] },
    marcos: Array.from({ length: o.marcos ?? 1 }, (_, i) => ({ n: i + 1, titulo: `marco ${i + 1}`, funciona: `a parte ${i + 1}` })),
    partes,
    equipe: NO_PLANO.map((id) => ({ id, serve: serve.includes(id), motivo: serve.includes(id) ? "precisa" : "não precisa", ...(serve.includes(id) ? { tarefa: `cuida de ${id}` } : {}) })),
    ...o.muda,
  });
}
const delega = (agente: string, tarefa: string) => fauxToolCall("delegar", { agente, tarefa, contexto: "x", pronto_quando: "o teste passa" });
const entrega = (estado: string, comando?: string) => fauxToolCall("entregar", { estado, resumo: "pronto", evidencias: comando ? [{ comando, resultado: "passou" }] : [] });
/** quem constrói grava o arquivo, confere e entrega, uma volta por chamada */
const constroi = (arquivo: string) => (ctx: Context): TurnResult => {
  const feitas = ctx.messages.filter((m) => m.role === "toolResult").length;
  return turno([[grava(arquivo, "export const x = 1;\n")], [bash(`node --check ${arquivo}`)], [entrega("ok", `node --check ${arquivo}`)]][feitas] ?? "Fim.");
};
const semDefeito = (a: string): TurnResult | undefined => (a === "critico-plano" || a === "revisor-codigo" || a === "seguranca" ? turno(relata()) : undefined);
const minha = (arquivo: string) => [grava(arquivo, "export const y = 1;\n"), bash(`node --check ${arquivo}`)];

const cartao = (c: Chat) => c.mensagens.findLast((x) => x.ask?.kind === "plano" && !x.ask.plano?.aprovacao)!.ask!;
async function responde(c: Chat, escolha: string, texto = "", marcados?: string[]) {
  assert.ok(c.conv.responder(cartao(c).id, escolha ? [escolha] : [], texto, marcados ? { marcados } : undefined));
  await c.fim();
}
/** arquivos que existem fora das pastas de plano, sem os dois do projeto */
const codigo = (c: Chat) => [...fotografar(c.dir).keys()].filter((f) => !/^(plano|artefatos|referencias)\//.test(f) && f !== "package.json" && f !== "teste.mjs").sort();
const resultado = (c: Chat, n: number) => c.leu("principal", n);

// ---------------------------------------------------------------- o caminho do demo

test("demo: plano recusado uma vez, crítico, versão 2, cartão, ok, partes e recibo", async () => {
  const c = chat();
  await c.falar("crie a soma");
  const t = c.t();
  assert.deepEqual([t.estado, t.etapa, t.plano?.versao, t.recibo], ["esperando_plano", "aprovar", 2, undefined]);
  assert.deepEqual(codigo(c), [], "nenhum código antes do ok");
  assert.deepEqual(t.plano!.critica!.respostas.map((r) => r.decisao), ["aceito"]);
  assert.deepEqual(t.plano!.equipe.map((e) => e.id).sort(), [...NO_PLANO].sort(), "todos os instalados, sem quem só o app chama");
  assert.ok(t.plano!.equipe.every((e) => !e.semMotivo));
  assert.equal(c.vezes("critico-plano"), 2, "um crítico só: lê e relata");
  assert.equal(t.contadores.delegacoes, 0, "o crítico não gasta a cota do Chefe");
  assert.ok(!c.leu("critico-plano", 1).includes("Vejo o que já existe"));
  assert.equal(cartao(c).texto.includes("Só um revisor vai ler a mudança"), true);

  await responde(c, "Aprovar");
  const f = c.t();
  assert.equal(f.estado, "concluido", JSON.stringify(f.recibo));
  assert.deepEqual(codigo(c), ["demo/crie-a-soma.mjs", "src/demo/demo-implementador.md"]);
  assert.deepEqual([...f.andamento!.prontas].sort(), ["P1", "P2"]);
  assert.deepEqual(f.plano!.aprovacao!.marcados, ["implementador"]);
  const doCartao = c.mensagens.filter((x) => x.ask?.kind === "plano").at(-1)!;
  assert.deepEqual(doCartao.ask!.plano!.aprovacao!.marcados, ["implementador"], "o cartão mostra quem entrou");
  assert.deepEqual(c.fechados.filter(([id]) => id === doCartao.ask!.id), [[doCartao.ask!.id, "Aprovar"]]);
  assert.ok(c.mensagens.some((x) => x.contrato && /plano que você aprovou/.test(x.t)));
});

test("demo: plano com círculo volta dizendo o círculo; crítico que cai não segura o cartão", async () => {
  const c = chat();
  await c.falar("[demo:plano-ruim] [demo:critico-falha] crie a soma");
  assert.match(resultado(c, 2), /dependência em círculo: P1 → P2 → P1/);
  const p = c.t().plano!;
  assert.equal(c.t().estado, "esperando_plano");
  assert.ok(p.critica?.semCritico, "o cartão diz que ninguém criticou");
  assert.deepEqual(p.critica?.achados, []);
});

test("pergunta simples é só uma resposta: sem plano, sem crítico, concluído e sem itens", async () => {
  const c = chat({ roteiro: chefe(["É assim."]) });
  await c.falar("como funciona a soma?");
  const t = c.t();
  assert.deepEqual([t.estado, t.plano, t.recibo?.itens, c.vezes("principal")], ["concluido", undefined, [], 1]);
});

test("nos outros níveis `propor_plano` diz que não cabe", async () => {
  const c = chat({ nivel: "extra", roteiro: chefe([[plano()], "Oi."]) });
  await c.falar("oi");
  assert.match(resultado(c, 2), /neste nível isso não é preciso/);
  assert.deepEqual([c.t().etapa === "fazer" || c.t().etapa === "entregar", c.t().plano], [true, undefined]);
});

// ---------------------------------------------------------------- antes do ok

test("antes do ok nada passa: arquivo, bash, contrato por fora, quem constrói e o bash de quem lê", async () => {
  const c = chat({
    roteiro: chefe(
      [
        [grava("src/x.mjs", "1"), bash("echo 1 > src/y.mjs"), delega("implementador", "faça"), delega("critico-plano", "critique"), delega("explorador", "leia"), fauxToolCall("contrato", { itens: [item(1, "a"), item(2, "b"), item(3, "c")], fora: [] })],
        [plano({ muda: { resumo: "" } })],
        [grava("src/x.mjs", "1"), grava("plano/nota.md", "x\n"), bash("node -e 1")],
        [plano()],
      ],
      (a, ctx, n) => (a === "explorador" ? turno(n === 1 ? [bash("echo 1 > src/z.mjs")] : [entrega("ok")]) : semDefeito(a)),
    ),
  });
  await c.falar("faça a soma");
  const primeira = resultado(c, 2);
  for (const re of [/nesta etapa você só lê/, /só roda comando que lê/, /só quem lê e o produto/, /quem chama este é o Armes/, /vai dentro de `propor_plano`/]) assert.match(primeira, re);
  assert.match(c.leu("explorador", 2), /só roda comando que lê/);
  assert.match(resultado(c, 4), /só se grava em plano/);
  assert.deepEqual(codigo(c), []);
  assert.ok(existsSync(join(c.dir, "plano/nota.md")));
  const t = c.t();
  assert.deepEqual([t.estado, t.andamento!.leitores, t.contrato, t.ctx.testesDeAntes], ["esperando_plano", 1, undefined, undefined]);
});

test("servidor de fora que altera algo espera o ok, como o bash; o que só lê passa", async () => {
  const feitos: string[] = [];
  const mcp = { tool: { name: "mcp__fora", description: "x", parameters: { type: "object", properties: {} } as never }, run: async (args: Record<string, unknown>, ctx: ExtraToolCtx) => {
    const oque = String(args.oque);
    const a = await ctx.autorizar(args, { action: "allow", reason: oque === "ler" ? MCP_SO_LE : "modo autônomo" });
    if (!a.ok) return a.erro ?? "erro";
    feitos.push(oque);
    return "ok";
  } };
  const usa = (oque: string) => fauxToolCall("mcp__fora", { oque });
  const mcpChat = { listar: () => [], ferramentas: async () => [mcp], fechar: async () => {} } as unknown as McpDoChat;
  const c = await comCartao([], { mcpChat, roteiro: chefe([[usa("ler"), usa("gravar")], [plano()], [usa("depois"), delega("implementador", "P1")], minha("src/p2.mjs")], (a, ctx) => (a === "implementador" ? constroi("src/p1.mjs")(ctx) : semDefeito(a))) });
  assert.deepEqual(feitos, ["ler"]);
  assert.match(resultado(c, 2), /antes do ok do usuário no plano, só rodam ferramentas que leem/);
  await responde(c, "Aprovar");
  assert.deepEqual(feitos, ["ler", "depois"]);
  const extra = chat({ nivel: "extra", mcpChat, roteiro: chefe([[usa("sem contrato")]], semDefeito) });
  await extra.falar("mude lá fora");
  assert.match(resultado(extra, 2), /antes do contrato, só rodam/);
  assert.deepEqual(feitos, ["ler", "depois"]);
});

test("clicar no app pela captura espera o contrato ou o ok, e não acontece no modo planejar; só olhar passa", async () => {
  const sairam: string[] = [];
  const tela = { capturar: async (p: { url: string; passos?: { acao: string }[] }) => (sairam.push(p.passos?.map((x) => x.acao).join("+") ?? "foto"), desktop.capturar(p as never)) } as unknown as CapacidadesDesktop;
  const usa = (...acoes: string[]) => fauxToolCall("capturar_tela", { url: "http://localhost:3000/admin", ...(acoes.length ? { passos: acoes.map((acao) => ({ acao, alvo: "Excluir tudo", texto: "x" })) } : {}) });
  const olha = [usa(), usa("rolar", "recarregar")];

  const maximo = await comCartao([], { desktop: tela, roteiro: chefe([[usa("clicar"), ...olha], [plano()], [usa("clicar"), delega("implementador", "P1")], minha("src/p2.mjs")], (a, ctx) => (a === "implementador" ? constroi("src/p1.mjs")(ctx) : semDefeito(a))) });
  assert.match(resultado(maximo, 2), /antes do ok do usuário no plano, só rodam ferramentas que leem/);
  assert.deepEqual(sairam.splice(0), ["foto", "rolar+recarregar"]);
  await responde(maximo, "Aprovar");
  assert.equal(sairam.splice(0)[0], "clicar", "depois do ok, o mesmo passo roda");

  const contrato = fauxToolCall("contrato", { itens: [1, 2, 3].map((n) => ({ comportamento: `faz ${n}`, prova: { tipo: "comando", comando: "node teste.mjs" } })), fora: [], equipe: [] });
  const extra = chat({ nivel: "extra", desktop: tela, roteiro: chefe([[usa("digitar"), ...olha], [contrato], [usa("digitar")]], semDefeito) });
  await extra.falar("mude pela tela");
  assert.match(resultado(extra, 2), /antes do contrato, só rodam ferramentas que leem/);
  assert.deepEqual(sairam.splice(0, 3), ["foto", "rolar+recarregar", "digitar"]);
  sairam.length = 0;

  const planejar = chat({ nivel: "medio", modo: "plan", desktop: tela, roteiro: chefe([[usa("tecla"), ...olha]], semDefeito) });
  await planejar.falar("olhe o app");
  assert.match(resultado(planejar, 2), /no modo planejar, só rodam ferramentas que leem/);
  assert.deepEqual(sairam, ["foto", "rolar+recarregar"]);
});

test("gravação que escapou das portas aparece no diff: o cartão não abre até o Chefe desfazer", async () => {
  const c: Chat = chat({ roteiro: (a, ctx, n) => (a === "critico-plano" ? (c.poe("src/furo.mjs", "1\n"), turno(relata())) : a === "principal" ? turno(([[plano()], [bash("rm src/furo.mjs")], [plano()]] as Blocos[])[n - 1] ?? "Feito.") : undefined) });
  await c.falar("faça a soma");
  assert.match(resultado(c, 2), /mudança fora das pastas de plano[^]*src\/furo\.mjs/);
  assert.equal(c.mensagens.filter((x) => x.ask?.kind === "plano").length, 1);
  assert.deepEqual([c.t().estado, c.t().plano!.versao, c.vezes("critico-plano")], ["esperando_plano", 2, 1]);
  assert.deepEqual(codigo(c), []);
});

test("quem mudou foi a pessoa: ela responde, o cartão abre e lista o arquivo", async () => {
  const c: Chat = chat({ roteiro: (a, ctx, n) => (a === "critico-plano" ? (c.poe("src/dela.mjs", "1\n"), turno(relata())) : a === "principal" ? turno(([[plano()], PERGUNTA, [plano()]] as Blocos[])[n - 1] ?? "Feito.") : undefined) });
  await c.falar("faça a soma");
  assert.equal(c.t().estado, "esperando_resposta");
  c.conv.responder(c.t().cartao!.id, ["A"], "fui eu");
  await c.fim();
  assert.equal(c.t().estado, "esperando_plano");
  assert.match(cartao(c).texto, /Já mudaram antes do seu ok: src\/dela\.mjs/);
});

test("o Chefe para no meio do planejamento: cobrado uma vez, e o recibo diz que nada foi construído", async () => {
  const c = chat({ roteiro: chefe([[plano({ muda: { resumo: "" } })], "Pronto!", "Pronto!"]) });
  await c.falar("faça a soma");
  assert.equal(c.vezes("principal"), 3);
  assert.match(resultado(c, 3), /O plano ainda não foi para o usuário/);
  assert.equal(c.t().estado, "nao_concluido");
  assert.deepEqual(itens(c, "não concluído").map((i) => i.texto), ["O plano não chegou ao seu ok"]);
});

// ---------------------------------------------------------------- o cartão

const comCartao = async (depois: Blocos[] = [], o: Opcoes = {}, primeiro = plano()) => {
  const c = chat({ roteiro: chefe([[primeiro], ...depois], (a, ctx) => (a === "implementador" ? constroi("src/p1.mjs")(ctx) : semDefeito(a))), ...o });
  await c.falar("faça a soma");
  assert.equal(c.t().estado, "esperando_plano", c.textos());
  return c;
};

test("app fechado com o plano na tela: o cartão volta com o mesmo id, e aprovar sem marcados vale o que estava marcado", async () => {
  const c = await comCartao();
  const id = c.t().cartao!.id;
  const roteiro = chefe([[delega("implementador", "P1")], minha("src/p2.mjs")], (a, ctx) => (a === "implementador" ? constroi("src/p1.mjs")(ctx) : semDefeito(a)));
  const d = chat({ antes: c.antes(), roteiro });
  d.conv.retomar();
  assert.equal(cartao(d).id, id);
  await responde(d, "Aprovar");
  assert.deepEqual([d.t().estado, d.t().plano!.aprovacao!.marcados], ["concluido", ["implementador"]]);
  assert.deepEqual(codigo(d), ["src/p1.mjs", "src/p2.mjs"]);
});

test("app fechado enquanto o crítico lia: Continuar chama o crítico, e o cartão abre sem gastar turno do Chefe", async () => {
  let entrou = false;
  let soltar = () => {};
  const fechou = new Promise<void>((ok) => (soltar = ok));
  const c = chat({ roteiro: chefe([[plano()]], (a) => (a === "critico-plano" ? ((entrou = true), fechou.then(() => turno(relata()))) : undefined)) });
  c.conv.enviar("faça a soma");
  await ate(() => entrou, "crítico");
  const suspensa = c.conv.suspender();
  soltar();
  await suspensa;
  assert.deepEqual([c.t().estado, c.t().etapa, c.t().interrompido], ["parado", "criticar", true]);
  const d = chat({ antes: c.antes(), roteiro: chefe([], semDefeito) });
  d.conv.retomar();
  assert.ok(d.conv.agir(d.t().id, "continuar").ok);
  await d.fim();
  assert.deepEqual([d.t().estado, d.vezes("critico-plano"), d.vezes("principal")], ["esperando_plano", 1, 0]);
});

test("aprovação que não dá deixa o cartão aberto; pedir mudança sem texto e escolha vazia também", async () => {
  const c = await comCartao([[delega("implementador", "P1")], minha("src/p2.mjs")]);
  const aberto = (motivo: RegExp) => {
    assert.match(c.mensagens.at(-1)!.t, motivo);
    assert.deepEqual([c.conv.esperaCartao(cartao(c).id), c.t().estado, c.t().etapa], [true, "esperando_plano", "aprovar"]);
  };
  await responde(c, "Aprovar", "", ["fantasma"]);
  aberto(/não estão neste plano: fantasma/);
  await responde(c, "Pedir mudança");
  aberto(/escreva o que mudar no plano/);
  await responde(c, "");
  aberto(/escolha Aprovar, Pedir mudança, Parar/);
  await responde(c, "Aprovar");
  assert.equal(c.t().estado, "concluido");
});

test("especialista que ficou indisponível com o cartão aberto: aprovar com ele é recusado, e sem ele a parte vai para o Chefe", async () => {
  const lista = so(...TIME);
  const c = await comCartao([[delega("implementador", "P1")], [...minha("src/p1.mjs"), ...minha("src/p2.mjs")]], { especialistas: lista });
  lista.splice(lista.findIndex((e) => e.id === "implementador"), 1);
  await responde(c, "Aprovar");
  assert.match(c.mensagens.at(-1)!.t, /implementador não está mais instalado/);
  assert.ok(c.conv.esperaCartao(cartao(c).id));
  await responde(c, "Aprovar", "", []);
  assert.deepEqual([c.t().estado, c.t().plano!.partes.map((p) => p.autor)], ["concluido", ["chefe", "chefe"]]);
});

test("desmarcado não é chamado, mesmo que o Chefe insista; o recado do ok chega a ele", async () => {
  const c = await comCartao([[delega("implementador", "P1")], [delega("implementador", "P1 de novo")], [...minha("src/p1.mjs"), ...minha("src/p2.mjs")]]);
  await responde(c, "Aprovar", "sem firula", []);
  assert.match(resultado(c, 2), /Ele tirou implementador/);
  assert.match(resultado(c, 2), /Recado do usuário ao aprovar: sem firula/);
  assert.match(resultado(c, 4), /não marcou Implementador[^]*não marcou Implementador/);
  assert.deepEqual([c.vezes("implementador"), c.t().estado], [0, "concluido"]);
});

test("pedir mudança: o texto chega ao Chefe e ao crítico, que lê de novo, e abre outro cartão", async () => {
  const c = await comCartao([[plano({ serve: ["implementador", "api"] })]]);
  const velho = cartao(c).id;
  await responde(c, "Pedir mudança", "quero em centavos");
  assert.match(resultado(c, 2), /quero em centavos/);
  assert.match(c.leu("critico-plano", 2), /quero em centavos/);
  assert.notEqual(cartao(c).id, velho);
  assert.deepEqual([c.t().estado, c.t().plano!.versao], ["esperando_plano", 2]);
  assert.deepEqual(c.fechados, [[velho, "Pedir mudança"]]);
});

test("Parar no cartão: parado, fechado e com Continuar, que abre o plano de novo; sem saldo, aprovar espera", async () => {
  let usado = 0;
  const mes = new LimiteMensal(":memory:", { limite: () => 100 - usado, simulado: () => false });
  const c = await comCartao([], { mes });
  await responde(c, "Parar");
  assert.deepEqual([c.t().estado, c.t().etapa, c.conv.esperaCartao(c.fechados[0][0])], ["parado", "aprovar", false]);
  assert.ok(c.conv.agir(c.t().id, "continuar").ok);
  await c.fim();
  assert.equal(c.t().estado, "esperando_plano");
  assert.equal(c.vezes("principal"), 1, "o Chefe não gastou turno para abrir o cartão");
  usado = 100;
  await responde(c, "Aprovar");
  assert.match(c.mensagens.at(-1)!.t, /Não deu para fazer isso agora/);
  assert.deepEqual([c.t().estado, c.conv.esperaCartao(cartao(c).id)], ["esperando_plano", true]);
});

test("Terminar mais simples antes do ok é parar", async () => {
  const c: Chat = chat({ roteiro: (a, _ctx, n) => (a === "principal" ? (n === 2 && assert.ok(c.conv.agir(c.t().id, "simplificar").ok), turno(n === 1 ? [plano({ muda: { resumo: "" } })] : [plano()])) : semDefeito(a)) });
  await c.falar("faça a soma");
  assert.deepEqual([c.t().estado, c.t().simplificar, c.vezes("critico-plano")], ["parado", undefined, 0]);
});

test("aprovar enquanto a execução do plano ainda fecha: o ok não se perde", async () => {
  const c = chat({ roteiro: chefe([[plano()], [delega("implementador", "P1")], minha("src/p2.mjs")], (a, ctx) => (a === "implementador" ? constroi("src/p1.mjs")(ctx) : semDefeito(a))) });
  const guardar = c.mensagens.push.bind(c.mensagens);
  let ocupada: boolean | undefined;
  c.mensagens.push = (...ms) => {
    if (ms[0].ask?.plano && ocupada === undefined) queueMicrotask(() => ((ocupada = c.conv.estaOcupada), c.conv.responder(ms[0].ask!.id, ["Aprovar"], "")));
    return guardar(...ms);
  };
  await c.falar("faça a soma");
  await c.fim();
  assert.deepEqual([ocupada, c.t().estado, codigo(c)], [true, "concluido", ["src/p1.mjs", "src/p2.mjs"]]);
});

// ---------------------------------------------------------------- construir

test("desenhar vem antes de construir, e os testes de antes rodam antes da primeira gravação", async () => {
  const c = await comCartao(
    [[delega("implementador", "P1"), delega("designer", "desenhe")], [delega("implementador", "P1")], minha("src/p2.mjs")],
    { roteiro: chefe([[plano({ serve: ["implementador", "designer"] })], [delega("implementador", "P1"), delega("designer", "desenhe")], [delega("implementador", "P1")], minha("src/p2.mjs")], (a, ctx) => (a === "implementador" ? constroi("src/p1.mjs")(ctx) : a === "designer" ? constroi("artefatos/tela.mjs")(ctx) : semDefeito(a))), compara: true },
  );
  await responde(c, "Aprovar");
  assert.match(resultado(c, 3), /entra depois que os desenhos forem entregues/);
  assert.deepEqual([c.t().estado, c.t().andamento!.desenhos], ["concluido", ["designer"]]);
  assert.equal(c.t().ctx.testesDeAntes?.[0].situacao, "passou", "o que está em plano/ não conta como código gravado");
});

test("dependência: P2 do Implementador espera a P1 do Chefe, que fica pronta quando ele grava e confere", async () => {
  const p = plano({ partes: [parte("P1", { interface: "a()" }), parte("P2", { autor: "implementador", depende: ["P1"] })] });
  const c = await comCartao([], { roteiro: chefe([[p], [delega("implementador", "P2")], [grava("src/p1.mjs", "export {};\n")], [delega("implementador", "P2")], [bash("node --check src/p1.mjs")], [delega("implementador", "P2")]], (a, ctx) => (a === "implementador" ? constroi("src/p2.mjs")(ctx) : semDefeito(a))) });
  await responde(c, "Aprovar");
  assert.match(resultado(c, 3), /P2 depende de P1/);
  assert.match(resultado(c, 5).slice(resultado(c, 4).length - 200), /P2 depende de P1/, "gravou e não conferiu");
  assert.deepEqual([c.t().estado, c.t().andamento!.prontas], ["concluido", ["P1", "P2"]]);
});

test("parte que falha: o autor corrige, vai ao modelo pesado e, na terceira, é do Chefe; nada disso desliga o especialista antes", async () => {
  const c = await comCartao([], {
    roteiro: chefe([[plano()], [delega("implementador", "P1")], [delega("implementador", "P1")], [delega("implementador", "P1")], [delega("implementador", "P1")], [...minha("src/p1.mjs"), ...minha("src/p2.mjs")]], (a) => (a === "implementador" ? turno("desisto") : semDefeito(a))),
  });
  await responde(c, "Aprovar");
  const dele = c.specs.filter((s) => s.agente === "implementador" && s.tier === "heavy");
  assert.equal(c.vezes("implementador"), 3);
  assert.ok(dele.length >= 1, "a terceira foi no pesado");
  assert.equal(c.specs.filter((s) => s.agente === "implementador" && s.tier === "medium").length > 0, true);
  assert.match(resultado(c, 6), /P1 já falhou três vezes: agora faça você mesmo/);
  assert.ok(!c.textos().includes("foi desligado"));
  assert.deepEqual([c.t().estado, c.t().andamento!.falhas], ["concluido", ["P1", "P1", "P1"]]);
});

test("quem foi desligado depois do ok não prende o plano: não se espera o desenho, e a parte dele é do Chefe", async () => {
  const falha = async (c: Chat, id: string) => {
    // duas falhas nesta conversa, antes de o plano precisar dele
    c.conv.responder(cartao(c).id, ["Aprovar"], "");
    (c.conv as unknown as { equipe: { desligados: Set<string> } }).equipe.desligados.add(id);
    await c.fim();
  };
  const d = await comCartao([], { roteiro: chefe([[plano({ serve: ["implementador", "designer"] })], [delega("designer", "desenhe")], [delega("implementador", "P1")], minha("src/p2.mjs")], (a, ctx) => (a === "implementador" ? constroi("src/p1.mjs")(ctx) : semDefeito(a))) });
  await falha(d, "designer");
  assert.match(resultado(d, 3), /Designer está indisponível[^]*não espere o desenho dele[^]*etapa: construir/);
  assert.deepEqual([d.t().estado, d.vezes("designer")], ["concluido", 0]);
  const a = await comCartao([], { roteiro: chefe([[plano()], [delega("implementador", "P1")], minha("src/p1.mjs"), minha("src/p2.mjs")], semDefeito) });
  await falha(a, "implementador");
  assert.match(resultado(a, 3), /Implementador está indisponível[^]*agora é seu[^]*quem: você/);
  assert.deepEqual([a.t().estado, a.t().andamento!.prontas, a.vezes("implementador")], ["concluido", ["P1", "P2"], 0]);
});

test("arquivo fora do plano: o Chefe grava, e o recibo conta", async () => {
  const c = await comCartao([[delega("implementador", "P1")], [...minha("src/p2.mjs"), ...minha("src/extra.mjs")]]);
  await responde(c, "Aprovar");
  const fora = itens(c, "não conferido").find((i) => /não estava no plano/.test(i.texto));
  assert.match(fora!.detalhe!, /src\/extra\.mjs/);
  assert.equal(c.t().estado, "concluido");
});

test("o Chefe encerra com parte faltando: cobrado uma vez; insistiu, fica parado com Continuar e o recibo diz o que falta", async () => {
  const c = await comCartao([[delega("implementador", "P1")], "Pronto!", "Pronto!", minha("src/p2.mjs")]);
  await responde(c, "Aprovar");
  assert.match(resultado(c, 4), /falta entregar P2/);
  assert.equal(c.t().estado, "parado");
  assert.match(JSON.stringify(itens(c, "não concluído")), /A etapa 1 do plano não ficou pronta[^]*parte P2/);
  assert.ok(c.conv.agir(c.t().id, "continuar").ok);
  await c.fim();
  assert.deepEqual([c.t().estado, c.t().andamento!.prontas], ["concluido", ["P1", "P2"]]);
});

// ---------------------------------------------------------------- marcos

const DOIS = plano({
  marcos: 2,
  serve: [],
  partes: [parte("P1"), parte("P2", { marco: 2 })],
  itens: [item(1, "test -f src/p1.mjs"), item(2, "node teste.mjs"), item(3, "test -f src/p2.mjs", 2)],
});

test("dois marcos: a prova do segundo não roda no primeiro, cada um é revisado, e o segundo revisor vê só o que mudou nele", async () => {
  const c = await comCartao([[grava("src/p2.mjs", "1")], minha("src/p1.mjs"), "Etapa 1.", minha("src/p2.mjs"), "Tudo."], {}, DOIS);
  await responde(c, "Aprovar");
  assert.match(resultado(c, 3), /é da parte P2, do marco 2, que ainda não abriu/);
  assert.doesNotMatch(c.chamadas.principal.map((_, i) => resultado(c, i + 1)).join(), /ainda não funciona/);
  const t = c.t();
  assert.deepEqual([t.estado, t.andamento!.marco, t.contadores.correcoes], ["concluido", 2, 0]);
  assert.deepEqual(t.contrato!.itens.map((i) => i.situacao), ["conferido por comando", "conferido por comando", "conferido por comando"]);
  assert.match(c.textos(), /Etapa 1 de 2 pronta: marco 1\. Já funciona: a parte 1\. Sigo para a próxima/);
  assert.equal(c.vezes("revisor-codigo"), 2);
  assert.match(c.leu("revisor-codigo", 1), /src\/p1\.mjs/);
  assert.match(c.leu("revisor-codigo", 1), /é do marco 2/);
  const segundo = c.leu("revisor-codigo", 2);
  assert.ok(segundo.includes("diff --git a/src/p2.mjs") && !segundo.includes("diff --git a/src/p1.mjs"));
});

test("limite do mês entre dois marcos: para com o primeiro pronto, e Continuar segue no segundo", async () => {
  let limite = 100;
  const mes = new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });
  const c: Chat = await comCartao([], {
    mes,
    roteiro: chefe([[DOIS], minha("src/p1.mjs"), "Etapa 1.", minha("src/p2.mjs")], (a) => {
      if (a === "revisor-codigo") limite = 0.001;
      return semDefeito(a);
    }),
  });
  await responde(c, "Aprovar");
  let t = c.t();
  assert.deepEqual([t.estado, t.limite, t.etapa, t.andamento!.marco], ["esperando_limite", "mes", "construir", 2]);
  assert.equal(t.contrato!.itens[0].situacao, "conferido por comando");
  assert.match(JSON.stringify(t.recibo!.itens), /A etapa 2 do plano não ficou pronta/);
  limite = 100;
  assert.ok(c.conv.agir(t.id, "continuar").ok);
  await c.fim();
  t = c.t();
  assert.deepEqual([t.estado, t.andamento!.marco, codigo(c)], ["concluido", 2, ["src/p1.mjs", "src/p2.mjs"]]);
});

test("o saldo do mês não cobre a revisão, com o gasto ainda abaixo do limite: o marco não fecha sem ela, e com saldo é lido", async () => {
  let limite = 100;
  const mes = new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });
  const c: Chat = await comCartao([], {
    mes,
    roteiro: (a, _ctx, n) => {
      if (a === "principal") return turno(([[DOIS], minha("src/p1.mjs"), "Etapa 1.", minha("src/p2.mjs")] as Blocos[])[n - 1] ?? "Feito.", n < 4 ? 0.3 : 0.01);
      if (a !== "revisor-codigo" || n > 1) return semDefeito(a);
      // sobra dinheiro, mas não para outro turno dele
      limite = mes.uso().gastoUsd + 0.8;
      return turno([abre("src/p1.mjs")], 0.3);
    },
  });
  await responde(c, "Aprovar");
  assert.ok(mes.uso().restanteUsd > 0.1 && !mes.uso().atingido, "o caso é o do limite ainda não atingido");
  assert.deepEqual([c.t().estado, c.t().limite, c.t().andamento!.marco], ["esperando_limite", "mes", 1]);
  limite = 100;
  assert.ok(c.conv.agir(c.t().id, "continuar").ok);
  await c.fim();
  assert.equal(c.t().andamento!.marco, 2);
  assert.ok(c.t().revisoes.some((r) => r.foco === "tudo" && r.estado === "ok"), "o primeiro marco foi lido");
});

test("quem só tem parte no marco seguinte não é chamado neste, nem para ajudar", async () => {
  const p = plano({ marcos: 2, serve: ["api"], partes: [parte("P1"), parte("P2", { autor: "api", marco: 2, arquivos: ["src/api/x.mjs"] })], itens: [item(1, "test -d src"), item(2, "node teste.mjs"), item(3, "test -d src", 2)] });
  const c = await comCartao([], { roteiro: chefe([[p], [delega("api", "faça já a rota")], minha("src/p1.mjs")], (a, ctx) => (a === "api" ? constroi("src/api/x.mjs")(ctx) : semDefeito(a))) });
  await responde(c, "Aprovar");
  assert.match(resultado(c, 3), /API só tem a parte P2, do marco 2, e este é o marco 1/);
  assert.deepEqual([c.vezes("api"), codigo(c)], [0, ["src/p1.mjs"]]);
});

test("Terminar mais simples no meio de construir fecha o marco atual e não abre outro", async () => {
  const c: Chat = await comCartao([], { roteiro: chefe([[DOIS], minha("src/p1.mjs"), "Etapa 1."], semDefeito) });
  c.conv.responder(cartao(c).id, ["Aprovar"], "");
  assert.ok(c.conv.agir(c.t().id, "simplificar").ok);
  await c.fim();
  const t = c.t();
  assert.deepEqual([t.estado, t.andamento!.marco, c.vezes("revisor-codigo")], ["concluido", 1, 0]);
  assert.match(JSON.stringify(itens(c, "não conferido")), /A etapa 2 do plano não começou/);
});

test("defeito grave recusado pelo Chefe não abre o marco seguinte", async () => {
  const grave = { gravidade: "grave", confianca: "alta", arquivo: "src/p1.mjs", linha: 1, problema: "o total sai errado", como_reproduzir: "some 1 e 2" };
  const c = await comCartao([], {
    roteiro: chefe([[DOIS], minha("src/p1.mjs"), "Etapa 1.", [fauxToolCall("responder_revisao", { respostas: [{ id: "A1", decisao: "recusado", motivo: "não é" }] })]], (a) => (a === "revisor-codigo" ? turno(relata([grave])) : semDefeito(a))),
  });
  await responde(c, "Aprovar");
  assert.equal(c.t().andamento!.marco, 1);
  assert.notEqual(c.t().estado, "concluido");
  assert.ok(!existsSync(join(c.dir, "src/p2.mjs")));
});

test("subiu do Extra: o que já estava feito não segura o cartão", async () => {
  const combinado = fauxToolCall("contrato", { itens: [item(1, "test -f src/velho.mjs"), item(2, "node teste.mjs"), item(3, "test -d src")], fora: [] });
  const c = chat({ nivel: "extra", roteiro: chefe([[combinado], [grava("src/velho.mjs", "1\n"), grava("quebrado.txt", "x")], "Pronto."], semDefeito) });
  await c.falar("faça a soma");
  assert.equal(c.t().estado, "esperando_resposta", c.textos());
  // o app fecha e abre entre o cartão de limite e o botão
  const d = chat({ antes: c.antes(), nivel: "extra", roteiro: chefe([[plano()]], semDefeito) });
  d.conv.retomar();
  assert.ok(d.conv.agir(c.t().id, "subir-nivel").ok);
  await d.fim();
  assert.deepEqual([d.t().nivel, d.t().estado], ["maximo", "esperando_plano"], d.textos());
});

// ---------------------------------------------------------------- conferir, corrigir, entregar

const GRAVE = { gravidade: "grave", confianca: "alta", arquivo: "src/p1.mjs", linha: 1, problema: "o total sai errado", como_reproduzir: "some 1 e 2" };
const recusa = (id = "A1") => [fauxToolCall("responder_revisao", { respostas: [{ id, decisao: "recusado", motivo: "o pedido não fala disso" }] })];
const abre = (path: string) => fauxToolCall("read_file", { path });
const decide = (vale: boolean, motivo: string, id = "A1") => fauxToolCall("decidir_achado", { id, vale, motivo });
const UM = plano({ serve: [], partes: [parte("P1")], itens: [item(1, "test -f src/p1.mjs"), item(2, "node teste.mjs"), item(3, "test -d src")] });
/** o revisor acha o grave na primeira leitura; depois, `relido` */
const conferindo = (conferente: (n: number) => Blocos, relido: object[] = []): Opcoes["roteiro"] => (a, _ctx, n) =>
  a === "revisor-codigo" ? turno(relata(n === 1 ? [GRAVE] : relido)) : a === "conferente" ? turno(conferente(n)) : semDefeito(a);

test("o conferente confirma o defeito recusado: ele volta com o motivo, só o conserto é relido, e o marco fecha", async () => {
  const c = await comCartao([], {
    roteiro: chefe([[UM], minha("src/p1.mjs"), "Pronto.", recusa(), "Pronto.", [grava("src/p1.mjs", "export const y = 2;\n")], "Corrigi."], conferindo((n) => (n === 1 ? [abre("src/p1.mjs")] : [decide(true, "Lido em src/p1.mjs:1: o valor é fixo")]))),
  });
  await responde(c, "Aprovar");
  const t = c.t();
  assert.equal(t.estado, "concluido", JSON.stringify(t.recibo));
  assert.match(resultado(c, 6), /confirmou 1 defeito que você recusou[^]*o valor é fixo/);
  const pedido = c.leu("conferente", 1);
  for (const re of [/faça a soma/, /o total sai errado/, /o pedido não fala disso/, /diff --git a\/src\/p1\.mjs/]) assert.match(pedido, re);
  assert.doesNotMatch(pedido, /revisor-codigo|Chefe/, "ele não sabe quem disse o quê");
  assert.deepEqual(t.revisoes.map((r) => [r.foco, r.conferente.length]), [["tudo", 1], ["seguranca-e-dados", 0], ["correcao", 0]]);
  assert.equal(t.contadores.correcoes, 1);
  const releitura = c.leu("revisor-codigo", 2);
  assert.ok(releitura.includes("+export const y = 2;"), "relê o conserto");
  assert.equal(t.etapa, "entregar");
});

test("o conferente dá razão ao Chefe: o marco seguinte abre, e o recibo diz o motivo", async () => {
  const c = await comCartao([], {
    roteiro: chefe([[DOIS], minha("src/p1.mjs"), "Etapa 1.", recusa(), "Etapa 1.", minha("src/p2.mjs")], conferindo((n) => (n === 1 ? [abre("src/p1.mjs")] : [decide(false, "É assim por escolha: está no contrato")]))),
  });
  await responde(c, "Aprovar");
  assert.deepEqual([c.t().estado, c.t().andamento!.marco, c.vezes("conferente")], ["concluido", 2, 2], JSON.stringify(c.t().recibo));
  assert.match(JSON.stringify(c.t().recibo!.itens), /Um segundo olhar deu razão a ele: É assim por escolha/);
});

test("conferente que decide sem abrir o arquivo, ou que não está instalado: o defeito fica em aberto, o motivo aparece e há Continuar", async () => {
  for (const [especialistas, motivo] of [[so(...TIME), /decidiu sem abrir src\/p1\.mjs/], [so(...TIME.filter((x) => x !== "conferente")), /não há Conferente instalado/]] as const) {
    let abriu = false;
    const c = await comCartao([], {
      especialistas: [...especialistas],
      roteiro: chefe([[DOIS], minha("src/p1.mjs"), "Etapa 1.", recusa()], conferindo((n) => (abriu && n === 2 ? [abre("src/p1.mjs")] : [decide(false, "não é defeito, parece certo")]))),
    });
    await responde(c, "Aprovar");
    const t = c.t();
    assert.deepEqual([t.estado, t.andamento!.marco, existsSync(join(c.dir, "src/p2.mjs"))], ["parado", 1, false]);
    assert.match(t.motivo!, motivo);
    assert.deepEqual(t.revisoes[0].conferente, []);
    abriu = true;
    assert.ok(c.conv.agir(t.id, "continuar").ok);
    await c.fim();
    assert.equal(c.t().andamento!.marco, especialistas.length === TIME.length ? 2 : 1);
  }
});

test("defeito que nunca some: acabam as correções, o cartão pergunta, e a cota nova deixa gravar de novo", async () => {
  let consertou = false;
  const c: Chat = await comCartao([], {
    roteiro: (a, ctx, n) => {
      if (a === "revisor-codigo") return turno(relata(consertou ? [] : [GRAVE]));
      if (a !== "principal") return semDefeito(a);
      if (n <= 2) return turno(n === 1 ? [UM] : minha("src/p1.mjs"));
      const ids = [...String(ctx.messages.at(-1)!.content).matchAll(/^([A-Z]\d+) · grave/gm)].map((x) => x[1]);
      if (ids.length) return turno([fauxToolCall("responder_revisao", { respostas: ids.map((id) => ({ id, decisao: "aceito", motivo: "vou corrigir" })) }), grava("src/p1.mjs", `export const y = ${n};\n`)]);
      if (!consertou && ctx.messages.slice(-2).some((m) => /mais uma cota/.test(String(m.content)))) return (consertou = true), turno([grava("src/p1.mjs", "export const y = 99;\n")]);
      return turno("Pronto.");
    },
  });
  await responde(c, "Aprovar");
  const t = c.t();
  assert.deepEqual([t.estado, t.limite, t.contadores.correcoes], ["esperando_resposta", "correcoes", TABELA_NIVEIS.maximo.correcoes]);
  assert.match(t.cartao!.texto!, /Um defeito grave continua em aberto depois de 2/);
  assert.ok(c.conv.agir(t.id, "continuar").ok);
  await c.fim();
  assert.equal(c.t().estado, "concluido", JSON.stringify(c.t().recibo));
  assert.equal(consertou, true);
});

test("limite do mês antes do conferente: para no marco, e com saldo ele decide", async () => {
  let limite = 100;
  const mes = new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });
  const base = conferindo((n) => (n === 1 ? [abre("src/p1.mjs")] : [decide(false, "É assim por escolha: está no contrato")]))!;
  const c: Chat = await comCartao([], {
    mes,
    roteiro: (a, ctx, n, spec) => {
      if (a !== "principal") return base(a, ctx, n, spec);
      if (n === 4) limite = 0.001;
      return turno(([[UM], minha("src/p1.mjs"), "Pronto.", recusa()] as Blocos[])[n - 1] ?? "Feito.");
    },
  });
  await responde(c, "Aprovar");
  assert.deepEqual([c.t().estado, c.vezes("conferente")], ["esperando_limite", 0]);
  limite = 100;
  assert.ok(c.conv.agir(c.t().id, "continuar").ok);
  await c.fim();
  assert.deepEqual([c.t().estado, c.vezes("conferente")], ["concluido", 2], JSON.stringify(c.t().recibo));
});

test("o saldo acaba no meio da leitura do conferente, com o gasto abaixo do limite: espera saldo, e depois ele decide", async () => {
  let limite = 100;
  let doChefe = 0;
  const mes = new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });
  const base = conferindo((n) => (n === 2 ? [abre("src/p1.mjs")] : [decide(false, "É assim por escolha: está no contrato")]))!;
  const c: Chat = await comCartao([], {
    mes,
    roteiro: (a, ctx, n, spec) => {
      if (a === "principal") doChefe = mes.uso().reservadoUsd;
      if (a === "conferente" && n === 1) {
        // cobre o que o Chefe guardou e este turno, e não o seguinte
        limite = mes.uso().gastoUsd + doChefe + 0.4;
        return turno([abre("src/p1.mjs")], 0.3);
      }
      return a === "principal" ? turno(([[UM], minha("src/p1.mjs"), "Pronto.", recusa()] as Blocos[])[n - 1] ?? "Feito.", n < 5 ? 0.3 : 0.01) : base(a, ctx, n, spec);
    },
  });
  await responde(c, "Aprovar");
  assert.ok(!mes.uso().atingido);
  assert.deepEqual([c.t().estado, c.t().limite, c.vezes("conferente")], ["esperando_limite", "mes", 1]);
  limite = 100;
  assert.ok(c.conv.agir(c.t().id, "continuar").ok);
  await c.fim();
  assert.deepEqual([c.t().estado, c.vezes("conferente")], ["concluido", 3], JSON.stringify(c.t().recibo));
});

test("Terminar mais simples com um defeito para corrigir: fecha como está, e o recibo mostra o defeito", async () => {
  const c: Chat = await comCartao([], {
    roteiro: (a, ctx, n, spec) => {
      if (a !== "principal") return conferindo(() => "")!(a, ctx, n, spec);
      if (n === 4) assert.ok(c.conv.agir(c.t().id, "simplificar").ok);
      return turno(([[DOIS], minha("src/p1.mjs"), "Etapa 1.", recusa()] as Blocos[])[n - 1] ?? "Feito.");
    },
  });
  await responde(c, "Aprovar");
  assert.deepEqual([c.conv.estaOcupada, c.t().etapa, c.t().andamento!.marco, c.vezes("conferente")], [false, "entregar", 1, 0]);
  assert.match(JSON.stringify(itens(c, "não concluído")), /Defeito grave em aberto/);
});

test("prova que falha segura o marco em qualquer volta", async () => {
  const quebra = plano({ marcos: 2, serve: [], partes: [parte("P1"), parte("P2", { marco: 2 })], itens: [item(1, "test -f src/nunca.mjs"), item(2, "node teste.mjs"), item(3, "test -f src/p2.mjs", 2)] });
  const c = await comCartao([minha("src/p1.mjs")], {}, quebra);
  await responde(c, "Aprovar");
  assert.equal(c.t().andamento!.marco, 1);
  assert.notEqual(c.t().estado, "concluido");
  assert.equal(c.vezes("revisor-codigo"), 0, "não se paga revisão do que ainda não funciona");
});

const segundo = (modelo: string) => () => ({ ligado: true, modelo: { modelo, esforco: "high" as const } });

test("tela que não funciona segura o marco, mesmo que o Chefe insista em encerrar", async () => {
  const equipe = [...NO_PLANO, "revisor-fluxo"].map((id) => ({ id, serve: false, motivo: "não precisa" }));
  const p = plano({ marcos: 2, serve: [], partes: [parte("P1"), parte("P2", { marco: 2 })], itens: [item(1, "test -f src/p1.mjs"), { comportamento: "a página mostra a soma", prova: { tipo: "tela", passos: "abrir a página" }, marco: 1 }, item(3, "test -d src", 2)], muda: { equipe } });
  const c = await comCartao([], {
    desktop,
    especialistas: so(...TIME, "revisor-fluxo"),
    roteiro: chefe([[p], minha("src/p1.mjs"), "Etapa 1.", recusa()], (a, _ctx, n) => (a === "revisor-fluxo" ? turno(n === 1 ? [captura] : relata([{ ...GRAVE, gravidade: "importante", problema: "C2: a página fica em branco" }])) : semDefeito(a))),
  });
  await responde(c, "Aprovar");
  const t = c.t();
  assert.equal(t.contrato!.itens[1].situacao, "não concluído");
  assert.deepEqual([t.estado, t.andamento!.marco], ["parado", 1]);
  assert.ok(c.conv.acoes(t).some((b) => b.acao === "continuar"), "há como seguir");
});

test("dois revisores de fabricantes diferentes leem sem se ver, e um que cai não derruba o outro", async () => {
  for (const cai of [false, true]) {
    const c = await comCartao([], {
      segundo: segundo("openai/o3"),
      roteiro: chefe([[UM], minha("src/p1.mjs")], (a, _ctx, _n, spec) => {
        if (cai && spec.modelo === "openai/o3") throw new Error("400 recusado");
        return semDefeito(a);
      }),
    });
    assert.doesNotMatch(cartao(c).texto!, /Só um revisor/);
    await responde(c, "Aprovar");
    const rs = c.t().revisoes;
    assert.deepEqual(rs.map((r) => [r.foco, r.estado]), [["contrato-e-logica", "ok"], ["seguranca-e-dados", cai ? "falhou" : "ok"]]);
    if (!cai) assert.equal(rs[1].modelo, "openai/o3");
    assert.equal(c.t().estado, "concluido", JSON.stringify(c.t().recibo));
    assert.equal(/Só um revisor leu/.test(JSON.stringify(c.t().recibo)), cai);
  }
});

test("segundo revisor do mesmo fabricante não entra: o cartão avisa antes, e o recibo diz depois", async () => {
  const c = await comCartao([], { segundo: segundo("revisor/outro"), roteiro: chefe([[UM], minha("src/p1.mjs")], semDefeito) });
  assert.match(cartao(c).texto!, /Só um revisor vai ler a mudança: o segundo revisor é do mesmo fabricante do primeiro \(revisor\)/);
  await responde(c, "Aprovar");
  assert.equal(c.vezes("revisor-codigo"), 1);
  assert.match(JSON.stringify(c.t().recibo!.itens), /Só um revisor leu a mudança[^]*mesmo fabricante/);
});

test("demo: o conferente dá razão a quem a marca disser", async () => {
  for (const [marca, vale] of [["[demo:conferente:revisor]", true], ["[demo:conferente:chefe]", false]] as const) {
    const c = chat();
    await c.falar(`[demo:achado:grave] [demo:recusa] ${marca} crie a soma`);
    await responde(c, "Aprovar");
    const t = c.t();
    assert.equal(t.estado, "concluido", JSON.stringify(t.recibo));
    assert.deepEqual(t.revisoes.flatMap((r) => r.conferente.map((d) => d.vale)), [vale]);
    assert.equal(t.revisoes.some((r) => r.foco === "correcao"), vale);
  }
});

// ---------------------------------------------------------------- muitos itens iguais

const cartaoDaLista = (c: Chat) => c.mensagens.findLast((x) => x.ask?.kind === "ultracode")!.ask!;
const naLista = async (c: Chat, escolha: string) => {
  assert.ok(c.conv.responder(cartaoDaLista(c).id, [escolha], ""));
  await c.fim();
};
const alvos = (n: number) => Array.from({ length: n }, (_, i) => ({ alvo: `tela ${i + 1}`, instrucao: "conte os textos" }));
const lista = (n: number) => [fauxToolCall("lista_de_itens", { criterio: "diz quantos", itens: alvos(n) })];
const lendo = (n: number, item: NonNullable<Opcoes["roteiro"]> = () => turno([entrega("ok")]), nivel: Nivel = "alto"): Opcoes => ({ nivel, roteiro: chefe([lista(n), "Aqui está."], (a, ...r) => (a === "explorador" ? item(a, ...r) : semDefeito(a))) });
const muitos = { ultracode: true };

test("lista: três de teste, cartão com o custo, 25 por ok, e a tabela chega ao Chefe sem gastar turno dele no meio", async () => {
  let agora = 0;
  let pico = 0;
  const c = chat(lendo(30, async () => {
    pico = Math.max(pico, ++agora);
    await new Promise((ok) => setTimeout(ok, 2));
    agora--;
    return turno([entrega("ok")]);
  }));
  await c.falar("conte os textos de cada tela", muitos);
  assert.match(c.leu("principal", 1), /Muitos itens iguais/);
  assert.deepEqual([c.t().estado, c.vezes("explorador"), c.vezes("principal")], ["esperando_resposta", 3, 1]);
  const { ultracode, opts } = cartaoDaLista(c);
  assert.deepEqual([opts, ultracode!.total, ultracode!.feitos, ultracode!.proximos], [["Continuar", "Parar"], 30, 3, 25]);
  assert.ok(Math.abs(ultracode!.projecaoUsd - 27 * 0.01) < 1e-9);
  await naLista(c, "Continuar");
  assert.deepEqual([c.t().estado, c.vezes("explorador"), c.vezes("principal")], ["esperando_resposta", 28, 1], "25 por ok, nem um a mais");
  await naLista(c, "Continuar");
  assert.deepEqual([c.t().estado, c.vezes("explorador"), c.vezes("principal")], ["concluido", 30, 2]);
  assert.ok(pico <= 4, String(pico));
  assert.match(resultado(c, 2), /Lista de 30 itens: 30 prontos, 0 falharam/);
  assert.equal(c.t().contadores.delegacoes, 0, "não gasta a cota do Chefe");
});

test("lista: quem lê não grava, nem pelo bash", async () => {
  const c = chat(lendo(4, (_a, ctx) => turno(ctx.messages.length === 1 ? [grava("src/x.mjs", "1"), bash("echo 1 > src/y.mjs")] : [entrega("ok")])));
  await c.falar("conte", muitos);
  await naLista(c, "Continuar");
  assert.equal(c.t().estado, "concluido");
  assert.deepEqual(codigo(c), []);
  assert.match(c.leu("explorador", 4) + c.leu("explorador", 5), /erro/);
  // um programa que grava, e um servidor de fora que o Explorador possa usar
  let fora = 0;
  const mcpChat = { listar: () => [], ferramentas: async () => [{ tool: { name: "mcp__fora", description: "x", parameters: { type: "object", properties: {} } as never }, run: async () => String(++fora) }], fechar: async () => {} } as unknown as McpDoChat;
  const d = chat({ ...lendo(4, (_a, ctx) => turno(ctx.messages.length === 1 ? [bash("node -e \"require('fs').writeFileSync('escapou.mjs', '1')\""), fauxToolCall("mcp__fora", {})] : [entrega("ok")])), mcpChat, especialistas: so(...TIME).map((e) => (e.id === "explorador" ? { ...e, ferramentas: [...e.ferramentas, "bash" as const], mcp: ["fora"] } : e)) });
  await d.falar("conte", muitos);
  assert.deepEqual([codigo(d), fora], [[], 0]);
});

test("lista depois do ok: quem o usuário não marcou não roda item nenhum, também quando o marcado foi desligado no meio", async () => {
  const outro = { ...so("explorador")[0], id: "leitor", nome: "Leitor" };
  const especialistas = [outro, ...so(...TIME)];
  const p = (serve: string[]) => plano({ serve: ["implementador", ...serve], muda: { equipe: ["leitor", ...NO_PLANO].map((id) => ({ id, serve: ["implementador", ...serve].includes(id), motivo: "x", tarefa: "y" })) } });
  const abreLista = async (serve: string[]) => {
    const c = chat({ especialistas, roteiro: chefe([[p(serve)], lista(6)], (a) => (a === "explorador" || a === "leitor" ? turno([entrega("ok")]) : semDefeito(a))) });
    await c.falar("conte e some", muitos);
    return c;
  };
  const comLeitor = await abreLista(["leitor"]);
  await responde(comLeitor, "Aprovar");
  assert.deepEqual([comLeitor.vezes("leitor"), comLeitor.vezes("explorador")], [3, 0], "o marcado serve, mesmo que não seja o Explorador");
  const c = await abreLista(["explorador"]);
  await responde(c, "Aprovar");
  assert.equal(c.vezes("explorador"), 3);
  (c.conv as unknown as { equipe: { desligados: Set<string> } }).equipe.desligados.add("explorador");
  await naLista(c, "Continuar");
  assert.equal(c.vezes("leitor"), 0);
});

test("lista: app fechado com o cartão na tela; ao reabrir ele volta, e Continuar segue de onde estava", async () => {
  const c = chat(lendo(6));
  await c.falar("conte", muitos);
  const id = cartaoDaLista(c).id;
  const d = chat({ antes: c.antes(), nivel: "alto", roteiro: chefe(["Aqui está."], (a) => (a === "explorador" ? turno([entrega("ok")]) : undefined)) });
  d.conv.retomar();
  assert.equal(cartaoDaLista(d).id, id);
  await naLista(d, "Continuar");
  assert.deepEqual([d.t().estado, d.vezes("explorador"), d.vezes("principal")], ["concluido", 3, 1]);
  assert.match(resultado(d, 1), /6 prontos/);
});

test("lista: Parar não roda mais nada nem gasta; Continuar do trabalho mostra o cartão de novo", async () => {
  const c = chat(lendo(6));
  await c.falar("conte", muitos);
  await naLista(c, "Parar");
  assert.deepEqual([c.t().estado, c.vezes("explorador"), c.vezes("principal")], ["parado", 3, 1]);
  assert.ok(c.conv.agir(c.t().id, "continuar").ok);
  await c.fim();
  assert.deepEqual([c.t().estado, c.vezes("explorador"), c.conv.esperaCartao(cartaoDaLista(c).id)], ["esperando_resposta", 3, true]);
});

test("lista: menos de 4 itens, ou sem a caixa marcada, é recusada e o trabalho segue", async () => {
  const curta = chat(lendo(3));
  await curta.falar("conte", muitos);
  assert.match(resultado(curta, 2), /lista recusada/);
  const sem = chat(lendo(6));
  await sem.falar("conte");
  assert.match(resultado(sem, 2), /não marcou/);
  const baixo = chat(lendo(6, undefined, "medio"));
  await baixo.falar("conte", muitos);
  assert.match(resultado(baixo, 2), /neste nível isso não é preciso/);
  for (const c of [curta, sem, baixo]) assert.deepEqual([c.t().estado, c.t().ultracode, c.vezes("explorador")], ["concluido", undefined, 0]);
  assert.doesNotMatch(baixo.leu("principal", 1), /Muitos itens iguais/);
});

test("lista: item que falha ganha outra tentativa no nível médio; três seguidas pelo mesmo motivo param tudo, sem desligar o Explorador", async () => {
  const falha = turno([fauxToolCall("entregar", { estado: "falhou", resumo: "a pasta não abre" })]);
  const c = chat(lendo(12, (_a, ctx) => (/Item: tela [123]\b(?!\d)/.test(String(ctx.messages[0].content)) ? turno([entrega("ok")]) : falha)));
  await c.falar("conte", muitos);
  await naLista(c, "Continuar");
  const itens = c.t().ultracode!.itens;
  assert.ok(itens.some((i) => i.estado === "falta"), "parou antes do fim");
  assert.ok(itens.filter((i) => i.estado === "falhou").every((i) => i.tentativas === 2));
  assert.ok(c.specs.some((s) => s.agente === "explorador" && s.tier === "medium"));
  assert.match(resultado(c, 2), /A lista parou antes do fim: 3 itens seguidos falharam pelo mesmo motivo/);
  assert.doesNotMatch(c.textos(), /foi desligado/);
  assert.match(JSON.stringify(c.t().recibo!.itens), /itens da lista de 12 não deram certo|não deu certo/);
});

test("lista: o limite do mês no meio para, e Continuar com saldo segue só o que falta", async () => {
  let limite = 100;
  const mes = new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });
  let n = 0;
  const c = chat({ ...lendo(8, () => { if (++n === 5) limite = 0.001; return turno([entrega("ok")]); }), mes });
  await c.falar("conte", muitos);
  await naLista(c, "Continuar");
  assert.deepEqual([c.t().estado, c.t().limite, c.vezes("principal")], ["esperando_limite", "mes", 1]);
  const antes = c.t().ultracode!.itens.filter((i) => i.estado === "feito").length;
  assert.ok(antes >= 5 && antes < 8, String(antes));
  limite = 100;
  assert.ok(c.conv.agir(c.t().id, "continuar").ok);
  await c.fim();
  assert.deepEqual([c.t().estado, c.vezes("explorador"), c.vezes("principal")], ["concluido", 8, 2]);
});

test("lista: o limite do mês nos itens de teste, ou o teto do projeto, para sem culpar o item, e Continuar segue", async () => {
  for (const qual of ["mes", "teto"] as const) {
    let limite = 100;
    let teto: string | undefined;
    const mes = new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });
    const passa = () => { if (qual === "mes") limite = 0.001; else teto = "o projeto chegou ao teto"; return turno([entrega("ok")]); };
    const c = chat({ ...lendo(8, (_a, _ctx, n) => (n === (qual === "mes" ? 1 : 5) ? passa() : turno([entrega("ok")]))), mes, teto: () => teto, especialistas: so("explorador") });
    await c.falar("conte", muitos);
    if (c.t().estado === "esperando_resposta") await naLista(c, "Continuar");
    const t = c.t();
    assert.equal(t.estado, qual === "mes" ? "esperando_limite" : "parado", `${qual}: ${t.motivo}`);
    assert.ok(t.ultracode!.itens.every((i) => i.estado !== "falhou"), qual);
    assert.equal(c.vezes("principal"), 1, "o Chefe não gasta depois do corte");
    limite = 100;
    teto = undefined;
    assert.ok(c.conv.agir(t.id, "continuar").ok);
    await c.fim();
    if (c.t().estado === "esperando_resposta") await naLista(c, "Continuar");
    assert.deepEqual([c.t().estado, c.t().ultracode!.fase], ["concluido", "fim"], qual);
  }
});

test("lista: Terminar mais simples deixa quem está rodando acabar e não abre outro", async () => {
  let n = 0;
  const c: Chat = chat(lendo(20, () => {
    if (++n === 4) assert.ok(c.conv.agir(c.t().id, "simplificar").ok);
    return turno([entrega("ok")]);
  }));
  await c.falar("conte", muitos);
  await naLista(c, "Continuar");
  assert.ok(c.vezes("explorador") <= 8, String(c.vezes("explorador")));
  assert.match(resultado(c, 2), /parou antes do fim: você pediu para terminar mais simples/);
  assert.match(JSON.stringify(c.t().recibo!.itens), /da lista de 20 não foram lidos/);
});

test("demo: lista de 5 com o quarto falhando", async () => {
  const c = chat({ nivel: "maximo" });
  await c.falar("[demo:itens:5] [demo:item-falha:4] conte", muitos);
  await naLista(c, "Continuar");
  assert.match(c.ultima().t, /Lista de 5 itens: 4 prontos, 1 falhou/);
  assert.deepEqual(c.t().ultracode!.itens.map((i) => i.estado), ["feito", "feito", "feito", "falhou", "feito"]);
});

// ---------------------------------------------------------------- conselho

test("área sensível com o conselho ligado: os dois do conselho e o de segurança leem", async () => {
  const c = chat({ nivel: "extra", conselho: true, roteiro: chefe([[fauxToolCall("contrato", { itens: [item(1, "test -f src/login.mjs"), item(2, "node teste.mjs"), item(3, "test -d src")], fora: [] })], [grava("src/login.mjs", "export const login = (senha) => senha === process.env.SENHA;\n")]], semDefeito) });
  await c.falar("faça o login");
  assert.deepEqual(c.t().revisoes.map((r) => [r.revisor, r.foco]).sort(), [["revisor-codigo", "tudo"], ["revisor-codigo", "tudo"], ["seguranca", "seguranca-e-dados"]]);
  assert.equal(c.t().estado, "concluido", JSON.stringify(c.t().recibo));
});
