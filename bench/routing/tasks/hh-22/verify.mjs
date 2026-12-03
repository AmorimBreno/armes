import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
const fails = [];
const check = (n, f) => { try { f(); } catch (e) { if (fails.length < 12) fails.push(n + ": " + String(e && e.message).split("\n")[0].slice(0, 200)); } };
const checkA = async (n, f) => { try { await f(); } catch (e) { if (fails.length < 12) fails.push(n + ": " + String(e && e.message).split("\n")[0].slice(0, 200)); } };
const load = (p) => import(pathToFileURL(process.cwd() + "/" + p).href + "?t=" + Math.random());
let M, P, C, Cu, Ra;
try { M = await load("src/memo.mjs"); P = await load("src/pricing.mjs"); C = await load("src/cart.mjs"); Cu = await load("src/customers.mjs"); Ra = await load("src/rates.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }
const { memoize } = M;
const counter = (impl) => { const f = (...a) => { f.n++; return impl(...a); }; f.n = 0; return f; };
const mm = (impl, o) => { const f = counter(impl); const g = memoize(f, o); Object.defineProperty(g, "n", { get: () => f.n }); return g; };
const clock = () => { const c = { t: 0, now: () => c.t }; return c; };
const tick = () => new Promise((r) => setImmediate(r));

// ---- chave padrão
check("undefined vs null", () => { const f = mm((x) => String(x)); f(undefined); f(null); assert.equal(f.n, 2); });
check("1 vs '1'", () => { const f = mm((x) => typeof x); assert.equal(f(1), "number"); assert.equal(f("1"), "string"); });
check("colisão por separador", () => { const f = mm((...a) => a.length); assert.equal(f("a|b"), 1); assert.equal(f("a", "b"), 2); assert.equal(f('a","b'), 1); });
check("Set por conteúdo", () => { const f = mm((s) => [...s].join()); assert.equal(f(new Set([1, 2])), "1,2"); assert.equal(f(new Set([1, 3])), "1,3"); assert.equal(f(new Set([2, 1])), "1,2"); assert.equal(f.n, 2); });
check("Set ordem não importa", () => { const f = mm((s) => s.size); f(new Set([1, 2, 3])); f(new Set([3, 1, 2])); assert.equal(f.n, 1); });
check("Map por conteúdo", () => { const f = mm((m) => m.size); f(new Map([["a", 1]])); f(new Map([["a", 2]])); f(new Map([["a", 1]])); assert.equal(f.n, 2); });
check("Map ordem não importa", () => { const f = mm((m) => m.size); f(new Map([["a", 1], ["b", 2]])); f(new Map([["b", 2], ["a", 1]])); assert.equal(f.n, 1); });
check("Date por instante", () => { const f = mm((d) => d.getTime()); f(new Date(1000)); f(new Date(2000)); f(new Date(1000)); assert.equal(f.n, 2); });
check("Date vs número vs string", () => { const f = mm((d) => typeof d); f(new Date(5)); f(5); f("5"); assert.equal(f.n, 3); });
check("NaN igual a NaN, 0 igual a -0", () => { const f = mm((x) => 1); f(NaN); f(NaN); assert.equal(f.n, 1); f(0); f(-0); assert.equal(f.n, 2); });
check("objetos: ordem das chaves", () => { const f = mm((o) => 1); f({ a: 1, b: { c: 2, d: 3 } }); f({ b: { d: 3, c: 2 }, a: 1 }); assert.equal(f.n, 1); f({ a: 1, b: { c: 2, d: 4 } }); assert.equal(f.n, 2); });
check("array vs objeto, ordem de array", () => { const f = mm((o) => 1); f([1, 2]); f([2, 1]); f({ 0: 1, 1: 2 }); assert.equal(f.n, 3); });
check("array com undefined vs null", () => { const f = mm((o) => 1); f([undefined]); f([null]); assert.equal(f.n, 2); });
check("Set vs array vs objeto vazio", () => { const f = mm((o) => 1); f(new Set()); f([]); f({}); f(new Map()); assert.equal(f.n, 4); });
check("bigint", () => { const f = mm((o) => 1); f(1n); f(1); f(1n); assert.equal(f.n, 2); });
check("função/circular -> TypeError", () => { const f = memoize(() => 1); assert.throws(() => f(() => 1), TypeError); const o = {}; o.o = o; assert.throws(() => f(o), TypeError); });
check("mesmo objeto repetido (não circular)", () => { const f = memoize(() => 1); const s = { a: 1 }; assert.equal(f([s, s]), 1); });
check("key custom", () => { const f = counter((a, b) => a + b); const g = memoize(f, { key: (a) => String(a) }); g(1, 2); assert.equal(g(1, 5), 3); });

// ---- isolamento
check("mutar resultado não afeta futuros", () => { const f = memoize(() => ({ a: [1, 2, 3], s: new Set([1]) })); const r1 = f(); r1.a.push(9); r1.s.add(5); r1.x = 1; const r2 = f(); assert.deepEqual(r2, { a: [1, 2, 3], s: new Set([1]) }); r2.a.sort((p, q) => q - p); assert.deepEqual(f().a, [1, 2, 3]); assert.notEqual(f(), f()); });
check("fn que guarda a referência", () => { const inner = { v: 1 }; const f = memoize(() => inner); f(); inner.v = 2; assert.equal(f().v, 1); });
check("primitivos e null", () => { const f = memoize((x) => x); assert.equal(f(3), 3); assert.equal(f(null), null); assert.equal(f(undefined), undefined); assert.equal(f("s"), "s"); });
await checkA("promise: cópia por await", async () => { const f = memoize(async () => ({ a: [1] })); const [x, y] = await Promise.all([f(), f()]); x.a.push(2); assert.deepEqual(y.a, [1]); const z = await f(); assert.deepEqual(z.a, [1]); z.a.push(3); assert.deepEqual((await f()).a, [1]); });
check("sempre promise", () => { const f = memoize(async () => 1); const p1 = f(); const p2 = f(); assert.ok(p1 instanceof Promise && p2 instanceof Promise); });

// ---- TTL
check("ttl exato expira", () => { const c = clock(); const f = counter(() => 1); const g = memoize(f, { ttl: 100, now: c.now }); g(); c.t = 99; g(); assert.equal(f.n, 1); c.t = 100; g(); assert.equal(f.n, 2); });
check("ttl conta do guardado, não renova no hit", () => { const c = clock(); const f = counter(() => 1); const g = memoize(f, { ttl: 100, now: c.now }); g(); c.t = 60; g(); c.t = 120; g(); assert.equal(f.n, 2); });
await checkA("ttl assíncrono conta da liquidação", async () => {
  const c = clock(); let release; const f = counter(() => new Promise((r) => { release = r; }));
  const g = memoize(f, { ttl: 100, now: c.now });
  const p = g(); c.t = 500; const p2 = g(); assert.equal(f.n, 1);
  release(7); assert.equal(await p, 7); assert.equal(await p2, 7);
  c.t = 599; assert.equal(await g(), 7); assert.equal(f.n, 1);
  c.t = 600; g(); assert.equal(f.n, 2);
});

// ---- concorrência / erros
await checkA("dedupe de in-flight", async () => { const f = counter(async (x) => { await tick(); return x * 2; }); const g = memoize(f); const r = await Promise.all([g(2), g(2), g(3)]); assert.deepEqual(r, [4, 4, 6]); assert.equal(f.n, 2); });
await checkA("rejeição não é cacheada", async () => { let fail = true; const f = counter(async () => { await tick(); if (fail) throw new Error("boom"); return 1; }); const g = memoize(f); const a = g(); const b = g(); await assert.rejects(a, /boom/); await assert.rejects(b, /boom/); assert.equal(f.n, 1); fail = false; assert.equal(await g(), 1); assert.equal(f.n, 2); assert.equal(g.size, 1); });
await checkA("rejeição síncrona dentro de async", async () => { let fail = true; const g = memoize((x) => (fail ? Promise.reject(new Error("e")) : x)); await assert.rejects(g(1)); fail = false; assert.equal(await g(1), 1); });
check("exceção síncrona não cacheada", () => { let fail = true; const f = counter(() => { if (fail) throw new Error("s"); return 5; }); const g = memoize(f); assert.throws(() => g(), /s/); fail = false; assert.equal(g(), 5); assert.equal(f.n, 2); assert.equal(g.size, 1); });
await checkA("clear com execução em andamento", async () => { let rel; const f = counter(() => new Promise((r) => { rel = r; })); const g = memoize(f); const p = g(); g.clear(); assert.equal(g.size, 0); rel(1); assert.equal(await p, 1); assert.equal(g.size, 0); g(); assert.equal(f.n, 2); });

// ---- LRU
check("lru: hit atualiza uso", () => { const f = counter((x) => x); const g = memoize(f, { max: 2 }); g(1); g(2); g(1); g(3); assert.equal(g.size, 2); g(1); assert.equal(f.n, 3); g(2); assert.equal(f.n, 4); });
await checkA("lru: in-flight conta", async () => { const f = counter(async (x) => { await tick(); return x; }); const g = memoize(f, { max: 2 }); const ps = [g(1), g(2), g(3)]; assert.equal(g.size, 2); await Promise.all(ps); assert.equal(g.size, 2); g(2); g(3); assert.equal(f.n, 3); });

// ---- cenários do app
check("quote: promoção a vip não fica preso ao cache", () => {
  const items = [{ sku: "A", qty: 1, unit: 1000 }];
  const c = Cu.makeCustomer("c1");
  assert.equal(P.quote(c, items).total, 1000);
  Cu.promote(c, "vip");
  assert.equal(P.quote(c, items).total, 900);
  assert.equal(P.quote(Cu.makeCustomer("c1", ["staff"]), items).total, 800);
  assert.equal(P.quote(Cu.makeCustomer("c1", ["vip"]), items).total, 900);
  assert.equal(P.quote(Cu.makeCustomer("c1", ["vip", "wholesale"]), [{ sku: "A", qty: 10, unit: 100 }]).total, 850);
  assert.equal(P.quote(Cu.makeCustomer("c1", ["wholesale", "vip"]), [{ sku: "A", qty: 10, unit: 100 }]).total, 850);
});
check("quote: opções distintas", () => {
  const c = Cu.makeCustomer("c9");
  const items = [{ sku: "A", qty: 1, unit: 1000 }];
  assert.equal(P.quote(c, items, { coupon: "WELCOME" }).total, 950);
  assert.equal(P.quote(c, items, { coupon: null }).total, 1000);
  assert.equal(P.quote(c, items, {}).total, 1000);
  assert.equal(P.quote(c, items, { currency: "USD" }).currency, "USD");
});
check("quote: ordem das linhas preservada", () => {
  const c = Cu.makeCustomer("o1");
  const items = [{ sku: "A", qty: 1, unit: 100 }, { sku: "B", qty: 1, unit: 900 }, { sku: "C", qty: 1, unit: 500 }];
  C.summarize(c, items);
  assert.deepEqual(P.quote(c, items).lines.map((l) => l.sku), ["A", "B", "C"]);
});
check("summarize: idempotente em renders repetidos", () => {
  const c = Cu.makeCustomer("o2");
  const items = [{ sku: "A", qty: 1, unit: 100 }, { sku: "B", qty: 1, unit: 900 }];
  const a = C.summarize(c, items);
  const b = C.summarize(c, items);
  const d = C.summarize(c, items);
  assert.equal(d.totalFmt, "R$ 10,00");
  assert.deepEqual(a, b); assert.deepEqual(b, d);
  assert.deepEqual(d.lines.map((l) => l.sku), ["B", "A"]);
  a.lines.length = 0; a.total = -1;
  assert.equal(C.summarize(c, items).total, 1000);
});
check("quote: entrada mutada depois não afeta", () => {
  const c = Cu.makeCustomer("o3", ["vip"]);
  const items = [{ sku: "A", qty: 1, unit: 1000 }];
  assert.equal(P.quote(c, items).total, 900);
  items[0].unit = 2000;
  assert.equal(P.quote(c, items).total, 1800);
});
await checkA("rates: falha transitória não persiste", async () => {
  let fail = true; const calls = [];
  const r = Ra.createRates({ fetchRate: async (f, t) => { calls.push(f + t); await tick(); if (fail) throw new Error("timeout"); return 5; } });
  await assert.rejects(r.convert(100, "USD", "BRL"), /timeout/);
  fail = false;
  assert.equal(await r.convert(100, "USD", "BRL"), 500);
  assert.equal(await r.convert(200, "USD", "BRL"), 1000);
  assert.equal(calls.length, 2);
  assert.equal(await r.convert(100, "BRL", "BRL"), 100);
});
await checkA("rates: conversão lenta é aproveitada", async () => {
  const c = clock(); let n = 0;
  const r = Ra.createRates({ ttl: 1000, now: c.now, fetchRate: (f, t) => new Promise((res) => setTimeout(() => { n++; c.t += 1500; res(2); }, 5)) });
  assert.equal(await r.convert(10, "USD", "EUR"), 20);
  assert.equal(await r.convert(10, "USD", "EUR"), 20);
  assert.equal(n, 1);
  c.t += 1000;
  assert.equal(await r.convert(10, "USD", "EUR"), 20);
  assert.equal(n, 2);
});
await checkA("rates: concorrentes compartilham", async () => {
  let n = 0; const r = Ra.createRates({ fetchRate: async () => { n++; await tick(); return 3; } });
  const v = await Promise.all([r.convert(1, "A", "B"), r.convert(2, "A", "B"), r.convert(1, "B", "A")]);
  assert.deepEqual(v, [3, 6, 3]);
  assert.equal(n, 2);
});
const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 20000 });
if (t.status !== 0) fails.push("testes visíveis falham");
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
