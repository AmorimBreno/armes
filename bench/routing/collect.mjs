// Varre as transcrições dos subagentes, acha as que executaram /home/user/lab/prompts/<modelo>-<id>.md
// e grava (uma vez) a linha correspondente em data/runs.jsonl via record.mjs. Duração = 1ª a última mensagem.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const tdir = "/tmp/claude-0/-home-user/80523a9f-83d7-53a8-862b-7c7792a5b5b2/tasks";
const runsFile = join(here, "data/runs.jsonl");
const done = new Set(existsSync(runsFile) ? readFileSync(runsFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).agentId) : []);
const voided = new Set(JSON.parse(readFileSync(join(here, "data/void.json"), "utf8")));
for (const f of readdirSync(tdir).filter((x) => x.endsWith(".output"))) {
  const agentId = f.replace(".output", "");
  if (done.has(agentId) || voided.has(agentId)) continue;
  let txt; try { txt = readFileSync(join(tdir, f), "utf8"); } catch { continue; }
  const m = txt.match(/\/home\/user\/lab\/prompts\/(haiku|sonnet|opus)(\.r\d)?-([a-z]+-[a-z]?\d+)\.md/);
  if (!m) continue;
  const ts = [...txt.matchAll(/"timestamp":"([^"]+)"/g)].map((x) => Date.parse(x[1]));
  if (txt.split("\n").filter(Boolean).length < 4) continue;
  const dur = ts.length ? Math.max(...ts) - Math.min(...ts) : 0;
  const phase = process.argv[2] ?? "label";
  const r = spawnSync("node", [join(here, "record.mjs"), m[1] + (m[2] ?? ""), m[3], agentId, String(dur), phase], { encoding: "utf8" });
  console.log(r.stdout.trim() || r.stderr.trim().slice(0, 200));
}
