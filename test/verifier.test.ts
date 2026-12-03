import assert from "node:assert/strict";
import { test } from "node:test";
import { parseJudge, runJudge, runVerifiers, type Verifier } from "../src/core/loop/index.js";

test("parseJudge: JSON válido, com cerca e inválido", () => {
  assert.deepEqual(parseJudge('{"accept":false,"reason":"x"}'), { accept: false, reason: "x" });
  assert.equal(parseJudge('```json\n{"accept":true,"reason":"ok"}\n```')?.accept, true);
  assert.equal(parseJudge("sem json"), null);
  assert.equal(parseJudge('{"accept":"sim"}'), null);
});

test("runJudge: resposta ilegível reprova (falha segura) e soma custo", async () => {
  const r = await runJudge(async () => ({ text: "talvez", costUsd: 0.01 }), "spec", "code");
  assert.equal(r.accept, false); assert.equal(r.costUsd, 0.01);
});

const v = (name: string, cost: Verifier["cost"], ok: boolean, c = 0): Verifier => ({ name, cost, verify: async () => ({ ok, feedback: `${name} ${ok ? "ok" : "falhou"}`, costUsd: c }) });

test("runVerifiers: ordena por custo, para no 1º que reprova e não roda o caro", async () => {
  const r = await runVerifiers([v("juiz", "expensive", true, 1), v("hash", "free", true), v("testes", "medium", false, 0.1)]);
  assert.equal(r.ok, false); assert.equal(r.failedAt, "testes"); assert.deepEqual(r.ran, ["hash", "testes"]); assert.equal(r.costUsd, 0.1);
});

test("runVerifiers: maxCost corta os caros; tudo passando soma o custo", async () => {
  const vs = [v("hash", "free", true), v("juiz", "expensive", false, 1)];
  assert.equal((await runVerifiers(vs, "medium")).ok, true);
  const all = await runVerifiers([v("a", "cheap", true, 0.2), v("b", "expensive", true, 0.3)]);
  assert.equal(all.ok, true); assert.equal(all.costUsd, 0.5);
});
