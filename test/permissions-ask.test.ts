import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { AuditLog, DEFAULT_POLICY, type AskRequest } from "../src/agent/permissions.js";
import { Workspace, type AskDecision } from "../src/agent/tools.js";

/** T15: protocolo de aprovação (ask) com callback falso no lugar da UI. */
const root = mkdtempSync(join(tmpdir(), "armes-ask-"));
mkdirSync(join(root, "d"));
const arquivo = (n: string) => { writeFileSync(join(root, "d", n), "x"); return join(root, "d", n); };

test("ask: callback responde allow → executa; pedido traz id, motivo e timeout; auditoria registra a decisão humana", async () => {
  const f = arquivo("a.txt");
  const audit = new AuditLog();
  const pedidos: AskRequest[] = [];
  const ws = new Workspace(root, { policy: DEFAULT_POLICY, audit, askTimeoutMs: 2000, onAsk: async (req) => { pedidos.push(req); return "allow"; } });
  assert.match(await ws.execAsync("bash", { command: "rm d/a.txt" }), /exit 0/);
  assert.equal(existsSync(f), false);
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].tool, "bash");
  assert.match(pedidos[0].reason, /rm/);
  assert.equal(pedidos[0].timeoutMs, 2000);
  assert.match(pedidos[0].id, /^[0-9a-f-]{36}$/);
  const [row] = audit.all();
  assert.equal(row.action, "ask");
  assert.equal(row.approved, true);
  assert.equal(row.decidedBy, "human");
  assert.equal(row.askId, pedidos[0].id);
  assert.ok(typeof row.waitMs === "number" && row.waitMs >= 0);
});

test("ask: callback responde deny → não executa; auditoria registra a recusa humana", async () => {
  const f = arquivo("b.txt");
  const audit = new AuditLog();
  const ws = new Workspace(root, { policy: DEFAULT_POLICY, audit, onAsk: async (): Promise<AskDecision> => "deny" });
  assert.match(await ws.execAsync("bash", { command: "rm d/b.txt" }), /requer aprovação.*negado/);
  assert.equal(existsSync(f), true);
  const [row] = audit.all();
  assert.equal(row.approved, false);
  assert.equal(row.decidedBy, "human");
});

test("ask: sem resposta dentro do timeout → nega, aborta o signal e audita 'timeout'", async () => {
  const f = arquivo("c.txt");
  const audit = new AuditLog();
  let abortado = false;
  const ws = new Workspace(root, {
    policy: DEFAULT_POLICY, audit, askTimeoutMs: 50,
    onAsk: (_req, signal) => new Promise<AskDecision>((r) => { signal.addEventListener("abort", () => { abortado = true; }); setTimeout(() => r("allow"), 500).unref(); }),
  });
  const t0 = Date.now();
  assert.match(await ws.execAsync("bash", { command: "rm d/c.txt" }), /requer aprovação.*sem resposta/);
  assert.ok(Date.now() - t0 < 400, "não espera a resposta atrasada");
  assert.equal(abortado, true);
  assert.equal(existsSync(f), true);
  const [row] = audit.all();
  assert.equal(row.approved, false);
  assert.equal(row.decidedBy, "timeout");
});

test("ask: callback que lança erro, ausência de callback e resposta inválida → negar", async () => {
  arquivo("d.txt");
  const audit = new AuditLog();
  const erro = new Workspace(root, { policy: DEFAULT_POLICY, audit, onAsk: async () => { throw new Error("UI caiu"); } });
  assert.match(await erro.execAsync("bash", { command: "rm d/d.txt" }), /requer aprovação/);
  const sem = new Workspace(root, { policy: DEFAULT_POLICY, audit });
  assert.match(await sem.execAsync("bash", { command: "rm d/d.txt" }), /requer aprovação.*ninguém/);
  const invalida = new Workspace(root, { policy: DEFAULT_POLICY, audit, onAsk: async () => "sim" as unknown as AskDecision });
  assert.match(await invalida.execAsync("bash", { command: "rm d/d.txt" }), /requer aprovação/);
  assert.equal(existsSync(join(root, "d", "d.txt")), true);
  assert.deepEqual(audit.all().map((r) => r.decidedBy), ["error", "no_handler", "human"]);
  assert.deepEqual(audit.all().map((r) => r.approved), [false, false, false]);
});

test("ask síncrono: resposta imediata vale; promessa no exec síncrono nega ('sync_pending')", () => {
  arquivo("e.txt");
  const audit = new AuditLog();
  const ok = new Workspace(root, { policy: DEFAULT_POLICY, audit, onAsk: () => "allow" });
  assert.match(ok.exec("bash", { command: "rm d/e.txt" }), /exit 0/);
  arquivo("e.txt");
  const pendente = new Workspace(root, { policy: DEFAULT_POLICY, audit, onAsk: async () => "allow" });
  assert.match(pendente.exec("bash", { command: "rm d/e.txt" }), /requer aprovação.*execAsync/);
  assert.equal(existsSync(join(root, "d", "e.txt")), true);
  assert.deepEqual(audit.all().map((r) => [r.decidedBy, r.approved]), [["human", true], ["sync_pending", false]]);
});

test("deny da política nunca chega ao humano; allow não pergunta", async () => {
  let perguntas = 0;
  const audit = new AuditLog();
  const ws = new Workspace(root, { policy: DEFAULT_POLICY, audit, onAsk: async () => { perguntas++; return "allow"; } });
  assert.match(await ws.execAsync("bash", { command: "curl http://x" }), /bloqueado/);
  assert.match(await ws.execAsync("bash", { command: "echo oi" }), /oi/);
  assert.equal(perguntas, 0);
  assert.deepEqual(audit.all().map((r) => r.decidedBy), ["policy", "policy"]);
});

test("auditoria: banco SQLite antigo (sem as colunas de T15) é migrado e continua legível", () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-audit-"));
  const path = join(dir, "audit.db");
  const old = new DatabaseSync(path);
  old.exec("CREATE TABLE tool_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, tool TEXT, args TEXT, action TEXT, reason TEXT, approved INTEGER, ms REAL)");
  old.exec("INSERT INTO tool_calls (ts, tool, args, action, reason) VALUES (1, 'bash', '{}', 'allow', 'ok')");
  old.close();
  const audit = new AuditLog(path);
  audit.add({ ts: 2, tool: "bash", args: "{}", action: "ask", reason: "rm", approved: true, decidedBy: "human", askId: "abc", waitMs: 12 });
  const rows = audit.all();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].decidedBy, undefined);
  assert.deepEqual([rows[1].decidedBy, rows[1].askId, rows[1].waitMs], ["human", "abc", 12]);
});
