/**
 * Delegação por nível e caixa de ferramentas do chat (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T2.2). Sem modelo e sem rede: os
 * motoristas são roteiros, e cada espera termina por condição, não por tempo.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fauxAssistantMessage, fauxToolCall, type Context, type FauxContentBlock, type Tool, type ToolCall } from "@earendil-works/pi-ai";
import type { ToolOutput, TurnDriver, TurnResult } from "../src/agent/loop.js";
import type { AskRequest } from "../src/agent/permissions.js";
import type { Cartoes, Nucleo } from "../src/conversa/cartoes.js";
import { areasDoPedido, areasSeCruzam, Delegacao } from "../src/conversa/delegacao.js";
import { Equipe } from "../src/conversa/equipe.js";
import type { Especialista } from "../src/conversa/especialistas.js";
import { CaixaDeFerramentas, especialistaIndisponivel, linhasDoGrep, workspace } from "../src/conversa/ferramentas.js";
import { TOOL_RELATAR_REVISAO } from "../src/conversa/ferramentas/descricoes.js";
import { driverComReserva } from "../src/conversa/modelos.js";
import { TABELA_NIVEIS } from "../src/conversa/niveis.js";
import { driverDemo, hostDoProjeto, type DepsConversa } from "../src/conversa/projeto.js";
import { RegistroConversa } from "../src/conversa/registro.js";
import { NIVEIS, novoCtx, type GrupoEspecialista, type HostConversa, type MsgCtx, type Nivel, type SpecDriver } from "../src/conversa/tipos.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { LimiteMensalError } from "../src/core/conta-mes.js";
import { Llm, type AgentDriverSpec } from "../src/core/llm.js";
import type { ExtraTool } from "../src/core/session.js";
import { LimiteMensal } from "../src/tecnicas/limite-mensal.js";
import { createSnapshot, diffSnapshot } from "../src/workbench/git-snapshot.js";

async function ate(f: () => unknown, oque: string, ms = 15_000): Promise<void> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 5))) if (await f()) return;
  throw new Error(`não aconteceu: ${oque}`);
}
/** deixa as promessas prontas andarem: quem ia começar já começou */
const assentar = async () => { for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok)); };
const porta = () => {
  let abrir = () => {};
  const aberta = new Promise<void>((ok) => (abrir = ok));
  return { aberta, abrir };
};

const turno = (blocos: FauxContentBlock[], custo = 0.001): TurnResult => ({
  message: fauxAssistantMessage(blocos, { stopReason: blocos.some((b) => b.type === "toolCall") ? "toolUse" : "stop" }),
  usage: { input: 10, output: 5, cacheRead: 7, cacheWrite: 3, costUsd: custo, costSource: "table" },
});
const usa = (nome: string, args: Record<string, unknown>) => [fauxToolCall(nome, args)];
const entrega = (o: Record<string, unknown> = {}) => usa("entregar", { estado: "ok", resumo: "feito", nao_conferido: [], ...o });
const ultimoResultado = (ctx: Context) => {
  const m = ctx.messages.at(-1)!;
  return typeof m.content === "string" ? m.content : m.content.map((p) => ("text" in p ? p.text : "")).join("");
};

const esp = (id: string, o: Partial<Especialista> = {}): Especialista => ({
  id, nome: id, quandoUsar: "teste", modelo: "medio", grupo: "ler", aPartirDe: "medio", conversaDireta: false,
  ferramentas: ["read_file", "list_dir", "grep", "glob", "bash"], escrita: [], skills: [], guias: [], exige: [], mcp: [],
  maxTurnos: 10, papel: "pesquisador", instrucao: "teste", origem: "armes", arquivo: `${id}.md`, ...o,
});
const construtor = (id: string, escrita = ["src/**", "test/**"]) =>
  esp(id, { grupo: "construir", aPartirDe: "alto", papel: "implementador", escrita, ferramentas: ["read_file", "write_file", "edit_file", "bash"] });

interface Opcoes {
  especialistas?: Especialista[];
  /** um turno de cada especialista; `n` conta os turnos daquela execução */
  roteiro?: (o: { agente: string; pedido: string; n: number; ctx: Context }) => FauxContentBlock[] | Promise<FauxContentBlock[]>;
  custo?: number;
  host?: Partial<HostConversa>;
  /** fotos e diffs de verdade, pelo git */
  git?: boolean;
  /** resposta aos pedidos de permissão */
  permitir?: boolean;
}

function montar(t: TestContext, o: Opcoes = {}) {
  const dir = mkdtempSync(join(tmpdir(), "armes-delegacao-"));
  const registro = new RegistroConversa(":memory:");
  const specs: SpecDriver[] = [];
  const custos: Parameters<HostConversa["custo"]>[0][] = [];
  const perguntas: AskRequest[] = [];
  const h: HostConversa = {
    projeto: "p",
    dir: () => dir,
    nomeChefe: () => "Chefe",
    modoPermissao: () => "autonomous",
    nivel: () => "medio",
    conselho: () => false,
    memoria: () => undefined,
    driver: (spec) => {
      specs.push(spec);
      let n = 0;
      return {
        model: spec.modelo ?? `${spec.agente}/${spec.tier}`,
        turn: async (ctx) => turno(await (o.roteiro ?? (() => entrega()))({ agente: spec.agente, pedido: String(ctx.messages[0].content), n: n++, ctx }), o.custo),
      };
    },
    especialistas: () => o.especialistas ?? [],
    skills: () => ({ indice: () => [], carregar: () => "" }),
    mcp: () => [],
    snapshot: async (rotulo) => {
      if (!o.git) return undefined;
      const s = await createSnapshot(dir, rotulo);
      return s.ok ? s.id : undefined;
    },
    diff: async (id) => {
      const d = await diffSnapshot(dir, id);
      return d.ok ? d.patch : undefined;
    },
    comandosDeTeste: () => [],
    registro,
    mensagem: () => {},
    fecharCartao: () => {},
    evento: () => {},
    custo: (c) => void custos.push(c),
    ...o.host,
  };
  const cartoes = { pedirPermissao: async (r: AskRequest) => (perguntas.push(r), o.permitir ? "allow" : "deny") } as unknown as Cartoes;
  const equipe = new Equipe(h, () => true);
  const caixa = new CaixaDeFerramentas(h);
  let fila: Promise<unknown> = Promise.resolve();
  const n: Nucleo = {
    h, cartoes, equipe, caixa,
    foto: <T>(fn: () => Promise<T>): Promise<T> => {
      const p = fila.then(fn, fn);
      fila = p.catch(() => undefined);
      return p;
    },
    workspace: (signal, quem, x) => workspace(h, cartoes, signal, quem, x),
  };
  const delegacao = new Delegacao(n);
  t.after(async () => {
    await caixa.fechar();
    registro.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  const ctxDe = (nivel?: Nivel): MsgCtx => {
    if (!registro.arvore("p").length) registro.abrir({ id: "raiz", projeto: "p", mensagem: "m", pai: "", agente: "principal", modelo: "", inicio: Date.now() });
    return { ...novoCtx("m", "raiz", "pedido"), ...(nivel ? { regras: TABELA_NIVEIS[nivel] } : {}) };
  };
  const pede = (ctx: MsgCtx, agente: string, tarefa: string, extra: Record<string, unknown> = {}, sig?: AbortSignal, op = {}) =>
    delegacao.executar({ agente, tarefa, pronto_quando: "pronto", ...extra }, ctx, sig, op);
  const raiz = () => registro.arvore("p")[0];
  /** a caixa de um agente, para chamar as ferramentas direto */
  const conjunto = async (e: Especialista | undefined, ctx = novoCtx("m", "raiz", "x"), modelo: string | (() => string) = "m") => {
    const signal = new AbortController().signal;
    const c = await caixa.montar({ quem: e?.nome ?? "Chefe", ...(e ? { esp: e } : {}), ctx, ws: n.workspace(signal, { nome: "x" }, { rede: "perguntar" }), signal, modelo, proprias: [] });
    const usar = async (nome: string, args: Record<string, unknown>) => {
      const r = await c.exec({ type: "toolCall", id: "1", name: nome, arguments: args } as ToolCall);
      return r === undefined ? undefined : typeof r === "string" ? { text: r } : (r as ToolOutput);
    };
    return { ...c, nomes: c.tools.map((x) => x.name), usar };
  };
  return { dir, h, n, caixa, delegacao, equipe, registro, specs, custos, perguntas, ctxDe, pede, raiz, conjunto };
}

const conta = (limite: number) => new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });

