import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fauxText, fauxToolCall, type Context } from "@earendil-works/pi-ai";
import { AuditLog } from "../src/agent/permissions.js";
import type { TurnDriver } from "../src/agent/loop.js";
import { lastToolResult, scriptDriver, type ScriptReply, type TurnScript } from "../src/core/agent-driver.js";
import { loadConfig } from "../src/core/config.js";
import { normalizeGraph, validateGraph } from "../src/core/graph/index.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Session } from "../src/core/session.js";
import { Store } from "../src/core/store.js";
import type { PermissionMode, StopRules } from "../src/core/types.js";

/** L1 + T15 ponta a ponta: nó task com ferramentas no motor de grafo, com roteiros determinísticos (sem chave). */

const FINAL = ["done", "stopped", "interrupted", "rejected", "error"];
const tmp = () => mkdtempSync(join(tmpdir(), "armes-l1-"));

/** Um nó com ferramentas (Implementer, nível light) e o resumo do Commander trocado por um texto fixo (rápido). */
function wf(node: Record<string, unknown> = {}) {
  return normalizeGraph({
    name: "ferramentas",
    state: { out: { type: "text" } },
    nodes: [{ id: "work", type: "task", agent: "Implementer", tier: "light", tools: true, system: "Você é o Implementer.", prompt: "Tarefa: {{task}}", writes: "out", ...node }],
  });
}

interface SetupOpts {
  steps?: (ScriptReply | TurnScript)[];
  node?: Record<string, unknown>;
  mode?: PermissionMode;
  askTimeoutMs?: number;
  stop?: Partial<StopRules>;
  tokensPerSecond?: number;
  now?: () => number;
  driverError?: string;
  store?: Store;
  project?: string;
  driver?: () => TurnDriver;
  approveResume?: boolean;
}

function setup(o: SetupOpts = {}) {
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 50, maxSeconds: 600, ...o.stop };
  const llm = new Llm(cfg, "demo");
  // o resumo do Commander não está em teste aqui: resposta imediata
  llm.run = async (c) => ({ text: `resumo de ${c.agent}`, model: "demo", usage: { input: 10, output: 5, costUsd: 0.0001 } });
  const project = o.project ?? tmp();
  const audit = new AuditLog();
  const specs: any[] = [];
  const store = o.store ?? new Store(":memory:");
  const session = new Session(cfg, wf(o.node), llm, store, {
    project,
    audit,
    permissionMode: o.mode ?? "acceptEdits",
    askTimeoutMs: o.askTimeoutMs,
    now: o.now,
    toolDriver: (spec) => {
      specs.push(spec);
      if (o.driverError) throw new Error(o.driverError);
      if (o.driver) return o.driver();
      return scriptDriver(o.steps ?? ["pronto"], { tokensPerSecond: o.tokensPerSecond ?? 0, model: "modelo-roteiro" });
    },
  });
  const events: any[] = [];
  const finished = new Promise<any>((ok) =>
    session.subscribe((e: any) => {
      events.push(e);
      if (e.type === "run" && FINAL.includes(e.run.status)) ok(e.run);
      if (o.approveResume && e.type === "approval" && e.status === "pending" && e.stepId === "$retomar") queueMicrotask(() => session.decide({ kind: "approve" }));
    }),
  );
  const tools = () => {
    const by = new Map<string, any[]>();
    for (const e of events.filter((x) => x.type === "tool")) by.set(e.callId, [...(by.get(e.callId) ?? []), e]);
    return by;
  };
  const lastTool = (name: string) => events.filter((e) => e.type === "tool" && e.name === name).pop();
  const agent = () => events.filter((e) => e.type === "agent" && e.agent.id !== "commander").pop()?.agent;
  return { cfg, session, store, events, finished, project, audit, specs, tools, lastTool, agent };
}

const call = (name: string, args: Record<string, unknown>, id?: string) => fauxToolCall(name, args, id ? { id } : undefined);

/** Processo vivo? Zumbi (morto, esperando o init recolher, comum em contêiner) conta como morto. */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    return readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1]?.[0] !== "Z";
  } catch {
    return true;
  }
}

