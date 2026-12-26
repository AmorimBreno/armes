/**
 * O chat dos cinco níveis para testes, sem modelo e sem rede: quando o teste não escreve o turno, quem responde é o roteiro do modo
 * demo. A pasta e o teste do projeto são de verdade; a foto e o diff são comparados aqui, ou pelo git com `git: true`. Não é arquivo de teste.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after } from "node:test";
import { fauxAssistantMessage, fauxToolCall, type Context, type FauxContentBlock } from "@earendil-works/pi-ai";
import type { TurnResult } from "../src/agent/loop.js";
import { Conversa, type HostConversa } from "../src/conversa/conversa.js";
import { carregarEspecialistas, type Especialista } from "../src/conversa/especialistas.js";
import { RegistroConversa } from "../src/conversa/registro.js";
import type { CapacidadesDesktop, McpDoChat, Nivel, SpecDriver } from "../src/conversa/tipos.js";
import { RepositorioMemoria } from "../src/conversa/trabalho.js";
import { ROOT } from "../src/core/config.js";
import { LimiteMensal } from "../src/tecnicas/limite-mensal.js";
import { createSnapshot, diffSnapshot } from "../src/workbench/git-snapshot.js";

const pastas: string[] = [];
export const pasta = () => {
  const d = mkdtempSync(join(tmpdir(), "armes-maximo-"));
  pastas.push(d);
  return d;
};
after(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

export async function ate<T>(f: () => T | undefined | null | false, oque: string, ms = 20_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 5))) {
    const v = f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

export type Blocos = string | FauxContentBlock[];
export const turno = (blocos: Blocos, custo = 0.01): TurnResult => ({
  message: fauxAssistantMessage(blocos, { stopReason: Array.isArray(blocos) && blocos.some((b) => b.type === "toolCall") ? "toolUse" : "stop" }),
  usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, costUsd: custo },
});
export const grava = (path: string, content: string) => fauxToolCall("write_file", { path, content });
export const bash = (command: string) => fauxToolCall("bash", { command });
export const relata = (achados: object[] = []) => [fauxToolCall("relatar_revisao", { estado: "ok", achados, nao_conferido: [] })];
export const PERGUNTA = [fauxToolCall("perguntar", { pergunta: "A ou B?", opcoes: ["A", "B"], recomendada: "A" })];

export type Pasta = Map<string, string>;
export const fotografar = (dir: string): Pasta =>
  new Map((readdirSync(dir, { recursive: true }) as string[]).filter((f) => !f.startsWith(".") && statSync(join(dir, f)).isFile()).map((f) => [f.replace(/\\/g, "/"), readFileSync(join(dir, f), "utf8")]));
export function comparar(antes: Pasta, depois: Pasta): string {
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
export const so = (...ids: string[]) => TODOS.filter((e) => ids.includes(e.id));

export const TIME = ["explorador", "produto", "designer", "implementador", "api", "revisor-codigo", "seguranca", "critico-plano", "conferente"];

export type Msg = Parameters<HostConversa["mensagem"]>[0];
export interface Opcoes {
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
  /** a foto e o diff do app, que não veem o que o .gitignore esconde */
  git?: boolean;
  /** roda os testes antes da primeira gravação */
  compara?: boolean;
  /** o modo que pergunta antes de rodar `npm` */
  pergunta?: boolean;
  /** abre de novo o que outro chat deixou */
  antes?: { dir: string; repo: RepositorioMemoria; registro: RegistroConversa; fotos: Pasta[] };
}

