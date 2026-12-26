/**
 * A conta do mês e o gancho no `Llm` (T1.2 de docs/PLANO-IMPLEMENTACAO-NIVEIS.md, regras em 2.6). Sem rede e sem modelo: os
 * provedores são falsos, e o relógio e o modo entram por parâmetro.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test, type TestContext } from "node:test";
import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";
import { AgentLoopError, runAgentLoop, type AgentLoopOptions, type TurnDriver } from "../src/agent/loop.js";
import { RegistroConversa } from "../src/conversa/registro.js";
import { loadConfig } from "../src/core/config.js";
import { estimarTurno, LimiteMensalError, type UsoDoMes } from "../src/core/conta-mes.js";
import { explicarFalha, textoDaFalha } from "../src/core/falhas.js";
import { Llm, LlmAbortError } from "../src/core/llm.js";
import { ProjectStore } from "../src/projects/store.js";
import { classifyFailure } from "../src/providers/failure.js";
import { ProviderAbortError, ProviderError, type GenerateRequest, type Provider, type ProviderUsage, type TurnRequest } from "../src/providers/types.js";
import { LimiteMensal, type OpcoesLimiteMensal } from "../src/tecnicas/limite-mensal.js";

const pastas: string[] = [];
const arquivo = () => {
  const d = mkdtempSync(join(tmpdir(), "armes-mes-"));
  pastas.push(d);
  return join(d, "armes.db");
};
// a versão com promessa tenta de novo de verdade: a síncrona desiste no primeiro EPERM, com o Windows ainda soltando o arquivo do banco
after(async () => {
  for (const d of pastas) await rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const DEZ = new Date(2026, 11, 10, 12).getTime();

/** Conta com o limite, o modo e o relógio na mão do teste. */
function conta(o: { limite?: number; simulado?: boolean; agora?: number; passo?: number; db?: string | DatabaseSync; semente?: OpcoesLimiteMensal["semente"] } = {}) {
  const m = { limite: o.limite ?? 10, simulado: o.simulado ?? false, agora: o.agora ?? DEZ };
  const db = o.db instanceof DatabaseSync ? o.db : new DatabaseSync(o.db ?? ":memory:");
  const mes = new LimiteMensal(db, { limite: () => m.limite, simulado: () => m.simulado, agora: () => m.agora, ...(o.passo ? { passo: () => o.passo! } : {}), ...(o.semente ? { semente: o.semente } : {}) });
  const linhas = () => db.prepare("SELECT * FROM gastos_mes ORDER BY id").all() as Record<string, unknown>[];
  return { m, db, mes, linhas };
}
const gasta = (mes: LimiteMensal, usd: number, o: { reserva?: string; projeto?: string; simulado?: boolean } = {}) => mes.registrar({ usd, agente: "a", modelo: "x/y", ...o });
const abre = (mes: LimiteMensal, usd: number) => {
  const r = mes.reservar({ usd, agente: "a" });
  if (!r.ok) assert.fail(r.motivo);
  return r.id;
};
const perto = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} devia ser ${b}`);
/** Ouvinte que guarda o que recebeu; `ve` diz se o aviso apareceu para alguém. */
function ouvir(mes: LimiteMensal, ve = true) {
  const recebidos: { u: UsoDoMes; cruzou80: boolean; projeto?: string }[] = [];
  const sair = mes.onMudanca((u, o) => {
    recebidos.push({ u, ...o });
    return ve && o.cruzou80;
  });
  return { recebidos, sair, avisos: () => recebidos.filter((r) => r.cruzou80).length };
}
function calar(t: TestContext) {
  return t.mock.method(console, "error", () => {}).mock;
}

// ---------------------------------------------------------------- a conta

test("duas reservas em paralelo que só cabem uma: a segunda é recusada, e entra quando a primeira solta", async () => {
  const { mes } = conta({ limite: 1 });
  const pedir = async () => mes.reservar({ usd: 0.6, agente: "a" });
  const [a, b] = await Promise.all([pedir(), pedir()]);
  assert.ok(a.ok);
  assert.ok(!b.ok);
  assert.match(b.motivo, /^O limite do mês/);
  assert.equal(mes.motivoParaNaoComecar(), undefined, "ainda há 0,40 livres");
  mes.soltar(a.id);
  assert.ok((await pedir()).ok);
});

test("reservas que somam exatamente o limite cabem, mesmo com erro de ponto flutuante; aí nada novo começa", () => {
  const { mes } = conta({ limite: 0.3 });
  abre(mes, 0.1);
  abre(mes, 0.2);
  assert.equal(mes.reservar({ usd: 0.01, agente: "a" }).ok, false);
  assert.match(mes.motivoParaNaoComecar()!, /comprometido/);
  assert.equal(mes.uso().atingido, false, "reservado não é gasto");
});

test("o que resta não cobre um passo: é limite atingido, com o mesmo motivo de quando acaba, e um limite maior religa", () => {
  const { m, mes } = conta({ limite: 30, passo: 0.05 });
  gasta(mes, 29.95);
  assert.deepEqual([mes.uso().atingido, mes.motivoParaNaoComecar()], [false, undefined], "o último passo ainda cabe");
  gasta(mes, 0.01);
  const u = mes.uso();
  assert.equal(u.atingido, true);
  perto(u.restanteUsd, 0.04);
  assert.match(mes.motivoParaNaoComecar()!, /^O limite do mês acabou\./);
  const r = mes.reservar({ usd: 0.05, agente: "a" });
  assert.equal(!r.ok && r.motivo, mes.motivoParaNaoComecar());
  m.limite = 40;
  assert.deepEqual([mes.uso().atingido, mes.motivoParaNaoComecar()], [false, undefined]);
});

test("não coube por causa da reserva de outro: o motivo não é que o limite acabou", () => {
  const { mes } = conta({ limite: 10, passo: 0.05 });
  gasta(mes, 0.6);
  abre(mes, 9.2);
  const pedir = (usd: number) => {
    const r = mes.reservar({ usd, agente: "a" });
    return r.ok ? "" : r.motivo;
  };
  assert.match(pedir(1), /comprometido/);
  assert.match(pedir(9.5), /não cobre/, "nem sozinho caberia");
  assert.equal(mes.uso().atingido, false);
});

test("gasto acima da reserva passa a reter do resto, e o que resta é sempre o limite menos o gasto", () => {
  const { mes } = conta({ limite: 10 });
  const id = abre(mes, 2);
  gasta(mes, 1.5, { reserva: id });
  let u = mes.uso();
  assert.deepEqual([u.gastoUsd, u.reservadoUsd, u.restanteUsd], [1.5, 0.5, 8.5]);
  gasta(mes, 1.5, { reserva: id });
  u = mes.uso();
  assert.deepEqual([u.gastoUsd, u.reservadoUsd, u.restanteUsd], [3, 0, 7]);
  gasta(mes, 9, { reserva: id });
  assert.equal(mes.uso().restanteUsd, 0);
});

test("garantir: aumenta a retenção quando cabe, recusa quando não cabe, e reserva solta não garante nada", () => {
  const { m, mes } = conta({ limite: 1 });
  const id = abre(mes, 0.2);
  gasta(mes, 0.2, { reserva: id });
  assert.equal(mes.garantir(id, 0.5), true);
  perto(mes.uso().reservadoUsd, 0.5);
  assert.equal(mes.garantir(id, 0.3), true);
  perto(mes.uso().reservadoUsd, 0.5);
  assert.equal(mes.garantir(id, 0.81), false);
  assert.equal(mes.garantir(id, NaN), false);
  perto(mes.uso().reservadoUsd, 0.5);
  // o limite baixou com o agente trabalhando: o que ele já retinha deixa de valer
  m.limite = 0.4;
  assert.equal(mes.garantir(id, 0.3), false);
  m.limite = 1;
  mes.soltar(id);
  assert.equal(mes.garantir(id, 0.01), false);
});

test("com garantir antes de cada turno, três agentes juntos não passam do limite por mais de um turno cada", async () => {
  const ESTIMADO = 0.07;
  const agente = async (mes: LimiteMensal, custo: number) => {
    const r = mes.reservar({ usd: 0.2, agente: "a" });
    if (!r.ok) return;
    try {
      const passo = fauxAssistantMessage([fauxToolCall("nada", {})], { stopReason: "toolUse" });
      const usage = { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, costUsd: custo };
      const driver: TurnDriver = { model: "m", turn: async () => (gasta(mes, custo, { reserva: r.id }), { message: passo, usage }) };
      const fim = await runAgentLoop(driver, laco(), { exec: async () => "ok", check: () => (mes.garantir(r.id, ESTIMADO) ? null : "mes") });
      assert.equal(fim.stopReason, "mes");
    } finally {
      mes.soltar(r.id);
    }
  };
  // turno que custa o estimado: o limite nunca é passado; turno que custa mais: passa, no pior caso, do que ele custou a mais
  for (const [custo, sobra] of [[ESTIMADO, 0], [0.2, 3 * 0.2]]) {
    const { mes } = conta({ limite: 1 });
    await Promise.all([1, 2, 3].map(() => agente(mes, custo)));
    const { gastoUsd, reservadoUsd } = mes.uso();
    assert.ok(gastoUsd > 0.75 && gastoUsd <= 1 + sobra + 1e-9, `gastou ${gastoUsd}`);
    assert.equal(reservadoUsd, 0);
  }
});

test("soltar duas vezes, ou o que não existe, não devolve saldo a mais", () => {
  const { mes } = conta({ limite: 10 });
  const a = abre(mes, 3);
  abre(mes, 2);
  mes.soltar(a);
  mes.soltar(a);
  mes.soltar("não existe");
  assert.equal(mes.uso().reservadoUsd, 2);
  // turno em voo que termina depois do Parar: conta como gasto, sem ressuscitar a reserva
  gasta(mes, 1, { reserva: a });
  assert.deepEqual([mes.uso().gastoUsd, mes.uso().reservadoUsd], [1, 2]);
});

test("valor estranho não abre brecha: NaN e infinito não reservam, custo negativo não devolve saldo, limite ilegível para tudo", () => {
  const { m, mes } = conta({ limite: 10 });
  assert.equal(mes.reservar({ usd: NaN, agente: "a" }).ok, false);
  assert.equal(mes.reservar({ usd: Infinity, agente: "a" }).ok, false);
  abre(mes, -5);
  gasta(mes, 1);
  for (const usd of [-3, NaN, Infinity]) gasta(mes, usd);
  assert.deepEqual([mes.uso().gastoUsd, mes.uso().restanteUsd], [1, 9]);
  m.limite = NaN;
  assert.equal(mes.uso().atingido, true);
  assert.equal(mes.reservar({ usd: 0.01, agente: "a" }).ok, false);
});

test("80%: avisa uma vez, continua avisado depois de reabrir o banco, e volta a avisar com limite maior", () => {
  const db = arquivo();
  const a = conta({ limite: 10, db });
  const oa = ouvir(a.mes);
  gasta(a.mes, 7.9, { projeto: "p1" });
  assert.equal(oa.avisos(), 0);
  gasta(a.mes, 0.1, { projeto: "p1" });
  gasta(a.mes, 0.1, { projeto: "p2" });
  assert.equal(oa.avisos(), 1);
  assert.equal(oa.recebidos.find((r) => r.cruzou80)!.projeto, "p1");
  assert.equal(a.mes.uso().aviso80, true);
  a.db.close();

  const b = conta({ limite: 10, db });
  const ob = ouvir(b.mes);
  gasta(b.mes, 0.1);
  assert.equal(ob.avisos(), 0);
  b.m.limite = 20;
  b.mes.limiteMudou();
  assert.equal(ob.avisos(), 0, "8,20 de 20 ainda é pouco");
  gasta(b.mes, 8);
  gasta(b.mes, 0.1);
  assert.equal(ob.avisos(), 1);
  b.db.close();
});

test("80%: ninguém ouvindo, ouvinte que não mostrou ou que quebrou, e o aviso sai no próximo gasto", (t) => {
  const { mes } = conta({ limite: 10 });
  gasta(mes, 8);
  const escondido = ouvir(mes, false);
  gasta(mes, 0.1);
  assert.equal(escondido.avisos(), 1);
  escondido.sair();
  const erros = calar(t);
  const sair = mes.onMudanca(() => {
    throw new Error("tela fechada");
  });
  gasta(mes, 0.1);
  assert.equal(erros.callCount(), 1);
  const visivel = ouvir(mes);
  gasta(mes, 0.1);
  sair();
  gasta(mes, 0.1);
  assert.equal(visivel.avisos(), 1);
  perto(mes.uso().gastoUsd, 8.4);
  assert.equal(escondido.recebidos.length, 1, "quem saiu não ouve mais");
});

test("baixar o limite avisa na hora; soltar conta o reservado de novo à tela sem repetir aviso", () => {
  const { m, mes } = conta({ limite: 30 });
  const o = ouvir(mes);
  gasta(mes, 9);
  m.limite = 10;
  mes.limiteMudou();
  assert.equal(o.avisos(), 1);
  assert.equal(o.recebidos.at(-1)!.u.limiteUsd, 10);
  const id = abre(mes, 0.5);
  mes.soltar(id);
  assert.equal(o.recebidos.at(-1)!.u.reservadoUsd, 0);
  assert.equal(o.avisos(), 1);
});

test("virada de mês no calendário local, com reserva aberta atravessando", (t) => {
  const antes = process.env.TZ;
  t.after(() => {
    if (antes === undefined) delete process.env.TZ;
    else process.env.TZ = antes;
  });
  // a oeste de Greenwich o mês UTC vira antes do local; a leste, depois
  for (const [tz, dezembro, janeiro, reinicia] of [
    ["America/Sao_Paulo", "2027-01-01T02:59:59Z", "2027-01-01T03:00:00Z", "2027-01-01T03:00:00.000Z"],
    ["Asia/Tokyo", "2026-12-31T14:59:59Z", "2026-12-31T15:00:00Z", "2026-12-31T15:00:00.000Z"],
  ]) {
    process.env.TZ = tz;
    const { m, mes, linhas } = conta({ limite: 1, agora: Date.parse(dezembro) });
    assert.equal(mes.uso().mes, "2026-12", tz);
    assert.equal(mes.uso().reiniciaEm, reinicia, tz);
    const id = abre(mes, 0.5);
    gasta(mes, 0.2, { reserva: id });
    gasta(mes, 0.5);
    assert.equal(mes.garantir(id, 0.4), false);

    m.agora = Date.parse(janeiro);
    const u = mes.uso();
    assert.deepEqual([u.mes, u.gastoUsd, u.atingido, u.aviso80], ["2027-01", 0, false, false], tz);
    perto(u.reservadoUsd, 0.3); // o que falta gastar dela sai do mês novo
    assert.equal(mes.garantir(id, 0.4), true);
    gasta(mes, 0.4, { reserva: id });
    mes.soltar(id);
    perto(mes.uso().gastoUsd, 0.4);
    assert.equal(mes.uso().reservadoUsd, 0);
    assert.deepEqual(linhas().map((l) => l.mes), ["2026-12", "2026-12", "2027-01"]);
  }
});

test("demo e real são duas contas, e a troca de modo com o app aberto muda qual aparece", () => {
  const { m, mes, linhas } = conta({ limite: 10, simulado: true });
  gasta(mes, 9);
  assert.deepEqual([mes.uso().gastoUsd, mes.uso().simulado], [9, true]);
  // a chave chegou
  m.simulado = false;
  assert.deepEqual([mes.uso().gastoUsd, mes.uso().simulado], [0, false]);
  gasta(mes, 2);
  assert.deepEqual([mes.uso().gastoUsd, mes.uso().restanteUsd], [2, 8]);
  // e saiu
  m.simulado = true;
  assert.equal(mes.uso().gastoUsd, 9);
  assert.deepEqual(linhas().map((l) => [l.usd, l.simulado]), [[9, 1], [2, 0]]);
});

test("reserva segue quem gasta por ela, e não o modo do app: tirar a chave não solta um agente real do limite", () => {
  const { m, mes } = conta({ limite: 1 });
  const id = abre(mes, 0.3);
  gasta(mes, 0.3, { reserva: id, simulado: false });
  gasta(mes, 0.6, { simulado: false });
  m.simulado = true;
  assert.equal(mes.uso().gastoUsd, 0);
  assert.equal(mes.garantir(id, 0.2), false, "na conta real só cabe 0,10");
  assert.equal(mes.reservar({ usd: 0.2, agente: "a", simulado: false }).ok, false);
  assert.equal(mes.reservar({ usd: 0.2, agente: "a" }).ok, true, "a conta simulada está vazia");
  // reservado no demo e nunca usado: quem vai gastar é o modelo real que acabou de entrar
  const guardada = abre(mes, 0.5);
  m.simulado = false;
  assert.equal(mes.garantir(guardada, 0.2), false);
});

test("semente: entra uma vez só, na conta real, mesmo abrindo em demo e mesmo vazia", () => {
  const db = arquivo();
  const pedidos: number[] = [];
  const semente = (desde: number) => {
    pedidos.push(desde);
    return [{ usd: 4, agente: "antes do limite mensal" }, { usd: 0, agente: "nada" }, { usd: 1, agente: "antes do limite mensal, origem não registrada" }];
  };
  const a = conta({ db, simulado: true, semente });
  assert.equal(a.mes.uso().gastoUsd, 0);
  a.m.simulado = false;
  assert.equal(a.mes.uso().gastoUsd, 5);
  assert.deepEqual(a.linhas().map((l) => [l.agente, l.usd, l.simulado, l.mes]), [["antes do limite mensal", 4, 0, "2026-12"], ["antes do limite mensal, origem não registrada", 1, 0, "2026-12"]]);
  a.db.close();
  const b = conta({ db, semente });
  assert.equal(b.mes.uso().gastoUsd, 5);
  assert.deepEqual(pedidos, [new Date(2026, 11, 1).getTime()]);
  b.db.close();

  // sem nada a trazer na estreia: na segunda abertura as medições já têm o que esta conta registrou
  const vazio = arquivo();
  conta({ db: vazio, semente: () => [] }).db.close();
  const c = conta({ db: vazio, semente });
  assert.equal(c.mes.uso().gastoUsd, 0);
  c.db.close();
});

test("semente que falha não marca a estreia: a próxima abertura tenta de novo", () => {
  const db = arquivo();
  assert.throws(() => conta({ db, semente: () => { throw new Error("medições ilegíveis"); } }), /ilegíveis/);
  const b = conta({ db, semente: () => [{ usd: 2, agente: "antes" }] });
  assert.equal(b.mes.uso().gastoUsd, 2);
  b.db.close();
});

test("excluir projeto não devolve saldo", () => {
  const ps = new ProjectStore(":memory:");
  const { mes } = conta({ db: ps.conexao });
  gasta(mes, 3, { projeto: "p1" });
  new RegistroConversa(ps.conexao).removerProjeto("p1");
  ps.deleteProject("p1");
  assert.equal(mes.uso().gastoUsd, 3);
});

test("banco que recusa a gravação: o gasto conta em memória, não lança, e entra uma vez só quando o banco volta", (t) => {
  const { db, mes, linhas } = conta({ limite: 10 });
  const erros = calar(t);
  db.exec("CREATE TRIGGER cheio BEFORE INSERT ON gastos_mes BEGIN SELECT RAISE(ABORT, 'disco cheio'); END");
  gasta(mes, 4);
  gasta(mes, 5);
  assert.equal(erros.callCount(), 2);
  assert.equal(linhas().length, 0);
  assert.equal(mes.uso().gastoUsd, 9);
  assert.equal(mes.reservar({ usd: 2, agente: "a" }).ok, false);
  db.exec("DROP TRIGGER cheio");
  gasta(mes, 0.5);
  assert.deepEqual(linhas().map((l) => l.usd), [4, 5, 0.5]);
  assert.equal(mes.uso().gastoUsd, 9.5);
});

test("arquivo próprio: abre pelo caminho, cria a pasta e lê o gasto de outro processo", () => {
  const db = join(arquivo(), "..", "nova", "armes.db");
  const o = { limite: () => 10, simulado: () => false };
  const a = new LimiteMensal(db, o);
  const b = new LimiteMensal(db, o);
  gasta(a, 6);
  assert.equal(b.uso().gastoUsd, 6);
  a.close();
  b.close();
});

// ---------------------------------------------------------------- o gancho no Llm

function laco(o: Partial<AgentLoopOptions> = {}): AgentLoopOptions {
  return { system: "s", prompt: "p", tools: [], maxTurns: 50, maxUsd: Infinity, repeatWindow: 0, truncateChars: 0, pruneKeep: 0, pruneAboveTokens: 0, stablePrefix: true, retryBaseMs: 1, ...o };
}
const uso = (costUsd: number, o: Partial<ProviderUsage> = {}): ProviderUsage => ({ input: 100, output: 10, cacheRead: 0, cacheWrite: 0, costUsd, costSource: "provider", ...o });

class Falso implements Provider {
  readonly type = "openrouter" as const;
  chamadas = 0;
  constructor(readonly name: string, private age: { turno?: (r: TurnRequest, n: number) => ProviderUsage; texto?: (r: GenerateRequest, n: number) => ProviderUsage }) {}
  async turn(req: TurnRequest) {
    const usage = this.age.turno!(req, this.chamadas++);
    return { message: fauxAssistantMessage("ok", { stopReason: req.signal?.aborted ? "aborted" : "stop" }), usage };
  }
  async generate(req: GenerateRequest) {
    const usage = this.age.texto!(req, this.chamadas++);
    return { text: "ok", model: req.model, usage };
  }
}
function real(mes: LimiteMensal, age: ConstructorParameters<typeof Falso>[1]) {
  const cfg = loadConfig();
  cfg.retry = { attempts: 3, baseMs: 0, maxMs: 0 };
  const falso = new Falso("openrouter", age);
  return { falso, llm: new Llm(cfg, "live", { overrides: { openrouter: falso }, mes }) };
}
const CTX = { messages: [{ role: "user" as const, content: "oi", timestamp: 0 }] };
const CHAMADA = { agent: "Planner", tier: "heavy" as const, system: "s", prompt: "p" };

test("um turno deixa uma linha em gastos_mes: agente demo, roteiro embrulhado, agente real e chamada de texto", async () => {
  const { m, mes, linhas } = conta({ simulado: true });
  const demo = new Llm(loadConfig(), "demo", { mes });
  await demo.agentDriver({ agent: "Implementer", tier: "light", tools: [], projeto: "p1" }).turn(CTX, {});
  assert.equal(linhas().length, 1);
  const roteiro: TurnDriver = { model: "roteiro", turn: async () => ({ message: fauxAssistantMessage("ok"), usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, costUsd: 0.25 } }) };
  await demo.contarNoMes(roteiro, { agente: "chefe", projeto: "p1" }).turn(CTX, {});
  assert.equal(linhas().length, 2);
  await demo.run({ ...CHAMADA, projeto: "p1" });
  assert.equal(linhas().length, 3);
  m.simulado = false;
  const { llm } = real(mes, { turno: () => uso(0.5), texto: () => uso(0.7) });
  await llm.agentDriver({ agent: "chefe", tier: "heavy", tools: [], projeto: "p2" }).turn(CTX, {});
  await llm.run({ ...CHAMADA, projeto: "p2" });
  const l = linhas();
  assert.equal(l.length, 5);
  assert.deepEqual(l.map((x) => [x.agente, x.projeto, x.simulado]), [["Implementer", "p1", 1], ["chefe", "p1", 1], ["Planner", "p1", 1], ["chefe", "p2", 0], ["Planner", "p2", 0]]);
  assert.deepEqual([l[1].usd, l[1].modelo, l[3].usd, l[4].usd, l[4].estimado], [0.25, "roteiro", 0.5, 0.7, 0]);
  assert.ok(Number(l[0].usd) > 0 && Number(l[2].usd) > 0);
  assert.equal(mes.uso().reservadoUsd, 0, "a reserva de cada turno foi solta");
});

test("sem conta do mês, o Llm devolve o próprio motorista", () => {
  const roteiro: TurnDriver = { model: "roteiro", turn: async () => assert.fail("não roda") };
  assert.equal(new Llm(loadConfig(), "demo").contarNoMes(roteiro, { agente: "a" }), roteiro);
});

test("abrir em demo, trocar para real e gastar conta como real, e o contrário também", async () => {
  const { m, mes, linhas } = conta({ limite: 2, simulado: true });
  const demo = new Llm(loadConfig(), "demo", { mes }).agentDriver({ agent: "velho-demo", tier: "light", tools: [] });
  m.simulado = false;
  const { llm, falso } = real(mes, { turno: () => uso(0.2) });
  const vivo = llm.agentDriver({ agent: "chefe", tier: "heavy", tools: [] });
  await vivo.turn(CTX, {});
  gasta(mes, 1.8);
  // o agente demo que ainda termina não gasta dinheiro real, nem é barrado por ele
  await demo.turn(CTX, {});
  assert.deepEqual(linhas().map((l) => [l.agente, l.simulado]), [["chefe", 0], ["a", 0], ["velho-demo", 1]]);
  assert.equal(mes.uso().gastoUsd, 2);
  // a chave saiu com o agente real no meio: o próximo turno dele caberia na conta simulada, mas responde à real
  m.simulado = true;
  await assert.rejects(vivo.turn(CTX, {}), LimiteMensalError);
  assert.equal(falso.chamadas, 1);
});

test("turno que falha depois de cobrar é registrado uma vez; o que falha sem cobrar não inventa valor", async () => {
  const { mes, linhas } = conta();
  const { llm, falso } = real(mes, {
    turno: (_r, n) => {
      if (n === 0) throw new ProviderError("transient", "503 caiu", { status: 503, usage: uso(0.3) });
      if (n === 1) throw new ProviderError("transient", "503 caiu", { status: 503 });
      return uso(0.2);
    },
  });
  const fim = await runAgentLoop(llm.agentDriver({ agent: "chefe", tier: "heavy", tools: [] }), laco(), { exec: async () => "" });
  assert.equal(fim.status, "done");
  assert.equal(falso.chamadas, 3);
  assert.deepEqual(linhas().map((l) => l.usd), [0.3, 0.2]);
  perto(fim.costUsd + fim.apiErrorCostUsd, mes.uso().gastoUsd);
  assert.equal(mes.uso().reservadoUsd, 0);
});

test("com reservaMes o motorista só registra: gasto sai daquela reserva, e ela continua de quem abriu", async () => {
  const { mes } = conta({ limite: 1 });
  const id = abre(mes, 1);
  const { llm } = real(mes, { turno: () => uso(0.4) });
  const d = llm.agentDriver({ agent: "chefe", tier: "heavy", tools: [], reservaMes: id });
  await d.turn(CTX, {});
  perto(mes.uso().reservadoUsd, 0.6);
  assert.equal(mes.garantir(id, 0.6), true);
});

test("o próximo turno reserva pelo custo do último, e três motoristas em paralelo não dividem a mesma folga", async () => {
  const { mes } = conta({ limite: 1 });
  const { llm, falso } = real(mes, { turno: () => uso(0.4) });
  const d = llm.agentDriver({ agent: "chefe", tier: "heavy", tools: [] });
  await d.turn(CTX, {});
  await d.turn(CTX, {}); // 0,40 + 0,60 cabe em 1
  await assert.rejects(d.turn(CTX, {}), LimiteMensalError);
  assert.equal(falso.chamadas, 2);

  const outro = conta({ limite: estimarTurno(undefined, 0) * 1.5 });
  const b = real(outro.mes, { turno: () => uso(0.001) });
  const juntos = await Promise.allSettled([1, 2, 3].map((n) => b.llm.agentDriver({ agent: `e${n}`, tier: "heavy", modelo: "sem/preco", tools: [] }).turn(CTX, {})));
  assert.deepEqual(juntos.map((r) => r.status), ["fulfilled", "rejected", "rejected"]);
});

test("Parar no meio da chamada de texto registra o parcial uma vez, no demo e no real", async () => {
  const { mes, linhas } = conta();
  const ctrl = new AbortController();
  const { llm } = real(mes, {
    texto: () => {
      ctrl.abort();
      throw new ProviderAbortError("metade", uso(0.12));
    },
  });
  await assert.rejects(llm.run({ ...CHAMADA, signal: ctrl.signal }), LlmAbortError);
  assert.deepEqual(linhas().map((l) => [l.usd, l.simulado]), [[0.12, 0]]);
  const c2 = new AbortController();
  await assert.rejects(new Llm(loadConfig(), "demo", { mes }).run({ ...CHAMADA, signal: c2.signal, onDelta: () => c2.abort() }), LlmAbortError);
  assert.deepEqual(linhas().map((l) => l.simulado), [0, 1]);
  assert.equal(mes.uso().reservadoUsd, 0);
});

test("chamada de texto: tentativa paga que falhou entra na conta, tenha a chamada dado certo ou não", async () => {
  const cobrou = () => {
    throw new ProviderError("transient", "503 caiu", { status: 503, usage: uso(0.1) });
  };
  const certo = conta();
  await real(certo.mes, { texto: (_r, n) => (n < 2 ? cobrou() : uso(0.5)) }).llm.run(CHAMADA);
  assert.equal(certo.linhas().length, 1);
  perto(certo.mes.uso().gastoUsd, 0.7);

  // a última veio sem custo do provedor: a estimativa dela não pode apagar o que as outras cobraram
  const estimado = conta();
  await real(estimado.mes, { texto: (_r, n) => (n < 2 ? cobrou() : uso(0, { costSource: "estimated" })) }).llm.run(CHAMADA);
  assert.ok(estimado.mes.uso().gastoUsd > 0.2);
  assert.equal(estimado.linhas()[0].estimado, 1);

  const errado = conta();
  await assert.rejects(real(errado.mes, { texto: cobrou }).llm.run(CHAMADA));
  assert.equal(errado.linhas().length, 1);
  perto(errado.mes.uso().gastoUsd, 0.3);

  const semCobrar = conta();
  await assert.rejects(real(semCobrar.mes, { texto: () => { throw new ProviderError("bad_request", "400 não", { status: 400 }); } }).llm.run(CHAMADA));
  assert.equal(semCobrar.linhas().length, 0);
  assert.equal(semCobrar.mes.uso().reservadoUsd, 0);
});

/** OpenRouter de mentira, pelo provedor de verdade: manda os pedaços e a conexão cai antes do último, que traria a contagem. */
function cai(mes: LimiteMensal, ...deltas: object[]) {
  const cfg = loadConfig();
  cfg.retry = { attempts: 3, baseMs: 0, maxMs: 0 };
  // os modelos da Anthropic usam outro formato, que manda a contagem da entrada logo no começo
  cfg.tiers.heavy = { ...cfg.tiers.heavy, model: "google/gemini-4-carbon" };
  let chamadas = 0;
  const fetch = (async () => {
    chamadas++;
    const fila = deltas.map((delta) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`);
    // sem adiantar leitura: o erro jogaria fora o pedaço que ninguém leu ainda
    const body = new ReadableStream<Uint8Array>(
      {
        pull(c) {
          const x = fila.shift();
          if (x === undefined) c.error(new Error("socket hang up"));
          else c.enqueue(new TextEncoder().encode(x));
        },
      },
      { highWaterMark: 0 },
    );
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof globalThis.fetch;
  return { llm: new Llm(cfg, "live", { env: { OPENROUTER_API_KEY: "chave-falsa" }, fetch, mes }), chamadas: () => chamadas };
}
const TEXTO = { role: "assistant", content: "meia resposta" };
const FERRAMENTA = { role: "assistant", tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: "bash", arguments: '{"command":"ls' } }] };
const RACIOCINIO = { role: "assistant", reasoning: "pensando" };

