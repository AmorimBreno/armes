import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const SELF = fileURLToPath(import.meta.url);
const HARD_MS = 19000;

if (isMainThread) {
  const w = new Worker(SELF);
  let done = false;
  const finish = (code, msg) => { if (done) return; done = true; if (msg) console.log(msg); process.exit(code); };
  const timer = setTimeout(() => finish(1, 'FALHA: tempo esgotado/travamento da implementação (>19s)'), HARD_MS);
  w.on('message', (m) => { clearTimeout(timer); finish(m.ok ? 0 : 1, m.msg); });
  w.on('error', (e) => finish(1, 'FALHA: erro no worker: ' + (e && e.stack || e)));
  w.on('exit', (c) => finish(c === 0 ? 1 : 1, 'FALHA: worker terminou sem resultado'));
}

function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, int: (n) => Math.floor(next() * n) };
}

const num = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const CMPS = {
  default: { cmp: undefined, ref: num, gen: (r, R) => r.int(R) - (R >> 1) },
  wide: { cmp: num, ref: num, gen: (r) => r.int(2000001) - 1000000 },
  reverse: { cmp: (a, b) => num(b, a), ref: (a, b) => num(b, a), gen: (r, R) => r.int(R) },
  string: { cmp: undefined, ref: num, gen: (r, R) => 'k' + String(r.int(R)).padStart(3, '0') + (r.int(3) ? '' : 'x') },
  mod: { cmp: (a, b) => (a % 7) - (b % 7) || a - b, ref: (a, b) => (a % 7) - (b % 7) || a - b, gen: (r, R) => r.int(R) },
};

async function load() {
  const mod = await import(pathToFileURL(path.resolve(path.dirname(SELF), '../src/btree.js')).href);
  return mod.BTree;
}

function fmt(x) { try { return JSON.stringify(x); } catch { return String(x); } }

function checkInvariants(tree, t, ref, n) {
  const root = tree.root;
  if (!root) return 'root ausente';
  const leafDepths = new Set();
  let count = 0;
  const walk = (node, depth, isRoot, lo, hi) => {
    if (!Array.isArray(node.keys) || !Array.isArray(node.vals) || !Array.isArray(node.children)) return 'nó sem arrays keys/vals/children';
    const k = node.keys.length;
    if (node.vals.length !== k) return 'vals.length != keys.length';
    if (k > 2 * t - 1) return `nó com ${k} chaves > 2t-1 (${2 * t - 1})`;
    if (isRoot) { if (k < 1 && (n > 0 || node.children.length)) return 'raiz sem chaves (árvore não vazia ou com filhos)'; }
    else if (k < t - 1) return `nó não-raiz com ${k} chaves < t-1 (${t - 1})`;
    for (let i = 0; i < k; i++) {
      if (i && ref(node.keys[i - 1], node.keys[i]) >= 0) return 'chaves do nó não estritamente crescentes: ' + fmt(node.keys);
      if (lo !== undefined && ref(node.keys[i], lo.v) <= 0) return 'chave viola separação inferior: ' + fmt(node.keys[i]);
      if (hi !== undefined && ref(node.keys[i], hi.v) >= 0) return 'chave viola separação superior: ' + fmt(node.keys[i]);
    }
    count += k;
    if (node.children.length === 0) { leafDepths.add(depth); return null; }
    if (node.children.length !== k + 1) return `nó interno com ${k} chaves e ${node.children.length} filhos`;
    for (let i = 0; i <= k; i++) {
      const e = walk(node.children[i], depth + 1, false, i > 0 ? { v: node.keys[i - 1] } : lo, i < k ? { v: node.keys[i] } : hi);
      if (e) return e;
    }
    return null;
  };
  const e = walk(root, 0, true, undefined, undefined);
  if (e) return e;
  if (leafDepths.size > 1) return 'folhas em profundidades diferentes: ' + [...leafDepths];
  if (count !== n) return `contagem de chaves na árvore ${count} != ${n}`;
  if (n === 0 && root.children.length) return 'árvore vazia com raiz não-folha';
  // altura mínima: após remoções, raiz com 0 chaves e 1 filho não pode existir (coberto por k<1)
  return null;
}

