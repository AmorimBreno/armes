import assert from "node:assert/strict";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/agent/permissions.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { ARTEFATO_LIMITES, CSP_ARTEFATO, empacotar, extrairArtefatos, semArtefatoAoVivo, validarCaminho } from "../src/projects/artefatos.js";
import { dadosDoContexto, pedeArtefato } from "../src/projects/artefatos-demo.js";
import { ProjectFileError } from "../src/projects/files.js";
import { ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { startServer } from "../src/server/server.js";

/** Artefatos HTML (src/projects/artefatos.ts): registro, versões, limites, caminhos, empacotamento, rotas e SSE. Modo demo, sem rede. */

const tmp = (p = "armes-art-") => mkdtempSync(join(tmpdir(), p));
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

function setup() {
  const cfg = loadConfig();
  const dir = tmp();
  const m = new ProjectManager({
    cfg,
    store: new Store(":memory:"),
    projects: new ProjectStore(":memory:"),
    makeLlm: () => new Llm(cfg, "demo"),
    projectsDir: join(dir, "projetos"),
    bancadasDir: resolve(ROOT, "bancadas"),
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
    artefatosGlobaisDir: join(dir, "dados", "artefatos-globais"),
  });
  return { m, dir };
}

/** grava um arquivo dentro da pasta do projeto */
function put(root: string, rel: string, body: string | Buffer) {
  const f = join(root, rel);
  mkdirSync(join(f, ".."), { recursive: true });
  writeFileSync(f, body);
  return f;
}

/** a ferramenta apresentar_artefato da bancada (a mesma que o agente recebe) */
function ferramenta(m: ProjectManager, pid: string, bid: string) {
  return (m as any).ferramentaArtefato(pid, bid) as { tool: { name: string }; run: (a: Record<string, unknown>, ctx: any) => Promise<string> };
}
const ctx = { agent: "api-1", permissionMode: "acceptEdits", autorizar: async () => ({ ok: true, humano: false }) };

function snapshot(dir: string): string {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(`${p}|${statSync(p).size}|${statSync(p).mtimeMs}`);
    }
  };
  if (existsSync(dir)) walk(dir);
  return out.sort().join("\n");
}

// ---------------------------------------------------------------- empacotar

