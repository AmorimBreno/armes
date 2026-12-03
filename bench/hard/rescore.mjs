// Reavalia com os testes ocultos ATUAIS as soluções já guardadas (útil depois de corrigir um teste). uso: node rescore.mjs [prefixo-da-tarefa]
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawnSync } from 'node:child_process';
const here = import.meta.dirname, f = path.join(here, 'data/runs.jsonl'), only = process.argv[2] || '';
const runs = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
for (const r of runs) {
  if (!r.task.startsWith(only)) continue;
  const td = path.join(here, 'tasks', r.task), sol = path.join(here, 'data/solutions', `${r.task}-${r.model}-${r.rep}`); if (!fs.existsSync(sol)) continue;
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-')); fs.cpSync(path.join(td, 'workspace'), d, { recursive: true }); fs.cpSync(sol, path.join(d, 'src'), { recursive: true });
  fs.copyFileSync(path.join(td, 'hidden/hidden.test.js'), path.join(d, 'test/hidden.test.js'));
  const p = spawnSync('node', ['--no-warnings', '--test', '--test-reporter=tap', 'test/hidden.test.js'], { cwd: d, encoding: 'utf8', timeout: 120000 });
  const o = p.stdout || ''; const pass = +(/# pass (\d+)/.exec(o) || [])[1] || 0, fail = +(/# fail (\d+)/.exec(o) || [])[1] || 0;
  const meta = JSON.parse(fs.readFileSync(path.join(td, 'meta.json'), 'utf8')); let forb = false;
  if (meta.forbid) { const re = new RegExp(meta.forbid); for (const x of fs.readdirSync(sol)) if (re.test(fs.readFileSync(path.join(sol, x), 'utf8'))) forb = true; }
  const was = r.hiddenPass; r.hiddenPass = p.status === 0 && !forb; r.forbidden = forb; r.hiddenTestsPass = pass; r.hiddenTestsFail = fail; if (r.hiddenPass) delete r.hiddenTail;
  console.log(r.task, r.model, r.rep, was, '->', r.hiddenPass, `${pass}/${pass + fail}`, p.status === null ? '(timeout)' : '');
}
fs.writeFileSync(f, runs.map(r => JSON.stringify(r)).join('\n') + '\n');
