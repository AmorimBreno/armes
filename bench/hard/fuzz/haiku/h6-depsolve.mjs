// Fuzzer determinístico para src/solver.js (especificação do resolvedor com ranges semver).
// Uso: node fuzz/fuzz.mjs
//   sai com 0 se tudo conferiu; com 1 imprimindo o primeiro contraexemplo (entrada, obtido, esperado).
//
// Oráculos:
//  - modelo de ranges escrito aqui a partir da tabela da especificação (sem pacote semver);
//  - equivalências explícitas da especificação (X ≡ Y), usadas como teste metamórfico;
//  - força bruta exaustiva para solve() em instâncias pequenas (decide existência e unicidade);
//  - instâncias com solução planejada (solve deve achar uma instalação válida) e um caso sem solução.
// A implementação roda em um worker thread; se travar, o processo principal reporta e sai com 1.

import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const SOFT_BUDGET_MS = 12000; // acima disso para de gerar casos (cobertura parcial, mas sai com 0)
const HARD_LIMIT_MS = 20000; // travamento / tempo excedido: falha
const SRC = new URL('../src/solver.js', import.meta.url).href;

if (isMainThread) mainThread();
else workerMain();

// ---------------------------------------------------------------- processo principal

function mainThread() {
  let last = '(nenhuma chamada ainda)';
  let settled = false;
  const worker = new Worker(new URL(import.meta.url));
  const killer = setTimeout(() => {
    if (settled) return;
    settled = true;
    worker.terminate();
    console.log(`FALHA: travamento ou tempo excedido (> ${HARD_LIMIT_MS / 1000} s).`);
    console.log(`última entrada em verificação: ${last}`);
    process.exitCode = 1;
  }, HARD_LIMIT_MS);

  const finish = () => {
    settled = true;
    clearTimeout(killer);
  };

  worker.on('message', (m) => {
    if (settled) return;
    if (m.t === 'at') last = m.label;
    else if (m.t === 'fail') {
      finish();
      console.log(m.report);
      process.exitCode = 1;
      worker.terminate();
    } else if (m.t === 'ok') {
      finish();
      console.log(m.report);
      process.exitCode = 0;
    }
  });
  worker.on('error', (e) => {
    if (settled) return;
    finish();
    console.log(`ERRO no próprio fuzzer (não é falha da implementação): ${e && e.stack}`);
    process.exitCode = 1;
  });
  worker.on('exit', () => {
    if (settled) return;
    finish();
    console.log('ERRO no fuzzer: worker terminou sem relatório.');
    process.exitCode = 1;
  });
}

// ---------------------------------------------------------------- worker: estado e utilidades

let impl = null;
const T0 = Date.now();
let partial = false;
const stats = {
  compareVersions: 0,
  satisfies: 0,
  maxSatisfying: 0,
  invalidRanges: 0,
  solveHand: 0,
  solveSmall: 0,
  solvePlanted: 0,
};

class Failure extends Error {}

const J = (x) => (x === undefined ? 'undefined' : JSON.stringify(x));
const cl = (x) => JSON.parse(JSON.stringify(x));

function at(label) {
  parentPort.postMessage({ t: 'at', label: String(label).slice(0, 300) });
}

function fail(name, input, obtained, expected) {
  throw new Failure(
    [`FALHA: ${name}`, `entrada: ${J(input)}`, `obtido: ${J(obtained)}`, `esperado: ${J(expected)}`].join('\n'),
  );
}

// Chama a implementação; exceção vira string que nunca casa com um resultado esperado.
function call(fn) {
  try {
    return fn();
  } catch (e) {
    return `exceção: ${e && e.name}: ${e && e.message}`;
  }
}

function overBudget() {
  if (Date.now() - T0 > SOFT_BUDGET_MS) {
    partial = true;
    return true;
  }
  return false;
}

function makeRng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (n) => Math.floor(next() * n),
    chance: (p) => next() < p,
    pick: (a) => a[Math.floor(next() * a.length)],
  };
}

// ---------------------------------------------------------------- modelo de versões e ranges (oráculo)

const parseV = (s) => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (!m) throw new Error(`bug do fuzzer: versão mal formada ${s}`);
  return [+m[1], +m[2], +m[3]];
};