// ---------------------------------------------------------------- quem pode, e quantas vezes

const POR_GRUPO: Record<GrupoEspecialista, Nivel> = { ler: "medio", construir: "alto", revisar: "alto", planejar: "extra" };

test("cada nível recusa quem não pode ser chamado, e o @ da pessoa libera duas vezes sem gastar cota", async (t) => {
  const especialistas = (Object.keys(POR_GRUPO) as GrupoEspecialista[]).map((g) => esp(g, { grupo: g, aPartirDe: POR_GRUPO[g] }));
  const a = montar(t, { especialistas });
  for (const nivel of NIVEIS)
    for (const e of especialistas) {
      const pode = NIVEIS.indexOf(nivel) >= NIVEIS.indexOf(e.aPartirDe);
      const ctx = a.ctxDe(nivel);
      const r = await a.pede(ctx, e.id, "uma tarefa");
      assert.equal(r.estado, pode ? "ok" : "falhou", `${nivel}, ${e.id}: ${r.texto}`);
      assert.equal(ctx.delegacoes, pode ? 1 : 0);
      if (pode) continue;
      assert.match(r.texto, /^erro: no nível .+ você não pode chamar .+@/);
      assert.ok(!ctx.faltouDelegacao, "regra do nível não é falta de cota");

      ctx.chamadosComArroba = new Map([[e.id, 0]]);
      for (const tarefa of ["primeira", "segunda"]) assert.equal((await a.pede(ctx, e.id, tarefa)).estado, "ok", `${nivel}, @${e.id}`);
      assert.equal(ctx.delegacoes, 0, "o @ não gasta delegação");
      assert.match((await a.pede(ctx, e.id, "terceira")).texto, /as 2 chamadas do @\w+ já foram usadas/);
    }
});

test("a terceira vez da mesma tarefa é 'mesma tarefa'; tarefa nova sem cota é falta de cota, e Continuar soma outra cota", async (t) => {
  const a = montar(t, { especialistas: [esp("leitor")] });
  const ctx = a.ctxDe("medio");
  assert.equal((await a.pede(ctx, "leitor", "ache o login")).estado, "ok");
  assert.equal((await a.pede(ctx, "leitor", "Ache  o login")).estado, "ok");
  assert.match((await a.pede(ctx, "leitor", "ache o login")).texto, /já foi a leitor 2 vezes/);
  assert.ok(!ctx.faltouDelegacao);
  assert.match((await a.pede(ctx, "leitor", "ache o rodapé")).texto, /as 2 delegações deste trabalho acabaram/);
  assert.equal(ctx.faltouDelegacao, true);
  ctx.trabalho = { contadores: { cotas: 2 } } as MsgCtx["trabalho"];
  assert.equal((await a.pede(ctx, "leitor", "ache o rodapé")).estado, "ok", "com duas cotas são quatro");
  ctx.trabalho!.simplificar = true;
  assert.match((await a.pede(ctx, "leitor", "ache o menu")).texto, /terminar mais simples/);
});

test("teto do projeto recusa também a chamada do app, e a recusada não conta; desligado e sem ferramenta exigida ficam fora mesmo com @", async (t) => {
  let teto: string | undefined = "o projeto chegou ao teto";
  const a = montar(t, { especialistas: [esp("leitor"), esp("revisor-ui", { exige: ["capturar_tela"] })], host: { tetoAtingido: () => teto } });
  const ctx = a.ctxDe("medio");
  assert.match((await a.pede(ctx, "leitor", "x")).texto, /teto\. Nada novo começa/);
  assert.match((await a.pede(ctx, "leitor", "x", {}, undefined, { automatico: true })).texto, /teto\. Nada novo começa/);
  assert.equal(ctx.delegacoes, 0);
  assert.equal(ctx.porTarefa.get("leitor|x"), 0);
  teto = undefined;
  ctx.chamadosComArroba = new Map([["leitor", 0], ["revisor-ui", 0]]);
  assert.match((await a.pede(ctx, "revisor-ui", "olhe a tela")).texto, /não está disponível nesta instalação: precisa de capturar_tela \(só existe no aplicativo de desktop\)/);
  assert.equal(especialistaIndisponivel({ desktop: {} as never }, { exige: ["capturar_tela"] }), undefined);
  a.equipe.desligados.add("leitor");
  assert.match((await a.pede(ctx, "leitor", "x")).texto, /desligado nesta conversa/);
  assert.equal(a.specs.length, 0, "nenhum modelo foi preparado");
});

// ---------------------------------------------------------------- filas

test("três chamadas com duas vagas: nunca mais de duas juntas, e a terceira entra quando uma sai", async (t) => {
  const portas = [porta(), porta(), porta()];
  let juntos = 0;
  let maximo = 0;
  const ordem: string[] = [];
  const a = montar(t, {
    especialistas: [esp("leitor")],
    roteiro: async ({ pedido }) => {
      const i = Number(/parte-(\d)/.exec(pedido)![1]);
      ordem.push(String(i));
      maximo = Math.max(maximo, ++juntos);
      await portas[i].aberta;
      juntos--;
      return entrega();
    },
  });
  const ctx = { ...a.ctxDe("medio"), regras: { ...TABELA_NIVEIS.medio, delegacoes: 3 } };
  const todas = [0, 1, 2].map((i) => a.pede(ctx, "leitor", `parte-${i}`));
  await ate(() => juntos === 2, "dois começarem");
  await assentar();
  assert.deepEqual(ordem, ["0", "1"]);
  portas[1].abrir();
  await ate(() => ordem.length === 3, "o terceiro começar");
  portas[0].abrir();
  portas[2].abrir();
  assert.ok((await Promise.all(todas)).every((r) => r.estado === "ok"));
  assert.equal(maximo, 2);
});

test("dois Implementadores: grava_em separado anda junto, cruzado espera a vez", async (t) => {
  for (const [segunda, juntos] of [["src/api2/**", true], ["src/api/rotas.ts", false], [undefined, false]] as const) {
    const p = porta();
    const comecaram: string[] = [];
    const a = montar(t, {
      especialistas: [construtor("implementador")],
      roteiro: async ({ pedido }) => {
        comecaram.push(/um|dois/.exec(pedido)![0]);
        await p.aberta;
        return entrega({ estado: "parcial" });
      },
    });
    const ctx = a.ctxDe("alto");
    const um = a.pede(ctx, "implementador", "um", { grava_em: ["src/api"] });
    const dois = a.pede(ctx, "implementador", "dois", segunda ? { grava_em: [segunda] } : {});
    await ate(() => comecaram.length > 0, "o primeiro começar");
    if (juntos) await ate(() => comecaram.length === 2, "os dois juntos");
    await assentar();
    assert.deepEqual(comecaram, juntos ? ["um", "dois"] : ["um"], String(segunda));
    p.abrir();
    assert.deepEqual((await Promise.all([um, dois])).map((r) => r.estado), ["parcial", "parcial"]);
    assert.equal(comecaram.length, 2);
  }
});

test("áreas: `src/api` vale como pasta sem invadir `src/api2` nem passar das áreas do arquivo", () => {
  assert.deepEqual(areasDoPedido(["src/**"], ["./src/api", "src\\tela\\"]), ["src/api", "src/api/**", "src/tela/**"]);
  assert.deepEqual(areasDoPedido(["src/*"], ["src/api"]), ["src/api"], "`src/*` não atravessa pasta");
  assert.deepEqual(areasDoPedido(["src/**"], undefined), ["src/**"]);
  assert.equal(areasSeCruzam(["src/api"], ["src/api2/x.ts"]), false);
  assert.equal(areasSeCruzam(["src/api"], ["src/api/x.ts"]), true);
  assert.equal(areasSeCruzam(["SRC/api/**"], ["src/API/x.ts"]), true, "no Windows é a mesma pasta");
  assert.equal(areasSeCruzam(["src/ap*"], ["src/api/x.ts"]), true);
  assert.equal(areasSeCruzam(["**"], ["plano/x.md"]), true);
});

