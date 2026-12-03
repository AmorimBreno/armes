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
const O = await import("data:text/javascript;base64,Y2xhc3MgTFJVIHsKICBjb25zdHJ1Y3RvcihtYXgpIHsKICAgIHRoaXMubWF4ID0gbWF4OwogICAgdGhpcy5tYXAgPSBuZXcgTWFwKCk7CiAgfQoKICBnZXQgc2l6ZSgpIHsKICAgIHJldHVybiB0aGlzLm1hcC5zaXplOwogIH0KCiAgcGVlayhrZXkpIHsKICAgIHJldHVybiB0aGlzLm1hcC5nZXQoa2V5KTsKICB9CgogIGdldChrZXkpIHsKICAgIGlmICghdGhpcy5tYXAuaGFzKGtleSkpIHJldHVybiB1bmRlZmluZWQ7CiAgICBjb25zdCB2ID0gdGhpcy5tYXAuZ2V0KGtleSk7CiAgICB0aGlzLm1hcC5kZWxldGUoa2V5KTsKICAgIHRoaXMubWFwLnNldChrZXksIHYpOwogICAgcmV0dXJuIHY7CiAgfQoKICBzZXQoa2V5LCB2YWx1ZSkgewogICAgdGhpcy5tYXAuZGVsZXRlKGtleSk7CiAgICB0aGlzLm1hcC5zZXQoa2V5LCB2YWx1ZSk7CiAgICBjb25zdCBldmljdGVkID0gW107CiAgICB3aGlsZSAodGhpcy5tYXAuc2l6ZSA+IHRoaXMubWF4KSB7CiAgICAgIGNvbnN0IG9sZGVzdCA9IHRoaXMubWFwLmtleXMoKS5uZXh0KCkudmFsdWU7CiAgICAgIHRoaXMubWFwLmRlbGV0ZShvbGRlc3QpOwogICAgICBldmljdGVkLnB1c2gob2xkZXN0KTsKICAgIH0KICAgIHJldHVybiBldmljdGVkOwogIH0KCiAgZGVsZXRlKGtleSkgewogICAgcmV0dXJuIHRoaXMubWFwLmRlbGV0ZShrZXkpOwogIH0KCiAgZW50cmllcygpIHsKICAgIHJldHVybiBbLi4udGhpcy5tYXAuZW50cmllcygpXTsKICB9CgogIGNsZWFyKCkgewogICAgdGhpcy5tYXAuY2xlYXIoKTsKICB9Cn0KCmV4cG9ydCBjbGFzcyBBc3luY0NhY2hlIHsKICBjb25zdHJ1Y3Rvcih7IG1heCA9IDEwMCwgdHRsTXMgPSBJbmZpbml0eSwgbm93ID0gRGF0ZS5ub3cgfSA9IHt9KSB7CiAgICB0aGlzLmxydSA9IG5ldyBMUlUobWF4KTsKICAgIHRoaXMudHRsTXMgPSB0dGxNczsKICAgIHRoaXMubm93ID0gbm93OwogICAgdGhpcy5pbmZsaWdodCA9IG5ldyBNYXAoKTsKICB9CgogIF9wdXJnZSgpIHsKICAgIGNvbnN0IHQgPSB0aGlzLm5vdygpOwogICAgZm9yIChjb25zdCBbaywgZV0gb2YgdGhpcy5scnUuZW50cmllcygpKSBpZiAodCA+PSBlLmV4cGlyZXNBdCkgdGhpcy5scnUuZGVsZXRlKGspOwogIH0KCiAgX3N0b3JlKGtleSwgdmFsdWUpIHsKICAgIHRoaXMuX3B1cmdlKCk7CiAgICB0aGlzLmxydS5zZXQoa2V5LCB7IHZhbHVlLCBleHBpcmVzQXQ6IHRoaXMubm93KCkgKyB0aGlzLnR0bE1zIH0pOwogIH0KCiAgZ2V0IHNpemUoKSB7CiAgICB0aGlzLl9wdXJnZSgpOwogICAgcmV0dXJuIHRoaXMubHJ1LnNpemU7CiAgfQoKICBwZWVrKGtleSkgewogICAgY29uc3QgZSA9IHRoaXMubHJ1LnBlZWsoa2V5KTsKICAgIHJldHVybiBlICYmIHRoaXMubm93KCkgPCBlLmV4cGlyZXNBdCA/IGUudmFsdWUgOiB1bmRlZmluZWQ7CiAgfQoKICBzZXQoa2V5LCB2YWx1ZSkgewogICAgdGhpcy5pbmZsaWdodC5kZWxldGUoa2V5KTsKICAgIHRoaXMuX3N0b3JlKGtleSwgdmFsdWUpOwogIH0KCiAgaW52YWxpZGF0ZShrZXkpIHsKICAgIGNvbnN0IGhhZCA9IHRoaXMubHJ1LmRlbGV0ZShrZXkpOwogICAgY29uc3QgaGFkMiA9IHRoaXMuaW5mbGlnaHQuZGVsZXRlKGtleSk7CiAgICByZXR1cm4gaGFkIHx8IGhhZDI7CiAgfQoKICBjbGVhcigpIHsKICAgIHRoaXMubHJ1LmNsZWFyKCk7CiAgICB0aGlzLmluZmxpZ2h0LmNsZWFyKCk7CiAgfQoKICBnZXQoa2V5LCBsb2FkZXIsIHsgc2lnbmFsIH0gPSB7fSkgewogICAgaWYgKHNpZ25hbCAmJiBzaWduYWwuYWJvcnRlZCkgcmV0dXJuIFByb21pc2UucmVqZWN0KHNpZ25hbC5yZWFzb24pOwogICAgY29uc3QgZSA9IHRoaXMubHJ1LnBlZWsoa2V5KTsKICAgIGlmIChlKSB7CiAgICAgIGlmICh0aGlzLm5vdygpIDwgZS5leHBpcmVzQXQpIHsKICAgICAgICB0aGlzLmxydS5nZXQoa2V5KTsKICAgICAgICByZXR1cm4gUHJvbWlzZS5yZXNvbHZlKGUudmFsdWUpOwogICAgICB9CiAgICAgIHRoaXMubHJ1LmRlbGV0ZShrZXkpOwogICAgfQogICAgbGV0IGYgPSB0aGlzLmluZmxpZ2h0LmdldChrZXkpOwogICAgaWYgKCFmKSBmID0gdGhpcy5fc3RhcnQoa2V5LCBsb2FkZXIpOwogICAgcmV0dXJuIHRoaXMuX3dhaXQoa2V5LCBmLCBzaWduYWwpOwogIH0KCiAgX3N0YXJ0KGtleSwgbG9hZGVyKSB7CiAgICBjb25zdCBjdGwgPSBuZXcgQWJvcnRDb250cm9sbGVyKCk7CiAgICBjb25zdCBmID0geyBjdGwsIHdhaXRlcnM6IDAsIHByb21pc2U6IG51bGwgfTsKICAgIHRoaXMuaW5mbGlnaHQuc2V0KGtleSwgZik7CiAgICBsZXQgcDsKICAgIHRyeSB7CiAgICAgIHAgPSBQcm9taXNlLnJlc29sdmUobG9hZGVyKGN0bC5zaWduYWwpKTsKICAgIH0gY2F0Y2ggKGVycikgewogICAgICBwID0gUHJvbWlzZS5yZWplY3QoZXJyKTsKICAgIH0KICAgIGYucHJvbWlzZSA9IHAudGhlbigKICAgICAgKHZhbHVlKSA9PiB7CiAgICAgICAgaWYgKHRoaXMuaW5mbGlnaHQuZ2V0KGtleSkgPT09IGYpIHsKICAgICAgICAgIHRoaXMuaW5mbGlnaHQuZGVsZXRlKGtleSk7CiAgICAgICAgICB0aGlzLl9zdG9yZShrZXksIHZhbHVlKTsKICAgICAgICB9CiAgICAgICAgcmV0dXJuIHZhbHVlOwogICAgICB9LAogICAgICAoZXJyKSA9PiB7CiAgICAgICAgaWYgKHRoaXMuaW5mbGlnaHQuZ2V0KGtleSkgPT09IGYpIHRoaXMuaW5mbGlnaHQuZGVsZXRlKGtleSk7CiAgICAgICAgdGhyb3cgZXJyOwogICAgICB9LAogICAgKTsKICAgIHJldHVybiBmOwogIH0KCiAgX3dhaXQoa2V5LCBmLCBzaWduYWwpIHsKICAgIHJldHVybiBuZXcgUHJvbWlzZSgocmVzb2x2ZSwgcmVqZWN0KSA9PiB7CiAgICAgIGYud2FpdGVycysrOwogICAgICBsZXQgZG9uZSA9IGZhbHNlOwogICAgICBjb25zdCBvbkFib3J0ID0gKCkgPT4gewogICAgICAgIGlmIChkb25lKSByZXR1cm47CiAgICAgICAgZG9uZSA9IHRydWU7CiAgICAgICAgZi53YWl0ZXJzLS07CiAgICAgICAgcmVqZWN0KHNpZ25hbC5yZWFzb24pOwogICAgICAgIGlmIChmLndhaXRlcnMgPT09IDApIHsKICAgICAgICAgIGlmICh0aGlzLmluZmxpZ2h0LmdldChrZXkpID09PSBmKSB0aGlzLmluZmxpZ2h0LmRlbGV0ZShrZXkpOwogICAgICAgICAgZi5jdGwuYWJvcnQoc2lnbmFsLnJlYXNvbik7CiAgICAgICAgfQogICAgICB9OwogICAgICBpZiAoc2lnbmFsKSBzaWduYWwuYWRkRXZlbnRMaXN0ZW5lcigiYWJvcnQiLCBvbkFib3J0LCB7IG9uY2U6IHRydWUgfSk7CiAgICAgIGYucHJvbWlzZS50aGVuKAogICAgICAgICh2KSA9PiB7IGlmIChkb25lKSByZXR1cm47IGRvbmUgPSB0cnVlOyBpZiAoc2lnbmFsKSBzaWduYWwucmVtb3ZlRXZlbnRMaXN0ZW5lcigiYWJvcnQiLCBvbkFib3J0KTsgcmVzb2x2ZSh2KTsgfSwKICAgICAgICAoZSkgPT4geyBpZiAoZG9uZSkgcmV0dXJuOyBkb25lID0gdHJ1ZTsgaWYgKHNpZ25hbCkgc2lnbmFsLnJlbW92ZUV2ZW50TGlzdGVuZXIoImFib3J0Iiwgb25BYm9ydCk7IHJlamVjdChlKTsgfSwKICAgICAgKTsKICAgIH0pOwogIH0KfQo=");
let SC;
try { SC = await load("src/cache.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }
process.on("unhandledRejection", (e) => { if (fails.length < 12 && !fails.some((f) => f.startsWith("unhandledRejection"))) fails.push("unhandledRejection: " + String(e && e.message || e)); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
const KEYS = ["a", "b", "c"];
async function run(M, script, cfg) {
  const clock = { t: 0 };
  const cache = new M.AsyncCache({ max: cfg.max, ttlMs: cfg.ttl, now: () => clock.t });
  const calls = [], st = {}, ctrls = new Map(), snaps = [];
  const snapshot = () => JSON.stringify({ g: Object.keys(st).sort().map((k) => k + "=" + st[k]), c: calls.map((c) => `${c.key}:${c.state}:${c.sig.aborted ? "A" : "-"}`), size: cache.size, p: KEYS.map((k) => String(cache.peek(k))) });
  for (const op of script) {
    try {
      switch (op.o) {
        case "get": {
          const ac = op.ab ? new AbortController() : null; if (ac) ctrls.set(op.id, ac);
          const loader = (sig) => new Promise((res, rej) => { const c = { key: op.key, res, rej, sig, state: "pending" }; calls.push(c); if (cfg.coop) sig.addEventListener("abort", () => { if (c.state === "pending") { c.state = "coop-err"; rej(new Error("cooperative abort")); } }); });
          st[op.id] = "pending";
          cache.get(op.key, loader, ac ? { signal: ac.signal } : undefined).then((v) => { st[op.id] = "ok:" + v; }, (e) => { st[op.id] = "err:" + (e && e.name === "AbortError" ? "AbortError" : e && e.message); });
          break;
        }
        case "abort": ctrls.get(op.id)?.abort(); break;
        case "resolve": { const c = calls.find((x) => x.key === op.key && x.state === "pending"); if (c) { c.state = "ok"; c.res(op.v); } break; }
        case "reject": { const c = calls.find((x) => x.key === op.key && x.state === "pending"); if (c) { c.state = "err"; c.rej(new Error("boom")); } break; }
        case "tick": clock.t += op.ms; break;
        case "inv": cache.invalidate(op.key); break;
        case "set": cache.set(op.key, op.v); break;
        case "clear": cache.clear(); break;
        case "peek": break;
      }
    } catch (e) { st["THROW" + snaps.length] = String(e && e.message); }
    await flush();
    snaps.push(snapshot());
  }
  return snaps;
}
let seq = 0;
const gen = (n) => {
  const s = [];
  for (let i = 0; i < n; i++) {
    const k = pick(KEYS), r = ri(100);
    if (r < 28) s.push({ o: "get", key: k, id: "g" + i, ab: ri(3) === 0 });
    else if (r < 48) s.push({ o: "resolve", key: k, v: "v" + (seq++) });
    else if (r < 55) s.push({ o: "reject", key: k });
    else if (r < 67) s.push({ o: "tick", ms: 1 + ri(70) });
    else if (r < 73) s.push({ o: "inv", key: k });
    else if (r < 80) s.push({ o: "set", key: k, v: "s" + (seq++) });
    else if (r < 91) s.push({ o: "abort", id: "g" + ri(i + 1) });
    else if (r < 93) s.push({ o: "clear" });
    else s.push({ o: "peek" });
  }
  return s;
};
const G = (key, id, ab) => ({ o: "get", key, id, ab }), RES = (key, v) => ({ o: "resolve", key, v });
const named = [
  ["invalidate durante voo: resultado velho não entra e novo get recarrega", { max: 5, ttl: Infinity }, [G("a", "x"), { o: "inv", key: "a" }, G("a", "y"), RES("a", "old"), RES("a", "new"), { o: "peek" }, G("a", "z")]],
  ["finally do voo antigo não apaga o voo novo", { max: 5, ttl: Infinity }, [G("a", "x"), { o: "inv", key: "a" }, G("a", "y"), RES("a", "old"), G("a", "z"), G("a", "w"), RES("a", "new")]],
  ["TTL conta a partir da conclusão", { max: 5, ttl: 1000 }, [G("a", "x"), { o: "tick", ms: 800 }, RES("a", "v"), { o: "tick", ms: 900 }, { o: "peek" }, { o: "tick", ms: 100 }, { o: "peek" }]],
  ["set em chave existente conta como uso recente", { max: 2, ttl: Infinity }, [{ o: "set", key: "a", v: 1 }, { o: "set", key: "b", v: 2 }, { o: "set", key: "a", v: 3 }, { o: "set", key: "c", v: 4 }, { o: "peek" }]],
  ["abortar todos não deixa voo zumbi", { max: 5, ttl: Infinity, coop: false }, [G("a", "x", true), { o: "abort", id: "x" }, G("a", "y"), RES("a", "fresh")]],
  ["abort de um só não derruba os outros", { max: 5, ttl: Infinity }, [G("a", "x", true), G("a", "y"), { o: "abort", id: "x" }, RES("a", "v")]],
  ["set durante voo desanexa a carga", { max: 5, ttl: Infinity }, [G("a", "x"), { o: "set", key: "a", v: "manual" }, RES("a", "late"), { o: "peek" }, G("a", "y")]],
  ["expirada não é servida nem conta como size", { max: 2, ttl: 10 }, [{ o: "set", key: "a", v: 1 }, { o: "tick", ms: 10 }, { o: "set", key: "b", v: 2 }, { o: "set", key: "c", v: 3 }, { o: "peek" }]],
];
const expectNamed = {
  0: (s) => { const last = JSON.parse(s.at(-1)); const r = JSON.parse(s[3]); return null; },
};
let nn = 0;
for (const [name, cfg, script] of named) {
  const exp = await run(O, script, cfg), got = await run(SC, script, cfg);
  const i = exp.findIndex((x, k) => x !== got[k]);
  if (i >= 0 && nn++ < 8) fails.push(`${name} (passo ${i}: ${JSON.stringify(script[i])}): esperado ${exp[i]} / veio ${got[i]}`);
}
// asserções diretas (documentam o comportamento esperado, independentes do oráculo)
const sc = async (name, f) => { let to; await checkA(name, () => Promise.race([f(), new Promise((_, r) => { to = setTimeout(() => r(new Error("timeout: promessa nunca resolveu")), 1500); })])); clearTimeout(to); };
await sc("direto: invalidate durante voo", async () => {
  const c = new SC.AsyncCache({ max: 5 }); let calls = [];
  const ld = () => new Promise((res) => calls.push(res));
  const p1 = c.get("k", ld); c.invalidate("k"); const p2 = c.get("k", ld);
  assert.equal(calls.length, 2, "get após invalidate deve iniciar nova carga");
  calls[0]("old"); assert.equal(await p1, "old"); await flush(); assert.equal(c.peek("k"), undefined, "valor velho foi cacheado");
  const p3 = c.get("k", ld); assert.equal(calls.length, 2, "get3 deveria juntar-se à carga nova");
  calls[1]("new"); assert.equal(await p2, "new"); assert.equal(await p3, "new"); assert.equal(c.peek("k"), "new");
});
await sc("direto: TTL após carga lenta", async () => {
  let t = 0; const c = new SC.AsyncCache({ ttlMs: 1000, now: () => t }); let res;
  const p = c.get("k", () => new Promise((r) => (res = r))); t = 800; res("v"); await p; t = 1700;
  assert.equal(c.peek("k"), "v"); t = 1800; assert.equal(c.peek("k"), undefined);
});
await sc("direto: set em existente + LRU", async () => {
  const c = new SC.AsyncCache({ max: 2 }); c.set("a", 1); c.set("b", 2); c.set("a", 3); c.set("c", 4);
  assert.equal(c.peek("a"), 3); assert.equal(c.peek("b"), undefined); assert.equal(c.peek("c"), 4); assert.equal(c.size, 2);
});
await sc("direto: abort e nova carga", async () => {
  const c = new SC.AsyncCache({ max: 5 }); const ac = new AbortController(); let sig, n = 0;
  const ld = (s) => new Promise(() => { n++; sig = s; });
  const p = c.get("k", ld, { signal: ac.signal }); p.catch(() => {}); ac.abort();
  await assert.rejects(p); assert.equal(sig.aborted, true); await flush();
  const p2 = c.get("k", () => Promise.resolve("ok")); assert.equal(await p2, "ok"); assert.equal(n, 1);
  await assert.rejects(c.get("k2", ld, { signal: AbortSignal.abort() }), (e) => e.name === "AbortError"); assert.equal(n, 1, "signal já abortado não deve iniciar carga");
});
// fuzz comparando com o oráculo
let nf = 0;
for (let i = 0; i < 160; i++) {
  const cfg = { max: 1 + ri(3), ttl: pick([Infinity, 50, 120]), coop: ri(2) === 0 }, script = gen(26);
  const exp = await run(O, script, cfg); let got; try { got = await run(SC, script, cfg); } catch (e) { got = []; }
  const j = exp.findIndex((x, k) => x !== got[k]);
  if (j >= 0 && nf++ < 4) fails.push(`fuzz cfg=${JSON.stringify(cfg)} passo ${j} op=${JSON.stringify(script[j])}: esperado ${exp[j]} / veio ${got[j]}`);
}

if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
