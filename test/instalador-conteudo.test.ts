/**
 * O que o instalador leva (plano, T7.3). Roda os scripts de verdade (stage-core.mjs e stage-renderer.mjs) numa cópia
 * do repositório em pasta temporária, feita de hardlinks: não gera instalador, não compila, não baixa nada.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const CATALOGO = "design/catalogo";
const PASTAS_DO_NUCLEO = ["agentes", "bancadas", "workflows", "tecnicas"];
/** Nomes que nunca vão: teste, relatório, chave, ambiente, banco, log e pasta de dados. */
const PROIBIDO = /(^|\/)(\.env[^/]*|\.armes|\.git|\.scratch|__pycache__|tests?|relatorios?|[^/]*\.(test|spec)\.[cm]?[jt]sx?|[^/]*\.(db|db-wal|db-shm|sqlite|log|pem|key|p12|pfx)|(config|credentials|secrets)\.json)(\/|$)/i;
const CHAVE = /sk-ant-[\w-]{20}|sk-or-v1-[a-f0-9]{20}|sk-proj-[\w-]{20}|AIza[\w-]{35}|ghp_[A-Za-z0-9]{36}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;

let tmp = "", nucleo = "", tela = "", avisosDaTela = "";

/** Arquivos de uma pasta, relativos, com "/". */
function arquivos(raiz: string, rel = ""): string[] {
  return readdirSync(join(raiz, rel), { withFileTypes: true }).flatMap((e) => {
    const r = posix.join(rel, e.name);
    return e.isDirectory() ? arquivos(raiz, r) : [r];
  });
}
const ler = (rel: string) => readFileSync(join(REPO, rel), "utf8");
const hash = (caminho: string) => createHash("sha256").update(readFileSync(caminho)).digest("hex");

function gravar(caminho: string, texto: string): void {
  mkdirSync(dirname(caminho), { recursive: true });
  writeFileSync(caminho, texto);
}

/** Hardlink em vez de cópia: os scripts só leem, e 46 MB copiados duas vezes deixariam o teste lento. */
function espelhar(de: string, para: string): void {
  mkdirSync(dirname(para), { recursive: true });
  if (statSync(de).isDirectory()) {
    mkdirSync(para, { recursive: true });
    for (const nome of readdirSync(de)) espelhar(join(de, nome), join(para, nome));
    return;
  }
  try { linkSync(de, para); } catch { copyFileSync(de, para); }
}

function rodar(script: string, ...args: string[]) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, `${script}\n${r.stdout}\n${r.stderr}`);
  return r;
}

before(() => {
  tmp = mkdtempSync(join(tmpdir(), "armes-instalador-"));
  const falso = join(tmp, "repo");
  for (const rel of [...PASTAS_DO_NUCLEO, CATALOGO, "armes.config.yaml", "src/providers/pricing.yaml", "desktop/scripts/stage-core.mjs", "desktop/scripts/stage-renderer.mjs"]) {
    espelhar(join(REPO, rel), join(falso, rel));
  }
  // dist/ e node_modules de mentira: o teste não depende de build, e copiar 126 MB de dependências não mostra nada daqui
  gravar(join(falso, "dist/src/server/main.js"), "");
  gravar(join(falso, "dist/src/server/main.js.map"), "");
  gravar(join(falso, "dist/src/server/main.d.ts"), "");
  gravar(join(falso, "package.json"), ler("package.json"));
  gravar(join(falso, "package-lock.json"), JSON.stringify({ packages: { "node_modules/de-producao": {}, "node_modules/de-teste": { dev: true } } }));
  gravar(join(falso, "node_modules/de-producao/index.js"), "");
  gravar(join(falso, "node_modules/de-teste/index.js"), "");

  nucleo = join(tmp, "core");
  rodar(join(falso, "desktop/scripts/stage-core.mjs"), nucleo, "--no-build");
  avisosDaTela = rodar(join(falso, "desktop/scripts/stage-renderer.mjs")).stderr;
  tela = join(falso, "desktop/renderer");
});

after(() => { if (tmp) rmSync(tmp, { recursive: true, force: true }); });

test("as pastas que o núcleo lê vão inteiras, arquivo por arquivo", () => {
  for (const pasta of PASTAS_DO_NUCLEO) {
    const origem = arquivos(join(REPO, pasta)).sort();
    assert.deepEqual(arquivos(join(nucleo, pasta)).sort(), origem, pasta);
    for (const f of origem) assert.equal(statSync(join(nucleo, pasta, f)).size, statSync(join(REPO, pasta, f)).size, `${pasta}/${f}`);
  }
  for (const rel of ["agentes/_chefe/prompt.md", "agentes/skills", "agentes/skills-externas/manifesto.json", "agentes/mcp/catalogo.yaml", "bancadas/ecc/skills", "armes.config.yaml", "src/providers/pricing.yaml", "dist/src/server/main.js"]) {
    assert.ok(existsSync(join(nucleo, rel)), rel);
  }
});

