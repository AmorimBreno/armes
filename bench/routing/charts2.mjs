// Gráficos SVG da rodada 2 a partir de data/results-r2.json. Uso: node charts2.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const r = JSON.parse(readFileSync(new URL("./data/results-r2.json", import.meta.url), "utf8"));
mkdirSync(new URL("./charts/", import.meta.url), { recursive: true });
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const out = (f, s) => writeFileSync(new URL(`./charts/${f}`, import.meta.url), s);
function bars(file, title, rows, fmt, max, note) {
  const W = 760, H = 60 + rows.length * 30 + 30, L = 250;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="sans-serif" font-size="13"><rect width="${W}" height="${H}" fill="#fff"/><text x="10" y="24" font-size="15" font-weight="bold">${esc(title)}</text>`;
  rows.forEach((x, i) => {
    const y = 44 + i * 30, sc = (v) => (v / max) * (W - L - 110), w = Math.max(1, sc(x.v));
    s += `<text x="${L - 8}" y="${y + 15}" text-anchor="end">${esc(x.label)}</text><rect x="${L}" y="${y}" width="${w}" height="18" fill="${x.color || "#3b6fb6"}"/>`;
    if (x.lo !== undefined) s += `<line x1="${L + sc(x.lo)}" x2="${L + sc(x.hi)}" y1="${y + 9}" y2="${y + 9}" stroke="#222" stroke-width="2"/>`;
    s += `<text x="${L + (x.hi !== undefined ? sc(x.hi) : w) + 6}" y="${y + 14}">${esc(fmt(x))}</text>`;
  });
  s += `<text x="10" y="${H - 8}" font-size="11" fill="#555">${esc(note)}</text></svg>`;
  out(file, s);
}
// 1) acurácia: v1 vs v2 por limiar (todas, n=111) e subconjunto hh
const rows = [];
const cl = r.classifiers;
rows.push({ label: "LLM v1 (nível mais alto)", v: cl["LLM v1 (desempate: nível mais alto)"].todas.accuracy.p, color: "#c0504d" });
for (const c of Object.keys(r.v2Sweep)) {
  const a = r.v2Sweep[c].todas.accuracy;
  rows.push({ label: `LLM v2, limiar c=${c}`, v: a.p, lo: a.ci95[0], hi: a.ci95[1], color: c === "0" ? "#6aa84f" : "#3b6fb6" });
}
bars("r2-acuracia-v1-v2.svg", "Acurácia por limiar — 111 tarefas rotuladas (IC 95% Wilson)", rows, (x) => (x.v * 100).toFixed(0) + "%", 1, "c=0 = sempre o nível mais barato (equivale a sempre-light); acurácia alta aqui reflete que 90% das tarefas são light, não discriminação (AUC=0,50).");
// 2) custo por tarefa, conjunto hh, ±SD
const keys = ["sempre-light", "light + cascata", "oráculo", "sempre-medium", "medium + cascata", "roteado v2 c=0.5 + cascata", "sempre-heavy"];
bars("r2-custo-hh.svg", "Custo por tarefa (US$) — 29 tarefas difíceis, média de 3 réplicas", keys.map((k) => { const p = r.pipeline.hh[k]; return { label: k, v: p.costPerTaskUsd.mean, lo: p.costPerTaskUsd.mean - p.costPerTaskUsd.sd, hi: p.costPerTaskUsd.mean + p.costPerTaskUsd.sd, color: k.includes("light") || k === "oráculo" ? "#6aa84f" : "#3b6fb6" }; }), (x) => "$" + x.v.toFixed(3) + (r.pipeline.hh[x.label].measuredCellFraction < 1 ? " (est.)" : ""), 1, "Barra = ±1 desvio-padrão entre réplicas. '(est.)' = parte das células estimada (Sonnet 28%, Opus 7% medidos).");
// 3) ponto de equilíbrio: custo vs taxa de falha do nível barato
const bc = r.breakevenCurve, W = 760, H = 380, L = 60, B = 40, mx = Math.max(...bc.map((d) => d["sempre-heavy"])), X = (f) => L + f * (W - L - 20), Y = (v) => H - B - (v / mx) * (H - B - 40);
const line = (k, col, dash) => `<polyline fill="none" stroke="${col}" stroke-width="2" ${dash ? 'stroke-dasharray="6 4"' : ""} points="${bc.map((d) => `${X(d.f)},${Y(d[k])}`).join(" ")}"/>`;
let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="sans-serif" font-size="12"><rect width="${W}" height="${H}" fill="#fff"/><text x="10" y="22" font-size="15" font-weight="bold">Ponto de equilíbrio da cascata (tarefas difíceis, custo bruto)</text>`;
s += `<line x1="${L}" x2="${L}" y1="40" y2="${H - B}" stroke="#333"/><line x1="${L}" x2="${W - 20}" y1="${H - B}" y2="${H - B}" stroke="#333"/>`;
s += line("sempre-heavy", "#c0504d", true) + line("sempre-medium", "#3b6fb6", true) + line("light + cascata (→heavy)", "#c0504d") + line("light + cascata (→medium)", "#3b6fb6");
s += `<text x="${L}" y="${H - 14}">0%</text><text x="${W - 40}" y="${H - 14}">100%</text><text x="${W / 2 - 100}" y="${H - 6}">taxa de falha do nível barato (Haiku)</text>`;
const obs = 0.161; s += `<line x1="${X(obs)}" x2="${X(obs)}" y1="40" y2="${H - B}" stroke="#6aa84f" stroke-dasharray="3 3"/><text x="${X(obs) + 4}" y="${H - 66}" fill="#3a7">observado: 16% (por execução)</text>`;
s += `<text x="${L + 220}" y="${Y(mx) + 16}" fill="#c0504d">sempre-Opus (tracejado) vs light→Opus (cheio)</text><text x="${L + 10}" y="${Y(bc[0]["sempre-medium"]) - 6}" fill="#3b6fb6">sempre-Sonnet vs light→Sonnet</text>`;
s += `<text x="${W - 330}" y="${H - 52}" fill="#555">cruzamento: f*≈89% (→Sonnet), f*≈97% (→Opus)</text></svg>`;
out("r2-equilibrio.svg", s);
