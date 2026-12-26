import assert from "node:assert/strict";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/agent/permissions.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { ARTEFATO_ID, ARTEFATO_LIMITES, CSP_ARTEFATO, empacotar, extrairArtefatos, semArtefatoAoVivo, validarCaminho } from "../src/projects/artefatos.js";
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
    assert.match(await tool.run({ caminho: "artefatos/vendas/index.html", titulo: "Vendas" }, ctx), /^erro: .*arquivado/);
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

// ---------------------------------------------------------------- páginas do designer (quadros, links e fontes)

const desescapar = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const quadros = (html: string) => [...html.matchAll(/<iframe data-armes-pagina="([^"]*)" srcdoc="([^"]*)"/g)].map((m) => ({ nome: m[1], doc: desescapar(m[2]) }));
const temLinks = (html: string) => html.includes('createElement("armes-pagina")');

test("empacotar: iframe de página da mesma pasta vira srcdoc, com o CSS, o JS e as imagens dela; o resto fica de fora com aviso", () => {
  const d = tmp();
  put(d, "a.css", 'body{background:url("fundo.png")}');
  put(d, "fundo.png", Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  put(d, "conteudo.js", 'window.conteudo = { t: "aspas \\" e \'simples\' & </script>" };');
  put(d, "a.html", `<!doctype html><title>A</title><link rel="stylesheet" href="a.css"><p title='x'>1 &lt; 2 &amp;amp; "3"</p><script src="conteudo.js"></script>`);
  put(d, "b.html", '<iframe src="a.html"></iframe><iframe src="index.html"></iframe><p>B</p>');
  put(d, "sub/c.html", "<p>C</p>");
  const r = empacotar(
    d,
    `<!doctype html><h1>Três</h1><iframe src="a.html" title="Direção A"></iframe><iframe title='1 > 0' src='./b.html?estado=vazio'></iframe>
<iframe src="index.html"></iframe><iframe src="sub/c.html"></iframe><iframe src="../fora.html"></iframe><iframe src="nao-existe.html"></iframe><iframe src="https://exemplo.com/x.html"></iframe>
<!-- <iframe src="a.html"></iframe> --><iframe srcdoc="<p>meu</p>" src="a.html"></iframe><script>const t = '<iframe src="a.html"></iframe>';</script>`,
    { arquivo: "index.html" },
  );
  const q = quadros(r.html.replace(` title='1 > 0'`, ""));
  assert.deepEqual(q.map((x) => x.nome), ["a.html", "b.html"], "só os dois da mesma pasta, fora de comentário e de script");
  const dentro = empacotar(d, readFileSync(join(d, "a.html"), "utf8"), { arquivo: "a.html", dentro: true }).html;
  assert.equal(q[0].doc, dentro, "o srcdoc, sem o escape, é a página empacotada do mesmo jeito");
  assert.match(q[0].doc, /url\("data:image\/png;base64,iVBORw==?"\)/);
  assert.match(q[0].doc, /<script>window\.conteudo = \{ t: "aspas \\" e 'simples' & <\\\/script>" \};<\/script>/);
  assert.match(r.html, /<iframe data-armes-pagina="a\.html" srcdoc="[^"]*" title="Direção A"><\/iframe>/, "os outros atributos ficam");
  assert.match(q[1].doc, /<iframe src="a\.html"><\/iframe><iframe src="index\.html"><\/iframe><p>B<\/p>/, "um nível só: quadro dentro de quadro não entra, então não há ciclo");
  assert.match(r.html, /<!-- <iframe src="a\.html"><\/iframe> -->/);
  assert.match(r.html, /<iframe srcdoc="<p>meu<\/p>" src="a\.html">/);
  const av = r.avisos.join("\n");
  for (const re of [/é a própria página: index\.html/, /só página \.html da mesma pasta: sub\/c\.html/, /só página \.html da mesma pasta: \.\.\/fora\.html/, /não embutida.*nao-existe\.html/, /externas bloqueadas.*exemplo\.com\/x\.html/, /b\.html: quadro \(iframe\) não embutido, já está dentro de outro quadro: a\.html/, /sem o que vem depois de "\?" ou "#": \.\/b\.html\?estado=vazio/]) assert.match(av, re);
  // três quadros que cabem um a um e não cabem juntos
  put(d, "grande.html", "x".repeat(800_000));
  assert.throws(() => empacotar(d, '<iframe src="grande.html"></iframe>'.repeat(3)), (e: any) => e.status === 413 && /quadros/.test(e.message));
});

test("empacotar: link para outra página local ganha o tratamento do clique; página sem link nem quadro sai como antes", () => {
  const d = tmp();
  put(d, "a.html", "<p>A</p>");
  for (const h of ['<a href="a.html">A</a>', "<a href='./a.html#x'>A</a>", "<script>document.body.innerHTML = '<a href=\"tela.html\">T</a>'</script>", '<iframe src="a.html"></iframe>']) assert.ok(temLinks(empacotar(d, h).html), h);
  for (const h of ['<a href="#fim">Fim</a>', '<a href="https://exemplo.com/a.html">fora</a>', "<p>a.html</p>"]) assert.equal(empacotar(d, h).html, h);
  assert.ok(temLinks(empacotar(d, "<p>A</p>", { dentro: true }).html), "dentro de um srcdoc até #ancora navegaria: sempre entra");
  const js = /<script>([\s\S]*)<\/script>$/.exec(empacotar(d, '<a href="a.html">A</a>').html)![1];
  assert.doesNotThrow(() => new Function(js), "o script embutido é JavaScript válido");
  assert.ok(!js.includes("</script"));
});

test("empacotar: fonte local do CSS vira data:, da pasta do artefato ou de artefatos/fontes/, e nada mais sai da pasta", () => {
  const root = tmp(), d = join(root, "artefatos", "direcoes"), woff = Buffer.from("wOF2prova");
  put(root, "artefatos/fontes/public.woff2", woff);
  put(root, "artefatos/fontes/segredo.txt", "segredo");
  put(root, "artefatos/outra/x.woff2", woff);
  put(root, "artefatos/direcoes/fontes/local.woff2", woff);
  put(root, "artefatos/direcoes/css/base.css", '@font-face{font-family:L;src:url("../fontes/local.woff2") format("woff2")}');
  put(root, "artefatos/direcoes/a.css", '@import "css/base.css";@font-face{font-family:P;src:url(../fontes/public.woff2) format("woff2")}');
  const uri = `url\\("data:font/woff2;base64,${woff.toString("base64")}"\\) format\\("woff2"\\)`;
  const r = empacotar(d, '<link rel="stylesheet" href="a.css">');
  assert.match(r.html, new RegExp(`font-family:L;src:${uri}`), "relativo é ao CSS que cita, não à página");
  assert.match(r.html, new RegExp(`font-family:P;src:${uri}`), "a pasta de fontes é dividida entre as pastas de artefatos/");
  assert.deepEqual(r.avisos, []);
  for (const ref of ["../fontes/segredo.txt", "../outra/x.woff2", "../../artefatos/fontes/public.woff2", "../fontes/../outra/x.woff2", "../fontes/..\\..\\x.woff2"]) {
    const f = empacotar(d, `<style>@font-face{src:url("${ref}")}</style>`);
    assert.ok(!f.html.includes("data:") && f.avisos.some((a) => /não embutida/.test(a)), ref);
  }
  const solta = tmp();
  put(solta, "fontes/public.woff2", woff);
  assert.ok(!empacotar(join(solta, "x"), '<style>a{src:url("../fontes/public.woff2")}</style>').html.includes("data:"), "só vale dentro de artefatos/ (o chat global não tem essa pasta)");
  put(root, "artefatos/fontes/enorme.woff2", Buffer.alloc(ARTEFATO_LIMITES.bytes + 1));
  assert.throws(() => empacotar(d, '<style>a{src:url("../fontes/enorme.woff2")}</style>'), (e: any) => e.status === 413);
});

test("abrir página pelo caminho: id próprio por arquivo, título da página, conteúdo igual não cria versão, e a ferramenta segue como era", async () => {
  const { m } = setup();
  const p = m.create({ name: "Direções", kind: "web" });
  const root = m.dirOf({ slug: p.slug } as any);
  const abrir = (c: string) => m.artefatos.registrarPagina(p.id, `artefatos/${c}`);
  const id = (c: string) => abrir(c).id;
  const ev: any[] = [];
  m.subscribe(p.id, (e) => ev.push(e));
  put(root, "artefatos/direcoes/index.html", '<!doctype html><!-- <title>não</title> --><title>\n Três  direções &amp; uma &#233;poca </title><iframe src="a.html"></iframe>');
  put(root, "artefatos/direcoes/a.html", "<svg><title>ícone</title></svg><p>A</p>");
  put(root, "artefatos/direcoes/b.html", `<title>${"b".repeat(200)}</title>`);
  const i1 = abrir("direcoes/index.html");
  assert.deepEqual([i1.id, i1.titulo, i1.versao, i1.projectId, i1.origem], ["direcoes", "Três direções & uma época", 1, p.id, "arquivo"]);
  const a1 = abrir("direcoes/a.html");
  assert.deepEqual([a1.id, a1.titulo, a1.versao], ["direcoes-a", "a.html", 1], "sem <title> (o do SVG não conta) vale o nome do arquivo");
  const b1 = abrir("direcoes/b.html");
  assert.deepEqual([b1.id, b1.titulo.length, b1.versao], ["direcoes-b", ARTEFATO_LIMITES.titulo, 1]);
  // de novo, sem mudança: o mesmo artefato, sem versão nem evento
  const antes = ev.filter((e) => e.type === "artefato").length;
  assert.equal(antes, 3);
  assert.deepEqual([abrir("direcoes/index.html"), abrir("direcoes/a.html")], [i1, a1]);
  assert.equal(ev.filter((e) => e.type === "artefato").length, antes);
  // a página de dentro mudou: versão nova dela e da que a embute
  put(root, "artefatos/direcoes/a.html", "<title>Tampa</title><p>A2</p>");
  assert.deepEqual([abrir("direcoes/a.html").versao, abrir("direcoes/a.html").titulo, abrir("direcoes/index.html").versao, abrir("direcoes/b.html").versao], [2, "Tampa", 2, 1]);

  // ids que bateriam com os de outra pasta ou de outro arquivo
  put(root, "artefatos/telas-lista/index.html", "<p>pasta</p>");
  put(root, "artefatos/telas/lista.html", "<p>arquivo</p>");
  assert.match(id("telas/lista.html"), /^telas-lista-[0-9a-f]{8}$/, "a pasta telas-lista já existe, mesmo sem ter sido aberta");
  assert.equal(id("telas-lista/index.html"), "telas-lista");
  put(root, "artefatos/telas/a-b.html", "<p>1</p>");
  put(root, "artefatos/telas/a_b.html", "<p>2</p>");
  put(root, `artefatos/telas/${"n".repeat(80)}.html`, "<p>3</p>");
  put(root, "artefatos/telas/日本.html", "<p>4</p>");
  const ids = ["telas/a-b.html", "telas/a_b.html", `telas/${"n".repeat(80)}.html`, "telas/日本.html", "telas/lista.html"].map(id);
  assert.equal(new Set([...ids, "telas"]).size, 6, ids.join(" "));
  for (const x of ids) assert.match(x, ARTEFATO_ID);
  assert.deepEqual(["telas/a-b.html", "telas/a_b.html"].map(id), ids.slice(0, 2), "o id não muda quando se abre de novo");
  // a pasta chega depois da página: o id é da pasta, e a página leva as versões dela para outro
  put(root, "artefatos/direcoes-a/index.html", "<p>pasta nova</p>");
  const tool = ferramenta(m, p.id, "api");
  assert.match(await tool.run({ caminho: "artefatos/direcoes-a/index.html", titulo: "Pasta nova" }, ctx), /^ok: .*id direcoes-a, versão 1/);
  const mudou = abrir("direcoes/a.html");
  assert.match(mudou.id, /^direcoes-a-[0-9a-f]{8}$/);
  assert.deepEqual([mudou.versao, m.artefatos.versoes(p.id, mudou.id).length, m.artefatos.versoes(p.id, "direcoes-a").length], [2, 2, 1]);

  // apresentar_artefato: o id continua sendo o da pasta, e chamar de novo cria versão mesmo com conteúdo igual
  put(root, "artefatos/painel/outra.html", "<title>Da página</title><p>x</p>");
  assert.match(await tool.run({ caminho: "artefatos/painel/outra.html", titulo: "Da bancada" }, ctx), /id painel, versão 1/);
  assert.match(await tool.run({ caminho: "artefatos/painel/outra.html", titulo: "Da bancada" }, ctx), /id painel, versão 2/);
  assert.equal(id("painel/outra.html"), "painel-outra");
  // o que um agente apresentou guarda o título e a autoria quando a pessoa abre o arquivo mudado
  put(root, "artefatos/vendas/index.html", "<title>Da página</title><p>1</p>");
  await tool.run({ caminho: "artefatos/vendas/index.html", titulo: "Vendas" }, ctx);
  assert.equal(abrir("vendas/index.html").versao, 1);
  put(root, "artefatos/vendas/index.html", "<title>Da página</title><p>2</p>");
  const v = abrir("vendas/index.html");
  assert.deepEqual([v.titulo, v.versao, v.origem, v.benchId], ["Vendas", 2, "api-1", "api"]);
});

// ---------------------------------------------------------------- tentativas de furar (as de rede e armazenamento, no Electron: desktop/tools/smoke.mjs --artefatos)

test("furar: caminho com .., absoluto, codificado, fluxo NTFS, junção e link físico não leem nada de fora, nem pela rota nem por quadro, script, CSS ou imagem", () => {
  const { m, dir } = setup();
  const p = m.create({ name: "Furar", kind: "web" });
  const root = m.dirOf({ slug: p.slug } as any), d = join(root, "artefatos", "x"), fora = join(dir, "fora");
  const SEGREDO = "SEGREDO-DE-FORA", b64 = Buffer.from(SEGREDO).toString("base64");
  for (const n of ["s.html", "s.js", "s.css", "s.png", "s.woff2"]) {
    put(fora, n, SEGREDO);
    put(root, n, SEGREDO);
    put(root, `artefatos/y/${n}`, SEGREDO);
  }
  put(root, "artefatos/x/ok.html", "<p>ok</p>");
  symlinkSync(fora, join(d, "junta"), "junction");
  symlinkSync(fora, join(root, "artefatos", "fontes"), "junction");
  symlinkSync(fora, join(root, "artefatos", "z"), "junction");
  for (const n of ["html", "js", "css", "png", "woff2"]) linkSync(join(fora, `s.${n}`), join(d, `duro.${n}`));

  for (const c of ["artefatos/x/duro.html", "artefatos/z/s.html", "artefatos/x/junta/s.html", "artefatos/x/../y/s.html", "artefatos\\x\\..\\..\\s.html", "artefatos/x/..%2f..%2fs.html", "artefatos/x/%2e%2e/s.html", join(fora, "s.html"), `file:///${fora}/s.html`, "\\\\servidor\\pasta\\s.html", "//servidor/pasta/s.html", "artefatos/x/ok.html::$DATA", "artefatos/x/ok.html\0.html", "artefatos/x", "artefatos//x/./nada.html"])
    assert.throws(() => m.artefatos.registrarPagina(p.id, c), (e: any) => e instanceof ProjectFileError && [400, 403, 404, 415].includes(e.status), c);
  assert.equal(m.artefatos.lista(p.id).length, 0, "nada recusado ficou registrado");

  const bases = ["../../s", "../y/s", "junta/s", "duro", "../fontes/s", "..%2f..%2fs", "%2e%2e/%2e%2e/s", "..\\..\\s", "ok.html/../../../s", "&#46;&#46;/&#46;&#46;/s", `${fora.replace(/\\/g, "/")}/s`, `file:///${fora.replace(/\\/g, "/")}/s`, `file:${fora.replace(/\\/g, "/")}/s`, "//servidor/pasta/s", "\\\\servidor\\pasta\\s"];
  const refs = (b: string) => `<iframe src="${b}.html"></iframe><script src="${b}.js"></script><link rel="stylesheet" href="${b}.css"><link rel="icon" href="${b}.png"><img src="${b}.png"><style>@import "${b}.css";@font-face{src:url("${b}.woff2")}</style><p style="background:url('${b}.png')"></p>`;
  for (const b of bases) {
    // direto na página e dentro da página de um quadro
    put(root, "artefatos/x/dentro.html", refs(b));
    const r = empacotar(d, refs(b) + '<iframe src="dentro.html"></iframe>', { arquivo: "index.html" });
    assert.ok(!r.html.includes(SEGREDO) && !r.html.includes(b64), b);
    assert.deepEqual(quadros(r.html).map((x) => x.nome), ["dentro.html"], b);
    assert.ok(r.avisos.length >= 2, `${b}: a recusa vira aviso`);
  }
});

test("empacotar: iframe com o src sem aspas é embutido como o que tem; src dentro de outro atributo não conta", () => {
  const d = tmp(); put(d, "a.html", "<p>A</p>");
  const nomes = (h: string) => quadros(empacotar(d, h).html).map((q) => q.nome);
  for (const h of ["<iframe src=a.html></iframe>", "<iframe SRC = a.html title=x></iframe>", "<iframe src='a.html'></iframe>"]) assert.deepEqual(nomes(h), ["a.html"], h);
  for (const h of ['<iframe title="veja src=a.html"></iframe>', "<iframe data-src=a.html></iframe>", "<iframe srcdoc=x src=a.html></iframe>"]) {
    const r = empacotar(d, h).html; assert.ok(r.includes(h), h); assert.doesNotMatch(r, /data-armes-pagina/);
  }
  assert.match(empacotar(d, "<iframe loading=lazy src=a.html title=x></iframe>").html, /<iframe loading=lazy data-armes-pagina="a\.html" srcdoc="[^"]*" title=x>/);
});

test("furar: a página embutida não escapa do srcdoc, nem pelo texto nem pelo nome do arquivo", () => {
  const d = tmp();
  put(d, "a.html", `"></iframe><script>FUGA()</script><img onerror='FUGA()'>&quot;&gt;<iframe srcdoc="x">$& $1 $\``);
  put(d, "o'b & c.html", "<p>x</p>");
  const r = empacotar(d, `<iframe src="a.html"></iframe><iframe src="o'b%20&%20c.html"></iframe><p>fim</p>`).html;
  const [a, b] = quadros(r);
  assert.ok(a.doc.startsWith(readFileSync(join(d, "a.html"), "utf8")), "o conteúdo volta inteiro ao desfazer o escape, sem $& nem $1 trocados");
  assert.equal(b.nome, "o&#39;b &amp; c.html");
  const casca = r.replace(/ srcdoc="[^"]*"/g, "");
  assert.ok(casca.startsWith('<iframe data-armes-pagina="a.html"></iframe><iframe data-armes-pagina="o&#39;b &amp; c.html"></iframe><p>fim</p><script>'));
  assert.ok(!casca.includes("FUGA"));
});

test("furar: página enorme ou malfeita de propósito é recusada depressa (413), sem travar o núcleo nem deixar registro", () => {
  const { m } = setup();
  const p = m.create({ name: "Enorme", kind: "web" });
  const root = m.dirOf({ slug: p.slug } as any);
  put(root, "artefatos/x/g.png", Buffer.alloc(1_500_000, 1));
  put(root, "artefatos/x/g.js", "x".repeat(1_500_000));
  put(root, "artefatos/x/g.css", "x".repeat(1_500_000));
  put(root, "artefatos/x/g.html", "x".repeat(1_500_000));
  const lento = "<iframe ".repeat(250_000);
  // sem o limite por citação, 3000 vezes o mesmo arquivo eram gigabytes na memória; sem o prazo, "lento" levava minutos com o núcleo parado
  for (const [nome, html] of Object.entries({ imagens: '<img src="g.png">'.repeat(3000), scripts: '<script src="g.js"></script>'.repeat(3000), estilos: '<link rel="stylesheet" href="g.css">'.repeat(3000), quadros: '<iframe src="g.html"></iframe>'.repeat(3000), bibliotecas: '<script src="armes:lib/graficos.js"></script>'.repeat(30_000), importados: `<style>${'@import "g.css";'.repeat(3000)}</style>`, lento, titulo: "<title".repeat(300_000) })) {
    put(root, `artefatos/x/${nome}.html`, html);
    const t0 = Date.now();
    assert.throws(() => m.artefatos.registrarPagina(p.id, `artefatos/x/${nome}.html`), (e: any) => e.status === 413, nome);
    assert.ok(Date.now() - t0 < ARTEFATO_LIMITES.prazoMs + 3000, `${nome}: ${Date.now() - t0} ms`);
  }
  assert.equal(m.artefatos.lista(p.id).length, 0);
  // no limite do tamanho, mas bem formada, abre
  put(root, "artefatos/x/cheia.html", `<title>Cheia</title>${"<p class='a'>texto</p>".repeat(80_000)}`);
  assert.equal(m.artefatos.registrarPagina(p.id, "artefatos/x/cheia.html").titulo, "Cheia");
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

    // abrir uma página pelo caminho (o que a tela faz ao clicar num arquivo de artefatos/ no chat)
    assert.ok((await call("GET", "/api/versao")).json.recursos.includes("artefato-arquivo"));
    put(root, "artefatos/direcoes/a.html", "<!doctype html><title>Direção A</title><h1>A</h1>");
    const abrir = (caminho: unknown, pid = p.id) => call("POST", `/api/projects/${pid}/artefatos`, { caminho });
    const pg = await abrir("artefatos/direcoes/a.html");
    assert.equal(pg.status, 200);
    assert.deepEqual([pg.json.id, pg.json.projectId, pg.json.titulo, pg.json.versao], ["direcoes-a", p.id, "Direção A", 1]);
    assert.equal((await abrir("artefatos/direcoes/a.html")).json.versao, 1);
    assert.match((await call("GET", `/api/projects/${p.id}/artefatos/direcoes-a/conteudo`)).text, /<h1>A<\/h1>/);
    put(root, "artefatos/direcoes/grande.html", "x".repeat(ARTEFATO_LIMITES.bytes + 1));
    put(root, "src/x.html", "<p>x</p>");
    for (const [caminho, status] of [["artefatos/direcoes/nada.html", 404], ["artefatos/direcoes/../../src/x.html", 403], ["src/x.html", 403], [join(root, "artefatos/direcoes/a.html"), 403], ["artefatos/direcoes/a.css", 415], ["artefatos/Direcoes/a.html", 400], ["artefatos/direcoes/grande.html", 413], ["", 400], [undefined, 400], [7, 400]] as const) {
      const r = await abrir(caminho);
      assert.deepEqual([r.status, typeof r.json.error], [status, "string"], String(caminho));
    }
    assert.equal((await abrir("artefatos/direcoes/a.html", "p-naoexiste")).status, 404);
    assert.equal((await call("POST", "/api/global/artefatos", { caminho: "artefatos/direcoes/a.html" })).status, 405, "só em projeto");
  } finally {
    await srv.close();
  }
});

test("abrir no navegador: a política vem antes de tudo na cópia, também em página sem <head>, com <header> ou com <head> num comentário", () => {
  const { comPolitica } = createRequire(import.meta.url)("../desktop/src/artefatos.cjs") as { comPolitica(html: string): string };
  const metas = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP_ARTEFATO}">`;
  for (const resto of ["<html><head><title>t</title></head>", "<title>t</title><script>1</script><header>topo</header>", '<!-- <head> --><title>"<head>"</title><script>1</script>'])
    assert.equal(comPolitica(`<!DOCTYPE html>${resto}`), `<!DOCTYPE html>${metas}${resto}`);
  // antes do doctype só espaço de HTML: um texto ou um comentário que fecha cedo abriria o corpo, e ali a <meta> não vale
  for (const antes of ["<!-- oi -->", "<!--><script>1</script>", "\u00a0", "<script>1</script>"])
    assert.equal(comPolitica(`${antes}<!doctype html><p>x`), `<!doctype html>${metas}${antes}<!doctype html><p>x`);
  assert.equal(comPolitica("<p>x"), `${metas}<p>x`);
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
  // o WebRTC, que a CSP não cobre: o preload vale nos quadros e sai antes de montar a ponte do app (a prova de verdade é a do smoke.mjs)
  assert.match(main, /nodeIntegrationInSubFrames: true/);
  const preload = readFileSync(resolve(ROOT, "desktop/src/preload.cjs"), "utf8");
  const quadro = preload.indexOf("if (!process.isMainFrame) {"), sai = preload.indexOf("return;", quadro), ponte = preload.indexOf("exposeInMainWorld(");
  assert.ok(quadro > 0 && quadro < sai && sai < ponte, "a ponte do app não pode aparecer num quadro");
  assert.match(cjs, /"Connection-Allowlist": CONEXOES/);
  assert.match(cjs, /const CONEXOES = "\(response-origin\)"/);
  assert.ok(!/allow-same-origin/.test(readFileSync(resolve(ROOT, "design/catalogo/components/app/artefato-embed.js"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), "o iframe nunca ganha allow-same-origin");
});