test("conexão que cai sem contagem: turno que já trouxe texto, ferramenta ou raciocínio entra estimado; vazio não inventa", async () => {
  for (const [nome, delta] of Object.entries({ TEXTO, FERRAMENTA, RACIOCINIO })) {
    const { mes, linhas } = conta({ limite: 30 });
    const d = cai(mes, delta).llm.agentDriver({ agent: "chefe", tier: "heavy", tools: [], projeto: "p1" });
    await assert.rejects(d.turn(CTX, {}), (e: unknown) => e instanceof ProviderError && e.retryable && e.usage?.costSource === "estimated", nome);
    assert.deepEqual(linhas().map((l) => [l.projeto, l.estimado, l.simulado]), [["p1", 1, 0]], nome);
    assert.ok(Number(linhas()[0].usd) > 0, nome);
    assert.equal(mes.uso().reservadoUsd, 0, nome);
  }
  const vazio = conta({ limite: 30 });
  await assert.rejects(cai(vazio.mes).llm.agentDriver({ agent: "chefe", tier: "heavy", tools: [] }).turn(CTX, {}), (e: unknown) => e instanceof ProviderError && e.usage === undefined);
  assert.equal(vazio.linhas().length, 0);
});

test("conexão que cai sem contagem no laço: cada tentativa repetida deixa a sua linha, e a medição do laço bate com a conta", async () => {
  const { mes, linhas } = conta({ limite: 30 });
  const { llm, chamadas } = cai(mes, FERRAMENTA);
  const erro = await runAgentLoop(llm.agentDriver({ agent: "chefe", tier: "heavy", tools: [] }), laco({ maxRetries: 2 }), { exec: async () => "" }).then(() => assert.fail("devia falhar"), (e: unknown) => e);
  assert.ok(erro instanceof AgentLoopError);
  assert.deepEqual([chamadas(), linhas().length], [3, 3]);
  perto(erro.partial.apiErrorCostUsd, mes.uso().gastoUsd);
});