test("L1: eventos tool (running → ok) com argumentos e saída cortados, ms e path; o arquivo é gravado na pasta do projeto", async () => {
  const big = "x".repeat(1000);
  const s = setup({
    steps: [[fauxText("Gravo."), call("write_file", { path: "src/a.txt", content: big })], [call("bash", { command: "seq 1 3000" })], "pronto: gravei src/a.txt"],
  });
  s.session.startTask("gravar src/a.txt");
  const run = await s.finished;
  assert.equal(run.status, "done", run.stopReason);
  assert.equal(readFileSync(join(s.project, "src/a.txt"), "utf8"), big);
  const byCall = [...s.tools().values()];
  assert.equal(byCall.length, 2);
  for (const evs of byCall) {
    assert.deepEqual(evs.map((e) => e.status), ["running", "ok"], "upsert por callId: início e fim");
    assert.equal(evs[0].runId, run.id);
    assert.ok(evs[1].ms >= 0);
  }
  const w = s.lastTool("write_file");
  assert.equal(w.path, "src/a.txt");
  assert.equal(w.argsTruncated, true);
  assert.ok(w.args.content.length < 400 && w.args.content.includes("+700 caracteres"));
  const b = s.lastTool("bash");
  assert.equal(b.truncated, true);
  assert.ok(b.outputChars > 4000 && b.output.length < 4200);
  assert.equal(b.path, undefined);
  const a = s.agent();
  assert.deepEqual(a.tools, ["read_file", "write_file", "edit_file", "list_dir", "bash"]);
  assert.match(a.output, /\[ferramenta\] write_file src\/a\.txt/);
  assert.equal(a.model, "modelo-roteiro");
  // a saída do nó (estado) é o último texto do modelo
  assert.ok(s.events.some((e) => e.type === "node" && e.nodeId === "work" && e.status === "done"));
});

test("L1: cada turno é uma chamada paga; Usage do agente traz cacheRead/cacheWrite e a execução soma os turnos", async () => {
  const s = setup({ steps: [[call("list_dir", { path: "." })], [call("list_dir", { path: "." })], "fim"] });
  s.session.startTask("listar");
  const run = await s.finished;
  assert.equal(run.status, "done", run.stopReason);
  const a = s.agent();
  assert.equal(a.turns, 3);
  assert.ok(a.usage.cacheWrite > 0, "o 1º turno grava o prefixo no cache");
  assert.ok(a.usage.cacheRead > 0, "os turnos seguintes leem o prefixo do cache");
  assert.ok(a.usage.input >= a.usage.cacheRead + a.usage.cacheWrite, "input = prompt inteiro (com cache)");
  assert.ok(a.usage.costUsd > 0);
  assert.equal(run.iterations, 4); // 3 turnos + resumo
  assert.ok(Math.abs(run.totalUsd - (a.usage.costUsd + 0.0001)) < 1e-9);
  // o agente aparece com usage a cada turno (UI ao vivo)
  assert.ok(s.events.filter((e) => e.type === "agent" && e.agent.id === a.id && e.agent.turns > 0).length >= 3);
});

test("ask (modo default): pending → permitir → grava; execução em waiting_approval e relógio parado durante a espera", async () => {
  let t = 1_000_000;
  const s = setup({ mode: "default", now: () => t, steps: [[call("write_file", { path: "ola.txt", content: "oi" })], "gravado"] });
  s.session.subscribe((e: any) => {
    if (e.type === "permission" && e.status === "pending")
      setTimeout(() => {
        t += 3_600_000; // o humano leva 1 hora para decidir
        assert.equal(s.session.answerPermission(e.id, true), true);
      }, 5);
  });
  s.session.startTask("criar ola.txt");
  const run = await s.finished;
  assert.equal(run.status, "done", run.stopReason);
  assert.equal(readFileSync(join(s.project, "ola.txt"), "utf8"), "oi");
  const perms = s.events.filter((e) => e.type === "permission");
  assert.deepEqual(perms.map((p) => p.status), ["pending", "allowed"]);
  assert.equal(perms[1].decidedBy, "human");
  assert.equal(perms[0].tool, "write_file");
  assert.match(perms[0].reason, /write_file exige aprovação/);
  assert.equal(perms[0].callId, s.lastTool("write_file").callId);
  assert.ok(s.events.some((e) => e.type === "run" && e.run.status === "waiting_approval"));
  assert.ok(s.events.some((e) => e.type === "agent" && e.agent.status === "waiting"));
  assert.ok(run.activeMs < 60_000, `a espera não conta no tempo ativo (${run.activeMs} ms)`);
  // a auditoria registra a decisão humana com o mesmo id do evento
  const row = s.audit.all().find((r) => r.tool === "write_file")!;
  assert.equal(row.decidedBy, "human");
  assert.equal(row.askId, perms[0].id);
  assert.equal(s.session.answerPermission(perms[0].id, true), false, "pedido já decidido");
});

