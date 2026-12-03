import assert from "node:assert/strict";
import { test } from "node:test";
import { cascade, parseClassification, Router, rulesClassify, SimilarityClassifier, DEFAULT_ROUTER } from "../src/commander/index.js";

test("regras: formatação é leve, arquitetura é pesada, ambíguo se abstém", () => {
  assert.equal(rulesClassify("Ordene os imports e formate o arquivo com prettier")?.tier, "light");
  assert.equal(rulesClassify("Projete a arquitetura de um sistema de filas e discuta trade-offs")?.tier, "heavy");
  assert.equal(rulesClassify("oi"), null);
});

test("parseClassification tolera cerca de código e rejeita nível inválido", () => {
  assert.equal(parseClassification('```json\n{"tier":"heavy","confidence":0.9}\n```')?.tier, "heavy");
  assert.equal(parseClassification('{"tier":"ultra","confidence":1}'), null);
  assert.equal(parseClassification("sem json"), null);
});

test("similaridade: vizinho mais parecido manda; leave-one-out exclui o próprio", () => {
  const ex = [
    { id: "a", text: "corrigir bug de arredondamento na função de desconto do carrinho", tier: "medium" as const },
    { id: "b", text: "formatar imports e renomear variável", tier: "light" as const },
    { id: "c", text: "desenhar arquitetura de migração do banco com rollback", tier: "heavy" as const },
  ];
  const s = new SimilarityClassifier(ex, 1);
  assert.equal(s.classify("migração do banco: desenhar a arquitetura e o rollback")?.tier, "heavy");
  assert.notEqual(s.classify(ex[2].text, "c")?.tier, "heavy");
});

test("router: LLM só é chamado quando as camadas baratas se abstêm, e conta tokens", async () => {
  let calls = 0;
  const r = new Router(DEFAULT_ROUTER, undefined, async () => (calls++, { text: '{"tier":"medium","confidence":0.9}', input: 100, output: 20 }));
  const a = await r.route("Formate e renomeie as variáveis do arquivo com prettier");
  assert.equal(a.layer, "rules");
  assert.equal(calls, 0);
  const b = await r.route("hmm");
  assert.equal(b.layer, "llm");
  assert.deepEqual(b.routerTokens, { input: 100, output: 20 });
});

test("cascata sobe de nível quando o verificador reprova e para ao passar", async () => {
  const seen: string[] = [];
  const out = await cascade("light", async (tier) => (seen.push(tier), { tier, passed: tier === "heavy", costUsd: 1 }));
  assert.deepEqual(seen, ["light", "medium", "heavy"]);
  assert.equal(out.passed, true);
  assert.equal(out.costUsd, 3);
});

test("regras: acentos no fim de palavra e 'às vezes' não quebram o \\b", () => {
  assert.equal(rulesClassify("Onde está o arquivo de config?")?.tier, "light");
  assert.equal(rulesClassify("O teste falha às vezes, só no CI, parece race condition")?.tier, "heavy");
});

test("cascata com orçamento zero não lança e conta tokens do roteador mesmo se o JSON falhar", async () => {
  const out = await cascade("light", async (tier) => ({ tier, passed: true, costUsd: 1 }), { maxAttempts: 0 });
  assert.equal(out.passed, false);
  const r = new Router(DEFAULT_ROUTER, undefined, async () => ({ text: "lixo", input: 50, output: 5 }));
  const p = await r.route("hmm");
  assert.equal(p.layer, "default");
  assert.deepEqual(p.routerTokens, { input: 100, output: 10 });
});
