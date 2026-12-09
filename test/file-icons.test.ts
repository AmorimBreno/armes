import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

const win: any = {};
runInNewContext(readFileSync("design/catalogo/components/app/file-icons.js", "utf8"), { window: win });
const FI = win.FileIcons;

test("ícones por tipo: extensão, nomes especiais e padrão", () => {
  const casos: [string, string][] = [
    ["README.md", "Leia-me"], ["docs/guia.md", "Markdown"], ["a/b/app.js", "JavaScript"], ["x.mjs", "JavaScript"],
    ["main.ts", "TypeScript"], ["App.tsx", "TypeScript"], ["server.py", "Python"], ["config.yaml", "YAML"],
    ["package.json", "Dependências do Node"], ["data.json", "JSON"], ["Dockerfile", "Docker"], [".gitignore", "Git"],
    ["schema.sql", "SQL"], ["run.sh", "Script de shell"], ["x.desconhecido", "Arquivo"], ["semextensao", "Arquivo"],
    ["Pasta\sub\Main.JAVA", "Java"], ["esquema.kicad_sch", "Projeto de placa"],
  ];
  for (const [caminho, rotulo] of casos) assert.equal(FI.kind(caminho).rotulo, rotulo, caminho);
});

test("o SVG é seguro e usa só tokens de cor", () => {
  const s: string = FI.html('x"><script>.js', 18);
  assert.doesNotMatch(s, /<script/i);
  assert.match(s, /^<svg /);
  assert.match(s, /var\(--a-yellow\)/);
  assert.doesNotMatch(s, /fill="#(?!000")/);
});