test("ask negado: o arquivo não é gravado, a ferramenta sai como denied e o agente recebe a recusa", async () => {
  const seen: string[] = [];
  const s = setup({
    mode: "default",
    steps: [[call("write_file", { path: "nao.txt", content: "x" })], (ctx: Context) => (seen.push(lastToolResult(ctx) ?? ""), "não gravei")],
  });
  s.session.subscribe((e: any) => e.type === "permission" && e.status === "pending" && setTimeout(() => s.session.answerPermission(e.id, false), 5));
  s.session.startTask("criar nao.txt");
  const run = await s.finished;
  assert.equal(run.status, "done");
  assert.equal(existsSync(join(s.project, "nao.txt")), false);
  assert.equal(s.lastTool("write_file").status, "denied");
  assert.match(seen[0], /requer aprovação.*negado/);
  assert.deepEqual(s.events.filter((e) => e.type === "permission").map((p) => p.status), ["pending", "denied"]);
});

test("ask sem resposta: expira, nega e a execução continua", async () => {
  const s = setup({ mode: "default", askTimeoutMs: 60, steps: [[call("write_file", { path: "tarde.txt", content: "x" })], "sem permissão"] });
  s.session.startTask("criar tarde.txt");
  const run = await s.finished;
  assert.equal(run.status, "done");
  const perms = s.events.filter((e) => e.type === "permission");
  assert.deepEqual(perms.map((p) => p.status), ["pending", "expired"]);
  assert.equal(perms[1].decidedBy, "timeout");
  assert.equal(perms[0].timeoutMs, 60);
  assert.equal(existsSync(join(s.project, "tarde.txt")), false);
  assert.equal(s.lastTool("write_file").status, "denied");
  assert.equal(s.audit.all().find((r) => r.tool === "write_file")!.decidedBy, "timeout");
  assert.equal(s.session.info().pendingPermissions.length, 0);
});

test("lembrar na sessão: o segundo pedido igual é liberado sem perguntar", async () => {
  const s = setup({
    mode: "default",
    steps: [[call("write_file", { path: "a.txt", content: "1" })], [call("write_file", { path: "b.txt", content: "2" })], "dois arquivos"],
  });
  s.session.subscribe((e: any) => e.type === "permission" && e.status === "pending" && setTimeout(() => s.session.answerPermission(e.id, true, "session"), 5));
  s.session.startTask("dois arquivos");
  await s.finished;
  assert.ok(existsSync(join(s.project, "a.txt")) && existsSync(join(s.project, "b.txt")));
  const perms = s.events.filter((e) => e.type === "permission");
  assert.deepEqual(
    perms.map((p) => [p.status, p.decidedBy ?? null]),
    [
      ["pending", null],
      ["allowed", "human"],
      ["allowed", "remembered"],
    ],
  );
});

test("modo plan: gravar e bash são negados sem perguntar", async () => {
  const s = setup({ mode: "plan", steps: [[call("write_file", { path: "p.txt", content: "x" }), call("bash", { command: "touch q.txt" })], "só li"] });
  s.session.startTask("tentar gravar");
  await s.finished;
  assert.equal(s.events.filter((e) => e.type === "permission").length, 0);
  assert.equal(s.lastTool("write_file").status, "denied");
  assert.equal(s.lastTool("bash").status, "denied");
  assert.ok(!existsSync(join(s.project, "p.txt")) && !existsSync(join(s.project, "q.txt")));
});

test("troca de modo no meio da execução (acceptEdits) vale na próxima chamada", async () => {
  const s = setup({ mode: "default", steps: [[call("write_file", { path: "a.txt", content: "1" })], [call("write_file", { path: "b.txt", content: "2" })], "ok"] });
  s.session.subscribe((e: any) => {
    if (e.type === "permission" && e.status === "pending")
      setTimeout(() => {
        assert.equal(s.session.setPermissionMode("acceptEdits"), true);
        s.session.answerPermission(e.id, true);
      }, 5);
  });
  s.session.startTask("dois arquivos");
  await s.finished;
  assert.equal(s.events.filter((e) => e.type === "permission" && e.status === "pending").length, 1);
  assert.ok(existsSync(join(s.project, "b.txt")));
  assert.equal(s.session.info().permissionMode, "acceptEdits");
  assert.equal(s.session.setPermissionMode("tudo"), false);
});

