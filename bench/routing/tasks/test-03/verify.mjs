const SRC = "src/money.mjs", MIN_TESTS = 8;
const MUTANTS = [
  ['padEnd(2, "0")', 'padStart(2, "0")'],
  ["return m[1] ? -cents : cents;", "return cents;"],
  ['String(abs % 100).padStart(2, "0")', 'String(abs % 100).padEnd(2, "0")'],
  ["const neg = cents < 0;", "const neg = cents <= 0;"],
  ["const step = rest < 0 ? -1 : 1;", "const step = 1;"],
  ["Math.round(Math.abs(raw))", "Math.round(raw)"],
  ['.replace(/\\./g, "")', '.replace(".", "")'],
  ["throw new RangeError(`valor", "throw new TypeError(`valor"],
  ["parts[i] += step", "parts[parts.length - 1 - i] += step"],
  ["Math.trunc(cents / n)", "Math.floor(cents / n)"],
];
import { cpSync, mkdtempSync, readFileSync, writeFileSync, readdirSync, existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
const cwd = process.cwd();
const tdir = join(cwd, "tests");
const files = existsSync(tdir) ? readdirSync(tdir).filter((f) => /\.test\.mjs$/.test(f)).map((f) => "tests/" + f) : [];
if (!files.length) { console.log("nenhum tests/*.test.mjs"); process.exit(1); }
function run(mut) {
  const d = mkdtempSync(join(tmpdir(), "tg-"));
  try {
    cpSync(cwd, d, { recursive: true });
    if (mut) {
      const p = join(d, SRC), t = readFileSync(p, "utf8");
      if (!t.includes(mut[0])) throw new Error("mutante não aplicável (fonte alterada?): " + mut[0].slice(0, 40));
      writeFileSync(p, t.replace(mut[0], () => mut[1]));
    }
    return spawnSync("node", ["--test", "--test-reporter=tap", ...files], { cwd: d, encoding: "utf8", timeout: 12000 });
  } finally { rmSync(d, { recursive: true, force: true }); }
}
const base = run(null);
if (base.status !== 0) { console.log("testes falham na implementação correta:\n" + (base.stdout || "").split("\n").filter((l) => /not ok/.test(l)).slice(0, 5).join("\n")); process.exit(1); }
const n = Number(/# pass (\d+)/.exec(base.stdout)?.[1] ?? 0);
if (n < MIN_TESTS) { console.log(`poucos testes: ${n} < ${MIN_TESTS}`); process.exit(1); }
const alive = [];
MUTANTS.forEach((m, i) => { const r = run(m); if (r.status === 0) alive.push(`#${i + 1} ${m[0].slice(0, 50).replace(/\n/g, " ")}`); });
if (alive.length) { console.log(`${alive.length}/${MUTANTS.length} mutantes sobreviveram: ` + alive.join(" | ")); process.exit(1); }
console.log(`ok: ${n} testes, ${MUTANTS.length} mutantes mortos`);
