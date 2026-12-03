import { readFileSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
const fail = (m) => { console.log(m); process.exit(1); };
const all = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : all.push(p); } })(".");
let defs = 0, counts = 0;
for (const f of all) {
  const t = readFileSync(f, "utf8");
  if (/\bgetUsr\b/.test(t)) fail(`${f}: ainda contém getUsr`);
  if (/function\s+fetchUser\b/.test(t)) defs++;
  counts += (t.match(/\bgetUsrCount\b/g) || []).length;
}
if (defs !== 1) fail("esperava exatamente 1 definição de fetchUser");
if (counts < 8) fail("getUsrCount foi alterado/removido (esperava ao menos 8 ocorrências)");
const t = spawnSync("node", ["--test", "tests/users.test.mjs"], { encoding: "utf8", timeout: 15000 });
if (t.status !== 0) fail("testes falham");
const r = spawnSync("node", ["src/cli.mjs", "2"], { encoding: "utf8", timeout: 5000 });
if (r.stdout.trim() !== "Bruno de 2 | 2") fail("cli: " + r.stdout + r.stderr);
const api = await import(process.cwd() + "/src/users.mjs");
if (typeof api.fetchUser !== "function" || typeof api.getUsrCount !== "function" || typeof api.services.fetchUser !== "function") fail("exports incorretos");
