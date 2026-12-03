// Uso: node rescore.mjs <id...>  -> reexecuta o verificador nas pastas já produzidas e atualiza passed em data/runs.jsonl
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const ids = new Set(process.argv.slice(2));
const f = join(here, "data/runs.jsonl");
const rows = readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
for (const r of rows) if (ids.has(r.id)) {
  const s = JSON.parse(spawnSync("node", [join(here, "score.mjs"), r.model + ((r.rep ?? 1) > 1 ? ".r" + r.rep : ""), r.id], { encoding: "utf8" }).stdout.trim());
  if (s.passed !== r.passed) console.log(`${r.model} ${r.id}: ${r.passed} -> ${s.passed}`);
  r.passed = s.passed; r.detail = s.detail;
}
writeFileSync(f, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
