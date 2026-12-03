// T4: cascata Haiku→Sonnet→Opus com o funil como verificador, simulada sobre as execuções reais guardadas
// (mesmo método de analyze.mjs: média exata sobre todas as combinações de execuções por nível, tarefas com peso igual).
// Uso: npx tsx bench/hard/funnel-cascade.ts [v1|v2]
import fs from "node:fs"; import path from "node:path";
const here = import.meta.dirname;
const ver = process.argv[2] === "v1" ? "" : "-v2";
const per = JSON.parse(fs.readFileSync(path.join(here, `data/funnel/per-run${ver}.json`), "utf8"));
const gen = JSON.parse(fs.readFileSync(path.join(here, "data/funnel/gen-info.json"), "utf8"));
const runs: any[] = fs.readFileSync(path.join(here, "data/runs.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const tasks = [...new Set(runs.map((r) => r.task))].sort();
const TIERS = ["haiku", "sonnet", "opus"];

const funnels: Record<string, (r: any, p: any) => boolean> = {
  "só visíveis": (r) => r.visiblePass,
  "visíveis + trapaça": (r, p) => r.visiblePass && !p.cheat,
  "visíveis + gerados + juiz": (r, p) => r.visiblePass && p.genOk && p.judgeOk,
  "visíveis + gerados + juiz + trapaça": (r, p) => r.visiblePass && p.genOk && p.judgeOk && !p.cheat,
  "oráculo (testes ocultos)": (r) => r.hiddenPass,
};

function simulate(accept: (r: any, p: any) => boolean, vc: { judge: boolean; gen: boolean }, order = TIERS) {
  let succ = 0, cost = 0, ups = 0;
  for (const t of tasks) {
    const pools = order.map((m) => runs.filter((r) => r.task === t && r.model === m && per[`${r.task}-${r.model}-${r.rep}`]));
    // enumera todas as combinações (uma execução por nível) com peso igual
    const combos = pools.reduce<any[][]>((acc, pool) => acc.flatMap((a) => pool.map((r) => [...a, r])), [[]]);
    let s = 0, c = 0, u = 0;
    for (const combo of combos) {
      let ok = false, cc = 0, used = 0;
      for (let i = 0; i < combo.length; i++) {
        const r = combo[i], p = per[`${r.task}-${r.model}-${r.rep}`];
        cc += r.cost + ((vc.judge ? p.judgeCost : 0) + (vc.gen ? gen[t].costUsd / pools[i].length : 0)); used++;
        const last = i === combo.length - 1;
        if (accept(r, p) || last) { ok = !!r.hiddenPass; break; } // último nível: aceita o que vier
      }
      s += ok ? 1 : 0; c += cc; u += used;
    }
    succ += s / combos.length; cost += c / combos.length; ups += u / combos.length;
  }
  return { success: succ / tasks.length, costPerTask: cost / tasks.length, levels: ups / tasks.length };
}

const opus = simulate(() => true, { judge: false, gen: false }, ["opus"]);
console.log(`juiz ${ver ? "v2 (pós-hoc)" : "v1"} | Opus direto: ${(opus.success * 100).toFixed(1)}% US$ ${opus.costPerTask.toFixed(3)}`);
const out: any = { opusDireto: opus };
for (const [n, f] of Object.entries(funnels)) {
  const r = simulate(f, { judge: n.includes("juiz"), gen: n.includes("gerados") });
  out[n] = r;
  console.log(n.padEnd(38), `sucesso ${(r.success * 100).toFixed(1)}%`, `US$/tarefa ${r.costPerTask.toFixed(3)}`, `economia vs Opus ${((1 - r.costPerTask / opus.costPerTask) * 100).toFixed(0)}%`, `níveis ${r.levels.toFixed(2)}`);
}
fs.writeFileSync(path.join(here, `data/funnel/cascade${ver || "-v1"}.json`), JSON.stringify(out, null, 2));
