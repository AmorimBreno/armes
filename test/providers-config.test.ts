import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parse, stringify } from "yaml";
import { loadConfig, ROOT } from "../src/core/config.js";
import type { ArmesConfig } from "../src/core/types.js";
import { chainNames, inferRole, profileModelIds, profilesOf, resolveModel } from "../src/providers/index.js";
import { PRICES, PRICES_AS_OF } from "../src/agent/pricing.js";
import { basePriceTable, costFromPrice, lookupPrice, mergePriceTable } from "../src/providers/pricing.js";

const baseYaml = () => parse(readFileSync(join(ROOT, "armes.config.yaml"), "utf8")) as ArmesConfig;
const dir = mkdtempSync(join(tmpdir(), "armes-cfg-"));
let n = 0;
function loadFrom(cfg: unknown): ArmesConfig {
  const file = join(dir, `c${n++}.yaml`);
  writeFileSync(file, stringify(cfg));
  return loadConfig(file);
}

test("config real: perfis dos cinco tipos, fallback vazio e tiers do topo intactos", () => {
  const cfg = loadConfig();
  const types = Object.values(cfg.providers!).map((p) => p.type).sort();
  assert.deepEqual(types, ["anthropic", "claude-cli", "ollama", "openai-compatible", "openrouter"]);
  assert.equal(cfg.provider, "openrouter");
  assert.deepEqual(cfg.fallback, []);
  assert.equal(cfg.tiers.heavy.model, "anthropic/claude-opus-5.5");
  // nenhum perfil traz chave: só o nome da variável
  for (const p of Object.values(cfg.providers!)) assert.ok(!("apiKey" in p));
  assert.equal(cfg.providers!.anthropic.apiKeyEnv, "ANTHROPIC_API_KEY");
});

test("config recusa chave escrita no YAML (no perfil e no topo)", () => {
  const a = baseYaml();
  (a.providers!.anthropic as any).apiKey = "sk-ant-api03-xxxx";
  assert.throws(() => loadFrom(a), /parece uma chave/);
  const b = baseYaml();
  (b.providers!.openrouter as any).apiKeyEnv = "sk-or-v1-abc";
  assert.throws(() => loadFrom(b), /parece uma chave|apiKeyEnv/);
  const c = baseYaml() as any;
  c.openrouterApiKey = "qualquer";
  assert.throws(() => loadFrom(c), /parece uma chave/);
});

test("config recusa tipo desconhecido, fallback inexistente, papel inválido e openai-compatible sem baseUrl", () => {
  const a = baseYaml();
  (a.providers!.local as any).type = "gemini";
  assert.throws(() => loadFrom(a), /type deve ser/);
  const b = baseYaml();
  b.fallback = ["nao-existe"];
  assert.throws(() => loadFrom(b), /fallback "nao-existe"/);
  const c = baseYaml();
  (c.roles as any) = { arquiteto: "heavy" };
  assert.throws(() => loadFrom(c), /não é um papel/);
  const d = baseYaml();
  delete (d.providers!.local as any).baseUrl;
  assert.throws(() => loadFrom(d), /baseUrl é obrigatório/);
  const e = baseYaml();
  e.provider = "fantasma";
  assert.throws(() => loadFrom(e), /provider "fantasma"/);
});

test("ARMES_PROVIDER troca o perfil principal; config antiga sem providers vira perfil openrouter", () => {
  process.env.ARMES_PROVIDER = "claude-cli";
  try {
    const cfg = loadConfig();
    assert.equal(cfg.provider, "claude-cli");
    assert.deepEqual(chainNames({ ...cfg, fallback: ["anthropic", "claude-cli"] }), ["claude-cli", "anthropic"]);
  } finally {
    delete process.env.ARMES_PROVIDER;
  }
  const old = baseYaml() as any;
  delete old.providers;
  delete old.fallback;
  delete old.roles;
  const cfg = loadFrom(old);
  assert.deepEqual(profilesOf(cfg), { openrouter: { type: "openrouter" } });
  assert.equal(resolveModel(cfg, profilesOf(cfg).openrouter, "light")!.model, "deepseek/deepseek-v4.1-flash");
});

test("resolução nível -> modelo por perfil (com herança dos tiers do topo)", () => {
  const cfg = loadConfig();
  const p = cfg.providers!;
  assert.equal(resolveModel(cfg, p.openrouter, "heavy")!.model, "anthropic/claude-opus-5.5"); // herdado
  assert.equal(resolveModel(cfg, p.anthropic, "light")!.model, "claude-haiku-5-5");
  assert.equal(resolveModel(cfg, p.anthropic, "heavy")!.reasoning, "high");
  assert.equal(resolveModel(cfg, p["claude-cli"], "medium")!.model, "sonnet");
  assert.equal(resolveModel(cfg, p.ollama, "light")!.model, "qwen3:8b");
  // perfil com tiers parciais não herda o resto: sem modelo para o nível = undefined (a cadeia pula)
  assert.equal(resolveModel(cfg, { type: "ollama", tiers: { light: { model: "x" } } }, "heavy"), undefined);
  assert.deepEqual(profileModelIds(cfg, p.anthropic).sort(), ["claude-haiku-5-5", "claude-opus-5-5", "claude-sonnet-5-5"]);
});

