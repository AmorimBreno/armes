/** read_file, grep e glob do chat e as descrições das ferramentas (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T1.3). Sem modelo. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, truncateSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import type { Tool } from "@earendil-works/pi-ai";
import type { ToolOutput } from "../src/agent/loop.js";
import { AuditLog } from "../src/agent/permissions.js";
import { Workspace } from "../src/agent/tools.js";
import { comQuebraDoArquivo, ferramentasDeArquivo } from "../src/conversa/ferramentas/arquivos.js";
import * as descricoes from "../src/conversa/ferramentas/descricoes.js";
import type { CtxFerramenta } from "../src/conversa/tipos.js";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

/** pasta de projeto com os arquivos dados; `usar` chama a ferramenta pelo nome */
function projeto(t: TestContext, arquivos: Record<string, string | Buffer>, o: { prazoMs?: number; ctx?: Partial<CtxFerramenta> } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "armes-arquivos-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const gravar = (rel: string, c: string | Buffer) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), c);
  };
  for (const [rel, c] of Object.entries(arquivos)) gravar(rel, c);
  const audit = new AuditLog();
  t.after(() => audit.close());
  const lidos: { path: string; de: number; ate: number }[] = [];
  const caixa = ferramentasDeArquivo((x) => lidos.push(x), o.prazoMs ? { prazoMs: o.prazoMs } : {});
  const ctx: CtxFerramenta = { dir, ws: new Workspace(dir, { audit }), quem: "chefe", modo: "default", dominios: new Set(), veImagem: true, ...o.ctx };
  const bruto = (nome: string, args: Record<string, unknown>) => caixa.find((f) => f.tool.name === nome)!.run(args, ctx);
  const usar = async (nome: string, args: Record<string, unknown>): Promise<string> => {
    const r = await bruto(nome, args);
    return typeof r === "string" ? r : r.text;
  };
  return { dir, gravar, usar, bruto, lidos, audit };
}
/** as linhas do resultado, sem os avisos entre colchetes */
const linhas = (r: string) => r.split("\n").filter((l) => l && !l.startsWith("["));

// ---------------------------------------------------------------- caminhos e segredos

