#!/usr/bin/env node
// Runner de UM comando para o PC do Breno: roda o benchmark com modelo real via OpenRouter, com teto de gasto.
//   export OPENROUTER_API_KEY=...        (crie uma chave NOVA no OpenRouter com limite de crédito, ex. US$ 3)
//   node bench/run-all.mjs --budget-usd 3                       # padrão: 7 tarefas x {baseline, armes} x 1 amostra, modelo barato
//   node bench/run-all.mjs --models anthropic/claude-haiku-4.5,anthropic/claude-sonnet-4.5 --samples 2 --budget-usd 5
//   node bench/run-all.mjs --faux                                # testa o encanamento sem chave e sem custo (sem valor científico)
//   node bench/run-all.mjs --dry-run                             # só lista o que rodaria
// Configs: "baseline" = loop simples estilo Pi básico (sem camadas); "armes" = prefixo estável + poda + truncamento.
// Teto: antes de cada execução soma o custo já medido (informado pelo provedor); ao atingir --budget-usd, para e grava o relatório.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
const a = process.argv.slice(2);
const val = (n, d) => (a.includes(n) ? a[a.indexOf(n) + 1] : d);
const has = (n) => a.includes(n);
const faux = has("--faux"), dry = has("--dry-run");
const budget = +val("--budget-usd", faux ? 1 : 3);
const tasks = val("--tasks", "basic,medium,hard,rx,queue,orders,ambig").split(",");
const models = val("--models", faux ? "faux/x" : "anthropic/claude-haiku-4.5").split(",");
const configs = val("--configs", "baseline,armes").split(",");
const samples = +val("--samples", 1);
const outDir = val("--out", faux ? `${tmpdir()}/armes-live-faux` : "bench/runs/live");
if (!faux && !dry && !process.env.OPENROUTER_API_KEY) { console.error("Defina OPENROUTER_API_KEY (use uma chave com limite de crédito). Para testar sem chave: --faux"); process.exit(2); }
mkdirSync(outDir, { recursive: true });
const plan = [];
for (let s = 1; s <= samples; s++) for (const t of tasks) for (const m of models) for (const c of configs) plan.push({ t, m, c, s });
console.log(`${plan.length} execuções planejadas; teto de gasto US$ ${budget}${faux ? " (FAUX: sem custo real)" : ""}`);
if (dry) { for (const p of plan) console.log(` - ${p.t} ${p.m} ${p.c} #${p.s}`); process.exit(0); }
let spent = 0; const rows = []; let stopped = null;
for (const p of plan) {
  if (spent >= budget) { stopped = `teto de US$ ${budget} atingido (gasto US$ ${spent.toFixed(4)})`; break; }
  const file = `${outDir}/${p.t}-${p.m.replace(/\W+/g, "_")}-${p.c}-${p.s}.json`;
  const r = spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "bench/run-live.ts", p.t, p.m, "--config", p.c, "--out", file, ...(faux ? ["--faux"] : [])], { encoding: "utf8", timeout: 20 * 60_000 });
  if (r.status !== 0 || !existsSync(file)) { console.log(`FALHOU ${p.t} ${p.m} ${p.c}: ${(r.stderr || r.stdout || "").slice(-300)}`); rows.push({ ...p, erro: true }); continue; }
  const o = JSON.parse(readFileSync(file, "utf8")); spent += o.costUsd ?? 0;
  rows.push({ ...p, costUsd: o.costUsd, score: o.score, turns: o.turns, input: o.input, output: o.output, cacheRead: o.cacheRead, stop: o.stopReason, ms: o.wallMs });
  console.log(`${p.t.padEnd(7)} ${p.c.padEnd(8)} ${p.m.padEnd(30)} nota ${o.score}  US$ ${(o.costUsd ?? 0).toFixed(4)}  turnos ${o.turns}  (gasto total ${spent.toFixed(4)})`);
}
// resumo comparativo baseline x armes
const agg = {};
for (const r of rows.filter((x) => !x.erro)) { const k = `${r.m}|${r.c}`; (agg[k] ??= []).push(r); }
let md = `# Resumo da execução ao vivo\n\nGasto total: US$ ${spent.toFixed(4)} (teto US$ ${budget})${stopped ? ` — **parou**: ${stopped}` : ""}${faux ? "\n\n> FAUX: provedor falso, sem valor científico." : ""}\n\n| modelo | config | execuções | nota média | custo médio US$ | turnos médios |\n|---|---|---|---|---|---|\n`;
for (const [k, v] of Object.entries(agg)) { const [m, c] = k.split("|"); const avg = (f) => v.reduce((s, x) => s + (f(x) ?? 0), 0) / v.length; md += `| ${m} | ${c} | ${v.length} | ${avg((x) => x.score).toFixed(1)} | ${avg((x) => x.costUsd).toFixed(4)} | ${avg((x) => x.turns).toFixed(1)} |\n`; }
writeFileSync(`${outDir}/RESUMO.md`, md); writeFileSync(`${outDir}/rows.json`, JSON.stringify(rows, null, 2));
console.log("\n" + md + `\nArquivos em ${outDir}/`);
