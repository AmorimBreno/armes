import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const fails = [];
let unhandled = 0;
process.on("unhandledRejection", () => { unhandled++; });
const fail = (m) => { console.log(m); process.exit(1); };
const tick = (ms = 0) => new Promise((r) => (ms ? setTimeout(r, ms) : setImmediate(r)));
const deferred = () => { let res, rej; const p = new Promise((a, b) => { res = a; rej = b; }); return { p, res, rej }; };
const withTimeout = (p, ms = 1500) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout (promise não resolveu/rejeitou)")), ms))]);
const T = async (name, f) => { try { await f(); } catch (e) { if (fails.length < 8) fails.push(name + ": " + String(e && e.message).split("\n")[0].slice(0, 180)); } };
const lib = (p) => import(pathToFileURL(resolve(p)).href);

try {
  const v = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 20000 });
  if (v.status !== 0) fail("testes visíveis falham");
  const { mapLimit, series, retry, createLoader, syncRecords, sleep } = await lib("src/index.mjs");
  const isErrCode = (e, C) => e instanceof C;

  // ---------- mapLimit
  await T("mapLimit ordem, índice e limite", async () => {
    const items = Array.from({ length: 12 }, (_, i) => i);
    let running = 0, max = 0; const idx = [];
    const res = await mapLimit(items, 3, async (x, i) => { idx.push(i); running++; max = Math.max(max, running); await tick((x * 7) % 5); running--; return x * 2; });
    assert.deepEqual(res, items.map((x) => x * 2)); assert.equal(max, 3); assert.deepEqual(idx.slice(0, 3), [0, 1, 2]);
    assert.deepEqual([...idx].sort((a, b) => a - b), items);
  });
  await T("mapLimit inicia síncrono os primeiros", async () => {
    const started = []; const ds = [deferred(), deferred(), deferred(), deferred(), deferred()];
    const p = mapLimit([0, 1, 2, 3, 4], 3, (x) => { started.push(x); return ds[x].p; });
    assert.deepEqual(started, [0, 1, 2], "os `limit` primeiros devem iniciar antes de mapLimit retornar");
    ds[1].res("b"); await tick(); assert.deepEqual(started, [0, 1, 2, 3]);
    ds[0].res("a"); ds[2].res("c"); await tick(); assert.deepEqual(started, [0, 1, 2, 3, 4]);
    ds[3].res("d"); ds[4].res("e");
    assert.deepEqual(await p, ["a", "b", "c", "d", "e"]);
  });
  await T("mapLimit primeiro erro rejeita já e nada novo inicia", async () => {
    const started = []; const ds = [deferred(), deferred(), deferred(), deferred(), deferred()];
    const p = mapLimit([0, 1, 2, 3, 4], 3, (x) => { started.push(x); return ds[x].p; });
    const e1 = new Error("e1"), e0 = new Error("e0");
    ds[1].rej(e1);
    await assert.rejects(withTimeout(p), (e) => e === e1);
    ds[0].rej(e0); ds[2].res("x"); await tick(5);
    assert.deepEqual(started, [0, 1, 2]);
    ds[3].res(1); ds[4].res(1);
  });
  await T("mapLimit erros tardios não geram unhandled rejection", async () => {
    const before = unhandled; const ds = [deferred(), deferred(), deferred()];
    const p = mapLimit([0, 1, 2], 3, (x) => ds[x].p);
    ds[0].rej(new Error("a")); await assert.rejects(p);
    ds[1].rej(new Error("b")); ds[2].rej(new Error("c")); await tick(10);
    assert.equal(unhandled, before, "rejeições tardias de tarefas em voo vazaram como unhandledRejection");
  });
  await T("mapLimit iteratee que lança síncrono para tudo na hora", async () => {
    const started = [];
    const p = mapLimit([0, 1, 2, 3], 3, (x) => { started.push(x); if (x === 0) throw new Error("sync"); return new Promise(() => {}); });
    assert.deepEqual(started, [0], "depois do erro síncrono nenhuma outra tarefa pode iniciar");
    await assert.rejects(withTimeout(p), /sync/);
    const started2 = [];
    await assert.rejects(withTimeout(mapLimit([0, 1, 2], 1, (x) => { started2.push(x); if (x === 1) throw new Error("s"); return x; })), /s/);
    assert.deepEqual(started2, [0, 1]);
  });
  await T("mapLimit valores síncronos, vazio, limite > n", async () => {
    assert.deepEqual(await mapLimit([1, 2, 3], 10, (x) => x + 1), [2, 3, 4]);
    assert.deepEqual(await mapLimit([], 2, () => { throw new Error("nunca"); }), []);
  });
  await T("mapLimit limite inválido rejeita (RangeError), inclusive com lista vazia, sem lançar", async () => {
    for (const lim of [0, -1, 1.5, NaN, Infinity, "2", undefined, null]) {
      for (const items of [[], [1, 2]]) {
        let p;
        try { p = mapLimit(items, lim, async () => 1); } catch { throw new Error("lançou síncrono para limit=" + String(lim)); }
        await assert.rejects(withTimeout(p), (e) => e instanceof RangeError, "limit=" + String(lim));
      }
    }
  });
  await T("series", async () => {
    const order = []; let running = 0, max = 0;
    const mk = (i) => async () => { running++; max = Math.max(max, running); order.push("s" + i); await tick(2); running--; return i; };
    assert.deepEqual(await series([mk(1), mk(2), mk(3)]), [1, 2, 3]); assert.equal(max, 1);
    assert.deepEqual(await series([]), []);
    const ran = [];
    await assert.rejects(series([async () => { ran.push(1); }, async () => { throw new Error("x"); }, async () => { ran.push(3); }]), /x/);
    await tick(5); assert.deepEqual(ran, [1]);
  });

  // ---------- retry
  const mkErr = (retryable = true, extra = {}) => Object.assign(new Error("falha"), { retryable }, extra);
  await T("retry atrasos, cap e sleep injetado", async () => {
    const sl = []; let n = 0;
    await assert.rejects(retry({ times: 5, delay: 100, factor: 2, maxDelay: 250, sleep: async (ms) => { sl.push(ms); } }, async (a) => { n++; throw mkErr(); }), (e) => e.attempts === 5);
    assert.deepEqual(sl, [100, 200, 250, 250]); assert.equal(n, 5);
    const sl2 = [];
    assert.equal(await retry({ times: 4, delay: 10, factor: 3, sleep: async (ms) => { sl2.push(ms); } }, async (a) => { if (a < 3) throw mkErr(); return "ok" + a; }), "ok3");
    assert.deepEqual(sl2, [10, 30]);
  });
  await T("retry números de tentativa", async () => {
    const seen = [];
    await retry({ sleep: async () => {} }, async (a) => { seen.push(a); if (a < 3) throw mkErr(); });
    assert.deepEqual(seen, [1, 2, 3]);
  });
  await T("retry erro não retryable sai na hora", async () => {
    const sl = []; let n = 0; const err = mkErr(false);
    await assert.rejects(retry({ sleep: async (ms) => sl.push(ms) }, async () => { n++; throw err; }), (e) => e === err && e.attempts === 1);
    assert.equal(n, 1); assert.equal(sl.length, 0);
  });
  await T("retry shouldRetry não é chamado na última tentativa e recebe (err, tentativa)", async () => {
    const calls = [];
    await assert.rejects(retry({ times: 3, sleep: async () => {}, shouldRetry: (e, a) => { calls.push(a); return true; } }, async () => { throw mkErr(); }), (e) => e.attempts === 3);
    assert.deepEqual(calls, [1, 2]);
  });
  await T("retry throw síncrono e valores não-objeto", async () => {
    let n = 0;
    assert.equal(await retry({ sleep: async () => {} }, (a) => { n++; if (a < 2) throw mkErr(); return "z"; }), "z");
    await assert.rejects(retry({ times: 2, sleep: async () => {}, shouldRetry: () => true }, async () => { throw "texto"; }), (e) => e === "texto");
    await assert.rejects(retry({ times: 1 }, async () => { throw null; }), (e) => e === null);
  });
  await T("retry times inválido e sleep padrão", async () => {
    for (const t of [0, 1.5, -2, NaN]) await assert.rejects(retry({ times: t }, async () => 1), (e) => e instanceof RangeError);
    const t0 = Date.now(); let n = 0;
    assert.equal(await retry({ times: 3, delay: 15, factor: 1 }, async (a) => { n++; if (a < 3) throw mkErr(); return "ok"; }), "ok");
    assert.ok(Date.now() - t0 >= 25, "o sleep padrão deve esperar de verdade");
    assert.equal(await retry(undefined, async () => 5), 5);
    assert.equal(typeof sleep(1).then, "function");
  });

  // ---------- loader
  await T("loader dedup, cache e ttl", async () => {
    let t = 1000, loads = 0; const ds = [];
    const l = createLoader((k) => { loads++; const d = deferred(); ds.push(d); return d.p; }, { ttl: 50, now: () => t });
    const ps = [l.get("a"), l.get("a"), l.get("a")]; assert.equal(loads, 1);
    ds[0].res("A"); assert.deepEqual(await Promise.all(ps), ["A", "A", "A"]);
    const hit = l.get("a"); assert.equal(typeof hit.then, "function"); assert.equal(await hit, "A"); assert.equal(loads, 1);
    t += 49; assert.equal(await l.get("a"), "A"); assert.equal(loads, 1);
    t += 1; const p2 = l.get("a"); assert.equal(loads, 2); ds[1].res("A2"); assert.equal(await p2, "A2");
    l.get("b"); assert.equal(loads, 3);
  });
  await T("loader falha não é cacheada e chega a todos", async () => {
    let loads = 0; const ds = [];
    const l = createLoader(() => { loads++; const d = deferred(); ds.push(d); return d.p; });
    const ps = [l.get("k"), l.get("k")].map((p) => p.then(() => "ok", (e) => e));
    const err = new Error("boom"); ds[0].rej(err);
    assert.deepEqual(await Promise.all(ps), [err, err]);
    const p3 = l.get("k"); assert.equal(loads, 2); ds[1].res("v"); assert.equal(await p3, "v");
    assert.equal(await l.get("k"), "v"); assert.equal(loads, 2);
  });
  await T("loader load que lança síncrono não deixa lixo", async () => {
    let n = 0;
    const l = createLoader((k) => { n++; if (n === 1) throw new Error("sync"); return "ok"; });
    await assert.rejects(withTimeout(l.get("a")), /sync/);
    assert.equal(await withTimeout(l.get("a")), "ok"); assert.equal(n, 2);
  });
  await T("loader invalidate durante o voo", async () => {
    let loads = 0; const ds = [];
    const l = createLoader(() => { loads++; const d = deferred(); ds.push(d); return d.p; });
    const w1 = l.get("k"); const w1b = l.get("k"); assert.equal(loads, 1);
    l.invalidate("k");
    const w2 = l.get("k"); assert.equal(loads, 2, "get depois de invalidate não pode entrar no voo antigo");
    ds[1].res("novo"); assert.equal(await w2, "novo");
    ds[0].res("velho"); assert.deepEqual(await Promise.all([w1, w1b]), ["velho", "velho"], "quem já esperava recebe o valor do seu voo");
    assert.equal(await l.get("k"), "novo"); assert.equal(loads, 2, "voo velho não pode sobrescrever o cache");
  });
  await T("loader invalidate: voo velho termina antes e não cacheia nem remove o voo novo", async () => {
    let loads = 0; const ds = [];
    const l = createLoader(() => { loads++; const d = deferred(); ds.push(d); return d.p; });
    const w1 = l.get("k"); l.invalidate("k"); const w2 = l.get("k");
    ds[0].res("velho"); assert.equal(await w1, "velho");
    const w3 = l.get("k"); assert.equal(loads, 2, "deve entrar no voo novo, e valor velho não pode ter sido cacheado");
    ds[1].res("novo"); assert.deepEqual(await Promise.all([w2, w3]), ["novo", "novo"]);
    ds.length = 0; l.get("z"); l.clear(); l.get("z"); assert.equal(ds.length, 2);
    // falha de voo invalidado não derruba voo novo
    const l2 = createLoader(() => { const d = deferred(); ds.push(d); return d.p; });
    ds.length = 0; const a = l2.get("k").catch((e) => e); l2.invalidate("k"); const b = l2.get("k");
    const err = new Error("old"); ds[0].rej(err); assert.equal(await a, err);
    const c = l2.get("k"); ds[1].res("fresh"); assert.deepEqual(await Promise.all([b, c]), ["fresh", "fresh"]); assert.equal(ds.length, 2);
  });

  // ---------- syncRecords
  const mkSync = (over = {}) => {
    const st = { fetching: 0, maxFetch: 0, fetchCalls: [], saves: [], saving: 0, maxSave: 0, progress: [], fetchDone: 0, saveWhileFetching: false, total: 0 };
    const opts = {
      limit: 2,
      fetch: async (id) => { st.fetchCalls.push(id); st.fetching++; st.maxFetch = Math.max(st.maxFetch, st.fetching); await tick((id.charCodeAt(0) * 3) % 4); st.fetching--; if (id.startsWith("x")) throw Object.assign(new Error("nf " + id), { code: "NOT_FOUND" }); return { id }; },
      save: async (rec) => { if (st.fetching) st.saveWhileFetching = true; st.saving++; st.maxSave = Math.max(st.maxSave, st.saving); await tick(1); st.saving--; st.saves.push(rec.id); },
      onProgress: (d, t) => st.progress.push([d, t]),
      retryOpts: { sleep: async () => {} },
      ...over,
    };
    return { st, opts };
  };
  await T("sync fluxo básico", async () => {
    const { st, opts } = mkSync();
    const ids = ["a", "xb", "c", "d", "xe", "f", "g"];
    const r = await withTimeout(syncRecords(ids, opts));
    assert.deepEqual(r, { saved: ["a", "c", "d", "f", "g"], missing: ["xb", "xe"] });
    assert.deepEqual(st.saves, ["a", "c", "d", "f", "g"]); assert.equal(st.maxFetch, 2); assert.equal(st.maxSave, 1);
    assert.equal(st.saveWhileFetching, false); assert.deepEqual(st.progress.map((x) => x[0]), [1, 2, 3, 4, 5, 6, 7]); assert.ok(st.progress.every((x) => x[1] === 7));
    assert.deepEqual(await syncRecords([], mkSync().opts), { saved: [], missing: [] });
  });
  await T("sync NOT_FOUND não é repetido; erro retryable é", async () => {
    const calls = {}; const sl = [];
    const { opts } = mkSync({
      fetch: async (id) => { calls[id] = (calls[id] || 0) + 1; if (id === "xn") throw Object.assign(new Error("nf"), { code: "NOT_FOUND" }); if (id === "r" && calls[id] < 3) throw Object.assign(new Error("tmp"), { retryable: true }); return { id }; },
      retryOpts: { sleep: async (ms) => { sl.push(ms); }, delay: 7 },
    });
    const r = await syncRecords(["r", "xn"], opts);
    assert.deepEqual(r, { saved: ["r"], missing: ["xn"] }); assert.equal(calls.r, 3); assert.equal(calls.xn, 1);
    assert.deepEqual(sl, [7, 14]);
  });
  await T("sync erro de fetch aborta sem salvar nada", async () => {
    const { st, opts } = mkSync({
      fetch: async (id) => { await tick(id === "b" ? 1 : 6); if (id === "b") throw Object.assign(new Error("fatal"), { code: "EIO" }); return { id }; },
    });
    await assert.rejects(withTimeout(syncRecords(["a", "b", "c", "d", "e"], opts)), (e) => e.code === "EIO" && e.attempts === 1);
    await tick(30); assert.deepEqual(st.saves, []); assert.deepEqual(st.progress.length <= 2, true);
  });
  await T("sync erro de save leva `saved` e para", async () => {
    const saves = []; const err = new Error("disk");
    const { opts } = mkSync({ save: async (rec) => { if (rec.id === "c") throw err; saves.push(rec.id); } });
    await assert.rejects(syncRecords(["a", "b", "c", "d"], opts), (e) => e === err && JSON.stringify(e.saved) === '["a","b"]');
    await tick(5); assert.deepEqual(saves, ["a", "b"]);
    const { opts: o2 } = mkSync({ save: (rec) => { if (rec.id === "a") throw new Error("sync-save"); } });
    await assert.rejects(syncRecords(["a", "b"], o2), (e) => /sync-save/.test(e.message) && Array.isArray(e.saved) && e.saved.length === 0);
  });
  await T("sync onProgress que lança é ignorado; limit inválido rejeita", async () => {
    const { opts } = mkSync({ onProgress: () => { throw new Error("ui"); } });
    assert.deepEqual((await syncRecords(["a", "b"], opts)).saved, ["a", "b"]);
    const { opts: o2 } = mkSync({ limit: 0 });
    await assert.rejects(withTimeout(syncRecords(["a"], o2)), (e) => e instanceof RangeError);
    const { opts: o3 } = mkSync(); delete o3.onProgress; delete o3.limit;
    assert.deepEqual((await syncRecords(["a", "b", "c", "d", "e"], o3)).saved.length, 5);
  });
  await tick(20);
  if (unhandled) fails.push(`${unhandled} unhandledRejection(s)`);
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
if (fails.length) fail(fails.join(" | "));
