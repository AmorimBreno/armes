/**
 * Modelos do chat simples: teto de saída, preço, id fora do catálogo, uso cobrado em turno que falha, modelo do Chefe e do
 * segundo revisor, limite mensal em Configurações. Sem rede: HTTP falso no pi-ai de verdade.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Context } from "@earendil-works/pi-ai";
import { parse, stringify } from "yaml";
import { Ajustes, MAX_USD, MENSAL_USD_PADRAO, parseSettings } from "../src/ajustes/index.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import type { ArmesConfig, ProviderProfile } from "../src/core/types.js";
import { PiProvider } from "../src/providers/pi.js";
import { basePriceTable, lookupPrice, mergePriceTable } from "../src/providers/pricing.js";
import { ProviderAbortError, ProviderError } from "../src/providers/types.js";

const CARBON = "google/gemini-4-carbon";
const raiz = mkdtempSync(join(tmpdir(), "armes-modelos-"));
const abertos: Ajustes[] = [];
after(() => {
  for (const a of abertos) a.close();
  rmSync(raiz, { recursive: true, force: true });
});

const pasta = () => mkdtempSync(join(raiz, "d-"));
function ajustes(o: { provider?: string; dir?: string; config?: unknown; mudar?: (c: ArmesConfig) => void } = {}) {
  const cfg = loadConfig();
  if (o.provider) cfg.provider = o.provider;
  o.mudar?.(cfg);
  const dataDir = o.dir ?? pasta();
  if (o.config !== undefined) writeFileSync(join(dataDir, "config.json"), JSON.stringify(o.config));
  const a = new Ajustes({ cfg, dataDir, dbPath: ":memory:" });
  abertos.push(a);
  return a;
}

// ---------------------------------------------------------------- HTTP falso

const ctx: Context = { systemPrompt: "S", messages: [{ role: "user", content: "oi", timestamp: 1 }] };
const sse = (texto: string) => new Response(texto, { status: 200, headers: { "content-type": "text/event-stream" } });

/** resposta no formato da OpenAI (Gemini, o3 e DeepSeek pela OpenRouter) */
function chat(o: { fim?: string; usage?: object; corpos?: any[] } = {}): typeof fetch {
  return (async (_url: unknown, init: any) => {
    o.corpos?.push(JSON.parse(init.body));
    const pedacos = [
      { id: "c", object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant", content: "ok" }, finish_reason: null }] },
      { id: "c", object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: o.fim ?? "stop" }], ...(o.usage ? { usage: o.usage } : {}) },
    ];
    return sse(`${pedacos.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("")}data: [DONE]\n\n`);
  }) as typeof fetch;
}

/** resposta no formato da Anthropic; `cai` = a conexão termina depois do primeiro texto, com a entrada já cobrada */
function mensagens(o: { cai?: boolean; corpos?: any[] } = {}): typeof fetch {
  return (async (_url: unknown, init: any) => {
    o.corpos?.push(JSON.parse(init.body));
    const evs: { type: string }[] = [
      { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, usage: { input_tokens: 1000, cache_read_input_tokens: 2000, cache_creation_input_tokens: 0, output_tokens: 1 } } },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "ok" } },
      ...(o.cai ? [] : [{ type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } }, { type: "message_stop" }]),
    ] as { type: string }[];
    return sse(evs.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""));
  }) as typeof fetch;
}

const recusa = (status: number) => (async () => new Response(JSON.stringify({ error: { message: "devagar" } }), { status, headers: { "content-type": "application/json" } })) as typeof fetch;

const openrouter = (fetch: typeof globalThis.fetch, perfil: Partial<ProviderProfile> = {}, prices = basePriceTable()) =>
  new PiProvider("openrouter", { type: "openrouter", ...perfil }, [], { env: { OPENROUTER_API_KEY: "chave-falsa" }, fetch, prices });

/** erro de provedor que a chamada lançou; falha o teste se ela der certo */
async function erroDe(p: Promise<unknown>): Promise<ProviderError> {
  const e = await p.then(() => assert.fail("a chamada deveria falhar"), (x: unknown) => x);
  assert.ok(e instanceof ProviderError, String(e));
  return e;
}

const perto = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

// ---------------------------------------------------------------- provedor

