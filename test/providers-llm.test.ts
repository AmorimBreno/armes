import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadConfig, ROOT } from "../src/core/config.js";
import { Llm, LlmAbortError } from "../src/core/llm.js";
import type { CliRunner } from "../src/providers/claude-cli.js";
import { ProviderAbortError, ProviderError, type GenerateRequest, type Provider } from "../src/providers/types.js";

const cliJson = readFileSync(join(ROOT, "test/fixtures/claude-cli/sucesso-cache-escrita.json"), "utf8");

class Fake implements Provider {
  readonly type = "openrouter" as const;
  calls: GenerateRequest[] = [];
  constructor(readonly name: string, private behave: (r: GenerateRequest) => Promise<string> | string) {}
  async generate(req: GenerateRequest) {
    this.calls.push(req);
    const text = await this.behave(req);
    req.onDelta?.(text);
    return { text, model: req.model, usage: { input: 5, output: 7, cacheRead: 100, cacheWrite: 20, costUsd: 0.003, costSource: "provider" as const } };
  }
}

test("Llm demo continua igual sem chave; live sem nenhuma chave dá erro em português", () => {
  const cfg = loadConfig();
  assert.equal(new Llm(cfg, undefined, { env: {} }).mode, "demo");
  assert.equal(new Llm(cfg, undefined, { env: { OPENROUTER_API_KEY: "x" } }).mode, "live");
  assert.equal(new Llm(cfg, undefined, { env: { ARMES_MODE: "demo", OPENROUTER_API_KEY: "x" } }).mode, "demo");
  assert.throws(() => new Llm(cfg, "live", { env: {} }), /OPENROUTER_API_KEY não definida \(use ARMES_MODE=demo/);
  // claude-cli não precisa de chave, mas só entra em live com ARMES_MODE=live explícito
  const cli = { ...cfg, provider: "claude-cli" };
  assert.equal(new Llm(cli, undefined, { env: {} }).mode, "demo");
  assert.equal(new Llm(cli, undefined, { env: { ARMES_MODE: "live" } }).mode, "live");
});

test("Llm live: papel inferido do agente escolhe o modelo do perfil; uso detalhado e input = prompt total", async () => {
  const cfg = loadConfig();
  cfg.provider = "anthropic";
  cfg.roles = { reviewer: "medium" };
  const fake = new Fake("anthropic", () => "resposta");
  const llm = new Llm(cfg, "live", { overrides: { anthropic: fake } });
  assert.equal(llm.modelFor("heavy"), "claude-opus-5-5");
  assert.equal(llm.modelFor("light", "reviewer"), "claude-sonnet-5-5");
  const deltas: string[] = [];
  const r = await llm.run({ agent: "Reviewer", tier: "light", system: "s", prompt: "p", onDelta: (d) => deltas.push(d) });
  assert.equal(fake.calls[0].model, "claude-sonnet-5-5"); // papel reviewer -> medium
  assert.equal(fake.calls[0].reasoning, "low");
  assert.equal(r.provider, "anthropic");
  assert.deepEqual(deltas, ["resposta"]);
  assert.deepEqual(r.usage, { input: 125, output: 7, costUsd: 0.003, costSource: "provider", providerUsd: 0.003 });
  assert.equal(r.tokens?.cacheRead, 100);
  await llm.run({ agent: "Planner", tier: "light", system: "s", prompt: "p" });
  assert.equal(fake.calls[1].model, "claude-haiku-5-5"); // sem sobrescrita: o nível pedido manda
});

test("Llm live: fallback configurado entra quando o principal estoura o limite", async () => {
  const cfg = loadConfig();
  cfg.fallback = ["claude-cli"];
  cfg.retry = { attempts: 2, baseMs: 0, maxMs: 0 };
  const primary = new Fake("openrouter", () => {
    throw new ProviderError("rate_limit", "429 devagar", { status: 429 });
  });
  const runner: CliRunner = async () => ({ stdout: cliJson, stderr: "", code: 0 });
  const llm = new Llm(cfg, "live", { overrides: { openrouter: primary }, runner });
  const r = await llm.run({ agent: "Implementer", tier: "light", system: "s", prompt: "p" });
  assert.equal(primary.calls.length, 2);
  assert.equal(r.provider, "claude-cli");
  assert.equal(r.model, "claude-haiku-5-5");
  assert.equal(r.usage.costUsd, 0.0008744000000000001); // custo real informado pela CLI
  assert.equal(r.usage.input, 2 + 4361);
  assert.deepEqual(r.attempts?.map((a) => `${a.provider}:${a.ok}`), ["openrouter:false", "openrouter:false", "claude-cli:true"]);
});

test("Llm live: interrupção vira LlmAbortError com texto parcial e custo estimado", async () => {
  const cfg = loadConfig();
  const ctrl = new AbortController();
  const p = new Fake("openrouter", (req) => {
    req.onDelta?.("metade");
    ctrl.abort();
    throw new ProviderAbortError("metade");
  });
  const llm = new Llm(cfg, "live", { overrides: { openrouter: p } });
  await assert.rejects(llm.run({ agent: "Planner", tier: "heavy", system: "x".repeat(400), prompt: "y", signal: ctrl.signal }), (e: unknown) => {
    assert.ok(e instanceof LlmAbortError);
    assert.equal(e.partial.text, "metade");
    assert.equal(e.partial.model, "anthropic/claude-opus-5.5");
    assert.equal(e.partial.usage.estimated, true);
    assert.ok(e.partial.usage.costUsd > 0 && e.partial.usage.input > 0);
    return true;
  });
});
