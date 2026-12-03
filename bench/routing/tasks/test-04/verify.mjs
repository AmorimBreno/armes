const SRC = "src/ttl-cache.mjs", MIN_TESTS = 8;
const MUTANTS = [
  ["if (e.expires <= this.#now()) {\n      this.#map.delete(key);\n      return undefined;", "if (e.expires < this.#now()) {\n      this.#map.delete(key);\n      return undefined;"],
  ["this.#map.delete(key);\n    this.#map.set(key, e);", ""],
  ["this.#purge();\n    this.#map.delete(key);\n    this.#map.set(key, {", "this.#purge();\n    this.#map.set(key, {"],
  ["this.#map.size > this.#max", "this.#map.size >= this.#max"],
  ["return true;", "this.#map.delete(key); this.#map.set(key, e); return true;"],
  ["expires: this.#now() + ttlMs", "expires: this.#now() + this.#ttl"],
  ["get size() {\n    this.#purge();", "get size() {"],
  ["if (e.expires <= t)", "if (e.expires < t)"],
  ["set(key, value, ttlMs = this.#ttl) {\n    this.#purge();", "set(key, value, ttlMs = this.#ttl) {"],
  ["!(ttlMs > 0)", "!(ttlMs >= 0)"],
  ["return !e || e.expires", "return !e || e.expires"],
].slice(0, 10);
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