export function chat(o: Opcoes = {}) {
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
  const fechados: { id: string; escolha: string; nota?: string; texto?: string }[] = [];
  const eventos: Parameters<HostConversa["evento"]>[0][] = [];
  const chamadas: Record<string, Context[]> = {};
  const specs: SpecDriver[] = [];
  const custos: Parameters<HostConversa["custo"]>[0][] = [];
  const m = { nivel: o.nivel ?? ("maximo" as Nivel) };
  const host: HostConversa = {
    projeto: "p",
    dir: () => dir,
    nomeChefe: () => "Chefe",
    modoPermissao: () => (o.pergunta ? "acceptEdits" : "autonomous"),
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
    snapshot: async (l) => {
      if (!o.git) return String(fotos.push(fotografar(dir)) - 1);
      const s = await createSnapshot(dir, l);
      return s.ok ? s.id : undefined;
    },
    diff: async (id) => {
      if (!o.git) return comparar(fotos[Number(id)], fotografar(dir));
      const d = await diffSnapshot(dir, id);
      return d.ok ? d.patch : undefined;
    },
    comandosDeTeste: () => ["node teste.mjs"],
    trabalhos: repo,
    ...(o.mes ? { mes: o.mes } : {}),
    ...(o.desktop ? { desktop: o.desktop } : {}),
    ...(o.mcpChat ? { mcpChat: o.mcpChat } : {}),
    ...(o.teto ? { tetoAtingido: o.teto } : {}),
    ...(o.segundo ? { segundoRevisor: o.segundo } : {}),
    registro,
    mensagem: (x) => void mensagens.push(x),
    fecharCartao: (id, escolha, nota, texto) => void fechados.push({ id, escolha, ...(nota ? { nota } : {}), ...(texto ? { texto } : {}) }),
    evento: (e) => void eventos.push(e),
    custo: (x) => void custos.push(x),
  };
  const conv = new Conversa(host);
  const fim = () => ate(() => !conv.estaOcupada, "fim da execução", 60_000);
  if (o.quebrado) poe("quebrado.txt", "");
  return {
    conv, dir, m, custos, mensagens, eventos, fechados, registro, repo, chamadas, specs, fim, poe, fotos,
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
export type Chat = ReturnType<typeof chat>;
export const itens = (c: Chat, s: string) => c.t().recibo!.itens.filter((i) => i.situacao === s);
export const conta = (limite: number | (() => number)) => new LimiteMensal(":memory:", { limite: () => (typeof limite === "number" ? limite : limite()), simulado: () => false });
/** o Chefe segue estes turnos, e depois só diz “Feito.”; os outros agentes, o que `outros` disser */
export const chefe = (turnos: Blocos[], outros: Opcoes["roteiro"] = () => undefined): NonNullable<Opcoes["roteiro"]> => (a, ctx, n, spec) => (a === "principal" ? turno(turnos[n - 1] ?? "Feito.") : outros(a, ctx, n, spec));

export const imagem = "iVBORw0KGgo=";
export const desktop = { capturar: async (p: { url: string }) => ({ url: p.url, titulo: "t", alturaTotal: 10, partes: [{ n: 1, png: imagem }], erros: [] }) } as unknown as CapacidadesDesktop;
export const captura = fauxToolCall("capturar_tela", { url: "http://localhost:3000/" });

// ---------------------------------------------------------------- peças do plano

export const parte = (id: string, o: Record<string, unknown> = {}) => ({ id, titulo: `parte ${id}`, autor: "chefe", arquivos: [`src/${id.toLowerCase()}.mjs`], teste: "node --check", depende: [], marco: 1, ...o });
export const item = (n: number, comando: string, marco = 1) => ({ comportamento: `faz ${n}`, prova: { tipo: "comando", comando }, marco });
const NO_PLANO = TIME.filter((id) => id !== "critico-plano" && id !== "conferente");
/** Um marco: P1 é do Implementador, P2 é do Chefe. `serve`: quem entra. */
export function plano(o: { partes?: object[]; itens?: object[]; marcos?: number; serve?: string[]; muda?: Record<string, unknown> } = {}) {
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
export const delega = (agente: string, tarefa: string) => fauxToolCall("delegar", { agente, tarefa, contexto: "x", pronto_quando: "o teste passa" });
export const entrega = (estado: string, comando?: string) => fauxToolCall("entregar", { estado, resumo: "pronto", evidencias: comando ? [{ comando, resultado: "passou" }] : [] });
/** quem constrói grava o arquivo, confere e entrega, uma volta por chamada */
export const constroi = (arquivo: string) => (ctx: Context): TurnResult => {
  const feitas = ctx.messages.filter((m) => m.role === "toolResult").length;
  return turno([[grava(arquivo, "export const x = 1;\n")], [bash(`node --check ${arquivo}`)], [entrega("ok", `node --check ${arquivo}`)]][feitas] ?? "Fim.");
};
export const semDefeito = (a: string): TurnResult | undefined => (a === "critico-plano" || a === "revisor-codigo" || a === "seguranca" ? turno(relata()) : undefined);
export const minha = (arquivo: string) => [grava(arquivo, "export const y = 1;\n"), bash(`node --check ${arquivo}`)];

export const cartao = (c: Chat) => c.mensagens.findLast((x) => x.ask?.kind === "plano" && !x.ask.plano?.aprovacao)!.ask!;
export async function responde(c: Chat, escolha: string, texto = "", marcados?: string[]) {
  assert.ok(c.conv.responder(cartao(c).id, escolha ? [escolha] : [], texto, marcados ? { marcados } : undefined));
  await c.fim();
}
/** arquivos que existem fora das pastas de plano, sem os dois do projeto */
export const codigo = (c: Chat) => [...fotografar(c.dir).keys()].filter((f) => !/^(plano|artefatos|referencias)\//.test(f) && f !== "package.json" && f !== "teste.mjs").sort();
export const resultado = (c: Chat, n: number) => c.leu("principal", n);

export const comCartao = async (depois: Blocos[] = [], o: Opcoes = {}, primeiro = plano()) => {
  const c = chat({ roteiro: chefe([[primeiro], ...depois], (a, ctx) => (a === "implementador" ? constroi("src/p1.mjs")(ctx) : semDefeito(a))), ...o });
  await c.falar("faça a soma");
  assert.equal(c.t().estado, "esperando_plano", c.textos());
  return c;
};
export const GRAVE = { gravidade: "grave", confianca: "alta", arquivo: "src/p1.mjs", linha: 1, problema: "o total sai errado", como_reproduzir: "some 1 e 2" };
export const recusa = (id = "A1") => [fauxToolCall("responder_revisao", { respostas: [{ id, decisao: "recusado", motivo: "o pedido não fala disso" }] })];
export const abre = (path: string) => fauxToolCall("read_file", { path });
export const decide = (vale: boolean, motivo: string, id = "A1") => fauxToolCall("decidir_achado", { id, vale, motivo });
export const UM = plano({ serve: [], partes: [parte("P1")], itens: [item(1, "test -f src/p1.mjs"), item(2, "node teste.mjs"), item(3, "test -d src")] });
export const DOIS = plano({
  marcos: 2,
  serve: [],
  partes: [parte("P1"), parte("P2", { marco: 2 })],
  itens: [item(1, "test -f src/p1.mjs"), item(2, "node teste.mjs"), item(3, "test -f src/p2.mjs", 2)],
});
/** a fala da pessoa como ela ficou no chat; a mesma mensagem pode ter sido atualizada */
export const falas = (c: Chat) => [...new Map(c.mensagens.filter((x) => x.from === "me").map((x) => [x.id, x])).values()];
export const contrato = (itens: object[]) => fauxToolCall("contrato", { itens, fora: [] });
