import { spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const STATE = path.join(tmpdir(), `fuzz-diff-state-${process.pid}.json`);

if (!process.argv.includes('--child')) {
  const stateFile = path.join(tmpdir(), `fuzz-diff-state-child.json`);
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--child', stateFile], {
    stdio: ['ignore', 'inherit', 'inherit'], timeout: 25000, killSignal: 'SIGKILL', maxBuffer: 1 << 26,
  });
  if (r.error || r.signal) {
    console.log('FALHA: timeout/travamento ou crash da implementação (', r.signal || r.error?.message, ')');
    if (existsSync(stateFile)) console.log('última entrada em execução:', readFileSync(stateFile, 'utf8'));
    process.exit(1);
  }
  try { unlinkSync(stateFile); } catch {}
  process.exit(r.status === 0 ? 0 : 1);
}

const stateFile = process.argv[process.argv.indexOf('--child') + 1];
const impl = await import(pathToFileURL(path.join(here, '..', 'src', 'diff.js')).href);
const { diff, patch, invert, hunks } = impl;
const START = Date.now();

// PRNG mulberry32
let seed = 0xC0FFEE;
function rnd() {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (n) => Math.floor(rnd() * n);

function lcsLen(a, b) {
  let prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++)
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return prev[b.length];
}

// valida ops contra a,b; retorna string de erro ou null
function validate(a, b, ops) {
  if (!Array.isArray(ops)) return 'diff não devolveu array';
  let i = 0, j = 0, cost = 0;
  for (const [k, op] of ops.entries()) {
    if (!op || typeof op.line !== 'string' || !['equal', 'delete', 'insert'].includes(op.type)) return `op ${k} malformada: ${JSON.stringify(op)}`;
    if (op.type === 'equal') {
      if (i >= a.length || j >= b.length || a[i] !== op.line || b[j] !== op.line) return `op ${k} equal não casa`;
      i++; j++;
    } else if (op.type === 'delete') {
      if (i >= a.length || a[i] !== op.line) return `op ${k} delete não casa`;
      i++; cost++;
    } else {
      if (j >= b.length || b[j] !== op.line) return `op ${k} insert não casa`;
      j++; cost++;
    }
  }
  if (i !== a.length || j !== b.length) return 'linhas não totalmente consumidas';
  return null;
}

// hunks de referência (ingênuo)
function refHunks(ops, context) {
  const idx = [];
  ops.forEach((o, k) => { if (o.type !== 'equal') idx.push(k); });
  if (!idx.length) return [];
  const groups = [];
  let s = idx[0], e = idx[0];
  for (let q = 1; q < idx.length; q++) {
    const gap = idx[q] - e - 1;
    if (gap <= 2 * context) e = idx[q];
    else { groups.push([s, e]); s = e = idx[q]; }
  }
  groups.push([s, e]);
  // a/b consumidos antes de cada op
  const ca = [0], cb = [0];
  for (const o of ops) {
    ca.push(ca.at(-1) + (o.type !== 'insert' ? 1 : 0));
    cb.push(cb.at(-1) + (o.type !== 'delete' ? 1 : 0));
  }
  return groups.map(([s, e]) => {
    const from = Math.max(0, s - context), to = Math.min(ops.length, e + 1 + context);
    const aCount = ca[to] - ca[from], bCount = cb[to] - cb[from];
    return {
      aStart: ca[from] + (aCount > 0 ? 1 : 0), aCount,
      bStart: cb[from] + (bCount > 0 ? 1 : 0), bCount,
      ops: ops.slice(from, to).map((o) => ({ type: o.type, line: o.line })),
    };
  });
}

function norm(h) {
  return JSON.stringify(h.map((x) => ({ aStart: x.aStart, aCount: x.aCount, bStart: x.bStart, bCount: x.bCount, ops: x.ops.map((o) => ({ type: o.type, line: o.line })) })));
}

function checkHunks(ops, context) {
  const got = context === undefined ? hunks(ops) : hunks(ops, context);
  const exp = refHunks(ops, context === undefined ? 3 : context);
  if (norm(got) !== norm(exp)) return `hunks(ctx=${context}) obtido ${norm(got)} esperado ${norm(exp)}`;
  return null;
}

