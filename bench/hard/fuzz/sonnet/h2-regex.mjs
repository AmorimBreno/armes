// Fuzzer diferencial do motor de regex: compara src/regex.js com RegExp nativo.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const SEED = 20240607;
const SOFT_MS = 14000;   // tempo de fuzz no worker
const HARD_MS = 19000;   // limite total
const STALL_MS = 2500;   // um caso sem terminar = travamento
const SELF = fileURLToPath(import.meta.url);
const IMPL = process.env.FUZZ_IMPL
  ? pathToFileURL(path.resolve(process.env.FUZZ_IMPL)).href
  : pathToFileURL(path.resolve(path.dirname(SELF), '../src/regex.js')).href;

// ---------- PRNG ----------
function rng(a, b) {
  let s = (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- AST ----------
// ch{c} any esc{s} cls{neg,items} anchor{s} backref{n} group{kind,node} quant{node,min,max,lazy} seq{xs} alt{xs}
const LITS = ['a', 'a', 'a', 'b', 'b', 'b', 'c', 'A', 'B', '1', '_', ' ', '\n', 'é', 'É', '-', ' '];
const ESCS = ['\\d', '\\D', '\\w', '\\W', '\\s', '\\S', '\\n', '\\t', '\\r', '\\f', '\\v', '(?:\\0)', '\\x41', '\\x61',
  '\\u0062', '\\.', '\\*', '\\(', '\\[', '\\\\', '\\/', '\\-', '\\+', '\\?', '\\|', '\\^', '\\$', '\\{', '\\}', '\\]', '\\)'];
const CESCS = ['\\d', '\\D', '\\w', '\\W', '\\s', '\\S', '\\b', '\\n', '\\t', '\\x41', '\\u0062', '\\-', '\\.', '\\\\', '\\]', '\\^'];
const CCH = ['a', 'b', 'c', 'A', 'B', '1', '_', ' ', '-', 'é', 'x'];
const RANGES = [['a', 'c'], ['a', 'z'], ['A', 'Z'], ['0', '9'], ['A', 'b'], ['b', 'b'], ['1', 'a']];
const ANCH = ['^', '$', '\\b', '\\B'];
const STRCH = ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'c', 'A', 'B', '1', '_', ' ', '\n', '\r', 'é', 'É', '-', '.', ' ', ' ', '﻿', 'x', '0', 'Z', '\t'];

function genNode(r, d) {
  const pick = a => a[Math.floor(r() * a.length)];
  const atom = () => {
    const x = r();
    if (x < 0.34) return { t: 'ch', c: pick(LITS) };
    if (x < 0.44) return { t: 'any' };
    if (x < 0.54) return { t: 'esc', s: pick(ESCS) };
    if (x < 0.68) return genClass(r);
    if (x < 0.74) return { t: 'backref', n: 1 + Math.floor(r() * 4) };
    if (d <= 0) return { t: 'ch', c: pick(LITS) };
    return { t: 'group', kind: r() < 0.65 ? 'cap' : 'nc', node: genNode(r, d - 1) };
  };
  const item = () => {
    const x = r();
    if (x < 0.1) return { t: 'anchor', s: pick(ANCH) };
    if (x < 0.18 && d > 0) return { t: 'group', kind: r() < 0.5 ? 'la' : 'nla', node: genNode(r, d - 1) };
    let a = atom();
    if (r() < 0.38) {
      const q = r();
      let min, max, lazy = r() < 0.3;
      if (q < 0.25) { min = 0; max = Infinity; }
      else if (q < 0.45) { min = 1; max = Infinity; }
      else if (q < 0.65) { min = 0; max = 1; }
      else if (q < 0.75) { min = max = Math.floor(r() * 4); }
      else if (q < 0.85) { min = Math.floor(r() * 3); max = Infinity; }
      else { min = Math.floor(r() * 3); max = min + Math.floor(r() * 3); }
      a = { t: 'quant', node: a, min, max, lazy };
    }
    return a;
  };
  const seq = () => {
    const n = Math.floor(r() * 4);
    const xs = [];
    for (let i = 0; i < n; i++) xs.push(item());
    return { t: 'seq', xs };
  };
  if (r() < 0.3) {
    const n = 2 + Math.floor(r() * 2);
    const xs = [];
    for (let i = 0; i < n; i++) xs.push(seq());
    return { t: 'alt', xs };
  }
  return seq();
}
function genClass(r) {
  const pick = a => a[Math.floor(r() * a.length)];
  const n = 1 + Math.floor(r() * 3);
  const items = [];
  for (let i = 0; i < n; i++) {
    const x = r();
    if (x < 0.4) items.push({ k: 'ch', c: pick(CCH) });
    else if (x < 0.65) { const [a, b] = pick(RANGES); items.push({ k: 'range', a, b }); }
    else items.push({ k: 'esc', s: pick(CESCS) });
  }
  return { t: 'cls', neg: r() < 0.3, items };
}

function countGroups(n) {
  switch (n.t) {
    case 'group': return (n.kind === 'cap' ? 1 : 0) + countGroups(n.node);
    case 'quant': return countGroups(n.node);
    case 'seq': case 'alt': return n.xs.reduce((s, x) => s + countGroups(x), 0);
    default: return 0;
  }
}
const ATOMIC = new Set(['ch', 'any', 'esc', 'cls', 'backref', 'group']);
function render(ast) {
  const total = countGroups(ast);
  const lit = c => {
    if (c === '\n') return '\\n';
    if (c === ' ') return '\\u2028';
    return c;
  };
  const cl = it => {
    if (it.k === 'esc') return it.s;
    if (it.k === 'range') return it.a + '-' + it.b;
    const c = it.c;
    if (c === '-') return '\\-';
    return lit(c);
  };
  const go = n => {
    switch (n.t) {
      case 'ch': return lit(n.c);
      case 'any': return '.';
      case 'esc': return n.s;
      case 'anchor': return n.s;
      case 'cls': return '[' + (n.neg ? '^' : '') + n.items.map(cl).join('') + ']';
      case 'backref': return total ? '(?:\\' + (((n.n - 1) % total) + 1) + ')' : '(?:)';
      case 'group': {
        const p = n.kind === 'cap' ? '(' : n.kind === 'nc' ? '(?:' : n.kind === 'la' ? '(?=' : '(?!';
        return p + go(n.node) + ')';
      }
      case 'quant': {
        let c = go(n.node);
        if (!ATOMIC.has(n.node.t) || (n.node.t === 'group' && (n.node.kind === 'la' || n.node.kind === 'nla'))) c = '(?:' + c + ')';
        let q;
        const { min, max } = n;
        if (max === Infinity) q = min === 0 ? '*' : min === 1 ? '+' : '{' + min + ',}';
        else if (min === 0 && max === 1) q = '?';
        else if (min === max) q = '{' + min + '}';
        else q = '{' + min + ',' + max + '}';
        return c + q + (n.lazy ? '?' : '');
      }
      case 'seq': return n.xs.map(go).join('');
      case 'alt': return n.xs.map(go).join('|');
    }
  };
  return go(ast);
}

function genCase(i) {
  const r = rng(SEED, i);
  const ast = genNode(r, 3);
  let flags = '';
  for (const f of 'ims') if (r() < 0.25) flags += f;
  const len = Math.floor(r() * 10);
  let str = '';
  for (let k = 0; k < len; k++) str += STRCH[Math.floor(r() * STRCH.length)];
  const start = r() < 0.5 ? 0 : Math.floor(r() * (len + 1));
  return { ast, flags, str, start };
}

// ---------- execução ----------
function oracle(pattern, flags, str, start) {
  const re = new RegExp(pattern, flags + 'g');
  re.lastIndex = start;
  const m = re.exec(str);
  if (!m) return null;
  return { index: m.index, end: m.index + m[0].length, captures: Array.from(m) };
}
const show = v => v === null ? 'null' : JSON.stringify(v, (k, x) => x === undefined ? '<undefined>' : x);
function same(a, b) {
  if (a === null || b === null) return a === b;
  if (a.index !== b.index || a.end !== b.end) return false;
  if (!Array.isArray(a.captures) || a.captures.length !== b.captures.length) return false;
  for (let i = 0; i < b.captures.length; i++) if (a.captures[i] !== b.captures[i]) return false;
  return true;
}
let compile;
// devolve null se ok, ou {pattern, flags, str, start, got, want}
function check(c) {
  const pattern = render(c.ast);
  let want;
  try { want = oracle(pattern, c.flags, c.str, c.start); } catch { return null; }
  let got;
  try {
    const re = compile(pattern, c.flags);
    got = c.start === 0 && c.useDefault ? re.exec(c.str) : re.exec(c.str, c.start);
    if (got !== null && (typeof got !== 'object' || !Array.isArray(got.captures))) got = { invalid: String(got) };
  } catch (e) {
    got = 'EXCEÇÃO: ' + (e && e.stack ? String(e.stack).split('\n').slice(0, 2).join(' | ') : e);
  }
  if (typeof got === 'string' || !same(got, want) || got?.invalid) {
    return { pattern, flags: c.flags, str: c.str, start: c.start, got: typeof got === 'string' ? got : show(got), want: show(want) };
  }
  return null;
}

// ---------- minimização ----------
function* nodeVariants(n) {
  switch (n.t) {
    case 'seq':
      for (let i = 0; i < n.xs.length; i++) {
        yield { ...n, xs: n.xs.filter((_, j) => j !== i) };
        for (const v of nodeVariants(n.xs[i])) yield { ...n, xs: n.xs.map((x, j) => j === i ? v : x) };
      }
      break;
    case 'alt':
      for (let i = 0; i < n.xs.length; i++) yield n.xs[i];
      for (let i = 0; i < n.xs.length; i++) {
        if (n.xs.length > 2) yield { ...n, xs: n.xs.filter((_, j) => j !== i) };
        for (const v of nodeVariants(n.xs[i])) yield { ...n, xs: n.xs.map((x, j) => j === i ? v : x) };
      }
      break;
    case 'group':
      yield n.node;
      if (n.kind !== 'nc') yield { ...n, kind: 'nc' };
      for (const v of nodeVariants(n.node)) yield { ...n, node: v };
      break;
    case 'quant':
      yield n.node;
      if (n.lazy) yield { ...n, lazy: false };
      if (n.min > 0) yield { ...n, min: n.min - 1 };
      if (n.max !== Infinity && n.max > n.min) yield { ...n, max: n.max - 1 };
      if (n.max === Infinity) yield { ...n, max: n.min + 1 };
      for (const v of nodeVariants(n.node)) yield { ...n, node: v };
      break;
    case 'cls':
      if (n.neg) yield { ...n, neg: false };
      if (n.items.length > 1) for (let i = 0; i < n.items.length; i++) yield { ...n, items: n.items.filter((_, j) => j !== i) };
      break;
    case 'esc': case 'any':
      yield { t: 'ch', c: 'a' };
      break;
    case 'ch':
      if (n.c !== 'a') yield { t: 'ch', c: 'a' };
      break;
    case 'backref':
      if (n.n > 1) yield { ...n, n: 1 };
      break;
  }
}
function shrink(c) {
  let cur = c, fail = check(c), tries = 0;
  const attempt = cand => {
    if (tries++ > 4000) return false;
    const f = check(cand);
    if (f) { cur = cand; fail = f; return true; }
    return false;
  };
  let progress = true;
  while (progress && tries < 4000) {
    progress = false;
    for (const v of nodeVariants(cur.ast)) if (attempt({ ...cur, ast: v })) { progress = true; break; }
    if (progress) continue;
    for (let i = 0; i < cur.str.length && !progress; i++)
      if (attempt({ ...cur, str: cur.str.slice(0, i) + cur.str.slice(i + 1), start: Math.min(cur.start, cur.str.length - 1) })) progress = true;
    if (progress) continue;
    if (cur.start > 0 && attempt({ ...cur, start: 0 })) progress = true;
    if (progress) continue;
    for (let i = 0; i < cur.flags.length && !progress; i++)
      if (attempt({ ...cur, flags: cur.flags.slice(0, i) + cur.flags.slice(i + 1) })) progress = true;
    if (progress) continue;
    for (let i = 0; i < cur.str.length && !progress; i++)
      if (cur.str[i] !== 'a' && attempt({ ...cur, str: cur.str.slice(0, i) + 'a' + cur.str.slice(i + 1) })) progress = true;
  }
  return fail;
}

// ---------- casos fixos ----------
const INVALID = [
  ['(a', ''], ['(?:a', ''], ['(?=a', ''], ['(?!a', ''], ['[a', ''], ['[', ''], ['*a', ''], ['+a', ''], ['?a', ''],
  ['a|*', ''], ['(*)', ''], ['a{2,1}', ''], ['a{3,2}?', ''], ['a\\', ''], ['\\', ''], ['(a)\\2', ''], ['\\1', ''],
  ['(a)(b)\\3', ''], ['a', 'g'], ['a', 'y'], ['a', 'u'], ['a', 'x'], ['a', 'd'], ['a', 'v'], ['a', 'I'],
];
const FIXED = [ // [padrão, flags, string, start]; todos comparados com o oráculo
  ['(a*)*', '', 'b', 0], ['(a*)+', '', 'b', 0], ['(z)((a+)?(b+)?(c))*', '', 'zaacbbbcac', 0],
  ['(a|ab)(c|bcd)(d*)', '', 'abcd', 0], ['(?:a?)*?b', '', 'aab', 0], ['(?=(a+))a*b\\1', '', 'baaabac', 0],
  ['(?!(a))\\1b', '', 'b', 0], ['(?=(a))\\1', '', 'a', 0], ['(a)|b', '', 'b', 0], ['(?:(a)|b)*', '', 'ab', 0],
  ['(a)\\1', '', 'aa', 0], ['\\1(a)', '', 'a', 0], ['(a*)b\\1+', '', 'baaaac', 0], ['(?:(a)|(b))+', '', 'ab', 0],
  ['^b', 'm', 'a\nb', 0], ['a$', 'm', 'a\r\nb', 0], ['^', 'm', 'a b', 1], ['^a', '', 'ba', 1], ['\\bb', '', 'ab b', 1],
  ['.', '', '\n\r  ', 0], ['.', 's', '\n', 0], ['[^a]', '', '\n', 0], ['\\s+', '', '        　﻿​x', 0],
  ['[\\b]', '', '\b', 0], ['[a-]', '', '-', 0], ['[-a]', '', '-', 0], ['a{0}', '', 'a', 0], ['a{2,}?', '', 'aaaa', 0],
  ['(a{1,2}?)(a*)', '', 'aaa', 0], ['A', 'i', 'a', 0], ['[a-c]+', 'i', 'xABCx', 0], ['\\u00e9', 'i', 'É', 0],
  ['(a)\\1', 'i', 'aA', 0], ['(?:)', '', '', 0], ['', '', 'abc', 2], ['a|ab', '', 'ab', 0], ['\\0', '', '\0', 0],
  ['\\x41\\u0042', '', 'AB', 0], ['(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)\\10', '', 'abcdefghijj', 0],
  ['(?:a|b)*?c', '', 'ababc', 0], ['x*', '', 'aaa', 3], ['\\B', '', 'ab', 1], ['\\b', '', '', 0],
];

// ---------- worker ----------
async function workerMain() {
  const { counter } = workerData;
  const cnt = new Int32Array(counter);
  ({ compile } = await import(IMPL));
  const post = o => parentPort.postMessage(o);
  const t0 = Date.now();
  // inválidos
  for (let i = 0; i < INVALID.length; i++) {
    Atomics.store(cnt, 0, -1 - i);
    const [p, f] = INVALID[i];
    let err = null, ok = false;
    try { compile(p, f); ok = true; } catch (e) { err = e; }
    if (ok || !(err instanceof SyntaxError))
      return post({ fail: { pattern: p, flags: f, str: '-', start: 0, got: ok ? 'não lançou' : 'lançou ' + (err && err.name) + ': ' + (err && err.message), want: 'SyntaxError' } });
  }
  for (let i = 0; i < FIXED.length; i++) {
    Atomics.store(cnt, 0, -1000 - i);
    const [p, f, s, st] = FIXED[i];
    const c = { ast: { t: 'seq', xs: [] }, flags: f, str: s, start: st };
    let want;
    try { want = oracle(p, f, s, st); } catch { continue; }
    let got;
    try { got = compile(p, f).exec(s, st); } catch (e) { got = 'EXCEÇÃO: ' + e; }
    if (typeof got === 'string' || !same(got, want))
      return post({ fail: { pattern: p, flags: f, str: s, start: st, got: typeof got === 'string' ? got : show(got), want: show(want) } });
  }
  // aleatórios
  let n = 0;
  for (let i = 0; ; i++) {
    if ((i & 63) === 0 && Date.now() - t0 > SOFT_MS) break;
    Atomics.store(cnt, 0, i);
    const c = genCase(i);
    c.useDefault = i % 7 === 0;
    const f = check(c);
    n++;
    if (f) {
      post({ fail: f, provisional: true });
      Atomics.store(cnt, 0, -2000000);
      return post({ fail: shrink(c) });
    }
  }
  post({ done: n });
}

// ---------- main ----------
function mainThread() {
  const sab = new SharedArrayBuffer(4);
  const cnt = new Int32Array(sab);
  const w = new Worker(SELF, { workerData: { counter: sab } });
  let prov = null, finished = false;
  const t0 = Date.now();
  const report = (f, why) => {
    console.log('FALHA' + (why ? ' (' + why + ')' : '') + ':');
    console.log('  padrão:  ' + JSON.stringify(f.pattern));
    console.log('  flags:   ' + JSON.stringify(f.flags));
    console.log('  string:  ' + JSON.stringify(f.str) + '  start=' + f.start);
    console.log('  obtido:  ' + f.got);
    console.log('  esperado:' + ' ' + f.want);
    finished = true;
    w.terminate().then(() => process.exit(1));
  };
  w.on('message', m => {
    if (finished) return;
    if (m.provisional) { prov = m.fail; return; }
    if (m.fail) return report(m.fail);
    if (m.done !== undefined) { finished = true; console.log('OK: ' + m.done + ' casos aleatórios + fixos conferiram'); w.terminate().then(() => process.exit(0)); }
  });
  w.on('error', e => { if (!finished) { console.log('FALHA: erro no worker: ' + (e && e.stack || e)); finished = true; process.exit(1); } });
  let last = -999999999, lastT = Date.now();
  setInterval(() => {
    if (finished) return;
    const v = Atomics.load(cnt, 0);
    const now = Date.now();
    if (v !== last) { last = v; lastT = now; }
    const stalled = now - lastT > STALL_MS;
    if (stalled || now - t0 > HARD_MS) {
      if (prov) return report(prov, 'mínimo não concluído a tempo');
      let f = { pattern: '?', flags: '', str: '', start: 0, got: 'travamento (> ' + STALL_MS + 'ms)', want: 'terminar' };
      if (v >= 0) { const c = genCase(v); f = { pattern: render(c.ast), flags: c.flags, str: c.str, start: c.start, got: 'travamento (> ' + STALL_MS + 'ms)', want: 'terminar' }; }
      else if (v > -1000) { const [p, fl] = INVALID[-1 - v]; f = { ...f, pattern: p, flags: fl }; }
      else if (v > -2000000) { const [p, fl, s, st] = FIXED[-1000 - v]; f = { ...f, pattern: p, flags: fl, str: s, start: st }; }
      report(f);
    }
  }, 200);
}

if (isMainThread) mainThread(); else workerMain();
