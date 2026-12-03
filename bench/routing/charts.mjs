// Gera gráficos SVG simples a partir de data/results.json. Uso: node charts.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const r = JSON.parse(readFileSync(new URL("./data/results.json", import.meta.url), "utf8"));
mkdirSync(new URL("./charts/", import.meta.url), { recursive: true });
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
function bars(file, title, rows, fmt, max, note) {
  const W = 760, H = 60 + rows.length * 34 + 30, L = 230;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="sans-serif" font-size="13"><rect width="${W}" height="${H}" fill="#fff"/><text x="10" y="24" font-size="15" font-weight="bold">${esc(title)}</text>`;
  rows.forEach((x, i) => {
    const y = 48 + i * 34, w = Math.max(1, (x.v / max) * (W - L - 90));
    s += `<text x="${L - 8}" y="${y + 15}" text-anchor="end">${esc(x.label)}</text><rect x="${L}" y="${y}" width="${w}" height="20" fill="${x.color || "#3b6fb6"}"/>`;
    if (x.lo !== undefined) { const a = L + (x.lo / max) * (W - L - 90), b = L + (x.hi / max) * (W - L - 90); s += `<line x1="${a}" x2="${b}" y1="${y + 10}" y2="${y + 10}" stroke="#222" stroke-width="2"/>`; }
    s += `<text x="${L + w + 6}" y="${y + 15}">${esc(fmt(x))}</text>`;
  });
  s += `<text x="10" y="${H - 8}" font-size="11" fill="#555">${esc(note)}</text></svg>`;
  writeFileSync(new URL(`./charts/${file}`, import.meta.url), s);
}
const cls = [["regras", "regras"], ["similaridade", "similaridade (TF-IDF)"], ["llm", "LLM (Haiku)"], ["completo (regras+sim+llm)", "completo"], ["completo sem viés conservador", "completo s/ viés"]];
bars("acuracia-classificadores.svg", "Acurácia por nível (n=82; barra de erro = IC 95% Wilson)", cls.map(([k, l]) => ({ label: l, v: r.classifiers[k].accuracy.p, lo: r.classifiers[k].accuracy.ci95[0], hi: r.classifiers[k].accuracy.ci95[1] })), (x) => (x.v * 100).toFixed(0) + "%", 1, "Rótulo = menor modelo que passa; 73 de 82 tarefas são 'light'.");
const pk = ["sempre-light", "light + cascata", "roteado", "roteado + cascata", "sempre-medium", "sempre-heavy", "oráculo"];
const col = { "sempre-light": "#6aa84f", "light + cascata": "#6aa84f", "oráculo": "#999" };
bars("custo-por-tarefa.svg", "Custo por tarefa (US$) — células medidas + estimadas", pk.map((k) => ({ label: k, v: r.pipeline[k].costPerTaskUsd, lo: r.pipeline[k].costCI95[0], hi: r.pipeline[k].costCI95[1], color: col[k] })), (x) => "$" + x.v.toFixed(3), 0.4, "Estimado quando measuredCellFraction < 1 (sempre-medium 20%, sempre-heavy 10%, roteado 18% medido).");
bars("qualidade-pipeline.svg", "Qualidade do pipeline (fração resolvida, n=82)", pk.map((k) => ({ label: k, v: r.pipeline[k].quality.p, lo: r.pipeline[k].quality.ci95[0], hi: r.pipeline[k].quality.ci95[1], color: col[k] })), (x) => (x.v * 100).toFixed(0) + "%", 1, "Barra de erro = IC 95% Wilson.");