test("a gravação e o portão seguem grava_em: fora dele é recusada, e só quem deixou o .only é cobrado", async (t) => {
  const p = porta();
  let gravaram = 0;
  const a = montar(t, {
    git: true,
    especialistas: [construtor("implementador")],
    roteiro: async ({ pedido, n, ctx }) => {
      const culpado = /culpado/.test(pedido);
      if (n === 0) return usa("write_file", { path: "src/fora.ts", content: "x" });
      if (n === 1) {
        assert.match(ultimoResultado(ctx), /^erro: bloqueado pela política \(escrita fora dos caminhos/);
        return usa("write_file", culpado ? { path: "test/a/x.test.ts", content: 'it.only("a", () => {});\n' } : { path: "test/b/y.test.ts", content: 'it("b", () => {});\n' });
      }
      if (n === 2) {
        // os dois arquivos já estão na pasta quando o primeiro portão roda
        if (++gravaram === 2) p.abrir();
        await p.aberta;
        return usa("bash", { command: "echo conferi" });
      }
      return entrega({ evidencias: [{ comando: "echo conferi", resultado: "conferi" }] });
    },
  });
  const ctx = a.ctxDe("alto");
  const [culpado, limpo] = await Promise.all([
    a.pede(ctx, "implementador", "culpado", { grava_em: ["test/a"] }),
    a.pede(ctx, "implementador", "limpo", { grava_em: ["test/b"] }),
  ]);
  assert.equal(limpo.estado, "ok", limpo.texto);
  assert.equal(culpado.estado, "parcial", culpado.texto);
  assert.match(culpado.texto, /integridade dos testes/);
  assert.doesNotMatch(limpo.texto, /integridade/);
  assert.deepEqual(culpado.arquivos, ["test/a/x.test.ts"]);
  assert.equal(ctx.escreveu, true);
});

test("Parar com gente na fila devolve todos e solta vaga, área e reserva", async (t) => {
  const mes = conta(30);
  const ctrl = new AbortController();
  const p = porta();
  let comecou = 0;
  const a = montar(t, {
    host: { mes },
    especialistas: [construtor("implementador"), esp("leitor")],
    roteiro: async ({ pedido }) => {
      comecou++;
      if (/trava/.test(pedido)) await p.aberta;
      return entrega({ estado: "parcial" });
    },
  });
  const ctx = { ...a.ctxDe("alto"), regras: { ...TABELA_NIVEIS.alto, simultaneos: 1 } };
  const rodando = a.pede(ctx, "implementador", "trava", {}, ctrl.signal);
  await ate(() => comecou === 1, "o primeiro começar");
  const naArea = a.pede(ctx, "implementador", "espera a área", {}, ctrl.signal);
  const naVaga = a.pede(ctx, "leitor", "espera a vaga", {}, ctrl.signal);
  await assentar();
  assert.ok(mes.uso().reservadoUsd > 0);
  ctrl.abort();
  for (const r of await Promise.all([naArea, naVaga])) {
    assert.equal(r.parou, "usuario");
    assert.match(r.texto, /parado antes de começar/);
  }
  p.abrir();
  assert.equal((await rodando).parou, "usuario");
  assert.equal(comecou, 1);
  assert.equal(mes.uso().reservadoUsd, 0);
  assert.equal(ctx.delegacoes, 1, "quem não começou não gastou delegação");
  // tudo livre: a próxima começa na hora
  assert.equal((await a.pede(ctx, "implementador", "de novo")).estado, "parcial");
  assert.equal((await a.pede(ctx, "leitor", "de novo")).estado, "parcial");
  assert.deepEqual(a.delegacao.vezDoChefe().ok, true);
});

test("a vez do Chefe: recusa a área ocupada, libera a outra, nega o bash, e o especialista espera por ele", async (t) => {
  const p = porta();
  let comecou = 0;
  const a = montar(t, { especialistas: [construtor("implementador")], roteiro: async () => (comecou++, await p.aberta, entrega({ estado: "parcial" })) });
  const ctx = a.ctxDe("alto");
  const doChefe = a.delegacao.vezDoChefe("src/a.ts");
  assert.ok(doChefe.ok);
  const d = a.pede(ctx, "implementador", "x", { grava_em: ["src/**"] });
  await assentar();
  assert.equal(comecou, 0, "esperou o Chefe acabar de gravar");
  const segunda = a.delegacao.vezDoChefe("src/a.ts");
  assert.ok(segunda.ok, "o Chefe não briga com ele mesmo");
  doChefe.soltar();
  await assentar();
  assert.equal(comecou, 0, "a segunda gravação do Chefe ainda segura a área");
  segunda.soltar();
  p.abrir();
  assert.equal((await d).estado, "parcial");
  assert.equal(comecou, 1);

  const q = porta();
  const outra = montar(t, { especialistas: [construtor("implementador")], roteiro: async () => (await q.aberta, entrega({ estado: "parcial" })) });
  const e = outra.pede(outra.ctxDe("alto"), "implementador", "x", { grava_em: ["src/api"] });
  await ate(() => outra.specs.length > 0, "o especialista começar");
  for (const caminho of ["src/api/x.ts", "./src/outra/../api/x.ts", join(outra.dir, "src", "api", "x.ts"), undefined, "../fora.ts"]) {
    const v = outra.delegacao.vezDoChefe(caminho);
    assert.ok(!v.ok, String(caminho));
    assert.equal(v.quem, "implementador");
    assert.deepEqual(v.areas, ["src/api", "src/api/**"]);
  }
  const livre = outra.delegacao.vezDoChefe("src/tela.ts");
  assert.ok(livre.ok);
  livre.soltar();
  q.abrir();
  await e;
  assert.ok(outra.delegacao.vezDoChefe().ok);
});

// ---------------------------------------------------------------- dinheiro, tempo e erro

test("limite do mês: o que não cabe não começa nem gasta cota, e os outros dois seguem", async (t) => {
  // cada um reserva 10 turnos ao preço padrão: 0,492
  const mes = conta(1);
  const p = porta();
  let comecou = 0;
  const a = montar(t, { host: { mes }, especialistas: [esp("leitor")], roteiro: async () => (comecou++, await p.aberta, entrega()) });
  const ctx = a.ctxDe("alto");
  const todas = [1, 2, 3].map((i) => a.pede(ctx, "leitor", `tarefa ${i}`));
  await ate(() => comecou === 2, "dois começarem");
  const recusado = await Promise.race(todas);
  assert.equal(recusado.parou, "mes");
  assert.match(recusado.texto, /^erro: leitor não começou\. O que resta/);
  p.abrir();
  assert.deepEqual((await Promise.all(todas)).map((r) => r.estado).sort(), ["falhou", "ok", "ok"]);
  assert.equal(ctx.delegacoes, 2);
  assert.equal(mes.uso().reservadoUsd, 0);
  assert.equal(a.equipe.desligados.size, 0);
  // a reserva de quem chamou é usada e continua aberta para ele soltar
  const r = mes.reservar({ usd: 0.6, agente: "app" });
  assert.ok(r.ok);
  a.specs.length = 0;
  assert.equal((await a.pede(ctx, "leitor", "revisão", {}, undefined, { automatico: true, reservaMes: r.id })).estado, "ok");
  assert.equal(a.specs[0].reservaMes, r.id);
  assert.ok(Math.abs(mes.uso().reservadoUsd - 0.6) < 1e-9);
});

test("o saldo ou o tempo acaba com dois rodando: os dois param antes do próximo turno e entregam parcial", async (t) => {
  for (const motivo of ["tempo", "mes"] as const) {
    let limite = 30;
    let acabou = false;
    const mes = new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });
    const p = porta();
    let comecou = 0;
    const a = montar(t, {
      host: { mes },
      especialistas: [esp("leitor")],
      roteiro: async ({ n }) => {
        assert.equal(n, 0, "nenhum turno depois do limite");
        if (++comecou === 2) p.abrir();
        await p.aberta;
        if (motivo === "tempo") acabou = true;
        else limite = 0;
        return usa("list_dir", { path: "." });
      },
    });
    const ctx = { ...a.ctxDe("medio"), tempoEsgotado: () => acabou };
    for (const r of await Promise.all([a.pede(ctx, "leitor", "um"), a.pede(ctx, "leitor", "dois")])) {
      assert.equal(r.estado, "parcial");
      assert.equal(r.parou, motivo);
      assert.match(r.texto, motivo === "tempo" ? /limite de tempo/ : /limite do mês/);
      assert.equal(r.turnos, 1);
    }
    assert.equal(mes.uso().reservadoUsd, 0);
    assert.equal(a.equipe.desligados.size, 0, "não é falha dele");
  }
});

