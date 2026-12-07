// Compara variantes por tarefa: node bench/vs-claude-code/stats-var.mjs data/x.jsonl[,data/y.jsonl] BASE NOVA [h6,h9]
// Por tarefa: acertos e Fisher bilateral. Conjunto: Cochran-Mantel-Haenszel estratificado por tarefa e diferença média das taxas por tarefa com IC 95%.
import fs from 'node:fs'; import path from 'node:path';
const [files, A, B, only] = process.argv.slice(2);
const rows = files.split(',').flatMap(f => fs.readFileSync(path.resolve(import.meta.dirname, f), 'utf8').split('\n').filter(Boolean).map(JSON.parse));
const PRICE = { in: 0.1, out: 0.5, read: 0.01, write: 0.125 };
const cost = r => ((r.inTok || 0) * PRICE.in + (r.outTok || 0) * PRICE.out + (r.cacheRead || 0) * PRICE.read + (r.cacheWrite || 0) * PRICE.write) / 1e6;
const lf = n => { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; };
function fisher(a, n1, c, n2) {
  const k = a + c, p = x => Math.exp(lf(n1) - lf(x) - lf(n1 - x) + lf(n2) - lf(k - x) - lf(n2 - k + x) - lf(n1 + n2) + lf(k) + lf(n1 + n2 - k));
  const obs = p(a); let s = 0;
  for (let x = Math.max(0, k - n2); x <= Math.min(k, n1); x++) if (p(x) <= obs * (1 + 1e-9)) s += p(x);
  return Math.min(1, s);
}
const erfc = x => { const t = 1 / (1 + 0.5 * Math.abs(x)); const y = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return x >= 0 ? y : 2 - y; };
const of = v => rows.filter(r => r.arm.endsWith(':' + v) && (!only || only.split(',').some(o => r.task.startsWith(o))));
const tasks = [...new Set(of(B).map(r => r.task))].filter(t => of(A).some(r => r.task === t)).sort();
let num = 0, den = 0, diff = 0, v = 0;
for (const t of tasks) {
  const a = of(A).filter(r => r.task === t), b = of(B).filter(r => r.task === t);
  const x = a.filter(r => r.pass).length, y = b.filter(r => r.pass).length, n1 = a.length, n2 = b.length, N = n1 + n2, k = x + y;
  num += y - n2 * k / N; den += n1 * n2 * k * (N - k) / (N * N * (N - 1));
  diff += y / n2 - x / n1;
  const pa = (x + 1) / (n1 + 2), pb = (y + 1) / (n2 + 2); v += pa * (1 - pa) / n1 + pb * (1 - pb) / n2;
  const turns = l => (l.reduce((s, r) => s + r.turns, 0) / l.length).toFixed(0);
  console.log(`${t.padEnd(18)} ${A} ${x}/${n1} (${turns(a)} turnos)  ${B} ${y}/${n2} (${turns(b)} turnos)  Fisher p=${fisher(x, n1, y, n2).toFixed(3)}`);
}
for (const [name, l] of [[A, of(A)], [B, of(B)]]) {
  const ok = l.filter(r => r.pass).length, c = l.reduce((s, r) => s + cost(r), 0);
  console.log(`${name}: ${ok}/${l.length}; custo US$ ${c.toFixed(3)} (${(c / l.length).toFixed(4)} por execução, ${(c / ok).toFixed(4)} por resolvida; informado ${l.reduce((s, r) => s + r.cost, 0).toFixed(3)})`);
}
const d = diff / tasks.length, se = Math.sqrt(v) / tasks.length;
console.log(`diferença média por tarefa ${(100 * d).toFixed(1)} pp (IC 95% ${(100 * (d - 1.96 * se)).toFixed(1)} a ${(100 * (d + 1.96 * se)).toFixed(1)}); CMH p=${den ? erfc(Math.abs(num) / Math.sqrt(den) / Math.SQRT2).toFixed(3) : 'n/a'}`);
