import assert from "node:assert/strict";
import { test } from "node:test";
import type { Context, SimpleStreamOptions } from "@earendil-works/pi-ai";
import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-ai/providers/faux";
import { injectEstadoCacheControl, PiProvider, stripMessageCacheControl } from "../src/providers/pi.js";

const sse = (evs: { type: string }[]) => evs.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");

function anthropicMockFetch(captured: { url: string; headers: Headers; body: any }[]): typeof fetch {
  return (async (url: unknown, init: any) => {
    captured.push({
      url: String(url),
      headers: new Headers(init?.headers),
      body: JSON.parse(init.body),
    });
    const evs = [
      {
        type: "message_start",
        message: {
          id: "msg_cache_1",
          type: "message",
          role: "assistant",
          model: "claude-haiku-5-5",
          content: [],
          stop_reason: null,
          usage: { input_tokens: 12, cache_read_input_tokens: 500, cache_creation_input_tokens: 200, output_tokens: 1 },
        },
      },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "ok" } },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 2 } },
      { type: "message_stop" },
    ];
    return new Response(sse(evs), { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
}

function openaiMockFetch(captured: { url: string; headers: Headers; body: any }[]): typeof fetch {
  return (async (url: unknown, init: any) => {
    captured.push({
      url: String(url),
      headers: new Headers(init?.headers),
      body: JSON.parse(init.body),
    });
    const chunks = [
      { id: "c1", object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant", content: "ok" }, finish_reason: null }] },
      {
        id: "c1",
        object: "chat.completion.chunk",
        choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
        usage: { prompt_tokens: 20, completion_tokens: 2, total_tokens: 22 },
      },
    ];
    const body = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
}

test("injectEstadoCacheControl é pura, marca <estado_projeto> (Anthropic e OpenAI) e respeita teto de 4 breakpoints", () => {
  // 1. Formato Anthropic com array de blocos: marca sem mutar entrada
  const original = {
    system: [{ type: "text", text: "SYS", cache_control: { type: "ephemeral", ttl: "1h" } }],
    tools: [{ name: "read_file", cache_control: { type: "ephemeral", ttl: "1h" } }],
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "<estado_projeto>\nbranch: main\n</estado_projeto>" },
          { type: "text", text: "faça a tarefa" },
        ],
      },
      { role: "assistant", content: [{ type: "text", text: "Vi <estado_projeto> no histórico" }] },
      { role: "user", content: [{ type: "text", text: "continue", cache_control: { type: "ephemeral", ttl: "1h" } }] },
    ],
  };
  const snapBefore = JSON.stringify(original);
  const out = injectEstadoCacheControl(original, "1h") as typeof original;

  // Função pura: entrada intacta
  assert.equal(JSON.stringify(original), snapBefore);
  assert.notEqual(out, original);
  assert.deepEqual((out.messages[0].content[0] as any).cache_control, { type: "ephemeral", ttl: "1h" });
  assert.equal((out.messages[0].content[1] as any).cache_control, undefined);
  // Mensagem assistant não recebe cache_control mesmo citando <estado_projeto>
  assert.equal((out.messages[1].content[0] as any).cache_control, undefined);
  // Última mensagem manteve o breakpoint (total = 4: system + tool + estado + última msg)
  assert.deepEqual((out.messages[2].content[0] as any).cache_control, { type: "ephemeral", ttl: "1h" });

  // 2. Teto de 4 breakpoints: já com 4 breakpoints não adiciona o 5º
  const atCap = {
    system: [
      { type: "text", text: "S1", cache_control: { type: "ephemeral" } },
      { type: "text", text: "S2", cache_control: { type: "ephemeral" } },
    ],
    tools: [{ name: "t1", cache_control: { type: "ephemeral" } }],
    messages: [
      { role: "user", content: [{ type: "text", text: "<estado_projeto>\nctx\n</estado_projeto>" }] },
      { role: "user", content: [{ type: "text", text: "fim", cache_control: { type: "ephemeral" } }] },
    ],
  };
  const outCap = injectEstadoCacheControl(atCap) as typeof atCap;
  assert.equal((outCap.messages[0].content[0] as any).cache_control, undefined);

  // 3. Formato OpenAI-compatível com content string em mensagem user anterior
  const openaiPayload = {
    messages: [
      { role: "system", content: [{ type: "text", text: "SYS", cache_control: { type: "ephemeral" } }] },
      { role: "user", content: "Contexto:\n<estado_projeto>\narquivos: a.ts\n</estado_projeto>" },
      { role: "assistant", content: "entendido" },
      { role: "user", content: "edite a.ts" },
    ],
  };
  const outOpenAI = injectEstadoCacheControl(openaiPayload) as any;
  assert.deepEqual(outOpenAI.messages[1].content, [
    {
      type: "text",
      text: "Contexto:\n<estado_projeto>\narquivos: a.ts\n</estado_projeto>",
      cache_control: { type: "ephemeral" },
    },
  ]);
  // Não mutou o original
  assert.equal(typeof openaiPayload.messages[1].content, "string");
});

