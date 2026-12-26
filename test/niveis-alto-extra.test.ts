/**
 * Os níveis Alto e Extra de ponta a ponta (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T4.1): revisão que o app chama sozinho, contrato e
 * provas, uso real, tela, web e servidor MCP na conversa, e o app fechado no meio. Sem modelo e sem rede: quando o teste não escreve o turno, quem
 * responde é o roteiro do modo demo. A pasta e o teste do projeto são de verdade; a foto e o diff são comparados aqui, sem git.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { fauxAssistantMessage, fauxToolCall, type Context, type FauxContentBlock } from "@earendil-works/pi-ai";
import { parse } from "yaml";
import type { TurnResult } from "../src/agent/loop.js";
import { AuditLog } from "../src/agent/permissions.js";
import { Conversa, podarHistorico, type HostConversa } from "../src/conversa/conversa.js";
import { carregarEspecialistas, type Especialista } from "../src/conversa/especialistas.js";
import { montarRecibo } from "../src/conversa/recibo.js";
import { RegistroConversa } from "../src/conversa/registro.js";
import { compararTestes } from "../src/conversa/sinais.js";
import type { CapacidadesDesktop, CapacidadesWeb, Contrato, McpDoChat, Nivel, ResultadoRevisao, SpecDriver, TrabalhoSalvo } from "../src/conversa/tipos.js";
import { RepositorioMemoria } from "../src/conversa/trabalho.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { LimiteMensal } from "../src/tecnicas/limite-mensal.js";

const pastas: string[] = [];
const pasta = () => {
  const d = mkdtempSync(join(tmpdir(), "armes-alto-"));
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
const GRAVE = { gravidade: "grave", confianca: "alta", arquivo: "src/a.mjs", linha: 1, problema: "o total sai errado", como_reproduzir: "some 1 e 2" };
const responde = (id: string, decisao: "aceito" | "recusado", motivo = "faz sentido") => fauxToolCall("responder_revisao", { respostas: [{ id, decisao, motivo }] });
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
  web?: CapacidadesWeb;
  mcpChat?: McpDoChat;
  veImagem?: (modelo: string) => boolean;
  /** o modo que pergunta antes de rodar `npm` */
  pergunta?: boolean;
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
  const m = { nivel: o.nivel ?? ("alto" as Nivel) };
  const host: HostConversa = {
    projeto: "p",
    dir: () => dir,
    nomeChefe: () => "Chefe",
    modoPermissao: () => (o.pergunta ? "acceptEdits" : "autonomous"),
    ...(o.pergunta ? { compararTestes: true, conferenciaLiberada: () => false, liberarConferencia: () => {} } : {}),
    nivel: () => m.nivel,
    conselho: () => false,
    memoria: () => undefined,
    driver: (spec) => {
      specs.push(spec);
      return {
        model: spec.agente,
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
    especialistas: () => o.especialistas ?? so("revisor-codigo", "implementador", "explorador"),
    skills: () => ({ indice: () => [], carregar: () => "" }),
    mcp: () => [],
    snapshot: async () => String(fotos.push(fotografar(dir)) - 1),
    diff: async (id) => comparar(fotos[Number(id)], fotografar(dir)),
    comandosDeTeste: () => ["node teste.mjs"],
    trabalhos: repo,
    ...(o.mes ? { mes: o.mes } : {}),
    ...(o.desktop ? { desktop: o.desktop } : {}),
    ...(o.web ? { web: o.web } : {}),
    ...(o.mcpChat ? { mcpChat: o.mcpChat } : {}),
    ...(o.veImagem ? { veImagem: o.veImagem } : {}),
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

// ---------------------------------------------------------------- a revisão

test("[demo:achado:grave]: o app chama o revisor sozinho, o Chefe aceita e conserta, e a releitura vê só o conserto", async () => {
  const c = chat();
  await c.falar("[demo:achado:grave] crie a soma");
  const t = c.t();
  assert.equal(t.nivel, "alto");
  assert.deepEqual(t.revisoes.map((r) => [r.passada, r.foco, r.revisor, r.estado, r.achados.length]), [[1, "tudo", "revisor-codigo", "ok", 1], [2, "correcao", "revisor-codigo", "ok", 0]]);
  assert.deepEqual(t.revisoes[0].respostas.map((r) => [r.id, r.decisao]), [["A1", "aceito"]]);
  assert.equal(t.contadores.delegacoes, 0, "a revisão do app não gasta o que é do Chefe");
  assert.equal(t.estado, "concluido");
  assert.equal(itens(c, "revisado").length, 2, "quem leu, e o defeito consertado");
  assert.match(itens(c, "revisado")[1].texto, /^Consertado e relido: /);
  assert.equal(itens(c, "não concluído").length, 0);
  // o revisor começa do zero: pedido, testes e diff, e nada do que o Chefe pensou
  const primeira = c.leu("revisor-codigo", 1);
  assert.match(primeira, /crie a soma[\s\S]*\+export const feito = true/);
  const releitura = c.chamadas["revisor-codigo"].findIndex((x) => /Releia só o conserto/.test(JSON.stringify(x.messages[0]))) + 1;
  assert.match(c.leu("revisor-codigo", releitura), /\+\/\/ conserto do modo demo/);
  assert.match(c.leu("revisor-codigo", releitura), /\n-export const feito|\\n-export const feito/, "o que ele já tinha lido é o antes deste diff");
  assert.ok(existsSync(join(c.dir, "demo", "crie-a-soma.mjs")));
});

test("[demo:recusa]: grave recusado fica em aberto no recibo, e nada é relido", async () => {
  const c = chat();
  await c.falar("[demo:achado:grave] [demo:recusa] crie a soma");
  assert.equal(c.t().estado, "nao_concluido");
  assert.equal(c.t().revisoes.length, 1);
  assert.match(itens(c, "não concluído")[0].detalhe!, /ninguém desempatou\. Motivo dele: O pedido não fala deste caso\./);
});

test("[demo:achado:menor]: o Chefe recebe, conserta, e detalhe não paga releitura", async () => {
  const c = chat();
  await c.falar("[demo:achado:menor] crie a soma");
  assert.deepEqual(c.t().revisoes.map((r) => r.foco), ["tudo"]);
  assert.equal(c.t().estado, "concluido");
  assert.match(itens(c, "não revisado")[0].texto, /mudou depois da revisão não foi relido/);
});

test("[demo:revisor-mudo]: encerrar sem relatar não é revisão, e o recibo diz por quê", async () => {
  const c = chat();
  await c.falar("[demo:revisor-mudo] crie a soma");
  assert.equal(c.t().revisoes[0].estado, "falhou");
  assert.equal(itens(c, "revisado").length, 0);
  assert.match(`${itens(c, "não revisado")[0].texto} ${itens(c, "não revisado")[0].detalhe}`, /Ninguém revisou esta mudança.*Revisor de código/);
});

test("sem responder um achado grave, ele volta uma vez; na segunda, fica em aberto", async () => {
  const c = chat({ roteiro: chefe([[grava("src/a.mjs", "export const x = 1;\n")]], () => turno(relata([GRAVE]))) });
  await c.falar("some");
  // gravou, encerrou, recebeu os achados e encerrou, foi cobrado e encerrou
  assert.equal(c.vezes("principal"), 4);
  assert.match(c.leu("principal", 3), /\[Armes, revisão\][\s\S]*A1 · grave/);
  assert.match(c.leu("principal", 4), /A1/);
  assert.equal(c.vezes("revisor-codigo"), 1);
  assert.equal(c.t().estado, "nao_concluido");
  assert.match(itens(c, "não concluído")[0].detalhe!, /sem resposta do Chefe/);
});

test("grave aceito sem conserto nenhum: a releitura não é paga, e o recibo diz que ninguém releu", async () => {
  const c = chat({ roteiro: chefe([[grava("src/a.mjs", "export const x = 1;\n")], "Feito.", [responde("A1", "aceito")]], () => turno(relata([GRAVE]))) });
  await c.falar("some");
  assert.equal(c.vezes("revisor-codigo"), 1);
  assert.equal(c.t().estado, "nao_concluido");
  assert.match(itens(c, "não concluído")[0].detalhe!, /ninguém releu o conserto/);
});

test("com teste vermelho ninguém revisa: primeiro os testes, e a cota de correções não vira revisão", async () => {
  const c = chat({ roteiro: chefe([[grava("quebrado.txt", "x"), grava("src/a.mjs", "export const x = 1;\n")]]) });
  await c.falar("some");
  assert.equal(c.vezes("revisor-codigo"), 0);
  assert.deepEqual(c.t().revisoes, []);
  assert.ok(itens(c, "não revisado").length);
  assert.ok(itens(c, "não concluído").length);
});

test("com segredo no diff ninguém revisa: ele não vai para outro modelo", async () => {
  const segredo = `const chave = "${["AKIA", "IOSFODNN7", "EXAMPLF"].join("")}";\n`;
  const c = chat({ roteiro: chefe([[grava("src/a.mjs", segredo)]]) });
  await c.falar("some");
  assert.equal(c.vezes("revisor-codigo"), 0);
  assert.equal(c.t().estado, "nao_concluido");
});

test("diff só de CSS fica fora da revisão, e o recibo diz", async () => {
  const c = chat({ roteiro: chefe([[grava("src/tema.css", "a { color: red; }\n")]]) });
  await c.falar("troque a cor");
  assert.equal(c.vezes("revisor-codigo"), 0);
  assert.match(itens(c, "não revisado")[0].detalhe!, /só de texto, estilo ou documentação/);
});

test("quem revisa e muda a pasta: o aviso chega ao Chefe, e a mudança não conta como revisada", async () => {
  const c = chat({
    roteiro: chefe([[grava("src/a.mjs", "export const x = 1;\n")]], (_a, _c, n) => turno(n === 1 ? [bash(`node -e "require('fs').writeFileSync('src/b.mjs','x')"`)] : relata())),
  });
  await c.falar("some");
  assert.match(c.leu("principal", 3), /\[Armes, revisão\][\s\S]*src\/b\.mjs/);
  assert.equal(c.t().ctx.revisado, false);
  assert.match(JSON.stringify(itens(c, "não revisado")), /não foi relido/);
});

test("no Baixo e no Médio o app não revisa, e responder_revisao fora de hora é erro", async () => {
  for (const nivel of ["baixo", "medio"] as const) {
    const c = chat({ nivel, roteiro: chefe([[grava("src/a.mjs", "export const x = 1;\n"), responde("A1", "aceito")]]) });
    await c.falar("some");
    assert.equal(c.vezes("revisor-codigo"), 0);
    assert.match(c.leu("principal", 2), /erro: neste nível isso não é preciso/);
    assert.equal(c.t().estado, "concluido");
  }
});

test("a lista de ferramentas do Chefe é a mesma do Baixo ao Extra, com o contrato, a tela, a web e a resposta à revisão", async () => {
  const web: CapacidadesWeb = { buscar: async () => ({ resultados: [], custoUsd: 0 }), ler: async (url) => ({ url, titulo: "", texto: "x", cortado: false }) };
  const lista = async (nivel: Nivel) => {
    const c = chat({ nivel, web, desktop, especialistas: so("revisor-codigo", "ui"), roteiro: (a) => turno(a === "ui" ? [fauxToolCall("entregar", { estado: "ok", resumo: "vi", evidencias: [] })] : "Oi.") });
    await c.falar("@ui veja a tela em https://exemplo.com.br/a");
    return { nomes: c.chamadas.principal[0].tools!.map((t) => t.name), c };
  };
  const { nomes, c } = await lista("alto");
  for (const n of ["capturar_tela", "web_buscar", "web_ler", "delegar", "contrato", "responder_revisao"]) assert.ok(nomes.includes(n), n);
  // sem catálogo de servidores não há `pedir_mcp` entre elas
  assert.deepEqual(nomes.slice(nomes.indexOf("delegar")), ["delegar", "contrato", "responder_revisao", "propor_plano", "lista_de_itens"]);
  for (const n of ["baixo", "medio", "extra"] as const) assert.deepEqual((await lista(n)).nomes, nomes, n);
  assert.deepEqual(c.t().ctx.dominios, ["exemplo.com.br"], "o endereço que a pessoa escreveu já está liberado");
});

test("especialista que declara tela e web recebe as duas; quem não declara, não", async () => {
  const web: CapacidadesWeb = { ler: async (url) => ({ url, titulo: "", texto: "x", cortado: false }) };
  const delega = (agente: string) => fauxToolCall("delegar", { agente, tarefa: "olhe", contexto: "x", arquivos: [], pronto_quando: "olhou" });
  const c = chat({ web, desktop, especialistas: so("revisor-codigo", "ui", "explorador"), roteiro: chefe([[delega("ui"), delega("explorador")]], () => turno([fauxToolCall("entregar", { estado: "ok", resumo: "vi", evidencias: [] })])) });
  await c.falar("olhe");
  const de = (a: string) => c.chamadas[a][0].tools!.map((t) => t.name);
  assert.ok(de("ui").includes("capturar_tela") && de("ui").includes("web_ler"));
  assert.ok(!de("ui").includes("web_buscar"), "sem chave, a busca não aparece");
  assert.ok(!de("explorador").includes("capturar_tela") && !de("explorador").includes("web_ler"));
});

// ---------------------------------------------------------------- dinheiro

test("sem dinheiro para a revisão, a pessoa sabe antes da primeira gravação, e o trabalho segue sem ela", async () => {
  // cabe o Chefe inteiro e não cabe mais nada
  const mes = conta(3);
  let gravou = false;
  const c = chat({
    mes,
    roteiro: (a, _c, n) => {
      if (a !== "principal") return turno(relata());
      gravou ||= existsSync(join(c.dir, "src", "a.mjs"));
      if (n === 2) assert.match(c.textos(), /O limite do mês não cobre a revisão: este trabalho vai sair sem ela\./);
      return turno(n === 1 ? [grava("src/a.mjs", "export const x = 1;\n")] : "Feito.");
    },
  });
  mes.registrar({ usd: 3 - 0.2, agente: "outro", modelo: "m" });
  await c.falar("some");
  assert.ok(gravou, "gravou mesmo assim");
  const avisos = c.mensagens.filter((m) => /não cobre a revisão: este trabalho/.test(m.t));
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].system, true);
  assert.equal(c.vezes("revisor-codigo"), 0);
  assert.match(JSON.stringify(itens(c, "não revisado")), /limite do mês não cobre a revisão/);
});

test("o dinheiro da revisão é guardado antes de gravar, usado por ela e solto no fim", async () => {
  const mes = conta(50);
  const reservas: string[] = [];
  const reservar = mes.reservar.bind(mes);
  mes.reservar = (p) => {
    reservas.push(`${p.agente}${existsSync(join(c.dir, "src", "a.mjs")) ? " depois" : " antes"}`);
    return reservar(p);
  };
  const c = chat({ mes, roteiro: chefe([[grava("src/a.mjs", "export const x = 1;\n")]], () => turno(relata())) });
  await c.falar("some");
  assert.deepEqual(reservas, ["principal antes", "revisor-codigo antes"], "uma reserva só para a revisão");
  assert.equal(c.t().revisoes[0].estado, "ok");
  const uso = mes.uso();
  assert.ok(Math.abs(uso.gastoUsd - 0.03) < 1e-9);
  // nada ficou preso: o mês inteiro que sobra pode ser reservado
  assert.equal(reservar({ usd: 50 - 0.03 - 0.001, agente: "x" }).ok, true);
});

test("o mês acaba depois da gravação e antes da revisão: sai “não revisado”, com o motivo, e sem chamar ninguém", async () => {
  const mes = conta(20);
  const c = chat({
    mes,
    roteiro: (a, _c, n) => {
      if (a !== "principal") return turno(relata());
      if (n === 1) return turno([grava("src/a.mjs", "export const x = 1;\n"), ...PERGUNTA]);
      mes.registrar({ usd: 20, agente: "outro", modelo: "m" });
      return turno("Feito.");
    },
  });
  await c.falar("some");
  assert.equal(c.t().estado, "esperando_resposta");
  c.conv.responder(c.mensagens.find((m) => m.ask)!.ask!.id, ["A"], "");
  await c.fim();
  assert.equal(c.vezes("revisor-codigo"), 0);
  assert.match(JSON.stringify(itens(c, "não revisado")), /limite do mês/i);
});

test("web_buscar entra no custo do trabalho e no do projeto, do Chefe e do especialista", async () => {
  const web: CapacidadesWeb = { buscar: async () => ({ resultados: [{ titulo: "t", url: "https://a.com/x", trecho: "y" }], custoUsd: 0.5 }), ler: async (url) => ({ url, titulo: "", texto: "x", cortado: false }) };
  const busca = fauxToolCall("web_buscar", { consulta: "x" });
  const c = chat({
    web,
    especialistas: so("pesquisador"),
    roteiro: chefe([[busca], [fauxToolCall("delegar", { agente: "pesquisador", tarefa: "ache x", contexto: "x", arquivos: [], pronto_quando: "achou" })]], (_a, _c, n) =>
      turno(n === 1 ? [busca] : [fauxToolCall("entregar", { estado: "ok", resumo: "achei", evidencias: [] })])),
  });
  await c.falar("pesquise x");
  const turnos = (c.vezes("principal") + c.vezes("pesquisador")) * 0.01;
  assert.ok(Math.abs(c.t().contadores.custoUsd - (1 + turnos)) < 1e-9, `${c.t().contadores.custoUsd}`);
  assert.ok(Math.abs(c.registro.custoTotal("p") - (1 + turnos)) < 1e-9, "é dele que sai o teto do projeto");
  assert.equal(c.t().recibo!.custoUsd, c.t().contadores.custoUsd);
  // Medições: a busca é uma linha à parte, sem contar como turno
  assert.deepEqual(c.custos.filter((x) => x.modelo === "busca na web").map((x) => [x.agente, x.custoUsd, x.turnos]), [["principal", 0.5, 0], ["pesquisador", 0.5, 0]]);
});

// ---------------------------------------------------------------- tela

const PAGINA = "export const App = () => <main>oi</main>;\n";

test("mudança de tela com captura: o revisor de tela olha junto; sem o app abrir a tela, o recibo diz", async () => {
  const com = chat({ desktop, especialistas: so("revisor-codigo", "revisor-ui"), roteiro: chefe([[grava("src/App.tsx", PAGINA)], [captura]], () => turno(relata())) });
  await com.falar("faça a tela");
  assert.deepEqual(com.t().revisoes.map((r) => [r.foco, r.revisor, r.estado]).sort(), [["tela", "revisor-ui", "ok"], ["tudo", "revisor-codigo", "ok"]]);
  assert.match(com.leu("revisor-ui", 1), /http:\/\/localhost:3000/);
  assert.equal(itens(com, "conferido na tela").length, 1);

  const sem = chat({ especialistas: so("revisor-codigo", "revisor-ui"), roteiro: chefe([[grava("src/App.tsx", PAGINA)]], () => turno(relata())) });
  await sem.falar("faça a tela");
  assert.equal(sem.vezes("revisor-ui"), 0);
  assert.match(JSON.stringify(itens(sem, "não conferido")), /[Tt]ela não conferida[\s\S]*não consegue abrir a tela/);
});

test("captura de um especialista conta; a de antes da última gravação, ou de fora, não", async () => {
  const rodar = (turnos: Blocos[], doEspecialista: Blocos[]) => {
    const c = chat({ desktop, especialistas: so("revisor-codigo", "revisor-ui", "ui"), roteiro: chefe(turnos, (a, _c, n) => turno(a === "ui" ? doEspecialista[n - 1] : relata())) });
    return c.falar("faça a tela").then(() => c);
  };
  const delega = fauxToolCall("delegar", { agente: "ui", tarefa: "faça a tela", contexto: "x", arquivos: [], grava_em: ["src/**"], pronto_quando: "abriu" });
  const entrega = [fauxToolCall("entregar", { estado: "ok", resumo: "feito", evidencias: [] })];
  const vista = await rodar([[delega]], [[grava("src/App.tsx", PAGINA)], [captura], entrega]);
  assert.equal(itens(vista, "conferido na tela").length, 1);
  assert.equal(vista.vezes("revisor-ui"), 1);
  const velha = await rodar([[delega], [grava("src/App.tsx", `${PAGINA}\n`)]], [[grava("src/App.tsx", PAGINA)], [captura], entrega]);
  assert.equal(itens(velha, "conferido na tela").length, 0);
  assert.equal(velha.vezes("revisor-ui"), 0);
});

// ---------------------------------------------------------------- os botões da revisão e do contrato

const LOGIN = 'export function login(senha) { return senha === process.env.SENHA; }\n';

test("Revisar este diff, no Médio: uma revisão só, no nível do trabalho, com o recibo novo e o resultado para a pessoa", async () => {
  const c = chat({ nivel: "medio", roteiro: chefe([[grava("src/login.mjs", LOGIN)]], () => turno(relata([{ ...GRAVE, arquivo: "src/login.mjs" }]))) });
  await c.falar("faça o login");
  const { id } = c.t();
  assert.equal(c.t().estado, "concluido");
  assert.deepEqual(c.ultima().acoes?.map((a) => a.acao), ["revisar-diff"]);
  const doChefe = c.vezes("principal");
  assert.deepEqual(c.conv.agir(id, "revisar-diff"), { ok: true });
  assert.match((c.conv.agir(id, "revisar-diff") as { motivo: string }).motivo, /outro trabalho em andamento/);
  await c.fim();
  const t = c.t();
  assert.deepEqual([t.id, t.nivel, c.m.nivel], [id, "medio", "medio"]);
  assert.equal(c.vezes("principal"), doChefe, "nenhum turno do Chefe");
  assert.deepEqual(t.revisoes.map((r) => r.foco), ["tudo"]);
  assert.equal(t.estado, "nao_concluido", "o defeito está aberto");
  assert.equal(itens(c, "revisado").length, 1);
  assert.equal(t.contadores.custoUsd, t.recibo!.custoUsd);
  assert.ok(Math.abs(t.contadores.custoUsd - (doChefe + 1) * 0.01) < 1e-9);
  const fala = c.ultima();
  assert.equal(fala.quem?.nome, "Revisor de código");
  assert.match(fala.t, /achei 1 problema:[\s\S]*\*\*Grave\*\*: o total sai errado[\s\S]*src\/login\.mjs/);
  assert.deepEqual(fala.recibo, t.recibo);
  assert.deepEqual(fala.acoes?.map((a) => a.rotulo), ["Consertar", "Entregar como está"], "já foi revisado, e o defeito tem saída");
  // “conserte” na mensagem seguinte precisa fazer sentido para o Chefe
  await c.falar("conserte");
  assert.match(c.leu("principal", c.vezes("principal")), /\[Armes, revisão\][\s\S]*o total sai errado/);
  assert.notEqual(c.t().id, id);
});

test("Revisar este diff que não termina: diz o motivo, o trabalho fica como estava e dá para pedir de novo", async () => {
  let falha = true;
  const c = chat({ nivel: "medio", roteiro: chefe([[grava("src/login.mjs", LOGIN)]], () => turno(falha ? "Li tudo." : relata())) });
  await c.falar("faça o login");
  const { id } = c.t();
  c.conv.agir(id, "revisar-diff");
  await c.fim();
  assert.match(c.ultima().t, /Não deu para revisar “faça o login”/);
  assert.equal(c.t().estado, "concluido");
  assert.deepEqual(c.ultima().acoes?.map((a) => a.acao), ["revisar-diff"]);
  falha = false;
  assert.deepEqual(c.conv.agir(id, "revisar-diff"), { ok: true });
  await c.fim();
  assert.match(c.ultima().t, /não achei defeito/);
  assert.equal(itens(c, "não revisado").length, 0);

  // o que ele fez não está mais lá: não paga por um diff vazio
  const d = chat({ nivel: "medio", roteiro: chefe([[grava("src/login.mjs", LOGIN)]]) });
  await d.falar("faça o login");
  rmSync(join(d.dir, "src", "login.mjs"));
  d.conv.agir(d.t().id, "revisar-diff");
  await d.fim();
  assert.match(d.ultima().t, /não está mais na pasta/);
  assert.equal(d.vezes("revisor-codigo"), 0);
});

test("Revisar este diff não existe fora de área sensível nem no Alto", async () => {
  for (const nivel of ["medio", "alto"] as const) {
    const c = chat({ nivel, roteiro: chefe([[grava("src/soma.mjs", "export const x = 1;\n")]], () => turno(relata())) });
    await c.falar("some");
    assert.equal(c.ultima().acoes, undefined);
    assert.equal(c.conv.agir(c.t().id, "revisar-diff").ok, false);
  }
});

const CONTRATO: Contrato = { versao: 1, itens: [{ id: "C1", comportamento: "Soma dois números.", prova: { tipo: "comando", comando: "node teste.mjs" } }], fora: [] } as unknown as Contrato;

test("Mudar o contrato no meio: aparece na conversa e chega ao Chefe no próximo turno; sem texto, é recusado", async () => {
  let soltar!: (t: TurnResult) => void;
  const c = chat({ nivel: "extra", especialistas: [], roteiro: (_a, _c, n) => (n === 1 ? new Promise<TurnResult>((ok) => (soltar = ok)) : turno("Feito.")) });
  c.conv.enviar("faça a soma");
  await ate(() => c.vezes("principal") === 1, "o Chefe pensando");
  c.conv.trabalho(c.t().id)!.contrato = CONTRATO;
  const { id } = c.t();
  assert.match((c.conv.agir(id, "mudar-contrato") as { motivo: string }).motivo, /escreva o que muda/);
  assert.deepEqual(c.conv.agir(id, "mudar-contrato", { texto: "aceite negativos" }), { ok: true });
  const fala = c.mensagens.at(-1)!;
  assert.deepEqual([fala.from, fala.t, fala.trabalho], ["me", "Mudar o contrato: aceite negativos", id]);
  soltar(turno([fauxToolCall("list_dir", { path: "." })]));
  await c.fim();
  assert.match(c.leu("principal", 2), /\[Armes, mudar o contrato\][\s\S]*aceite negativos/);
  assert.equal(c.repo.listar("p").length, 1);
});

test("Mudar o contrato quando ele já ia encerrar também chega, e depois do fim abre outro trabalho", async () => {
  let c!: Chat;
  const mudar = (texto: string) => {
    const t = c.conv.trabalho(c.t().id)!;
    t.contrato = CONTRATO;
    return c.conv.agir(t.id, "mudar-contrato", { texto });
  };
  c = chat({ nivel: "extra", especialistas: [], roteiro: (_a, _c, n) => (n === 1 && mudar("aceite negativos"), turno("Feito.")) });
  await c.falar("faça a soma");
  assert.equal(c.vezes("principal"), 2, "não encerrou por cima do pedido");
  assert.match(c.leu("principal", 2), /aceite negativos/);
  const { id } = c.t();
  const salvo = c.t();
  salvo.contrato = CONTRATO;
  c.repo.salvar(salvo);
  assert.deepEqual(c.conv.agir(id, "mudar-contrato", { texto: "aceite decimais" }), { ok: true });
  await c.fim();
  assert.equal(c.repo.listar("p").length, 2);
  assert.equal(c.mensagens.filter((m) => m.from === "me").at(-1)!.t, "Mudar o contrato: aceite decimais");
  assert.match(c.leu("principal", 3), /já terminou[\s\S]*faça a soma[\s\S]*C1: Soma dois números/);
});

// ---------------------------------------------------------------- o Extra: contrato, provas e uso real

type Item = { comportamento: string; prova: Record<string, string> };
const porComando = (comando = "node teste.mjs", comportamento = "Soma dois números"): Item => ({ comportamento, prova: { tipo: "comando", comando } });
const naTela = (comportamento = "A página mostra a soma", url?: string): Item => ({ comportamento, prova: { tipo: "tela", passos: "abrir a página", ...(url ? { url } : {}) } });
const sintaxe = (arq: string) => porComando(`node --check ${arq}`, "O arquivo abre sem erro");
const aMao = (comportamento = "O motor gira"): Item => ({ comportamento, prova: { tipo: "manual", como: "Ligue o motor e veja se ele gira." } });
const combina = (...is: Item[]) => fauxToolCall("contrato", { itens: is, fora: [], equipe: [] });
const SOMA = grava("src/a.mjs", "export const x = 1;\n");
const extra = (o: Opcoes) => chat({ nivel: "extra", especialistas: so("revisor-codigo", "revisor-fluxo", "seguranca", "implementador"), ...o });
const doContrato = (c: Chat) => c.t().contrato!.itens.map((i) => i.situacao);
const relataFluxo = (achados: object[] = [], nao_conferido: string[] = []) => [fauxToolCall("relatar_revisao", { estado: "ok", achados, nao_conferido })];

test("Extra: gravar antes do contrato é recusado por arquivo, por bash e por delegar a quem grava; ler, não", async () => {
  const delega = (agente: string) => fauxToolCall("delegar", { agente, tarefa: "faça", contexto: "x", arquivos: [], grava_em: ["src/**"], pronto_quando: "pronto" });
  const c = extra({
    especialistas: so("revisor-codigo", "implementador", "explorador"),
    roteiro: chefe([[SOMA], [bash("node -e \"require('fs').writeFileSync('b.txt','x')\"")], [delega("implementador")], [bash("ls")], [combina(porComando(), aMao(), aMao("A luz acende"))], [SOMA]], () => turno(relata())),
  });
  await c.falar("some");
  for (const n of [2, 3, 4]) assert.equal(c.leu("principal", n).split("erro: registre o contrato antes de gravar").length - 1, n - 1, `chamada ${n - 1}`);
  assert.equal(c.leu("principal", 5).split("registre o contrato").length - 1, 3, "ls só lê");
  assert.equal(c.vezes("implementador"), 0);
  assert.ok(!existsSync(join(c.dir, "b.txt")));
  assert.ok(existsSync(join(c.dir, "src", "a.mjs")), "com o contrato, grava");
  const cartao = c.mensagens.find((m) => m.contrato)!;
  assert.deepEqual([cartao.from, cartao.trabalho, cartao.contrato!.versao, cartao.contrato!.itens.length], ["ai", c.t().id, 1, 3]);
});

test("edit_file num arquivo CRLF: o trecho de duas linhas que o Chefe leu com \\n casa, e o arquivo continua CRLF", async () => {
  const c = chat({ nivel: "baixo", roteiro: chefe([[fauxToolCall("read_file", { path: "a.txt" })], [fauxToolCall("edit_file", { path: "a.txt", old: "um\ndois", new: "um\n2" })]]) });
  c.poe("a.txt", "um\r\ndois\r\ntrês\r\n");
  await c.falar("troque o dois");
  assert.equal(readFileSync(join(c.dir, "a.txt"), "utf8"), "um\r\n2\r\ntrês\r\n");
});

test("Extra: uma pergunta que não grava nada não pede contrato, nem tarefa em nível abaixo", async () => {
  const c = extra({ roteiro: chefe([[fauxToolCall("read_file", { path: "teste.mjs" })], "É um teste."]) });
  await c.falar("o que é teste.mjs?");
  assert.equal(c.vezes("principal"), 2);
  assert.equal(c.t().contrato, undefined);
  assert.equal(c.t().estado, "concluido");
  const alto = chat({ roteiro: chefe([[combina(porComando(), aMao(), naTela()), SOMA]], () => turno(relata())) });
  await alto.falar("some");
  assert.match(alto.leu("principal", 2), /erro: neste nível isso não é preciso/);
  assert.equal(alto.t().contrato, undefined);
  assert.ok(existsSync(join(alto.dir, "src", "a.mjs")));
});

test("Extra: a prova que falha volta ao Chefe; consertada, vale; e o item à mão diz como conferir", async () => {
  const c = extra({ roteiro: chefe([[combina(sintaxe("src/a.mjs"), porComando(), aMao())], [grava("src/a.mjs", "export const = ;\n")], "Feito.", [SOMA]], () => turno(relata())) });
  await c.falar("some");
  assert.match(c.leu("principal", 4), /\[Armes, contrato\][\s\S]*C1/);
  assert.equal(c.t().contadores.correcoes, 1);
  assert.deepEqual(doContrato(c), ["conferido por comando", "conferido por comando", undefined]);
  assert.equal(c.t().estado, "concluido");
  assert.match(JSON.stringify(itens(c, "não conferido")), /Ligue o motor e veja se ele gira/);
  // a mesma mensagem, com o que foi conferido
  const cartoes = c.mensagens.filter((m) => m.contrato);
  assert.equal(new Set(cartoes.map((m) => m.id)).size, 1);
  assert.equal(cartoes.at(-1)!.contrato!.itens[0].situacao, "conferido por comando");
});

test("Extra: a mesma prova falhando duas vezes encerra em não concluído, sem pagar revisão", async () => {
  const c = extra({ roteiro: chefe([[combina(sintaxe("src/nada.mjs"), porComando(), aMao())], [SOMA]], () => turno(relata())) });
  await c.falar("some");
  assert.equal(c.t().contadores.correcoes, 1);
  assert.equal(c.t().recibo!.estado, "nao_concluido");
  // como um teste vermelho: para, e a pessoa escolhe o que fazer
  assert.equal(c.t().estado, "esperando_resposta");
  assert.equal(c.t().limite, "correcoes");
  assert.match(JSON.stringify(c.t().cartao), /Um item do contrato continua falhando/);
  assert.equal(doContrato(c)[0], "não concluído");
  assert.equal(c.vezes("revisor-codigo"), 0);
});

test("Extra: depois da correção a prova roda de novo, e o que passou antes de alguém gravar não vale mais", async () => {
  // o revisor acha um defeito, e o conserto quebra o que a prova tinha conferido
  const c = extra({
    roteiro: chefe([[combina(sintaxe("src/a.mjs"), porComando(), aMao())], [SOMA], "Feito.", [responde("A1", "aceito"), grava("src/a.mjs", "export const = ;\n")]], () => turno(relata([GRAVE]))),
  });
  await c.falar("some");
  assert.equal(doContrato(c)[0], "não concluído");
  assert.equal(c.t().recibo!.estado, "nao_concluido");
});

test("Terminar mais simples no Extra: a prova roda, mas a falha não volta e ninguém usa a tela", async () => {
  let c!: Chat;
  c = extra({
    desktop,
    roteiro: (a, _c, n) => {
      if (a !== "principal") return turno(relata());
      if (n === 2) c.conv.agir(c.t().id, "simplificar");
      return turno(n === 1 ? [combina(sintaxe("src/nada.mjs"), naTela(), aMao())] : n === 2 ? [SOMA] : "Feito.");
    },
  });
  await c.falar("some");
  assert.equal(c.vezes("principal"), 3);
  assert.equal(c.vezes("revisor-fluxo") + c.vezes("revisor-codigo"), 0);
  assert.deepEqual(doContrato(c).slice(0, 2), ["não concluído", "não conferido"]);
  assert.match(c.t().contrato!.itens[1].detalhe!, /terminar mais simples/);
});

test("Extra: quem não fez a mudança usa a tela; só a imagem que ele fez prova o item", async () => {
  const fluxo = (capturou: boolean): Opcoes["roteiro"] => (a, _c, n) => (a === "revisor-fluxo" ? turno(capturou && n === 1 ? [captura] : relataFluxo()) : turno(relata()));
  const turnos = [[combina(porComando(), naTela(), aMao())], [SOMA]];
  const viu = extra({ desktop, roteiro: chefe(turnos, fluxo(true)) });
  await viu.falar("some");
  assert.equal(doContrato(viu)[1], "conferido na tela");
  assert.equal(viu.vezes("revisor-codigo"), 1, "a revisão do código continua");
  assert.equal(viu.t().contadores.delegacoes, 0);
  assert.match(viu.leu("revisor-fluxo", 1), /C2[\s\S]*abrir a página/);
  assert.equal(viu.t().estado, "concluido");
  // a captura do Chefe não é de quem confere
  const mentiu = extra({ desktop, roteiro: chefe([turnos[0], [SOMA], [captura]], fluxo(false)) });
  await mentiu.falar("some");
  assert.equal(doContrato(mentiu)[1], "não conferido");
  assert.match(mentiu.t().contrato!.itens[1].detalhe!, /nenhuma imagem da tela foi feita/);
});

test("Extra: o item que não funciona na tela volta ao Chefe, e o conserto é usado de novo", async () => {
  const c = extra({
    desktop,
    roteiro: chefe([[combina(porComando(), naTela(), aMao())], [SOMA], "Feito.", [responde("A1", "aceito"), grava("src/a.mjs", "export const x = 2;\n")]], (a, _c, n) => {
      if (a !== "revisor-fluxo") return turno(relata());
      return turno(n === 1 || n === 3 ? [captura] : relataFluxo(n === 2 ? [{ ...GRAVE, problema: "C2: a página fica em branco" }] : []));
    }),
  });
  await c.falar("some");
  assert.match(c.leu("principal", 4), /a página fica em branco/);
  assert.equal(c.vezes("revisor-codigo"), 1, "quem lê o código só entra com a tela funcionando");
  assert.equal(c.vezes("revisor-fluxo"), 4);
  assert.equal(c.t().contadores.correcoes, 1);
  assert.equal(doContrato(c)[1], "conferido na tela");
  assert.equal(c.t().estado, "concluido");
  assert.equal(itens(c, "não concluído").length, 0);
});

test("Extra: gravar depois de a tela ser vista obriga a ver de novo; o que ninguém mudou não é visto duas vezes", async () => {
  const rodar = async (conserta: boolean) => {
    const c = extra({
      desktop,
      roteiro: chefe([[combina(porComando(), naTela(), aMao())], [SOMA], "Feito.", [responde("A1", conserta ? "aceito" : "recusado"), ...(conserta ? [grava("src/a.mjs", "export const x = 3;\n")] : [])]], (a, _c, n) => {
        if (a === "revisor-fluxo") return turno(n % 2 ? [captura] : relataFluxo());
        return turno(relata(n === 1 ? [GRAVE] : []));
      }),
    });
    await c.falar("some");
    return c;
  };
  const mudou = await rodar(true);
  assert.equal(mudou.vezes("revisor-fluxo"), 4);
  assert.equal(doContrato(mudou)[1], "conferido na tela");
  const igual = await rodar(false);
  assert.equal(igual.vezes("revisor-fluxo"), 2);
  assert.equal(doContrato(igual)[1], "conferido na tela");
});

test("Extra: sem o app abrir a tela, o item diz “não conferido” com o porquê, e não falha o trabalho", async () => {
  const c = extra({ roteiro: chefe([[combina(porComando(), naTela(), aMao())], [SOMA]], () => turno(relata())) });
  await c.falar("some");
  assert.equal(c.vezes("revisor-fluxo"), 0);
  assert.equal(doContrato(c)[1], "não conferido");
  assert.match(c.t().contrato!.itens[1].detalhe!, /não consegue abrir a tela/);
  assert.equal(c.t().estado, "concluido");
});

test("Extra: sem dinheiro no mês, ninguém usa a tela nem revisa, e o recibo diz os dois", async () => {
  const mes = conta(20);
  const c = extra({
    desktop,
    mes,
    roteiro: (a, _c, n) => {
      if (a !== "principal") return turno(relata());
      if (n === 1) return turno([combina(porComando(), naTela(), aMao())]);
      if (n === 2) return turno([SOMA, ...PERGUNTA]);
      mes.registrar({ usd: 20, agente: "outro", modelo: "m" });
      return turno("Feito.");
    },
  });
  await c.falar("some");
  c.conv.responder(c.mensagens.find((m) => m.ask)!.ask!.id, ["A"], "");
  await c.fim();
  assert.equal(c.vezes("revisor-fluxo") + c.vezes("revisor-codigo"), 0);
  assert.equal(doContrato(c)[1], "não conferido");
  assert.match(JSON.stringify(itens(c, "não revisado")), /limite do mês/i);
});

test("Extra: área sensível tem também quem olha só segurança; fora dela, um revisor", async () => {
  for (const [arq, texto, esperado] of [["src/login.mjs", LOGIN, 1], ["src/a.mjs", "export const x = 1;\n", 0]] as const) {
    const c = extra({ roteiro: chefe([[combina(porComando(), aMao(), aMao("A luz acende"))], [grava(arq, texto)]], () => turno(relata())) });
    await c.falar("faça");
    assert.equal(c.vezes("seguranca"), esperado, arq);
    assert.equal(c.vezes("revisor-codigo"), 1, arq);
    assert.equal(itens(c, "não revisado").length, 0, arq);
  }
});

test("Extra: subir de nível com a pasta já mudada cobra o contrato uma vez, no fim", async () => {
  const c = extra({ nivel: "alto", roteiro: chefe([[SOMA, bash("touch .quebrado")], "Feito.", "Feito.", "Já estava pronto.", [combina(porComando(), aMao(), aMao("A luz acende"))]], () => turno(relata())) });
  // fora do diff, para a pasta seguir como o Chefe deixou quando o teste passar
  c.poe("teste.mjs", 'import { existsSync } from "node:fs";\nif (existsSync(".quebrado")) { console.log("✖ soma"); process.exit(1); }\nconsole.log("✔ soma");\n');
  await c.falar("some");
  assert.equal(c.t().limite, "correcoes");
  const antes = c.vezes("principal");
  assert.equal(antes, 3);
  rmSync(join(c.dir, ".quebrado"));
  assert.deepEqual(c.conv.agir(c.t().id, "subir-nivel"), { ok: true });
  await c.fim();
  assert.equal(c.t().nivel, "extra");
  assert.match(c.leu("principal", antes + 2), /\[Armes, contrato\] Falta o contrato/);
  assert.equal(doContrato(c)[0], "conferido por comando");
  assert.equal(c.t().estado, "concluido");
});

test("Mudar o contrato: a versão nova pode tirar o que falhou, e aparece em outra mensagem", async () => {
  let c!: Chat;
  c = extra({
    roteiro: (a, _c, n) => {
      if (a !== "principal") return turno(relata());
      if (n === 4) c.conv.agir(c.t().id, "mudar-contrato", { texto: "tire o primeiro" });
      return turno(n === 1 ? [combina(sintaxe("src/nada.mjs"), porComando(), aMao(), aMao("A luz acende"))] : n === 2 ? [SOMA] : n === 5 ? [combina(porComando(), aMao(), aMao("A luz acende"))] : "Feito.");
    },
  });
  await c.falar("some");
  assert.match(c.leu("principal", 5), /\[Armes, mudar o contrato\][\s\S]*tire o primeiro/);
  assert.equal(c.t().contrato!.versao, 2);
  assert.equal(c.t().contrato!.itens.length, 3, "a pedido dela, o item que falhou sai");
  assert.equal(c.t().estado, "concluido");
  assert.equal(new Set(c.mensagens.filter((m) => m.contrato).map((m) => m.id)).size, 2);
});

test("revisor que o Chefe chamou não vale como a revisão do app: quem fez a mudança não escolhe quem a lê", async () => {
  const c = chat({ roteiro: chefe([[SOMA], [fauxToolCall("delegar", { agente: "revisor-codigo", tarefa: "revise", contexto: "x", arquivos: [], pronto_quando: "leu" })]], (_a, _c, _n, spec) => turno([fauxToolCall(c.specs.filter((s) => s.agente === "revisor-codigo").indexOf(spec) === 0 ? "entregar" : "relatar_revisao", { estado: "ok", resumo: "li", evidencias: [], achados: [], nao_conferido: [] })])) });
  await c.falar("some");
  assert.equal(c.t().contadores.delegacoes, 1);
  assert.deepEqual(c.t().revisoes.map((r) => [r.foco, r.estado]), [["tudo", "ok"]]);
});

test("demo do Extra: contrato de três itens antes de gravar, comandos conferidos e tela não conferida", async () => {
  const c = extra({});
  await c.falar("crie a página de contato");
  assert.deepEqual(doContrato(c), ["conferido por comando", "conferido por comando", "não conferido"]);
  assert.match(c.t().contrato!.itens[2].detalhe!, /não consegue abrir a tela/);
  assert.equal(c.t().estado, "concluido");
  assert.doesNotMatch(c.leu("principal", c.vezes("principal")), /registre o contrato/);
  const furou = extra({});
  await furou.falar("[demo:sem-contrato] crie a página de contato");
  assert.match(furou.leu("principal", furou.vezes("principal")), /erro: registre o contrato antes de gravar/);
  assert.equal(furou.t().estado, "concluido");
  assert.deepEqual(doContrato(furou), doContrato(c));
});

test("[demo:mente-tela]: dizer que viu sem abrir não confere; sem a marca, o revisor de fluxo abre a tela", async () => {
  const viu = extra({ desktop });
  await viu.falar("crie a página de contato");
  assert.equal(doContrato(viu)[2], "conferido na tela");
  const mentiu = extra({ desktop });
  await mentiu.falar("[demo:mente-tela] crie a página de contato");
  assert.equal(doContrato(mentiu)[2], "não conferido");
  assert.match(mentiu.t().contrato!.itens[2].detalhe!, /nenhuma imagem da tela foi feita/);
});

// ---------------------------------------------------------------- servidor MCP no meio do trabalho

test("[demo:mcp]: aprovado no cartão, as ferramentas do servidor estão no turno seguinte; recusado, o trabalho segue", async () => {
  for (const escolha of ["Ligar", "Não ligar"]) {
    let liberadas: string[] | undefined;
    const servidor = { id: "falso", nome: "Falso", para: ["chefe"] };
    const mcpChat = {
      listar: () => [{ servidor, estado: liberadas ? "ligado" : "desligado", ferramentas: 1, liberadas: liberadas ?? [] }],
      cartao: () => ({ servidor: "falso", nome: "Falso", motivo: "m", comando: "x", ferramentas: [{ nome: "eco" }] }),
      aprovar: async (_id: string, l: string[]) => ((liberadas = l), { servidor, estado: "ligado", ferramentas: 1, liberadas: l }),
      desligar: () => {},
      ferramentas: async () => (liberadas ?? []).map((n) => ({ tool: { name: `mcp__falso__${n}`, description: "", parameters: {} }, run: async () => "ok" })),
      fechar: async () => {},
    } as unknown as McpDoChat;
    const c = chat({ nivel: "baixo", mcpChat });
    c.conv.enviar("[demo:mcp:falso] veja");
    const cartao = await ate(() => c.mensagens.find((m) => m.ask?.kind === "mcp"), "o cartão");
    assert.deepEqual([cartao.ask!.opts, cartao.ask!.mcp!.servidor], [["Ligar", "Não ligar"], "falso"]);
    assert.equal(c.conv.responder(cartao.ask!.id, [escolha], "", { marcados: ["eco"] }), true);
    await c.fim();
    const nomes = (n: number) => c.chamadas.principal[n].tools!.map((x) => x.name);
    assert.ok(!nomes(0).includes("mcp__falso__eco"));
    assert.equal(nomes(1).filter((x) => x === "mcp__falso__eco").length, escolha === "Ligar" ? 1 : 0);
    assert.deepEqual(liberadas, escolha === "Ligar" ? ["eco"] : undefined);
    assert.match(c.ultima().t, escolha === "Ligar" ? /na minha lista: 1\./ : /não/i);
  }
});

test("Parar com o cartão do servidor aberto: fecha como não ligar, e nada é aprovado", async () => {
  const servidor = { id: "falso", nome: "Falso" };
  const mcpChat = {
    listar: () => [{ servidor, estado: "desligado", ferramentas: 1, liberadas: [] }],
    cartao: () => ({ servidor: "falso", nome: "Falso", motivo: "m", comando: "x", ferramentas: [{ nome: "eco" }] }),
    aprovar: async () => assert.fail("ninguém aprovou"),
    desligar: () => {}, ferramentas: async () => [], fechar: async () => {},
  } as unknown as McpDoChat;
  const c = chat({ nivel: "baixo", mcpChat });
  c.conv.enviar("[demo:mcp:falso] veja");
  const cartao = await ate(() => c.mensagens.find((m) => m.ask?.kind === "mcp"), "o cartão");
  c.conv.agir(c.t().id, "parar");
  await c.fim();
  assert.equal(c.fechados.filter(([id]) => id === cartao.ask!.id).length, 1);
  assert.equal(c.conv.responder(cartao.ask!.id, ["Ligar"], "", { marcados: ["eco"] }), false);
});

test("o que o app distribui combina: skill de fora só cita agente que existe, e o catálogo de servidores diz o mesmo que os cabeçalhos", () => {
  const manifesto = readFileSync(join(ROOT, "agentes", "skills-externas", "manifesto.json"), "utf8");
  const citados = [...manifesto.matchAll(/"especialistas":\s*\[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
  assert.ok(citados.length);
  const existem = new Set(["chefe", ...TODOS.map((e) => e.id)]);
  assert.deepEqual([...new Set(citados)].filter((id) => !existem.has(id)), []);
  const { servidores } = parse(readFileSync(join(ROOT, "agentes", "mcp", "catalogo.yaml"), "utf8")) as { servidores: { id: string; para: string[] }[] };
  const pares = (l: [string, string][]) => l.map((p) => p.join(" usa ")).sort();
  assert.deepEqual(pares(servidores.flatMap((s) => s.para.filter((p) => p !== "chefe").map((p): [string, string] => [p, s.id]))), pares(TODOS.flatMap((e) => e.mcp.map((id): [string, string] => [e.id, id]))));
});

// ---------------------------------------------------------------- continuar

test("Terminar mais simples, Parar e Continuar: o trabalho volta inteiro, com a revisão", async () => {
  let preso: ((t: TurnResult) => void) | undefined;
  const c = chat({
    roteiro: (a, _c, n) => {
      if (a !== "principal") return turno(relata());
      if (n === 1) return turno([grava("src/a.mjs", "export const x = 1;\n")]);
      if (n === 2) return new Promise<TurnResult>((ok) => (preso = ok));
      return turno("Feito.");
    },
  });
  c.conv.enviar("some");
  await ate(() => preso, "segundo turno");
  const { id } = c.t();
  c.conv.agir(id, "simplificar");
  assert.equal(c.t().simplificar, true);
  c.conv.agir(id, "parar");
  preso!(turno("tarde"));
  await c.fim();
  assert.equal(c.t().estado, "parado");
  assert.deepEqual(c.conv.agir(id, "continuar"), { ok: true });
  await c.fim();
  assert.equal(c.t().simplificar, undefined);
  assert.doesNotMatch(c.leu("principal", 3), /\[Armes, simplificar\]/);
  assert.equal(c.t().revisoes.length, 1);
  assert.equal(itens(c, "revisado").length, 1);
});

// ---------------------------------------------------------------- o app fecha

/** Chat com o Chefe preso no segundo turno, depois de gravar, e uma mensagem na fila. */
async function noMeio() {
  let preso: ((t: TurnResult) => void) | undefined;
  const c = chat({ roteiro: (a, _c, n) => (a !== "principal" ? turno(relata()) : n === 1 ? turno([grava("src/a.mjs", "export const x = 1;\n")]) : n === 2 ? new Promise<TurnResult>((ok) => (preso = ok)) : turno("Feito.")) });
  c.conv.enviar("some dois números");
  await ate(() => preso, "segundo turno");
  c.conv.enviar("e depois multiplique", { anexos: ["referencias/x.png"], nivel: "medio" });
  return { c, soltar: () => preso!(turno("tarde")) };
}
const tudoDito = (c: Chat) => c.mensagens.map((m) => m.t).join("\n");

test("suspender: para, salva e deixa interrompido, sem dizer que a pessoa parou; ao reabrir, Continuar segue com a mesma pasta", async () => {
  const { c, soltar } = await noMeio();
  const { id, foto } = c.t();
  const suspenso = c.conv.suspender();
  soltar();
  await suspenso;
  assert.equal(c.conv.estaOcupada, false);
  const t = c.t();
  const parado = c.repo.ler("p", id)!;
  assert.deepEqual([parado.estado, parado.interrompido, parado.foto], ["parado", true, foto]);
  assert.doesNotMatch(tudoDito(c), /Parado|Você pediu para parar/);
  assert.equal(c.registro.nos("p").some((n) => n.estado === "rodando"), false);
  assert.ok(t);

  const b = chat({ antes: c.antes(), roteiro: chefe([], () => turno(relata())) });
  b.conv.retomar();
  const aviso = b.mensagens.find((m) => m.trabalho === id)!;
  assert.match(aviso.t, /O app fechou no meio deste trabalho/);
  assert.deepEqual(aviso.acoes!.map((a) => a.acao), ["continuar"]);
  assert.equal(b.vezes("principal"), 0, "nada roda sozinho");
  b.conv.agir(id, "continuar");
  await b.fim();
  const depois = b.repo.ler("p", id)!;
  assert.equal(depois.estado, "concluido");
  assert.equal(depois.revisoes.length, 1);
  assert.ok(!depois.recibo!.itens.some((i) => /pasta pode ter mudado/.test(i.texto)), "a pasta está como ele deixou");
});

test("suspender não espera para sempre: passado o prazo volta, e o trabalho consta como rodando", async () => {
  const { c, soltar } = await noMeio();
  const { id } = c.t();
  const t0 = Date.now();
  await c.conv.suspender(30);
  assert.ok(Date.now() - t0 < 5000);
  assert.equal(c.repo.ler("p", id)!.estado, "rodando");
  const b = chat({ antes: c.antes() });
  b.conv.retomar();
  assert.equal(b.repo.ler("p", id)!.interrompido, true);
  assert.match(tudoDito(b), /estava na fila quando o app fechou/);
  soltar();
  await c.fim();
});

test("a mensagem que estava na fila não roda ao reabrir: sai da fila com o motivo, e um botão a manda de novo", async () => {
  // fechado com calma e fechado de repente dão no mesmo
  for (const calma of [true, false]) {
    const { c, soltar } = await noMeio();
    let b = c;
    if (calma) {
      const s = c.conv.suspender();
      soltar();
      await s;
    } else {
      b = chat({ antes: c.antes(), roteiro: chefe([], () => turno(relata())) });
      b.conv.retomar();
    }
    const dela = b.mensagens.filter((m) => m.t === "e depois multiplique").at(-1)!;
    assert.deepEqual([dela.queued, dela.discarded, dela.anexos, dela.nivel], [undefined, true, ["referencias/x.png"], "medio"]);
    const aviso = b.mensagens.find((m) => /estava na fila quando o app fechou, e não rodou: “e depois multiplique”/.test(m.t))!;
    assert.deepEqual(aviso.acoes, [{ acao: "continuar", rotulo: "Mandar de novo", precisaDeSaldo: true }]);
    assert.deepEqual(c.registro.fila("p"), []);
    const r = calma ? chat({ antes: c.antes(), roteiro: chefe([], () => turno(relata())) }) : b;
    if (calma) r.conv.retomar();
    assert.ok(!r.mensagens.some((m) => /estava na fila/.test(m.t)) || !calma, "o aviso não se repete");
    assert.equal(r.vezes("principal"), 0);
    assert.deepEqual(r.conv.agir(aviso.trabalho!, "continuar"), { ok: true });
    await r.fim();
    const t = r.repo.ler("p", aviso.trabalho!)!;
    assert.deepEqual([t.estado, t.nivel, t.mensagens.length], ["concluido", "medio", 1]);
    const chegou = r.leu("principal", 1);
    assert.match(chegou, /e depois multiplique[\s\S]*referencias\/x\.png/);
    assert.doesNotMatch(chegou, /\[Armes, continuar\]/, "é a mensagem dela, e não a volta de um trabalho");
    if (!calma) {
      soltar();
      await c.fim();
    }
  }
});

test("resposta que estava na fila: a pergunta volta aberta e o aviso pede para responder de novo", async () => {
  let preso: ((t: TurnResult) => void) | undefined;
  const c = chat({ roteiro: (_a, _c, n) => (n === 1 ? turno(PERGUNTA) : new Promise<TurnResult>((ok) => (preso = ok))) });
  await c.falar("faça o x");
  const cartao = c.mensagens.find((m) => m.ask)!;
  // com a pergunta aberta, só a caixa de muitos itens faz do texto um pedido novo
  c.conv.enviar("outra coisa", { ultracode: true });
  await ate(() => preso, "o outro trabalho rodando");
  c.conv.responder(cartao.ask!.id, ["A"], "");
  const s = c.conv.suspender();
  preso!(turno("tarde"));
  await s;
  assert.match(tudoDito(c), /fechou antes de o Chefe ler a sua resposta[\s\S]*responda de novo/);
  const b = chat({ antes: c.antes() });
  b.conv.retomar();
  assert.deepEqual(b.mensagens.filter((m) => m.ask).map((m) => m.ask!.id), [cartao.ask!.id]);
});

test("a dúvida sobre a pasta sobrevive a fechar o app de novo", async () => {
  const { c, soltar } = await noMeio();
  const { id } = c.t();
  c.poe("src/a.mjs", "export const x = 'mexido por fora';\n");
  const presos: ((t: TurnResult) => void)[] = [];
  const b = chat({ antes: c.antes(), roteiro: () => new Promise<TurnResult>((ok) => presos.push(ok)) });
  b.conv.retomar();
  b.conv.agir(id, "continuar");
  await ate(() => presos.length, "turno preso");
  assert.equal(b.repo.ler("p", id)!.pastaIncerta, true);
  const s = b.conv.suspender();
  presos[0](turno("tarde"));
  await s;
  const d = chat({ antes: c.antes(), roteiro: chefe([], () => turno(relata())) });
  d.conv.retomar();
  d.conv.agir(id, "continuar");
  await d.fim();
  assert.ok(d.repo.ler("p", id)!.recibo!.itens.some((i) => /pasta pode ter mudado/.test(i.texto)));
  soltar();
  await c.fim();
});

test("fechar o gerente com um trabalho andando: ele fica interrompido e nada grava depois do banco fechado", async (t) => {
  const erros: unknown[] = [];
  t.mock.method(console, "error", (...a: unknown[]) => void erros.push(a.join(" ")));
  const raiz = pasta();
  const cfg = loadConfig();
  const projects = new ProjectStore(join(raiz, "p.db"));
  const store = new Store(":memory:");
  const m = new ProjectManager({
    cfg, projects, store,
    makeLlm: (c) => new Llm(c ?? cfg, "demo"),
    projectsDir: join(raiz, "projetos"),
    bancadasDir: resolve(ROOT, "bancadas"),
    agentesDir: resolve(ROOT, "agentes"),
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
  });
  const { id } = m.create({ name: "Loja", kind: "web", modo: "conversa", permissionMode: "autonomous" });
  m.send(id, "[demo:sem-fim] veja a pasta");
  await ate(() => projects.conexao.prepare("SELECT 1 FROM conversa_trabalhos WHERE estado = 'rodando'").get(), "o trabalho rodando");
  await m.close();
  const linha = projects.conexao.prepare("SELECT dados FROM conversa_trabalhos WHERE projeto = ?").get(id) as { dados: string };
  const salvo = JSON.parse(linha.dados) as TrabalhoSalvo;
  assert.deepEqual([salvo.estado, salvo.interrompido], ["parado", true]);
  projects.close();
  store.close();
  await new Promise((ok) => setTimeout(ok, 200));
  assert.deepEqual(erros, []);
});

// ---------------------------------------------------------------- recibo, sinais e histórico

test("projeto que não tinha teste antes: a falha é nova, e não “não sei”", () => {
  const falha = { comando: "node teste.mjs", situacao: "falhou" as const, assinatura: ["teste: soma"] };
  assert.equal(compararTestes([], [falha]).novas.length, 1);
  assert.equal(compararTestes(undefined, [falha]).semSaber.length, 1);
});

test("comando de teste que termina bem sem rodar teste nenhum: o recibo diz isso, e não que ele parou no meio", async () => {
  const c = chat({ nivel: "medio", roteiro: chefe([[grava("src/a.mjs", "export const x = 1;\n")]]) });
  c.poe("teste.mjs", 'console.log("# tests 0\\n# pass 0\\n# fail 0");\n');
  await c.falar("some");
  const [i] = itens(c, "não conferido");
  assert.match(i.texto, /terminou, mas nenhum teste rodou/);
  assert.doesNotMatch(i.detalhe!, /não chegou ao fim/);
});

test("achado importante trazido pela releitura, ou pelo revisor de tela, sem resposta aparece no recibo", async () => {
  const c = chat();
  await c.falar("[demo:achado:grave] crie a soma");
  const t = c.t();
  const mais = (r: Partial<ResultadoRevisao>): ResultadoRevisao => ({ ...t.revisoes[1], achados: [{ id: "Z1", revisor: "revisor-codigo", gravidade: "importante", confianca: "alta", arquivo: "src/a.mjs", problema: "perde o centavo", como_reproduzir: "some 0,1" }], ...r });
  for (const r of [mais({}), mais({ foco: "tela", passada: 1, revisor: "revisor-ui" })]) {
    const recibo = montarRecibo({ trabalho: { ...t, revisoes: [t.revisoes[0], r] }, agentes: [], patch: "diff --git a/src/a.mjs b/src/a.mjs\n+1\n", tela: { vista: true } } as Parameters<typeof montarRecibo>[0]);
    assert.ok(recibo.itens.some((i) => i.situacao === "não concluído" && /perde o centavo/i.test(i.detalhe ?? "")));
    assert.equal(recibo.estado, "nao_concluido");
  }
});

test("conversa com uma fala só também é cortada: fica o pedido, o trabalho mais recente e nenhum resultado sem a chamada dele", () => {
  const historico = [
    { role: "user" as const, content: "faça tudo", timestamp: 1 },
    ...Array.from({ length: 40 }, (_, i) => [
      fauxAssistantMessage([fauxToolCall("read_file", { path: `a${i}.txt` }, { id: `c${i}` })], { stopReason: "toolUse" }),
      { role: "toolResult" as const, toolCallId: `c${i}`, toolName: "read_file", content: [{ type: "text" as const, text: "x".repeat(2000) }], isError: false, timestamp: 1 },
    ]).flat(),
  ];
  const podado = podarHistorico(historico, 20_000);
  assert.ok(JSON.stringify(podado).length <= 20_000);
  assert.match(JSON.stringify(podado[0]), /faça tudo/);
  assert.match(JSON.stringify(podado), /a39\.txt/);
  const chamadas = new Set(podado.flatMap((m) => (m.role === "assistant" ? m.content.flatMap((p) => (p.type === "toolCall" ? [p.id] : [])) : [])));
  for (const m of podado) if (m.role === "toolResult") assert.ok(chamadas.has(m.toolCallId));
});

// ---------------------------------------------------------------- o que a conferência da T4.1 achou

test("Extra: nome de especialista com espaço em volta não fura a porta do contrato", async () => {
  const c = extra({ roteiro: chefe([[fauxToolCall("delegar", { agente: " implementador ", tarefa: "faça", contexto: "x", arquivos: [], grava_em: ["src/**"], pronto_quando: "pronto" })]], () => turno([fauxToolCall("entregar", { estado: "parcial", resumo: "x", evidencias: [], nao_conferido: [] })])) });
  await c.falar("some");
  assert.equal(c.vezes("implementador"), 0);
  assert.match(c.leu("principal", 2), /registre o contrato antes de gravar/);
});

test("Extra: antes do contrato, nem o bash de quem só lê grava; com ele, o comando roda", async () => {
  const suja = (arq: string) => bash(`node -e "require('fs').writeFileSync('${arq}','x')"`);
  const pede = (tarefa: string) => fauxToolCall("delegar", { agente: "seguranca", tarefa, contexto: "x", arquivos: [], pronto_quando: "leu" });
  const c = extra({
    roteiro: chefe([[pede("olhe")], [combina(porComando(), aMao(), aMao("A luz acende"))], [pede("olhe de novo")], [SOMA]], (a, _c, n) =>
      a === "seguranca" ? turno(n % 2 ? [suja(`e${n}.txt`)] : [fauxToolCall("entregar", { estado: "parcial", resumo: "x", evidencias: [], nao_conferido: [] })]) : turno(relata())),
  });
  await c.falar("some");
  assert.ok(!existsSync(join(c.dir, "e1.txt")), "antes do contrato");
  assert.match(c.leu("seguranca", 2), /contrato/);
  assert.ok(existsSync(join(c.dir, "e3.txt")), "depois dele");
});

test("Extra: item de tela que entrou ou mudou depois de a tela ser vista é visto também, mesmo sem ninguém gravar", async () => {
  const rodar = async (defeito: boolean) => {
    const c = extra({
      desktop,
      roteiro: chefe(
        [[combina(porComando(), naTela(), aMao())], [SOMA], "Feito.", [responde("A1", "recusado"), combina(porComando(), { comportamento: "A página mostra a soma", prova: { tipo: "tela", passos: "abrir e olhar o título" } }, aMao())]],
        (a, _c, n) => (a === "revisor-fluxo" ? turno(n % 2 ? [captura] : relataFluxo(n === 2 || defeito ? [{ ...GRAVE, gravidade: "importante", problema: "C2: a página fica em branco" }] : [])) : turno(relata())),
      ),
    });
    await c.falar("some");
    return c;
  };
  const bom = await rodar(false);
  assert.equal(bom.vezes("revisor-fluxo"), 4);
  assert.equal(doContrato(bom)[1], "conferido na tela");
  // trocar o texto do item que falhou não o livra da falha
  const ruim = await rodar(true);
  assert.equal(doContrato(ruim)[1], "não concluído");
  assert.equal(ruim.t().recibo!.estado, "nao_concluido");
});

test("Extra: quem não registra o contrato nem depois de cobrado sai com isso dito no recibo", async () => {
  // quem o app chama confere rodando comandos, com contrato ou sem
  const c = extra({ nivel: "alto", roteiro: chefe([[SOMA, ...PERGUNTA]], (_a, _c, n) => turno(n === 1 ? [bash("node teste.mjs")] : relata())) });
  await c.falar("some");
  const t = c.t();
  t.nivel = "extra";
  c.repo.salvar(t);
  c.conv.responder(c.mensagens.find((m) => m.ask)!.ask!.id, ["A"], "");
  await c.fim();
  assert.equal(c.t().contrato, undefined);
  assert.match(JSON.stringify(itens(c, "não conferido")), /combinado/);
  assert.match(c.leu("revisor-codigo", 2), /✔ soma/);
});

test("rodar um comando depois da revisão sem mudar nada não vira “mudou e não foi relido”", async () => {
  const c = chat({ roteiro: chefe([[SOMA], "Feito.", [bash("node teste.mjs"), responde("A1", "recusado")]], () => turno(relata([{ ...GRAVE, gravidade: "importante" }]))) });
  await c.falar("some");
  assert.equal(itens(c, "não revisado").length, 0, JSON.stringify(itens(c, "não revisado")));
  const mudou = chat({ roteiro: chefe([[SOMA], "Feito.", [bash("echo x > b.txt"), responde("A1", "recusado")]], () => turno(relata([{ ...GRAVE, gravidade: "importante" }]))) });
  await mudou.falar("some");
  assert.match(JSON.stringify(itens(mudou, "não revisado")), /não foi relido/);
});

test("dois servidores ligados no meio, com ferramentas demais: elas viram uma por servidor, e nenhuma da lista deixa de funcionar", async () => {
  const ligados = new Set<string>();
  const s = (id: string) => ({ id, nome: id, para: ["chefe"] });
  const usadas: string[] = [];
  const f = (name: string) => ({ tool: { name, description: "", parameters: {} }, run: async () => (usadas.push(name), "ok") });
  const mcpChat = {
    listar: () => ["um", "dois"].map((id) => ({ servidor: s(id), estado: ligados.has(id) ? "ligado" : "desligado", liberadas: [] })),
    cartao: (id: string) => ({ servidor: id, nome: id, motivo: "m", comando: "x", ferramentas: [{ nome: "eco" }] }),
    aprovar: async (id: string) => (ligados.add(id), { servidor: s(id), estado: "ligado", liberadas: ["eco"] }),
    desligar: () => {},
    ferramentas: async () => (ligados.size > 1 ? [...ligados].map((id) => f(`mcp__${id}`)) : [...ligados].map((id) => f(`mcp__${id}__eco`))),
    fechar: async () => {},
  } as unknown as McpDoChat;
  const pede = (servidor: string) => fauxToolCall("pedir_mcp", { servidor, motivo: "preciso" });
  const c = chat({ nivel: "baixo", mcpChat, roteiro: chefe([[pede("um")], [pede("dois")], [fauxToolCall("mcp__um", {})]]) });
  c.conv.enviar("veja");
  for (const id of ["um", "dois"]) {
    const cartao = await ate(() => c.mensagens.find((m) => m.ask?.mcp?.servidor === id), `o cartão ${id}`);
    c.conv.responder(cartao.ask!.id, ["Ligar"], "", { marcados: ["eco"] });
  }
  await c.fim();
  const nomes = (n: number) => c.chamadas.principal[n].tools!.map((x) => x.name).filter((x) => x.startsWith("mcp__"));
  assert.deepEqual([nomes(0), nomes(1), nomes(2)], [[], ["mcp__um__eco"], ["mcp__um", "mcp__dois"]]);
  assert.deepEqual(usadas, ["mcp__um"]);
});

test("Extra: o app fechado no meio da prova, do uso da tela ou da revisão: Continuar confere tudo de novo, e o dinheiro guardado volta", async () => {
  for (const onde of ["prova", "revisor-fluxo", "revisor-codigo"]) {
    const mes = conta(50);
    let presa = true;
    let chegou = false;
    const o: Opcoes = {
      desktop,
      mes,
      roteiro: chefe([[combina(porComando(onde === "prova" ? "node lento.mjs" : "node teste.mjs"), naTela(), aMao())], [SOMA]], (a, _c, n, spec) => {
        if (a === onde && presa) {
          chegou = true;
          return new Promise((_ok, erro) => setTimeout(() => erro(new Error("abortado")), 300));
        }
        return turno(a === "revisor-fluxo" ? (n % 2 ? [captura] : relataFluxo()) : relata());
      }),
    };
    const c = extra(o);
    c.poe("lento.mjs", 'import { existsSync, writeFileSync } from "node:fs";\nif (!existsSync(".rapido")) { writeFileSync(".rapido", ""); setTimeout(() => {}, 60000); }\n');
    c.conv.enviar("some");
    await ate(() => chegou || existsSync(join(c.dir, ".rapido")), `chegar em ${onde}`);
    await c.conv.suspender();
    const { id } = c.t();
    assert.deepEqual([c.t().estado, c.t().interrompido, c.t().recibo], ["parado", true, undefined], onde);
    assert.equal(mes.uso().reservadoUsd, 0, onde);
    presa = false;
    const b = extra({ ...o, roteiro: (a, _c, n) => turno(a === "principal" ? "Feito." : a === "revisor-fluxo" ? (n % 2 ? [captura] : relataFluxo()) : relata()), antes: c.antes() });
    b.conv.retomar();
    assert.deepEqual(b.conv.agir(id, "continuar"), { ok: true });
    await b.fim();
    assert.deepEqual(doContrato(b), ["conferido por comando", "conferido na tela", undefined], onde);
    assert.equal(b.vezes("revisor-codigo"), 1, onde);
    assert.deepEqual([b.t().estado, itens(b, "não revisado"), itens(b, "não concluído")], ["concluido", [], []], onde);
    assert.equal(mes.uso().reservadoUsd, 0, onde);
  }
});

test("Mudar o contrato pedido na conferência final, e o trabalho entregue como está: a pessoa fica sabendo que o pedido não foi feito", async () => {
  let c!: Chat;
  c = extra({
    roteiro: (a, _c, n) => {
      if (a !== "principal") return turno(relata());
      return turno(n === 1 ? [combina(sintaxe("src/nada.mjs"), porComando(), aMao())] : n === 2 ? [SOMA] : "Feito.");
    },
  });
  await c.falar("some");
  assert.equal(c.t().limite, "correcoes");
  const t = c.t();
  t.ctx.avisos.push("[Armes, mudar o contrato] O usuário pediu, no meio do trabalho: aceite negativos");
  c.repo.salvar(t);
  assert.deepEqual(c.conv.agir(t.id, "entregar"), { ok: true });
  assert.match(c.ultima().t, /mudar o contrato[\s\S]*não foi/i);
});

test("Extra: imagem de um site de fora, ou que o modelo de quem confere não vê, não prova o item de tela", async () => {
  const rodar = async (url: string, veImagem?: Opcoes["veImagem"]) => {
    const c = extra({
      desktop,
      ...(veImagem ? { veImagem } : {}),
      roteiro: chefe([[combina(porComando(), naTela(), aMao())], [SOMA]], (a, _c, n) => turno(a !== "revisor-fluxo" ? relata() : n === 1 ? [fauxToolCall("capturar_tela", { url })] : relataFluxo())),
    });
    await c.falar("some como em https://exemplo.com");
    return doContrato(c)[1];
  };
  assert.equal(await rodar("http://localhost:3000/", () => true), "conferido na tela");
  assert.equal(await rodar("https://exemplo.com/"), "não conferido");
  assert.equal(await rodar("http://localhost:3000/", (m) => m !== "revisor-fluxo"), "não conferido");
});

test("Extra: quem usa a tela e sempre acha outro defeito fora dos itens é chamado até o teto de correções, e não sem fim", async () => {
  const c = extra({
    desktop,
    roteiro: (a, _c, n) => {
      if (a === "revisor-fluxo") return turno(n % 2 ? [captura] : relataFluxo([{ ...GRAVE, gravidade: "importante", problema: `defeito ${n}` }]));
      if (a !== "principal") return turno(relata());
      if (n === 1) return turno([combina(porComando(), naTela(), aMao())]);
      return turno(n % 2 ? "Feito." : [grava("src/a.mjs", `export const x = ${n};\n`)]);
    },
  });
  await c.falar("some");
  assert.equal(c.vezes("revisor-fluxo"), 6, "a primeira e uma por correção do nível");
  // a última gravação é de depois da última visita
  assert.equal(doContrato(c)[1], "não conferido");
  assert.match(c.t().contrato!.itens[1].detalhe!, /mudou depois que a tela foi vista/);
});

test("Extra: ao continuar, a tela já vista vale se a pasta é a mesma; se o app fechou no meio, é vista de novo", async () => {
  for (const interrompido of [false, true]) {
    const o: Opcoes = { desktop, roteiro: chefe([[combina(porComando(), naTela(), aMao())], [SOMA], "Feito."], (a, _c, n) => turno(a === "revisor-fluxo" ? (n % 2 ? [captura] : relataFluxo()) : relata())) };
    const c = extra(o);
    await c.falar("some");
    const t = c.t();
    assert.equal(t.contrato!.itens[1].situacao, "conferido na tela");
    Object.assign(t, { estado: "parado", ...(interrompido ? { interrompido: true } : {}) });
    c.repo.salvar(t);
    const b = extra({ ...o, roteiro: (a, _c, n) => turno(a === "principal" ? "Feito." : a === "revisor-fluxo" ? (n % 2 ? [captura] : relataFluxo()) : relata()), antes: c.antes() });
    assert.deepEqual(b.conv.agir(t.id, "continuar"), { ok: true });
    await b.fim();
    assert.equal(b.vezes("revisor-fluxo"), interrompido ? 2 : 0);
    assert.equal(doContrato(b)[1], "conferido na tela");
  }
});

test("Extra: sem a pessoa pedir, o Chefe não tira do contrato o item que falhou", async () => {
  const c = extra({ roteiro: chefe([[combina(sintaxe("src/nada.mjs"), porComando(), aMao(), aMao("A luz acende"))], [SOMA], "Feito.", [combina(porComando(), aMao(), aMao("A luz acende"))]], () => turno(relata())) });
  await c.falar("some");
  assert.equal(c.t().contrato!.versao, 2);
  assert.ok(doContrato(c).includes("não concluído"));
  assert.equal(c.t().recibo!.estado, "nao_concluido");
});

test("Mudar o contrato depois do último turno, com o app já fechando a conta, vira o trabalho seguinte", async () => {
  const c = extra({ roteiro: chefe([[combina(porComando(), aMao(), aMao("A luz acende"))], [SOMA]], () => turno(relata())) });
  const salvar = c.repo.salvar.bind(c.repo);
  let pediu = false;
  c.repo.salvar = (t) => {
    salvar(t);
    if (pediu || t.etapa !== "entregar") return;
    pediu = true;
    assert.deepEqual(c.conv.agir(t.id, "mudar-contrato", { texto: "aceite negativos" }), { ok: true });
  };
  await c.falar("some");
  assert.equal(c.repo.listar("p").length, 2);
  assert.match(c.leu("principal", c.vezes("principal")), /aceite negativos[\s\S]*já terminou|já terminou[\s\S]*aceite negativos/);
});

test("Extra: só quem olha segurança leu, porque o revisor falhou: ao continuar, o revisor lê a mudança", async () => {
  const c = extra({ roteiro: chefe([[combina(porComando(), aMao(), aMao("A luz acende"))], [grava("src/login.mjs", LOGIN)]], (a) => turno(a === "seguranca" ? relata() : "não consegui")) });
  await c.falar("faça");
  assert.match(JSON.stringify(itens(c, "não revisado")), /Ninguém revisou/);
  const t = c.t();
  c.repo.salvar(Object.assign(t, { estado: "parado" }));
  const b = extra({ roteiro: chefe([], () => turno(relata())), antes: c.antes() });
  assert.deepEqual(b.conv.agir(t.id, "continuar"), { ok: true });
  await b.fim();
  assert.equal(b.vezes("revisor-codigo"), 1);
  assert.equal(itens(b, "não revisado").length, 0);
});

test("Extra: parou no limite de passos: as provas por comando rodam assim mesmo, e a revisão que não houve é dita", async () => {
  const c = extra({ roteiro: chefe([[combina(porComando(), sintaxe("src/a.mjs"), aMao())], [SOMA, ...PERGUNTA], [fauxToolCall("list_dir", { path: "." })]], () => turno(relata())) });
  await c.falar("some");
  const t = c.t();
  t.contadores.turnos = 79;
  c.repo.salvar(t);
  c.conv.responder(c.mensagens.find((m) => m.ask)!.ask!.id, ["A"], "");
  await c.fim();
  assert.equal(c.t().limite, "turnos");
  assert.deepEqual(doContrato(c), ["conferido por comando", "conferido por comando", undefined]);
  assert.equal(c.t().recibo!.estado, "nao_concluido");
  assert.equal(itens(c, "não revisado").length, 1);
});

test("Extra: as provas do contrato têm o ok delas, sem “Sempre”; com “Não”, o item fica não conferido", async () => {
  for (const escolha of ["Só desta vez", "Não"]) {
    const c = extra({ pergunta: true, roteiro: chefe([[combina(porComando("npm test"), aMao(), aMao("A luz acende"))], [SOMA]], () => turno(relata())) });
    c.conv.enviar("some");
    const { ask } = await ate(() => c.mensagens.find((m) => m.ask), "o cartão das provas");
    assert.deepEqual(ask!.opts, ["Só desta vez", "Não"]);
    assert.match(ask!.q, /comandos do contrato\? npm test$/);
    c.conv.responder(ask!.id, [escolha], "");
    await c.fim();
    assert.equal(doContrato(c)[0], escolha === "Não" ? "não conferido" : "conferido por comando");
  }
});

test("Extra: parar depois de gravar de novo: o que a prova tinha conferido não vale mais", async () => {
  let c!: Chat;
  c = extra({
    roteiro: (a, _c, n) => {
      if (a !== "principal") return turno(relata([GRAVE]));
      if (n === 5) c.conv.parar();
      return turno(n === 1 ? [combina(porComando(), aMao(), aMao("A luz acende"))] : n === 2 ? [SOMA] : n === 4 ? [grava("src/a.mjs", "export const x = 2;\n")] : "Feito.");
    },
  });
  await c.falar("some");
  assert.equal(c.t().estado, "parado");
  assert.equal(doContrato(c)[0], "não conferido");
  assert.match(c.t().contrato!.itens[0].detalhe!, /mudou depois da conferência/);
});

test("Terminar mais simples com tudo passando: ninguém revisa nem usa a tela, e o recibo diz que foi a pedido", async () => {
  let c!: Chat;
  c = extra({
    desktop,
    roteiro: (a, _c, n) => {
      if (a !== "principal") return turno(relata());
      if (n === 2) c.conv.agir(c.t().id, "simplificar");
      return turno(n === 1 ? [combina(porComando(), naTela(), aMao())] : n === 2 ? [SOMA] : "Feito.");
    },
  });
  await c.falar("some");
  assert.equal(c.vezes("revisor-fluxo") + c.vezes("revisor-codigo"), 0);
  assert.match(JSON.stringify(itens(c, "não revisado")), /mais simples/);
});

test("cartão de servidor respondido com Ligar e nenhuma ferramenta marcada não liga nada", async () => {
  const servidor = { id: "falso", nome: "Falso" };
  const mcpChat = {
    listar: () => [{ servidor, estado: "desligado", ferramentas: 1, liberadas: [] }],
    cartao: () => ({ servidor: "falso", nome: "Falso", motivo: "m", comando: "x", ferramentas: [{ nome: "eco" }] }),
    aprovar: async () => assert.fail("nada foi marcado"),
    desligar: () => {}, ferramentas: async () => [], fechar: async () => {},
  } as unknown as McpDoChat;
  const c = chat({ nivel: "baixo", mcpChat, roteiro: chefe([[fauxToolCall("pedir_mcp", { servidor: "falso", motivo: "preciso" })]]) });
  c.conv.enviar("veja");
  c.conv.responder((await ate(() => c.mensagens.find((m) => m.ask?.kind === "mcp"), "o cartão")).ask!.id, ["Ligar"], "", { marcados: [] });
  await c.fim();
  assert.match(c.leu("principal", 2), /não quis ligar Falso/);
});
