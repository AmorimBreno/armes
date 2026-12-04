// fuzz/fuzz.mjs — fuzzer determinístico para a B-tree de src/btree.js (grau mínimo t, rank/select).
//
// Uso: node fuzz/fuzz.mjs
//   código 0: tudo conferiu.  código 1: imprime o primeiro contraexemplo (já reduzido).
//
// Não há oráculo de B-tree no Node. O modelo de referência é uma lista ordenada ingênua
// (escrita aqui), comparada operação a operação; além disso, os invariantes estruturais
// da especificação são verificados após cada operação. A execução roda num worker_thread
// com limite de tempo: travamento ou erro não capturado contam como falha.

import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { inspect } from 'node:util';

const SEED = 0x20261204;
const WALL_LIMIT_MS = 18000;
const N_RANDOM = 8000;
const PERF_N = 100000;
const PERF_QUERIES = 20000;
const PERF_LIMIT_MS = 3000;
const PERF_RANGE_CALLS = 5000;
const SHRINK_BUDGET_MS = 5000;

if (isMainThread) main();
else workerMain();

// ============================================================
// Processo principal: só vigia o tempo e repassa o veredito.
// ============================================================
function main() {
  let last = 'início';
  let finished = false;
  const finish = (code, text) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    console.log(text);
    process.exitCode = code;
    w.terminate();
  };
  const w = new Worker(fileURLToPath(import.meta.url));
  const timer = setTimeout(
    () => finish(1, `FALHA — travamento: a implementação não terminou em ${WALL_LIMIT_MS} ms.\n  último ponto alcançado: ${last}`),
    WALL_LIMIT_MS,
  );
  w.on('message', (m) => {
    if (m.type === 'progress') last = m.msg;
    else if (m.type === 'done') finish(m.ok ? 0 : 1, m.text);
  });
  w.on('error', (e) => finish(1, `FALHA — erro não capturado no fuzzer: ${e && e.stack}`));
  w.on('exit', () => finish(1, `FALHA — o worker terminou sem relatório (último ponto: ${last}).`));
}

// ============================================================
// Worker: o fuzzing em si.
// ============================================================
let BTree = null;
let ids = 0; // contador de identidades para chaves-objeto (determinístico)

async function workerMain() {
  const send = (m) => parentPort.postMessage(m);
  let r;
  try {
    r = await fuzzAll((msg) => send({ type: 'progress', msg }));
  } catch (e) {
    r = { ok: false, text: `FALHA — erro inesperado no fuzzer: ${e && e.stack}` };
  }
  send({ type: 'done', ok: r.ok, text: r.text });
}

async function fuzzAll(progress) {
  progress('carregando src/btree.js');
  let mod;
  try {
    mod = await import('../src/btree.js');
  } catch (e) {
    return { ok: false, text: `FALHA — não foi possível importar src/btree.js: ${e && e.message}` };
  }
  if (typeof mod.BTree !== 'function') return { ok: false, text: 'FALHA — src/btree.js não exporta a classe BTree.' };
  BTree = mod.BTree;

  const t0 = Date.now();
  const R = makeRng(SEED);
  let nOps = 0;

  for (let i = 0; i < DIRECTED.length; i++) {
    progress(`cenário dirigido ${i + 1}/${DIRECTED.length}`);
    const sc = DIRECTED[i];
    nOps += sc.ops.length;
    const f = replay(sc);
    if (f) return failure(sc, f);
  }

  for (let s = 0; s < N_RANDOM; s++) {
    if (s % 50 === 0) progress(`cenário aleatório ${s}/${N_RANDOM}`);
    const sc = randomScenario(R);
    nOps += sc.ops.length;
    const f = replay(sc);
    if (f) return failure(sc, f);
  }

  progress('desempenho: rank/select/range');
  const perr = perfCheck(R, progress);
  if (perr) return { ok: false, text: perr };

  return {
    ok: true,
    text:
      `OK — ${DIRECTED.length} cenários dirigidos e ${N_RANDOM} aleatórios (${nOps} operações) ` +
      `e teste de desempenho passaram. Semente 0x${SEED.toString(16)}, ${Date.now() - t0} ms.`,
  };
}

