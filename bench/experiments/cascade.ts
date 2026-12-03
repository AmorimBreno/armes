// Cascata (e) calculada sobre as linhas de base REAIS: estratégia x tarefa, com verificador oculto (oráculo) e visível (realista).
import { readFileSync, writeFileSync } from "node:fs";
const base: any[] = JSON.parse(readFileSync("bench/runs/baseline-claude.json", "utf8"));
const order = ["haiku", "sonnet", "opus"] as const;
const get = (task: string, m: string) => base.find((r) => r.task === task && r.model === m);
const rows: any[] = [];
for (const task of ["basic", "medium", "hard"]) {
  for (const m of order) rows.push({ task, strategy: `sempre ${m}`, costUsd: get(task, m).costUsd, score: get(task, m).score, finalModel: m, attempts: [m] });
  for (const [name, check] of [["cascata (verificador visível)", (r: any) => r.visibleTestsPass], ["cascata (verificador oculto = oráculo)", (r: any) => r.score === 100]] as const) {
    let cost = 0; const attempts: string[] = []; let fin = "opus";
    for (const m of order) { const r = get(task, m); cost += r.costUsd; attempts.push(m); fin = m; if (check(r)) break; }
    rows.push({ task, strategy: name, costUsd: +cost.toFixed(4), score: get(task, fin).score, finalModel: fin, attempts });
  }
}
writeFileSync("bench/runs/cascade.json", JSON.stringify(rows, null, 2));
console.table(rows.map((r) => ({ ...r, attempts: r.attempts.join(">") })));