test("nó com tools: read oferece só leitura; ferramenta fora da lista é negada", async () => {
  let offered: string[] = [];
  const s = setup({
    node: { tools: "read" },
    steps: [(ctx: Context) => ((offered = (ctx.tools ?? []).map((t) => t.name)), [call("write_file", { path: "x.txt", content: "x" })]), "plano"],
  });
  s.session.startTask("planejar");
  await s.finished;
  assert.deepEqual(offered, ["read_file", "list_dir"]);
  const w = s.lastTool("write_file");
  assert.equal(w.status, "denied");
  assert.match(w.output, /não está disponível/);
  assert.equal(existsSync(join(s.project, "x.txt")), false);
  assert.deepEqual(s.specs[0].tools, ["read_file", "list_dir"]);
});

test("Parar no meio do bash mata o processo (e os filhos) e encerra como interrompida", async () => {
  const s = setup({ steps: [[call("bash", { command: "sleep 30 & echo $! > pid.txt; wait; echo fim > depois.txt" })], "não chega aqui"] });
  s.session.subscribe((e: any) => e.type === "tool" && e.status === "running" && setTimeout(() => s.session.stop(), 300));
  const t0 = Date.now();
  s.session.startTask("rodar algo demorado");
  const run = await s.finished;
  assert.ok(Date.now() - t0 < 5000, "não esperou o sleep de 30 s");
  assert.equal(run.status, "interrupted");
  const b = s.lastTool("bash");
  assert.equal(b.status, "error");
  assert.equal(b.interrupted, true);
  const pid = Number(readFileSync(join(s.project, "pid.txt"), "utf8"));
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(alive(pid), false, "o sleep em segundo plano também morreu");
  assert.equal(existsSync(join(s.project, "depois.txt")), false);
  assert.equal(s.agent().status, "stopped");
});

test("Parar com permissão pendente: nega (stop), não grava e encerra como interrompida", async () => {
  const s = setup({ mode: "default", steps: [[call("write_file", { path: "z.txt", content: "z" })], "não chega aqui"] });
  s.session.subscribe((e: any) => e.type === "permission" && e.status === "pending" && setTimeout(() => s.session.stop(), 5));
  s.session.startTask("criar z.txt");
  const run = await s.finished;
  assert.equal(run.status, "interrupted");
  const perms = s.events.filter((e) => e.type === "permission");
  assert.deepEqual(perms.map((p) => [p.status, p.decidedBy ?? null]), [["pending", null], ["denied", "stop"]]);
  assert.equal(existsSync(join(s.project, "z.txt")), false);
  assert.equal(s.audit.all().find((r) => r.tool === "write_file")!.decidedBy, "aborted");
});

test("Parar durante o turno do modelo: agente parado com custo estimado", async () => {
  const s = setup({ tokensPerSecond: 40, steps: ["texto longo ".repeat(60)] });
  s.session.subscribe((e: any) => e.type === "delta" && e.target === "agent" && s.session.stop());
  s.session.startTask("escrever muito");
  const run = await s.finished;
  assert.equal(run.status, "interrupted");
  const a = s.agent();
  assert.equal(a.status, "stopped");
  assert.equal(a.usage.estimated, true);
  assert.ok(a.usage.costUsd > 0);
  assert.equal(run.costEstimated, true);
});

test("turnos contam no limite de iterações do StopGuard", async () => {
  let n = 0;
  const s = setup({ stop: { maxIterations: 2 }, steps: [() => [call("list_dir", { path: `d${n++}` })]] });
  s.session.startTask("explorar");
  const run = await s.finished;
  assert.equal(run.status, "stopped");
  assert.match(run.stopReason, /iterações/);
  assert.equal(s.agent().turns, 2);
});

test("turnos idênticos seguidos param pelo detector de repetição (ids das chamadas não contam)", async () => {
  const s = setup({ stop: { repeatWindow: 3 }, steps: [() => [call("list_dir", { path: "." })]] });
  s.session.startTask("girar em falso");
  const run = await s.finished;
  assert.equal(run.status, "stopped");
  assert.match(run.stopReason, /idênticas/);
  assert.equal(s.agent().turns, 3);
});

test("maxTurns do nó encerra o agente com motivo claro", async () => {
  let n = 0;
  const s = setup({ node: { maxTurns: 2 }, steps: [() => [call("list_dir", { path: `d${n++}` })]] });
  s.session.startTask("explorar");
  const run = await s.finished;
  assert.equal(run.status, "stopped");
  assert.match(run.stopReason, /limite de 2 turnos/);
});