test("todo caminho fixo que src/ resolve a partir da raiz está no pacote", () => {
  const citados = arquivos(join(REPO, "src")).filter((f) => f.endsWith(".ts"))
    .flatMap((f) => [...ler(`src/${f}`).matchAll(/resolve\(ROOT, (?:[^()"]*\?\? )?"([^"]+)"/g)].map((m) => m[1]!))
    // .armes é dado do usuário (no app vai para %APPDATA%); ui-dist é a tela do navegador, e a do desktop é a renderer/
    .filter((c) => !c.startsWith(".armes") && c !== "ui-dist");
  assert.ok(citados.includes("agentes") && citados.includes("bancadas") && citados.includes("tecnicas"), `a busca parou de achar os caminhos: ${citados.join(", ")}`);
  for (const c of citados) assert.ok(existsSync(join(nucleo, c)), c);
});

test("as skills de terceiros chegam com os bytes da origem (ARQUIVOS.sha256)", () => {
  const externas = join(nucleo, "agentes/skills-externas");
  const manifesto = JSON.parse(readFileSync(join(externas, "manifesto.json"), "utf8")) as { repositorios: { pasta: string }[] };
  assert.ok(manifesto.repositorios.length > 0);
  const diferentes: string[] = [];
  for (const { pasta } of manifesto.repositorios) {
    const linhas = readFileSync(join(externas, pasta, "ARQUIVOS.sha256"), "utf8").split("\n").filter(Boolean);
    assert.ok(linhas.length > 0, pasta);
    for (const l of linhas) {
      const f = join(externas, pasta, l.slice(66).trim());
      if (!existsSync(f) || hash(f) !== l.slice(0, 64)) diferentes.push(`${pasta}/${l.slice(66).trim()}`);
    }
  }
  assert.deepEqual(diferentes, []);
});

test("do código só vai o compilado sem mapas nem tipos, e das dependências só as de produção", () => {
  assert.deepEqual(arquivos(join(nucleo, "dist")), ["src/server/main.js"]);
  assert.deepEqual(arquivos(join(nucleo, "node_modules")), ["de-producao/index.js"]);
  assert.deepEqual(readdirSync(nucleo).sort(), ["agentes", "armes.config.yaml", "bancadas", "dist", "node_modules", "package.json", "src", "tecnicas", "workflows"]);
  assert.deepEqual(arquivos(join(nucleo, "src")), ["providers/pricing.yaml"]);
});

test("todo script e folha de estilo de app.html existe e vai junto, e vendor/ vai inteira", () => {
  const app = "components/app/app.html";
  const html = ler(`${CATALOGO}/${app}`).replace(/<!--[\s\S]*?-->/g, "");
  const citados = [...html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
    .map((m) => (m[1] ?? m[2] ?? m[3] ?? "").split(/[?#]/)[0]!)
    .filter((u) => u && !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(u));
  assert.ok(citados.length > 30, `só ${citados.length} citados em app.html`);
  for (const u of [...citados.map((c) => posix.join(posix.dirname(app), c)), app]) {
    assert.ok(existsSync(join(REPO, CATALOGO, u)), `citado e inexistente: ${u}`);
    assert.ok(existsSync(join(tela, u)), `citado e fora do pacote: ${u}`);
  }
  assert.doesNotMatch(avisosDaTela, /referenciado e ausente/);
  assert.deepEqual(arquivos(join(tela, "vendor")).sort(), arquivos(join(REPO, CATALOGO, "vendor")).sort());
});

/** As regras de fora do pack.mjs: ele empacota ao ser importado, então a lista é lida do texto. */
function ignorados(): RegExp[] {
  const lista = /\bignore: (\[.*\]),/.exec(ler("desktop/scripts/pack.mjs"))?.[1];
  assert.ok(lista, "pack.mjs sem a lista ignore");
  return new Function(`return ${lista}`)() as RegExp[];
}

/** O que o packager leva de desktop/. A renderer/ e a fonts/ são geradas: a primeira é conferida no espelho. */
function doDesktop(rel = ""): string[] {
  const fora = ignorados();
  return readdirSync(join(REPO, "desktop", rel), { withFileTypes: true }).flatMap((e) => {
    const r = posix.join(rel, e.name);
    if (r === "renderer" || fora.some((x) => x.test(`/${r}`))) return [];
    return e.isDirectory() ? doDesktop(r) : [r];
  });
}

test("a captura de tela e o resto de desktop/src vão no app", () => {
  const vao = new Set(doDesktop());
  assert.ok(vao.has("src/captura.cjs"));
  for (const f of [...vao].filter((f) => /^src\/.*\.cjs$/.test(f))) {
    for (const m of ler(`desktop/${f}`).matchAll(/require\("(\.\/[^"]+)"\)/g)) assert.ok(vao.has(posix.join("src", m[1]!)), `${f} pede ${m[1]}`);
  }
});

test("um .env esquecido em desktop/ fica fora do app", () => {
  for (const f of ["/.env", "/.env.local"]) assert.ok(ignorados().some((x) => x.test(f)), f);
  assert.ok(!ignorados().some((x) => x.test("/src/main.cjs")));
});

test("nada de teste, relatório, chave, .env ou dado do usuário no pacote", () => {
  const pacote = [
    ...arquivos(nucleo).filter((f) => !f.startsWith("node_modules/")).map((f) => ({ nome: `core/${f}`, caminho: join(nucleo, f) })),
    ...arquivos(tela).map((f) => ({ nome: `renderer/${f}`, caminho: join(tela, f) })),
    ...doDesktop().map((f) => ({ nome: `app/${f}`, caminho: join(REPO, "desktop", f) })),
  ];
  assert.deepEqual(pacote.filter((a) => PROIBIDO.test(a.nome)).map((a) => a.nome), []);
  assert.deepEqual(pacote.filter((a) => CHAVE.test(readFileSync(a.caminho, "latin1"))).map((a) => a.nome), []);
});
