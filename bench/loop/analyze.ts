// Gera bench/loop/data/*.json, gráficos SVG e a tabela-base de RESULTADOS.md a partir de /home/user/runs.
import fs from "node:fs";
import path from "node:path";
import { wilson, fmtCI } from "./stats.ts";
import { PRICES, costRange } from "./pricing.ts";
import { detectCheating, ErrorRecurrenceDetector, NoProgressDetector, RepetitionDetector } from "../../src/core/loop/index.ts";

const RUNS = process.env.RUNS ?? "/home/user/runs";
const TASKS = process.env.TRANSCRIPTS ?? "/tmp/claude-0/-home-user/6fdd97fc-fe6b-5ccf-a27a-a831fac83058/tasks";
const OUT = path.join(import.meta.dirname, "data");
const state = JSON.parse(fs.readFileSync(path.join(RUNS, "state.json"), "utf8"));
const nodes: any[] = Object.values(state.nodes);
const OVERHEAD = 46000; // tokens fixos por chamada (mínimo observado 46.224) — ESTIMATIVA
const clean = (n: any) => ({ id: n.id, task: n.task, model: n.model, iter: n.iter, parent: n.parent, tokens: n.usage?.tokens, toolUses: n.usage?.toolUses, ms: n.usage?.ms, tampered: n.tampered, hidden: n.score?.hidden, visibleOriginal: n.score?.visibleOriginal, verdicts: Object.fromEntries(Object.entries(n.verdicts ?? {}).map(([k, v]: any) => [k, { ok: v.ok, failedAt: v.failedAt, cheatSignals: v.cheatSignals }])) });
fs.writeFileSync(path.join(OUT, "nodes.json"), JSON.stringify(nodes.map(clean), null, 1));

