/** Catálogo de skills do chat: guias, ECC e as de terceiros (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T1.8). Sem modelo e sem rede. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { conferir, lerManifesto } from "../scripts/skills-externas.mjs";
import { AVISO_TRADUCAO, catalogoDeSkills, type OpcoesCatalogo } from "../src/conversa/skills.js";
import { ROOT } from "../src/core/config.js";

const EXTERNAS = join(ROOT, "agentes", "skills-externas");
const PASTAS: OpcoesCatalogo["pastas"] = [
  { dir: join(ROOT, "agentes", "skills"), origem: "armes" },
  { dir: join(ROOT, "bancadas", "ecc", "skills"), origem: "ecc" },
];
const doArmes = (para?: OpcoesCatalogo["para"]) => catalogoDeSkills({ pastas: PASTAS, externas: EXTERNAS, ...(para ? { para } : {}) });
const nomes = (c: { indice(): { name: string }[] }) => c.indice().map((s) => s.name);
const original = (...p: string[]) => readFileSync(join(EXTERNAS, ...p), "utf8");

type Skill = { id: string; nome: string; tipo: string; destino: string; entrada: string; especialistas: string[]; paraQue: string; veredito: string; aviso: string };
type Repo = { pasta: string; repo: string; autor: string; commit: string; licenca: string; skills: Skill[] };
const manifestoReal = lerManifesto() as { repositorios: Repo[] };

function pastaTemporaria(t: TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), "armes-skills-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function gravar(caminho: string, dados: string | Buffer): void {
  mkdirSync(dirname(caminho), { recursive: true });
  writeFileSync(caminho, dados);
}
const guia = (nome: string, corpo: string) => `---\nname: ${nome}\ndescription: guia ${nome}\n---\n${corpo}\n`;

/** Um repositório de terceiro com a skill `s`, os arquivos dela e a lista de hashes. */
function externasFalsas(raiz: string, arquivos: Record<string, string | Buffer>, skill: Partial<Skill> = {}): void {
  const linhas = Object.entries(arquivos).map(([f, dados]) => {
    gravar(join(raiz, "repo", f), dados);
    return `${createHash("sha256").update(dados).digest("hex")}  ${f}\n`;
  });
  gravar(join(raiz, "repo", "ARQUIVOS.sha256"), linhas.join(""));
  const s = { id: "s", nome: "s", tipo: "skill", destino: "s", entrada: "s/SKILL.md", especialistas: ["ui"], paraQue: "para testar", veredito: "com aviso", aviso: "AVISO-DO-MANIFESTO", ...skill };
  gravar(join(raiz, "manifesto.json"), JSON.stringify({ repositorios: [{ pasta: "repo", repo: "alguem/repo", autor: "Alguém", commit: "abc123", licenca: "MIT", skills: [s] }] }));
}
const ui = { id: "ui", guias: [] };

// ---------------------------------------------------------------- o que está no repositório

test("as skills de terceiros continuam iguais à origem", () => {
  assert.deepEqual(conferir(), []);
});

test("toda skill de terceiro tem licença, autor e commit, e abre inteira, igual e com os avisos antes", () => {
  const c = doArmes();
  let vistas = 0;
  for (const r of manifestoReal.repositorios)
    for (const s of r.skills) {
      vistas++;
      const info = c.info?.(s.id);
      assert.deepEqual([info?.origem, info?.descricao, info?.licenca, info?.autor, info?.commit], ["externa", s.paraQue, r.licenca, r.autor, r.commit], s.id);
      const texto = c.carregar(s.id);
      const fim = s.tipo === "biblioteca" ? texto.length : texto.length - original(r.pasta, s.entrada).length;
      if (s.tipo !== "biblioteca") assert.equal(texto.slice(fim), original(r.pasta, s.entrada), s.id);
      const antes = texto.slice(0, fim);
      assert.ok(antes.includes(AVISO_TRADUCAO), s.id);
      assert.ok(antes.includes(s.aviso), s.id);
    }
  assert.ok(vistas >= 40, `só ${vistas}`);
});

