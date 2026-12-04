// Fuzzer para src/diff.js (diff, patch, invert, hunks).
// Uso: node fuzz/fuzz.mjs
// Saída 0: tudo conferiu. Saída 1: imprime o PRIMEIRO contraexemplo, já reduzido (entrada, obtido, esperado).
// Roda em worker thread: travamento da implementação vira falha em vez de deixar o fuzzer preso.
// Oráculo: LCS por programação dinâmica (só para entradas pequenas) + modelo ingênuo de patch/hunks.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const SEED = 0x5eed1234;
const HARD_LIMIT_MS = 20_000;       // passou disso = travamento
const PROP_BUDGET_MS = 1_500;       // teto de tempo por propriedade na fase aleatória
const PERF_SMALL_LIMIT_MS = 2_000;  // spec: 20 000 linhas com poucas alterações, "bem abaixo de 2 s"
const PERF_DIFF_LIMIT_MS = 5_000;   // spec: 1 500 × 1 500 totalmente diferentes, "poucos segundos"
const OP_TYPES = ['equal', 'delete', 'insert'];
const OP_SET = new Set(OP_TYPES);
const ALPHA = ['a', 'b', 'c', '', '__proto__', 'constructor', 'x y', '0', 'toString'];

// ───────────────────────── processo principal: vigia o worker ─────────────────────────
function mainThread() {
  const worker = new Worker(fileURLToPath(import.meta.url));
  let lastCase = '(nenhum)';
  let finished = false;
  const finish = (code, text) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    if (text) console.log(text);
    process.exitCode = code;
    worker.terminate();
  };
  const timer = setTimeout(
    () => finish(1, `FALHA: travamento — passou de ${HARD_LIMIT_MS / 1000} s.\núltimo caso iniciado: ${lastCase}`),
    HARD_LIMIT_MS,
  );
  worker.on('message', (m) => {
    if (m.type === 'case') lastCase = m.label;
    else if (m.type === 'fail') finish(1, m.text);
    else if (m.type === 'ok') finish(0, m.text);
  });
  worker.on('error', (e) => finish(1, `FALHA: exceção não tratada (implementação ou fuzzer): ${e && e.stack ? e.stack : e}`));
  worker.on('exit', (code) => finish(1, `FALHA: worker terminou sem resultado (código ${code}). último caso: ${lastCase}`));
}

// ───────────────────────── worker: executa os testes ─────────────────────────
let impl;
const stats = { casos: 0 };
const send = (m) => parentPort.postMessage(m);

async function workerThread() {
  impl = await import(new URL('../src/diff.js', import.meta.url).href);
  try {
    const failure = runAllRandom() ?? runPerf();
    if (failure) send({ type: 'fail', text: failure });
    else send({ type: 'ok', text: `OK: ${stats.casos} casos aleatórios e testes de desempenho passaram (semente 0x${SEED.toString(16)}).` });
  } catch (e) {
    send({ type: 'fail', text: `FALHA: erro interno do fuzzer: ${e && e.stack ? e.stack : e}` });
  }
}

// ───────────────────────── utilidades ─────────────────────────
function mulberry32(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (n) => Math.floor(next() * n) }; // int(0) === 0
}

const pick = (rng, arr) => arr[rng.int(arr.length)];
const clone = (x) => structuredClone(x);
const safeJson = (x) => { try { return JSON.stringify(x) ?? String(x); } catch { return String(x); } };
const errMsg = (e) => (e instanceof Error ? `${e.constructor.name}: ${e.message}` : `não-Error ${safeJson(e) ?? String(e)}`);
const proj = (o) => (o && typeof o === 'object' ? { type: o.type, line: o.line } : o);
const projOps = (ops) => (Array.isArray(ops) ? ops.map(proj) : ops);
const projHunk = (h) => (h && typeof h === 'object' && Array.isArray(h.ops)
  ? { aStart: h.aStart, aCount: h.aCount, bStart: h.bStart, bCount: h.bCount, ops: projOps(h.ops) }
  : h);
function tryRun(f) {
  try { return { ok: true, value: f() }; } catch (err) { return { ok: false, err }; }
}

