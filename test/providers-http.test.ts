/**
 * Provedores HTTP pelo pi-ai real, com HTTP falso (sem rede, sem chave): confere o corpo enviado
 * (cache_control) e a leitura do uso. Medição com a API de verdade fica pendente no PC (precisa de chave).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { basePriceTable } from "../src/providers/pricing.js";
import { PiProvider } from "../src/providers/pi.js";
import { ProviderError } from "../src/providers/types.js";

const sse = (evs: { type: string }[]) => evs.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");

/** Resposta Anthropic em streaming com uso de cache. */
function anthropicFetch(bodies: any[], usage = { input_tokens: 10, cache_read_input_tokens: 2000, cache_creation_input_tokens: 500 }): typeof fetch {
  return (async (_url: unknown, init: any) => {
    bodies.push(JSON.parse(init.body));
    const evs = [
      { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [], stop_reason: null, usage: { ...usage, output_tokens: 1 } } },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "olá" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: " mundo" } },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 3 } },
      { type: "message_stop" },
    ];
    return new Response(sse(evs), { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
}

const env = { ANTHROPIC_API_KEY: "sk-ant-teste-falso" };
const prices = basePriceTable();
const anth = (profile: object, fetch: typeof globalThis.fetch) =>
  new PiProvider("anthropic", { type: "anthropic", apiKeyEnv: "ANTHROPIC_API_KEY", ...profile }, ["claude-haiku-5-5"], { env, fetch, prices });

test("anthropic direto: cache long põe cache_control ttl 1h no system e no prompt; uso e custo pela tabela", async () => {
  const bodies: any[] = [];
  const deltas: string[] = [];
  const r = await anth({ cache: "long" }, anthropicFetch(bodies)).generate({ system: "SISTEMA", prompt: "PEDIDO", model: "claude-haiku-5-5", onDelta: (d) => deltas.push(d) });
  assert.equal(r.text, "olá mundo");
  assert.deepEqual(deltas, ["olá", " mundo"]);
  const b = bodies[0];
  assert.equal(b.model, "claude-haiku-5-5");
  assert.deepEqual(b.system, [{ type: "text", text: "SISTEMA", cache_control: { type: "ephemeral", ttl: "1h" } }]);
  assert.deepEqual(b.messages.at(-1).content.at(-1).cache_control, { type: "ephemeral", ttl: "1h" });
  assert.deepEqual([r.usage.input, r.usage.output, r.usage.cacheRead, r.usage.cacheWrite], [10, 3, 2000, 500]);
  assert.equal(r.usage.costSource, "table");
  // 10*0,1 + 3*0,5 + 2000*0,01 + 500*0,125 (5 min: a resposta falsa não separa 1 h) por milhão
  assert.ok(Math.abs(r.usage.costUsd - (10 * 0.1 + 3 * 0.5 + 2000 * 0.01 + 500 * 0.125) / 1e6) < 1e-12);
});

test("anthropic direto: cacheBreakpoints=system tira o cache do prompt; cache=none não manda cache_control", async () => {
  const b1: any[] = [];
  await anth({ cache: "short", cacheBreakpoints: "system" }, anthropicFetch(b1)).generate({ system: "S", prompt: "P", model: "claude-haiku-5-5" });
  assert.deepEqual(b1[0].system[0].cache_control, { type: "ephemeral" });
  assert.equal(JSON.stringify(b1[0].messages).includes("cache_control"), false);
  const b2: any[] = [];
  await anth({ cache: "none" }, anthropicFetch(b2)).generate({ system: "S", prompt: "P", model: "claude-haiku-5-5" });
  assert.equal(JSON.stringify(b2[0]).includes("cache_control"), false);
});

test("anthropic direto: 429 da API vira rate_limit (repete e passa adiante); sem chave vira auth sem chamar a rede", async () => {
  const fail = (async () =>
    new Response(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "devagar" } }), {
      status: 429,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  await assert.rejects(anth({}, fail).generate({ system: "S", prompt: "P", model: "claude-haiku-5-5" }), (e: unknown) => {
    assert.ok(e instanceof ProviderError);
    assert.equal(e.kind, "rate_limit");
    assert.equal(e.status, 429);
    assert.ok(e.retryable && e.fallbackable);
    return true;
  });
  let called = false;
  const p = new PiProvider("anthropic", { type: "anthropic" }, [], { env: {}, fetch: (async () => ((called = true), new Response(""))) as typeof fetch });
  await assert.rejects(p.generate({ system: "S", prompt: "P", model: "claude-haiku-5-5" }), (e: unknown) => e instanceof ProviderError && e.kind === "auth" && /ANTHROPIC_API_KEY/.test(e.message));
  assert.equal(called, false);
});

test("openai-compatível/Ollama: baseUrl do perfil, sem chave, modelo fora de catálogo, custo local zero", async () => {
  const seen: { url: string; body: any; auth?: string }[] = [];
  const fetchFake = (async (url: unknown, init: any) => {
    seen.push({ url: String(url), body: JSON.parse(init.body), auth: new Headers(init.headers).get("authorization") ?? undefined });
    const chunks = [
      { id: "c1", object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant", content: "pong" }, finish_reason: null }] },
      { id: "c1", object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 7, completion_tokens: 1, total_tokens: 8 } },
    ];
    const body = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
  const p = new PiProvider("ollama", { type: "ollama", baseUrl: "http://127.0.0.1:11434/v1" }, ["qwen3:8b"], { env: {}, fetch: fetchFake, prices });
  const r = await p.generate({ system: "S", prompt: "ping", model: "qwen3:8b" });
  assert.equal(r.text, "pong");
  assert.match(seen[0].url, /^http:\/\/127\.0\.0\.1:11434\/v1\/chat\/completions/);
  assert.equal(seen[0].body.model, "qwen3:8b");
  assert.equal(seen[0].body.messages[0].role, "system"); // Ollama: sem papel developer
  assert.deepEqual([r.usage.input, r.usage.output, r.usage.costUsd, r.usage.costSource], [7, 1, 0, "table"]);
});
