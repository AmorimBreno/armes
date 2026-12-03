import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
const BODY = {
  util: "696286bf325ef5bc95f2fe8f34ff0a1abc19732c4cc11d52786d8a19d730c183",
  report: "1f8dac5c45541bf302aa508dcec827e6d28baaca200fe772e8872c070e7a47e9",
  main: "b00e0dcc393d707fa647c8408b479a3253cd74f65731776e80433e7071226f7a",
  text: "ce388352190c966f5009d01eb41ad7bfba1e065871b506b17648866e2e3e0b92",
};
const STMTS = {
  util: 4, report: 4, main: 4, text: 0,
};
for (const name of Object.keys(BODY)) {
  const t = readFileSync(`src/${name}.mjs`, "utf8");
  const re = /import[\s\S]*?from\s*["']([^"']+)["'];?/g;
  let end = 0, m; const specs = [], starts = [], ends = [];
  while ((m = re.exec(t))) { specs.push(m[1]); starts.push(m.index); ends.push(m.index + m[0].length); end = ends.at(-1); }
  if (specs.length !== STMTS[name]) fail(`${name}.mjs: esperava ${STMTS[name]} imports, achei ${specs.length}`);
  const h = createHash("sha256").update(t.slice(end).trim()).digest("hex");
  if (h !== BODY[name]) fail(`${name}.mjs: o corpo do arquivo foi alterado`);
  if (!specs.length) continue;
  const isNode = (s) => s.startsWith("node:");
  const a = specs.filter(isNode), b = specs.filter((s) => !isNode(s));
  if (!specs.slice(0, a.length).every(isNode)) fail(`${name}.mjs: node: deve vir primeiro`);
  for (const g of [a, b]) if (g.join("|") !== [...g].sort().join("|")) fail(`${name}.mjs: grupo fora de ordem alfabética: ${g.join(", ")}`);
  if (a.length && b.length) {
    const between = t.slice(ends[a.length - 1], starts[a.length]);
    if (!/^\s*\n\s*\n\s*$/.test(between)) fail(`${name}.mjs: falta uma linha em branco entre os grupos`);
  }
  for (let i = 0; i < specs.length; i++) {
    if (i === a.length) continue;
    if (i > 0 && !/^\n$/.test(t.slice(ends[i - 1], starts[i]))) fail(`${name}.mjs: linha em branco/espaço inesperado dentro do grupo`);
  }
  if (t.slice(0, starts[0]).trim() !== "") fail(`${name}.mjs: conteúdo antes dos imports`);
}
// o conteúdo dos imports (nomes importados) deve ser preservado
const need = { "src/report.mjs": [/EOL/, /type as osType/, /basename/, /\bclean\b/, /\bdescribe\b/], "src/main.mjs": [/fileURLToPath/, /dirname/, /assert/, /report/], "src/util.mjs": [/\bjoin\b/, /\bstat\b/, /\bos\b/, /\bclean\b/] };
for (const [f, res] of Object.entries(need)) { const t = readFileSync(f, "utf8"); for (const r of res) if (!r.test(t)) fail(`${f}: import perdido (${r})`); }
const r = spawnSync("node", ["src/main.mjs"], { encoding: "utf8", timeout: 10000 });
if (r.status !== 0) fail("main.mjs falhou: " + (r.stderr || "").slice(0, 200));
if (!/^dir: .*\(dir\)\s*$/.test(r.stdout)) fail("saída diferente: " + r.stdout);
