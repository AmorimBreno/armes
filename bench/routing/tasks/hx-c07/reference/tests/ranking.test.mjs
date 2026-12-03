import test from "node:test";
import assert from "node:assert/strict";
import { rank, top, rankOf, normalize } from "../src/ranking.mjs";

const e = (name, score, at) => ({ name, score, at });

test("ordena por score decrescente", () => {
  assert.deepEqual(rank([e("a", 10, 1), e("b", 30, 2), e("c", 20, 3)]), [
    { name: "b", score: 30, at: 2, rank: 1 },
    { name: "c", score: 20, at: 3, rank: 2 },
    { name: "a", score: 10, at: 1, rank: 3 },
  ]);
});

test("empate de score: envio mais cedo vem primeiro", () => {
  const r = rank([e("x", 5, 9), e("y", 5, 2)]);
  assert.deepEqual(r.map((p) => p.name), ["y", "x"]);
});

test("empate de score e de instante: ordem alfabética", () => {
  const r = rank([e("zed", 5, 1), e("amy", 5, 1), e("mia", 5, 1)]);
  assert.deepEqual(r.map((p) => p.name), ["amy", "mia", "zed"]);
});

test("posições estilo competição: 1, 2, 2, 4", () => {
  const r = rank([e("a", 90, 1), e("b", 80, 2), e("c", 80, 3), e("d", 70, 4)]);
  assert.deepEqual(r.map((p) => p.rank), [1, 2, 2, 4]);
});

test("empate triplo no topo e próxima posição pula", () => {
  const r = rank([e("a", 9, 1), e("b", 9, 2), e("c", 9, 3), e("d", 1, 4)]);
  assert.deepEqual(r.map((p) => p.rank), [1, 1, 1, 4]);
});

test("empate de posição não depende do instante", () => {
  const r = rank([e("a", 7, 100), e("b", 7, 1)]);
  assert.deepEqual(r.map((p) => p.rank), [1, 1]);
});

test("nome repetido: vale o maior score", () => {
  const r = rank([e("a", 10, 1), e("a", 50, 2), e("b", 30, 3)]);
  assert.deepEqual(r.map((p) => [p.name, p.score]), [["a", 50], ["b", 30]]);
});

test("nome repetido com mesmo score: vale o envio mais cedo", () => {
  const r = rank([e("a", 10, 8), e("a", 10, 3)]);
  assert.equal(r.length, 1);
  assert.equal(r[0].at, 3);
  const r2 = rank([e("a", 10, 3), e("a", 10, 8)]);
  assert.equal(r2[0].at, 3);
});

test("nome repetido: score menor depois não substitui", () => {
  const r = rank([e("a", 50, 5), e("a", 10, 1)]);
  assert.deepEqual([r[0].score, r[0].at], [50, 5]);
});

test("normalize retorna uma entrada por nome", () => {
  assert.equal(normalize([e("a", 1, 1), e("a", 2, 2), e("b", 1, 1)]).length, 2);
});

test("lista vazia", () => {
  assert.deepEqual(rank([]), []);
  assert.deepEqual(top([], 3), []);
});

test("score inválido lança TypeError (NaN, Infinity, string)", () => {
  assert.throws(() => rank([e("a", NaN, 1)]), TypeError);
  assert.throws(() => rank([e("a", Infinity, 1)]), TypeError);
  assert.throws(() => rank([e("a", "10", 1)]), TypeError);
});

test("nome inválido lança TypeError (vazio, não string)", () => {
  assert.throws(() => rank([e("", 1, 1)]), TypeError);
  assert.throws(() => rank([e(7, 1, 1)]), TypeError);
});

test("score zero e negativo são válidos", () => {
  const r = rank([e("a", 0, 1), e("b", -5, 1)]);
  assert.deepEqual(r.map((p) => p.name), ["a", "b"]);
});

test("top inclui empates na fronteira", () => {
  const entries = [e("a", 90, 1), e("b", 80, 2), e("c", 80, 3), e("d", 70, 4)];
  assert.deepEqual(top(entries, 2).map((p) => p.name), ["a", "b", "c"]);
  assert.deepEqual(top(entries, 1).map((p) => p.name), ["a"]);
});

test("top: n coincide com posição existente e n maior que o total", () => {
  const entries = [e("a", 90, 1), e("b", 80, 2), e("c", 80, 3), e("d", 70, 4)];
  assert.deepEqual(top(entries, 3).map((p) => p.name), ["a", "b", "c"]);
  assert.equal(top(entries, 4).length, 4);
  assert.equal(top(entries, 100).length, 4);
});

test("top(0) é vazio e n inválido lança RangeError", () => {
  assert.deepEqual(top([e("a", 1, 1)], 0), []);
  assert.throws(() => top([e("a", 1, 1)], -1), RangeError);
  assert.throws(() => top([e("a", 1, 1)], 1.5), RangeError);
  assert.throws(() => top([e("a", 1, 1)], "2"), RangeError);
});

test("rankOf devolve a posição ou null", () => {
  const entries = [e("a", 90, 1), e("b", 80, 2), e("c", 80, 3), e("d", 70, 4)];
  assert.equal(rankOf(entries, "c"), 2);
  assert.equal(rankOf(entries, "d"), 4);
  assert.equal(rankOf(entries, "zz"), null);
});

test("não muta a lista de entrada", () => {
  const input = [e("b", 1, 1), e("a", 2, 2)];
  const copy = structuredClone(input);
  rank(input);
  assert.deepEqual(input, copy);
});
