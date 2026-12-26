import assert from "node:assert/strict";
import { test } from "node:test";
import { cascade, parseClassification, Router, DEFAULT_ROUTER, rulesClassify, SimilarityClassifier, CLASSIFY_ROUTER } from "../bench/commander/index.js";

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

import { runCascade } from "../bench/commander/cascade.js";

const T3: ("light" | "medium" | "heavy")[] = ["light", "medium", "heavy"];
const mk = (passAt: string | null, fb = (t: string) => `falhou em ${t}`) => ({
  run: async (c: { tier: string; handoff: string }) => ({ output: c.tier, costUsd: c.tier === "light" ? 1 : c.tier === "medium" ? 3 : 10, summary: `rodei ${c.tier}` }),
  verify: async (o: string) => ({ ok: o === passAt, feedback: fb(o), costUsd: 0.5 }),
});

test("runCascade: passa no 1º nível", async () => {
  const m = mk("light");
  const r = await runCascade("t", T3, m.run, m.verify);
  assert.equal(r.stop, "passed"); assert.equal(r.attempts.length, 1); assert.equal(r.costUsd, 1.5); assert.equal(r.output, "light");
});

test("runCascade: escala 1 vez, repassa o resumo e soma custo por nível (inclui verificador)", async () => {
  const m = mk("medium"); const handoffs: string[] = [];
  const r = await runCascade("t", T3, async (c) => (handoffs.push(c.handoff), m.run(c)), m.verify);
  assert.equal(r.finalTier, "medium"); assert.equal(r.attempts.length, 2);
  assert.equal(handoffs[0], ""); assert.match(handoffs[1], /rodei light.*falhou em light/s);
  assert.deepEqual(r.costByTier, { light: 1.5, medium: 3.5, heavy: 0 }); assert.equal(r.costUsd, 5);
});

test("runCascade: escala até o fim e reprova com exhausted", async () => {
  const m = mk(null);
  const r = await runCascade("t", T3, m.run, m.verify);
  assert.equal(r.stop, "exhausted"); assert.equal(r.passed, false); assert.equal(r.attempts.length, 3); assert.equal(r.output, undefined);
});

test("runCascade: parada por orçamento", async () => {
  const m = mk(null);
  const r = await runCascade("t", T3, m.run, m.verify, { maxUsd: 1 });
  assert.equal(r.stop, "budget"); assert.equal(r.attempts.length, 1);
});

test("runCascade: parada por repetição (mesma falha em todos os níveis, não depende do modelo)", async () => {
  const m = mk(null, () => "mesmo erro");
  const r = await runCascade("t", T3, m.run, m.verify, { repeatWindow: 2 });
  assert.equal(r.stop, "repetition"); assert.equal(r.attempts.length, 2);
});

test("runCascade: começa no nível pedido e respeita maxAttempts", async () => {
  const m = mk(null);
  const r = await runCascade("t", ["medium", "heavy"], m.run, m.verify, { maxAttempts: 1 });
  assert.equal(r.attempts[0].tier, "medium"); assert.equal(r.stop, "attempts");
});

test("regras: acentos no fim de palavra e 'às vezes' não quebram o \\b", () => {
  assert.equal(rulesClassify("Onde está o arquivo de config?")?.tier, "light");
  assert.equal(rulesClassify("O teste falha às vezes, só no CI, parece race condition")?.tier, "heavy");
});

test("cascata com orçamento zero não lança e conta tokens do roteador mesmo se o JSON falhar", async () => {
  const out = await cascade("light", async (tier) => ({ tier, passed: true, costUsd: 1 }), { maxAttempts: 0 });
  assert.equal(out.passed, false);
  const r = new Router(CLASSIFY_ROUTER, undefined, async () => ({ text: "lixo", input: 50, output: 5 }));
  const p = await r.route("hmm");
  assert.equal(p.layer, "default");
  assert.deepEqual(p.routerTokens, { input: 100, output: 10 });
});