test("as três recusam o que sai da pasta: ../, caminho absoluto e link", async (t) => {
  const p = projeto(t, { "a.txt": "oi" });
  const fora = mkdtempSync(join(tmpdir(), "armes-fora-"));
  t.after(() => rmSync(fora, { recursive: true, force: true }));
  writeFileSync(join(fora, "x.txt"), "SEGREDO_DE_FORA");
  // junção: o link de pasta que o Windows deixa criar sem ser administrador
  symlinkSync(fora, join(p.dir, "atalho"), "junction");
  for (const path of ["../x.txt", join(fora, "x.txt"), "atalho/x.txt", "atalho", "a.txt\0.png"]) {
    for (const [nome, args] of [["read_file", {}], ["grep", { pattern: "." }], ["glob", { pattern: "*" }]] as const) {
      const r = await p.usar(nome, { ...args, path });
      assert.match(r, /^erro: bloqueado pela política \(/, `${nome} ${path}: ${r}`);
      assert.doesNotMatch(r, /SEGREDO_DE_FORA/);
    }
  }
  // andando pela raiz, o link também não é seguido
  assert.match(await p.usar("grep", { pattern: "SEGREDO_DE_FORA" }), /^nada encontrado/);
  assert.deepEqual(linhas(await p.usar("glob", { pattern: "**/*" })), ["a.txt"]);
  assert.match(await p.usar("glob", { pattern: "../*" }), /^erro: .*\.\./);
  // caminho absoluto que está dentro da pasta vale
  assert.equal(await p.usar("read_file", { path: join(p.dir, "a.txt") }), "1\toi");
});

test("segredo não abre nem aparece em busca; .env.example abre", async (t) => {
  const p = projeto(t, { ".env": "CHAVE=valor-secreto", "sub/.env.local": "CHAVE=valor-secreto", "certs/a.pem": "CHAVE valor-secreto", ".env.example": "CHAVE=", ".armes/estado.json": "CHAVE", "src/a.ts": "const CHAVE = 1;" });
  for (const path of [".env", "sub/.env.local", ".ENV", "./sub/../.env", ".env::$DATA", "certs/a.pem", ".armes/estado.json"]) {
    const r = await p.usar("read_file", { path });
    assert.match(r, /^erro: /, path);
    assert.doesNotMatch(r, /valor-secreto/, path);
  }
  assert.match(await p.usar("read_file", { path: ".env" }), /arquivo de segredo.*\.env\.example/);
  assert.equal(await p.usar("read_file", { path: ".env.example" }), "1\tCHAVE=");
  for (const modo of ["arquivos", "linhas", "contagem"]) {
    const r = await p.usar("grep", { pattern: "CHAVE", modo });
    assert.match(r, /src\/a\.ts/);
    assert.match(r, /\.env\.example/);
    assert.doesNotMatch(r, /valor-secreto|\.env\.local|a\.pem|\.armes/);
  }
  assert.match(await p.usar("grep", { pattern: "CHAVE", path: ".env" }), /^erro: .*segredo/);
  // o glob não mostra o nome, mas conta: senão o modelo acha que o .env não existe e grava outro por cima
  const g = await p.usar("glob", { pattern: "**/.env*" });
  assert.deepEqual(linhas(g), [".env.example"]);
  assert.match(g, /3 arquivo\(s\) de segredo/);
  assert.ok(p.audit.all().some((e) => e.tool === "read_file" && e.action === "deny" && /segredo/.test(e.reason)), "a recusa fica na auditoria");
  assert.ok(p.audit.all().some((e) => e.tool === "grep" && e.action === "allow"));
});

test("outro nome para o .env também é recusado: link e nome curto do Windows", async (t) => {
  const p = projeto(t, { ".env": "CHAVE=valor-secreto", "chaves/.ssh/config": "valor-secreto" });
  symlinkSync(join(p.dir, "chaves", ".ssh"), join(p.dir, "inocente"), "junction");
  assert.match(await p.usar("read_file", { path: "inocente/config" }), /^erro: .*segredo/);
  if (process.platform !== "win32") return;
  const curto = spawnSync("cmd", ["/d", "/c", "for %I in (.env) do @echo %~nxsI"], { cwd: p.dir, encoding: "utf8" }).stdout.trim();
  if (!curto || curto.toLowerCase() === ".env") return t.diagnostic("este disco não gera nomes curtos");
  assert.match(await p.usar("read_file", { path: curto }), /^erro: .*segredo/, curto);
});

// ---------------------------------------------------------------- read_file

test("read_file: numera, pagina e diz de onde continuar", async (t) => {
  const p = projeto(t, { "grande.txt": Array.from({ length: 4500 }, (_, i) => `linha ${i + 1}`).join("\n") + "\n" });
  const a = await p.usar("read_file", { path: "grande.txt" });
  assert.equal(linhas(a).length, 2000);
  assert.ok(a.startsWith("1\tlinha 1\n2\tlinha 2\n"));
  assert.match(a, /\[linhas 1 a 2\.000 de 4\.500; para continuar, offset: 2001\]$/);
  const b = await p.usar("read_file", { path: "grande.txt", offset: "4499", limit: 50 });
  assert.deepEqual(linhas(b), ["4499\tlinha 4499", "4500\tlinha 4500"]);
  assert.match(b, /\[fim do arquivo, 4\.500 linhas\]$/);
  assert.equal(linhas(await p.usar("read_file", { path: "grande.txt", limit: 99_999 })).length, 2000, "o teto vale mesmo pedindo mais");
  assert.deepEqual(linhas(await p.usar("read_file", { path: "grande.txt", offset: -5, limit: 1 })), ["1\tlinha 1"]);
  assert.match(await p.usar("read_file", { path: "grande.txt", offset: 4501 }), /^erro: grande\.txt tem 4\.500 linha\(s\); offset 4\.501 passa do fim/);
  assert.match(await p.usar("read_file", { path: "grande.txt", offset: "meio" }), /^erro: offset e limit/);
  assert.deepEqual(p.lidos, [{ path: "grande.txt", de: 1, ate: 2000 }, { path: "grande.txt", de: 4499, ate: 4500 }, { path: "grande.txt", de: 1, ate: 2000 }, { path: "grande.txt", de: 1, ate: 1 }], "o que deu erro não conta como lido");
});

test("read_file: linha única gigante, e 50 mil caracteres antes de 2.000 linhas", async (t) => {
  const p = projeto(t, { "min.js": "x".repeat(300_000), "largo.txt": Array.from({ length: 100 }, () => "y".repeat(1_000)).join("\n") });
  const a = await p.usar("read_file", { path: "min.js" });
  assert.ok(a.length < 50_300, String(a.length));
  assert.match(a, /\[a linha 1 tem 300\.000 caracteres e foi cortada; .*grep/);
  const b = await p.usar("read_file", { path: "largo.txt" });
  assert.ok(b.length < 50_300);
  const { ate } = p.lidos.at(-1)!;
  assert.ok(ate > 40 && ate < 50, String(ate));
  assert.match(b, new RegExp(`offset: ${ate + 1}\\]$`));
  assert.ok((await p.usar("read_file", { path: "largo.txt", offset: ate + 1 })).startsWith(`${ate + 1}\ty`), "nenhuma linha se perde entre uma página e outra");
});

test("read_file: vazio, CRLF, UTF-16, acento, pasta e arquivo que não existe", async (t) => {
  const p = projeto(t, {
    "vazio.txt": "", "crlf.txt": "um\r\ndois\r\n", "ps.txt": Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("olá\r\n", "utf16le")]), "docs/relatório.md": "ação",
    ["docs/relação.md".normalize("NFD")]: "do Mac", "so-quebra.txt": "\n",
  });
  assert.equal(await p.usar("read_file", { path: "vazio.txt" }), "vazio.txt: arquivo vazio");
  const crlf = await p.usar("read_file", { path: "crlf.txt" });
  assert.deepEqual(linhas(crlf), ["1\tum", "2\tdois"]);
  assert.match(crlf, /CRLF/);
  assert.deepEqual(linhas(await p.usar("read_file", { path: "ps.txt" })), ["1\tolá"]);
  assert.equal(await p.usar("read_file", { path: "docs/relatório.md" }), "1\tação");
  assert.equal(await p.usar("read_file", { path: "docs/relação.md" }), "1\tdo Mac", "nome decomposto no disco, composto no pedido");
  assert.equal(await p.usar("read_file", { path: "so-quebra.txt" }), "1\t");
  assert.match(await p.usar("read_file", { path: "docs" }), /^erro: docs é uma pasta/);
  assert.match(await p.usar("read_file", { path: "nada.ts" }), /^erro: não existe: nada\.ts/);
  assert.match(await p.usar("read_file", {}), /^erro: read_file precisa de path/);
});