test("stripMessageCacheControl continua intacto e preserva system/developer", () => {
  const anthPayload = {
    system: [{ type: "text", text: "S", cache_control: { type: "ephemeral" } }],
    messages: [
      { role: "user", content: [{ type: "text", text: "oi", cache_control: { type: "ephemeral" } }] },
    ],
  };
  stripMessageCacheControl(anthPayload);
  assert.deepEqual(anthPayload.system[0].cache_control, { type: "ephemeral" });
  assert.equal((anthPayload.messages[0].content[0] as any).cache_control, undefined);

  const oaiPayload = {
    messages: [
      { role: "system", content: [{ type: "text", text: "S", cache_control: { type: "ephemeral" } }] },
      { role: "user", content: [{ type: "text", text: "oi", cache_control: { type: "ephemeral" } }] },
    ],
  };
  stripMessageCacheControl(oaiPayload);
  assert.deepEqual(oaiPayload.messages[0].content[0].cache_control, { type: "ephemeral" });
  assert.equal((oaiPayload.messages[1].content[0] as any).cache_control, undefined);
});

test("PiProvider (fauxProvider): openrouter e anthropic recebem cacheRetention, sessionId (afinidade) e onPayload", async () => {
  const seenOptions: (SimpleStreamOptions | undefined)[] = [];
  const faux = fauxProvider({ provider: "openrouter", models: [{ id: "anthropic/claude-haiku-5.5" }] });
  faux.setResponses([
    (_ctx, opts) => {
      seenOptions.push(opts);
      return fauxAssistantMessage("resp-1");
    },
    (_ctx, opts) => {
      seenOptions.push(opts);
      return fauxAssistantMessage("resp-2");
    },
  ]);

  const pOpenRouter = new PiProvider(
    "openrouter",
    { type: "openrouter", cache: "long", cacheBreakpoints: "system" },
    ["anthropic/claude-haiku-5.5"],
    { piProvider: { provider: faux.provider, id: "openrouter" } },
  );

  await pOpenRouter.generate({
    system: "SYS",
    prompt: "oi",
    model: "anthropic/claude-haiku-5.5",
    afinidade: "sessao-or-42",
  });

  const turnCtx: Context = {
    systemPrompt: "SYS",
    messages: [{ role: "user", content: "<estado_projeto>\nok\n</estado_projeto>", timestamp: Date.now() }],
  };
  await pOpenRouter.turn({
    model: "anthropic/claude-haiku-5.5",
    context: turnCtx,
    afinidade: "sessao-or-turn-99",
  });

  assert.equal(seenOptions[0]?.cacheRetention, "long");
  assert.equal(seenOptions[0]?.sessionId, "sessao-or-42");
  assert.equal(typeof seenOptions[0]?.onPayload, "function");

  assert.equal(seenOptions[1]?.cacheRetention, "long");
  assert.equal(seenOptions[1]?.sessionId, "sessao-or-turn-99");
  assert.equal(typeof seenOptions[1]?.onPayload, "function");

  // Exercita onPayload retornado: remove cache_control do prompt variável e injeta em <estado_projeto> com ttl 1h
  const transformed = seenOptions[0]?.onPayload?.(
    {
      system: [{ type: "text", text: "SYS", cache_control: { type: "ephemeral", ttl: "1h" } }],
      messages: [
        { role: "user", content: [{ type: "text", text: "<estado_projeto>\nestado\n</estado_projeto>" }] },
        { role: "user", content: [{ type: "text", text: "variável", cache_control: { type: "ephemeral", ttl: "1h" } }] },
      ],
    },
    faux.getModel(),
  ) as any;
  assert.deepEqual(transformed.messages[0].content[0].cache_control, { type: "ephemeral", ttl: "1h" });
  assert.equal(transformed.messages[1].content[0].cache_control, undefined);
});

