import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ROOT } from "../src/core/config.js";
import {
  buildClaudeArgs,
  ClaudeCliProvider,
  interpretClaudeJson,
  parseClaudeJson,
  type CliRunner,
} from "../src/providers/claude-cli.js";
import { basePriceTable, costFromPrice, lookupPrice } from "../src/providers/pricing.js";
import { ProviderError } from "../src/providers/types.js";

/** Saídas reais da CLI claude 2.1.335 com --model haiku (2026-12-03). */
const fx = (name: string) => readFileSync(join(ROOT, "test/fixtures/claude-cli", name), "utf8");

test("claude-cli: JSON real de sucesso -> texto, tokens com escrita de cache 1 h e custo informado", () => {
  const j = parseClaudeJson(fx("sucesso-cache-escrita.json"))!;
  const r = interpretClaudeJson(j, "claude-cli", "haiku");
  assert.equal(r.text, "ok");
  assert.equal(r.model, "claude-haiku-5-5"); // apelido resolvido pela CLI (modelUsage)
  assert.deepEqual(
    { ...r.usage },
    { input: 2, output: 4, cacheRead: 0, cacheWrite: 4361, cacheWrite1h: 4361, costUsd: 0.0008744000000000001, costSource: "provider" },
  );
  assert.equal(r.meta?.numTurns, 1);
});

test("claude-cli: segunda chamada real lê o cache (cache_read_input_tokens)", () => {
  const r = interpretClaudeJson(parseClaudeJson(fx("sucesso-cache-leitura.json"))!, "claude-cli", "haiku");
  assert.equal(r.usage.cacheRead, 3355);
  assert.equal(r.usage.cacheWrite, 1007);
  assert.equal(r.usage.costUsd, 0.00023715000000000002);
});

test("claude-cli: a tabela de preços reproduz o total_cost_usd real das duas chamadas", () => {
  const price = lookupPrice(basePriceTable(), ["claude-cli/claude-haiku-5-5"])!.price;
  for (const f of ["sucesso-cache-escrita.json", "sucesso-cache-leitura.json"]) {
    const j = parseClaudeJson(fx(f))!;
    const r = interpretClaudeJson(j, "claude-cli", "haiku");
    const calc = costFromPrice(r.usage, price);
    assert.ok(Math.abs(calc - j.total_cost_usd!) < 1e-12, `${f}: tabela ${calc} x CLI ${j.total_cost_usd}`);
  }
});

test("claude-cli: erro de API real (is_error com subtype success) vira ProviderError, nunca resposta", () => {
  const j = parseClaudeJson(fx("erro-modelo-inexistente.json"))!;
  assert.equal(j.subtype, "success"); // a armadilha: subtype diz success, is_error diz que falhou
  assert.equal(j.is_error, true);
  assert.throws(
    () => interpretClaudeJson(j, "claude-cli", "modelo-inexistente-xyz"),
    (e: unknown) => e instanceof ProviderError && e.kind === "unavailable" && e.status === 404 && e.fallbackable && !e.retryable,
  );
});

test("claude-cli: estouro de --max-budget-usd real -> erro 'budget' com o custo já gasto (vem de modelUsage)", () => {
  const j = parseClaudeJson(fx("erro-orcamento.json"))!;
  assert.equal(j.usage?.input_tokens, 0); // usage zerado...
  try {
    interpretClaudeJson(j, "claude-cli", "haiku");
    assert.fail("deveria lançar");
  } catch (e) {
    assert.ok(e instanceof ProviderError);
    assert.equal(e.kind, "budget");
    assert.ok(!e.retryable && !e.fallbackable);
    assert.equal(e.usage?.cacheWrite, 4360); // ...mas modelUsage tem os tokens
    assert.equal(e.usage?.costUsd, 0.0008742000000000001);
  }
});

test("claude-cli: erros sintéticos por status (429 repete, 529 repete, 401 passa adiante, 400 para)", () => {
  const mk = (status: number) => ({ type: "result", subtype: "success", is_error: true, result: "API Error", api_error_status: status, total_cost_usd: 0 });
  const kind = (s: number) => {
    try {
      interpretClaudeJson(mk(s), "c", "haiku");
    } catch (e) {
      return (e as ProviderError).kind;
    }
  };
  assert.deepEqual([kind(429), kind(529), kind(401), kind(400)], ["rate_limit", "transient", "auth", "bad_request"]);
  assert.throws(() => interpretClaudeJson({ type: "result", is_error: false, subtype: "success" }, "c", "haiku"), /sem o campo result/);
});

test("claude-cli: argumentos (prompt fica fora do argv, vai no stdin) e system por arquivo no Windows", () => {
  const a = buildClaudeArgs("haiku", "Você é X.", 0.5);
  assert.deepEqual(a, [
    "-p", "--model", "haiku", "--output-format", "json", "--tools", "", "--system-prompt", "Você é X.",
    "--no-session-persistence", "--disable-slash-commands", "--strict-mcp-config", "--setting-sources", "", "--max-budget-usd", "0.5",
  ]);
  const b = buildClaudeArgs("opus", "ignorado", 1, "/tmp/s.txt");
  assert.ok(b.includes("--system-prompt-file") && !b.includes("--system-prompt") && !b.includes("ignorado"));
});

test("claude-cli: generate com execução falsa entrega o texto de uma vez por onDelta e tira CLAUDECODE do ambiente", async () => {
  const calls: { cmd: string; args: string[]; input: string; env: NodeJS.ProcessEnv }[] = [];
  const runner: CliRunner = async (cmd, args, input, o) => {
    calls.push({ cmd, args, input, env: o.env });
    return { stdout: fx("sucesso-cache-escrita.json"), stderr: "", code: 0 };
  };
  const p = new ClaudeCliProvider("claude-cli", { type: "claude-cli", maxBudgetUsd: 0.25 }, { runner, env: { CLAUDECODE: "1", PATH: "/bin" }, platform: "linux" });
  const deltas: string[] = [];
  const r = await p.generate({ system: "S", prompt: "P grande\ncom quebra", model: "haiku", onDelta: (d) => deltas.push(d) });
  assert.deepEqual(deltas, ["ok"]);
  assert.equal(r.text, "ok");
  assert.equal(calls[0].cmd, "claude");
  assert.equal(calls[0].input, "P grande\ncom quebra");
  assert.ok(!calls[0].args.includes("P grande\ncom quebra"));
  assert.equal(calls[0].args[calls[0].args.indexOf("--max-budget-usd") + 1], "0.25");
  assert.equal(calls[0].env.CLAUDECODE, undefined);
  // executável ausente -> indisponível (a cadeia passa ao próximo perfil)
  const missing = new ClaudeCliProvider("claude-cli", { type: "claude-cli" }, {
    runner: async () => ({ stdout: "", stderr: "", code: null, spawnError: Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" }) }),
  });
  await assert.rejects(missing.generate({ system: "", prompt: "x", model: "haiku" }), (e: unknown) => e instanceof ProviderError && e.kind === "unavailable");
});
