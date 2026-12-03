import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { runCases, assert } from "../../../lib/mini.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function verify(dir) {
  dir = resolve(dir);
  let lib = {};
  try { lib = await import(pathToFileURL(join(dir, "queue.mjs")).href + "?t=" + Date.now()); } catch {}
  const { JobQueue, TimeoutError, CancelError } = lib;
  const eq = assert.deepEqual;
  const C = [], t = (f, n, fn) => C.push([f, n, fn]);
  const mk = (o) => { if (!JobQueue) throw new Error("JobQueue ausente"); return new JobQueue(o); };
  const settle = (p) => p.then((v) => ({ ok: true, v }), (e) => ({ ok: false, e }));

  // ordem
  t("order", "prioridade e FIFO em empate", async () => {
    const q = mk({ concurrency: 1 }); const o = [];
    const b = q.add(() => sleep(15));
    const ps = [["a", 0], ["b", 0], ["c", 2], ["d", 2], ["e", 1]].map(([n, p]) => q.add(async () => o.push(n), { priority: p }));
    await Promise.all([b, ...ps]); eq(o, ["c", "d", "e", "a", "b"]);
  });
  t("order", "FIFO puro", async () => { const q = mk({ concurrency: 1 }); const o = []; const b = q.add(() => sleep(10)); const ps = [1, 2, 3, 4].map((n) => q.add(async () => o.push(n))); await Promise.all([b, ...ps]); eq(o, [1, 2, 3, 4]); });
  t("order", "retry mantém posição original", async () => {
    const q = mk({ concurrency: 1, retries: 1, backoffMs: () => 5 }); const o = [];
    let n = 0;
    const a = q.add(async () => { o.push("a" + ++n); if (n === 1) throw new Error("x"); });
    const b = q.add(async () => o.push("b"));
    const c = q.add(async () => o.push("c"));
    await Promise.all([a, b, c]); eq(o.slice(0, 2), ["a1", "b"]); assert.ok(o.indexOf("a2") < o.indexOf("c") || o.indexOf("a2") > 1);
  });
  t("order", "ids padrão", async () => { const q = mk({ concurrency: 1 }); const seen = []; q.add(async () => 1); q.add(async () => 2).catch(() => {}); assert.equal(q.cancel("j2"), true); assert.equal(q.cancel("j9"), false); await q.drain(); });
  // concorrência
  t("concurrency", "limite respeitado", async () => { const q = mk({ concurrency: 3 }); let run = 0, max = 0; const job = async () => { run++; max = Math.max(max, run); await sleep(8); run--; }; await Promise.all(Array.from({ length: 9 }, () => q.add(job))); eq(max, 3); });
  t("concurrency", "slot preenchido na hora", async () => { const q = mk({ concurrency: 2 }); const starts = []; const t0 = Date.now(); const mkJob = (ms) => async () => { starts.push(Date.now() - t0); await sleep(ms); }; await Promise.all([q.add(mkJob(10)), q.add(mkJob(40)), q.add(mkJob(5))]); assert.ok(starts[2] < 30, "terceiro começou tarde: " + starts[2]); });
  t("concurrency", "resultado e rejeição", async () => { const q = mk(); eq(await q.add(async () => "ok"), "ok"); const r = await settle(q.add(async () => { throw new Error("boom"); })); assert.ok(!r.ok && r.e.message === "boom"); });
  t("concurrency", "fn síncrona", async () => { const q = mk(); eq(await q.add(() => 7), 7); });
  t("concurrency", "attempt e signal", async () => { const q = mk(); let got; await q.add(({ attempt, signal }) => { got = [attempt, signal instanceof AbortSignal]; }); eq(got, [1, true]); });
  // retries
  t("retries", "número exato de execuções", async () => { const q = mk({ retries: 2 }); let n = 0; const r = await settle(q.add(async () => { n++; throw new Error("e" + n); })); eq(n, 3); assert.equal(r.e.message, "e3"); });
  t("retries", "sucesso na segunda", async () => { const q = mk({ retries: 3 }); let n = 0; eq(await q.add(async ({ attempt }) => { n++; if (attempt < 2) throw new Error("x"); return attempt; }), 2); eq(n, 2); });
  t("retries", "retries por job", async () => { const q = mk({ retries: 0 }); let n = 0; await settle(q.add(async () => { n++; throw new Error("x"); }, { retries: 1 })); eq(n, 2); });
  t("retries", "sem retries = uma execução", async () => { const q = mk(); let n = 0; await settle(q.add(async () => { n++; throw new Error("x"); })); eq(n, 1); });
  t("retries", "backoff recebe a tentativa que falhou", async () => { const seen = []; const q = mk({ retries: 2, backoffMs: (a) => { seen.push(a); return 1; } }); await settle(q.add(async () => { throw new Error("x"); })); eq(seen, [1, 2]); });
  t("retries", "backoff respeitado e sem slot", async () => { const q = mk({ concurrency: 1, retries: 1, backoffMs: () => 40 }); let n = 0; const t0 = Date.now(); const a = q.add(async () => { if (++n === 1) throw new Error("x"); }); let bStart; const b = q.add(async () => { bStart = Date.now() - t0; }); await Promise.all([a, b]); assert.ok(bStart < 30, "b esperou o backoff de a: " + bStart); assert.ok(Date.now() - t0 >= 38); });
  t("retries", "erro síncrono também tenta de novo", async () => { const q = mk({ retries: 2 }); let n = 0; const r = await settle(q.add(() => { n++; throw new Error("s" + n); })); eq(n, 3); assert.equal(r.e.message, "s3"); });
  t("retries", "erro síncrono não vaza slot", async () => { const q = mk({ concurrency: 1 }); const a = settle(q.add(() => { throw new Error("x"); })); const b = q.add(async () => "ok"); eq((await a).ok, false); eq(await Promise.race([b, sleep(200).then(() => "travou")]), "ok"); });
  t("retries", "erro síncrono: stats", async () => { const q = mk({ concurrency: 1 }); await settle(q.add(() => { throw new Error("x"); })); await q.drain(); const s = q.stats(); eq([s.failed, s.running, s.done], [1, 0, 0]); });
  // timeout
  t("timeout", "estoura com TimeoutError", async () => { const q = mk({ timeoutMs: 15 }); const r = await settle(q.add(() => sleep(100))); assert.ok(!r.ok); eq(r.e.name, "TimeoutError"); assert.ok(r.e instanceof TimeoutError); });
  t("timeout", "aborta o signal", async () => { const q = mk({ timeoutMs: 10 }); let sig; await settle(q.add(({ signal }) => { sig = signal; return sleep(60); })); assert.equal(sig.aborted, true); });
  t("timeout", "sucesso a tempo não é afetado depois", async () => { const q = mk({ timeoutMs: 30 }); let sig; await q.add(({ signal }) => { sig = signal; return sleep(3); }); await sleep(60); assert.equal(sig.aborted, false); const s = q.stats(); eq([s.done, s.failed], [1, 0]); });
  t("timeout", "timeout conta como tentativa", async () => { const q = mk({ timeoutMs: 10, retries: 1 }); let n = 0; const r = await settle(q.add(({ attempt }) => { n++; return attempt === 1 ? sleep(80) : "ok"; })); eq(n, 2); eq(r.v, "ok"); });
  t("timeout", "resultado tardio ignorado", async () => { const q = mk({ timeoutMs: 10 }); const r = await settle(q.add(() => sleep(40).then(() => "tarde"))); eq(r.e.name, "TimeoutError"); await sleep(60); const s = q.stats(); eq([s.done, s.failed], [0, 1]); });
  t("timeout", "por job", async () => { const q = mk({ timeoutMs: 0 }); const r = await settle(q.add(() => sleep(50), { timeoutMs: 10 })); eq(r.e.name, "TimeoutError"); });
  // cancel
  t("cancel", "pendente", async () => { const q = mk({ concurrency: 1 }); const a = q.add(() => sleep(20)); const b = settle(q.add(async () => 1, { id: "B" })); eq(q.cancel("B"), true); const r = await b; eq(r.e.name, "CancelError"); assert.ok(r.e instanceof CancelError); await a; eq(q.stats().cancelled, 1); });
  t("cancel", "em execução libera o slot", async () => { const q = mk({ concurrency: 1 }); let sig; const a = settle(q.add(({ signal }) => { sig = signal; return sleep(300); }, { id: "A" })); const b = q.add(async () => "b"); await sleep(5); const t0 = Date.now(); eq(q.cancel("A"), true); eq(await b, "b"); assert.ok(Date.now() - t0 < 100); assert.equal(sig.aborted, true); eq((await a).e.name, "CancelError"); });
  t("cancel", "em espera de retry", async () => { const q = mk({ retries: 1, backoffMs: () => 50 }); let n = 0; const p = settle(q.add(async () => { n++; throw new Error("x"); }, { id: "R" })); await sleep(15); eq(q.stats().waiting, 1); eq(q.cancel("R"), true); eq((await p).e.name, "CancelError"); await sleep(70); eq(n, 1); });
  t("cancel", "desconhecido e já terminado", async () => { const q = mk(); await q.add(async () => 1, { id: "X" }); eq(q.cancel("X"), false); eq(q.cancel("nada"), false); });
  t("cancel", "stats após cancelar rodando", async () => { const q = mk({ concurrency: 1 }); const a = settle(q.add(() => sleep(100), { id: "A" })); await sleep(5); q.cancel("A"); await a; const s = q.stats(); eq([s.cancelled, s.running, s.failed, s.done], [1, 0, 0, 0]); });
  // drain
  t("drain", "ocioso resolve já", async () => { const q = mk(); await Promise.race([q.drain(), sleep(50).then(() => { throw new Error("não resolveu"); })]); });
  t("drain", "espera tudo", async () => { const q = mk({ concurrency: 2 }); let done = 0; for (let i = 0; i < 5; i++) q.add(async () => { await sleep(10); done++; }); await q.drain(); eq(done, 5); });
  t("drain", "espera retry em backoff", async () => { const q = mk({ concurrency: 1, retries: 1, backoffMs: () => 40 }); let n = 0; const p = settle(q.add(async () => { n++; if (n === 1) throw new Error("x"); return "ok"; })); await sleep(5); await q.drain(); eq(n, 2); eq((await p).v, "ok"); });
  t("drain", "vários esperadores", async () => { const q = mk(); q.add(() => sleep(15)); const r = await Promise.all([q.drain(), q.drain()]); eq(r.length, 2); });
  t("drain", "reutilizável", async () => { const q = mk(); await q.add(async () => 1); await q.drain(); q.add(() => sleep(10)); await q.drain(); eq(q.stats().running, 0); });
  // stats
  t("stats", "contadores", async () => { const q = mk({ concurrency: 1 }); await q.add(async () => 1); await settle(q.add(async () => { throw new Error("x"); })); await settle(q.add(() => sleep(50), { timeoutMs: 5 })); await q.drain(); const s = q.stats(); eq([s.done, s.failed, s.cancelled, s.pending, s.running, s.waiting], [1, 2, 0, 0, 0, 0]); });
  t("stats", "pending e running", async () => { const q = mk({ concurrency: 1 }); const a = q.add(() => sleep(20)); q.add(async () => 1); q.add(async () => 2); await sleep(2); const s = q.stats(); eq([s.pending, s.running], [2, 1]); await q.drain(); await a; });
  return runCases(C);
}