function cmpT(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

const NUMS = [0, 1, 2, 3, 4, 10];
const GRID = [];
for (const a of NUMS) for (const b of NUMS) for (const c of NUMS) GRID.push(`${a}.${b}.${c}`);
GRID.sort((x, y) => cmpT(parseV(x), parseV(y)));

// Corpo de versão: 1 a 3 partes numéricas, opcionalmente seguidas de curingas (x, X, *).
function refBody(body) {
  const parts = body.split('.');
  const nums = [];
  let wild = false;
  for (const p of parts) {
    if (/^(x|X|\*)$/.test(p)) wild = true;
    else if (!wild && /^(0|[1-9]\d*)$/.test(p)) nums.push(+p);
    else throw new TypeError(`modelo: faixa inválida ${body}`);
  }
  if (parts.length > 3) throw new TypeError(`modelo: faixa inválida ${body}`);
  return { k: nums.length, nums };
}

const padT = (nums) => [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0];
// Limite superior de uma parcial: incrementa a parte i e zera as seguintes.
function incAt(nums, i) {
  const r = [0, 0, 0];
  for (let j = 0; j < i; j++) r[j] = nums[j];
  r[i] = nums[i] + 1;
  return r;
}

// Átomos: {op, b} com op em = > >= < <=, ou {op:'false'}.
function refAtoms(tok) {
  const m = /^(>=|<=|>|<|=|~|\^)?(.*)$/.exec(tok);
  const op = m[1] ?? '';
  const { k, nums } = refBody(m[2]);
  if (k === 0) {
    if (op === '' || op === '>=' || op === '<=') return [];
    if (op === '>' || op === '<') return [{ op: 'false' }];
    throw new TypeError(`modelo: forma não gerada ${tok}`);
  }
  const lo = padT(nums);
  const full = k === 3;
  switch (op) {
    case '':
    case '=':
      if (full) return [{ op: '=', b: lo }];
      if (op === '=') throw new TypeError(`modelo: forma não gerada ${tok}`);
      return [
        { op: '>=', b: lo },
        { op: '<', b: incAt(nums, k - 1) },
      ];
    case '>':
      return full ? [{ op: '>', b: lo }] : [{ op: '>=', b: incAt(nums, k - 1) }];
    case '>=':
      return [{ op: '>=', b: lo }];
    case '<':
      return [{ op: '<', b: lo }];
    case '<=':
      return full ? [{ op: '<=', b: lo }] : [{ op: '<', b: incAt(nums, k - 1) }];
    case '~': {
      const i = k >= 2 ? 1 : 0;
      return [
        { op: '>=', b: lo },
        { op: '<', b: incAt(nums, i) },
      ];
    }
    case '^': {
      let i = nums.findIndex((n) => n !== 0);
      if (i < 0) i = k - 1;
      return [
        { op: '>=', b: lo },
        { op: '<', b: incAt(nums, i) },
      ];
    }
    default:
      throw new TypeError(`modelo: operador ${op}`);
  }
}

function refHyphen(a, b) {
  const A = refBody(a);
  const B = refBody(b);
  if (A.k === 0 || B.k === 0) throw new TypeError('modelo: hífen com curinga não gerado');
  const atoms = [{ op: '>=', b: padT(A.nums) }];
  if (B.k === 3) atoms.push({ op: '<=', b: B.nums });
  else atoms.push({ op: '<', b: incAt(B.nums, B.k - 1) });
  return atoms;
}

function refTest(v, atom) {
  if (atom.op === 'false') return false;
  const c = cmpT(v, atom.b);
  switch (atom.op) {
    case '=':
      return c === 0;
    case '>':
      return c > 0;
    case '>=':
      return c >= 0;
    case '<':
      return c < 0;
    case '<=':
      return c <= 0;
    default:
      throw new Error('modelo: átomo desconhecido');
  }
}

// Oráculo de satisfies: alternativas (||) de conjunções de comparadores.
function refSat(versionStr, range) {
  const v = parseV(versionStr);
  if (range.trim() === '') return true;
  return range.split('||').some((alt) => {
    const toks = alt.trim().split(/\s+/);
    let atoms;
    if (toks.length === 3 && toks[1] === '-') atoms = refHyphen(toks[0], toks[2]);
    else {
      if (toks.includes('-')) throw new TypeError(`modelo: hífen mal formado ${range}`);
      atoms = toks.flatMap(refAtoms);
    }
    return atoms.every((a) => refTest(v, a));
  });
}

// Equivalências escritas na própria especificação (X ≡ Y).
const EQUIV = [
  ['1.2', '>=1.2.0 <1.3.0'],
  ['1', '>=1.0.0 <2.0.0'],
  ['>1.2', '>=1.3.0'],
  ['<=1.2', '<1.3.0'],
  ['>=1.2', '>=1.2.0'],
  ['<1.2', '<1.2.0'],
  ['<=1', '<2.0.0'],
  ['>1', '>=2.0.0'],
  ['>=*', '*'],
  ['<=*', '*'],
  ['>*', '<0.0.0'],
  ['<*', '<0.0.0'],
  ['~1.2.3', '>=1.2.3 <1.3.0'],
  ['~1.2', '>=1.2.0 <1.3.0'],
  ['~1', '>=1.0.0 <2.0.0'],
  ['^1.2.3', '>=1.2.3 <2.0.0'],
  ['^0.2.3', '>=0.2.3 <0.3.0'],
  ['^0.0.3', '>=0.0.3 <0.0.4'],
  ['^1.2', '>=1.2.0 <2.0.0'],
  ['^0.2', '>=0.2.0 <0.3.0'],
  ['^0.0', '>=0.0.0 <0.1.0'],
  ['^0', '>=0.0.0 <1.0.0'],
  ['^1.x', '>=1.0.0 <2.0.0'],
  ['1.2.3 - 2.3.4', '>=1.2.3 <=2.3.4'],
  ['1.2 - 2.3.4', '>=1.2.0 <=2.3.4'],
  ['1.2.3 - 2.3', '>=1.2.3 <2.4.0'],
  ['1.2.3 - 2', '>=1.2.3 <3.0.0'],
  ['', '*'],
  ['x', '*'],
  ['X', '*'],
  ['1.x', '1'],
  ['1.2.*', '1.2'],
];

// Faixas que a especificação manda rejeitar com TypeError.
const INVALID = ['1.2.3.4', 'abc', '>>1.2.3', '^a', '1.a.0', '>=', '1.2.3 &&', '1.2.3 - 2 - 3', '1..2'];

// ---------------------------------------------------------------- geradores de ranges

function genComp(R) {
  if (R.chance(0.08)) return R.pick(['*', 'x', 'X', '>=*', '<=*', '>*', '<*']);
  const k = 1 + R.int(3);
  const nums = Array.from({ length: k }, () => (R.chance(0.12) ? 10 : R.int(4)));
  if (k === 3 && nums.every((n) => n === 0)) nums[0] = 1; // evita ^0.0.0 (não determinado pela spec)
  const partial = k < 3;
  const wild = partial && R.chance(0.3);
  let body;
  if (wild) {
    body = k === 1 ? `${nums[0]}.${R.pick(['x', 'X', '*'])}` : `${nums[0]}.${nums[1]}.${R.pick(['x', 'X', '*'])}`;
  } else body = nums.join('.');
  let op;
  if (wild) op = R.pick(['', '^', '~']);
  else if (partial) op = R.pick(['', '>', '>=', '<', '<=', '~', '^']);
  else op = R.pick(['', '=', '>', '>=', '<', '<=', '~', '^']);
  return op + body;
}

function genPlainVer(R) {
  const k = 1 + R.int(3);
  return Array.from({ length: k }, () => R.int(4)).join('.');
}

function genAlt(R) {
  if (R.chance(0.12)) return `${genPlainVer(R)} - ${genPlainVer(R)}`;
  const n = 1 + R.int(3);
  return Array.from({ length: n }, () => genComp(R)).join(' ');
}

function genRange(R) {
  if (R.chance(0.05)) return R.pick(['', '*', 'x', 'X']);
  const nalt = R.chance(0.2) ? 2 + R.int(2) : 1;
  return Array.from({ length: nalt }, () => genAlt(R)).join(' || ');
}

// Faixa garantidamente satisfeita por v (rejeição com fallback exato).
function satRange(R, v) {
  for (let t = 0; t < 60; t++) {
    const r = genRange(R);
    if (refSat(v, r)) return r;
  }
  return `=${v}`;
}

// ---------------------------------------------------------------- solve: validação e força bruta

// Devolve null se inst é uma instalação válida, senão o motivo.
function validInstall(reg, roots, inst) {
  if (inst === null || typeof inst !== 'object' || Array.isArray(inst)) return 'não é um objeto';
  for (const p of Object.keys(inst)) {
    if (!Object.hasOwn(reg, p)) return `${p} não está no registro`;
    if (typeof inst[p] !== 'string' || !Object.hasOwn(reg[p], inst[p])) return `${p}@${inst[p]} não existe no registro`;
  }
  for (const r of Object.keys(roots)) {
    if (!Object.hasOwn(inst, r)) return `raiz ${r} ausente`;
    if (!refSat(inst[r], roots[r])) return `raiz ${r}@${inst[r]} não satisfaz ${roots[r]}`;
  }
  const seen = new Set(Object.keys(roots));
  const queue = [...seen];
  while (queue.length) {
    const p = queue.shift();
    for (const [d, range] of Object.entries(reg[p][inst[p]])) {
      if (!Object.hasOwn(inst, d)) return `dependência ${d} de ${p}@${inst[p]} ausente`;
      if (!refSat(inst[d], range)) return `${d}@${inst[d]} não satisfaz ${range} (pedido por ${p})`;
      if (!seen.has(d)) {
        seen.add(d);
        queue.push(d);
      }
    }
  }
  for (const p of Object.keys(inst)) if (!seen.has(p)) return `${p} não é alcançável a partir das raízes`;
  return null;
}

// Todas as instalações válidas, por enumeração exaustiva (uma opção por pacote: ausente ou cada versão).
function brute(reg, roots) {
  const names = new Set([...Object.keys(reg), ...Object.keys(roots)]);
  for (const p of Object.keys(reg)) for (const v of Object.keys(reg[p])) for (const d of Object.keys(reg[p][v])) names.add(d);
  const pool = [...names];
  const opts = pool.map((p) => [null, ...(Object.hasOwn(reg, p) ? Object.keys(reg[p]) : [])]);
  const pick = new Array(pool.length).fill(null);
  const sols = [];
  const rec = (i) => {
    if (i === pool.length) {
      const inst = {};
      pool.forEach((p, j) => {
        if (pick[j] !== null) inst[p] = pick[j];
      });
      if (validInstall(reg, roots, inst) === null) sols.push(inst);
      return;
    }
    for (const o of opts[i]) {
      pick[i] = o;
      rec(i + 1);
    }
  };
  rec(0);
  return sols;
}

const canon = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));