// ───────────────────────── oráculos (modelos ingênuos) ─────────────────────────
// Tabela LCS completa: só para entradas pequenas.
function lcsTable(a, b) {
  const n = a.length, m = b.length;
  const T = [];
  for (let i = 0; i <= n; i++) T.push(new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      T[i][j] = a[i] === b[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
  return T;
}

// Script mínimo de referência (backtrack da LCS).
function refDiff(a, b) {
  const T = lcsTable(a, b);
  const out = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { out.push({ type: 'equal', line: a[i] }); i++; j++; }
    else if (T[i + 1][j] >= T[i][j + 1]) { out.push({ type: 'delete', line: a[i] }); i++; }
    else { out.push({ type: 'insert', line: b[j] }); j++; }
  }
  while (i < a.length) out.push({ type: 'delete', line: a[i++] });
  while (j < b.length) out.push({ type: 'insert', line: b[j++] });
  return out;
}

// Verifica que o script consome a e b exatamente, na ordem, e que as linhas batem.
// Devolve null se válido, ou o motivo.
function validateScript(a, b, ops) {
  if (!Array.isArray(ops)) return `não é array (${typeof ops})`;
  let ia = 0, ib = 0;
  for (let k = 0; k < ops.length; k++) {
    const op = ops[k];
    if (!op || typeof op !== 'object' || !OP_SET.has(op.type) || typeof op.line !== 'string')
      return `operação ${k} malformada: ${safeJson(op)}`;
    if (op.type === 'equal') {
      if (ia >= a.length || ib >= b.length || a[ia] !== op.line || b[ib] !== op.line)
        return `equal ${k} ${safeJson(op.line)} não casa com a[${ia}] e b[${ib}]`;
      ia++; ib++;
    } else if (op.type === 'delete') {
      if (ia >= a.length || a[ia] !== op.line) return `delete ${k} ${safeJson(op.line)} não casa com a[${ia}]`;
      ia++;
    } else {
      if (ib >= b.length || b[ib] !== op.line) return `insert ${k} ${safeJson(op.line)} não casa com b[${ib}]`;
      ib++;
    }
  }
  if (ia !== a.length || ib !== b.length) return `consumiu ${ia}/${a.length} de a e ${ib}/${b.length} de b`;
  return null;
}

const countEdits = (ops) => ops.filter((o) => o.type !== 'equal').length;

// Modelo de patch: resultado ou erro, conforme a especificação.
function modelPatch(a, ops) {
  const out = [];
  let ia = 0;
  for (let k = 0; k < ops.length; k++) {
    const op = ops[k];
    if (op.type === 'insert') { out.push(op.line); continue; }
    if (ia >= a.length) return { error: `op ${k} (${op.type}) consome além do fim de a` };
    if (a[ia] !== op.line) return { error: `op ${k} (${op.type} ${safeJson(op.line)}) não casa com a[${ia}] = ${safeJson(a[ia])}` };
    if (op.type === 'equal') out.push(a[ia]);
    ia++;
  }
  if (ia !== a.length) return { error: `a consumido só até ${ia} de ${a.length}` };
  return { result: out };
}

// Modelo de hunks: grupos de alterações separados por mais de 2·context linhas iguais.
function hunksModel(ops, ctx) {
  const runs = [];
  for (let i = 0; i < ops.length;) {
    if (ops[i].type === 'equal') { i++; continue; }
    let j = i;
    while (j < ops.length && ops[j].type !== 'equal') j++;
    runs.push([i, j]);
    i = j;
  }
  const groups = [];
  for (const [s, e] of runs) {
    const g = groups[groups.length - 1];
    if (g && s - g[1] <= 2 * ctx) g[1] = e; // linhas iguais entre os grupos: s - fim_anterior
    else groups.push([s, e]);
  }
  return groups.map(([s, e]) => {
    const from = Math.max(0, s - ctx), to = Math.min(ops.length, e + ctx);
    let aBefore = 0, bBefore = 0;
    for (let i = 0; i < from; i++) {
      if (ops[i].type !== 'insert') aBefore++;
      if (ops[i].type !== 'delete') bBefore++;
    }
    const slice = ops.slice(from, to).map(proj);
    const aCount = slice.filter((o) => o.type !== 'insert').length;
    const bCount = slice.filter((o) => o.type !== 'delete').length;
    return {
      aStart: aCount ? aBefore + 1 : aBefore,
      aCount,
      bStart: bCount ? bBefore + 1 : bBefore,
      bCount,
      ops: slice,
    };
  });
}

// ───────────────────────── geradores ─────────────────────────
function genLines(rng, maxLen) {
  const alphabet = ALPHA.slice(0, 1 + rng.int(ALPHA.length));
  const n = rng.int(maxLen + 1);
  return Array.from({ length: n }, () => (rng.int(5) === 0 ? `L${rng.int(30)}` : pick(rng, alphabet)));
}

function mutateLines(rng, a) {
  const b = a.slice();
  for (let e = rng.int(5); e > 0; e--) {
    const k = rng.int(3);
    if (k === 0 && b.length) b.splice(rng.int(b.length), 1);
    else if (k === 1) b.splice(rng.int(b.length + 1), 0, pick(rng, ALPHA));
    else if (b.length) b[rng.int(b.length)] = pick(rng, ALPHA);
  }
  return b;
}

function genPair(rng, maxLen = 12) {
  const a = genLines(rng, maxLen);
  const b = rng.int(10) < 6 ? mutateLines(rng, a) : genLines(rng, maxLen);
  return { a, b };
}

function genPatchCase(rng) {
  const { a, b } = genPair(rng);
  if (rng.int(3) === 0) {
    // scripts arbitrários (quase sempre inválidos)
    const len = rng.int(a.length + 4);
    const ops = Array.from({ length: len }, () => ({
      type: OP_TYPES[rng.int(3)],
      line: a.length && rng.int(2) ? pick(rng, a) : pick(rng, ALPHA),
    }));
    return { a, ops };
  }
  // script de referência, possivelmente corrompido
  const ops = refDiff(a, b);
  for (let m = rng.int(3); m > 0; m--) {
    const k = rng.int(3);
    if (k === 0 && ops.length) {
      const i = rng.int(ops.length);
      ops[i] = { type: ops[i].type, line: pick(rng, ALPHA) };
    } else if (k === 1 && ops.length) ops.splice(rng.int(ops.length), 1);
    else ops.splice(rng.int(ops.length + 1), 0, { type: OP_TYPES[rng.int(3)], line: pick(rng, ALPHA) });
  }
  return { a, ops };
}

function genHunkCase(rng) {
  const { a, b } = genPair(rng, 30);
  const r = rng.int(12);
  const context = r === 0 ? null : r === 1 ? 20 : rng.int(6); // null = chamada sem o 2º argumento
  return { a, b, context };
}

// Casos de borda fixos.
const EDGE_PAIRS = [
  { a: [], b: [] },
  { a: [], b: ['x'] },
  { a: ['x'], b: [] },
  { a: ['a'], b: ['a'] },
  { a: ['a', 'a', 'a'], b: ['a'] },
  { a: [''], b: [''] },
  { a: [''], b: ['', ''] },
  { a: ['__proto__'], b: ['constructor'] },
  { a: ['a', 'b'], b: ['b', 'a'] },
  { a: ['a', 'b', 'c'], b: ['c', 'b', 'a'] },
  { a: ['x', 'y', 'x', 'y'], b: ['y', 'x', 'y', 'x'] },
  { a: ['p', 'q'], b: ['r', 's', 't'] },
];

// Fronteira exata do agrupamento: gap de linhas iguais = 2c-1, 2c, 2c+1.
const GAP_CASES = [];
for (let c = 0; c <= 3; c++)
  for (const gap of [2 * c - 1, 2 * c, 2 * c + 1]) {
    if (gap < 0) continue;
    const mid = Array.from({ length: gap }, (_, i) => `e${i}`);
    GAP_CASES.push({ a: ['p', ...mid, 'q'], b: ['P', ...mid, 'Q'], context: c });
  }

const HUNK_FIXED = [
  ...EDGE_PAIRS.flatMap((p) => [null, 0, 1, 2, 3].map((context) => ({ ...p, context }))),
  ...GAP_CASES,
];

// ───────────────────────── checagens (retornam null ou { obtido, esperado }) ─────────────────────────
function checkDiff({ a, b }) {
  const lcs = lcsTable(a, b)[0][0];
  const want = a.length + b.length - 2 * lcs;
  const r = tryRun(() => impl.diff(clone(a), clone(b)));
  if (!r.ok) return { obtido: `exceção: ${errMsg(r.err)}`, esperado: `script válido com ${want} operações` };
  const why = validateScript(a, b, r.value);
  if (why) return { obtido: safeJson(r.value), esperado: `script válido: ${why}` };
  const cost = countEdits(r.value);
  if (cost !== want)
    return { obtido: `${cost} operações delete+insert`, esperado: `${want} (|a|+|b|-2·LCS = ${a.length}+${b.length}-2·${lcs})` };
  return null;
}

function checkRoundtrip({ a, b }) {
  const d = tryRun(() => impl.diff(clone(a), clone(b)));
  if (!d.ok) return { obtido: `exceção em diff: ${errMsg(d.err)}`, esperado: safeJson(b) };
  const p = tryRun(() => impl.patch(clone(a), clone(d.value)));
  if (!p.ok) return { obtido: `exceção em patch: ${errMsg(p.err)}`, esperado: safeJson(b) };
  if (!isDeepStrictEqual(p.value, b)) return { obtido: safeJson(p.value), esperado: safeJson(b) };
  return null;
}

function checkPatch({ a, ops }) {
  const m = modelPatch(a, ops);
  const r = tryRun(() => impl.patch(clone(a), clone(ops)));
  if (m.error) {
    if (r.ok) return { obtido: `retornou ${safeJson(r.value)}`, esperado: `lançar Error (${m.error})` };
    if (!(r.err instanceof Error)) return { obtido: `lançou não-Error: ${errMsg(r.err)}`, esperado: `lançar Error (${m.error})` };
    return null;
  }
  if (!r.ok) return { obtido: `exceção: ${errMsg(r.err)}`, esperado: safeJson(m.result) };
  if (!isDeepStrictEqual(r.value, m.result)) return { obtido: safeJson(r.value), esperado: safeJson(m.result) };
  return null;
}

function checkInvert({ a, b }) {
  const ops = refDiff(a, b);
  const want = ops.map((o) => ({ type: o.type === 'insert' ? 'delete' : o.type === 'delete' ? 'insert' : 'equal', line: o.line }));
  const r1 = tryRun(() => impl.invert(clone(ops)));
  if (!r1.ok) return { obtido: `exceção: ${errMsg(r1.err)}`, esperado: safeJson(want) };
  if (!isDeepStrictEqual(projOps(r1.value), want)) return { obtido: safeJson(projOps(r1.value)), esperado: safeJson(want) };
  const r2 = tryRun(() => impl.invert(clone(r1.value)));
  if (!r2.ok) return { obtido: `exceção ao inverter duas vezes: ${errMsg(r2.err)}`, esperado: safeJson(ops) };
  if (!isDeepStrictEqual(projOps(r2.value), ops)) return { obtido: safeJson(projOps(r2.value)), esperado: safeJson(ops) };
  const p = tryRun(() => impl.patch(clone(b), impl.invert(impl.diff(clone(a), clone(b)))));
  if (!p.ok) return { obtido: `exceção: ${errMsg(p.err)}`, esperado: safeJson(a) };
  if (!isDeepStrictEqual(p.value, a)) return { obtido: safeJson(p.value), esperado: safeJson(a) };
  return null;
}

function checkHunks({ a, b, context }) {
  const ops = refDiff(a, b);
  const exp = hunksModel(ops, context ?? 3);
  const call = context === null
    ? () => impl.hunks(clone(ops))
    : () => impl.hunks(clone(ops), context);
  const r = tryRun(call);
  if (!r.ok) return { obtido: `exceção: ${errMsg(r.err)}`, esperado: safeJson(exp) };
  if (!Array.isArray(r.value)) return { obtido: safeJson(r.value), esperado: safeJson(exp) };
  const got = r.value.map(projHunk);
  if (!isDeepStrictEqual(got, exp)) return { obtido: safeJson(got), esperado: safeJson(exp) };
  return null;
}

// ───────────────────────── execução com redução ─────────────────────────
function runCheck(prop, input) {
  stats.casos++;
  send({ type: 'case', label: `${prop.name}: ${safeJson(input)}` });
  try {
    return prop.check(input);
  } catch (e) {
    return { obtido: `exceção do fuzzer: ${e && e.message}`, esperado: '(verificar fuzzer)' };
  }
}

// Redução: remove elementos das listas e diminui o contexto enquanto a falha persistir.
function shrink(prop, input) {
  let cur = input;
  let progress = true;
  while (progress) {
    progress = false;
    for (const key of prop.arrays ?? []) {
      for (let i = 0; i < cur[key].length; i++) {
        const cand = { ...cur, [key]: cur[key].filter((_, j) => j !== i) };
        if (runCheck(prop, cand)) { cur = cand; progress = true; i--; }
      }
    }
    if (prop.numeric && typeof cur[prop.numeric] === 'number') {
      for (const v of [0, cur[prop.numeric] - 1]) {
        if (v < 0 || v >= cur[prop.numeric]) continue;
        const cand = { ...cur, [prop.numeric]: v };
        if (runCheck(prop, cand)) { cur = cand; progress = true; break; }
      }
    }
  }
  return cur;
}

function reportFail(prop, input, f) {
  return [
    `FALHA em ${prop.name}`,
    `entrada: ${safeJson(input)}`,
    `obtido: ${f.obtido}`,
    `esperado: ${f.esperado}`,
  ].join('\n');
}

function runProp(prop, rng) {
  const t0 = Date.now();
  const fixed = prop.fixed ?? [];
  const total = fixed.length + prop.iterations;
  for (let i = 0; i < total; i++) {
    if (i >= fixed.length && Date.now() - t0 > PROP_BUDGET_MS) break;
    const input = i < fixed.length ? fixed[i] : prop.gen(rng);
    const f = runCheck(prop, input);
    if (f) {
      const min = shrink(prop, input);
      return reportFail(prop, min, runCheck(prop, min) ?? f);
    }
  }
  return null;
}

const PROPS = [
  { name: 'diff: script válido e mínimo (ops = |a|+|b|-2·LCS)', arrays: ['a', 'b'], iterations: 3000, gen: genPair, fixed: EDGE_PAIRS, check: checkDiff },
  { name: 'diff+patch: patch(a, diff(a,b)) == b', arrays: ['a', 'b'], iterations: 2000, gen: genPair, fixed: EDGE_PAIRS, check: checkRoundtrip },
  { name: 'patch: casa com o modelo (válido ⇒ resultado; inválido ⇒ Error)', arrays: ['a', 'ops'], iterations: 4000, gen: genPatchCase, fixed: [], check: checkPatch },
  { name: 'invert: troca tipos, é involutivo e desfaz o diff', arrays: ['a', 'b'], iterations: 2000, gen: genPair, fixed: EDGE_PAIRS, check: checkInvert },
  { name: 'hunks: agrupamento, contexto e índices 1-based', arrays: ['a', 'b'], numeric: 'context', iterations: 3000, gen: genHunkCase, fixed: HUNK_FIXED, check: checkHunks },
];

function runAllRandom() {
  const rng = mulberry32(SEED);
  for (const prop of PROPS) {
    const f = runProp(prop, rng);
    if (f) return f;
  }
  return null;
}

// ───────────────────────── desempenho (entradas grandes, sem oráculo LCS) ─────────────────────────
function perfCase(desc, a, b, target, exact, limitMs) {
  send({ type: 'case', label: `desempenho: ${desc}` });
  const entrada = `${desc} (|a|=${a.length}, |b|=${b.length})`;
  const t0 = performance.now();
  const r = tryRun(() => impl.diff(a, b));
  const dt = performance.now() - t0;
  if (!r.ok) return `FALHA em desempenho\nentrada: ${entrada}\nobtido: exceção: ${errMsg(r.err)}\nesperado: script válido`;
  const fail = (obtido, esperado) => `FALHA em desempenho\nentrada: ${entrada}\nobtido: ${obtido}\nesperado: ${esperado}`;
  const why = validateScript(a, b, r.value);
  if (why) return fail(`script inválido: ${why.slice(0, 200)}`, 'script válido');
  const cost = countEdits(r.value);
  if (exact ? cost !== target : cost > target)
    return fail(`${cost} operações delete+insert`, exact ? `${target}` : `no máximo ${target}`);
  if (dt > limitMs) return fail(`${dt.toFixed(0)} ms`, `menos de ${limitMs} ms`);
  const p = tryRun(() => impl.patch(a, r.value));
  if (!p.ok || !isDeepStrictEqual(p.value, b))
    return fail(p.ok ? 'patch não reproduz b' : `exceção em patch: ${errMsg(p.err)}`, 'patch(a, diff(a,b)) == b');
  return null;
}

function runPerf() {
  const rng = mulberry32(SEED ^ 0xabc);
  // 20 000 linhas com ~40 alterações: custo ≤ custo do script construído (o mínimo é ≤ qualquer script válido).
  const a1 = Array.from({ length: 20000 }, (_, i) => `linha ${i}`);
  const b1 = a1.slice();
  let bound = 0;
  for (let e = 0; e < 40; e++) {
    const k = rng.int(3);
    if (k === 0) { b1.splice(rng.int(b1.length), 1); bound += 1; }
    else if (k === 1) { b1.splice(rng.int(b1.length + 1), 0, `nova ${e}`); bound += 1; }
    else { b1[rng.int(b1.length)] = `troca ${e}`; bound += 2; }
  }
  const f1 = perfCase('20 000 linhas, poucas alterações', a1, b1, bound, false, PERF_SMALL_LIMIT_MS);
  if (f1) return f1;
  // 1500 × 1500 sem linha em comum: LCS = 0, distância de edição exatamente 3000.
  const a2 = Array.from({ length: 1500 }, (_, i) => `a${i}`);
  const b2 = Array.from({ length: 1500 }, (_, i) => `b${i}`);
  return perfCase('1500 × 1500 totalmente diferentes', a2, b2, 3000, true, PERF_DIFF_LIMIT_MS);
}

if (isMainThread) mainThread(); else workerThread();
