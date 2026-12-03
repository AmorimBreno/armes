import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const t = async (n, f) => { try { await f(); } catch (e) { fails.push(n + ": " + String(e.message).split("\n")[0]); } };
const { createSearcher } = await import(pathToFileURL(process.cwd() + "/src/searcher.mjs"));
const deferred = () => { let res, rej; const p = new Promise((a, b) => { res = a; rej = b; }); return { p, res, rej }; };
const mk = () => { const calls = {}; const f = (q) => (calls[q] = deferred()).p; return { calls, s: createSearcher(f) }; };
await t("lenta antiga não sobrescreve", async () => {
  const { calls, s } = mk();
  const p1 = s.search("a"); const p2 = s.search("ab");
  calls.ab.res(["AB"]); await p2;
  calls.a.res(["A"]); await p1;
  assert.deepEqual(s.state.results, ["AB"]); assert.equal(s.state.query, "ab"); assert.equal(s.state.loading, false);
});
await t("loading continua até a última", async () => {
  const { calls, s } = mk();
  const p1 = s.search("a"); const p2 = s.search("ab");
  calls.a.res(["A"]); await p1;
  assert.equal(s.state.loading, true); assert.deepEqual(s.state.results, []);
  calls.ab.res(["AB"]); await p2;
  assert.equal(s.state.loading, false); assert.deepEqual(s.state.results, ["AB"]);
});
await t("erro antigo ignorado", async () => {
  const { calls, s } = mk();
  const p1 = s.search("a"); const p2 = s.search("ab");
  calls.ab.res(["AB"]); await p2;
  calls.a.rej(new Error("old")); await p1;
  assert.equal(s.state.error, null); assert.deepEqual(s.state.results, ["AB"]);
});
await t("erro antigo durante busca nova não aparece", async () => {
  const { calls, s } = mk();
  const p1 = s.search("a"); const p2 = s.search("ab");
  calls.a.rej(new Error("old")); await p1;
  assert.equal(s.state.error, null); assert.equal(s.state.loading, true);
  calls.ab.res(["AB"]); await p2;
  assert.equal(s.state.error, null);
});
await t("erro da última aparece", async () => {
  const { calls, s } = mk();
  const p1 = s.search("a"); const p2 = s.search("ab");
  calls.a.res(["A"]); await p1;
  calls.ab.rej(new Error("new")); await p2;
  assert.equal(s.state.error.message, "new"); assert.equal(s.state.loading, false);
});
await t("não notifica por resposta obsoleta", async () => {
  const { calls, s } = mk(); const seen = [];
  s.subscribe((x) => seen.push(x));
  const p1 = s.search("a"); const p2 = s.search("ab");
  const before = seen.length;
  calls.a.res(["A"]); await p1;
  assert.equal(seen.length, before);
  calls.ab.res(["AB"]); await p2;
  assert.equal(seen.length, before + 1); assert.deepEqual(seen.at(-1).results, ["AB"]);
});
await t("promise nunca rejeita", async () => {
  const { calls, s } = mk(); const p = s.search("a"); calls.a.rej(new Error("x")); await p;
});
await t("sequencial normal", async () => {
  const { calls, s } = mk();
  const p1 = s.search("a"); calls.a.res(["A"]); await p1;
  const p2 = s.search("b"); calls.b.res(["B"]); await p2;
  assert.deepEqual(s.state.results, ["B"]); assert.equal(s.state.loading, false);
});
await t("mesma query duas vezes: vale a última chamada", async () => {
  const s = createSearcher(((n) => (q) => { const d = deferred(); (s.__d ??= []).push(d); return d.p; })());
  const p1 = s.search("a"); const p2 = s.search("a");
  s.__d[1].res(["novo"]); await p2; s.__d[0].res(["velho"]); await p1;
  assert.deepEqual(s.state.results, ["novo"]);
});
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