// Confere solve() contra a força bruta. Devolve null se ok, ou {obtained, expected}.
function checkBrute(reg, roots) {
  const sols = brute(reg, roots);
  const expected =
    sols.length === 0
      ? null
      : sols.length === 1
        ? sols[0]
        : `uma das ${sols.length} instalações válidas, ex.: ${J(sols[0])}`;
  at(`solve ${J({ registry: reg, roots })}`);
  const got = call(() => impl.solve(cl(reg), cl(roots)));
  if (sols.length === 0) return got === null ? null : { obtained: got, expected };
  if (typeof got === 'string' && got.startsWith('exceção')) return { obtained: got, expected };
  if (got === null || validInstall(reg, roots, got) !== null) return { obtained: got, expected };
  if (sols.length === 1 && canon(got) !== canon(sols[0])) return { obtained: got, expected: sols[0] };
  return null;
}

function candidates({ reg, roots }) {
  const out = [];
  for (const r of Object.keys(roots)) {
    const x = cl(roots);
    delete x[r];
    out.push({ reg: cl(reg), roots: x });
  }
  for (const p of Object.keys(reg)) {
    const x = cl(reg);
    delete x[p];
    out.push({ reg: x, roots: cl(roots) });
  }
  for (const p of Object.keys(reg))
    for (const v of Object.keys(reg[p])) {
      const x = cl(reg);
      delete x[p][v];
      out.push({ reg: x, roots: cl(roots) });
      for (const d of Object.keys(reg[p][v])) {
        const y = cl(reg);
        delete y[p][v][d];
        out.push({ reg: y, roots: cl(roots) });
      }
    }
  return out;
}

