#!/usr/bin/env node
// Confere que cada tarefa de bench/multi é viável e não trivial:
//   referência passa nos testes visíveis e ocultos; esqueleto (workspace) falha nos ocultos.
// uso: node bench/multi/validate.mjs [prefixo-da-tarefa] [--verbose]
// meta.json pode ter "reference": "overlay" (a referência só traz os arquivos corrigidos e é copiada por cima
// do workspace, caso de m5) ou "replace" (padrão: src/ do workspace é trocado inteiro por reference/src).
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawnSync } from 'node:child_process';

const root = path.join(import.meta.dirname, 'tasks');
const verbose = process.argv.includes('--verbose');
const only = process.argv.slice(2).find(a => !a.startsWith('--'));
const tap = o => ({ pass: +(/# pass (\d+)/.exec(o) || [])[1] || 0, fail: +(/# fail (\d+)/.exec(o) || [])[1] || 0 });

function countLines(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) n += countLines(p); else if (p.endsWith('.js')) n += fs.readFileSync(p, 'utf8').split('\n').length;
  }
  return n;
}

export function prepare(taskDir, useRef) {
  const meta = JSON.parse(fs.readFileSync(path.join(taskDir, 'meta.json'), 'utf8'));
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-'));
  fs.cpSync(path.join(taskDir, 'workspace'), d, { recursive: true });
  if (useRef) {
    if (meta.reference !== 'overlay') fs.rmSync(path.join(d, 'src'), { recursive: true, force: true });
    fs.cpSync(path.join(taskDir, 'reference'), d, { recursive: true });
  }
  fs.copyFileSync(path.join(taskDir, 'hidden/hidden.test.js'), path.join(d, 'test/hidden.test.js'));
  return d;
}

function runTests(d, file) {
  const r = spawnSync('node', ['--test', '--test-timeout=30000', '--test-reporter=tap', file], { cwd: d, encoding: 'utf8', timeout: 120000 });
  const out = (r.stdout || '') + (r.stderr || '');
  return { ok: r.status === 0, ...tap(out), out };
}

let bad = 0;
for (const id of fs.readdirSync(root).sort().filter(d => !only || d.startsWith(only))) {
  const t = path.join(root, id);
  const res = {};
  for (const useRef of [true, false]) {
    const d = prepare(t, useRef);
    res[useRef ? 'ref' : 'stub'] = { hidden: runTests(d, 'test/hidden.test.js'), visible: runTests(d, 'test/visible.test.js') };
    fs.rmSync(d, { recursive: true, force: true });
  }
  const { ref, stub } = res;
  const refLoc = countLines(path.join(t, 'reference/src'));
  const wsLoc = countLines(path.join(t, 'workspace/src'));
  const ok = ref.hidden.ok && ref.visible.ok && !stub.hidden.ok && ref.hidden.pass >= 25;
  if (!ok) bad++;
  console.log(`${ok ? 'OK ' : 'ERRO'} ${id}: referência oculto ${ref.hidden.pass}/${ref.hidden.pass + ref.hidden.fail} visível ${ref.visible.pass}/${ref.visible.pass + ref.visible.fail}` +
    ` | esqueleto oculto ${stub.hidden.pass}/${stub.hidden.pass + stub.hidden.fail} visível ${stub.visible.pass}/${stub.visible.pass + stub.visible.fail}` +
    ` | linhas: referência ${refLoc}, workspace ${wsLoc}`);
  if (!ref.hidden.ok || !ref.visible.ok || verbose) {
    const lines = (ref.hidden.out + ref.visible.out).split('\n');
    const show = lines.filter(l => /^not ok|^\s+(error|expected|actual|message):|AssertionError|Error \[|at .*\.js:\d+/.test(l)).slice(0, verbose ? 80 : 30);
    if (show.length) console.log(show.join('\n'));
  }
}
if (bad) { console.log(`${bad} tarefa(s) com problema`); process.exitCode = 1; }