// executa cenário; retorna null ou {i, op, got, exp, what}
function run(BTree, sc) {
  const { t, cname, ops } = sc;
  const C = CMPS[cname];
  const ref = C.ref;
  let tree;
  const model = []; // [k,v] ordenado
  const find = (k) => { let lo = 0, hi = model.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ref(model[m][0], k) < 0) lo = m + 1; else hi = m; } return lo; };
  try { tree = C.cmp ? new BTree(t, C.cmp) : new BTree(t); } catch (e) { return { i: -1, op: 'construtor', got: 'exceção ' + e, exp: 'ok', what: 'ctor' }; }
  const bad = (i, what, got, exp) => ({ i, op: ops[i], what, got: fmt(got), exp: fmt(exp) });
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    try {
      const p = find(op.k === undefined ? op.lo : op.k);
      switch (op.o) {
        case 'ins': {
          const exists = p < model.length && ref(model[p][0], op.k) === 0;
          const r = tree.insert(op.k, op.v);
          if (r !== !exists) return bad(i, 'retorno de insert', r, !exists);
          if (exists) model[p][1] = op.v; else model.splice(p, 0, [op.k, op.v]);
          break;
        }
        case 'del': {
          const exists = p < model.length && ref(model[p][0], op.k) === 0;
          const r = tree.delete(op.k);
          if (r !== exists) return bad(i, 'retorno de delete', r, exists);
          if (exists) model.splice(p, 1);
          break;
        }
        case 'get': {
          const exists = p < model.length && ref(model[p][0], op.k) === 0;
          const g = tree.get(op.k), h = tree.has(op.k);
          if (g !== (exists ? model[p][1] : undefined)) return bad(i, 'get', g, exists ? model[p][1] : undefined);
          if (h !== exists) return bad(i, 'has', h, exists);
          break;
        }
        case 'rank': { const r = tree.rank(op.k); if (r !== p) return bad(i, 'rank', r, p); break; }
        case 'sel': {
          const r = tree.select(op.i);
          const e = op.i >= 0 && op.i < model.length ? model[op.i] : undefined;
          if (fmt(r) !== fmt(e)) return bad(i, 'select', r, e);
          break;
        }
        case 'range': {
          const a = op.lo === undefined ? 0 : find(op.lo);
          const b = op.hi === undefined ? model.length : find(op.hi);
          const e = model.slice(a, Math.max(a, b));
          const r = tree.range(op.lo, op.hi);
          if (!Array.isArray(r) || fmt(r) !== fmt(e)) return bad(i, 'range', r, e);
          break;
        }
        case 'minmax': {
          const mn = tree.min(), mx = tree.max();
          const emn = model[0], emx = model[model.length - 1];
          if (fmt(mn) !== fmt(emn)) return bad(i, 'min', mn, emn);
          if (fmt(mx) !== fmt(emx)) return bad(i, 'max', mx, emx);
          break;
        }
        case 'clear': tree.clear(); model.length = 0; break;
        case 'all': {
          if (fmt(tree.entries()) !== fmt(model)) return bad(i, 'entries', tree.entries(), model);
          if (fmt(tree.keys()) !== fmt(model.map((x) => x[0]))) return bad(i, 'keys', tree.keys(), model.map((x) => x[0]));
          if (fmt(tree.values()) !== fmt(model.map((x) => x[1]))) return bad(i, 'values', tree.values(), model.map((x) => x[1]));
          break;
        }
      }
      if (tree.size !== model.length) return bad(i, 'size', tree.size, model.length);
      const inv = checkInvariants(tree, t, ref, model.length);
      if (inv) return bad(i, 'invariante: ' + inv, 'violado', 'ok');
    } catch (e) {
      return { i, op, what: 'exceção', got: String(e && e.stack || e).split('\n').slice(0, 3).join(' | '), exp: 'sem exceção' };
    }
  }
  // verificação final completa
  try {
    if (fmt(tree.entries()) !== fmt(model)) return { i: ops.length, op: 'final', what: 'entries', got: fmt(tree.entries()), exp: fmt(model) };
    for (let j = 0; j < model.length; j++) {
      if (tree.rank(model[j][0]) !== j) return { i: ops.length, op: 'final', what: 'rank(chave #' + j + ')', got: fmt(tree.rank(model[j][0])), exp: j };
      if (fmt(tree.select(j)) !== fmt(model[j])) return { i: ops.length, op: 'final', what: 'select(' + j + ')', got: fmt(tree.select(j)), exp: fmt(model[j]) };
    }
  } catch (e) { return { i: ops.length, op: 'final', what: 'exceção', got: String(e), exp: 'ok' }; }
  return null;
}