// Redução gulosa: encolhe a entrada enquanto ela continuar falhando.
function shrinkBrute(c) {
  let cur = c;
  for (;;) {
    const next = candidates(cur).find((x) => checkBrute(x.reg, x.roots) !== null);
    if (!next) return cur;
    cur = next;
  }
}

function sizeOf({ reg, roots }) {
  let s = Object.keys(reg).length + Object.keys(roots).length;
  for (const p of Object.keys(reg)) for (const v of Object.keys(reg[p])) s += 1 + Object.keys(reg[p][v]).length;
  return s;
}

function genSmall(R) {
  const names = ['a', 'b', 'c', 'd', 'e'].slice(0, 1 + R.int(5));
  const all = R.chance(0.1) ? [...names, 'z'] : names; // 'z' nunca existe no registro
  const depsOf = () => {
    const d = {};
    const nd = R.int(3);
    for (let j = 0; j < nd; j++) d[R.pick(all)] = genRange(R);
    return d;
  };
  const reg = {};
  for (const n of names) {
    if (!R.chance(0.9)) continue; // pacote ausente do registro
    reg[n] = {};
    const nv = R.int(4);
    for (let j = 0; j < nv; j++) reg[n][`${R.int(4)}.${R.int(4)}.${R.int(4)}`] = depsOf();
  }
  const roots = {};
  const nr = R.int(3);
  for (let j = 0; j < nr; j++) roots[R.pick(all)] = genRange(R);
  return { reg, roots };
}

