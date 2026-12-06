import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fauxText, fauxToolCall } from "@earendil-works/pi-ai";
import { runAgentLoop, type AgentLoopOptions } from "../src/agent/loop.js";
import { AuditLog, DEFAULT_POLICY, policyForMode, decideTool } from "../src/agent/permissions.js";
import { Workspace } from "../src/agent/tools.js";
import { scriptDriver } from "../src/core/agent-driver.js";
import { clipOutput, summarizeArgs, toolOutcome, toolsOf } from "../src/core/tool-events.js";

/** Loop assíncrono de src/agent (L1) e o Workspace com bash interrompível. Sem chave: roteiros no provedor falso. */

const tmp = () => mkdtempSync(join(tmpdir(), "armes-loop-"));
const opts = (o: Partial<AgentLoopOptions> = {}): AgentLoopOptions => ({
  system: "s", prompt: "Tarefa: x", tools: [], maxTurns: 10, maxUsd: 1, repeatWindow: 3, truncateChars: 0, pruneKeep: 0, pruneAboveTokens: 0, stablePrefix: true, ...o,
});

test("loop: ganchos na ordem (turno, início e fim da ferramenta), texto final e tokens com cache somados", async () => {
  const log: string[] = [];
  const d = scriptDriver([[fauxText("vou listar"), fauxToolCall("list_dir", { path: "." }, { id: "c1" })], "terminei"]);
  const r = await runAgentLoop(d, opts(), {
    exec: async (c) => (log.push(`exec:${c.name}`), "a.txt (1b)"),
    onTurn: ({ turn }) => void log.push(`turno:${turn}`),
    onToolStart: (c) => void log.push(`inicio:${c.id}`),
    onToolEnd: (c, out) => void log.push(`fim:${c.id}:${out}`),
  });
  assert.deepEqual(log, ["turno:0", "inicio:c1", "exec:list_dir", "fim:c1:a.txt (1b)", "turno:1"]);
  assert.equal(r.status, "done");
  assert.equal(r.stopReason, "concluiu");
  assert.equal(r.text, "terminei");
  assert.equal(r.turns, 2);
  assert.equal(r.toolCalls, 1);
  assert.ok(r.cacheWrite > 0 && r.cacheRead > 0, "o provedor falso simula cache com sessionId");
  assert.ok(r.costUsd > 0);
});

test("loop: check externo e motivo devolvido por onTurn param o agente", async () => {
  const d = scriptDriver([[fauxToolCall("list_dir", { path: "." })]]);
  let n = 0;
  const a = await runAgentLoop(d, opts(), { exec: async () => "ok", check: () => (n++ >= 2 ? "limite global" : null) });
  assert.equal(a.status, "stopped");
  assert.equal(a.stopReason, "limite global");
  assert.equal(a.turns, 2);
  const b = await runAgentLoop(scriptDriver([[fauxToolCall("list_dir", { path: "." })]]), opts(), { exec: async () => "ok", onTurn: () => "repetiu" });
  assert.equal(b.status, "stopped");
  assert.equal(b.stopReason, "repetiu");
  assert.equal(b.toolCalls, 0, "parou antes de executar a ferramenta do turno");
});

test("loop: interrupção no meio do turno devolve aborted com uso estimado", async () => {
  const ac = new AbortController();
  const d = scriptDriver(["palavra ".repeat(200)], { tokensPerSecond: 50 });
  const r = await runAgentLoop(d, opts({ signal: ac.signal }), { exec: async () => "", onDelta: () => ac.abort() });
  assert.equal(r.status, "aborted");
  assert.equal(r.estimated, true);
  assert.equal(r.turns, 1);
});

test("Workspace.execAsync: Parar mata o bash e os filhos; a saída marca [interrompido]", async () => {
  const root = tmp();
  const ws = new Workspace(root, { policy: policyForMode("autonomous") });
  const ac = new AbortController();
  const p = ws.execAsync("bash", { command: "sleep 30 & echo $! > pid.txt; wait; echo fim > depois.txt" }, { signal: ac.signal });
  setTimeout(() => ac.abort(), 300);
  const t0 = Date.now();
  const out = await p;
  assert.ok(Date.now() - t0 < 3000);
  assert.match(out, /\[interrompido\]\n\[exit null\]$/);
  assert.deepEqual(toolOutcome("bash", out), { status: "error", interrupted: true });
  const pid = Number(readFileSync(join(root, "pid.txt"), "utf8"));
  await new Promise((r) => setTimeout(r, 100));
  let dead = false;
  try {
    process.kill(pid, 0);
    dead = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1]?.[0] === "Z";
  } catch {
    dead = true;
  }
  assert.ok(dead, "processo em segundo plano sobreviveu");
  assert.equal(existsSync(join(root, "depois.txt")), false);
});