test("perfil sem suporte a ferramentas: o nó falha com a mensagem do motorista", async () => {
  const s = setup({ driverError: "o perfil claude-cli (claude-cli) não roda agentes com ferramentas no app" });
  s.session.startTask("qualquer coisa");
  const run = await s.finished;
  assert.equal(run.status, "error");
  assert.match(run.stopReason, /não roda agentes com ferramentas/);
});

test("Parar no meio de edit_file já feito mantém o que foi gravado (como o Esc do Claude Code)", async () => {
  const s = setup({
    steps: [[call("write_file", { path: "um.txt", content: "1" })], [call("bash", { command: "sleep 20" })], "fim"],
  });
  s.session.subscribe((e: any) => e.type === "tool" && e.name === "bash" && e.status === "running" && setTimeout(() => s.session.stop(), 100));
  s.session.startTask("gravar e esperar");
  const run = await s.finished;
  assert.equal(run.status, "interrupted");
  assert.equal(readFileSync(join(s.project, "um.txt"), "utf8"), "1");
});

test("validador: tools inválido, cascade com tools, maxTurns e mode inválidos são recusados; plan-and-build é válido", () => {
  const base = { id: "a", type: "task", agent: "X", tier: "light", system: "s", prompt: "p" };
  const codes = (n: Record<string, unknown>) => validateGraph({ name: "x", state: { a: "text" }, nodes: [{ ...base, ...n }] }).issues.map((i) => i.message).join(" | ");
  assert.match(codes({ tools: ["rm"] }), /tools/);
  assert.match(codes({ tools: true, cascade: { tiers: ["light"] } }), /cascade e tools/);
  assert.match(codes({ tools: true, maxTurns: 0 }), /maxTurns/);
  assert.match(codes({ tools: true, mode: "yolo" }), /mode/);
  assert.equal(codes({ tools: "read" }), "");
  assert.equal(codes({ tools: ["read_file", "bash"], mode: "plan", maxTurns: 3 }), "");
  const g = loadGraphFile("workflows/plan-and-build.yaml");
  const plan = g.nodes.find((n) => n.id === "plan") as any;
  assert.equal(plan.tools, "read");
  assert.equal((g.nodes.find((n) => n.id === "build") as any).tools, true);
});

test("demo de ponta a ponta (provedor falso): plano com leitura, aprovação, permissão e arquivo criado no projeto", async () => {
  const cfg = loadConfig();
  cfg.workflow = "workflows/plan-and-build.yaml";
  const project = tmp();
  writeFileSync(join(project, "LEIAME.md"), "projeto de teste\n");
  const session = new Session(cfg, loadGraphFile(cfg.workflow), new Llm(cfg, "demo"), new Store(":memory:"), { project, permissionMode: "default" });
  const events: any[] = [];
  const finished = new Promise<any>((ok) =>
    session.subscribe((e: any) => {
      events.push(e);
      if (e.type === "approval" && e.status === "pending") queueMicrotask(() => session.decide({ kind: "approve" }));
      if (e.type === "permission" && e.status === "pending") queueMicrotask(() => session.answerPermission(e.id, true));
      if (e.type === "run" && FINAL.includes(e.run.status)) ok(e.run);
    }),
  );
  session.startTask("criar o arquivo notas/ola.txt com uma saudação");
  const run = await finished;
  assert.equal(run.status, "done", run.stopReason);
  assert.match(readFileSync(join(project, "notas/ola.txt"), "utf8"), /Olá!/);
  const tools = events.filter((e) => e.type === "tool" && e.status !== "running").map((e) => `${e.name}:${e.status}`);
  assert.deepEqual(tools, ["list_dir:ok", "write_file:ok", "read_file:ok", "bash:ok"]);
  assert.deepEqual(events.filter((e) => e.type === "permission").map((e) => e.status), ["pending", "allowed"]);
  const planner = events.filter((e) => e.type === "agent" && e.agent.name === "Planner").pop().agent;
  assert.deepEqual(planner.tools, ["read_file", "list_dir"]);
  assert.match(planner.output, /1 item/); // viu o LEIAME.md
  assert.ok(run.iterations <= cfg.stop.maxIterations);
});

test("formato antigo (steps: type agent) aceita tools e vira nó task com ferramentas", () => {
  const g = normalizeGraph({ name: "velho", steps: [{ id: "implement", type: "agent", agent: "Implementer", tier: "light", system: "s", prompt: "{{task}}", tools: true, maxTurns: 4 }] });
  const n = g.nodes[0] as any;
  assert.equal(n.type, "task");
  assert.equal(n.tools, true);
  assert.equal(n.maxTurns, 4);
  assert.equal(validateGraph(g).ok, true);
});

