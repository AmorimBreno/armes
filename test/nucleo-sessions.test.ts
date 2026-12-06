import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadConfig, loadWorkflow } from "../src/core/config.js";
import { Llm, type LlmCall } from "../src/core/llm.js";
import { Session } from "../src/core/session.js";
import { LEGACY_SESSION, Store } from "../src/core/store.js";

/** T16: sessões (conversas) com seq próprio, retomada, fila de mensagens durante a execução. */

const FINAL = ["done", "stopped", "interrupted", "rejected", "error"];
const db = () => join(mkdtempSync(join(tmpdir(), "armes-sess-")), "armes.db");

/** Sessão com o workflow padrão (plano → aprovação → implementação) e um modelo de resposta imediata. */
function setup(store: Store = new Store(":memory:")) {
  const cfg = loadConfig();
  const llm = new Llm(cfg, "demo");
  const calls: LlmCall[] = [];
  llm.run = async (c) => {
    calls.push(c);
    await new Promise((r) => setTimeout(r, 5));
    const text = c.agent === "Commander-router" ? (/criar|implementar/i.test(c.prompt.split("Mensagem do usuário:").pop() ?? "") ? "TAREFA: x" : `resposta a ${c.prompt.length}`) : `saída de ${c.agent}`;
    return { text, model: "m", usage: { input: 10, output: 5, costUsd: 0.001 } };
  };
  const session = new Session(cfg, loadWorkflow(cfg), llm, store, { project: mkdtempSync(join(tmpdir(), "armes-proj-")) });
  const events: any[] = [];
  session.subscribe((e: any) => events.push(e));
  const until = (pred: (e: any) => boolean) =>
    new Promise<any>((ok) => {
      const hit = events.find(pred);
      if (hit) return ok(hit);
      const off = session.subscribe((e: any) => pred(e) && (off(), ok(e)));
    });
  const idle = async () => {
    for (let i = 0; i < 200 && session.info().busy; i++) await new Promise((r) => setTimeout(r, 10));
  };
  return { session, store, events, calls, until, idle };
}

test("sessões: todo evento gravado leva a sessão e um seq próprio; nova conversa abre sessão nova com seq a partir de 1", async () => {
  const s = setup();
  const first = s.session.sessionId;
  s.session.send("oi");
  await s.idle();
  const a = s.events.filter((e) => e.seq);
  assert.ok(a.length >= 2);
  assert.ok(a.every((e) => e.session === first));
  assert.deepEqual(a.map((e) => e.sseq), a.map((_, i) => i + 1));
  assert.equal(s.session.newConversation(), true);
  const second = s.session.sessionId;
  assert.notEqual(second, first);
  const conv = s.events.filter((e) => e.type === "conversation").pop();
  assert.equal(conv.session, second);
  assert.equal(conv.sseq, 1);
  // deltas (não gravados) também levam a sessão, para o SSE filtrado
  assert.deepEqual(s.session.sessionHistory(first).map((e) => e.seq), a.map((_, i) => i + 1), "SSE por sessão usa o seq da sessão");
  assert.equal(s.session.sessionHistory(first, 1).length, a.length - 1);
});

test("lista de sessões: título da 1ª mensagem, custo de execuções + conversa, atual e quantidade de execuções", async () => {
  const s = setup();
  s.session.send("oi, tudo bem?");
  await s.idle();
  const a = s.session.sessionId;
  s.session.newConversation();
  s.session.subscribe((e: any) => e.type === "approval" && e.status === "pending" && queueMicrotask(() => s.session.decide({ kind: "approve" })));
  s.session.startTask("criar uma CLI");
  const run = (await s.until((e) => e.type === "run" && FINAL.includes(e.run.status))).run;
  await s.idle();
  assert.equal(run.session, s.session.sessionId);
  const list = s.session.sessions();
  assert.deepEqual(list.map((x) => x.current), [true, false]);
  const [cur, old] = list;
  assert.equal(cur.title, "criar uma CLI");
  assert.equal(cur.runs, 1);
  assert.ok(Math.abs(cur.totalUsd - run.totalUsd) < 1e-9);
  assert.equal(cur.status, "idle");
  assert.equal(old.id, a);
  assert.equal(old.title, "oi, tudo bem?");
  assert.ok(Math.abs(old.totalUsd - 0.001) < 1e-9, "custo da conversa com o Commander entra na sessão");
  assert.ok(cur.project);
});

