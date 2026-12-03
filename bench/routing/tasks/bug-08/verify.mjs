import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const t = async (n, f) => { try { await f(); } catch (e) { fails.push(n + ": " + String(e.message).split("\n")[0]); } };
const { memoize } = await import(pathToFileURL(process.cwd() + "/src/memoize.mjs"));
await t("add", () => { const f = memoize((a, b) => a + b); assert.equal(f(1, 2), 3); assert.equal(f(1, 3), 4); assert.equal(f(1, 2), 3); });
await t("zero cacheado", () => { let c = 0; const f = memoize(() => { c++; return 0; }); f(1); f(1); assert.equal(c, 1); });
await t("undefined cacheado", () => { let c = 0; const f = memoize(() => { c++; }); f(1); f(1); assert.equal(c, 1); });
await t("false/'' cacheados", () => { let c = 0; const f = memoize((x) => { c++; return x; }); f(false); f(false); f(""); f(""); assert.equal(c, 2); });
await t("1 vs '1'", () => { const f = memoize((x) => typeof x); assert.equal(f(1), "number"); assert.equal(f("1"), "string"); });
await t("objetos por conteúdo", () => { let c = 0; const f = memoize((o) => { c++; return o.a; }); f({ a: 1 }); f({ a: 1 }); assert.equal(c, 1); assert.equal(f({ a: 2 }), 2); });
await t("sem args", () => { let c = 0; const f = memoize(() => ++c); f(); f(); assert.equal(c, 1); });
await t("this", () => { const o = { k: 5, f: memoize(function (x) { return this.k + x; }) }; assert.equal(o.f(1), 6); });
await t("constructor/__proto__ como arg", () => { const f = memoize((x) => "v" + x); assert.equal(f("constructor"), "vconstructor"); assert.equal(f("toString"), "vtoString"); });
await t("ordem importa", () => { const f = memoize((a, b) => a - b); assert.equal(f(5, 2), 3); assert.equal(f(2, 5), -3); });
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