test("read_file: imagem de qualquer pasta abre; falsa, grande e binário são recusados com o tamanho", async (t) => {
  const p = projeto(t, { "public/logo.png": PNG, "public/sem-extensao": PNG, "public/falsa.png": "não sou imagem", "dados.bin": Buffer.from([1, 0, 2, 0]), "public/grande.png": PNG, "enorme.log": "a" });
  truncateSync(join(p.dir, "public/grande.png"), 6 * 1024 * 1024);
  truncateSync(join(p.dir, "enorme.log"), 21 * 1024 * 1024);
  for (const path of ["public/logo.png", "public/sem-extensao"]) {
    const r = (await p.bruto("read_file", { path })) as ToolOutput;
    assert.deepEqual(r.images, [{ type: "image", data: PNG.toString("base64"), mimeType: "image/png" }]);
  }
  assert.match(await p.usar("read_file", { path: "public/falsa.png" }), /^erro: public\/falsa\.png não é uma imagem válida/);
  assert.match(await p.usar("read_file", { path: "public/grande.png" }), /^erro: .*6,0 MB.*até 5 MB/);
  assert.match(await p.usar("read_file", { path: "dados.bin" }), /^erro: .*binário \(4 bytes\)/);
  assert.match(await p.usar("read_file", { path: "enorme.log" }), /^erro: .*(binário|demais)/);
  const cego = projeto(t, { "a.png": PNG }, { ctx: { veImagem: false } });
  const r = await cego.bruto("read_file", { path: "a.png" });
  assert.ok(typeof r === "string" && /não vê imagens/.test(r));
});

// ---------------------------------------------------------------- glob