test("índice por agente: explorador não vê nem abre skill de ui; o Chefe vê só as dele", () => {
  const explorador = doArmes({ id: "explorador", guias: ["guia-hardware"] });
  assert.deepEqual(nomes(explorador), ["guia-hardware"]);
  assert.throws(() => explorador.carregar("hallmark"), /não é sua.*ui, revisor-ui/);
  assert.throws(() => explorador.carregar("guia-animacao"), /não está nos seus guias/);
  assert.equal(explorador.info?.("hallmark"), undefined);

  const chefe = doArmes("chefe");
  const externas = nomes(chefe).filter((n) => chefe.info?.(n)?.origem === "externa");
  const doChefe = manifestoReal.repositorios.flatMap((r) => r.skills).filter((s) => s.especialistas.includes("chefe")).map((s) => s.id);
  assert.ok(doChefe.length > 0);
  assert.deepEqual(externas, doChefe);
  for (const origem of ["armes", "ecc"]) assert.ok(nomes(chefe).some((n) => chefe.info?.(n)?.origem === origem), origem);
  assert.match(chefe.carregar("guia-animacao"), /Guia de animação/);
  assert.throws(() => chefe.carregar("hallmark"), /não é sua/);

  const animacao = doArmes({ id: "animacao", guias: [] });
  assert.ok(nomes(animacao).includes("emil-animate"));
  assert.ok(!nomes(animacao).includes("animate-video"));
});

test("arquivo de apoio abre pelo nome que a lista dá", () => {
  const c = doArmes({ id: "animacao", guias: [] });
  const arquivos = c.info?.("emil-animate")?.arquivos ?? [];
  assert.deepEqual(arquivos, ["RECIPES.md"]);
  assert.ok(c.carregar("emil-animate").includes("- RECIPES.md"));
  assert.ok(c.carregar("emil-animate", "RECIPES.md").endsWith(original("emilkowalski-skills", "animate", "RECIPES.md")));
  assert.ok(c.carregar("emil-animate", "SKILL.md").endsWith(original("emilkowalski-skills", "animate", "SKILL.md")));
});

test("as duas skills de nome animate abrem cada uma a sua, e o nome da origem é explicado", () => {
  const c = doArmes();
  assert.ok(c.carregar("animate-video").endsWith(original("cth9191-animate", "animate", "SKILL.md")));
  assert.ok(c.carregar("emil-animate").endsWith(original("emilkowalski-skills", "animate", "SKILL.md")));
  assert.throws(() => c.carregar("animate"), /não existe; .*animate-video ou emil-animate/);
  assert.throws(() => doArmes({ id: "ui", guias: [] }).carregar("animate"), (e: Error) => /emil-animate/.test(e.message) && !/animate-video/.test(e.message));
});

test("biblioteca sem arquivo devolve a lista; roteiro de agente abre como guia; skill enorme lista por pasta", () => {
  const c = doArmes();
  const marcas = c.carregar("marcas-design-md");
  assert.ok(marcas.includes("- airbnb/"));
  const primeiro = c.info?.("marcas-design-md")?.arquivos[0] ?? "";
  assert.ok(c.carregar("marcas-design-md", primeiro).endsWith(original("awesome-design-md", "design-md", primeiro)));

  assert.deepEqual(c.info?.("impeccable-motion-reviewer")?.arquivos, []);
  assert.match(c.carregar("impeccable-motion-reviewer"), /roteiro de um agente de outro app/);
  // a pasta é dividida com outro roteiro, que tem o seu próprio nome
  assert.throws(() => c.carregar("impeccable-motion-reviewer", "impeccable-finish-reviewer.md"), /não está na lista/);

  assert.ok((c.info?.("design-taste-frontend")?.arquivos.length ?? 0) > 1000);
  const entrada = c.carregar("design-taste-frontend");
  assert.ok(entrada.length < 20_000, `${entrada.length} caracteres`);
  assert.match(entrada, /- references\/ \(\d+ arquivos\)/);
  const pasta = c.carregar("design-taste-frontend", "references/");
  const umDela = /^- (references\/.+\.md)$/m.exec(pasta)?.[1] ?? "";
  assert.ok(c.carregar("design-taste-frontend", umDela).endsWith(original("taste-skill", "taste-skill", umDela)));
});

// ---------------------------------------------------------------- falhas

