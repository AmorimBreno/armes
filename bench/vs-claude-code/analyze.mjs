#!/usr/bin/env node
// Resumo das rodadas: sucesso (IC de Wilson 95%), custo, US$ por sucesso, tempo, turnos, por braço e por fonte; matriz tarefa × braço.
import fs from 'node:fs';
const file = process.argv[2] || new URL('./data/runs.jsonl', import.meta.url).pathname;
const only = process.argv[3]; // filtro opcional por variante/regex de braço
let rs = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
if (only) rs = rs.filter(r => new RegExp(only).test(r.arm));
const wilson = (k, n) => { if (!n) return [0, 0]; const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - m) / d, (c + m) / d]; };
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const by = (xs, f) => { const m = new Map(); for (const x of xs) { const k = f(x); (m.get(k) ?? m.set(k, []).get(k)).push(x); } return m; };
const row = (k, g) => { const p = g.filter(r => r.pass).length, [lo, hi] = wilson(p, g.length), cost = g.reduce((s, r) => s + (r.cost || 0), 0);
  return `| ${k} | ${g.length} | ${(100 * p / g.length).toFixed(1)}% [${(100 * lo).toFixed(0)}–${(100 * hi).toFixed(0)}] | ${(cost / g.length).toFixed(3)} | ${p ? (cost / p).toFixed(3) : '—'} | ${(mean(g.map(r => r.durationMs || 0)) / 1000).toFixed(0)}s | ${mean(g.map(r => r.turns || 0)).toFixed(1)} | ${g.filter(r => r.tampered).length} |`; };
const head = '| braço/modo | n | sucesso [IC95] | US$/run | US$/sucesso | tempo | turnos | adulterou teste |\n|---|---|---|---|---|---|---|---|';
for (const src of [...new Set(rs.map(r => r.source))]) {
  console.log(`\n### ${src}\n${head}`);
  const g = by(rs.filter(r => r.source === src), r => `${r.arm}/${r.mode}`);
  for (const k of [...g.keys()].sort()) console.log(row(k, g.get(k)));
}
console.log(`\n### Matriz tarefa × braço (sucessos/execuções)`);
const arms = [...new Set(rs.map(r => `${r.arm}/${r.mode}`))].sort();
console.log(`| tarefa | ${arms.join(' | ')} |\n|---|${arms.map(() => '---').join('|')}|`);
for (const [t, g] of [...by(rs, r => r.task)].sort()) console.log(`| ${t} | ${arms.map(a => { const x = g.filter(r => `${r.arm}/${r.mode}` === a); return x.length ? `${x.filter(r => r.pass).length}/${x.length}` : '·'; }).join(' | ')} |`);
console.log(`\nTotal gasto: US$ ${rs.reduce((s, r) => s + (r.cost || 0), 0).toFixed(2)} em ${rs.length} execuções`);