// Casos fixos: ciclos, auto-dependência, conflitos, alcançabilidade, vazios, ausentes.
const HAND = [
  { reg: { a: { '1.0.0': {}, '1.1.0': {} } }, roots: { a: '^1.0.0' } },
  { reg: { a: { '1.0.0': { b: '*' } }, b: { '1.0.0': { a: '*' } } }, roots: { a: '1' } },
  { reg: { a: { '1.0.0': { a: '^1.0.0' } } }, roots: { a: '1' } },
  {
    reg: {
      a: { '1.0.0': { b: '1', c: '1' } },
      b: { '1.0.0': { d: '1.0.0' } },
      c: { '1.0.0': { d: '2.0.0' } },
      d: { '1.0.0': {}, '2.0.0': {} },
    },
    roots: { a: '*' },
  },
  {
    reg: {
      a: { '1.0.0': { b: '*', c: '*' } },
      b: { '1.0.0': { d: '>=1.0.0' } },
      c: { '1.0.0': { d: '<2.0.0' } },
      d: { '0.5.0': {}, '1.5.0': {}, '2.0.0': {} },
    },
    roots: { a: '*' },
  },
  { reg: {}, roots: {} },
  { reg: {}, roots: { x: '*' } },
  { reg: { a: { '1.0.0': {} } }, roots: { a: '*' } },
  { reg: { a: {} }, roots: { a: '*' } },
  { reg: { a: { '1.0.0': {} }, b: { '1.0.0': {} } }, roots: { a: '*' } },
  {
    reg: { a: { '1.0.0': { b: '1' }, '2.0.0': {} }, b: { '1.0.0': { a: '2' } } },
    roots: { a: '*' },
  },
  { reg: { a: { '1.0.0': { b: '*' } }, b: { '1.0.0': {}, '2.0.0': { a: '*' } } }, roots: { a: '*', b: '2' } },
];

// ---------------------------------------------------------------- instâncias com solução planejada

const randVer = (R, m) => `${R.int(m)}.${R.int(m)}.${R.int(m)}`;

function randDeps(R, names) {
  const d = {};
  const n = R.int(3);
  for (let j = 0; j < n; j++) d[R.pick(names)] = genRange(R);
  return d;
}