// ---------- PRNG determinístico (mulberry32) ----------
function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = ((t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const R = {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    shuffle: (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    },
  };
  return R;
}

// ---------- comparadores ----------
const DEFAULT_CMP = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const CMPS = {
  num: DEFAULT_CMP,
  rev: (a, b) => (a > b ? -1 : a < b ? 1 : 0), // ordem invertida
  len: (a, b) => (a.length < b.length ? -1 : a.length > b.length ? 1 : 0), // muitos empates
  obj: (a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0), // chaves-objeto, empates por k
};
const KINDS = ['default', 'num', 'rev', 'len', 'obj'];
const cmpOf = (name) => (name === 'default' ? DEFAULT_CMP : CMPS[name]);
const STRS = ['', 'a', 'b', 'aa', 'ab', 'ba', 'bb', 'aaa', 'aab', 'aba', 'abb', 'baa', 'bab', 'bba', 'bbb'];

// ---------- operações ----------
const O = {
  ins: (k, v) => ({ o: 'insert', k, v }),
  del: (k) => ({ o: 'delete', k }),
  get: (k) => ({ o: 'get', k }),
  has: (k) => ({ o: 'has', k }),
  rank: (k) => ({ o: 'rank', k }),
  sel: (i) => ({ o: 'select', i }),
  range: (lo, hi) => ({ o: 'range', lo, hi }),
  min: () => ({ o: 'min' }),
  max: () => ({ o: 'max' }),
  entries: () => ({ o: 'entries' }),
  keys: () => ({ o: 'keys' }),
  values: () => ({ o: 'values' }),
  clear: () => ({ o: 'clear' }),
};
const seq = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// ---------- cenários dirigidos (bordas que a especificação destaca) ----------
const DIRECTED = [
  // árvore vazia: min/max/select/rank/range/delete/get em vazio; clear; reuso
  {
    t: 2, cmp: 'num',
    ops: [O.min(), O.max(), O.entries(), O.keys(), O.values(), O.sel(0), O.sel(-1), O.rank(0),
      O.range(), O.range(undefined, 5), O.del(1), O.get(1), O.has(1), O.clear(), O.ins(1, 'x'),
      O.del(1), O.del(1), O.min(), O.max()],
  },
  // atualização de valor; valores falsy (0, null, '', false) não viram undefined
  {
    t: 2, cmp: 'num',
    ops: [O.ins(1, 0), O.ins(1, null), O.get(1), O.ins(2, ''), O.ins(3, false), O.get(3), O.get(2),
      O.has(2), O.sel(0), O.range(1, 3), O.range(3, 3), O.range(3), O.range(undefined, 1), O.rank(3),
      O.rank(1), O.rank(100), O.rank(-100), O.ins(0, 0), O.entries()],
  },
  // intervalos: meio aberto, lo == hi, lo > hi, sem limite, fora da faixa
  {
    t: 2, cmp: 'num',
    ops: [...seq(0, 9).map((i) => O.ins(i, i)), O.range(2, 5), O.range(5, 2), O.range(0, 0),
      O.range(9, 10), O.range(-5, 0), O.range(undefined, undefined), O.range(4, 4), O.range(0, 1),
      O.range(8), O.range(undefined, 3), O.sel(9), O.sel(10), O.rank(10), O.rank(-1)],
  },
  // esvaziar em ordem crescente e decrescente (diminuição de altura, fusões)
  {
    t: 2, cmp: 'num',
    ops: [...seq(0, 30).map((i) => O.ins(i, i + 100)), ...seq(0, 30).map((i) => O.del(i)), O.min(), O.entries()],
  },
  {
    t: 2, cmp: 'num',
    ops: [...seq(0, 30).reverse().map((i) => O.ins(i, i + 100)), ...seq(0, 30).map((i) => O.del(i)), O.entries()],
  },
  // t = 3 com remoção decrescente intercalada com consultas
  {
    t: 3, cmp: 'num',
    ops: [...seq(0, 40).map((i) => O.ins(i, i + 1)), ...seq(0, 40).reverse().flatMap((i) => [O.del(i), O.rank(i), O.sel(i)])],
  },
  // construtor padrão: t omitido (3) e comparador padrão
  {
    t: undefined, cmp: 'default',
    ops: [...seq(0, 40).map((i) => O.ins((i * 7) % 41, i + 1)), ...seq(0, 40).filter((i) => i % 2).map((i) => O.del(i)),
      O.sel(0), O.rank(20), O.range(5, 25), O.min(), O.max()],
  },
  // comparador que só olha o comprimento: 'a' e 'b' são a mesma chave; 'ab' é a chave 'aa'
  {
    t: 2, cmp: 'len',
    ops: [O.ins('', 1), O.ins('a', 2), O.ins('b', 3), O.get('a'), O.ins('aa', 4), O.ins('bb', 5),
      O.ins('ab', 6), O.get('aa'), O.has('zz'), O.rank('x'), O.rank('zz'), O.range('a', 'bbb'),
      O.del('cc'), O.del('ba'), O.entries(), O.keys(), O.values()],
  },
  // chaves-objeto com empates (mesmo k, ids diferentes)
  {
    t: 2, cmp: 'obj',
    ops: [O.ins({ k: 1, id: 1 }, 'p'), O.ins({ k: 1, id: 2 }, 'q'), O.get({ k: 1, id: 3 }), O.has({ k: 2, id: 4 }),
      O.ins({ k: 2, id: 5 }, 'r'), O.del({ k: 1, id: 9 }), O.del({ k: 1, id: 10 }),
      O.range({ k: 0, id: 0 }, { k: 2, id: 0 }), O.rank({ k: 2, id: 0 }), O.entries()],
  },
  // ordem invertida: range(10, 5) é o intervalo 6..10 em ordem natural
  {
    t: 2, cmp: 'rev',
    ops: [...seq(0, 20).map((i) => O.ins(i, i)), O.range(10, 5), O.range(5, 10), O.min(), O.max(), O.rank(10),
      O.sel(0), ...seq(0, 20).filter((i) => i % 3 === 0).map((i) => O.del(i)), O.entries()],
  },
  // clear no meio e reuso
  {
    t: 2, cmp: 'num',
    ops: [...seq(1, 15).map((i) => O.ins(i, i)), O.clear(), O.entries(), O.ins(5, 5), O.min(), O.max(), O.keys()],
  },
];

// ---------- geração de operações (sem estado: sequência concreta e reexecutável) ----------
function randKey(R, kind, D) {
  if (kind === 'len') return R.pick(STRS);
  if (kind === 'obj') return { k: R.int(-D, D), id: ++ids };
  return R.int(-D, D);
}

function domainList(kind, D) {
  if (kind === 'len') return [...STRS];
  if (kind === 'obj') return seq(-D, D).map((k) => ({ k, id: ++ids }));
  return seq(-D, D);
}

function randomOp(R, key, val) {
  const r = R.next();
  if (r < 0.30) return O.ins(key(), val());
  if (r < 0.48) return O.del(key());
  if (r < 0.54) return O.get(key());
  if (r < 0.59) return O.has(key());
  if (r < 0.67) return O.rank(key());
  if (r < 0.75) return O.sel(R.chance(0.1) ? -1 : R.int(0, 60));
  if (r < 0.83) return O.range(R.chance(0.25) ? undefined : key(), R.chance(0.25) ? undefined : key());
  if (r < 0.86) return O.min();
  if (r < 0.89) return O.max();
  if (r < 0.92) return O.entries();
  if (r < 0.95) return O.keys();
  if (r < 0.98) return O.values();
  return O.clear();
}

function genOps(R, kind, D, mode, L) {
  let vc = 0;
  const key = () => randKey(R, kind, D);
  const val = () => (R.chance(0.8) ? ++vc : R.pick([0, -1, '', null, false]));
  const ops = [];
  if (mode === 'grow') {
    const stored = [];
    for (let i = 0; i < L / 2; i++) {
      const k = key();
      stored.push(k);
      ops.push(O.ins(k, val()));
      if (R.chance(0.3)) ops.push(randomOp(R, key, val));
    }
    R.shuffle(stored);
    for (const k of stored) {
      ops.push(O.del(k));
      if (R.chance(0.3)) ops.push(randomOp(R, key, val));
    }
    return ops;
  }
  if (mode === 'asc' || mode === 'desc') {
    const dom = domainList(kind, D);
    if (mode === 'desc') dom.reverse();
    for (const k of dom) ops.push(O.ins(k, val()));
    for (const k of dom) {
      ops.push(O.del(k));
      if (R.chance(0.2)) ops.push(randomOp(R, key, val));
    }
    return ops;
  }
  for (let i = 0; i < L; i++) ops.push(randomOp(R, key, val));
  return ops;
}

function randomScenario(R) {
  const cmp = R.pick(KINDS);
  const t = R.pick([2, 2, 3, 3, 4, 5, 7]);
  const D = R.pick([2, 6, 25, 150]);
  const mode = R.pick(['mixed', 'mixed', 'mixed', 'grow', 'asc', 'desc']);
  const L = R.int(10, 300);
  return { t, cmp, ops: genOps(R, cmp, D, mode, L) };
}

// ---------- modelo de referência (lista ordenada ingênua) ----------
const pairOf = (e) => [e.k, e.v];
const modelPairs = (model) => model.map(pairOf);

function modelOp(model, op, cmp) {
  const find = (k) => model.findIndex((e) => cmp(e.k, k) === 0);
  switch (op.o) {
    case 'insert': {
      const i = find(op.k);
      if (i >= 0) {
        model[i].v = op.v; // só troca o valor; a chave guardada permanece
        return { kind: 'bool', exp: false };
      }
      let p = 0;
      while (p < model.length && cmp(model[p].k, op.k) < 0) p++;
      model.splice(p, 0, { k: op.k, v: op.v });
      return { kind: 'bool', exp: true };
    }
    case 'delete': {
      const i = find(op.k);
      if (i < 0) return { kind: 'bool', exp: false };
      model.splice(i, 1);
      return { kind: 'bool', exp: true };
    }
    case 'get': {
      const i = find(op.k);
      return { kind: 'val', exp: i < 0 ? undefined : model[i].v };
    }
    case 'has':
      return { kind: 'bool', exp: find(op.k) >= 0 };
    case 'rank':
      return { kind: 'num', exp: model.filter((e) => cmp(e.k, op.k) < 0).length };
    case 'select':
      return { kind: 'pair', exp: op.i >= 0 && op.i < model.length ? pairOf(model[op.i]) : undefined };
    case 'range':
      return {
        kind: 'pairs',
        exp: model
          .filter((e) => (op.lo === undefined || cmp(e.k, op.lo) >= 0) && (op.hi === undefined || cmp(e.k, op.hi) < 0))
          .map(pairOf),
      };
    case 'min':
      return { kind: 'pair', exp: model.length ? pairOf(model[0]) : undefined };
    case 'max':
      return { kind: 'pair', exp: model.length ? pairOf(model[model.length - 1]) : undefined };
    case 'entries':
      return { kind: 'pairs', exp: modelPairs(model) };
    case 'keys':
      return { kind: 'keys', exp: model.map((e) => e.k) };
    case 'values':
      return { kind: 'vals', exp: model.map((e) => e.v) };
    case 'clear':
      model.length = 0;
      return { kind: 'none', exp: undefined };
  }
  throw new Error(`operação desconhecida no fuzzer: ${op.o}`);
}

function treeOp(tree, op) {
  switch (op.o) {
    case 'insert': return tree.insert(op.k, op.v);
    case 'delete': return tree.delete(op.k);
    case 'get': return tree.get(op.k);
    case 'has': return tree.has(op.k);
    case 'rank': return tree.rank(op.k);
    case 'select': return tree.select(op.i);
    case 'range': return tree.range(op.lo, op.hi);
    case 'min': return tree.min();
    case 'max': return tree.max();
    case 'entries': return tree.entries();
    case 'keys': return tree.keys();
    case 'values': return tree.values();
    case 'clear': tree.clear(); return undefined;
  }
  throw new Error(`operação desconhecida no fuzzer: ${op.o}`);
}

function same(kind, got, exp, cmp) {
  const pairEq = (g, e) =>
    e === undefined
      ? g === undefined
      : Array.isArray(g) && g.length === 2 && cmp(g[0], e[0]) === 0 && Object.is(g[1], e[1]);
  const listEq = (g, e, eq) => Array.isArray(g) && g.length === e.length && e.every((x, i) => eq(g[i], x));
  switch (kind) {
    case 'bool': return typeof got === 'boolean' && got === exp;
    case 'num': return typeof got === 'number' && got === exp;
    case 'val': return Object.is(got, exp);
    case 'pair': return pairEq(got, exp);
    case 'pairs': return listEq(got, exp, pairEq);
    case 'keys': return listEq(got, exp, (g, e) => cmp(g, e) === 0);
    case 'vals': return listEq(got, exp, Object.is);
    case 'none': return true;
  }
  return false;
}

// ---------- invariantes estruturais da especificação ----------
function checkTree(tree, T, cmp, n) {
  const root = tree.root;
  if (!root || typeof root !== 'object') return 'root ausente';
  let leafDepth = -1;
  let count = 0;
  const walk = (x, depth, isRoot, lo, hi) => {
    if (!x || !Array.isArray(x.keys) || !Array.isArray(x.vals) || !Array.isArray(x.children)) {
      return 'nó sem arrays keys/vals/children';
    }
    const K = x.keys;
    const C = x.children;
    const m = K.length;
    if (x.vals.length !== m) return `vals.length=${x.vals.length} != keys.length=${m}`;
    if (isRoot) {
      if (n === 0 ? m !== 0 || C.length !== 0 : m < 1 || m > 2 * T - 1) {
        return `raiz com ${m} chaves e ${C.length} filhos (n=${n}, t=${T})`;
      }
    } else if (m < T - 1 || m > 2 * T - 1) {
      return `nó não-raiz com ${m} chaves (t=${T})`;
    }
    for (let i = 0; i < m; i++) {
      if (i > 0 && cmp(K[i - 1], K[i]) >= 0) return 'chaves fora de ordem estrita';
      if (lo !== undefined && cmp(K[i], lo) <= 0) return 'chave não maior que o separador esquerdo';
      if (hi !== undefined && cmp(K[i], hi) >= 0) return 'chave não menor que o separador direito';
    }
    count += m;
    if (C.length === 0) {
      if (leafDepth < 0) leafDepth = depth;
      else if (leafDepth !== depth) return 'folhas em profundidades diferentes';
      return null;
    }
    if (C.length !== m + 1) return `nó interno com ${m} chaves e ${C.length} filhos (deveria ser ${m + 1})`;
    for (let i = 0; i <= m; i++) {
      const err = walk(C[i], depth + 1, false, i === 0 ? lo : K[i - 1], i === m ? hi : K[i]);
      if (err) return err;
    }
    return null;
  };
  const err = walk(root, 0, true, undefined, undefined);
  if (err) return err;
  if (count !== n) return `chaves contadas na árvore = ${count}, mas size = ${n}`;
  return null;
}

// ---------- execução de um cenário ----------
const fail = (idx, op, got, exp, nota = '') => ({ idx, op, got, exp, nota });

// Devolve null se o cenário passa, ou a primeira falha (índice, operação, obtido, esperado).
function replay(sc) {
  const cmp = cmpOf(sc.cmp);
  const T = sc.t ?? 3;
  let tree;
  try {
    tree = sc.cmp === 'default' ? new BTree(sc.t) : new BTree(sc.t, CMPS[sc.cmp]);
  } catch (e) {
    return fail(-1, null, `exceção: ${e && e.message}`, 'construtor sem erro');
  }
  const model = [];
  for (let i = 0; i < sc.ops.length; i++) {
    const op = sc.ops[i];
    const m = modelOp(model, op, cmp);
    let got;
    try {
      got = treeOp(tree, op);
    } catch (e) {
      return fail(i, op, `exceção: ${e && e.message}`, m.exp);
    }
    if (!same(m.kind, got, m.exp, cmp)) return fail(i, op, got, m.exp);
    try {
      if (tree.size !== model.length) return fail(i, op, tree.size, model.length, 'size');
      const all = modelPairs(model);
      const seen = tree.entries();
      if (!same('pairs', seen, all, cmp)) return fail(i, op, seen, all, 'entries() após a operação');
      const err = checkTree(tree, T, cmp, model.length);
      if (err) return fail(i, op, `violação de invariante: ${err}`, 'árvore válida');
    } catch (e) {
      return fail(i, op, `exceção: ${e && e.message}`, 'sem exceção', 'após a operação');
    }
  }
  return null;
}

// Reduz a sequência (remoção de blocos + t menor) enquanto continuar falhando.
function shrink(sc0, f0) {
  const deadline = Date.now() + SHRINK_BUDGET_MS;
  let cur = { ...sc0, ops: sc0.ops.slice(0, f0.idx + 1) };
  let f = f0;
  const tryCand = (cand) => {
    const g = replay(cand);
    if (!g) return false;
    cur = { ...cand, ops: cand.ops.slice(0, g.idx + 1) };
    f = g;
    return true;
  };
  let improved = true;
  while (improved && Date.now() < deadline) {
    improved = false;
    for (let c = Math.max(1, cur.ops.length >> 1); c >= 1; c >>= 1) {
      let s = 0;
      while (s < cur.ops.length && Date.now() < deadline) {
        if (tryCand({ ...cur, ops: cur.ops.slice(0, s).concat(cur.ops.slice(s + c)) })) improved = true;
        else s += c;
      }
    }
    if (cur.t !== undefined) {
      for (const t of [2, 3, 4]) {
        if (t < cur.t && tryCand({ ...cur, t })) {
          improved = true;
          break;
        }
      }
    }
  }
  return { sc: cur, f };
}

const fmt = (x) => inspect(x, { depth: 4, breakLength: Infinity });

function fmtOp(o) {
  switch (o.o) {
    case 'insert': return `insert(${fmt(o.k)}, ${fmt(o.v)})`;
    case 'delete':
    case 'get':
    case 'has':
    case 'rank': return `${o.o}(${fmt(o.k)})`;
    case 'select': return `select(${o.i})`;
    case 'range': return `range(${fmt(o.lo)}, ${fmt(o.hi)})`;
    default: return `${o.o}()`;
  }
}

function report(sc, f) {
  const ops = sc.ops.slice(0, f.idx + 1);
  const L = [];
  L.push(`FALHA — contraexemplo mínimo (semente 0x${SEED.toString(16)})`);
  L.push(`  configuração: t=${sc.t ?? '(padrão 3)'}, comparador=${sc.cmp}`);
  L.push(`  entrada (${ops.length} operação(ões)):`);
  ops.forEach((o, i) => L.push(`    ${i + 1}. ${fmtOp(o)}`));
  if (f.idx < 0) L.push('  (falhou já no construtor)');
  L.push(`  obtido:   ${fmt(f.got)}${f.nota ? `   [${f.nota}]` : ''}`);
  L.push(`  esperado: ${fmt(f.exp)}`);
  return L.join('\n');
}

function failure(sc, f0) {
  const s = shrink(sc, f0);
  return { ok: false, text: report(s.sc, s.f) };
}

// ---------- desempenho: rank/select O(t·log n) e range pulando subárvores ----------
function perfCheck(R, progress) {
  const N = PERF_N;
  const T = 4;
  let calls = 0;
  const counting = (a, b) => {
    calls++;
    return a < b ? -1 : a > b ? 1 : 0;
  };
  const tree = new BTree(T, counting);
  const perm = R.shuffle(Array.from({ length: N }, (_, i) => i));
  for (const i of perm) tree.insert(2 * i, i); // chaves pares 0..2N-2, valor = índice
  progress('desempenho: consultas');
  if (tree.size !== N) return `FALHA — desempenho: size=${tree.size} após ${N} inserções (esperado ${N}).`;

  const mismatch = (what, obtido, esperado) =>
    `FALHA — ${what}\n  obtido:   ${fmt(obtido)}\n  esperado: ${fmt(esperado)}`;

  const t1 = performance.now();
  const tooSlow = () =>
    `FALHA — desempenho: consultas rank/select em árvore de ${N} chaves passaram de ${PERF_LIMIT_MS} ms ` +
    '(limite). A especificação exige O(t·log n).';
  for (let q = 0; q < PERF_QUERIES; q++) {
    if ((q & 255) === 0 && performance.now() - t1 > PERF_LIMIT_MS) return tooSlow();
    const x = R.int(-5, 2 * N + 5);
    const expR = Math.min(N, Math.max(0, Math.ceil(x / 2)));
    const gotR = tree.rank(x);
    if (gotR !== expR) return mismatch(`rank(${x}) com chaves pares 0..${2 * N - 2}`, gotR, expR);

    const i = R.int(-2, N + 2);
    const expS = i >= 0 && i < N ? [2 * i, i] : undefined;
    const gotS = tree.select(i);
    const okS =
      expS === undefined ? gotS === undefined : Array.isArray(gotS) && gotS[0] === expS[0] && gotS[1] === expS[1];
    if (!okS) return mismatch(`select(${i}) com ${N} chaves`, gotS, expS);
  }
  const elapsed = performance.now() - t1;
  if (elapsed > PERF_LIMIT_MS) {
    return (
      `FALHA — desempenho: ${PERF_QUERIES} rank + ${PERF_QUERIES} select em árvore de ${N} chaves levaram ` +
      `${elapsed.toFixed(0)} ms (limite ${PERF_LIMIT_MS} ms). A especificação exige O(t·log n).`
    );
  }

  if (!same('pair', tree.min(), [0, 0], DEFAULT_CMP)) return mismatch('min()', tree.min(), [0, 0]);
  if (!same('pair', tree.max(), [2 * N - 2, N - 1], DEFAULT_CMP)) {
    return mismatch('max()', tree.max(), [2 * N - 2, N - 1]);
  }

  for (let q = 0; q < 300; q++) {
    const a = R.int(0, N - 1);
    const lo = 2 * a;
    const hi = 2 * a + 3; // lo <= chave < hi: chaves 2a e 2a+2
    const exp = [[lo, a]];
    if (a + 1 < N) exp.push([lo + 2, a + 1]);
    calls = 0;
    const got = tree.range(lo, hi);
    const ok =
      Array.isArray(got) &&
      got.length === exp.length &&
      exp.every((p, i) => Array.isArray(got[i]) && got[i][0] === p[0] && got[i][1] === p[1]);
    if (!ok) return mismatch(`range(${lo}, ${hi}) em árvore de ${N} chaves`, got, exp);
    if (calls > PERF_RANGE_CALLS) {
      return (
        `FALHA — desempenho: range(${lo}, ${hi}) fez ${calls} comparações em árvore de ${N} chaves; ` +
        'a especificação exige pular subárvores fora do intervalo.'
      );
    }
  }
  return null;
}
