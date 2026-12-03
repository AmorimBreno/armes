#!/usr/bin/env node
// Lê data/runs.jsonl e calcula, por tarefa e no total: sucesso, custo e tempo de cada modelo direto,
// e das cascatas (tenta o modelo barato; se o verificador VISÍVEL passa, aceita; senão escala).
// A cascata é calculada exatamente, enumerando todas as combinações de uma execução por nível (tentativas independentes).
import fs from 'node:fs'; import path from 'node:path';
const here = import.meta.dirname;
const runs = fs.readFileSync(path.join(here, 'data/runs.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const tasks = [...new Set(runs.map(r => r.task))].sort();
const by = (t, m) => runs.filter(r => r.task === t && r.model === m);
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN;
const MODELS = ['haiku', 'sonnet', 'opus'];

// cada estratégia é uma lista de níveis; o último nível é aceito sem verificação (é a última tentativa)
const STRATS = {
  'Haiku direto': ['haiku'], 'Sonnet direto': ['sonnet'], 'Opus direto': ['opus'],
  'Cascata H→S→O': ['haiku', 'sonnet', 'opus'], 'Cascata H→O': ['haiku', 'opus'], 'Cascata S→O': ['sonnet', 'opus'], 'Cascata H→S': ['haiku', 'sonnet'],
  'Cascata H→S→O, verificador forte*': ['haiku', 'sonnet', 'opus', 'hiddenPass'], 'Cascata H→O, verificador forte*': ['haiku', 'opus', 'hiddenPass'],
};
function evalStrategy(levels, t, gate = 'visiblePass') {
  const pools = levels.map(m => by(t, m)); if (pools.some(p => !p.length)) return null;
  let n = 0, ok = 0, cost = 0, time = 0, esc = 0, falsePos = 0;
  const go = (i, acc) => {
    for (const r of pools[i]) {
      const a = { cost: acc.cost + r.cost, time: acc.time + r.durationMs, esc: acc.esc + (i > 0 ? 1 : 0) };
      if (i === levels.length - 1 || r.visiblePass) { n++; ok += r.hiddenPass ? 1 : 0; cost += a.cost; time += a.time; esc += a.esc; if (r.visiblePass && !r.hiddenPass) falsePos++; }
      else go(i + 1, a);
    }
  };
  // pesos: cada combinação de nível i tem peso proporcional ao produto dos tamanhos dos níveis não alcançados; para simplificar, usamos média ponderada exata:
  const weighted = (i, acc, w) => {
    let res = { w: 0, ok: 0, cost: 0, time: 0, esc: 0, fp: 0 };
    for (const r of pools[i]) {
      const a = { cost: acc.cost + r.cost, time: acc.time + r.durationMs };
      const wi = w / pools[i].length;
      if (i === levels.length - 1 || r[gate]) { res.w += wi; res.ok += wi * (r.hiddenPass ? 1 : 0); res.cost += wi * a.cost; res.time += wi * a.time; res.esc += wi * i; res.fp += wi * (r[gate] && !r.hiddenPass ? 1 : 0); }
      else { const s = weighted(i + 1, a, wi); for (const k in res) res[k] += s[k]; }
    }
    return res;
  };
  const r = weighted(0, { cost: 0, time: 0 }, 1);
  return { success: r.ok / r.w, cost: r.cost / r.w, time: r.time / r.w, levelsUsed: r.esc / r.w + 1, falsePos: r.fp / r.w };
}
const rows = [];
for (const [name, lv] of Object.entries(STRATS)) {
  const gate = lv.at(-1) === 'hiddenPass' ? 'hiddenPass' : 'visiblePass'; const lvl = gate === 'hiddenPass' ? lv.slice(0, -1) : lv; const per = tasks.map(t => evalStrategy(lvl, t, gate)); if (per.some(x => !x)) continue;
  rows.push({ name, success: mean(per.map(p => p.success)), cost: mean(per.map(p => p.cost)), time: mean(per.map(p => p.time)) / 1000, levels: mean(per.map(p => p.levelsUsed)), falsePos: mean(per.map(p => p.falsePos)), perTask: per });
}
const L = [];
L.push('## Por modelo e tarefa (hidden = passou nos testes ocultos; vis = passou nos visíveis)\n');
L.push('| tarefa | modelo | n | oculto | visível | custo médio (US$) | tempo médio (s) | turnos | testes ocultos (média) |');
L.push('|---|---|---|---|---|---|---|---|---|');
for (const t of tasks) for (const m of MODELS) { const r = by(t, m); if (!r.length) continue; L.push(`| ${t} | ${m} | ${r.length} | ${r.filter(x => x.hiddenPass).length}/${r.length} | ${r.filter(x => x.visiblePass).length}/${r.length} | ${mean(r.map(x => x.cost)).toFixed(3)} | ${(mean(r.map(x => x.durationMs)) / 1000).toFixed(0)} | ${mean(r.map(x => x.turns ?? 0)).toFixed(0)} | ${mean(r.map(x => x.hiddenTestsPass)).toFixed(1)}/${mean(r.map(x => x.hiddenTestsPass + x.hiddenTestsFail)).toFixed(1)} |`); }
L.push('\n## Totais por modelo\n');
L.push('| modelo | execuções | sucesso (oculto) | custo médio/tarefa (US$) | tempo médio (s) | falso positivo do verificador visível |');
L.push('|---|---|---|---|---|---|');
for (const m of MODELS) { const r = runs.filter(x => x.model === m); if (!r.length) continue; const vp = r.filter(x => x.visiblePass); L.push(`| ${m} | ${r.length} | ${(100 * r.filter(x => x.hiddenPass).length / r.length).toFixed(0)}% | ${mean(r.map(x => x.cost)).toFixed(3)} | ${(mean(r.map(x => x.durationMs)) / 1000).toFixed(0)} | ${vp.length ? vp.filter(x => !x.hiddenPass).length + '/' + vp.length : '-'} |`); }
L.push('\n## Estratégias (média sobre as tarefas, cada tarefa com peso igual)\n');
L.push('| estratégia | sucesso | custo/tarefa (US$) | economia vs Opus direto | tempo/tarefa (s) | níveis usados | falsos aceites |');
L.push('|---|---|---|---|---|---|---|');
const opus = rows.find(r => r.name === 'Opus direto');
for (const r of rows) L.push(`| ${r.name} | ${(100 * r.success).toFixed(0)}% | ${r.cost.toFixed(3)} | ${opus ? (100 * (1 - r.cost / opus.cost)).toFixed(0) + '%' : '-'} | ${r.time.toFixed(0)} | ${r.levels.toFixed(2)} | ${(100 * r.falsePos).toFixed(0)}% |`);
L.push('\n## Estratégias por tarefa (sucesso / custo US$)\n');
L.push('| tarefa | ' + rows.map(r => r.name).join(' | ') + ' |'); L.push('|---|' + rows.map(() => '---').join('|') + '|');
tasks.forEach((t, i) => L.push(`| ${t} | ` + rows.map(r => `${(100 * r.perTask[i].success).toFixed(0)}% / ${r.perTask[i].cost.toFixed(2)}`).join(' | ') + ' |'));
L.push('\n*verificador forte = oráculo: usa os testes ocultos como porta de aceite (limite superior do que um bom verificador, como testes gerados pelo próprio agente, poderia dar).');
L.push(`\nTotal gasto nas execuções: US$ ${runs.reduce((s, r) => s + r.cost, 0).toFixed(2)} em ${runs.length} execuções. Adulterações do teste visível: ${runs.filter(r => r.tampered).length}. Violações de regra (uso de biblioteca proibida): ${runs.filter(r => r.forbidden).length}.`);
fs.writeFileSync(path.join(here, 'data/summary.md'), L.join('\n') + '\n');
fs.writeFileSync(path.join(here, 'data/summary.json'), JSON.stringify({ rows: rows.map(({ perTask, ...r }) => r) }, null, 1));
console.log(L.join('\n'));