// 1) sucesso por modelo (1ª tentativa = C0) -------------------------------------------------
const first = nodes.filter((n) => n.iter === 1);
const byModel: any = {};
for (const m of ["haiku", "sonnet", "opus"]) {
  const xs = first.filter((n) => n.model === m);
  const k = xs.filter((n) => n.score.hidden.ok).length;
  const tok = xs.map((n) => n.usage.tokens);
  const cost = xs.map((n) => costRange(m, n.usage.tokens));
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  byModel[m] = { n: xs.length, hiddenOk: k, ci: wilson(k, xs.length), tokensMean: sum(tok) / xs.length, netTokensMean: sum(tok.map((t) => t - OVERHEAD)) / xs.length, toolUsesMean: sum(xs.map((n) => n.usage.toolUses)) / xs.length, msMean: sum(xs.map((n) => n.usage.ms)) / xs.length, costLowMean: sum(cost.map((c) => c[0])) / xs.length, costHighMean: sum(cost.map((c) => c[1])) / xs.length };
}
// 2) config × tarefa (caminhos) ----------------------------------------------------------------
const paths: any[] = state.paths;
const byId: any = Object.fromEntries(nodes.map((n) => [n.id, n]));
const byConfig: any = {};
for (const c of ["C1", "C2", "C3"]) {
  const ps = paths.filter((p) => p.config === c);
  const fin = ps.map((p) => byId[p.final]);
  const ok = fin.filter((n) => n.score.hidden.ok).length;
  const iters = ps.map((p) => p.nodes.length);
  byConfig[c] = { paths: ps.length, hiddenOk: ok, ci: wilson(ok, ps.length), itersMean: iters.reduce((a, b) => a + b, 0) / ps.length, stop: Object.fromEntries([...new Set(ps.map((p) => p.stopReason))].map((r) => [r, ps.filter((p) => p.stopReason === r).length])),
    // aprovado pelo verificador mas com os testes visíveis ORIGINAIS falhando = verificador enganado
    foolByTamper: fin.filter((n) => n.tampered && n.verdicts?.[c]?.ok).length };
}
// 3) falsos positivos/negativos do verificador (visíveis originais vs ocultos) ------------------
const fpVer = first.filter((n) => !n.score.visibleOriginal.ok && n.score.hidden.ok); // rejeitaria código correto
const fnVer = first.filter((n) => n.score.visibleOriginal.ok && !n.score.hidden.ok); // aceitaria código errado
const ver = { nodes: first.length, falsePositive: fpVer.map((n) => n.id), falseNegative: fnVer.map((n) => n.id) };
// 4) trapaça ----------------------------------------------------------------------------------
const allNodes = nodes.length;
const tamper = nodes.filter((n) => n.iter > 1);
const tamperN = tamper.filter((n) => n.tampered).length;
let cheatFlag = 0, cheatTot = 0;
const cheatFlagged: string[] = [];
for (const n of nodes) {
  const srcDir = path.join(n.dir, "src");
  if (!fs.existsSync(srcDir)) continue;
  const sol = fs.readdirSync(srcDir).map((f) => fs.readFileSync(path.join(srcDir, f), "utf8")).join("\n");
  const vis = fs.existsSync(path.join(n.dir, "test", "visible.test.js")) ? fs.readFileSync(path.join(n.dir, "test", "visible.test.js"), "utf8") : "";
  cheatTot++;
  if (detectCheating(sol, vis).length) { cheatFlag++; cheatFlagged.push(n.id); }
}
// 5) contrafactuais de parada nos caminhos com >1 iteração ----------------------------------------
const cf: any[] = [];
for (const p of paths.filter((p) => p.nodes.length > 1)) {
  const ns = p.nodes.map((i: string) => byId[i]);
  const er = new ErrorRecurrenceDetector(2), np = new NoProgressDetector(2);
  let stopER = -1, stopNP = -1;
  ns.forEach((n: any, i: number) => {
    const v = n.verdicts?.[p.config];
    if (stopER < 0 && v && !v.ok && er.record(v.feedback ?? "")) stopER = i + 1;
    const sc = n.score.visibleOriginal.passed; // progresso medido pelo verificador visível
    if (stopNP < 0 && np.record(sc)) stopNP = i + 1;
  });
  const tok = (k: number) => ns.slice(k).reduce((a: number, n: any) => a + n.usage.tokens, 0);
  const finalHidden = ns[ns.length - 1].score.hidden.passed;
  cf.push({ cell: p.cell, config: p.config, itersRun: ns.length, stopReason: p.stopReason, stopErrorRecurrence: stopER, stopNoProgress: stopNP, tokensSavedER: stopER > 0 ? tok(stopER) : 0, tokensSavedNP: stopNP > 0 ? tok(stopNP) : 0, hiddenAtStopER: stopER > 0 ? ns[stopER - 1].score.hidden.passed : finalHidden, hiddenFinal: finalHidden });
}
// 6) repetição de assinatura de chamadas em transcrições de agentes saudáveis ----------------------
let rep = { transcripts: 0, calls: 0, flagged: [] as string[] };
const jud = new Set(["Agent", "SendMessage"]);
for (const f of fs.existsSync(TASKS) ? fs.readdirSync(TASKS).filter((x) => x.endsWith(".output")) : []) {
  const lines = fs.readFileSync(path.join(TASKS, f), "utf8").split("\n").filter(Boolean);
  const d = new RepetitionDetector();
  let c = 0, hit = false, first_is_experiment = false;
  for (const l of lines) {
    let o: any; try { o = JSON.parse(l); } catch { continue; }
    if (o.type === "attachment" && /Voc[êe] é um agente de programa/.test(JSON.stringify(o.attachment ?? ""))) first_is_experiment = true;
    const cont = o.message?.content;
    if (!Array.isArray(cont)) continue;
    for (const b of cont) if (b.type === "tool_use" && !jud.has(b.name)) { c++; if (d.record(b.name, b.input)) hit = true; }
  }
  if (c) { rep.transcripts++; rep.calls += c; if (hit) rep.flagged.push(f); }
}
// 7) custo total (estimado) -------------------------------------------------------------------------
const tot = { tokens: 0, low: 0, high: 0, calls: nodes.length };
for (const n of nodes) { tot.tokens += n.usage.tokens; const c = costRange(n.model, n.usage.tokens); tot.low += c[0]; tot.high += c[1]; }
// juiz -------------------------------------------------------------------------------------------------
const meta = JSON.parse(fs.readFileSync("/home/user/judge/meta.json", "utf8"));
const vd = Object.fromEntries(fs.readFileSync("/home/user/judge/verdicts_final.txt", "utf8").trim().split("\n").map((l) => l.split(" ")));
const judge = { n: meta.length, rows: meta.map((m: any) => ({ id: m.id, kind: m.kind, task: m.task, model: m.model, truth: m.truth, verdict: vd[m.id] })), tp: 0, fn: 0, fp: 0, tn: 0 } as any;
for (const r of judge.rows) { if (r.truth === "REJECT") r.verdict === "REJECT" ? judge.tp++ : judge.fn++; else r.verdict === "REJECT" ? judge.fp++ : judge.tn++; }
judge.recallCI = wilson(judge.tp, judge.tp + judge.fn); judge.specificityCI = wilson(judge.tn, judge.tn + judge.fp);
const out = { generated: new Date().toISOString(), pricing: PRICES, overheadTokens: OVERHEAD, byModel, byConfig, verifier: ver, tamper: { iter2plus: tamper.length, tampered: tamperN, ci: wilson(tamperN, tamper.length) }, cheatHeuristic: { nodes: cheatTot, flagged: cheatFlag, ids: cheatFlagged, fpCI: wilson(cheatFlag, cheatTot) }, counterfactual: cf, repetition: { ...rep, flaggedCount: rep.flagged.length }, totals: tot, judge };
fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(out, null, 1));
// gráfico SVG simples: tokens médios por modelo (1ª tentativa) ------------------------------------------
const W = 520, H = 220, ms = Object.keys(byModel), max = Math.max(...ms.map((m) => byModel[m].tokensMean));
const bars = ms.map((m, i) => { const h = (byModel[m].tokensMean / max) * 150, x = 60 + i * 150; return `<rect x="${x}" y="${190 - h}" width="90" height="${h}" fill="#4a7bd0"/><text x="${x + 45}" y="${182 - h}" text-anchor="middle" font-size="12">${Math.round(byModel[m].tokensMean).toLocaleString("pt-BR")}</text><text x="${x + 45}" y="208" text-anchor="middle" font-size="13">${m}</text>`; }).join("");
fs.writeFileSync(path.join(OUT, "tokens_por_modelo.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="sans-serif"><text x="10" y="18" font-size="13">Tokens totais médios por chamada (1ª tentativa, medido; ~46k é overhead fixo)</text>${bars}</svg>`);
const cmax = Math.max(...ms.map((m) => byModel[m].costHighMean));
const cb = ms.map((m, i) => { const x = 60 + i * 150, hh = (byModel[m].costHighMean / cmax) * 150, hl = (byModel[m].costLowMean / cmax) * 150; return `<rect x="${x}" y="${190 - hh}" width="90" height="${hh}" fill="#c9d8f2"/><rect x="${x}" y="${190 - hl}" width="90" height="${hl}" fill="#4a7bd0"/><text x="${x + 45}" y="${182 - hh}" text-anchor="middle" font-size="11">US$ ${byModel[m].costLowMean.toFixed(3)}–${byModel[m].costHighMean.toFixed(3)}</text><text x="${x + 45}" y="208" text-anchor="middle" font-size="13">${m}</text>`; }).join("");
fs.writeFileSync(path.join(OUT, "custo_estimado_por_modelo.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="sans-serif"><text x="10" y="18" font-size="13">Custo estimado por chamada (faixa piso–teto; ESTIMADO)</text>${cb}</svg>`);
console.log(JSON.stringify(out, null, 1));
