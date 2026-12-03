#!/usr/bin/env node
// Monta docs/RELATORIO-TCC.md e bench/RESULTADOS.md a partir de bench/runs/*.json.
import { readFileSync, writeFileSync } from "node:fs";
import * as T from "./tables.mjs";
const ph = {
  baselineTable: T.baselineTable(), baselineRatios: T.baselineRatios(), costBreakdown: T.costBreakdown(),
  summaryAblation1: T.summaryAblation(1), summaryAblation4: T.summaryAblation(4), leaveOneOut1: T.leaveOneOut(1), leaveOneOut4: T.leaveOneOut(4),
  stopTable: T.stopTable(), routingTable: T.routingTable(), cascadeTable: T.cascadeTable(),
};
let doc = readFileSync("docs/RELATORIO-TCC.template.md", "utf8");
for (const [k, v] of Object.entries(ph)) doc = doc.replaceAll(`{{${k}}}`, v);
if (/\{\{\w+\}\}/.test(doc)) throw new Error("placeholder sem valor: " + doc.match(/\{\{\w+\}\}/)[0]);
writeFileSync("docs/RELATORIO-TCC.md", doc);

let r = `# Diário de resultados (gerado)\n\nOrigem de cada número: **real** = tokens lidos de transcrições de modelos reais; **simulado** = tokens estimados em roteiro determinístico. Dados brutos: \`bench/resultados.json\` e \`bench/runs/*.json\`. Gráficos em \`bench/charts/\`.\n\n## Linhas de base reais\n\n${ph.baselineTable}\n\n${ph.baselineRatios}\n\n${ph.costBreakdown}\n\n![](charts/baseline-basic.svg)\n![](charts/baseline-medium.svg)\n![](charts/baseline-hard.svg)\n\n`;
for (const scale of [1, 4]) for (const sc of ["basic", "medium", "codebase"]) r += `## Ablação simulada, cenário ${sc}, prefixo escala ${scale}\n\n${T.ablationTable(scale, sc)}\n\n${scale === 1 ? `![](charts/ablacao-${sc}.svg)\n\n` : ""}`;
r += `## Parada\n\n${ph.stopTable}\n\n![](charts/parada-preso.svg)\n\n## Roteamento\n\n${ph.routingTable}\n\n## Cascata (sobre baselines reais)\n\n${ph.cascadeTable}\n\n## Estatística das execuções reais (n repetido)\n\nVer \`bench/runs/stats.md\` (gerado por \`node bench/stats.mjs\`). Sonnet/Opus com n pequeno têm IC95% largo.\n\n## Pendente\n\n- Pi básico e Armes com modelo real: a nuvem não tem a chave. Runner de um comando, testado com \`--faux\`: \`export OPENROUTER_API_KEY=...; node bench/run-all.mjs --budget-usd 3\`.\n`;
writeFileSync("bench/RESULTADOS.md", r);
console.log("docs ok");
