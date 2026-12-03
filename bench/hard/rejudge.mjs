// uso: node rejudge.mjs <tarefa> <modelo> <rep>  -> reexecuta os testes ocultos sobre a solução guardada e mostra as falhas
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawnSync } from 'node:child_process';
const [t, m, rep = '0'] = process.argv.slice(2); const here = import.meta.dirname;
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rj-')); const td = path.join(here, 'tasks', t);
fs.cpSync(path.join(td, 'workspace'), d, { recursive: true }); fs.cpSync(path.join(here, 'data/solutions', `${t}-${m}-${rep}`), path.join(d, 'src'), { recursive: true });
fs.copyFileSync(path.join(td, 'hidden/hidden.test.js'), path.join(d, 'test/hidden.test.js'));
const r = spawnSync('node', ['--test', 'test/hidden.test.js'], { cwd: d, encoding: 'utf8' });
console.log((r.stdout + r.stderr).split('\n').filter(l => /^\s*(not ok|error:|message|expected|actual|\+|-)\s/.test(l) || /SELECT/.test(l) || /AssertionError|Error:/.test(l)).slice(0, 25).join('\n'));