test("teto de saída: o Carbon sai com 65.536, os outros com 32.000, e o maxTokens do perfil vence os dois", async () => {
  const teto = async (model: string, perfil: Partial<ProviderProfile> = {}) => {
    const corpos: any[] = [];
    await openrouter(model.startsWith("anthropic/") ? mensagens({ corpos }) : chat({ corpos }), perfil).turn({ model, context: ctx });
    assert.equal(corpos[0].model, model);
    return corpos[0].max_tokens ?? corpos[0].max_completion_tokens;
  };
  assert.equal(await teto(CARBON), 65_536);
  for (const m of ["openai/o3", "deepseek/deepseek-v4.1-flash", "anthropic/claude-opus-5.5"]) assert.equal(await teto(m), 32_000, m);
  assert.equal(await teto(CARBON, { maxTokens: 10_000 }), 10_000);
});

test("id inventado lança `unavailable` sem chamar a rede, em turn e em generate; não vira outro modelo", async () => {
  let chamou = false;
  const p = openrouter((async () => ((chamou = true), sse(""))) as typeof fetch);
  for (const chamada of [p.turn({ model: "google/gemini-9-inventado", context: ctx }), p.generate({ system: "S", prompt: "P", model: "google/gemini-9-inventado" })]) {
    const e = await erroDe(chamada);
    assert.equal(e.kind, "unavailable");
    assert.match(e.message, /gemini-9-inventado/);
    assert.equal(e.usage, undefined);
  }
  assert.equal(chamou, false);
});

test("modelo que está só na tabela de preços roda com o próprio id, e o custo vem da tabela", async () => {
  const corpos: any[] = [];
  const prices = mergePriceTable(basePriceTable(), { models: { "openrouter/novo/modelo-x": { input: 1, output: 2, cacheRead: 0.5 } } });
  const r = await openrouter(mensagens({ corpos }), {}, prices).turn({ model: "novo/modelo-x", context: ctx });
  assert.equal(corpos[0].model, "novo/modelo-x");
  assert.equal(r.usage.costSource, "table");
  perto(r.usage.costUsd, (1000 * 1 + 5 * 2 + 2000 * 0.5) / 1e6);
});

test("servidor local continua aceitando qualquer id", async () => {
  const corpos: any[] = [];
  const p = new PiProvider("local", { type: "openai-compatible", baseUrl: "http://127.0.0.1:8000/v1" }, ["a"], { env: {}, fetch: chat({ corpos }) });
  await p.turn({ model: "modelo-que-ninguem-listou", context: ctx });
  assert.equal(corpos[0].model, "modelo-que-ninguem-listou");
});

test("turno que o provedor encerra com erro depois de cobrar leva o uso no ProviderError", async () => {
  const usage = { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 };
  // sem custo informado: a tabela (4 / 20), não a metade que o pi-ai traz
  const tabela = await erroDe(openrouter(chat({ fim: "content_filter", usage })).turn({ model: CARBON, context: ctx }));
  assert.equal(tabela.usage?.costSource, "table");
  assert.deepEqual([tabela.usage?.input, tabela.usage?.output], [1000, 100]);
  perto(tabela.usage!.costUsd, (1000 * 4 + 100 * 20) / 1e6);
  // custo informado pela OpenRouter vence a tabela
  const real = await erroDe(openrouter(chat({ fim: "content_filter", usage: { ...usage, cost: 0.0123, is_byok: false } })).turn({ model: CARBON, context: ctx }));
  assert.equal(real.usage?.costSource, "provider");
  perto(real.usage!.costUsd, 0.0123);
});

test("conexão que cai no meio leva a entrada já cobrada", async () => {
  const e = await erroDe(openrouter(mensagens({ cai: true })).turn({ model: "anthropic/claude-opus-5.5", context: ctx }));
  assert.deepEqual([e.usage?.input, e.usage?.cacheRead, e.usage?.output], [1000, 2000, 1]);
  perto(e.usage!.costUsd, (1000 * 4 + 2000 * 0.2 + 1 * 20) / 1e6);
});

