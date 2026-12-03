import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const check = (n, f) => { try { f(); } catch (e) { if (fails.length < 12) fails.push(n + ": " + String(e && e.message).split("\n")[0].slice(0, 200)); } };
const checkA = async (n, f) => { try { await f(); } catch (e) { if (fails.length < 12) fails.push(n + ": " + String(e && e.message).split("\n")[0].slice(0, 200)); } };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20240607);
const ri = (n) => Math.floor(R() * n);
const pick = (a) => a[ri(a.length)];
const load = (p) => import(pathToFileURL(process.cwd() + "/" + p).href + "?t=" + Math.random());
const O = await import("data:text/javascript;base64,Y29uc3QgRVBTID0gMWUtOTsKCmNsYXNzIFRva2VuQnVja2V0IHsKICBjb25zdHJ1Y3Rvcih7IGNhcGFjaXR5LCByZWZpbGxQZXJTZWMsIG5vdyA9IERhdGUubm93LCBpbml0aWFsID0gY2FwYWNpdHkgfSkgewogICAgdGhpcy5jYXBhY2l0eSA9IGNhcGFjaXR5OwogICAgdGhpcy5yZWZpbGxQZXJTZWMgPSByZWZpbGxQZXJTZWM7CiAgICB0aGlzLm5vdyA9IG5vdzsKICAgIHRoaXMudG9rZW5zID0gTWF0aC5taW4oaW5pdGlhbCwgY2FwYWNpdHkpOwogICAgdGhpcy5sYXN0ID0gbm93KCk7CiAgfQoKICBfcmVmaWxsKCkgewogICAgY29uc3QgdCA9IHRoaXMubm93KCk7CiAgICBpZiAodCA8PSB0aGlzLmxhc3QpIHJldHVybjsKICAgIHRoaXMudG9rZW5zID0gTWF0aC5taW4odGhpcy5jYXBhY2l0eSwgdGhpcy50b2tlbnMgKyAoKHQgLSB0aGlzLmxhc3QpICogdGhpcy5yZWZpbGxQZXJTZWMpIC8gMTAwMCk7CiAgICB0aGlzLmxhc3QgPSB0OwogIH0KCiAgYXZhaWxhYmxlKCkgewogICAgdGhpcy5fcmVmaWxsKCk7CiAgICByZXR1cm4gdGhpcy50b2tlbnM7CiAgfQoKICB0cnlUYWtlKG4gPSAxKSB7CiAgICB0aGlzLl9yZWZpbGwoKTsKICAgIGlmIChuID4gdGhpcy5jYXBhY2l0eSkgcmV0dXJuIGZhbHNlOwogICAgaWYgKHRoaXMudG9rZW5zICsgRVBTID49IG4pIHsKICAgICAgdGhpcy50b2tlbnMgPSBNYXRoLm1heCgwLCB0aGlzLnRva2VucyAtIG4pOwogICAgICByZXR1cm4gdHJ1ZTsKICAgIH0KICAgIHJldHVybiBmYWxzZTsKICB9CgogIG1zVW50aWwobiA9IDEpIHsKICAgIHRoaXMuX3JlZmlsbCgpOwogICAgaWYgKG4gPiB0aGlzLmNhcGFjaXR5KSByZXR1cm4gSW5maW5pdHk7CiAgICBpZiAodGhpcy50b2tlbnMgKyBFUFMgPj0gbikgcmV0dXJuIDA7CiAgICByZXR1cm4gTWF0aC5tYXgoMSwgTWF0aC5jZWlsKCgobiAtIHRoaXMudG9rZW5zKSAqIDEwMDApIC8gdGhpcy5yZWZpbGxQZXJTZWMgLSBFUFMpKTsKICB9Cn0KY2xhc3MgTGltaXRlciB7CiAgY29uc3RydWN0b3IoeyBidWNrZXQsIHNsZWVwIH0pIHsKICAgIHRoaXMuYnVja2V0ID0gYnVja2V0OwogICAgdGhpcy5zbGVlcCA9IHNsZWVwOwogICAgdGhpcy5xdWV1ZSA9IFtdOwogICAgdGhpcy5ydW5uaW5nID0gZmFsc2U7CiAgfQoKICBnZXQgcGVuZGluZygpIHsKICAgIHJldHVybiB0aGlzLnF1ZXVlLmxlbmd0aDsKICB9CgogIGFjcXVpcmUobiA9IDEpIHsKICAgIGlmICghTnVtYmVyLmlzSW50ZWdlcihuKSB8fCBuIDwgMSB8fCBuID4gdGhpcy5idWNrZXQuY2FwYWNpdHkpIHsKICAgICAgcmV0dXJuIFByb21pc2UucmVqZWN0KG5ldyBSYW5nZUVycm9yKCJpbnZhbGlkIGNvc3Q6ICIgKyBuKSk7CiAgICB9CiAgICByZXR1cm4gbmV3IFByb21pc2UoKHJlc29sdmUpID0+IHsKICAgICAgdGhpcy5xdWV1ZS5wdXNoKHsgbiwgcmVzb2x2ZSB9KTsKICAgICAgdGhpcy5fcHVtcCgpOwogICAgfSk7CiAgfQoKICBhc3luYyBfcHVtcCgpIHsKICAgIGlmICh0aGlzLnJ1bm5pbmcpIHJldHVybjsKICAgIHRoaXMucnVubmluZyA9IHRydWU7CiAgICB0cnkgewogICAgICB3aGlsZSAodGhpcy5xdWV1ZS5sZW5ndGgpIHsKICAgICAgICBjb25zdCBoZWFkID0gdGhpcy5xdWV1ZVswXTsKICAgICAgICBjb25zdCB3YWl0ID0gdGhpcy5idWNrZXQubXNVbnRpbChoZWFkLm4pOwogICAgICAgIGlmICh3YWl0ID09PSAwICYmIHRoaXMuYnVja2V0LnRyeVRha2UoaGVhZC5uKSkgewogICAgICAgICAgdGhpcy5xdWV1ZS5zaGlmdCgpOwogICAgICAgICAgaGVhZC5yZXNvbHZlKCk7CiAgICAgICAgfSBlbHNlIHsKICAgICAgICAgIGF3YWl0IHRoaXMuc2xlZXAoTWF0aC5tYXgoMSwgd2FpdCkpOwogICAgICAgIH0KICAgICAgfQogICAgfSBmaW5hbGx5IHsKICAgICAgdGhpcy5ydW5uaW5nID0gZmFsc2U7CiAgICB9CiAgfQp9CmV4cG9ydCB7IFRva2VuQnVja2V0LCBMaW1pdGVyIH07Cg==");
let SB, SL;
try { SB = await load("src/bucket.mjs"); SL = await load("src/limiter.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }
const near = (a, b, tol = 1e-6) => assert.ok((a === b) || Math.abs(a - b) <= tol, `esperado ${b}, veio ${a}`);
const mk = (M, o, clock) => new M.TokenBucket({ now: () => clock.t, ...o });
for (const [name, M] of [["aluno", { TokenBucket: SB.TokenBucket }], ["oráculo", { TokenBucket: O.TokenBucket }]]) {
  const tag = name === "aluno" ? "" : "[oráculo] ";
  check(tag + "acúmulo fracionário contínuo", () => { const c = { t: 0 }; const b = mk(M, { capacity: 5, refillPerSec: 5, initial: 0 }, c); c.t = 300; near(b.available(), 1.5); c.t = 500; near(b.available(), 2.5); c.t = 510; near(b.available(), 2.55); });
  check(tag + "consultas frequentes não perdem crédito", () => { const c = { t: 0 }; const b = mk(M, { capacity: 100, refillPerSec: 3, initial: 0 }, c); for (let i = 0; i < 1000; i++) { c.t += 7; b.available(); } near(b.available(), 21, 1e-6); });
  check(tag + "relógio volta", () => { const c = { t: 0 }; const b = mk(M, { capacity: 10, refillPerSec: 1, initial: 0 }, c); c.t = 5000; near(b.available(), 5); c.t = 2000; near(b.available(), 5); assert.equal(b.tryTake(5), true); near(b.available(), 0); c.t = 5000; near(b.available(), 0); c.t = 7000; near(b.available(), 2); });
  check(tag + "relógio volta e tryTake", () => { const c = { t: 1000 }; const b = mk(M, { capacity: 4, refillPerSec: 2, initial: 4 }, c); assert.equal(b.tryTake(3), true); c.t = 0; assert.equal(b.tryTake(2), false); near(b.available(), 1); c.t = 1000; near(b.available(), 1); c.t = 1500; near(b.available(), 2); });
  check(tag + "ocioso cheio não gera rajada", () => { const c = { t: 0 }; const b = mk(M, { capacity: 3, refillPerSec: 1 }, c); c.t = 100000; assert.equal(b.tryTake(3), true); assert.equal(b.tryTake(1), false); c.t = 100500; near(b.available(), 0.5); });
  check(tag + "capacidade e msUntil", () => { const c = { t: 0 }; const b = mk(M, { capacity: 4, refillPerSec: 3, initial: 0 }, c); assert.equal(b.msUntil(1), 334); assert.equal(b.msUntil(4), 1334); assert.equal(b.msUntil(5), Infinity); assert.equal(b.tryTake(5), false); c.t = 334; assert.equal(b.msUntil(1), 0); assert.equal(b.tryTake(1), true); near(b.available(), 0.002, 1e-6); });
  check(tag + "initial e default", () => { const c = { t: 0 }; assert.equal(mk(M, { capacity: 7, refillPerSec: 1 }, c).available(), 7); assert.equal(mk(M, { capacity: 7, refillPerSec: 1, initial: 2 }, c).available(), 2); });
}
// fuzz do balde
let nf = 0;
for (let s = 0; s < 250; s++) {
  const cap = 1 + ri(8), rate = pick([1, 2, 3, 5, 7, 10, 0.5, 2.5]), initial = ri(2) ? cap : ri(cap + 1);
  const c1 = { t: ri(1000) }, c2 = { t: c1.t };
  const b1 = mk({ TokenBucket: SB.TokenBucket }, { capacity: cap, refillPerSec: rate, initial }, c1), b2 = mk({ TokenBucket: O.TokenBucket }, { capacity: cap, refillPerSec: rate, initial }, c2);
  const log = [];
  for (let i = 0; i < 40; i++) {
    const k = ri(10); const dt = k === 0 ? -(1 + ri(3000)) : k === 1 ? 0 : k < 6 ? 1 + ri(60) : ri(2500);
    c1.t += dt; c2.t += dt; log.push("dt" + dt);
    const w = ri(4), n = 1 + ri(cap + 1);
    let r1, r2;
    try { if (w === 0) { r1 = b1.tryTake(n); r2 = b2.tryTake(n); } else if (w === 1) { r1 = b1.msUntil(n); r2 = b2.msUntil(n); } else { r1 = b1.available(); r2 = b2.available(); } } catch (e) { r1 = "THROW"; }
    log.push(["take", "ms", "av", "av"][w] + (w < 2 ? n : ""));
    const ok = typeof r2 === "number" ? typeof r1 === "number" && (r1 === r2 || Math.abs(r1 - r2) <= (w === 1 ? 1 : 1e-6)) : r1 === r2;
    if (!ok) { if (nf++ < 4) fails.push(`fuzz balde cap=${cap} rate=${rate} init=${initial}: ${log.slice(-6).join(" ")} => esperado ${r2}, veio ${r1}`); break; }
  }
}
// harness de tempo virtual para o Limiter
async function flush() { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); }
async function scenario(Bk, Lm, spec) {
  const c = { t: 0 }; const timers = []; let seq = 0;
  const bucket = new Bk({ capacity: spec.cap, refillPerSec: spec.rate, initial: spec.initial, now: () => c.t });
  const sleep = (ms) => new Promise((r) => timers.push({ at: c.t + ms, seq: seq++, r }));
  const lim = new Lm({ bucket, sleep });
  const res = []; let steps = 0, ai = 0;
  const arr = spec.arrivals;
  while (steps++ < 4000) {
    await flush();
    timers.sort((x, y) => x.at - y.at || x.seq - y.seq);
    const nextT = timers.length ? timers[0].at : Infinity, nextA = ai < arr.length ? arr[ai].t : Infinity;
    if (nextT === Infinity && nextA === Infinity) break;
    if (nextA <= nextT) {
      const a = arr[ai++]; c.t = Math.max(c.t, a.t); const id = ai - 1;
      let p; try { p = lim.acquire(a.n); } catch (e) { res.push([id, "throw", c.t]); continue; }
      p.then(() => res.push([id, "ok", c.t]), (e) => res.push([id, e instanceof RangeError ? "range" : "err", c.t]));
    } else { const tm = timers.shift(); c.t = Math.max(c.t, tm.at); tm.r(); }
  }
  await flush();
  return { res, pending: lim.pending, order: res.filter((x) => x[1] === "ok").map((x) => x[0]) };
}
const specs = [];
specs.push({ cap: 10, rate: 10, initial: 0, arrivals: [{ t: 0, n: 10 }, { t: 0, n: 1 }, { t: 0, n: 1 }] });
specs.push({ cap: 10, rate: 5, initial: 10, arrivals: [{ t: 0, n: 100 }, { t: 0, n: 4 }, { t: 0, n: 0 }, { t: 0, n: 2.5 }, { t: 10, n: 4 }, { t: 20, n: 7 }] });
specs.push({ cap: 3, rate: 1, initial: 3, arrivals: [{ t: 0, n: 3 }, { t: 0, n: 2 }, { t: 0, n: 1 }, { t: 500, n: 3 }] });
specs.push({ cap: 5, rate: 4, initial: 0, arrivals: [{ t: 0, n: 5 }, { t: 1, n: 1 }, { t: 2, n: 4 }, { t: 3, n: 2 }, { t: 9000, n: 5 }, { t: 9000, n: 5 }] });
for (let i = 0; i < 120; i++) {
  const cap = 1 + ri(8); let t = 0; const arrivals = [];
  for (let k = 0, m = 3 + ri(12); k < m; k++) { t += ri(3) === 0 ? 0 : ri(4) === 0 ? ri(5000) : ri(400); arrivals.push({ t, n: ri(14) === 0 ? pick([0, 1.5, -1, cap + 1, 100]) : 1 + ri(cap) }); }
  specs.push({ cap, rate: pick([1, 2, 3, 5, 10, 4]), initial: ri(2) ? cap : ri(cap + 1), arrivals });
}
let nl = 0;
for (let i = 0; i < specs.length; i++) {
  const sp = specs[i];
  let got; try { got = await scenario(SB.TokenBucket, SL.Limiter, sp); } catch (e) { got = { err: String(e && e.message) }; }
  const exp = await scenario(O.TokenBucket, O.Limiter, sp);
  let why = null;
  if (got.err) why = "exceção: " + got.err;
  else if (JSON.stringify(got.order) !== JSON.stringify(exp.order)) why = `ordem de resolução ${JSON.stringify(got.order)} != ${JSON.stringify(exp.order)}`;
  else if (got.pending !== exp.pending) why = `pending ${got.pending} != ${exp.pending}`;
  else {
    const g = new Map(got.res.map((x) => [x[0], x])), e2 = new Map(exp.res.map((x) => [x[0], x]));
    for (const [id, x] of e2) { const y = g.get(id); if (!y) { why = `pedido ${id} (n=${sp.arrivals[id].n}) nunca terminou (esperado ${x[1]} em ${x[2]}ms)`; break; } if (y[1] !== x[1] || Math.abs(y[2] - x[2]) > 2) { why = `pedido ${id} (n=${sp.arrivals[id].n}): ${y[1]}@${y[2]} esperado ${x[1]}@${x[2]}`; break; } }
  }
  if (why && nl++ < 5) fails.push(`limiter cenário ${i} ${JSON.stringify({ cap: sp.cap, rate: sp.rate, initial: sp.initial })}: ${why}`);
}

if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