test("conexão que cai sem contagem na chamada de texto: com texto entrou estimado uma vez, sem texto não inventa", async () => {
  const com = conta({ limite: 30 });
  let visto = "";
  await assert.rejects(cai(com.mes, TEXTO).llm.run({ ...CHAMADA, onDelta: (d) => (visto += d) }), /no meio da resposta/);
  assert.equal(visto, "meia resposta");
  assert.deepEqual(com.linhas().map((l) => [l.estimado, Number(l.usd) > 0]), [[1, true]]);
  const sem = conta({ limite: 30 });
  await assert.rejects(cai(sem.mes).llm.run(CHAMADA));
  assert.equal(sem.linhas().length, 0);
  assert.equal(sem.mes.uso().reservadoUsd, 0);
});

test("turno parado sem contagem do provedor: a captura de tela no histórico não vira dólares de base64", async () => {
  const { mes, linhas } = conta({ limite: 30 });
  const { llm } = real(mes, { turno: () => uso(0, { input: 0, output: 0 }) });
  const imagem = { type: "image" as const, data: "A".repeat(4_000_000), mimeType: "image/png" };
  await llm.agentDriver({ agent: "chefe", tier: "heavy", tools: [] }).turn({ messages: [{ role: "user", content: [{ type: "text", text: "veja" }, imagem], timestamp: 0 }] }, {});
  assert.equal(linhas()[0].estimado, 1);
  const usd = Number(linhas()[0].usd);
  assert.ok(usd > 0.001 && usd < 0.05, `US$ ${usd}`);
});