test("Workspace.execAsync: bash assíncrono tem a mesma saída do síncrono (stdout, stderr, exit)", async () => {
  const ws = new Workspace(tmp(), { policy: policyForMode("autonomous") });
  const cmd = "echo ola; echo erro 1>&2; false";
  assert.equal(await ws.execAsync("bash", { command: cmd }), ws.exec("bash", { command: cmd }));
  assert.equal(await ws.execAsync("bash", { command: "echo ok" }), "ok\n\n[exit 0]");
});

test("Workspace.execAsync: tempo esgotado mata o comando e marca [tempo esgotado]", async () => {
  const pol = policyForMode("autonomous");
  const ws = new Workspace(tmp(), { policy: { ...pol, bash: { ...pol.bash, timeoutMs: 200 } } });
  const t0 = Date.now();
  const out = await ws.execAsync("bash", { command: "sleep 10" });
  assert.ok(Date.now() - t0 < 2000);
  assert.match(out, /\[tempo esgotado\]\n\[exit null\]$/);
});

test("Workspace.execAsync: Parar enquanto o humano decide nega na hora e audita 'aborted'", async () => {
  const audit = new AuditLog();
  let fechado = false;
  const ws = new Workspace(tmp(), {
    policy: DEFAULT_POLICY,
    audit,
    onAsk: (_r, signal) => new Promise(() => signal.addEventListener("abort", () => (fechado = true))),
  });
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 30);
  assert.equal(await ws.execAsync("bash", { command: "rm x" }, { signal: ac.signal }), "erro: interrompido");
  assert.equal(fechado, true, "o diálogo recebe abort");
  assert.equal(audit.all()[0].decidedBy, "aborted");
  assert.equal(await ws.execAsync("read_file", { path: "x" }, { signal: ac.signal }), "erro: interrompido", "já interrompido não executa");
});

test("modos de permissão: default pede edição, acceptEdits libera, plan nega escrita e bash, autonomous não pergunta", () => {
  const root = tmp();
  const act = (mode: Parameters<typeof policyForMode>[0], tool: string, args: Record<string, unknown>) => decideTool(tool, args, root, policyForMode(mode)).action;
  assert.equal(act("default", "write_file", { path: "a" }), "ask");
  assert.equal(act("default", "edit_file", { path: "a" }), "ask");
  assert.equal(act("default", "read_file", { path: "a" }), "allow");
  assert.equal(act("default", "bash", { command: "rm a" }), "ask");
  assert.equal(act("acceptEdits", "write_file", { path: "a" }), "allow");
  assert.equal(act("acceptEdits", "bash", { command: "rm a" }), "ask");
  assert.equal(act("plan", "write_file", { path: "a" }), "deny");
  assert.equal(act("plan", "bash", { command: "ls" }), "deny");
  assert.equal(act("plan", "list_dir", { path: "." }), "allow");
  assert.equal(act("autonomous", "bash", { command: "rm a" }), "allow");
  assert.equal(act("autonomous", "bash", { command: "curl http://x" }), "deny", "proibições valem em todo modo");
  // setPolicy troca na hora
  const ws = new Workspace(root, { policy: policyForMode("plan") });
  assert.match(ws.exec("write_file", { path: "a.txt", content: "1" }), /bloqueado/);
  ws.setPolicy(policyForMode("acceptEdits"));
  assert.match(ws.exec("write_file", { path: "a.txt", content: "1" }), /^ok/);
});

test("eventos de ferramenta: resumo de argumentos, corte da saída, situação e lista de ferramentas do nó", () => {
  assert.deepEqual(summarizeArgs({ path: "a", n: 3 }), { args: { path: "a", n: 3 }, truncated: false });
  const s = summarizeArgs({ content: "y".repeat(500), obj: { k: "z".repeat(400) } }, 100);
  assert.equal(s.truncated, true);
  assert.match(String(s.args.content), /^y{100}…\[\+400 caracteres\]$/);
  assert.match(String(s.args.obj), /…\[\+/);
  const c = clipOutput("a".repeat(5000) + "FIM", 1000);
  assert.equal(c.truncated, true);
  assert.ok(c.output.startsWith("a".repeat(500)) && c.output.endsWith("FIM"));
  assert.deepEqual(toolOutcome("write_file", "erro: requer aprovação (x; negado)"), { status: "denied" });
  assert.deepEqual(toolOutcome("read_file", "erro: ENOENT"), { status: "error" });
  assert.deepEqual(toolOutcome("bash", "x\n[exit 0]"), { status: "ok" });
  assert.deepEqual(toolOutcome("bash", "x\n[exit 2]"), { status: "error" });
  assert.deepEqual(toolsOf(true), ["read_file", "write_file", "edit_file", "list_dir", "bash"]);
  assert.deepEqual(toolsOf("read"), ["read_file", "list_dir"]);
  assert.deepEqual(toolsOf(["bash", "nada"]), ["bash"]);
});