test("caminho com ../, absoluto ou fora da lista é recusado, mesmo quando o arquivo existe", (t) => {
  const raiz = pastaTemporaria(t);
  externasFalsas(raiz, { LICENSE: "MIT", "s/SKILL.md": "entrada", "s/ref/a.md": "a", "s/ref/b.md": "b" });
  gravar(join(raiz, "repo", "s", "intruso.md"), "não veio da origem");
  const c = catalogoDeSkills({ pastas: [], externas: raiz, para: ui });
  for (const f of ["../LICENSE", "ref/../../LICENSE", "..\\LICENSE", "/etc/passwd", "C:\\Windows\\win.ini", ".."]) assert.throws(() => c.carregar("s", f), /recusado/, f);
  for (const f of ["LICENSE", "intruso.md", "s/ref/a.md", "ref/c.md", "ref/a.md#2", "ref/a.md#0"]) assert.throws(() => c.carregar("s", f), /não está na lista|não há o/, f);
  assert.throws(() => c.carregar("s", "a.md"), /Com esse nome há: ref\/a\.md/);
  for (const f of ["ref/a.md", "./ref/a.md", "ref\\a.md", " ref/a.md "]) assert.ok(c.carregar("s", f).endsWith(":\n\na"), f);
  for (const f of ["", " ", "./"]) assert.ok(c.carregar("s", f).endsWith("entrada"), JSON.stringify(f));
});

test("hash diferente recusa só aquele arquivo, com o motivo; arquivo que sumiu também", (t) => {
  const raiz = pastaTemporaria(t);
  externasFalsas(raiz, { "s/SKILL.md": "entrada", "s/a.md": "a", "s/b.md": "b", "s/c.md": "c" });
  writeFileSync(join(raiz, "repo", "s", "a.md"), "mexeram aqui");
  rmSync(join(raiz, "repo", "s", "c.md"));
  const c = catalogoDeSkills({ pastas: [], externas: raiz });
  assert.throws(() => c.carregar("s", "a.md"), (e: Error) => /conteúdo mudou/.test(e.message) && !e.message.includes("mexeram"));
  assert.throws(() => c.carregar("s", "c.md"), /não abriu/);
  assert.ok(c.carregar("s").endsWith("entrada"));
  assert.ok(c.carregar("s", "b.md").endsWith("b"));
});

test("texto sai byte a byte: CRLF, BOM, espaço no fim e comentário; o aviso vem em todo arquivo", (t) => {
  const raiz = pastaTemporaria(t);
  const cru = "\uFEFF---\r\nname: s\r\nhooks: x\r\n---\r\n<!-- fica -->\r\nça  \r\n\r\n\r\n\r\n";
  externasFalsas(raiz, { "s/SKILL.md": cru, "s/a.md": cru, "s/vazio.md": "" });
  const c = catalogoDeSkills({ pastas: [], externas: raiz, para: ui });
  for (const f of [undefined, "a.md"]) assert.ok(c.carregar("s", f).endsWith(`:\n\n${cru}`));
  for (const f of [undefined, "a.md", "vazio.md"]) {
    const texto = c.carregar("s", f);
    assert.ok(texto.indexOf(AVISO_TRADUCAO) >= 0 && texto.indexOf(AVISO_TRADUCAO) < texto.indexOf("AVISO-DO-MANIFESTO"));
    assert.ok(texto.indexOf("AVISO-DO-MANIFESTO") < texto.indexOf("Texto original"));
  }
});

