// Valida as tarefas: start falha, start+reference passa. Uso: node validate.mjs [id...]
import { cpSync, mkdtempSync, readdirSync, existsSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "tasks");
const ids = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(root).sort();
let bad = 0;
const run = (dir, id) => spawnSync("node", [join(root, id, "verify.mjs")], { cwd: dir, encoding: "utf8", timeout: 60000 });
for (const id of ids) {
  const meta = JSON.parse(readFileSync(join(root, id, "meta.json"), "utf8"));
  if (meta.kind === "judged") { console.log(`~ ${id} (judged: ${existsSync(join(root, id, "rubric.md")) ? "rubric ok" : "SEM rubric"})`); if (!existsSync(join(root, id, "rubric.md"))) bad++; continue; }
  const a = mkdtempSync(join(tmpdir(), "v-"));
  if (existsSync(join(root, id, "start"))) cpSync(join(root, id, "start"), a, { recursive: true });
  const r1 = run(a, id);
  cpSync(join(root, id, "reference"), a, { recursive: true });
  const r2 = run(a, id);
  const ok = r1.status !== 0 && r2.status === 0;
  if (!ok) bad++;
  console.log(`${ok ? "✓" : "✗"} ${id}  start:${r1.status} ref:${r2.status}${ok ? "" : "  " + ((r2.stdout || "") + (r2.stderr || "")).slice(0, 200).replace(/\n/g, " ")}`);
  rmSync(a, { recursive: true, force: true });
}
console.log(bad ? `${bad} problema(s)` : "todas válidas");
process.exit(bad ? 1 : 0);