function genPlanted(R) {
  const N = 6 + R.int(25);
  const names = Array.from({ length: N }, (_, i) => `p${i}`);
  const pv = {};
  for (const n of names) pv[n] = randVer(R, 4);
  const reg = {};
  for (const n of names) {
    reg[n] = { [pv[n]]: {} };
    const extra = 1 + R.int(3);
    for (let j = 0; j < extra; j++) {
      const v = randVer(R, 4);
      if (!Object.hasOwn(reg[n], v)) reg[n][v] = randDeps(R, names); // versões distratoras
    }
  }
  const roots = {};
  const nr = 1 + R.int(3);
  for (let i = 0; i < nr; i++) {
    const n = R.pick(names);
    roots[n] = satRange(R, pv[n]);
  }
  // Fecho alcançável a partir das raízes usando só as versões planejadas.
  const S = new Set(Object.keys(roots));
  const queue = [...S];
  while (queue.length) {
    const p = queue.shift();
    const deps = {};
    const nd = R.int(3);
    for (let j = 0; j < nd; j++) {
      const t = R.pick(names);
      if (!Object.hasOwn(deps, t)) deps[t] = satRange(R, pv[t]);
    }
    reg[p][pv[p]] = deps;
    for (const t of Object.keys(deps)) {
      if (!S.has(t)) {
        S.add(t);
        queue.push(t);
      }
    }
  }
  for (const n of names) if (!S.has(n)) reg[n][pv[n]] = randDeps(R, names);
  const planted = {};
  for (const p of S) planted[p] = pv[p];
  const bad = validInstall(reg, roots, planted);
  if (bad !== null) throw new Error(`bug do fuzzer (gerador planejado): ${bad}`);
  let expectNull = false;
  if (R.chance(0.2)) {
    roots.nope = '*'; // pacote que não existe no registro: não pode ser satisfeito
    expectNull = true;
  }
  return { reg, roots, planted, expectNull };
}

function checkPlanted({ reg, roots, planted, expectNull }) {
  at(`solve planejado (${Object.keys(reg).length} pacotes)`);
  const got = call(() => impl.solve(cl(reg), cl(roots)));
  if (expectNull) return got === null ? null : { obtained: got, expected: null };
  if (got === null || validInstall(reg, roots, got) !== null) {
    return { obtained: got, expected: `alguma instalação válida (ex. planejada: ${J(planted)})` };
  }
  return null;
}

// ---------------------------------------------------------------- fases

function phaseCompare() {
  for (const a of GRID)
    for (const b of GRID) {
      stats.compareVersions++;
      const got = call(() => impl.compareVersions(a, b));
      const exp = cmpT(parseV(a), parseV(b));
      if (got !== exp) fail('compareVersions', { a, b }, got, exp);
    }
  const R = makeRng(101);
  const triple = () => `${R.int(150)}.${R.int(150)}.${R.int(150)}`;
  for (let i = 0; i < 4000 && !overBudget(); i++) {
    const a = triple();
    const b = R.chance(0.3) ? a : triple();
    stats.compareVersions++;
    const got = call(() => impl.compareVersions(a, b));
    const exp = cmpT(parseV(a), parseV(b));
    if (got !== exp) fail('compareVersions', { a, b }, got, exp);
  }
}

function phaseRanges() {
  // Sanidade do próprio oráculo: as equivalências da spec têm de bater com o modelo.
  for (const [x, y] of EQUIV)
    for (const v of GRID)
      if (refSat(v, x) !== refSat(v, y)) throw new Error(`bug do fuzzer: modelo diverge da spec em ${x} ≡ ${y}`);

  for (const [x, y] of EQUIV)
    for (const v of GRID) {
      const e = refSat(v, y);
      at(`satisfies ${x}`);
      const gx = call(() => impl.satisfies(v, x));
      stats.satisfies++;
      if (gx !== e) fail('satisfies (faixa equivalente à tabela da especificação)', { version: v, range: x, equivalente: y }, gx, e);
    }

  const R = makeRng(202);
  const pool = [];
  for (let i = 0; i < 1500; i++) pool.push(genRange(R));
  pool.sort((p, q) => p.length - q.length); // contraexemplo mínimo primeiro
  for (const r of pool) {
    if (overBudget()) break;
    at(`satisfies ${r}`);
    for (const v of GRID) {
      const e = refSat(v, r);
      const g = call(() => impl.satisfies(v, r));
      stats.satisfies++;
      if (g !== e) fail('satisfies', { version: v, range: r }, g, e);
    }
  }
}

