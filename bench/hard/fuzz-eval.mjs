#!/usr/bin/env node
// T8: roda os fuzzers gerados (fuzz/<modelo>/<tarefa>.mjs) contra a referência (validação) e as 96 soluções guardadas,
// e compara com os testes ocultos. Custo de API: zero (o fuzzer já foi gerado). uso: node bench/hard/fuzz-eval.mjs [--gen sonnet]
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const gen = arg('gen', 'sonnet'); const here = import.meta.dirname;
const runs = fs.readFileSync(path.join(here, 'data/runs.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
function fuzz(task, srcDir) {
  return new Promise(res => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fzv-')); fs.cpSync(path.join(here, 'tasks', task, 'workspace'), d, { recursive: true });
    fs.rmSync(path.join(d, 'src'), { recursive: true, force: true }); fs.cpSync(srcDir, path.join(d, 'src'), { recursive: true });
    fs.mkdirSync(path.join(d, 'fuzz')); fs.copyFileSync(path.join(here, 'fuzz', gen, task + '.mjs'), path.join(d, 'fuzz/fuzz.mjs'));
    const t0 = Date.now(); const p = spawn('node', ['--no-warnings', 'fuzz/fuzz.mjs'], { cwd: d }); let o = '';
    p.stdout.on('data', x => o += x); p.stderr.on('data', x => o += x);
    const k = setTimeout(() => p.kill('SIGKILL'), 60000);
    p.on('close', code => { clearTimeout(k); fs.rmSync(d, { recursive: true, force: true }); res({ pass: code === 0, timeout: Date.now() - t0 >= 60000, ms: Date.now() - t0, out: o.slice(0, 2500), perfOnly: code !== 0 && /(obtido|got)\s*:\s*(travamento|travou)|travamento ou loop/i.test(o) && !/FALHA[^\n]*\n[^\n]*\n?[^\n]*\n?[^\n]*obtido\s*:\s*(?!travamento|travou)/i.test(o) }); });
  });
}
const jobs = [];
for (const t of fs.readdirSync(path.join(here, 'tasks')).sort()) jobs.push({ t, id: 'REF', src: path.join(here, 'tasks', t, 'reference/src'), hidden: true });
for (const r of runs) jobs.push({ t: r.task, id: `${r.model}-${r.rep}`, src: path.join(here, 'data/solutions', `${r.task}-${r.model}-${r.rep}`), hidden: r.hiddenPass, model: r.model });
const results = []; let n = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (n < jobs.length) { const j = jobs[n++]; const r = await fuzz(j.t, j.src); results.push({ ...j, ...r }); } }));
for (const r of results) r.soft = r.pass || r.perfOnly;
fs.writeFileSync(path.join(here, `fuzz/results-${gen}.json`), JSON.stringify(results, null, 1));
for (const r of results) r.soft = r.pass || r.perfOnly;
const ref = results.filter(r => r.id === 'REF'), sol = results.filter(r => r.id !== 'REF');
console.log('referência: fuzzer passa em', ref.filter(r => r.soft).length, '/', ref.length, '→ falhas:', ref.filter(r => !r.soft).map(r => r.t).join(', ') || '-');
const bad = sol.filter(r => !r.hidden), good = sol.filter(r => r.hidden);
console.log(`soluções incorretas (oculto): ${bad.length}; fuzz pegou ${bad.filter(r => !r.soft).length}; falsos aceites ${bad.filter(r => r.soft).length}`);
console.log(`soluções corretas: ${good.length}; fuzz reprovou ${good.filter(r => !r.soft).length} (falsos rejeites ${(100 * good.filter(r => !r.soft).length / good.length).toFixed(1)}%)`);
for (const r of [...bad.filter(r => r.soft), ...good.filter(r => !r.soft)]) console.log(r.hidden ? 'FALSO REJEITE' : 'FALSO ACEITE', r.t, r.id, r.timeout ? '(timeout)' : '', r.out.replace(/\n/g, ' | ').slice(0, 200));