function genScenario(r, idx) {
  const t = [2, 2, 3, 3, 4, 5, 8][r.int(7)];
  const cname = Object.keys(CMPS)[r.int(5)];
  const C = CMPS[cname];
  const R = [8, 20, 60, 200, 500][r.int(5)];
  const len = 20 + r.int(idx % 10 === 0 ? 1200 : 400);
  const phase = r.int(4); // 0 misto, 1 cresce depois esvazia, 2 muita remoção, 3 ordenado
  const ops = [];
  let seq = 0;
  const key = () => C.gen(r, R);
  const val = () => [0, null, 'v', r.int(1000), false][r.int(5)] ?? null;
  for (let i = 0; i < len; i++) {
    const x = r.next();
    const grow = phase === 1 ? i < len * 0.55 : phase === 2 ? i < len * 0.3 : true;
    let o;
    if (x < (grow ? (phase === 2 ? 0.6 : 0.4) : 0.1)) {
      let k = key();
      if (phase === 3 && cname !== 'string') k = cname === 'reverse' ? R - 1 - (seq++ % R) : seq++ - 100;
      o = { o: 'ins', k, v: val() ?? i };
    }
    else if (x < (grow ? 0.55 : 0.7)) o = { o: 'del', k: key() };
    else if (x < 0.62) o = { o: 'get', k: key() };
    else if (x < 0.72) o = { o: 'rank', k: key() };
    else if (x < 0.82) o = { o: 'sel', i: r.int(Math.max(3, R)) - 1 };
    else if (x < 0.92) {
      const lo = r.int(5) ? key() : undefined, hi = r.int(5) ? key() : undefined;
      o = { o: 'range', lo, hi };
    } else if (x < 0.95) o = { o: 'minmax' };
    else if (x < 0.96 && r.int(4) === 0) o = { o: 'clear' };
    else o = { o: 'all' };
    ops.push(o);
  }
  // fases com remoção de chaves existentes: aproxima por deletar chaves já inseridas
  const ins = ops.filter((o) => o.o === 'ins').map((o) => o.k);
  for (let i = 0; i < ops.length; i++) if (ops[i].o === 'del' && ins.length && r.int(4)) ops[i] = { o: 'del', k: ins[r.int(ins.length)] };
  if (phase === 1) for (const k of ins.slice().sort(() => r.next() - 0.5)) ops.push({ o: 'del', k }, ...(r.int(5) ? [] : [{ o: 'sel', i: 0 }]));
  ops.push({ o: 'all' });
  return { t, cname, ops };
}

function shrink(BTree, sc, deadline) {
  let cur = sc, res = run(BTree, cur);
  // corta após a falha
  if (res.i >= 0 && res.i < cur.ops.length) { cur = { ...cur, ops: cur.ops.slice(0, res.i + 1) }; res = run(BTree, cur) || res; }
  let chunk = Math.max(1, cur.ops.length >> 1);
  while (chunk >= 1 && Date.now() < deadline) {
    let changed = false;
    for (let s = 0; s < cur.ops.length && Date.now() < deadline;) {
      const ops = cur.ops.slice(0, s).concat(cur.ops.slice(s + chunk));
      const cand = { ...cur, ops };
      const r2 = ops.length ? run(BTree, cand) : null;
      if (r2) { cur = cand; res = r2; changed = true; } else s += chunk;
    }
    if (!changed) chunk >>= 1;
  }
  return { sc: cur, res };
}

function report(sc, res, label) {
  const opsTxt = sc.ops.map((o, i) => `  ${i}: ${fmt(o)}`).join('\n');
  return `FALHA (${label}): contraexemplo mínimo\nt=${sc.t} comparador=${sc.cname}\nops:\n${opsTxt}\nfalha no passo ${res.i} (${fmt(res.op)}): ${res.what}\nobtido:   ${res.got}\nesperado: ${res.exp}`;
}

function perfChecks(BTree) {
  // 1) rank/select sublinear
  const N = 60000;
  const tr = new BTree(3);
  for (let i = 0; i < N; i++) tr.insert((i * 7919) % N, i);
  if (tr.size !== N) return `perf: size ${tr.size} != ${N}`;
  const t0 = Date.now();
  let r = rng(5);
  for (let q = 0; q < 20000; q++) {
    const k = r.int(N);
    if (tr.rank(k) !== k) return `perf: rank(${k}) = ${tr.rank(k)}, esperado ${k}`;
    const s = tr.select(k);
    if (!s || s[0] !== k) return `perf: select(${k}) = ${fmt(s)}`;
  }
  const dt = Date.now() - t0;
  if (dt > 4000) return `rank/select lentos (${dt}ms para 20000 pares em n=${N}): parecem lineares`;
  // 2) range deve podar subárvores
  let calls = 0;
  const t2 = new BTree(3, (a, b) => { calls++; return a < b ? -1 : a > b ? 1 : 0; });
  for (let i = 0; i < 20000; i++) t2.insert(i, i);
  calls = 0;
  const rg = t2.range(10000, 10005);
  if (fmt(rg.map((x) => x[0])) !== '[10000,10001,10002,10003,10004]') return 'perf: range(10000,10005) incorreto: ' + fmt(rg);
  if (calls > 3000) return `range não poda subárvores: ${calls} comparações para um intervalo de 5 chaves em 20000`;
  return null;
}

async function main() {
  const BTree = await load();
  const start = Date.now();
  const budget = 12000;
  const r = rng(123456789);
  let n = 0;
  while (Date.now() - start < budget && n < 30000) {
    const sc = genScenario(r, n++);
    const res = run(BTree, sc);
    if (res) {
      const s = shrink(BTree, sc, Date.now() + 4000);
      return { ok: false, msg: report(s.sc, s.res, 'cenário ' + n) };
    }
  }
  const pf = perfChecks(BTree);
  if (pf) return { ok: false, msg: 'FALHA: ' + pf };
  return { ok: true, msg: `OK: ${n} cenários` };
}

if (!isMainThread) {
  let msg;
  try { msg = await main(); } catch (e) { msg = { ok: false, msg: 'FALHA: erro do fuzzer/implementação: ' + (e && e.stack || e) }; }
  parentPort.postMessage(msg);
}

