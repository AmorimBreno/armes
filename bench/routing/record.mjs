// Uso: node record.mjs <modelo> <id> <agentId> <duration_ms> [tentativa]
// Lê a transcrição do subagente (tokens reais por mensagem, sem duplicatas), roda o verificador e
// anexa uma linha em data/runs.jsonl com tokens, custo (tabela oficial) e resultado.
import { readFileSync, appendFileSync, readdirSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const [model, id, agentId, durationMs, phase = "label"] = process.argv.slice(2);
const base = model.split(".")[0]; const rep = model.includes(".r") ? +model.split(".r")[1] : 1;
const price = JSON.parse(readFileSync(join(here, "data/pricing.json"), "utf8")).models[base];
const tdir = "/tmp/claude-0/-home-user/80523a9f-83d7-53a8-862b-7c7792a5b5b2/tasks";
const msgs = new Map(); const order = [];
for (const l of readFileSync(join(tdir, `${agentId}.output`), "utf8").split("\n")) {
  if (!l) continue; let j; try { j = JSON.parse(l); } catch { continue; }
  const m = j.message; if (m?.role === "assistant" && m.usage) { if (!msgs.has(m.id)) order.push(m.id); msgs.set(m.id, m.usage); }
}
const u = order.map((i) => msgs.get(i));
const sum = (k) => u.reduce((s, x) => s + (x[k] ?? 0), 0);
const t = { input: sum("input_tokens"), cacheWrite: sum("cache_creation_input_tokens"), cacheRead: sum("cache_read_input_tokens"), output: sum("output_tokens"), calls: u.length };
const cost = (x) => (x.input * price.input + x.cacheWrite * price.cacheWrite5m + x.cacheRead * price.cacheRead + x.output * price.output) / 1e6;
// "líquido": remove o prefixo fixo do harness (1ª chamada: ferramentas e prompt de sistema do subagente)
const fixed = (u[0]?.input_tokens ?? 0) + (u[0]?.cache_creation_input_tokens ?? 0) + (u[0]?.cache_read_input_tokens ?? 0);
const net = { ...t, cacheWrite: t.cacheWrite - (u[0]?.cache_creation_input_tokens ?? 0), cacheRead: t.cacheRead - (u[0]?.cache_read_input_tokens ?? 0), input: t.input - (u[0]?.input_tokens ?? 0) };
const s = spawnSync("node", [join(here, "score.mjs"), model, id], { encoding: "utf8" });
const sc = JSON.parse(s.stdout.trim().split("\n").pop());
const row = { model: base, rep, id, phase, agentId, passed: sc.passed, detail: sc.detail, tokens: t, fixedPrefixTokens: fixed, costUsd: +cost(t).toFixed(6), costNetUsd: +cost(net).toFixed(6), durationMs: +durationMs };
appendFileSync(join(here, "data/runs.jsonl"), JSON.stringify(row) + "\n");
console.log(JSON.stringify({ id, model, rep, passed: row.passed, cost: row.costUsd, net: row.costNetUsd, calls: t.calls, detail: row.detail.slice(0, 100) }));