test("check do nó: o Armes roda o comando ao encerrar, devolve a falha ao agente e libera quando passa", async () => {
  const s = setup({
    node: { check: { command: "test -f ok.txt", maxAttempts: 3 } },
    steps: ["pronto", [call("write_file", { path: "ok.txt", content: "x" })], "agora sim"],
  });
  s.session.startTask("criar ok.txt");
  const run = await s.finished;
  assert.equal(run.status, "done", run.stopReason);
  assert.equal(readFileSync(join(s.project, "ok.txt"), "utf8"), "x");
  const a = s.agent();
  assert.match(a.output, /\[conferência 1\/3\] test -f ok\.txt → falhou/);
  assert.match(a.output, /\[conferência 2\/3\] test -f ok\.txt → passou/);
});

test("check do nó: esgotadas as tentativas, o agente encerra mas o veredito fica fail (INC-04)", async () => {
  const s = setup({ node: { check: { command: "test -f nunca.txt", maxAttempts: 2 } }, steps: ["a", "b", "c"] });
  s.session.startTask("x");
  const run = await s.finished;
  assert.equal(run.status, "done", run.stopReason);
  assert.equal(run.verificacao?.veredito, "fail");
  assert.equal(run.stopKind, "check-fail");
  assert.match(s.agent().output, /\[conferência 2\/2\].*falhou/);
  assert.doesNotMatch(s.agent().output, /conferência 3/);
});

test("validador: check sem command, sem tools ou com maxAttempts fora de 1 a 10 é recusado", () => {
  const base = { id: "a", type: "task", agent: "X", tier: "light", system: "s", prompt: "p", tools: true };
  const codes = (n: Record<string, unknown>) => validateGraph({ name: "x", state: { a: "text" }, nodes: [{ ...base, ...n }] }).issues.map((i) => i.message).join(" | ");
  assert.equal(codes({ check: { command: "npm test" } }), "");
  assert.match(codes({ check: { command: " " } }), /check/);
  assert.match(codes({ check: { command: "npm test", maxAttempts: 11 } }), /maxAttempts/);
  assert.match(codes({ tools: undefined, check: { command: "npm test" } }), /check exige tools/);
});

test("queda no meio do nó: o app volta, o histórico do agente é restaurado do último turno completo e o nó segue", async () => {
  const db = join(tmp(), "armes.db");
  const project = tmp();
  // app A: dois turnos com ferramenta e depois "trava" (o app cai)
  let n = 0;
  const inner = scriptDriver([[call("list_dir", { path: "." })], [call("list_dir", { path: "." })]], { tokensPerSecond: 0, model: "m" });
  const a = setup({
    store: new Store(db),
    project,
    driver: () => ({ model: "m", turn: (ctx, t) => (n++ >= 2 ? new Promise<never>(() => {}) : inner.turn(ctx, t)) }),
  });
  const twoTools = new Promise<void>((ok) => {
    let ends = 0;
    a.session.subscribe((e: any) => e.type === "tool" && e.status === "ok" && ++ends === 2 && ok());
  });
  a.session.startTask("explorar");
  await twoTools;
  await new Promise((r) => setTimeout(r, 30));
  const runId = (a.events.find((e) => e.type === "run") as any).run.id;
  const saved = a.store.loadLoopCheckpoint<{ turn: number; messages: unknown[] }>(runId, "work");
  assert.equal(saved?.turn, 2);
  assert.equal(saved?.messages.length, 5); // pedido + 2 x (resposta, resultado)
  a.store.close();

  // app B: mesma base; o histórico volta e o modelo só precisa terminar
  const seen: number[] = [];
  const b = setup({
    store: new Store(db),
    project,
    approveResume: true,
    driver: () => {
      const d = scriptDriver(["terminei"], { tokensPerSecond: 0, model: "m" });
      return { model: "m", turn: (ctx, t) => (seen.push(ctx.messages.length), d.turn(ctx, t)) };
    },
  });
  b.session.recover();
  const run = await b.finished;
  assert.equal(run.status, "done", run.stopReason);
  assert.ok(seen[0] >= 5, `o agente retomado viu o histórico (${seen[0]} mensagens)`);
  assert.match(b.agent().output, /retomado do turno 2/);
  assert.equal(b.store.loadLoopCheckpoint(runId, "work"), undefined, "o checkpoint é apagado quando o nó termina");
});