test("exceção no meio do stream (caminho do catch) também leva o uso, em turn e em generate", async () => {
  const onDelta = () => {
    throw new Error("socket hang up");
  };
  const p = () => openrouter(mensagens());
  for (const chamada of [p().turn({ model: "anthropic/claude-opus-5.5", context: ctx, onDelta }), p().generate({ system: "S", prompt: "P", model: "anthropic/claude-opus-5.5", onDelta })]) {
    const e = await erroDe(chamada);
    assert.equal(e.kind, "transient");
    assert.equal(e.usage?.input, 1000);
    assert.ok(e.usage!.costUsd > 0);
  }
  // Parar no meio do stream, em generate: o uso parcial vai no erro de interrupção
  const c = new AbortController();
  const parado = await p()
    .generate({ system: "S", prompt: "P", model: "anthropic/claude-opus-5.5", signal: c.signal, onDelta: () => (c.abort(), onDelta()) })
    .then(() => assert.fail("deveria parar"), (x: unknown) => x);
  assert.ok(parado instanceof ProviderAbortError);
  assert.equal(parado.usage?.input, 1000);
});

test("falha antes de cobrar não inventa valor", async () => {
  const limite = await erroDe(openrouter(recusa(429)).turn({ model: CARBON, context: ctx }));
  assert.equal(limite.kind, "rate_limit");
  assert.equal(limite.usage, undefined);
  const rede = (async () => {
    throw new Error("fetch failed");
  }) as typeof fetch;
  assert.equal((await erroDe(openrouter(rede).turn({ model: CARBON, context: ctx }))).usage, undefined);
  // erro no fim sem contagem do provedor: também não
  assert.equal((await erroDe(openrouter(chat({ fim: "content_filter" })).turn({ model: CARBON, context: ctx }))).usage, undefined);
});

// ---------------------------------------------------------------- tabela e config

test("tabela de preços: Carbon e DeepSeek com o preço público, e a fonte escrita", () => {
  const de = (id: string) => lookupPrice(basePriceTable(), [`openrouter/${id}`])!.price;
  const { source, ...carbon } = de(CARBON);
  assert.deepEqual(carbon, { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 0.1875 });
  assert.match(source!, /2026-12-24[\s\S]*2027-01-12/);
  const ds = de("deepseek/deepseek-v4.1-flash");
  assert.deepEqual([ds.input, ds.output, ds.cacheRead], [0.13, 0.59, 0.002]);
});

test("armes.config.yaml: bloco `conversa` do perfil é validado", () => {
  const ler = (conversa: unknown) => {
    const cfg = parse(readFileSync(join(ROOT, "armes.config.yaml"), "utf8"));
    cfg.providers.openrouter.conversa = conversa;
    const f = join(pasta(), "c.yaml");
    writeFileSync(f, stringify(cfg));
    return loadConfig(f);
  };
  assert.equal(ler({ chefe: { model: CARBON } }).providers!.openrouter.conversa!.chefe!.model, CARBON);
  assert.throws(() => ler({ chefe: { reasoning: "high" } }), /openrouter\.conversa\.chefe\.model ausente/);
  assert.throws(() => ler({ chefe: null }), /conversa\.chefe\.model ausente/);
  assert.throws(() => ler({ chefe: { model: CARBON, reasoning: "xhigh" } }), /conversa\.chefe\.reasoning deve ser um de/);
  assert.throws(() => ler({ segundoRevisor: { model: "openai/o3" } }), /conversa\.segundoRevisor não existe/);
  for (const ruim of [null, "x", [CARBON]]) assert.throws(() => ler(ruim), /conversa deve ser um objeto/);
});

// ---------------------------------------------------------------- Chefe e segundo revisor

test("sem escolha: o Chefe e o segundo revisor vêm do perfil OpenRouter", () => {
  const a = ajustes();
  assert.deepEqual(a.modeloDoChefe(), { modelo: CARBON, esforco: "high" });
  assert.deepEqual(a.segundoRevisor(), { ligado: true, modelo: { modelo: "openai/o3", esforco: "high" } });
  assert.deepEqual(a.view().modelos.conversa.chefe, { padrao: { modelo: CARBON, esforco: "high" }, escolhido: null, atual: { modelo: CARBON, esforco: "high" }, falta: null });
});

test("perfil sem `conversa` devolve o que falta, nunca outro modelo", () => {
  for (const provider of ["anthropic", "claude-cli", "ollama"]) {
    const a = ajustes({ provider });
    const c = a.modeloDoChefe();
    assert.ok("motivo" in c, provider);
    assert.equal(c.papel, "chefe");
    assert.match(c.motivo, new RegExp(`"${provider}".*Configurações`));
    const r = a.segundoRevisor();
    assert.equal(r.ligado, true);
    assert.equal(r.modelo, undefined);
    assert.equal(r.falta?.papel, "segundo-revisor");
    assert.equal(a.view().modelos.conversa.chefe.atual, null);
  }
  // o usuário escolhe um modelo daquele provedor, e passa a valer
  const a = ajustes({ provider: "anthropic" });
  a.setModelos({ conversa: { chefe: { modelo: "claude-opus-5-5", esforco: "medium" } } });
  assert.deepEqual(a.modeloDoChefe(), { modelo: "claude-opus-5-5", esforco: "medium" });
});

