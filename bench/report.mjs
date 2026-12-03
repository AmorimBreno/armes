#!/usr/bin/env node
// Consolida bench/runs/*.json em bench/resultados.json e gera gráficos SVG em bench/charts/.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const J = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);
const baselines = J("bench/runs/baseline-claude.json") ?? [];
const abl1 = J("bench/runs/ablation-scale1.json") ?? [];
const abl4 = J("bench/runs/ablation-scale4.json") ?? [];
const out = { geradoEm: new Date().toISOString(), precos: J("bench/lib/pricing.json"), baselinesClaude: baselines, ablacao: { escala1: abl1, escala4: abl4 }, paradas: J("bench/runs/stop-rules.json"), roteamento: J("bench/runs/routing.json"), cascata: J("bench/runs/cascade.json"),
  pendentes: [{ item: "Pi básico e Armes com modelo real (OpenRouter)", motivo: "sem OPENROUTER_API_KEY nesta sessão", comando: "OPENROUTER_API_KEY=... npx tsx bench/run-live.ts <basic|medium|hard> <modelo> --config baseline|armes" }] };
writeFileSync("bench/resultados.json", JSON.stringify(out, null, 2));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
function bars({ title, subtitle, rows, unit = "US$", width = 880, max }) {
  const left = 330, rh = 24, top = 62, h = top + rows.length * rh + 30;
  const m = (max ?? Math.max(...rows.map((r) => r.value)) * 1.12) || 1;
  const body = rows.map((r, i) => {
    const y = top + i * rh, w = Math.max(1, (r.value / m) * (width - left - 90));
    return `<text x="${left - 10}" y="${y + 15}" text-anchor="end" class="l">${esc(r.label)}</text><rect x="${left}" y="${y + 3}" width="${w.toFixed(1)}" height="16" rx="3" fill="${r.color ?? "var(--c1)"}"/><text x="${left + w + 6}" y="${y + 15}" class="v">${esc(r.text ?? `${unit} ${r.value.toFixed(4)}`)}</text>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${h}" width="${width}" role="img" aria-label="${esc(title)}"><style>:root{--bg:#fff;--fg:#1d2433;--mut:#5b6577;--c1:#3b6fd4;--c2:#d4813b;--c3:#2f9e6e;--c4:#b0b6c3}@media (prefers-color-scheme:dark){:root{--bg:#161a23;--fg:#e8ebf2;--mut:#98a1b3;--c1:#6c97e8;--c2:#e8a064;--c3:#52c595;--c4:#5b6577}}.bg{fill:var(--bg)}text{font:12px system-ui,sans-serif;fill:var(--fg)}.t{font-size:15px;font-weight:600}.s{fill:var(--mut);font-size:11.5px}.l{font-size:12px}.v{fill:var(--mut);font-size:11.5px}</style><rect class="bg" width="100%" height="100%"/><text x="14" y="24" class="t">${esc(title)}</text><text x="14" y="42" class="s">${esc(subtitle)}</text>${body}</svg>`;
}
const W = (name, svg) => writeFileSync(`bench/charts/${name}.svg`, svg);
const cols = { opus: "var(--c2)", sonnet: "var(--c1)", haiku: "var(--c3)" };
for (const task of ["basic", "medium", "hard"]) {
  const rs = baselines.filter((r) => r.task === task);
  if (!rs.length) continue;
  W(`baseline-${task}`, bars({ title: `Linha de base real: custo por modelo (${task})`, subtitle: "Subagentes Claude Code, 1 execução por célula; tokens lidos da transcrição; preços oficiais de 2026-12-03", rows: rs.map((r) => ({ label: `${r.model} (nota ${r.score})`, value: r.costUsd, color: cols[r.model] })) }));
}
const sc = (a, name) => a.filter((r) => r.scenario === name);
const cost = (r) => r.costUsd.sonnet + r.sideCostUsd;
const pick = ["V0", "V1", "V2", "V4", "V5", "V7b", "V8", "V9", "V11"];
for (const name of ["basic", "medium", "codebase"]) {
  const rs = sc(abl1, name);
  if (!rs.length) continue;
  const v0 = cost(rs.find((r) => r.variant === "V0"));
  W(`ablacao-${name}`, bars({ title: `Ablação (simulada), cenário ${name}: custo em preço Sonnet 5.5`, subtitle: "Tokens estimados (3,5 caracteres/token), modelo roteirizado; % em relação ao baseline ingênuo V0", rows: pick.map((v) => rs.find((r) => r.variant === v)).filter(Boolean).map((r) => ({ label: `${r.variant} ${r.label.slice(0, 44)}`, value: cost(r), text: `US$ ${cost(r).toFixed(3)}  (${(100 * (cost(r) / v0 - 1)).toFixed(0)}%)`, color: r.variant === "V0" ? "var(--c4)" : r.variant === "V11" ? "var(--c3)" : r.recallFailures ? "var(--c2)" : "var(--c1)" })) }));
}
const sr = out.paradas?.filter((r) => r.scenario === "stuck");
if (sr?.length) W("parada-preso", bars({ title: "Regras de parada (simulado): sessão presa na mesma falha", subtitle: "Custo em preço Sonnet 5.5 até parar; o detector de repetição para no turno 7 de 30", rows: sr.map((r) => ({ label: `${r.config} ${r.label}`, value: r.usd, text: `US$ ${r.usd.toFixed(3)} · ${r.turns} turnos · ${r.stopReason}` })) }));
console.log("ok", Object.keys(out));
