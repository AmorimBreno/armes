import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

const mapa = readFileSync("design/catalogo/components/app/material-map.js", "utf8");
const win: any = {};
const ctx: any = { URL, window: win, document: { currentScript: { src: "file:///x/components/app/file-icons.js" } } };
runInNewContext(mapa, ctx);
runInNewContext(readFileSync("design/catalogo/components/app/file-icons.js", "utf8"), ctx);
const FI = win.FileIcons;

test("arquivos: nome exato, extensão mais longa e padrão", () => {
  const icone = (p: string) => FI.kind(p).icone;
  assert.equal(icone("README.md"), "readme");
  assert.equal(icone("docs/guia.md"), "markdown");
  assert.equal(icone("a/b/app.js"), "javascript");
  assert.equal(icone("main.ts"), "typescript");
  assert.equal(icone("server.py"), "python");
  assert.equal(icone("package.json"), "nodejs");
  assert.equal(icone("Dockerfile"), "docker");
  assert.equal(icone("x.test.ts"), "test-ts");
  assert.equal(icone("Pasta\sub\MAIN.JAVA"), "java");
  assert.equal(icone("semextensao.xyz"), "file");
});

test("pastas: nome conhecido e padrão, fechada e aberta", () => {
  assert.deepEqual({ ...FI.folderKind("src") }, { fechada: "folder-src", aberta: "folder-src-open" });
  assert.deepEqual({ ...FI.folderKind("pasta-qualquer") }, { fechada: "folder", aberta: "folder-open" });
});

test("o <img> é seguro, aponta para o vendor e todo ícone do mapa existe em disco", () => {
  const s: string = FI.html('x"><script>.js', 18);
  assert.doesNotMatch(s, /<script/i);
  assert.match(s, /^<img /);
  assert.match(s, /vendor\/material-icons\/icons\//);
  const m = win.MaterialMap;
  const ids = new Set<string>([...Object.values(m.fileExtensions), ...Object.values(m.fileNames), ...Object.values(m.folderNames), ...Object.values(m.folderNamesOpen), m.file, m.folder, m.folderOpen] as string[]);
  const faltando = [...ids].filter((id) => !existsSync(`design/catalogo/vendor/material-icons/icons/${m.arquivos[id] || id}.svg`));
  assert.deepEqual(faltando, []);
  assert.ok(existsSync("design/catalogo/vendor/material-icons/LICENSE"));
});
