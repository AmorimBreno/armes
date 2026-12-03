import assert from "node:assert/strict";
import { test } from "node:test";
import { cascade, parseClassification, Router, DEFAULT_ROUTER, rulesClassify, SimilarityClassifier, CLASSIFY_ROUTER } from "../src/commander/index.js";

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
  const r = new Router(CLASSIFY_ROUTER, undefined, async () => (calls++, { text: '{"tier":"medium","confidence":0.9}', input: 100, output: 20 }));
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

test("light-first (padrão): sem sinal forte começa em light, sem chamar LLM", async () => {
  let calls = 0;
  const r = new Router(DEFAULT_ROUTER, undefined, async () => (calls++, { text: '{"tier":"heavy","confidence":0.99}', input: 1, output: 1 }));
  assert.equal(DEFAULT_ROUTER.policy, "light-first");
  for (const t of ["hmm", "Corrija o bug no parser que lança TypeError", "Implemente a rota de login", "Explique como funciona o cache"]) {
    assert.equal((await r.route(t)).tier, "light", t);
  }
  assert.equal(calls, 0);
});

test("light-first: regra forte de heavy (arquitetura) ainda sobe direto", async () => {
  const r = new Router(DEFAULT_ROUTER);
  assert.equal((await r.route("Projete a arquitetura de um sistema de filas e discuta trade-offs")).tier, "heavy");
});

test("política fixed usa o nível configurado; classify mantém o comportamento antigo", async () => {
  assert.equal((await new Router({ ...DEFAULT_ROUTER, policy: "fixed", fixedTier: "heavy" }).route("qualquer")).tier, "heavy");
  assert.equal((await new Router(CLASSIFY_ROUTER).route("hmm")).tier, "medium");
});