test("limite do mês no meio de um turno: não troca para o modelo de reserva e vira entrega parcial", async (t) => {
  let trocou = 0;
  const sem: TurnDriver = { model: "a", turn: async () => { throw new LimiteMensalError("O limite do mês acabou."); } };
  const d = driverComReserva(sem, { model: "b", turn: async () => turno(entrega()) }, () => trocou++);
  await assert.rejects(d.turn({ messages: [] } as unknown as Context, {}), LimiteMensalError);
  assert.equal(trocou, 0);
  const a = montar(t, { especialistas: [esp("leitor", { modeloReserva: "pesado" })], roteiro: () => { throw new LimiteMensalError("O limite do mês acabou."); } });
  const r = await a.pede(a.ctxDe("medio"), "leitor", "x");
  assert.equal(r.parou, "mes");
  assert.equal(r.estado, "parcial");
  assert.equal(r.modelo, "leitor/medium");
});

test("erro ao criar o motorista, ao tirar a foto ou no meio: solta área, vaga e reserva, e não deixa ninguém 'trabalhando'", async (t) => {
  for (const onde of ["motorista", "foto", "meio"]) {
    const mes = conta(30);
    let quebrado = true;
    const a = montar(t, {
      especialistas: [construtor("implementador")],
      roteiro: () => {
        if (quebrado) throw new Error("400 pedido recusado");
        return entrega({ estado: "parcial" });
      },
      host: { mes },
    });
    const { driver } = a.h;
    a.h.driver = (s) => {
      if (onde === "motorista" && quebrado) throw new Error("nenhum perfil tem modelo");
      return driver(s);
    };
    a.h.snapshot = async () => {
      if (onde === "foto" && quebrado) throw new Error("git ausente");
      return undefined;
    };
    const ctx = { ...a.ctxDe("alto"), regras: { ...TABELA_NIVEIS.alto, simultaneos: 1 } };
    const r = await a.pede(ctx, "implementador", "x");
    assert.equal(r.estado, "falhou", onde);
    assert.match(r.texto, /falhou\. Motivo: /);
    assert.equal(mes.uso().reservadoUsd, 0, onde);
    assert.ok([...a.equipe.ativos.values()].every((x) => x.estado === "error"), onde);
    quebrado = false;
    assert.equal((await a.pede(ctx, "implementador", "y")).estado, "parcial", onde);
  }
});

// ---------------------------------------------------------------- modelo, esforço e custo

test("modelo, esforço e reserva chegam ao motorista; o custo sai com cache e fonte", async (t) => {
  const mes = conta(30);
  const a = montar(t, { host: { mes }, especialistas: [esp("leitor", { modelo: "openai/o3", modeloReserva: "pesado", esforco: "high" })] });
  await a.pede(a.ctxDe("medio"), "leitor", "x");
  assert.deepEqual(a.specs.map((s) => [s.modelo, s.tier, s.esforco]), [["openai/o3", "medium", "high"], [undefined, "heavy", "high"]]);
  assert.ok(a.specs[0].reservaMes && a.specs[0].reservaMes === a.specs[1].reservaMes);
  assert.deepEqual(a.custos.map((c) => [c.input, c.cacheRead, c.cacheWrite, c.fonte]), [[10, 7, 3, "table"]]);
  a.specs.length = 0;
  const r = await a.pede(a.ctxDe("medio"), "leitor", "y", {}, undefined, { automatico: true, modelo: { modelo: "google/gemini", esforco: "low" } });
  assert.deepEqual([a.specs[0].modelo, a.specs[0].esforco, r.modelo], ["google/gemini", "low", "google/gemini"]);
});

test("hostDoProjeto: especialista leva modelo e esforço ao provedor, e o turno do demo entra uma vez na conta do mês", async (t) => {
  const cfg = loadConfig();
  const mes = new LimiteMensal(":memory:", { limite: () => 30, simulado: () => true });
  const deps = (llm: Llm) => ({ projeto: "p", cfg: () => cfg, makeLlm: () => llm, agentesDirs: [], skillsDirs: [], tipo: () => "web" }) as unknown as DepsConversa;
  const spec: SpecDriver = { agente: "leitor", papel: "pesquisador", tier: "light", modelo: "openai/o3", esforco: "low", ferramentas: ["bash"], roteiro: () => "oi", reservaMes: "r1" };

  const pedidos: AgentDriverSpec[] = [];
  hostDoProjeto(deps({ mode: "live", agentDriver: (s: AgentDriverSpec) => (pedidos.push(s), {}) } as unknown as Llm)).driver(spec);
  assert.deepEqual([pedidos[0].modelo, pedidos[0].reasoning, pedidos[0].projeto, pedidos[0].reservaMes], ["openai/o3", "low", "p", "r1"]);

  const r = mes.reservar({ usd: 1, agente: "leitor" });
  assert.ok(r.ok);
  const d = hostDoProjeto(deps(new Llm(cfg, "demo", { mes }))).driver({ ...spec, reservaMes: r.id });
  const { usage } = await d.turn({ systemPrompt: "s", messages: [{ role: "user", content: "oi", timestamp: 0 }] }, {});
  assert.ok(usage.costUsd > 0);
  assert.ok(Math.abs(mes.uso().gastoUsd - usage.costUsd) < 1e-9);
  assert.equal(driverDemo(spec, cfg).model, "openai/o3");
  t.diagnostic(`turno do demo: US$ ${usage.costUsd}`);
});