test("modelo do perfil fora do catálogo também é modelo faltando", () => {
  const a = ajustes({ mudar: (c) => (c.providers!.openrouter.conversa = { chefe: { model: "google/nao-existe" }, segundo_revisor: { model: "openai/nao-existe" } }) });
  const c = a.modeloDoChefe();
  assert.ok("motivo" in c);
  assert.match(c.motivo, /"google\/nao-existe".*não está no catálogo/);
  assert.match(a.segundoRevisor().falta!.motivo, /"openai\/nao-existe"/);
});

test("escolha do usuário fora do catálogo: a API recusa; no arquivo vira modelo faltando, com aviso, e não some ao salvar", () => {
  const a = ajustes();
  assert.throws(() => a.setModelos({ conversa: { chefe: { modelo: "google/inventado", esforco: "high" } } }), (e: any) => e.status === 400 && /modelo desconhecido em conversa\.chefe/.test(e.message));
  assert.deepEqual(a.modeloDoChefe(), { modelo: CARBON, esforco: "high" }, "recusada, nada muda");

  // o caso real: escolheu o Carbon na OpenRouter e depois trocou o provedor do app
  const dir = pasta();
  ajustes({ dir }).setModelos({ conversa: { chefe: { modelo: CARBON, esforco: "low" } } });
  const b = ajustes({ dir, provider: "anthropic" });
  assert.match(b.view().avisos.join("\n"), /modelo fora do catálogo em modelos\.conversa\.chefe/);
  const c = b.modeloDoChefe();
  assert.ok("motivo" in c);
  assert.match(c.motivo, /gemini-4-carbon/);
  b.setModelos({ limites: { projetoUsd: 5 } });
  assert.deepEqual(ajustes({ dir }).modeloDoChefe(), { modelo: CARBON, esforco: "low" }, "de volta à OpenRouter, a escolha está lá");
});

test("Configurações: Chefe e segundo revisor gravam, relêem, voltam ao padrão com null e recusam lixo", () => {
  const dir = pasta();
  const a = ajustes({ dir });
  a.setModelos({ conversa: { chefe: { modelo: "openai/gpt-5.5" }, segundoRevisor: { ligado: false } } });
  assert.deepEqual(a.modeloDoChefe(), { modelo: "openai/gpt-5.5", esforco: "high" });
  assert.deepEqual(a.segundoRevisor(), { ligado: false });
  assert.equal(a.view().modelos.conversa.segundoRevisor.atual?.modelo, "openai/o3", "desligado, a tela ainda mostra qual seria");
  // cada campo muda sozinho: ligar não apaga o modelo, e o modelo não religa
  a.setModelos({ conversa: { segundoRevisor: { modelo: "openai/gpt-5.4", esforco: "medium" } } });
  assert.deepEqual(a.segundoRevisor(), { ligado: false });
  a.setModelos({ conversa: { segundoRevisor: { ligado: true } } });
  assert.deepEqual(ajustes({ dir }).segundoRevisor(), { ligado: true, modelo: { modelo: "openai/gpt-5.4", esforco: "medium" } });
  a.setModelos({ conversa: { chefe: null, segundoRevisor: null } });
  assert.deepEqual(a.modeloDoChefe(), { modelo: CARBON, esforco: "high" });
  assert.equal(a.segundoRevisor().modelo?.modelo, "openai/o3");

  const ruins: [unknown, RegExp][] = [
    [[], /conversa precisa ser um objeto/],
    [{ planejador: {} }, /campos não aceitos em conversa: planejador/],
    [{ chefe: CARBON }, /conversa\.chefe precisa ser um objeto/],
    [{ chefe: { esforco: "high" } }, /informe o modelo/],
    [{ chefe: { modelo: CARBON, esforco: "xhigh" } }, /esforço desconhecido/],
    [{ chefe: { modelo: CARBON, ligado: true } }, /campos não aceitos em conversa\.chefe: ligado/],
    [{ segundoRevisor: { ligado: "sim" } }, /ligado precisa ser true ou false/],
  ];
  const antes = JSON.stringify(a.settings());
  for (const [conversa, motivo] of ruins) assert.throws(() => a.setModelos({ conversa }), (e: any) => e.status === 400 && motivo.test(e.message), JSON.stringify(conversa));
  assert.equal(JSON.stringify(a.settings()), antes);
});

