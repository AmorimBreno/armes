import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-expect-error módulo .mjs sem tipos
import { acquireLock, releaseLock, isPidAlive, staleNotice, batchReport } from "../bench/vs-claude-code/batch.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "batch-lock-"));

test("isPidAlive: o próprio processo vive, PID absurdo não", () => {
  assert.equal(isPidAlive(process.pid), true);
  assert.equal(isPidAlive(0), false);
  assert.equal(isPidAlive(2 ** 22 + 12345), false);
});

test("lock vivo e recente recusa sem tocar no arquivo", () => {
  const f = path.join(tmp(), "runs.jsonl.lock");
  const body = JSON.stringify({ pid: 4242, startedAt: 1000, heartbeat: 50_000 });
  fs.writeFileSync(f, body);
  const r = acquireLock(f, { pid: 1, now: () => 60_000, alive: () => true });
  assert.equal(r.ok, false);
  assert.match(r.reason, /PID 4242/);
  assert.equal(fs.readFileSync(f, "utf8"), body);
});

test("lock com PID morto retoma e avisa", () => {
  const f = path.join(tmp(), "x.lock");
  fs.writeFileSync(f, JSON.stringify({ pid: 4242, startedAt: 1000, heartbeat: 50_000 }));
  const r = acquireLock(f, { pid: 1, now: () => 60_000, alive: () => false });
  assert.equal(r.ok, true);
  assert.equal(r.previous.pid, 4242);
  assert.match(staleNotice(r.previous), /lote anterior morreu \(PID 4242, última atividade 1970-01-01T00:00:50/);
  assert.equal(JSON.parse(fs.readFileSync(f, "utf8")).pid, 1);
  releaseLock(r.handle);
});

test("lock com heartbeat velho retoma mesmo com PID vivo", () => {
  const f = path.join(tmp(), "x.lock");
  fs.writeFileSync(f, JSON.stringify({ pid: 4242, startedAt: 1000, heartbeat: 1000 }));
  const r = acquireLock(f, { pid: 1, now: () => 100_000, alive: () => true });
  assert.equal(r.ok, true);
  releaseLock(r.handle);
});

test("heartbeat atualiza o arquivo e release remove", async () => {
  const f = path.join(tmp(), "x.lock");
  const r = acquireLock(f, { intervalMs: 20 });
  assert.equal(r.ok, true);
  const first = JSON.parse(fs.readFileSync(f, "utf8"));
  assert.equal(first.pid, process.pid);
  await new Promise((res) => setTimeout(res, 120));
  assert.ok(JSON.parse(fs.readFileSync(f, "utf8")).heartbeat > first.heartbeat);
  releaseLock(r.handle);
  assert.equal(fs.existsSync(f), false);
  await new Promise((res) => setTimeout(res, 60)); // o timer não recria o arquivo
  assert.equal(fs.existsSync(f), false);
});

test("batchReport: concluídos, pendentes, descartados, gasto e ordem", () => {
  const d = tmp();
  const out = path.join(d, "runs.jsonl");
  fs.writeFileSync(out, [{ cost: 0.5, apiErrorCost: 0.1 }, { cost: 0.25 }].map((r) => JSON.stringify(r)).join("\n") + "\n");
  fs.writeFileSync(path.join(d, "infra-erros.jsonl"), [
    { out: "runs.jsonl", lostCost: 0.4, action: "repetida" },
    { out: "runs.jsonl", lostCost: 0.25, action: "descartada" },
    { out: "outro.jsonl", lostCost: 9, action: "descartada" },
  ].map((r) => JSON.stringify(r)).join("\n") + "\n");
  const pending = [1, 2, 3].map((i) => ({ arm: "armesor:m:v17", mode: "single", rep: 0, t: { id: `h${i}` } }));
  const r = batchReport({ out, pending, budget: 10, maxOrder: 2 });
  assert.equal(r.completed, 2);
  assert.equal(r.pending, 3);
  assert.equal(r.discarded, 1);
  assert.equal(r.retried, 1);
  assert.ok(Math.abs(r.spent - 1.5) < 1e-9);
  assert.deepEqual(r.order, ["h1 armesor:m:v17/single#0", "h2 armesor:m:v17/single#0"]);
  assert.match(r.text, /concluídos: 2/);
  assert.match(r.text, /US\$ 1\.50 de US\$ 10\.00/);
  assert.match(r.text, /\+1\)/);
});

test("batchReport sem arquivos não quebra", () => {
  const r = batchReport({ out: path.join(tmp(), "nada.jsonl"), pending: [] });
  assert.equal(r.completed, 0);
  assert.match(r.text, /nada a rodar/);
});