test("o índice de guias é por agente: o explorador não vê nem abre skill de `ui`", () => {
  const cfg = loadConfig();
  const agentes = mkdtempSync(join(tmpdir(), "armes-agentes-"));
  try {
    writeFileSync(join(agentes, "ui.md"), "---\nnome: UI\nquando_usar: tela\nferramentas: [read_file]\nguias: [guia-hardware]\n---\ncorpo\n");
    const host = hostDoProjeto({
      projeto: "p", cfg: () => cfg, tipo: () => "web",
      agentesDirs: [{ dir: join(ROOT, "agentes"), origem: "armes" }, { dir: agentes, origem: "usuario" }],
      skillsDirs: [join(ROOT, "agentes", "skills")],
    } as unknown as DepsConversa);
    const nomes = (para?: string) => host.skills(para).indice().map((s) => s.name);
    assert.ok(nomes("ui").includes("hallmark") && nomes("ui").includes("guia-hardware"), nomes("ui").join());
    assert.ok(!nomes("ui").includes("animate-video"), "de outro especialista");
    assert.ok(!nomes("explorador").includes("hallmark"));
    assert.throws(() => host.skills("explorador").carregar("hallmark"), /não é sua/);
    assert.ok(!nomes("chefe").includes("hallmark") && nomes("chefe").includes("guia-hardware"));
    assert.ok(nomes().includes("hallmark"), "sem agente, tudo");
  } finally {
    rmSync(agentes, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- a caixa

const NOVAS = ["capturar_tela", "analisar_imagem", "analisar_site", "web_buscar", "web_ler"];

test("lista do Chefe: na ordem do plano, sem o que a instalação não tem; o especialista só leva as do arquivo dele", async (t) => {
  const pasta = ["read_file", "write_file", "edit_file", "list_dir", "grep", "glob", "bash", "processo"];
  const sem = montar(t);
  assert.deepEqual((await sem.conjunto(undefined)).nomes, pasta);
  const extra = (name: string): ExtraTool => ({ tool: { name, description: "", parameters: {} } as unknown as Tool, run: async () => name });
  const pedidos: (string[] | undefined)[] = [];
  const com = montar(t, {
    host: {
      desktop: {} as never,
      web: { ler: async () => ({ url: "", titulo: "", texto: "", cortado: false }) },
      skills: (para) => ({ indice: () => (para === "chefe" ? [{ name: "g", description: "" }] : []), carregar: (n, arq) => `${n}:${arq}` }),
      mcp: (ids) => (pedidos.push(ids), [extra("mcp__a__x"), extra("mcp__velho__y")]),
      mcpChat: { listar: () => [{ servidor: { id: "a" } }, { servidor: { id: "ui" } }], ferramentas: async (quem: string) => [extra("mcp__a__x"), ...(quem === "ui" ? [extra("mcp__ui__z"), extra("mcp__a-mais__w")] : [])], fechar: async () => {} } as never,
    },
  });
  const chefe = await com.conjunto(undefined);
  assert.deepEqual(chefe.nomes, [...pasta, ...NOVAS.filter((n) => n !== "web_buscar"), "usar_skill", "mcp__a__x", "mcp__velho__y"]);
  assert.equal((await chefe.usar("usar_skill", { nome: "g", arquivo: "ref/a.md#2" }))!.text, "g:ref/a.md#2");
  const ui = await com.conjunto(esp("ui", { ferramentas: ["read_file", "capturar_tela", "web_buscar"], mcp: ["a", "ui", "velho"] }));
  assert.deepEqual(ui.nomes, ["read_file", "capturar_tela", "mcp__a__x", "mcp__ui__z", "mcp__velho__y"]);
  assert.deepEqual(pedidos.at(-1), ["velho"], "id nos dois lugares: vale o do catálogo");
  assert.equal(await ui.usar("write_file", { path: "x", content: "" }), undefined);
  // servidor ligado com o agente já trabalhando
  assert.equal((await (await com.conjunto(esp("leitor", { mcp: ["a"] }))).usar("mcp__a__x", {}))!.text, "mcp__a__x");
  assert.equal(await (await com.conjunto(esp("leitor"))).usar("mcp__a__x", {}), undefined, "o cabeçalho dele não pede este servidor");
});

test("ferramenta nova não passa pela política das cinco antigas, mas faz a própria conferência", async (t) => {
  const a = montar(t, { host: { modoPermissao: () => "plan" } });
  mkdirSync(join(a.dir, "src"));
  writeFileSync(join(a.dir, "src", "a.ts"), "um\ndois\ntrês\nquatro\n");
  writeFileSync(join(a.dir, ".env"), "CHAVE=dois");
  assert.match(await a.n.workspace(new AbortController().signal, { nome: "x" }).execAsync("grep", { pattern: "dois" }), /ferramenta desconhecida: grep/);
  const c = await a.conjunto(undefined);
  assert.equal((await c.usar("glob", { pattern: "*.ts" }))!.text.split("\n")[0], "src/a.ts");
  assert.match((await c.usar("grep", { pattern: "dois|três", modo: "linhas" }))!.text, /^src\/a\.ts\n2:dois\n3:três/);
  assert.match((await c.usar("read_file", { path: ".env" }))!.text, /^erro: .*segredo/);
  assert.match((await c.usar("read_file", { path: "src/a.ts", offset: 4 }))!.text, /^4\tquatro/);
  assert.match((await c.usar("write_file", { path: "b.ts", content: "x" }))!.text, /^erro: bloqueado/);
  assert.deepEqual(c.feito.lidos, [{ path: "src/a.ts", de: 2, ate: 3 }, { path: "src/a.ts", de: 4, ate: 4 }], "o que o grep mostrou também foi lido");
  assert.deepEqual(linhasDoGrep("a.ts\n1:x\n--\n7-y\n8:z\n\n9-b.ts\n9:w\n[aviso]"), [{ path: "a.ts", de: 1, ate: 1 }, { path: "a.ts", de: 7, ate: 8 }, { path: "9-b.ts", de: 9, ate: 9 }]);
});

test("quem só leu prova com o trecho lido; o que ele não abriu é descartado", async (t) => {
  const a = montar(t, {
    especialistas: [esp("leitor")],
    roteiro: ({ n }) => (n === 0 ? usa("read_file", { path: "a.ts", offset: 2, limit: 2 }) : entrega({ evidencias: [{ arquivo: "a.ts", linhas: "2-3", mostra: "x" }, { arquivo: "a.ts", linhas: "4", mostra: "y" }] })),
  });
  writeFileSync(join(a.dir, "a.ts"), "1\n2\n3\n4\n");
  const r = await a.pede(a.ctxDe("medio"), "leitor", "x");
  assert.match(r.texto, /Evidências conferidas:\n- a\.ts:2-3/);
  assert.match(r.texto, /descartadas .*a\.ts:4/);
  assert.deepEqual(r.feito.lidos, [{ path: "a.ts", de: 2, ate: 3 }]);
});

test("resultado de 200 mil caracteres de MCP volta cortado, e o texto inteiro abre com read_file", async (t) => {
  const grande = `INICIO\n${"linha comum 😀\n".repeat(14_000)}FIM`;
  assert.ok(grande.length > 200_000);
  const a = montar(t, { host: { mcp: () => [{ tool: { name: "mcp__x__y", description: "", parameters: {} } as unknown as Tool, run: async () => ({ text: grande, images: [{ type: "image" as const, data: "AA", mimeType: "image/png" }] }) }] } });
  const c = await a.conjunto(undefined);
  const r = (await c.usar("mcp__x__y", {}))!;
  assert.ok(r.text.length <= 50_000, String(r.text.length));
  assert.ok(r.text.startsWith("INICIO") && r.text.endsWith("FIM"));
  assert.ok(r.text.isWellFormed(), "nenhum emoji cortado ao meio");
  assert.equal(r.images?.length, 1);
  const arquivo = /\.scratch\/saida-\w+\.txt/.exec(r.text)![0];
  assert.equal(readFileSync(join(a.dir, arquivo), "utf8"), grande);
  assert.match((await c.usar("read_file", { path: arquivo, offset: 9_000, limit: 1 }))!.text, /^9000\tlinha comum/);
  const b = (await c.usar("bash", { command: "node -e \"process.stdout.write('x'.repeat(60000)); process.exit(3)\"" }))!.text;
  assert.ok(b.length <= 30_000 && /\[exit 3\]$/.test(b) && /\.scratch\/saida-/.test(b), b.slice(-100));
  assert.ok(c.feito.rodados[0].saida.length > 60_000, "a evidência guarda a saída inteira");
});

test("bash dos agentes pergunta antes de usar a rede, mesmo no modo autônomo; a conferência continua negando", async (t) => {
  const a = montar(t);
  const c = await a.conjunto(undefined);
  assert.match((await c.usar("bash", { command: "curl https://example.com" }))!.text, /^erro: requer aprovação/);
  assert.match((await c.usar("bash", { command: "npm install x", segundo_plano: true }))!.text, /^erro: requer aprovação/);
  assert.equal(a.perguntas.length, 2);
  assert.ok(c.feito.rodados.every((r) => !r.ok), "recusado não é evidência");
  const daConferencia = a.n.workspace(new AbortController().signal, { nome: "Armes" });
  assert.match(await daConferencia.execAsync("bash", { command: "curl https://example.com" }), /^erro: bloqueado/);
  assert.equal(a.perguntas.length, 2);
  // o que os especialistas recebem é o mesmo
  const b = montar(t, { especialistas: [esp("leitor")], roteiro: ({ n }) => (n === 0 ? usa("bash", { command: "curl https://example.com" }) : entrega()) });
  await b.pede(b.ctxDe("medio"), "leitor", "x");
  assert.equal(b.perguntas.length, 1);
});

test("segundo plano: o processo aparece na conversa, `processo` o vê, e fechar o encerra", async (t) => {
  const a = montar(t);
  const c = await a.conjunto(undefined);
  assert.deepEqual(a.caixa.processos(), []);
  const r = (await c.usar("bash", { command: "node -e \"console.log('no ar'); setInterval(() => {}, 1000)\"", segundo_plano: true }))!.text;
  assert.match(r, /^processo p1 em segundo plano/);
  assert.equal(a.caixa.processos()[0].id, "p1");
  assert.match((await c.usar("processo", { id: "p1", acao: "ver" }))!.text, /^p1 rodando/);
  await a.caixa.fechar();
  assert.deepEqual(a.caixa.processos(), []);
});

test("domínios liberados são um conjunto só por trabalho, e a imagem segue o modelo em uso", async (t) => {
  let modelo = "ve";
  const vistos: boolean[] = [];
  const a = montar(t, { permitir: true, host: { veImagem: (m) => m === "ve", web: { ler: async (url) => ({ url, titulo: "", texto: "oi", cortado: false }) } } });
  const ctx = novoCtx("m", "raiz", "x");
  const um = await a.conjunto(undefined, ctx);
  await um.usar("web_ler", { url: "https://example.com/a" });
  await (await a.conjunto(esp("leitor", { ferramentas: ["web_ler"] }), ctx)).usar("web_ler", { url: "https://example.com/b" });
  assert.equal(a.perguntas.length, 1, "liberado uma vez, vale para o trabalho todo");
  assert.ok(ctx.dominios?.has("example.com"));
  writeFileSync(join(a.dir, "x.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  const c = await a.conjunto(undefined, ctx, () => modelo);
  vistos.push(!!(await c.usar("read_file", { path: "x.png" }))!.images);
  modelo = "nao-ve";
  vistos.push(!!(await c.usar("read_file", { path: "x.png" }))!.images);
  assert.deepEqual(vistos, [true, false]);
});

// ---------------------------------------------------------------- leitor que grava, revisor do app

test("explorador que grava pelo bash vira aviso na entrega; com outro gravando ao lado, não acusa ninguém", async (t) => {
  const p = porta();
  const a = montar(t, {
    git: true,
    especialistas: [esp("explorador"), construtor("implementador")],
    roteiro: async ({ agente, pedido, n }) => {
      if (agente === "implementador") return await p.aberta, entrega({ estado: "parcial" });
      if (n === 0) return usa("bash", { command: /só lê/.test(pedido) ? "ls && cat a.txt" : "node -e \"require('fs').writeFileSync('nota.txt','x'+Date.now())\"" });
      return entrega();
    },
  });
  writeFileSync(join(a.dir, "a.txt"), "a");
  let fotos = 0;
  const { snapshot } = a.h;
  a.h.snapshot = (r) => (fotos++, snapshot(r));
  const ctx = a.ctxDe("alto");
  const limpo = await a.pede(ctx, "explorador", "só lê");
  assert.equal(fotos, 0, "comando que só lê não custa uma foto");
  assert.doesNotMatch(limpo.texto, /mudou a pasta/);
  assert.equal(ctx.escreveu, false);
  const r = await a.pede(ctx, "explorador", "grava");
  assert.ok(existsSync(join(a.dir, "nota.txt")));
  assert.match(r.texto, /explorador só lê, mas um comando dele mudou a pasta: nota\.txt/);
  assert.equal(ctx.escreveu, true, "as conferências do trabalho olham o que ele gravou");
  const escritor = a.pede(ctx, "implementador", "ao lado");
  await ate(() => a.specs.some((s) => s.agente === "implementador"), "o escritor começar");
  assert.doesNotMatch((await a.pede(ctx, "explorador", "grava de novo")).texto, /mudou a pasta/);
  p.abrir();
  await escritor;
});

test("chamado pelo app, o revisor encerra com `relatar_revisao`, o relato volta cru e nada disso gasta cota", async (t) => {
  const achados = [{ gravidade: "grave", arquivo: "a.ts" }];
  let sistema = "";
  let ferramentas: string[] = [];
  const a = montar(t, {
    especialistas: [esp("revisor-codigo", { grupo: "revisar", aPartirDe: "alto" })],
    roteiro: ({ ctx }) => {
      sistema = ctx.systemPrompt ?? "";
      ferramentas = (ctx.tools ?? []).map((x) => x.name);
      return usa("relatar_revisao", { estado: "parcial", achados, nao_conferido: ["o login"] });
    },
  });
  const ctx = a.ctxDe("medio");
  const r = await a.pede(ctx, "revisor-codigo", "revise", {}, undefined, { automatico: true, encerrarCom: TOOL_RELATAR_REVISAO });
  assert.deepEqual(r.relato, { estado: "parcial", achados, nao_conferido: ["o login"] });
  assert.equal(r.estado, "parcial");
  assert.ok(ferramentas.includes("relatar_revisao") && !ferramentas.includes("entregar"));
  assert.match(sistema, /termine com `relatar_revisao`/);
  assert.equal(ctx.delegacoes, 0);
  const no = a.raiz().filhos[0];
  assert.equal(no.nivel, "medio");
  assert.deepEqual((no.entrega as { relato: unknown }).relato, r.relato);
  assert.doesNotMatch((no.entrega as { resumo: string }).resumo, /relatar_revisao/, "a pessoa lê este resumo");
});

// ---------------------------------------------------------------- o que a conferência da tarefa achou

const GRAVA_PELO_BASH = "node -e \"require('fs').mkdirSync('src',{recursive:true});require('fs').writeFileSync('src/novo.ts','export const a = '+Date.now()+';')\"";

test("quem estava na fila não começa depois de 'terminar mais simples', do teto do projeto ou de ser desligado", async (t) => {
  for (const motivo of ["simplificar", "teto", "desligado"] as const) {
    const mes = conta(30);
    let teto: string | undefined;
    const p = porta();
    let comecou = 0;
    const a = montar(t, { especialistas: [esp("leitor"), construtor("implementador")], host: { mes, tetoAtingido: () => teto }, roteiro: async () => (comecou++, await p.aberta, entrega({ estado: "parcial" })) });
    const ctx: MsgCtx = { ...a.ctxDe("alto"), regras: { ...TABELA_NIVEIS.alto, simultaneos: 1 }, trabalho: { contadores: { cotas: 1 } } as MsgCtx["trabalho"] };
    const rodando = a.pede(ctx, "leitor", "um");
    await ate(() => comecou === 1, "o primeiro começar");
    const espera = a.pede(ctx, "implementador", "dois");
    await assentar();
    if (motivo === "simplificar") ctx.trabalho!.simplificar = true;
    else if (motivo === "teto") teto = "o projeto chegou ao teto";
    else a.equipe.desligados.add("implementador");
    p.abrir();
    assert.equal((await rodando).estado, "parcial", "quem já rodava termina");
    const r = await espera;
    assert.match(r.texto, { simplificar: /terminar mais simples/, teto: /teto\. Nada novo começa/, desligado: /desligado nesta conversa/ }[motivo]);
    assert.equal(comecou, 1, motivo);
    assert.equal(ctx.delegacoes, 1, "a que não começou não gasta cota");
    assert.equal(mes.uso().reservadoUsd, 0);
    assert.ok(a.delegacao.vezDoChefe().ok, "a área dela foi solta");
  }
});

test("parada depois de um `entregar` que ainda ia ser conferido: a entrega sai parcial, não ok", async (t) => {
  let acabou = false;
  const a = montar(t, {
    especialistas: [construtor("implementador")],
    roteiro: ({ n }) => {
      if (n === 0) return usa("write_file", { path: "src/a.ts", content: "x" });
      // a segunda entrega é aceita, e o laço devolve o turno para ele rodar os testes: aí o tempo acaba
      if (n === 2) acabou = true;
      return entrega();
    },
  });
  const r = await a.pede({ ...a.ctxDe("alto"), tempoEsgotado: () => acabou }, "implementador", "x");
  assert.equal(r.turnos, 3);
  assert.equal(r.parou, "tempo");
  assert.equal(r.estado, "parcial", r.texto);
  assert.match(r.texto, /Pendente:\n- parou no teto/);
});

test("quem grava só pelo bash: a lista de arquivos diz, a revisão de antes deixa de valer e 'ok' sem comando citado volta", async (t) => {
  const a = montar(t, {
    git: true,
    especialistas: [construtor("implementador")],
    roteiro: ({ pedido, n }) => (n === 0 ? usa("bash", { command: /só testa/.test(pedido) ? "node -e \"console.log('passou')\"" : GRAVA_PELO_BASH }) : entrega()),
  });
  const ctx = { ...a.ctxDe("alto"), revisado: true };
  const limpo = await a.pede(ctx, "implementador", "só testa");
  assert.equal(limpo.turnos, 2, "não gravou: a entrega vale de primeira");
  assert.deepEqual([limpo.arquivos, ctx.escreveu, ctx.revisado], [[], false, true]);
  const r = await a.pede(ctx, "implementador", "grava");
  assert.equal(r.turnos, 3, "a primeira entrega foi devolvida");
  assert.deepEqual(r.arquivos, ["src/novo.ts"]);
  assert.match(r.texto, /Arquivos mudados: src\/novo\.ts/);
  assert.deepEqual([ctx.escreveu, ctx.revisado], [true, false]);
});

test("quem grava e muda arquivo fora das áreas dele pelo bash: o Chefe lê quais; com outro gravando ao lado, não acusa ninguém", async (t) => {
  const p = porta();
  const FORA = GRAVA_PELO_BASH.replace(/"$/, ";require('fs').writeFileSync('config.json','{}'+Date.now())\"");
  const a = montar(t, {
    git: true,
    especialistas: [construtor("implementador"), construtor("api", ["api/**"])],
    roteiro: async ({ agente, pedido, n }) => {
      if (agente === "api") return await p.aberta, entrega({ estado: "parcial" });
      if (n === 0) return usa("bash", { command: /dentro/.test(pedido) ? GRAVA_PELO_BASH : FORA });
      if (/falha/.test(pedido)) throw new Error("400 pedido recusado");
      return entrega({ evidencias: [{ comando: "node", resultado: "x" }] });
    },
  });
  const ctx = a.ctxDe("alto");
  assert.doesNotMatch((await a.pede(ctx, "implementador", "dentro")).texto, /fora das áreas/);
  const r = await a.pede(ctx, "implementador", "grava");
  assert.match(r.texto, /Mudou também, fora das áreas dele: config\.json\. Confira/);
  assert.deepEqual(r.arquivos, ["src/novo.ts"], "a lista de sempre continua só com o que é dele");
  assert.match((await a.pede(ctx, "implementador", "grava e falha")).texto, /src\/novo\.ts.*fora das áreas dele: config\.json/);
  const outro = a.pede(ctx, "api", "ao lado");
  await ate(() => a.specs.some((s) => s.agente === "api"), "o outro começar");
  assert.doesNotMatch((await a.pede(ctx, "implementador", "grava de novo")).texto, /fora das áreas/);
  p.abrir();
  await outro;
});

test("especialista que grava pelo bash e depois falha não passa em branco", async (t) => {
  for (const e of [esp("explorador"), construtor("implementador")]) {
    const a = montar(t, {
      git: true,
      especialistas: [e],
      roteiro: ({ n }) => {
        if (n === 0) return usa("bash", { command: GRAVA_PELO_BASH });
        throw new Error("400 pedido recusado");
      },
    });
    const ctx = { ...a.ctxDe("alto"), revisado: true };
    const r = await a.pede(ctx, e.id, "x");
    assert.equal(r.estado, "falhou");
    assert.match(r.texto, /src\/novo\.ts/, e.id);
    assert.deepEqual([ctx.escreveu, ctx.revisado], [true, false], e.id);
  }
});

test("Revisor que parou antes do primeiro turno não conta como revisão", async (t) => {
  let acabou = true;
  const a = montar(t, { especialistas: [esp("revisor-codigo", { grupo: "revisar", aPartirDe: "alto" })], roteiro: () => entrega({ estado: "parcial" }) });
  const ctx: MsgCtx = { ...a.ctxDe("alto"), escreveu: true, tempoEsgotado: () => acabou };
  const r = await a.pede(ctx, "revisor-codigo", "revise", {}, undefined, { automatico: true });
  assert.deepEqual([r.parou, r.turnos, ctx.revisado, ctx.houveRevisao], ["tempo", 0, false, false]);
  acabou = false;
  await a.pede(ctx, "revisor-codigo", "revise", {}, undefined, { automatico: true });
  assert.deepEqual([ctx.revisado, ctx.houveRevisao, ctx.revisaoParcial], [true, true, true]);
});

test("Revisor chamado antes de alguém gravar não conta como revisão da mudança que vem depois", async (t) => {
  const a = montar(t, { especialistas: [esp("revisor-codigo", { grupo: "revisar", aPartirDe: "alto" })] });
  const ctx = a.ctxDe("alto");
  await a.pede(ctx, "revisor-codigo", "como está o login hoje?");
  assert.deepEqual([ctx.revisado, ctx.houveRevisao], [false, false]);
  ctx.escreveu = true;
  await a.pede(ctx, "revisor-codigo", "revise a mudança");
  assert.deepEqual([ctx.revisado, ctx.houveRevisao], [true, true]);
});

test("comando que não chegou ao fim (tempo esgotado, ainda em segundo plano) não é evidência; o que falhou é", async (t) => {
  const a = montar(t);
  const c = await a.conjunto(undefined);
  await c.usar("bash", { command: "sleep 20", timeout_ms: 300 });
  await c.usar("bash", { command: "node -e \"setInterval(() => {}, 1000)\"", segundo_plano: true });
  await c.usar("bash", { command: "echo erro: 1 falhou; exit 1" });
  assert.deepEqual(c.feito.rodados.map((r) => r.ok), [false, false, true], c.feito.rodados.map((r) => r.saida).join("\n---\n"));
});

test("grava_em com a própria raiz vale para a pasta toda", () => {
  for (const raiz of [".", "./"]) assert.deepEqual(areasDoPedido(["**"], [raiz]), ["**"]);
  assert.deepEqual(areasDoPedido(["src/**"], ["src//api/", "src/./tela"]), ["src/api/**", "src/tela", "src/tela/**"]);
});

test("área em ordem de chegada: quem cruza com um que já espera não passa na frente dele", async (t) => {
  const p = porta();
  const ordem: string[] = [];
  const a = montar(t, {
    especialistas: [construtor("implementador")],
    roteiro: async ({ pedido }) => {
      const quem = /primeiro|segundo|terceiro/.exec(pedido)![0];
      ordem.push(quem);
      if (quem === "primeiro") await p.aberta;
      return entrega({ estado: "parcial" });
    },
  });
  const ctx = a.ctxDe("alto");
  const todos = [["primeiro", "src/api"], ["segundo", "src/**"], ["terceiro", "src/tela"]].map(([quem, area]) => a.pede(ctx, "implementador", quem, { grava_em: [area] }));
  await ate(() => ordem.length > 0, "o primeiro começar");
  await assentar();
  assert.deepEqual(ordem, ["primeiro"]);
  p.abrir();
  await Promise.all(todos);
  assert.deepEqual(ordem, ["primeiro", "segundo", "terceiro"]);
});

test("quem gravou e tenta encerrar sem conferir é lembrado uma vez só, e as skills do arquivo dele vão no texto de sistema", async (t) => {
  let sistema = "";
  const a = montar(t, {
    especialistas: [{ ...construtor("implementador"), skills: ["guia-x"] }],
    host: { skills: () => ({ indice: () => [], carregar: (n) => `CORPO DE ${n}` }) },
    roteiro: ({ n, ctx }) => ((sistema = ctx.systemPrompt ?? ""), n === 0 ? usa("write_file", { path: "src/a.ts", content: "x" }) : [{ type: "text", text: "pronto" }]),
  });
  const r = await a.pede(a.ctxDe("alto"), "implementador", "x");
  assert.equal(r.turnos, 3, "gravou, foi lembrado, encerrou");
  assert.match(r.texto, /Parou sem entregar\. Última resposta: pronto/);
  assert.match(sistema, /CORPO DE guia-x/);
});

test("comando rodado antes da última gravação não prova como ficou: o 'ok' volta com o motivo", async (t) => {
  let devolucao = "";
  const conferir = usa("bash", { command: "echo conferi" });
  const comProva = () => entrega({ evidencias: [{ comando: "echo conferi", resultado: "conferi" }] });
  const a = montar(t, {
    especialistas: [construtor("implementador")],
    roteiro: ({ n, ctx }) => {
      if (n === 3) devolucao = ultimoResultado(ctx);
      return [conferir, usa("write_file", { path: join(a.dir, "src", "a.ts"), content: "x" }), comProva(), conferir, comProva()][n];
    },
  });
  const r = await a.pede(a.ctxDe("alto"), "implementador", "x");
  assert.match(devolucao, /rodou antes da última gravação/);
  assert.equal(r.estado, "ok", r.texto);
  assert.deepEqual(r.arquivos, ["src/a.ts"], "caminho absoluto sai como os outros");
});

test("Parar só este agente, depois de ele entregar e antes da última conferência: parcial, sem derrubar os outros", async (t) => {
  const a = montar(t, {
    especialistas: [construtor("implementador"), esp("leitor")],
    roteiro: ({ agente, n }) => {
      if (agente === "leitor") return entrega();
      if (n === 0) return usa("write_file", { path: "src/a.ts", content: "x" });
      if (n === 3) for (const x of a.equipe.ativos.values()) if (x.agente === "implementador") x.ctrl.abort();
      return entrega();
    },
  });
  const ctx = a.ctxDe("alto");
  const [r, outro] = await Promise.all([a.pede(ctx, "implementador", "x"), a.pede(ctx, "leitor", "y")]);
  assert.deepEqual([r.parou, r.estado, outro.estado], ["usuario", "parcial", "ok"], r.texto);
  assert.ok(a.delegacao.vezDoChefe().ok);
});

test("escritor que começa com o leitor já em andamento: o que mudou não é cobrado do leitor", async (t) => {
  const leitorGravou = porta();
  const escritorComecou = porta();
  const a = montar(t, {
    git: true,
    especialistas: [esp("explorador"), construtor("implementador")],
    roteiro: async ({ agente, n }) => {
      if (agente === "implementador") return escritorComecou.abrir(), entrega({ estado: "parcial" });
      if (n === 0) return usa("bash", { command: GRAVA_PELO_BASH });
      leitorGravou.abrir();
      await escritorComecou.aberta;
      return entrega();
    },
  });
  const ctx = a.ctxDe("alto");
  const leitor = a.pede(ctx, "explorador", "grava");
  await leitorGravou.aberta;
  await a.pede(ctx, "implementador", "ao lado");
  assert.doesNotMatch((await leitor).texto, /mudou a pasta/);
  assert.equal(ctx.escreveu, true);
});

test("gravação do Chefe pela caixa: conta como escrita e derruba a revisão; ler não conta como escrita", async (t) => {
  const a = montar(t);
  for (const [nome, args, escreveu] of [["bash", { command: "ls" }, false], ["read_file", { path: "a.ts" }, false], ["bash", { command: "echo x > a.ts" }, true], ["write_file", { path: "a.ts", content: "x" }, true]] as const) {
    const ctx = { ...novoCtx("m", "raiz", "x"), revisado: true };
    await (await a.conjunto(undefined, ctx)).usar(nome, args);
    assert.equal(ctx.escreveu, escreveu, JSON.stringify(args));
    if (escreveu) assert.equal(ctx.revisado, false, JSON.stringify(args));
  }
});

test("servidor MCP que cai não derruba o agente: nem ao listar as ferramentas, nem ao chamar uma", async (t) => {
  const cai = async () => { throw new Error("servidor caiu"); };
  const a = montar(t, {
    host: {
      mcp: () => [{ tool: { name: "mcp__x__y", description: "", parameters: {} } as unknown as Tool, run: cai }],
      mcpChat: { listar: () => [], ferramentas: cai, fechar: async () => {} } as never,
    },
  });
  a.ctxDe("medio");
  const c = await a.conjunto(undefined);
  assert.ok(c.nomes.includes("mcp__x__y") && c.nomes.includes("read_file"));
  assert.equal((await c.usar("mcp__x__y", {}))!.text, "erro: servidor caiu");
  assert.equal(await c.usar("mcp__nao__existe", {}), undefined);
});

test("hostDoProjeto repassa cada peça opcional do contrato, e a ausente fica ausente", () => {
  const cfg = loadConfig();
  const base = { projeto: "p", cfg: () => cfg, tipo: () => "web", agentesDirs: [], skillsDirs: [] } as unknown as DepsConversa;
  const pecas = ["mes", "preco", "veImagem", "trabalhos", "modeloDoChefe", "segundoRevisor", "desktop", "web", "mcpChat", "textosDoChefe", "compararTestes", "conferenciaLiberada", "liberarConferencia", "bancoDeProcessos", "agora", "limiteUsd", "tetoAtingido"] as const satisfies readonly (keyof HostConversa)[];
  const marcas = Object.fromEntries(pecas.map((k) => [k, { marca: k }]));
  const cheio = hostDoProjeto({ ...base, ...marcas } as unknown as DepsConversa);
  const vazio = hostDoProjeto(base);
  for (const k of pecas) {
    assert.equal(cheio[k], marcas[k], k);
    assert.ok(!(k in vazio), k);
  }
});

test("pasta de guias fora das do Armes passa pelo filtro de conteúdo importado; a do app não", () => {
  const raiz = mkdtempSync(join(tmpdir(), "armes-guias-"));
  try {
    const longo = `---\nname: longo\ndescription: guia longo\n---\n${"regra\n".repeat(450)}`;
    const abrir = (pasta: string) => {
      mkdirSync(join(raiz, pasta, "longo"), { recursive: true });
      writeFileSync(join(raiz, pasta, "longo", "SKILL.md"), longo);
      const deps = { projeto: "p", tipo: () => "web", agentesDirs: [{ dir: join(raiz, "app"), origem: "armes" }, { dir: join(raiz, "meus"), origem: "usuario" }], skillsDirs: [join(raiz, pasta)] };
      return () => hostDoProjeto(deps as unknown as DepsConversa).skills().carregar("longo");
    };
    assert.match(abrir("app/skills")(), /regra/);
    assert.throws(abrir("meus/skills"), /Excesso de linhas/);
    assert.throws(abrir("aplicativo"), /Excesso de linhas/, "nome parecido não basta: na dúvida, é de fora");
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test("vaga em ordem de chegada, mesmo quando quem chegou depois tem um limite maior", async (t) => {
  const p = porta();
  const ordem: string[] = [];
  const a = montar(t, { especialistas: [esp("leitor")], roteiro: async ({ pedido }) => (ordem.push(/um|dois|tres/.exec(pedido)![0]), await p.aberta, entrega()) });
  const com = (simultaneos: number) => ({ ...a.ctxDe("alto"), regras: { ...TABELA_NIVEIS.alto, simultaneos } });
  const todos = [a.pede(com(2), "leitor", "um"), a.pede(com(1), "leitor", "dois"), a.pede(com(2), "leitor", "tres")];
  await ate(() => ordem.length > 0, "o primeiro começar");
  await assentar();
  assert.deepEqual(ordem, ["um"]);
  p.abrir();
  assert.ok((await Promise.all(todos)).every((r) => r.estado === "ok"));
  assert.deepEqual(ordem, ["um", "dois", "tres"]);
});