test("sem saldo a chamada nem sai, e o laço não repete o limite como falha de rede, seja qual for o valor", async () => {
  // 500, 429 e 503 no texto do erro seriam lidos como código HTTP passageiro
  for (const valor of [30, 429, 500, 503.5]) {
    const { mes, linhas } = conta({ limite: valor });
    gasta(mes, valor);
    const { llm, falso } = real(mes, { turno: () => uso(0.1), texto: () => uso(0.1) });
    let repetiu = 0;
    const erro = await runAgentLoop(llm.agentDriver({ agent: "chefe", tier: "heavy", tools: [] }), laco(), { exec: async () => "", onRetry: () => void repetiu++ }).then(
      () => assert.fail("devia parar"),
      (e: unknown) => e,
    );
    assert.ok(erro instanceof AgentLoopError && erro.cause instanceof LimiteMensalError, String(valor));
    await assert.rejects(llm.run(CHAMADA), LimiteMensalError);
    assert.deepEqual([repetiu, falso.chamadas, linhas().length], [0, 0, 1], String(valor));
  }
});

test("os textos do limite viram falha de orçamento com o que fazer, e nenhum parece falha passageira", () => {
  const cheio = conta({ limite: 1 });
  gasta(cheio.mes, 1);
  const reservado = conta({ limite: 1 });
  abre(reservado.mes, 1);
  const curto = conta({ limite: 1 });
  const naoCabe = curto.mes.reservar({ usd: 2, agente: "a" });
  assert.ok(!naoCabe.ok);
  const textos = [cheio.mes.motivoParaNaoComecar()!, reservado.mes.motivoParaNaoComecar()!, naoCabe.motivo];
  assert.equal(new Set(textos).size, 3);
  assert.match(textos[0], /até 1º? de janeiro/);
  for (const t of [...textos, "O limite do mês acabou (US$ 30)"]) {
    assert.notEqual(classifyFailure(t), "infra", t);
    for (const bruto of [t, `Implementer falhou: ${t}`]) {
      const f = explicarFalha(bruto);
      assert.equal(f.tipo, "orcamento", bruto);
      assert.equal(f.titulo, "Chegou ao limite do mês");
      assert.match(f.acao!, /Aumente o limite mensal em Configurações/);
      assert.ok(f.causa);
    }
  }
  assert.equal(textoDaFalha(explicarFalha(textos[0])).match(/limite do mês/g)!.length, 1, "não repete a mesma frase");
  // o teto da execução e o crédito do provedor continuam com o texto deles
  assert.match(explicarFalha("orçamento de US$ 0.50 esgotado").titulo, /execução/);
  assert.equal(explicarFalha("a falhou: openrouter: 402: key's monthly limit").tipo, "credito");
});