test("OpenRouter (anthropic-messages via fetch mockado): x-session-id, cacheRetention long/short/none e <estado_projeto>", async () => {
  const env = { OPENROUTER_API_KEY: "sk-or-falso-teste" };
  const captured: { url: string; headers: Headers; body: any }[] = [];

  // 1. cache: long + afinidade + bloco <estado_projeto> em turn()
  const pLong = new PiProvider("openrouter", { type: "openrouter", cache: "long" }, [], {
    env,
    fetch: anthropicMockFetch(captured),
  });
  const ctx: Context = {
    systemPrompt: "SISTEMA FIXO",
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "<estado_projeto>\narquivos: src/index.ts\n</estado_projeto>" },
          { type: "text", text: "primeira pergunta" },
        ],
        timestamp: 1,
      },
      {
        role: "assistant",
        content: [{ type: "text", text: "resposta anterior" }],
        api: "anthropic-messages",
        provider: "openrouter",
        model: "anthropic/claude-haiku-5.5",
        usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
        stopReason: "stop",
        timestamp: 2,
      },
      { role: "user", content: "segunda pergunta", timestamp: 3 },
    ],
  };

  await pLong.turn({ model: "anthropic/claude-haiku-5.5", context: ctx, afinidade: "proj-sess-123" });
  assert.equal(captured.length, 1);
  assert.equal(captured[0].headers.get("x-session-id"), "proj-sess-123");
  assert.deepEqual(captured[0].body.system[0].cache_control, { type: "ephemeral", ttl: "1h" });
  assert.deepEqual(captured[0].body.messages[0].content[0].cache_control, { type: "ephemeral", ttl: "1h" });
  assert.equal(captured[0].body.messages[0].content[1].cache_control, undefined);
  assert.deepEqual(captured[0].body.messages[2].content[0].cache_control, { type: "ephemeral", ttl: "1h" });

  // 2. cacheBreakpoints: "system" remove da última mensagem variável mas mantém no system e em <estado_projeto>
  const capSys: { url: string; headers: Headers; body: any }[] = [];
  const pSys = new PiProvider("openrouter", { type: "openrouter", cache: "short", cacheBreakpoints: "system" }, [], {
    env,
    fetch: anthropicMockFetch(capSys),
  });
  await pSys.turn({ model: "anthropic/claude-haiku-5.5", context: ctx, afinidade: "proj-sess-sys" });
  assert.equal(capSys[0].headers.get("x-session-id"), "proj-sess-sys");
  assert.deepEqual(capSys[0].body.system[0].cache_control, { type: "ephemeral" });
  assert.deepEqual(capSys[0].body.messages[0].content[0].cache_control, { type: "ephemeral" });
  assert.equal(capSys[0].body.messages[2].content[0].cache_control, undefined);

  // 3. cache: "none" não envia cache_control nem x-session-id
  const capNone: { url: string; headers: Headers; body: any }[] = [];
  const pNone = new PiProvider("openrouter", { type: "openrouter", cache: "none" }, [], {
    env,
    fetch: anthropicMockFetch(capNone),
  });
  await pNone.turn({ model: "anthropic/claude-haiku-5.5", context: ctx, afinidade: "proj-sess-none" });
  assert.equal(JSON.stringify(capNone[0].body).includes("cache_control"), false);
  assert.equal(capNone[0].headers.get("x-session-id"), null);
});