test("papel sobrescreve o nível: role.model > role.tier > roles global > nível pedido", () => {
  const cfg = loadConfig();
  cfg.roles = { reviewer: "medium", judge: "heavy" };
  const prof = {
    ...cfg.providers!.anthropic,
    roles: { judge: { model: "claude-fable-5-2", reasoning: "high" as const }, verifier: { tier: "light" as const } },
  };
  const judge = resolveModel(cfg, prof, "light", "judge")!;
  assert.deepEqual([judge.model, judge.via, judge.reasoning], ["claude-fable-5-2", "role.model", "high"]);
  const ver = resolveModel(cfg, prof, "heavy", "verifier")!;
  assert.deepEqual([ver.model, ver.tier, ver.via], ["claude-haiku-5-5", "light", "role.tier"]);
  const rev = resolveModel(cfg, prof, "light", "reviewer")!;
  assert.deepEqual([rev.model, rev.tier, rev.via], ["claude-sonnet-5-5", "medium", "roles(global)"]);
  const impl = resolveModel(cfg, prof, "light", "implementer")!;
  assert.deepEqual([impl.model, impl.via], ["claude-haiku-5-5", "tier"]);
});

test("papel inferido do nome do agente", () => {
  assert.equal(inferRole("Planner"), "planner");
  assert.equal(inferRole("Implementer #2"), "implementer");
  assert.equal(inferRole("Commander-router"), "commander");
  assert.equal(inferRole("Commander"), "commander");
  assert.equal(inferRole("Reviewer"), "reviewer");
  assert.equal(inferRole("Verificador"), "verifier");
  assert.equal(inferRole("Juiz"), "judge");
  assert.equal(inferRole("Explorer"), undefined);
  assert.equal(inferRole(undefined), undefined);
});

test("tabela de preços: data de referência, apelidos, contexto longo e preços do src/agent vindos dela", () => {
  const t = basePriceTable();
  assert.match(t.asOf, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(PRICES_AS_OF, t.asOf);
  assert.deepEqual(PRICES.sonnet, { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 });
  assert.equal(lookupPrice(t, ["claude-cli/haiku"])!.key, "anthropic/claude-haiku-5-5");
  assert.equal(lookupPrice(t, ["ollama/qwen3:8b"])!.price.input, 0);
  assert.equal(lookupPrice(t, ["nada/x"]), undefined);
  const haiku = lookupPrice(t, ["anthropic/claude-haiku-5-5"])!.price;
  // até 100k tokens de prompt: 0,10/0,50; acima: 0,50/2,50
  assert.ok(Math.abs(costFromPrice({ input: 1e5, output: 1e6, cacheRead: 0, cacheWrite: 0 }, haiku) - (0.01 + 0.5)) < 1e-9);
  assert.ok(Math.abs(costFromPrice({ input: 1e5 + 1, output: 1e6, cacheRead: 0, cacheWrite: 0 }, haiku) - ((1e5 + 1) * 0.5 / 1e6 + 2.5)) < 1e-9);
  // escrita de 1 h custa 2x a entrada; 5 min, 1,25x
  assert.ok(Math.abs(costFromPrice({ input: 0, output: 0, cacheRead: 0, cacheWrite: 1e5, cacheWrite1h: 1e5 }, haiku) - 0.02) < 1e-12);
  assert.ok(Math.abs(costFromPrice({ input: 0, output: 0, cacheRead: 0, cacheWrite: 1e5 }, haiku) - 0.0125) < 1e-12);
  // o limite de 100k conta o prompt inteiro, cache incluído
  assert.ok(Math.abs(costFromPrice({ input: 0, output: 0, cacheRead: 0, cacheWrite: 1e6, cacheWrite1h: 1e6 }, haiku) - 1.0) < 1e-12);
  // sobrescrita pela config
  const m = mergePriceTable(t, { asOf: "2027-01-01", models: { "local/qwen": { input: 1, output: 2 } } });
  assert.equal(m.asOf, "2027-01-01");
  assert.equal(lookupPrice(m, ["local/qwen"])!.price.output, 2);
  assert.throws(() => mergePriceTable(t, { models: { "x/y": { input: -1, output: 2 } } }), /inválido/);
});