test("empacotar: CSS, JS, imagens e @import locais e as bibliotecas armes:lib viram um arquivo único; externo vira aviso (sem rede)", () => {
  const d = tmp();
  put(d, "estilo.css", '@import "base.css"; body{background:url("fundo.png")}');
  put(d, "base.css", "h1{color:red}");
  put(d, "app.js", 'document.title = "</script> ok";');
  put(d, "fundo.png", Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  put(d, "logo.svg", "<svg xmlns='http://www.w3.org/2000/svg'/>");
  const html = `<!doctype html><html><head>
<link rel="stylesheet" href="estilo.css"><link rel="stylesheet" href="armes:lib/estilo.css">
<link rel="stylesheet" href="https://cdn.exemplo.com/x.css">
<script src="https://cdn.exemplo.com/lib.js"></script>
</head><body><img src="logo.svg"><img src="nao-existe.png"><img src="../fora.png">
<script src="app.js"></script><script src="armes:lib/graficos.js"></script><script src="armes:lib/markdown.js"></script>
<script>fetch("https://api.exemplo.com/dados")</script></body></html>`;
  const r = empacotar(d, html);
  assert.ok(!/href="estilo\.css"|src="app\.js"|src="logo\.svg"|armes:lib/.test(r.html), "referências locais e armes:lib trocadas pelo conteúdo");
  assert.match(r.html, /h1\{color:red\}/, "@import local embutido");
  assert.match(r.html, /url\("data:image\/png;base64,iVBORw==?"\)/, "url() do CSS vira data:");
  assert.match(r.html, /<img src="data:image\/svg\+xml;base64,/, "imagem vira data:");
  assert.match(r.html, /<\\\/script> ok/, "</script> dentro do JS embutido é escapado");
  assert.match(r.html, /ArmesGraficos=\{barras/, "biblioteca de gráficos embutida");
  assert.match(r.html, /ArmesMarkdown=\{render/, "biblioteca de markdown embutida");
  assert.match(r.html, /https:\/\/cdn\.exemplo\.com\/lib\.js/, "referência externa fica (a CSP bloqueia)");
  const av = r.avisos.join("\n");
  assert.match(av, /externas bloqueadas.*cdn\.exemplo\.com/);
  assert.match(av, /tenta acessar a rede/);
  assert.match(av, /nao-existe\.png/);
  assert.match(av, /\.\.\/fora\.png/, "caminho para fora da pasta do artefato não é lido");
  assert.throws(() => empacotar(d, '<script src="armes:lib/jquery.js"></script>'), /biblioteca desconhecida/);
  assert.throws(() => empacotar(d, '<link rel="stylesheet" href="armes:lib/graficos.js">'), /JavaScript/);
});

// ---------------------------------------------------------------- caminhos

test("caminhos: só artefatos/<id>/*.html; recusa .., absoluto, maiúsculas, outra pasta, extensão, link simbólico, junção e link físico", () => {
  const root = tmp();
  put(root, "artefatos/painel/index.html", "<p>oi</p>");
  put(root, "artefatos/painel/outra.htm", "<p>oi</p>");
  put(root, "src/x.html", "<p>x</p>");
  put(root, "artefatos/painel/dados.json", "{}");
  assert.equal(validarCaminho(root, "artefatos/painel/index.html").id, "painel");
  assert.equal(validarCaminho(root, "artefatos/painel").rel, "artefatos/painel/index.html", "pasta = index.html");
  assert.equal(validarCaminho(root, "artefatos\\painel\\outra.htm").id, "painel");
  const recusa = (c: string, re: RegExp) => assert.throws(() => validarCaminho(root, c), (e: unknown) => e instanceof ProjectFileError && re.test(e.message), c);
  recusa("artefatos/painel/../../src/x.html", /\.\./);
  recusa(join(root, "artefatos/painel/index.html"), /absoluto/);
  recusa("/artefatos/painel/index.html", /absoluto/);
  recusa("Artefatos/painel/index.html", /minúsculas/);
  recusa("ARTEFATOS/painel/index.html", /minúsculas/);
  recusa("artefatos/Painel/index.html", /id do artefato/);
  recusa("src/x.html", /artefatos\/<id>/);
  recusa("artefatos/painel/sub/index.html", /artefatos\/<id>/);
  recusa("artefatos/painel/dados.json", /\.html/);
  recusa("artefatos/nao-existe/index.html", /não encontrado/);
  recusa("", /informe/);
  // junção (Windows) / link simbólico de pasta apontando para fora
  const fora = tmp("armes-art-fora-");
  put(fora, "index.html", "<p>segredo</p>");
  symlinkSync(fora, join(root, "artefatos", "juncao"), "junction");
  recusa("artefatos/juncao/index.html", /links simbólicos|fora da pasta/);
  // link físico para um arquivo de fora
  mkdirSync(join(root, "artefatos", "fisico"));
  linkSync(join(fora, "index.html"), join(root, "artefatos", "fisico", "index.html"));
  recusa("artefatos/fisico/index.html", /link físico/);
});

// ---------------------------------------------------------------- bloco ```artefato

test("bloco ```artefato: HTML cru com título na cerca ou JSON; erros claros; ao vivo o bloco nunca aparece", () => {
  const t = "Veja:\n```artefato Painel de vendas\n<!doctype html><p>oi</p>\n```\nfim";
  const ex = extrairArtefatos(t);
  assert.equal(ex.blocos.length, 1);
  assert.deepEqual(ex.blocos[0], { titulo: "Painel de vendas", html: "<!doctype html><p>oi</p>" });
  assert.equal(ex.text, "Veja:\n\nfim");
  const j = extrairArtefatos('```artefato\n{"titulo":"Tabela","html":"<table></table>","id":"tab-1"}\n```');
  assert.deepEqual(j.blocos[0], { titulo: "Tabela", html: "<table></table>", id: "tab-1" });
  assert.match(extrairArtefatos("```artefato\n<p>sem título</p>\n```").erros[0], /título/);
  assert.match(extrairArtefatos("```artefato\n{quebrado\n```").erros[0], /quebrado/);
  assert.match(extrairArtefatos("x\n```artefato T\n<p>aberto").erros[0], /fechamento/);
  assert.match(extrairArtefatos("```artefato T\n" + "a".repeat(ARTEFATO_LIMITES.inline + 1) + "\n```").erros[0], /grande demais/);
  assert.match(extrairArtefatos('```artefato\n{"titulo":"T","html":"<p>","id":"Maiúsculo"}\n```').erros[0], /id/);
  const tres = ["A", "B", "C"].map((x) => "```artefato " + x + "\n<p>" + x + "</p>\n```").join("\n");
  assert.equal(extrairArtefatos(tres).blocos.length, ARTEFATO_LIMITES.porMensagem);
  // ao vivo: cresce sempre e nunca mostra a cerca nem o HTML
  const full = "Montei.\n\n```artefato Painel\n<p>segredo</p>\n```\nPronto.";
  let last = "";
  for (let i = 1; i <= full.length; i++) {
    const v = semArtefatoAoVivo(full.slice(0, i));
    assert.ok(v.startsWith(last.slice(0, Math.min(last.length, v.length))) && !v.includes("```") && !v.includes("segredo"), `parcial ${i}: ${JSON.stringify(v)}`);
    last = v;
  }
  assert.equal(semArtefatoAoVivo(full), "Montei.\n\n\nPronto.");
});

// ---------------------------------------------------------------- registro, versões, restaurar, limites

test("registro pela ferramenta da bancada: versões, restaurar, evento SSE, mensagem com o cartão e GET do projeto", () => {
  const { m } = setup();
  const p = m.create({ name: "Loja", kind: "web" });
  const root = m.dirOf({ slug: p.slug } as any);
  const ev: any[] = [];
  m.subscribe(p.id, (e) => ev.push(e));
  put(root, "artefatos/vendas/index.html", '<!doctype html><link rel="stylesheet" href="s.css"><h1>v1</h1>');
  put(root, "artefatos/vendas/s.css", "h1{color:blue}");
  const tool = ferramenta(m, p.id, "api");
  assert.equal(tool.tool.name, "apresentar_artefato");
  return (async () => {
    const r1 = await tool.run({ caminho: "artefatos/vendas/index.html", titulo: "Vendas do mês" }, ctx);
    assert.match(r1, /^ok: artefato “Vendas do mês” registrado \(id vendas, versão 1/);
    const a1 = ev.find((e) => e.type === "artefato");
    assert.ok(a1 && a1.seq, "evento gravado (tem seq)");
    assert.equal(a1.projectId, p.id);
    assert.equal(a1.benchId, "api");
    assert.deepEqual(Object.keys(a1.artefato).sort(), ["atualizadoEm", "benchId", "criadoEm", "id", "origem", "projectId", "tamanho", "titulo", "versao"]);
    const msg = ev.find((e) => e.type === "message" && e.message.artefato)!.message;
    assert.equal(msg.bench, "api");
    assert.deepEqual(msg.artefato, { id: "vendas", projectId: p.id, titulo: "Vendas do mês", versao: 1, benchId: "api" });
    assert.match(m.artefatos.conteudo(p.id, "vendas").html, /<style>h1\{color:blue\}<\/style>/);

    put(root, "artefatos/vendas/index.html", "<h1>v2</h1>");
    assert.match(await tool.run({ caminho: "artefatos/vendas", titulo: "Vendas do mês" }, ctx), /versão 2/);
    const d = m.artefatos.detalhe(p.id, "vendas");
    assert.equal(d.versao, 2);
    assert.deepEqual(d.versoes.map((v) => v.versao), [2, 1]);
    assert.equal(m.artefatos.conteudo(p.id, "vendas", 1).html.includes("v1"), true, "versão antiga continua legível");

    const r = m.artefatos.restaurar(p.id, "vendas", 1);
    assert.equal(r.versao, 3);
    assert.match(m.artefatos.conteudo(p.id, "vendas").html, /v1/);
    assert.equal(m.artefatos.detalhe(p.id, "vendas").versoes[0].restauradaDe, 1);
    assert.throws(() => m.artefatos.restaurar(p.id, "vendas", 3), (e: any) => e.status === 409);
    assert.throws(() => m.artefatos.restaurar(p.id, "vendas", 99), (e: any) => e.status === 404);
    assert.throws(() => m.artefatos.conteudo(p.id, "nada"), (e: any) => e.status === 404);

    assert.equal((m.view(p.id) as any).artefatos[0].id, "vendas", "GET do projeto inclui os artefatos resumidos");
    // caminho recusado volta como erro para o agente (nada registrado)
    assert.match(await tool.run({ caminho: "src/../artefatos/vendas/index.html", titulo: "x" }, ctx), /^erro: caminho com \.\. não é aceito/);
    assert.match(await tool.run({ caminho: "src/painel.html", titulo: "x" }, ctx), /^erro: .*artefatos\/<id>/);
    assert.match(await tool.run({ caminho: "artefatos/vendas/index.html", titulo: "" }, ctx), /^erro: informe o título/);
    // arquivado: não registra nem restaura
    m.archive(p.id);
    assert.match(await tool.run({ caminho: "artefatos/vendas/index.html", titulo: "Vendas" }, ctx), /^erro: projeto arquivado/);
    assert.throws(() => m.artefatos.restaurar(p.id, "vendas", 1), /arquivado/);
  })();
});

test("limites: 2 MB depois de empacotar (413), 50 artefatos por projeto (409, atualizar continua valendo) e no máximo 30 versões guardadas", async () => {
  const { m } = setup();
  const p = m.create({ name: "Limites", kind: "web" });
  const root = m.dirOf({ slug: p.slug } as any);
  const tool = ferramenta(m, p.id, "api");
  // HTML pequeno que vira grande ao embutir a imagem
  put(root, "artefatos/grande/index.html", '<img src="foto.png">');
  put(root, "artefatos/grande/foto.png", Buffer.alloc(1_700_000, 1));
  assert.match(await tool.run({ caminho: "artefatos/grande/index.html", titulo: "Grande" }, ctx), /^erro: artefato grande demais depois de embutir/);
  assert.equal(m.artefatos.get(p.id, "grande"), undefined);
  put(root, "artefatos/bruto/index.html", "x".repeat(ARTEFATO_LIMITES.bytes + 10));
  assert.match(await tool.run({ caminho: "artefatos/bruto/index.html", titulo: "Bruto" }, ctx), /^erro: artefato grande demais/);

  for (let i = 0; i < ARTEFATO_LIMITES.porProjeto; i++) {
    put(root, `artefatos/a${i}/index.html`, `<p>${i}</p>`);
    assert.match(await tool.run({ caminho: `artefatos/a${i}/index.html`, titulo: `A ${i}` }, ctx), /^ok/);
  }
  put(root, "artefatos/demais/index.html", "<p>x</p>");
  assert.match(await tool.run({ caminho: "artefatos/demais/index.html", titulo: "Demais" }, ctx), /^erro: limite de 50 artefatos/);
  assert.match(await tool.run({ caminho: "artefatos/a0/index.html", titulo: "A 0" }, ctx), /^ok: .*versão 2/, "atualizar um que existe continua valendo");

  for (let v = 3; v <= ARTEFATO_LIMITES.versoes + 5; v++) await tool.run({ caminho: "artefatos/a1/index.html", titulo: "A 1" }, ctx);
  const vs = m.artefatos.versoes(p.id, "a1");
  assert.equal(vs.length, ARTEFATO_LIMITES.versoes);
  assert.equal(vs[0].versao, ARTEFATO_LIMITES.versoes + 4);
});

// ---------------------------------------------------------------- chefe e global no modo demo

test("modo demo: 'painel' no chat do projeto vira artefato (arquivo na pasta do projeto); no global vai para a pasta de dados e não toca projeto", async () => {
  const { m, dir } = setup();
  assert.ok(pedeArtefato("me mostra um painel") && pedeArtefato("quero um gráfico de custo") && !pedeArtefato("implemente a tabela de usuários no banco de dados"));
  const p = m.create({ name: "Loja da Ana", kind: "web" });
  const root = m.dirOf({ slug: p.slug } as any);
  const ev: any[] = [];
  m.subscribe(p.id, (e) => ev.push(e));
  m.send(p.id, "me mostra um painel do projeto");
  for (let i = 0; i < 300 && !ev.some((e) => e.type === "message" && e.message.artefato); i++) await sleep(10);
  const msg = ev.find((e) => e.type === "message" && e.message.artefato)?.message;
  assert.ok(msg, "resposta do chefe com o cartão do artefato");
  assert.equal(msg.artefato.titulo, "Painel de Loja da Ana");
  assert.ok(!msg.t.includes("```"), "o bloco sai do texto");
  assert.ok(msg.artefato.chars > 0, "HTML escrito na resposta conta no contexto");
  assert.ok(!ev.some((e) => e.type === "delta" && /```|<html/i.test(e.text)), "ao vivo o bloco nunca aparece");
  const id = msg.artefato.id;
  assert.ok(existsSync(join(root, "artefatos", id, "index.html")), "o núcleo gravou artefatos/<id>/index.html");
  const html = m.artefatos.conteudo(p.id, id).html;
  assert.match(html, /ArmesGraficos\.barras/);
  assert.match(html, /<table>/);
  assert.ok(!/armes:lib/.test(html), "bibliotecas embutidas");
  assert.ok(ev.some((e) => e.type === "artefato" && e.artefato.id === id && e.artefato.origem === "chefe"));
  // de novo: mesmo título = versão nova do mesmo id
  m.send(p.id, "atualize o painel");
  for (let i = 0; i < 300 && m.artefatos.get(p.id, id)!.versao < 2; i++) await sleep(10);
  assert.equal(m.artefatos.get(p.id, id)!.versao, 2);
  assert.equal(m.artefatos.lista(p.id).length, 1);

  // global: guarda em <dados>/artefatos-globais, nunca na pasta de projeto
  const antes = snapshot(join(dir, "projetos"));
  const gev: any[] = [];
  m.global.subscribe((e) => gev.push(e));
  m.global.send("monta um dashboard dos projetos");
  for (let i = 0; i < 300 && m.global.isBusy; i++) await sleep(10);
  const g = m.global.messages().find((x) => x.artefato);
  assert.ok(g, "mensagem do global com o cartão");
  assert.equal(g!.artefato!.projectId, "$global");
  assert.ok(existsSync(join(dir, "dados", "artefatos-globais", g!.artefato!.id, "index.html")));
  assert.equal(snapshot(join(dir, "projetos")), antes, "nenhum arquivo de projeto mudou");
  assert.match(m.artefatos.conteudo("$global", g!.artefato!.id).html, /Loja da Ana/);
  assert.ok(gev.some((e) => e.type === "artefato" && e.projectId === "$global" && e.seq), "evento no SSE do global");
});

test("contexto do demo: lê nome, bancadas e custo do contexto do chefe", () => {
  const d = dadosDoContexto("Projeto: X (um app).\nBancadas: API (done), Front-end (idle).\nCusto real até agora: US$ 0.25 (API US$ 0.20, Chat US$ 0.05).");
  assert.deepEqual(d, { nome: "X", bancadas: [{ nome: "API", estado: "done" }, { nome: "Front-end", estado: "idle" }], custo: { total: 0.25, parts: [["API", 0.2], ["Chat", 0.05]] } });
});

// ---------------------------------------------------------------- rotas e SSE

test("rotas: lista, detalhe, conteúdo com CSP, exportar como anexo, restaurar, global, 404/405/409 e SSE", async () => {
  const dir = tmp();
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", uiDir: join(dir, "sem-ui"), project: join(dir, "principal"), projectsDir: join(dir, "projetos"), dataDir: join(dir, "dados") });
  const base = `http://127.0.0.1:${srv.port}`;
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, { method, headers: body !== undefined ? { "content-type": "application/json" } : {}, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* html */
    }
    return { status: r.status, json, text, h: r.headers };
  };
  try {
    const p = (await call("POST", "/api/projects", { name: "Rotas", kind: "web" })).json;
    const root = srv.projects.dirOf({ slug: p.slug } as any);
    put(root, "artefatos/tab/index.html", "<!doctype html><body><h1>v1</h1></body>");
    const tool = ferramenta(srv.projects, p.id, "api");
    await tool.run({ caminho: "artefatos/tab/index.html", titulo: "Tabela" }, ctx);
    put(root, "artefatos/tab/index.html", "<!doctype html><body><h1>v2</h1></body>");
    await tool.run({ caminho: "artefatos/tab/index.html", titulo: "Tabela" }, ctx);

    const l = await call("GET", `/api/projects/${p.id}/artefatos`);
    assert.equal(l.status, 200);
    assert.equal(l.json.artefatos[0].versao, 2);
    const det = await call("GET", `/api/projects/${p.id}/artefatos/tab`);
    assert.deepEqual(det.json.versoes.map((v: any) => v.versao), [2, 1]);
    const c = await call("GET", `/api/projects/${p.id}/artefatos/tab/conteudo`);
    assert.equal(c.status, 200);
    assert.match(c.h.get("content-type")!, /^text\/html/);
    assert.equal(c.h.get("content-security-policy"), `${CSP_ARTEFATO}; sandbox allow-scripts`);
    assert.equal(c.h.get("x-content-type-options"), "nosniff");
    assert.equal(c.h.get("x-armes-artefato-versao"), "2");
    assert.match(c.text, /v2/);
    assert.match((await call("GET", `/api/projects/${p.id}/artefatos/tab/conteudo?v=1`)).text, /v1/);
    const ex = await call("GET", `/api/projects/${p.id}/artefatos/tab/exportar?v=1`);
    assert.equal(ex.h.get("content-disposition"), 'attachment; filename="tab-v1.html"');
    const rs = await call("POST", `/api/projects/${p.id}/artefatos/tab/restaurar`, { versao: 1 });
    assert.equal(rs.status, 200);
    assert.equal(rs.json.artefato.versao, 3);
    assert.equal((await call("POST", `/api/projects/${p.id}/artefatos/tab/restaurar`, { versao: 3 })).status, 409);
    assert.equal((await call("POST", `/api/projects/${p.id}/artefatos/tab/restaurar`, { versao: "x" })).status, 400);
    assert.equal((await call("GET", `/api/projects/${p.id}/artefatos/nada`)).status, 404);
    assert.equal((await call("GET", `/api/projects/${p.id}/artefatos/tab/conteudo?v=9`)).status, 404);
    assert.equal((await call("GET", `/api/projects/p-naoexiste/artefatos`)).status, 404);
    assert.equal((await call("GET", `/api/projects/%24global/artefatos`)).status, 404, "o global só pela rota /api/global");
    assert.equal((await call("DELETE", `/api/projects/${p.id}/artefatos/tab`)).status, 405);
    const view = (await call("GET", `/api/projects/${p.id}`)).json;
    assert.equal(view.artefatos[0].id, "tab");

    // global (demo): pedido de painel no chat global
    await call("POST", "/api/global/messages", { text: "me dá um painel" });
    for (let i = 0; i < 300 && srv.projects.global.isBusy; i++) await sleep(10);
    const gl = await call("GET", "/api/global/artefatos");
    assert.equal(gl.json.artefatos.length, 1);
    const gid = gl.json.artefatos[0].id;
    assert.equal((await call("GET", `/api/global/artefatos/${gid}`)).json.projectId, "$global");
    assert.match((await call("GET", `/api/global/artefatos/${gid}/conteudo`)).text, /Painel dos projetos/);
    assert.equal((await call("GET", `/api/global/artefatos/nada/conteudo`)).status, 404);

    // SSE do projeto: os eventos `artefato` ficam no histórico (Last-Event-ID/after)
    const ac = new AbortController();
    const r = await fetch(`${base}/api/projects/${p.id}/events`, { signal: ac.signal });
    const dec = new TextDecoder();
    let buf = "";
    for await (const chunk of r.body as any) {
      buf += dec.decode(chunk, { stream: true });
      if ((buf.match(/"type":"artefato"/g) ?? []).length >= 3) break;
    }
    ac.abort();
    const evs = buf
      .split("\n")
      .filter((x) => x.startsWith("data: "))
      .map((x) => JSON.parse(x.slice(6)))
      .filter((e) => e.type === "artefato");
    assert.deepEqual(evs.map((e) => e.artefato.versao), [1, 2, 3]);
    assert.ok(evs.every((e) => e.projectId === p.id && e.artefato.id === "tab"));
  } finally {
    await srv.close();
  }
});

test("a CSP do protocolo do app (desktop/src/artefatos.cjs) é a mesma do núcleo, e a página principal só enquadra armes-artefato:", () => {
  const cjs = readFileSync(resolve(ROOT, "desktop/src/artefatos.cjs"), "utf8");
  const m = cjs.match(/const CSP = "([^"]+)";/);
  assert.ok(m, "CSP no artefatos.cjs");
  assert.equal(m![1], CSP_ARTEFATO);
  assert.match(cjs, /sandbox allow-scripts/);
  const main = readFileSync(resolve(ROOT, "desktop/src/main.cjs"), "utf8");
  assert.match(main, /frame-src armes-artefato:;/);
  assert.match(main, /artefatos\.PRIVILEGES/);
  assert.ok(!/allow-same-origin/.test(readFileSync(resolve(ROOT, "design/catalogo/components/app/artefato-embed.js"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), "o iframe nunca ganha allow-same-origin");
});