function checkPair(a, b) {
  const ops = diff(a, b);
  const v = validate(a, b, ops);
  if (v) return v;
  const cost = ops.filter((o) => o.type !== 'equal').length;
  const exp = a.length + b.length - 2 * lcsLen(a, b);
  if (cost !== exp) return `não mínimo: custo ${cost}, esperado ${exp}`;
  const p = patch(a, ops);
  if (JSON.stringify(p) !== JSON.stringify(b)) return `patch(a,ops) = ${JSON.stringify(p)}`;
  const inv = invert(ops);
  if (JSON.stringify(inv.map((o) => o.type)) !== JSON.stringify(ops.map((o) => o.type === 'equal' ? 'equal' : o.type === 'delete' ? 'insert' : 'delete')))
    return 'invert errado';
  if (JSON.stringify(patch(b, inv)) !== JSON.stringify(a)) return 'patch(b, invert(ops)) != a';
  if (ops.some((o) => o.type !== 'equal' && false)) return null;
  for (const c of [0, 1, 2, 3]) { const h = checkHunks(ops, c); if (h) return h; }
  const h = checkHunks(ops, undefined); if (h) return h;
  // patch deve rejeitar ops que não casam
  if (a.length > 0) {
    const bad = ops.map((o) => ({ ...o }));
    const k = bad.findIndex((o) => o.type !== 'insert');
    bad[k].line = bad[k].line + '#x';
    let threw = false;
    try { patch(a, bad); } catch { threw = true; }
    if (!threw) return 'patch não lançou com linha divergente';
    threw = false;
    try { patch(a.slice(1), ops); } catch { threw = true; }
    if (!threw) return 'patch não lançou com a mais curto';
    threw = false;
    try { patch([...a, 'extra'], ops); } catch { threw = true; }
    if (!threw) return 'patch não lançou com a mais longo (sobra)';
  }
  return null;
}

function safe(fn, ...args) {
  try { return fn(...args); } catch (e) { return `exceção: ${e && e.message}`; }
}

function shrinkPair(a, b, f) {
  let changed = true;
  while (changed) {
    changed = false;
    for (const which of [0, 1]) {
      const arr = which ? b : a;
      for (let k = 0; k < arr.length; k++) {
        const c = arr.slice(0, k).concat(arr.slice(k + 1));
        const [na, nb] = which ? [a, c] : [c, b];
        if (safe(f, na, nb)) { a = na; b = nb; changed = true; break; }
      }
      if (changed) break;
    }
  }
  return [a, b];
}

function fail(msg) { console.log('FALHA:', msg); process.exit(1); }
function mark(x) { writeFileSync(stateFile, JSON.stringify(x)); }

function genLines(n, alpha) { return Array.from({ length: n }, () => String.fromCharCode(97 + ri(alpha))); }
function mutate(a, alpha) {
  const b = a.slice();
  const k = ri(4);
  for (let q = 0; q < k; q++) {
    const r = ri(3), p = ri(b.length + 1);
    if (r === 0) b.splice(p, 0, String.fromCharCode(97 + ri(alpha)));
    else if (r === 1 && b.length) b.splice(Math.min(p, b.length - 1), 1);
    else if (b.length) b[Math.min(p, b.length - 1)] = String.fromCharCode(97 + ri(alpha));
  }
  return b;
}

// 1) bordas fixas
const fixed = [[[], []], [[], ['a']], [['a'], []], [['a'], ['a']], [['a', 'a', 'a'], ['a']], [['', ''], ['']], [['a', 'b'], ['b', 'a']], [['x y', 'é', '\t'], ['é', '\t', 'x y']]];
for (const [a, b] of fixed) {
  mark({ a, b });
  const e = safe(checkPair, a, b);
  if (e) fail(`${e}\n a=${JSON.stringify(a)}\n b=${JSON.stringify(b)}`);
}
if (safe(() => hunks(diff(['a', 'b'], ['a', 'b']))).length !== 0) fail('hunks sem alterações deve ser []');

