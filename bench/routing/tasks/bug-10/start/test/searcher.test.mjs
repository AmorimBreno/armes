import test from "node:test";
import assert from "node:assert/strict";
import { createSearcher } from "../src/searcher.mjs";

test("busca simples", async () => {
  const s = createSearcher(async (q) => [q + "1", q + "2"]);
  await s.search("a");
  assert.deepEqual(s.state.results, ["a1", "a2"]);
  assert.equal(s.state.loading, false);
});

test("erro", async () => {
  const s = createSearcher(async () => { throw new Error("falhou"); });
  await s.search("a");
  assert.equal(s.state.error.message, "falhou");
  assert.equal(s.state.loading, false);
});

test("ignora resposta antiga", async () => {
  const resolvers = {};
  const s = createSearcher((q) => new Promise((r) => { resolvers[q] = r; }));
  const p1 = s.search("a");
  const p2 = s.search("ab");
  resolvers.ab(["AB"]);
  await p2;
  resolvers.a(["A"]);
  await p1;
  assert.deepEqual(s.state.results, ["AB"]);
});