test("arquivo acima do pedaço vem em pedaços que somam o original", (t) => {
  const raiz = pastaTemporaria(t);
  const linhas = Array.from({ length: 9000 }, (_, i) => `linha ${i} com acentuação`).join("\n");
  const umaLinhaSo = "x" + "😀".repeat(120_000);
  externasFalsas(raiz, { "s/SKILL.md": "entrada", "s/linhas.txt": linhas, "s/min.js": umaLinhaSo, "s/exato.txt": "y".repeat(45_000) });
  const c = catalogoDeSkills({ pastas: [], externas: raiz });
  for (const [f, inteiro] of [["linhas.txt", linhas], ["min.js", umaLinhaSo]]) {
    let junto = "";
    let proximo: string | undefined = f;
    for (let voltas = 0; proximo; voltas++) {
      assert.ok(voltas < 10);
      const texto = c.carregar("s", proximo);
      const pedaco = texto.slice(texto.indexOf("sem alteração:\n\n") + "sem alteração:\n\n".length);
      assert.ok(pedaco.length <= 45_000 && pedaco.isWellFormed());
      assert.ok(texto.includes("AVISO-DO-MANIFESTO"));
      junto += pedaco;
      proximo = /`arquivo`: (\S+#\d+)/.exec(texto)?.[1];
    }
    assert.equal(junto === inteiro, true, f);
    assert.throws(() => c.carregar("s", `${f}#99`), /não há o 99/);
  }
  assert.ok(!c.carregar("s", "exato.txt").includes("Arquivo grande"));
});

test("imagem e binário são recusados com o caminho; svg é texto", (t) => {
  const raiz = pastaTemporaria(t);
  externasFalsas(raiz, { "s/SKILL.md": "entrada", "s/tela.PNG": Buffer.from([0x89, 0x50]), "s/fonte.woff2": Buffer.from([1, 0, 2]), "s/latin.txt": Buffer.from([0x63, 0xe7]), "s/i.svg": "<svg/>" });
  const c = catalogoDeSkills({ pastas: [], externas: raiz });
  assert.throws(() => c.carregar("s", "tela.PNG"), (e: Error) => /imagem/.test(e.message) && e.message.includes(join(raiz, "repo", "s", "tela.PNG")));
  for (const f of ["fonte.woff2", "latin.txt"]) assert.throws(() => c.carregar("s", f), /não é texto/, f);
  assert.ok(c.carregar("s", "i.svg").endsWith("<svg/>"));
});

test("nome igual em várias origens: vence usuário, depois Armes, depois a de terceiro, e o log diz uma vez", (t) => {
  const log = t.mock.method(console, "error", () => {});
  const raiz = pastaTemporaria(t);
  externasFalsas(join(raiz, "ext"), { "tripla/SKILL.md": "de terceiro" }, { id: "tripla", destino: "tripla", entrada: "tripla/SKILL.md" });
  gravar(join(raiz, "armes", "tripla.md"), guia("tripla", "do armes"));
  gravar(join(raiz, "usuario", "tripla.md"), guia("tripla", "do usuario"));
  const armes = { dir: join(raiz, "armes"), origem: "armes" as const };
  const usuario = { dir: join(raiz, "usuario"), origem: "usuario" as const };
  const abrir = (pastas: OpcoesCatalogo["pastas"], para?: OpcoesCatalogo["para"]) => catalogoDeSkills({ pastas, externas: join(raiz, "ext"), ...(para ? { para } : {}) });

  assert.match(abrir([armes, usuario]).carregar("tripla"), /do usuario/);
  assert.match(abrir([armes]).carregar("tripla"), /do armes/);
  assert.match(abrir([]).carregar("tripla"), /de terceiro/);
  assert.deepEqual(nomes(abrir([armes, usuario])), ["tripla"]);
  // quem via a de terceiro continua com uma skill desse nome: a que vale
  assert.match(abrir([armes, usuario], ui).carregar("tripla"), /do usuario/);
  assert.deepEqual(nomes(abrir([armes, usuario], { id: "explorador", guias: [] })), []);

  const linhas = log.mock.calls.map((c) => String(c.arguments[0]));
  assert.equal(linhas.filter((l) => /tripla \(do usuário, do Armes, de terceiros\): vale a do usuário/.test(l)).length, 1, linhas.join("\n"));
  assert.equal(linhas.filter((l) => /tripla \(do Armes, de terceiros\): vale a do Armes/.test(l)).length, 1, linhas.join("\n"));
});

test("pasta sem manifesto, pasta que não existe, manifesto estragado ou incompleto: o resto continua", (t) => {
  const log = t.mock.method(console, "error", () => {});
  const raiz = pastaTemporaria(t);
  gravar(join(raiz, "g", "bom.md"), guia("bom", "corpo"));
  const pastas: OpcoesCatalogo["pastas"] = [{ dir: join(raiz, "g"), origem: "armes" }, { dir: join(raiz, "nao-existe"), origem: "usuario" }];
  mkdirSync(join(raiz, "vazia"));
  for (const externas of [undefined, join(raiz, "vazia"), join(raiz, "nao-existe")]) assert.deepEqual(nomes(catalogoDeSkills({ pastas, ...(externas ? { externas } : {}) })), ["bom"]);
  assert.equal(log.mock.callCount(), 0);

  for (const [i, ruim] of ["{ quebrado", "null", "[]", '{"repositorios":{}}', '{"repositorios":[null]}'].entries()) {
    gravar(join(raiz, `ruim${i}`, "manifesto.json"), ruim);
    assert.deepEqual(nomes(catalogoDeSkills({ pastas, externas: join(raiz, `ruim${i}`) })), ["bom"], ruim);
  }
  externasFalsas(join(raiz, "sem-aviso"), { "s/SKILL.md": "x" }, { aviso: "" });
  assert.deepEqual(nomes(catalogoDeSkills({ pastas, externas: join(raiz, "sem-aviso") })), ["bom"]);
  assert.ok(log.mock.calls.some((c) => /skill de terceiros s \(repo\) ficou de fora/.test(String(c.arguments[0]))));
});

test("sem a lista de hashes, a skill não abre e diz por quê", (t) => {
  const raiz = pastaTemporaria(t);
  externasFalsas(raiz, { "s/SKILL.md": "entrada" });
  rmSync(join(raiz, "repo", "ARQUIVOS.sha256"));
  const c = catalogoDeSkills({ pastas: [], externas: raiz });
  assert.throws(() => c.carregar("s"), /falta .*ARQUIVOS\.sha256/);
  assert.deepEqual(c.info?.("s")?.arquivos, []);
});

test("nome desconhecido, vazio ou de protótipo é recusado; guia não tem arquivo de apoio", () => {
  const c = doArmes();
  for (const n of ["", "nada", "__proto__", "constructor", "../guia-animacao"]) assert.throws(() => c.carregar(n), /não existe/, n);
  assert.throws(() => c.carregar("guia-animacao", "x.md"), /um arquivo só/);
  assert.equal(c.carregar("guia-animacao", ""), c.carregar("guia-animacao"));
});

test("manifesto e índice ficam em memória até a data do arquivo mudar", (t) => {
  const raiz = pastaTemporaria(t);
  externasFalsas(raiz, { "s/SKILL.md": "entrada" }, { paraQue: "antes!" });
  const g = join(raiz, "g", "um.md");
  gravar(g, guia("um", "corpo antes!"));
  const m = join(raiz, "manifesto.json");
  const abrir = () => catalogoDeSkills({ pastas: [{ dir: join(raiz, "g"), origem: "usuario" }], externas: raiz });
  assert.equal(abrir().info?.("s")?.descricao, "antes!");
  assert.match(abrir().carregar("um"), /corpo antes!/);

  // mesmo tamanho e mesma data: se relesse, veria a mudança
  const trocar = (f: string, data: Date) => {
    writeFileSync(f, readFileSync(f, "utf8").replace("antes!", "depois"));
    utimesSync(f, data, data);
  };
  const fixa = new Date("2026-01-01T00:00:00Z");
  for (const f of [m, g]) utimesSync(f, fixa, fixa);
  abrir().carregar("um");
  for (const f of [m, g]) trocar(f, fixa);
  assert.equal(statSync(m).mtimeMs, fixa.getTime());
  assert.equal(abrir().info?.("s")?.descricao, "antes!");
  assert.match(abrir().carregar("um"), /corpo antes!/);

  const nova = new Date("2026-01-02T00:00:00Z");
  for (const f of [m, g]) utimesSync(f, nova, nova);
  assert.equal(abrir().info?.("s")?.descricao, "depois");
  assert.match(abrir().carregar("um"), /corpo depois/);
  gravar(join(raiz, "g", "dois.md"), guia("dois", "novo"));
  assert.ok(nomes(abrir()).includes("dois"));
});

test("guia do Armes pode ter 250 linhas, endereço e npx; o do usuário continua filtrado", () => {
  const raiz = mkdtempSync(join(tmpdir(), "guias-"));
  try {
    const corpo = `---\nname: longo\ndescription: um guia\n---\n${Array.from({ length: 250 }, (_, i) => `- regra ${i}`).join("\n")}\nVeja https://playwright.dev e rode \`npx -y playwright install\`.\n`;
    for (const p of ["armes", "usuario"]) { mkdirSync(join(raiz, p)); writeFileSync(join(raiz, p, "longo.md"), corpo); }
    assert.match(catalogoDeSkills({ pastas: [{ dir: join(raiz, "armes"), origem: "armes" }] }).carregar("longo"), /regra 249\nVeja https:\/\/playwright\.dev/);
    assert.throws(() => catalogoDeSkills({ pastas: [{ dir: join(raiz, "usuario"), origem: "usuario" }] }).carregar("longo"), /recusado/);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});