test("retomar sessão: os próximos eventos vão para ela e a memória curta do Commander volta", async () => {
  const s = setup();
  s.session.send("meu projeto se chama Zebra");
  await s.idle();
  const a = s.session.sessionId;
  s.session.newConversation();
  s.session.send("outra coisa");
  await s.idle();
  const r = s.session.resumeSession(a);
  assert.equal(r.ok, true);
  assert.equal(s.session.sessionId, a);
  const ev = s.events.filter((e) => e.type === "session").pop();
  assert.equal(ev.action, "resumed");
  assert.equal(ev.info.id, a);
  assert.equal(ev.session, a);
  s.calls.length = 0;
  s.session.send("qual é o nome do projeto?");
  await s.idle();
  const router = s.calls.find((c) => c.agent === "Commander-router")!;
  assert.match(router.prompt, /Zebra/, "a conversa da sessão retomada volta ao contexto");
  assert.doesNotMatch(router.prompt, /outra coisa/, "a outra sessão não vaza");
  assert.equal(s.session.sessionHistory(a).pop()!.type, "message");
  assert.deepEqual(s.session.resumeSession("nao-existe"), { ok: false, reason: "not_found" });
});

test("retomar sessão é recusado durante uma execução", async () => {
  const s = setup();
  const a = s.session.sessionId;
  s.session.newConversation();
  s.session.startTask("criar uma CLI");
  await s.until((e) => e.type === "approval" && e.status === "pending");
  assert.deepEqual(s.session.resumeSession(a), { ok: false, reason: "busy" });
  assert.equal(s.session.sessions().find((x) => x.current)!.status, "waiting");
  s.session.stop();
});

test("fila: mensagens durante a execução ficam na fila (queued) e são atendidas em ordem quando ela termina", async () => {
  const s = setup();
  s.session.startTask("criar uma CLI");
  const ap = await s.until((e) => e.type === "approval" && e.status === "pending");
  assert.deepEqual(s.session.send("primeira"), { queued: true, position: 1 });
  assert.deepEqual(s.session.send("segunda"), { queued: true, position: 2 });
  assert.equal(s.session.info().queue, 2);
  const queued = s.events.filter((e) => e.type === "message" && e.queued);
  assert.deepEqual(queued.map((e) => e.text), ["primeira", "segunda"]);
  assert.ok(!s.calls.some((c) => c.prompt.includes("primeira")), "nada é atendido antes do fim");
  s.session.decide({ kind: "approve" });
  await s.until((e) => e.type === "run" && e.run.id === ap.runId && FINAL.includes(e.run.status));
  await s.until((e) => e.type === "message" && e.id === queued[1].id && !e.queued);
  await s.idle();
  const routed = s.calls.filter((c) => c.agent === "Commander-router").map((c) => c.prompt.split("Mensagem do usuário: ").pop());
  assert.deepEqual(routed, ["primeira", "segunda"]);
  // o mesmo id volta sem queued (upsert na UI)
  const back = s.events.filter((e) => e.type === "message" && e.id === queued[0].id);
  assert.deepEqual(back.map((e) => !!e.queued), [true, false]);
  assert.equal(s.session.info().queue, 0);
});

test("fila: Parar descarta as mensagens que esperavam", async () => {
  const s = setup();
  s.session.startTask("criar uma CLI");
  await s.until((e) => e.type === "approval" && e.status === "pending");
  s.session.send("depois 1");
  s.session.send("depois 2");
  assert.deepEqual(s.session.stop(), { discarded: 2 });
  await s.until((e) => e.type === "run" && FINAL.includes(e.run.status));
  await s.idle();
  assert.equal(s.events.filter((e) => e.type === "message" && e.discarded).length, 2);
  assert.ok(!s.calls.some((c) => /depois/.test(c.prompt)), "mensagens descartadas não são atendidas");
});

test("reabrir o app: a sessão atual volta a ser a do evento mais recente", async () => {
  const file = db();
  const a = setup(new Store(file));
  a.session.newConversation();
  a.session.send("oi");
  await a.idle();
  const sid = a.session.sessionId;
  a.store.close();
  const b = setup(new Store(file));
  assert.equal(b.session.sessionId, sid);
  assert.equal(b.session.sessions().length, 2);
  b.store.close();
});

test("banco antigo: eventos e execuções sem sessão migram para a sessão 'legado' numerados na ordem", () => {
  const file = db();
  const old = new Store(file);
  old.appendEvent(undefined, { type: "message", id: "m1", role: "user", text: "pedido antigo" });
  old.appendEvent("r1", { type: "message", id: "m2", role: "commander", text: "resposta" });
  old.saveRun({ id: "r1", task: "t", workflow: "w", status: "done", iterations: 1, totalUsd: 0.5, activeMs: 1, startedAt: 1 });
  old.close();
  const st = new Store(file);
  const evs = st.sessionEvents(LEGACY_SESSION);
  assert.deepEqual(evs.map((e) => [e.sseq, (e as any).id]), [[1, "m1"], [2, "m2"]]);
  const row = st.getSession(LEGACY_SESSION)!;
  assert.equal(row.title, "pedido antigo");
  assert.equal(row.runsUsd, 0.5);
  assert.equal(st.getRun("r1")!.session, LEGACY_SESSION);
  st.close();
});