test("glob: do mais recente ao mais antigo, pulando o que o git ignora", async (t) => {
  const p = projeto(t, {
    ".gitignore": "# gerados\n*.log\n/saida\ntmp/\ncobertura/**\n!cobertura/fica.ts\n",
    "src/a.ts": "", "src/sub/b.ts": "", "src/sub/c.tsx": "", "src/saida/d.ts": "", "saida/e.ts": "", "tmp/f.ts": "", "src/tmp/g.ts": "", "erros.log": "", "cobertura/h.ts": "", "cobertura/fica.ts": "",
    "node_modules/x/i.ts": "", "dist/j.ts": "", ".git/k.ts": "", ".armes/l.ts": "",
  });
  ["src/a.ts", "src/sub/b.ts", "src/saida/d.ts", "cobertura/fica.ts"].forEach((f, i) => utimesSync(join(p.dir, f), 1000 + i, 1000 + i));
  assert.deepEqual(linhas(await p.usar("glob", { pattern: "**/*.ts" })), ["cobertura/fica.ts", "src/saida/d.ts", "src/sub/b.ts", "src/a.ts"]);
  const so = async (args: Record<string, unknown>) => linhas(await p.usar("glob", args)).sort();
  assert.deepEqual(await so({ pattern: "*.{ts,tsx}", path: "src" }), ["src/a.ts", "src/saida/d.ts", "src/sub/b.ts", "src/sub/c.tsx"], "sem barra vale em qualquer pasta");
  assert.deepEqual(await so({ pattern: "src/*.ts" }), ["src/a.ts"], "* não atravessa a barra");
  assert.deepEqual(await so({ pattern: "src\\sub\\[bc].ts*" }), ["src/sub/b.ts", "src/sub/c.tsx"], "barra do Windows e conjunto");
  assert.deepEqual(await so({ pattern: "./src/**/?.tsx" }), ["src/sub/c.tsx"]);
  assert.deepEqual(await so({ pattern: "**/*.ts", path: "node_modules/x" }), ["node_modules/x/i.ts"], "pasta ignorada pedida pelo nome é olhada");
  assert.match(await p.usar("glob", { pattern: "*.py" }), /^nenhum arquivo casa com `\*\.py` em todo o projeto: \d+ olhado\(s\)/);
  assert.match(await p.usar("glob", { pattern: "*", path: "src/a.ts" }), /^erro: src\/a\.ts é um arquivo/);
  assert.match(await p.usar("glob", { pattern: "*", path: "nada" }), /^erro: não existe/);
});