test("OpenRouter (openai-completions via fetch mockado): x-session-id, prompt_cache_key e cacheBreakpoints=system", async () => {
  const env = { OPENROUTER_API_KEY: "sk-or-falso-teste" };

  // 1. Modelo OpenAI-compatível com cache: long envia x-session-id e prompt_cache_key
  const cap1: { url: string; headers: Headers; body: any }[] = [];
  const pDeepSeek = new PiProvider("openrouter", { type: "openrouter", cache: "long" }, [], {
    env,
    fetch: openaiMockFetch(cap1),
  });
  await pDeepSeek.generate({
    system: "SYS",
    prompt: "olá",
    model: "deepseek/deepseek-chat",
    afinidade: "afinidade-ds-77",
  });
  assert.equal(cap1[0].headers.get("x-session-id"), "afinidade-ds-77");
  assert.equal(cap1[0].body.prompt_cache_key, "afinidade-ds-77");
  assert.equal(cap1[0].body.prompt_cache_retention, "24h");

  // 2. Modelo OpenRouter batch (openai-completions com cacheControlFormat=anthropic) + cacheBreakpoints=system
  const cap2: { url: string; headers: Headers; body: any }[] = [];
  const pBatch = new PiProvider("openrouter", { type: "openrouter", cache: "short", cacheBreakpoints: "system" }, [], {
    env,
    fetch: openaiMockFetch(cap2),
  });
  const ctx: Context = {
    systemPrompt: "SYS BATCH",
    messages: [
      { role: "user", content: "<estado_projeto>\nestado congelado\n</estado_projeto>", timestamp: 1 },
      {
        role: "assistant",
        content: [{ type: "text", text: "ok" }],
        api: "openai-completions",
        provider: "openrouter",
        model: "anthropic/claude-haiku-5.5:batch",
        usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
        stopReason: "stop",
        timestamp: 2,
      },
      { role: "user", content: "prompt variável", timestamp: 3 },
    ],
  };
  await pBatch.turn({ model: "anthropic/claude-haiku-5.5:batch", context: ctx, afinidade: "batch-sess-1" });
  assert.equal(cap2[0].headers.get("x-session-id"), "batch-sess-1");
  // System message preservou cache_control
  assert.deepEqual(cap2[0].body.messages[0].content[0].cache_control, { type: "ephemeral" });
  // Mensagem <estado_projeto> recebeu cache_control
  assert.deepEqual(cap2[0].body.messages[1].content[0].cache_control, { type: "ephemeral" });
  // Última mensagem variável teve cache_control removido
  assert.equal(cap2[0].body.messages[3].content[0].cache_control, undefined);
});

test("Anthropic direto (fetch mockado): marca <estado_projeto> e preserva comportamento de cacheBreakpoints=system", async () => {
  const env = { ANTHROPIC_API_KEY: "sk-ant-falso-teste" };
  const cap: { url: string; headers: Headers; body: any }[] = [];
  const p = new PiProvider("anthropic", { type: "anthropic", cache: "short", cacheBreakpoints: "system" }, [], {
    env,
    fetch: anthropicMockFetch(cap),
  });
  const ctx: Context = {
    systemPrompt: "SYS ANTH",
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "<estado_projeto>\nresumo\n</estado_projeto>" },
          { type: "text", text: "pedido dinâmico" },
        ],
        timestamp: 1,
      },
    ],
  };
  await p.turn({ model: "claude-haiku-5-5", context: ctx });
  assert.deepEqual(cap[0].body.system[0].cache_control, { type: "ephemeral" });
  assert.deepEqual(cap[0].body.messages[0].content[0].cache_control, { type: "ephemeral" });
  assert.equal(cap[0].body.messages[0].content[1].cache_control, undefined);
});