function phaseMax() {
  const R = makeRng(303);
  const cases = [];
  for (let i = 0; i < 1500; i++) {
    const n = R.int(9);
    const versions = Array.from({ length: n }, () => R.pick(GRID));
    cases.push({ versions, range: genRange(R) });
  }
  cases.sort((p, q) => p.versions.length + p.range.length - (q.versions.length + q.range.length));
  for (const c of cases) {
    if (overBudget()) break;
    const sat = c.versions.filter((v) => refSat(v, c.range));
    const e = sat.length === 0 ? null : sat.reduce((m, v) => (cmpT(parseV(v), parseV(m)) > 0 ? v : m));
    at(`maxSatisfying ${J(c.versions)} ${c.range}`);
    const g = call(() => impl.maxSatisfying(c.versions.slice(), c.range));
    stats.maxSatisfying++;
    if (g !== e) fail('maxSatisfying', { versions: c.versions, range: c.range }, g, e);
  }
}

function phaseInvalid() {
  for (const r of INVALID) {
    let thrown = null;
    let val;
    try {
      val = impl.satisfies('1.0.0', r);
    } catch (e) {
      thrown = e;
    }
    stats.invalidRanges++;
    if (!(thrown instanceof TypeError))
      fail('faixa inválida deve lançar TypeError (satisfies)', { range: r }, thrown ? `${thrown.name}: ${thrown.message}` : { retornou: val }, 'TypeError');
    thrown = null;
    try {
      val = impl.maxSatisfying(['1.0.0'], r);
    } catch (e) {
      thrown = e;
    }
    stats.invalidRanges++;
    if (!(thrown instanceof TypeError))
      fail('faixa inválida deve lançar TypeError (maxSatisfying)', { range: r }, thrown ? `${thrown.name}: ${thrown.message}` : { retornou: val }, 'TypeError');
  }
}

function phaseSolveHand() {
  for (const c of HAND) {
    stats.solveHand++;
    const f = checkBrute(c.reg, c.roots);
    if (f) fail('solve (caso fixo)', { registry: c.reg, roots: c.roots }, f.obtained, f.expected);
  }
}

function phaseSolveSmall() {
  const R = makeRng(404);
  const cases = [];
  for (let i = 0; i < 800; i++) cases.push(genSmall(R));
  cases.sort((p, q) => sizeOf(p) - sizeOf(q));
  for (const c of cases) {
    if (overBudget()) break;
    stats.solveSmall++;
    if (checkBrute(c.reg, c.roots) !== null) {
      const m = shrinkBrute(c);
      const f = checkBrute(m.reg, m.roots);
      fail('solve', { registry: m.reg, roots: m.roots }, f.obtained, f.expected);
    }
  }
}

function phasePlanted() {
  const R = makeRng(505);
  for (let i = 0; i < 40 && !overBudget(); i++) {
    const c = genPlanted(R);
    stats.solvePlanted++;
    const f = checkPlanted(c);
    if (f) fail('solve (instância com solução planejada)', { registry: c.reg, roots: c.roots }, f.obtained, f.expected);
  }
}

// ---------------------------------------------------------------- worker

async function workerMain() {
  impl = await import(SRC);
  try {
    phaseCompare();
    phaseRanges();
    phaseMax();
    phaseInvalid();
    phaseSolveHand();
    phaseSolveSmall();
    phasePlanted();
  } catch (e) {
    if (e instanceof Failure) {
      parentPort.postMessage({ t: 'fail', report: e.message });
      return;
    }
    throw e; // erro do próprio fuzzer: o processo principal reporta
  }
  const secs = ((Date.now() - T0) / 1000).toFixed(1);
  const report =
    `OK: nenhum contraexemplo (${J(stats)}) em ${secs} s` +
    (partial ? ' — orçamento de tempo atingido, cobertura parcial' : '');
  parentPort.postMessage({ t: 'ok', report });
}