test("precoDe e veImagem: tabela e catálogo do pi-ai; desconhecido não tem preço nem visão", () => {
  const a = ajustes();
  assert.deepEqual(a.precoDe(CARBON), { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 0.1875 });
  assert.equal(a.precoDe("anthropic/claude-opus-5.5")?.output, 20, "segue o apelido da tabela");
  assert.equal(a.precoDe("google/inventado"), undefined);
  // entrada sem preço de cache: conta como entrada cheia, para errar para mais
  const b = ajustes({ mudar: (c) => (c.pricing = { models: { "openrouter/x/y": { input: 3, output: 9 } } }) });
  assert.deepEqual(b.precoDe("x/y"), { input: 3, output: 9, cacheRead: 3, cacheWrite: 3 });
  assert.equal(a.veImagem(CARBON), true);
  assert.equal(a.veImagem("qwen/qwen3-coder"), false, "conhecido, só texto");
  assert.equal(a.veImagem("google/inventado"), false);
  assert.equal(b.veImagem("x/y"), false, "só na tabela de preços: não se sabe");
  assert.equal(ajustes({ provider: "anthropic" }).veImagem("claude-opus-5-5"), true);
  assert.equal(ajustes({ provider: "ollama" }).veImagem("qwen3:8b"), false);
});

test("o Carbon escolhido para um agente de bancada não é trocado", () => {
  const a = ajustes();
  const cfg = loadConfig();
  assert.equal(a.cfgPara(cfg, { papel: "implementador", tier: "medium", modelo: CARBON }).tiers.medium.model, CARBON);
  assert.equal(a.modelosDoCatalogo().find((m) => m.id === CARBON)?.nome, "Gemini 4 Carbon");
});

// ---------------------------------------------------------------- limite mensal

test("limite mensal: config.json antigo sem o campo vale 30; a API aceita de 1 ao máximo e null volta a 30", () => {
  const dir = pasta();
  const a = ajustes({ dir, config: { versao: 1, modelos: { niveis: {}, papeis: {} }, limites: { projetoUsd: 2 } } });
  assert.deepEqual(a.limites(), { projetoUsd: 2, mensalUsd: 30 });
  assert.deepEqual(a.view().avisos, []);
  assert.deepEqual(a.modeloDoChefe(), { modelo: CARBON, esforco: "high" });
  assert.equal(MENSAL_USD_PADRAO, 30);

  for (const v of [0, -5, 0.5, "50", MAX_USD + 1, Number.NaN, true]) assert.throws(() => a.setModelos({ limites: { mensalUsd: v } }), (e: any) => e.status === 400 && /mensalUsd precisa ser/.test(e.message), String(v));
  assert.equal(a.limites().mensalUsd, 30);
  assert.equal(a.setModelos({ limites: { mensalUsd: 1 } }).limites.mensalUsd, 1);
  assert.equal(a.setModelos({ limites: { mensalUsd: MAX_USD } }).limites.mensalUsd, MAX_USD);
  assert.equal(ajustes({ dir }).limites().mensalUsd, MAX_USD);
  assert.equal(a.setModelos({ limites: { mensalUsd: null } }).limites.mensalUsd, 30);
  assert.equal(ajustes({ dir }).limites().mensalUsd, 30);
  assert.equal(a.limites().projetoUsd, 2, "o teto por projeto não muda junto");
});

test("limite mensal inválido no arquivo: vale 30 e avisa; null não avisa", () => {
  const ler = (mensalUsd: unknown) => parseSettings({ limites: { mensalUsd } }, new Set());
  for (const v of [0, -1, "trinta", MAX_USD * 2, {}]) {
    const p = ler(v);
    assert.equal(p.settings.limites.mensalUsd, undefined);
    assert.match(p.avisos.join("\n"), /limites\.mensalUsd inválido/);
  }
  assert.deepEqual(ler(null).avisos, []);
  assert.equal(ajustes({ config: { limites: { mensalUsd: 0 } } }).limites().mensalUsd, 30);
});