test("glob: no máximo 200, com o total; padrão feito para travar não trava", async (t) => {
  const p = projeto(t, Object.fromEntries(Array.from({ length: 230 }, (_, i) => [`m/f${i}.txt`, ""])));
  const r = await p.usar("glob", { pattern: "m/*" });
  assert.equal(linhas(r).length, 200);
  assert.match(r, /\[mostrando 200 de 230/);
  p.gravar(`${"a".repeat(120)}.x`, "");
  p.gravar(".gitignore", `${"*a".repeat(40)}b\n`);
  const t0 = Date.now();
  assert.match(await p.usar("glob", { pattern: `${"*a".repeat(40)}b` }), /^nenhum arquivo/);
  assert.ok(Date.now() - t0 < 5_000);
});

test("comQuebraDoArquivo: o trecho de mais de uma linha ganha a quebra do arquivo, e só quando precisa", (t) => {
  const p = projeto(t, { "crlf.txt": "um\r\ndois\r\ntrês\r\n", "lf.txt": "um\ndois\n", "misto.txt": "um\ndois\r\ntrês\r\n" });
  const acerta = (path: string, old: string, novo: string) => {
    const r = comQuebraDoArquivo(p.dir, { path, old, new: novo, replace_all: true });
    assert.deepEqual([r.path, r.replace_all], [path, true]);
    return [r.old, r.new];
  };
  assert.deepEqual(acerta("crlf.txt", "um\ndois", "um\r\n1\ndois"), ["um\r\ndois", "um\r\n1\r\ndois"], "nem o que já veio certo dobra");
  assert.deepEqual(acerta("crlf.txt", "dois", "2\n2"), ["dois", "2\r\n2"], "só o que entra tem mais de uma linha");
  assert.deepEqual(acerta("lf.txt", "um\ndois", "a\nb"), ["um\ndois", "a\nb"]);
  assert.deepEqual(acerta("misto.txt", "um\ndois", "a\nb"), ["um\ndois", "a\nb"], "existe como veio");
  assert.deepEqual(acerta("misto.txt", "dois\ntrês", "a\nb"), ["dois\r\ntrês", "a\r\nb"]);
  assert.deepEqual(acerta("misto.txt", "nada\naqui", "a\nb"), ["nada\naqui", "a\nb"]);
  assert.deepEqual(acerta("nao-existe.txt", "a\nb", "c"), ["a\nb", "c"]);
  assert.deepEqual(acerta("../fora.txt", "a\nb", "c"), ["a\nb", "c"]);
});

// ---------------------------------------------------------------- grep

test("grep: os três modos, contexto, filtro por nome e CRLF", async (t) => {
  const p = projeto(t, { "src/a.ts": "um\nalvo 1\ntrês\nquatro\ncinco\nseis\nalvo 2\n", "src/b.css": "alvo\r\n", "README.md": "ALVO\n", "node_modules/x.js": "alvo", "dist/y.js": "alvo", "bin.dat": Buffer.from("alvo\0") });
  assert.deepEqual(linhas(await p.usar("grep", { pattern: "alvo" })), ["src/a.ts", "src/b.css"]);
  assert.equal(await p.usar("grep", { pattern: "alvo", modo: "contagem" }), "src/a.ts: 2\nsrc/b.css: 1\n[total: 3 linhas em 2 arquivo(s)]");
  assert.equal(await p.usar("grep", { pattern: "alvo", modo: "linhas", glob: "*.ts" }), "src/a.ts\n2:alvo 1\n7:alvo 2");
  assert.equal(await p.usar("grep", { pattern: "alvo", modo: "linhas", glob: "*.ts", contexto: 1 }), "src/a.ts\n1-um\n2:alvo 1\n3-três\n--\n6-seis\n7:alvo 2");
  assert.equal(await p.usar("grep", { pattern: "alvo", modo: "linhas", path: "src/a.ts", contexto: 3 }), "src/a.ts\n1-um\n2:alvo 1\n3-três\n4-quatro\n5-cinco\n6-seis\n7:alvo 2", "contextos que se tocam não repetem linha");
  assert.deepEqual(linhas(await p.usar("grep", { pattern: "alvo$" })), ["src/b.css"], "o \\r não atrapalha o fim da linha");
  assert.deepEqual(linhas(await p.usar("grep", { pattern: "(?i)^alvo$" })), ["README.md", "src/b.css"]);
  assert.deepEqual(linhas(await p.usar("grep", { pattern: "alvo", glob: "src/**/*.css", path: "src" })), ["src/b.css"], "o filtro vale a partir da raiz ou de path");
  assert.match(await p.usar("grep", { pattern: "alvo", path: "bin.dat" }), /^erro: .*binário/);
});

test("grep sem resultado diz onde procurou; regex inválida volta explicada", async (t) => {
  const p = projeto(t, { "src/a.ts": "x", "src/b.ts": "y", "c.md": "z" });
  assert.match(await p.usar("grep", { pattern: "nada", path: "src", glob: "*.ts" }), /^nada encontrado para \/nada\/ em src\/, só \*\.ts: 2 arquivo\(s\) procurado\(s\), sem contar node_modules/);
  assert.match(await p.usar("grep", { pattern: "x\\ny" }), /linha por linha/);
  assert.match(await p.usar("grep", { pattern: "foo(" }), /^erro: expressão regular inválida \(.*\)\. Para procurar o próprio sinal/);
  assert.match(await p.usar("grep", {}), /^erro: grep precisa de pattern/);
  assert.match(await p.usar("grep", { pattern: "x", modo: "tudo" }), /^erro: modo é/);
  assert.match(await p.usar("grep", { pattern: "x", path: "sumiu" }), /^erro: não existe: sumiu/);
});

test("grep: 200 resultados com o total, linha comprida em trecho, arquivo grande avisado", async (t) => {
  const p = projeto(t, { "a.txt": "alvo\n".repeat(350), "min.js": `${"z".repeat(5_000)}agulha${"z".repeat(5_000)}`, "denso.txt": `${"w".repeat(290)}\n`.repeat(400) });
  const r = await p.usar("grep", { pattern: "alvo", modo: "linhas" });
  assert.equal(linhas(r).length, 201, "200 linhas e o nome do arquivo");
  assert.match(r, /\[cortado: são 350 linhas em 1 arquivo\(s\)/);
  const m = await p.usar("grep", { pattern: "agulha", modo: "linhas" });
  assert.ok(m.length < 400 && /1:…z+agulhaz+…$/.test(m), m);
  const d = await p.usar("grep", { pattern: "^w", modo: "linhas", contexto: 10 });
  assert.ok(d.length < 50_400 && /\[cortado/.test(d), String(d.length));
  p.gravar("enorme.txt", "alvo".padEnd(2 * 1024 * 1024 + 1));
  assert.match(await p.usar("grep", { pattern: "agulha" }), /\[1 arquivo\(s\) acima de 2 MB não foram lidos\]/);
  assert.match(await p.usar("grep", { pattern: "alvo", path: "enorme.txt" }), /^erro: .*até 2 MB/);
});

test("grep: regex com retrocesso catastrófico não trava o app e o que já foi achado volta", async (t) => {
  const p = projeto(t, { "a.txt": "aaa", "b.txt": `${"a".repeat(60)}!` }, { prazoMs: 1_500 });
  let batidas = 0;
  const relogio = setInterval(() => batidas++, 50);
  t.after(() => clearInterval(relogio));
  const r = await p.usar("grep", { pattern: "^(a+)+$" });
  assert.equal(linhas(r)[0], "a.txt");
  assert.match(r, /\[tempo esgotado \(1,5 s\) em b\.txt/);
  assert.ok(batidas >= 5, `o resto do app parou: ${batidas} batidas`);
  assert.match(await p.usar("grep", { pattern: "^(a+)+$", path: "b.txt" }), /^erro: nada achado até agora; tempo esgotado/);
});

test("grep: Parar interrompe a busca", async (t) => {
  const ctrl = new AbortController();
  const p = projeto(t, { "b.txt": `${"a".repeat(60)}!` }, { prazoMs: 15_000, ctx: { signal: ctrl.signal } });
  const t0 = Date.now();
  setTimeout(() => ctrl.abort(), 300);
  assert.equal(await p.usar("grep", { pattern: "^(a+)+$" }), "erro: interrompido");
  assert.ok(Date.now() - t0 < 10_000);
});

// ---------------------------------------------------------------- descrições

test("descrições: nomes combinados, esquema que Gemini e Claude aceitam, enum sem lista vazia", () => {
  const esp = [{ id: "explorador", nome: "Explorador", quandoUsar: "para achar código" }];
  const todas: Tool[] = Object.values(descricoes).map((d) => (typeof d === "function" ? (d as (x: unknown[]) => Tool)([]) : d));
  assert.deepEqual(
    todas.map((x) => x.name).sort(),
    ["analisar_imagem", "analisar_site", "bash", "capturar_tela", "contrato", "decidir_achado", "delegar", "edit_file", "entregar", "glob", "grep", "list_dir", "lista_de_itens", "pedir_mcp", "perguntar", "processo", "propor_plano", "read_file", "relatar_revisao", "responder_revisao", "tarefas", "usar_skill", "web_buscar", "web_ler", "write_file"],
  );
  const conferir = (e: Record<string, any>, onde: string) => {
    for (const k of Object.keys(e)) assert.ok(["type", "description", "properties", "required", "items", "enum", "minItems", "maxItems"].includes(k), `${onde}: ${k}`);
    if (e.enum) assert.ok(e.enum.length, `${onde}: enum vazio`);
    for (const r of e.required ?? []) assert.ok(r in e.properties, `${onde}: ${r} é obrigatório e não existe`);
    if (e.type === "array") assert.ok(e.items, `${onde}: lista sem items`);
    if (e.items) conferir(e.items, `${onde}[]`);
    for (const [k, v] of Object.entries(e.properties ?? {})) conferir(v as Record<string, any>, `${onde}.${k}`);
  };
  for (const x of todas) {
    assert.ok(x.description.length > 20, x.name);
    assert.equal((x.parameters as { type?: string }).type, "object");
    conferir(x.parameters as Record<string, any>, x.name);
  }
  const delegar = descricoes.TOOL_DELEGAR(esp);
  assert.match(delegar.description, /- explorador \(Explorador\): para achar código/);
  assert.deepEqual((delegar.parameters as Record<string, any>).properties.agente.enum, ["explorador"]);
  for (const c of ["grava_em", "fora_do_escopo"]) assert.ok(c in (delegar.parameters as Record<string, any>).properties);
  assert.deepEqual((descricoes.TOOL_PEDIR_MCP([{ id: "context7", nome: "Context7", descricao: "documentação" }]).parameters as Record<string, any>).properties.servidor.enum, ["context7"]);
  assert.match(descricoes.TOOL_USAR_SKILL([{ name: "guia-x", description: "quando x" }]).description, /- guia-x: quando x/);
});
