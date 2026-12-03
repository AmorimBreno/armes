import { readFileSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
const fail = (m) => { console.log(m); process.exit(1); };
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
if (pkg.type !== "module") fail('package.json sem "type": "module"');
const js = [];
(function walk(d) { for (const f of readdirSync(d)) { if (f === "node_modules") continue; const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.(js|mjs)$/.test(f) && js.push(p); } })(".");
if (js.length < 4) fail("arquivos .js faltando (não apague nem renomeie os módulos)");
for (const f of js) {
  const t = readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
  if (/\brequire\s*\(/.test(t)) fail(f + ": ainda usa require");
  if (/\bmodule\.exports\b|\bexports\.\w+\s*=/.test(t)) fail(f + ": ainda usa module.exports/exports");
  if (/\b__dirname\b/.test(t) && !/const\s+__dirname|let\s+__dirname/.test(t)) fail(f + ": __dirname não existe em ESM");
}
const r = spawnSync("node", ["index.js"], { encoding: "utf8", timeout: 10000 });
const exp = "vendas: R$ 141,67 | total 425\ncustos: R$ 15,00 | total 30\n";
if (r.status !== 0) fail("node index.js falhou: " + (r.stderr || "").split("\n").slice(0, 3).join(" "));
if (r.stdout !== exp) fail("saída diferente: " + JSON.stringify(r.stdout));