// 2) aleatório pequeno diferencial
let iter = 0;
while (Date.now() - START < 9000 && iter < 60000) {
  iter++;
  const alpha = 1 + ri(4);
  let a = genLines(ri(14), alpha);
  let b = rnd() < 0.5 ? mutate(a, alpha) : genLines(ri(14), alpha);
  mark({ a, b });
  const e = safe(checkPair, a, b);
  if (e) {
    [a, b] = shrinkPair(a, b, checkPair);
    fail(`${safe(checkPair, a, b)}\n a=${JSON.stringify(a)}\n b=${JSON.stringify(b)}`);
  }
}

// 3) hunks em ops arbitrários (válidos, não necessariamente mínimos), contextos variados
for (let it = 0; it < 4000 && Date.now() - START < 12000; it++) {
  const n = ri(40), ops = [];
  const pc = rnd();
  for (let k = 0; k < n; k++) {
    const r = rnd();
    ops.push({ type: r < pc ? 'equal' : r < pc + (1 - pc) / 2 ? 'delete' : 'insert', line: String.fromCharCode(97 + ri(3)) });
  }
  const ctx = ri(5);
  mark({ ops, ctx });
  const e = safe(checkHunks, ops, ctx);
  if (e) {
    let cur = ops;
    for (let ch = true; ch;) { ch = false; for (let k = 0; k < cur.length; k++) { const c = cur.slice(0, k).concat(cur.slice(k + 1)); if (safe(checkHunks, c, ctx)) { cur = c; ch = true; break; } } }
    fail(`${safe(checkHunks, cur, ctx)}\n ops=${JSON.stringify(cur)} context=${ctx}`);
  }
}

// 4) desempenho: grande com poucas alterações (linhas únicas => LCS conhecido)
{
  const n = 20000;
  const a = Array.from({ length: n }, (_, i) => 'line ' + i);
  const b = a.slice();
  const k = 8;
  let removed = 0;
  for (let q = 0; q < k; q++) {
    const p = ri(b.length);
    b.splice(p, 1); removed++;
    b.splice(ri(b.length), 0, 'new ' + q);
  }
  mark('perf 20000');
  const t = Date.now();
  const ops = diff(a, b);
  const dt = Date.now() - t;
  const v = validate(a, b, ops);
  if (v) fail('perf grande: ' + v);
  const cost = ops.filter((o) => o.type !== 'equal').length;
  if (cost !== 2 * k) fail(`perf grande: custo ${cost}, esperado ${2 * k}`);
  if (dt > 2000) fail(`perf grande: ${dt}ms > 2000ms`);
  if (JSON.stringify(patch(a, ops)) !== JSON.stringify(b)) fail('perf grande: patch incorreto');
  const h = checkHunks(ops, 3);
  if (h) fail('perf grande hunks: ' + h.slice(0, 500));
  // com linhas repetidas
  const a2 = Array.from({ length: n }, () => 'r' + ri(50));
  const b2 = a2.slice(); for (let q = 0; q < 5; q++) b2.splice(ri(b2.length), 1);
  mark('perf 20000 rep');
  const t2 = Date.now();
  const o2 = diff(a2, b2);
  if (Date.now() - t2 > 2000) fail(`perf repetidas: ${Date.now() - t2}ms`);
  const v2 = validate(a2, b2, o2);
  if (v2) fail('perf repetidas: ' + v2);
  if (o2.filter((o) => o.type !== 'equal').length > 5) fail('perf repetidas: custo > 5 (5 deleções bastam)');
}
{
  const a = Array.from({ length: 1500 }, (_, i) => 'a' + i);
  const b = Array.from({ length: 1500 }, (_, i) => 'b' + i);
  mark('perf 1500 distintos');
  const t = Date.now();
  const ops = diff(a, b);
  const dt = Date.now() - t;
  const v = validate(a, b, ops);
  if (v) fail('perf distintos: ' + v);
  if (ops.length !== 3000) fail(`perf distintos: ${ops.length} ops`);
  if (dt > 5000) fail(`perf distintos: ${dt}ms`);
}
console.log(`ok (${iter} casos pequenos)`);
