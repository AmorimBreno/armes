import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { Ajustes, catalogoModelos, nomeDoModelo, parseSettings } from "../src/ajustes/index.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { basePriceTable } from "../src/providers/pricing.js";
import { startServer } from "../src/server/server.js";

/** Configurações do app: catálogo de modelos, config.json, modelos dos níveis, skills do usuário e as rotas. */

const tmp = (p = "armes-ajustes-") => mkdtempSync(join(tmpdir(), p));
const ajustes = (dataDir = tmp()) =>
  new Ajustes({ cfg: loadConfig(), dataDir, dbPath: ":memory:", skillsDoApp: [{ dir: resolve(ROOT, "agentes/skills"), origem: "armes" }, { dir: resolve(ROOT, "skills-ecc/skills"), origem: "ecc" }] });

test("catálogo de modelos: vem da tabela de preços do provedor principal, com preço por 1M e nível sugerido", () => {
  const cat = catalogoModelos(loadConfig(), basePriceTable());
  const opus = cat.find((m) => m.id === "anthropic/claude-opus-5.5")!;
  assert.deepEqual(opus, { id: "anthropic/claude-opus-5.5", nome: "Claude Opus 5.5", entrada: 4, saida: 20, cache: 0.2, nivelSugerido: "heavy" });
  assert.equal(cat.find((m) => m.id === "anthropic/claude-haiku-5.5")?.nivelSugerido, "light");
  assert.equal(cat.find((m) => m.id === "deepseek/deepseek-v4.1-flash")?.nivelSugerido, "light");
  assert.equal(nomeDoModelo("claude-opus-5-5"), "Claude Opus 5.5");
  // grafia oficial: GPT com hífen, série o em minúsculas, siglas e marcas como a casa escreve
  assert.equal(nomeDoModelo("openai/gpt-5.5"), "GPT-5.5");
  assert.equal(nomeDoModelo("openrouter/openai/gpt-5.2-codex"), "GPT-5.2 Codex");
  assert.equal(nomeDoModelo("openai/gpt-6-sol"), "GPT-6 Sol");
  assert.equal(nomeDoModelo("openai/gpt-5-mini"), "GPT-5 Mini");
  assert.equal(nomeDoModelo("openai/o3"), "o3");
  assert.equal(nomeDoModelo("openai/o4-mini"), "o4-mini");
  assert.equal(nomeDoModelo("deepseek/deepseek-v4.1-flash"), "DeepSeek V4.1 Flash");
  assert.equal(nomeDoModelo("google/gemini-3.1-pro-preview"), "Gemini 3.1 Pro Preview");
  assert.equal(nomeDoModelo("anthropic/claude-sonnet-4-20250514"), "Claude Sonnet 4 20250514");
});

test("config.json: escrita atômica, relida na subida; modelo fora do catálogo é recusado (API) ou descartado com aviso (arquivo)", () => {
  const dir = tmp();
  const a = ajustes(dir);
  assert.throws(() => a.setModelos({ niveis: { heavy: "inventado/x" } }), (e: any) => e.status === 400 && /modelo desconhecido em niveis.heavy/.test(e.message));
  assert.throws(() => a.setModelos({ limites: { projetoUsd: -1 } }), /maior que 0/);
  // o que era do fluxo de bancadas não é mais aceito
  assert.throws(() => a.setModelos({ papeis: { implementador: "anthropic/claude-opus-5.5" } }), /campos não aceitos: papeis/);
  assert.throws(() => a.setModelos({ limites: { execucaoUsd: 1 } }), /limite desconhecido: execucaoUsd/);
  const v = a.setModelos({ niveis: { light: "anthropic/claude-haiku-5.5" }, limites: { projetoUsd: 2 } });
  assert.equal(v.modelos.niveis.light.atual, "anthropic/claude-haiku-5.5");
  assert.deepEqual(v.limites, { projetoUsd: 2, mensalUsd: 30 });
  assert.equal(JSON.parse(readFileSync(join(dir, "config.json"), "utf8")).modelos.niveis.light, "anthropic/claude-haiku-5.5");
  assert.ok(!existsSync(join(dir, `config.json.${process.pid}.tmp`)));
  assert.equal(ajustes(dir).view().modelos.niveis.light.escolhido, "anthropic/claude-haiku-5.5", "nova subida lê o arquivo");
  assert.equal(a.setModelos({ niveis: { light: null } }).modelos.niveis.light.escolhido, null, "null volta ao padrão");

  // arquivo editado à mão com erro: não quebra, avisa
  const bad = tmp();
  writeFileSync(join(bad, "config.json"), "{ quebrado");
  assert.match(ajustes(bad).view().avisos[0], /config.json ilegível/);
  const p = parseSettings({ modelos: { niveis: { heavy: "sumiu/modelo", turbo: "x" } }, limites: { projetoUsd: "dez" } }, new Set(["a/b"]));
  assert.deepEqual(p.settings.modelos.niveis, {});
  assert.equal(p.avisos.length, 3);
});

test("config.json de antes, com as escolhas das bancadas, abre sem quebrar e o que vale continua valendo", () => {
  const dir = tmp();
  writeFileSync(join(dir, "config.json"), JSON.stringify({
    versao: 1,
    modelos: { niveis: { light: "anthropic/claude-haiku-5.5" }, papeis: { implementador: "anthropic/claude-opus-5.5" } },
    limites: { projetoUsd: 3, execucaoUsd: 1 }, ferramentas: { bash: { ativa: false } }, tecnicas: { desligadas: ["x"] },
  }));
  const v = ajustes(dir).view();
  assert.equal(v.modelos.niveis.light.escolhido, "anthropic/claude-haiku-5.5");
  assert.equal(v.limites.projetoUsd, 3);
});

test("aplicação: cfgPara troca o modelo do nível e o do especialista, com o preço demo; padrão = config intacta", () => {
  const cfg = loadConfig();
  const a = ajustes();
  assert.equal(a.cfgPara(cfg), cfg, "sem escolha, a mesma config");
  a.setModelos({ niveis: { heavy: "anthropic/claude-haiku-5.5" } });
  const c = a.cfgPara(cfg);
  assert.equal(c.tiers.heavy.model, "anthropic/claude-haiku-5.5");
  assert.equal(c.tiers.medium.model, cfg.tiers.medium.model);
  const preco = a.modelosDoCatalogo().find((m) => m.id === "anthropic/claude-haiku-5.5")!;
  assert.deepEqual(c.demoPricing.heavy, { input: preco.entrada, output: preco.saida });
  const alvo = { papel: "implementador", tier: "heavy" } as const;
  assert.equal(a.cfgPara(cfg, { ...alvo, modelo: "anthropic/claude-opus-5.5" }).tiers.heavy.model, "anthropic/claude-opus-5.5", "o modelo do especialista vence o nível");
  assert.equal(a.cfgPara(cfg, { ...alvo, modelo: "nao/existe" }).tiers.heavy.model, "anthropic/claude-haiku-5.5", "fora do catálogo: vale o nível");
});

test("skills: a do usuário vira um arquivo que o chat lê; id repetido ganha número; só as dele saem", () => {
  const dir = tmp();
  const a = ajustes(dir);
  const antes = a.skills();
  assert.ok(antes.some((s) => s.origem === "armes") && antes.some((s) => s.origem === "ecc"));
  const nova = a.criarSkill({ nome: "Minha skill", descricao: "Teste.", conteudo: "Faça assim." });
  assert.deepEqual(nova, { id: "minha-skill", nome: "minha-skill", descricao: "Teste.", origem: "usuario" });
  assert.match(readFileSync(join(dir, "agentes", "skills", "minha-skill.md"), "utf8"), /name: minha-skill[\s\S]*# Minha skill\n\nFaça assim\./);
  assert.equal(a.criarSkill({ nome: "Minha skill", descricao: "Outra.", conteudo: "x" }).id, "minha-skill-2");
  assert.throws(() => a.criarSkill({ id: "minha-skill", nome: "x", descricao: "y", conteudo: "z" }), { status: 409 });
  assert.throws(() => a.criarSkill({ id: "../fora", nome: "x", descricao: "y", conteudo: "z" }), /id inválido/);
  assert.throws(() => a.criarSkill({ nome: "x", descricao: "y", conteudo: "z", bancadas: ["api"] }), /campos não aceitos: bancadas/);
  assert.throws(() => a.criarSkill({ nome: "Longa", descricao: "y", conteudo: "x".repeat(16_001) }), { status: 413 });
  assert.throws(() => a.removerSkill(antes[0]!.id), { status: 403 });
  assert.throws(() => a.removerSkill("nada"), { status: 404 });
  a.removerSkill("minha-skill");
  assert.ok(!a.skills().some((s) => s.id === "minha-skill"));
});

test("HTTP: /api/settings sob o token, validação em português, skill criada aparece e some, rotas das bancadas não existem", async () => {
  const dir = tmp("armes-srv-ajustes-");
  const token = "t".repeat(40);
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", projectsDir: join(dir, "projetos"), coreToken: token });
  const base = `http://127.0.0.1:${srv.port}`;
  const call = async (method: string, p: string, body?: unknown, tok: string | null = token) => {
    const headers: Record<string, string> = {};
    if (tok) headers["x-armes-token"] = tok;
    if (body !== undefined) headers["content-type"] = "application/json";
    const r = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  try {
    assert.equal((await call("GET", "/api/settings", undefined, null)).status, 401);
    const s = await call("GET", "/api/settings");
    assert.equal(s.status, 200);
    assert.deepEqual(Object.keys(s.body).sort(), ["avisos", "limites", "modelos", "skills"]);
    assert.ok(s.body.modelos.catalogo.length >= 4);
    assert.ok(!JSON.stringify(s.body).includes(dir.replace(/\\/g, "\\\\")), "nenhum caminho da máquina");

    const bad = await call("PUT", "/api/settings/models", { niveis: { heavy: "nao/existe" } });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /modelo desconhecido/);
    assert.equal((await call("PATCH", "/api/settings/models", {})).status, 405);
    const okm = await call("PUT", "/api/settings/models", { niveis: { heavy: "anthropic/claude-sonnet-5.5" } });
    assert.equal(okm.body.modelos.niveis.heavy.atual, "anthropic/claude-sonnet-5.5");
    assert.ok(existsSync(join(dir, "config.json")), "config.json na pasta de dados (a do banco)");

    const nova = await call("POST", "/api/settings/skills", { nome: "Minha skill", descricao: "Teste.", conteudo: "# Oi\nFaça assim." });
    assert.equal(nova.status, 201);
    assert.equal(nova.body.id, "minha-skill");
    assert.ok((await call("GET", "/api/settings")).body.skills.some((k: any) => k.id === "minha-skill" && k.origem === "usuario"));
    const doApp = s.body.skills.find((k: any) => k.origem !== "usuario").id;
    assert.equal((await call("DELETE", `/api/settings/skills/${doApp}`)).status, 403);
    assert.equal((await call("DELETE", "/api/settings/skills/minha-skill")).status, 200);
    assert.ok(!(await call("GET", "/api/settings")).body.skills.some((k: any) => k.id === "minha-skill"));

    for (const rota of ["/api/bancadas", "/api/tecnicas", "/api/settings/tools/bash", "/api/sessions"]) assert.equal((await call("GET", rota)).status, 404, rota);
  } finally {
    await srv.close();
  }
});
