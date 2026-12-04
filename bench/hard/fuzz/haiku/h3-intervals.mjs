// Fuzzer determinístico para src/intervals.js (ver especificação na tarefa).
//
// Uso:  node fuzz/fuzz.mjs [caminho-da-implementação]
//
// Oráculo: a pertinência em ℝ é definida diretamente pela especificação
// (função inSet). Para qualquer conjunto de entradas, a pertinência é
// constante em cada aberto entre extremos finitos consecutivos e nos próprios
// extremos. Amostrando esses pontos é possível reconstruir EXATAMENTE a forma
// canônica esperada, que é então comparada por igualdade estrita com a saída.
// Além disso há propriedades de formato (format, parse, measure, contains,
// isSubset) e de erro (parse inválido lança SyntaxError).
//
// O processo principal roda o fuzzer em um processo filho com limite de tempo,
// para que travamentos da implementação também contem como falha.

import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const SEED = 0x5eed1234;
const RUNS = 4000;
const WALL_MS = 20000;

// ---------------------------------------------------------------- PRNG
function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const int = (n) => Math.floor(rnd() * n);
const chance = (p) => rnd() < p;
const pick = (arr) => arr[int(arr.length)];

// ---------------------------------------------------------------- geração
// Valores finitos em grade pequena: produz empates, encostes e sobreposições.
// Sem -0 e sem notação exponencial (String(n) é o formato da especificação).
const FINITE = [-4, -3, -2, -1, -0.5, -0.25, -0.1, 0, 0.1, 0.25, 0.5, 1, 1.5, 2, 2.5, 3, 4, 1000000, -1000000];

function genInterval() {
  const lo = chance(0.12) ? -Infinity : pick(FINITE);
  let hi = chance(0.12) ? Infinity : pick(FINITE);
  if (Number.isFinite(lo) && chance(0.25)) hi = lo; // pontos e vazios
  return { lo, hi, loClosed: chance(0.5), hiClosed: chance(0.5) };
}

function genSet() {
  const n = pick([0, 1, 1, 2, 2, 3, 3, 4, 5, 6]);
  const out = [];
  for (let i = 0; i < n; i++) {
    if (out.length && chance(0.1)) out.push({ ...pick(out) }); // duplicata
    else out.push(genInterval());
  }
  return out;
}

function genStyle() {
  return {
    sp: int(3), // espaços dentro de colchetes/chaves: 0..2
    cs: 1 + int(2), // espaços ao redor de vírgula/união: 1..2
    u: pick(['∪', 'U']),
    pinf: pick(['+∞', '∞', '+inf', 'inf']),
    ninf: pick(['-∞', '-inf']),
  };
}

const DEF_ST = { sp: 0, cs: 1, u: '∪', pinf: '+∞', ninf: '-∞' };

// ---------------------------------------------------------------- oráculo
const isFin = Number.isFinite;

function inI(I, x) {
  const loOk = I.lo < x || (I.loClosed && isFin(I.lo) && I.lo === x);
  const hiOk = x < I.hi || (I.hiClosed && isFin(I.hi) && I.hi === x);
  return loOk && hiOk;
}
const inSet = (set, x) => set.some((I) => inI(I, x));
const nonEmpty = (I) => I.lo < I.hi || (I.lo === I.hi && isFin(I.lo) && I.loClosed && I.hiClosed);

function finiteEnds(sets) {
  const s = new Set();
  for (const set of sets) for (const I of set) {
    if (isFin(I.lo)) s.add(I.lo);
    if (isFin(I.hi)) s.add(I.hi);
  }
  return [...s].sort((p, q) => p - q);
}

// Sequência alternada: célula, ponto, célula, ponto, ..., célula.
function seqOf(E) {
  if (!E.length) return [{ x: 0, pt: false }];
  const seq = [{ x: E[0] - 1, pt: false }];
  E.forEach((e, i) => {
    seq.push({ x: e, pt: true });
    if (i + 1 < E.length) seq.push({ x: (e + E[i + 1]) / 2, pt: false });
  });
  seq.push({ x: E[E.length - 1] + 1, pt: false });
  return seq;
}

// Forma canônica esperada de {x : pred(x)}, a partir dos extremos E.
function canon(pred, E) {
  const seq = seqOf(E);
  const n = seq.length;
  const mem = seq.map((s) => pred(s.x));
  const out = [];
  let k = 0;
  while (k < n) {
    if (!mem[k]) { k++; continue; }
    const s = k;
    while (k + 1 < n && mem[k + 1]) k++;
    const e = k;
    k++;
    let lo, loClosed, hi, hiClosed;
    if (s === 0) { lo = -Infinity; loClosed = false; }
    else if (seq[s].pt) { lo = seq[s].x; loClosed = true; }
    else { lo = seq[s - 1].x; loClosed = false; }
    if (e === n - 1) { hi = Infinity; hiClosed = false; }
    else if (seq[e].pt) { hi = seq[e].x; hiClosed = true; }
    else { hi = seq[e + 1].x; hiClosed = false; }
    out.push({ lo, hi, loClosed, hiClosed });
  }
  return out;
}

const fnum = (n) => (n === -Infinity ? '-∞' : n === Infinity ? '+∞' : String(n));
function fmtExpected(c) {
  if (!c.length) return '∅';
  return c
    .map((I) => (I.lo === I.hi ? `{${String(I.lo)}}`
      : `${I.loClosed ? '[' : '('}${fnum(I.lo)}, ${fnum(I.hi)}${I.hiClosed ? ']' : ')'}`))
    .join(' ∪ ');
}

function expectedMeasure(c) {
  let t = 0;
  for (const I of c) {
    if (!isFin(I.lo) || !isFin(I.hi)) return Infinity;
    t += I.hi - I.lo;
  }
  return t;
}

// Texto de entrada gerado a partir de um conjunto, com variações de estilo.
function render(set, st) {
  const ne = set.filter(nonEmpty);
  if (!ne.length) return '∅';
  const sp = ' '.repeat(st.sp);
  const cs = ' '.repeat(st.cs);
  const parts = ne.map((I) => {
    if (I.lo === I.hi) return `{${sp}${String(I.lo)}${sp}}`;
    const open = isFin(I.lo) && I.loClosed ? '[' : '(';
    const close = isFin(I.hi) && I.hiClosed ? ']' : ')';
    const lo = I.lo === -Infinity ? st.ninf : String(I.lo);
    const hi = I.hi === Infinity ? st.pinf : String(I.hi);
    return `${open}${sp}${lo}${sp},${cs}${hi}${sp}${close}`;
  });
  return parts.join(`${cs}${st.u}${cs}`);
}

// Mutação que torna o texto sintaticamente inválido.
function mutateText(t, mut) {
  const chars = [...t];
  const idxOf = (set) => chars.map((ch, i) => (set.includes(ch) ? i : -1)).filter((i) => i >= 0);
  const cand = mut.kind === 0 ? idxOf([',']) : mut.kind === 1 ? idxOf([')', ']', '}']) : [];
  if (cand.length) chars.splice(cand[mut.pos % cand.length], 1);
  else chars.splice(mut.pos % (chars.length + 1), 0, 'x'); // 'x' nunca é token válido
  return chars.join('');
}

// ---------------------------------------------------------------- checagens
const show = (v) => {
  const s = JSON.stringify(v, (k, val) => (typeof val === 'number' && !isFin(val) ? String(val) : val));
  return s === undefined ? String(v) : s;
};
const same = (a, b) => {
  try { assert.deepStrictEqual(a, b); return true; } catch { return false; }
};
const fail = (prop, input, got, expected) => ({ prop, input, got, expected });
const errText = (e) => `exceção ${e && e.name}: ${e && e.message}`;

// Operações de conjuntos: resultado deve ser exatamente a forma canônica.
function setOp(I, name, arity, predOf, c) {
  const sets = arity === 1 ? [c.a] : [c.a, c.b];
  const input = arity === 1 ? { a: c.a } : { a: c.a, b: c.b };
  const snap = structuredClone(sets);
  let got;
  try {
    got = I[name](...sets);
  } catch (e) {
    return fail(name, input, errText(e), '(conjunto canônico)');
  }
  if (!same(sets, snap)) return fail(name, input, 'entrada foi modificada', 'entrada intacta');
  const exp = canon(predOf(sets), finiteEnds(sets));
  return same(got, exp) ? null : fail(name, input, got, exp);
}

const SET_OPS = [
  ['normalize', 1, ([a]) => (x) => inSet(a, x)],
  ['union', 2, ([a, b]) => (x) => inSet(a, x) || inSet(b, x)],
  ['intersect', 2, ([a, b]) => (x) => inSet(a, x) && inSet(b, x)],
  ['difference', 2, ([a, b]) => (x) => inSet(a, x) && !inSet(b, x)],
  ['symmetricDifference', 2, ([a, b]) => (x) => inSet(a, x) !== inSet(b, x)],
  ['complement', 1, ([a]) => (x) => !inSet(a, x)],
];

const CHECKS = SET_OPS.map(([name, arity, predOf]) => [name, (c, I) => setOp(I, name, arity, predOf, c)]);

CHECKS.push(['contains', (c, I) => {
  const exp = inSet(c.a, c.x);
  let got;
  try { got = I.contains(c.a, c.x); } catch (e) { return fail('contains', { a: c.a, x: c.x }, errText(e), exp); }
  return typeof got === 'boolean' && got === exp ? null : fail('contains', { a: c.a, x: c.x }, got, exp);
}]);

CHECKS.push(['isSubset', (c, I) => {
  const E = finiteEnds([c.a, c.b]);
  const exp = seqOf(E).every((s) => !inSet(c.a, s.x) || inSet(c.b, s.x));
  const input = { a: c.a, b: c.b };
  let got;
  try { got = I.isSubset(c.a, c.b); } catch (e) { return fail('isSubset', input, errText(e), exp); }
  return typeof got === 'boolean' && got === exp ? null : fail('isSubset', input, got, exp);
}]);

CHECKS.push(['measure', (c, I) => {
  const exp = expectedMeasure(canon((x) => inSet(c.a, x), finiteEnds([c.a])));
  let got;
  try { got = I.measure(c.a); } catch (e) { return fail('measure', { a: c.a }, errText(e), exp); }
  let ok;
  if (exp === Infinity) ok = got === Infinity;
  else ok = typeof got === 'number' && Math.abs(got - exp) <= 1e-9 * Math.max(1, exp);
  return ok ? null : fail('measure', { a: c.a }, got, exp);
}]);

CHECKS.push(['format', (c, I) => {
  const exp = fmtExpected(canon((x) => inSet(c.a, x), finiteEnds([c.a])));
  let got;
  try { got = I.format(c.a); } catch (e) { return fail('format', { a: c.a }, errText(e), exp); }
  return got === exp ? null : fail('format', { a: c.a }, got, exp);
}]);

CHECKS.push(['parse', (c, I) => {
  const text = render(c.a, c.st);
  const exp = canon((x) => inSet(c.a, x), finiteEnds([c.a]));
  const input = { texto: text };
  let got;
  try { got = I.parse(text); } catch (e) { return fail('parse', input, errText(e), exp); }
  return same(got, exp) ? null : fail('parse', input, got, exp);
}]);

CHECKS.push(['parse-inválido', (c, I) => {
  const text = mutateText(render(c.a, c.st), c.mut);
  const input = { texto: text };
  try {
    I.parse(text);
  } catch (e) {
    if (e instanceof SyntaxError) return null;
    return fail('parse-inválido', input, errText(e), 'SyntaxError');
  }
  return fail('parse-inválido', input, 'retornou sem erro', 'SyntaxError');
}]);

// ---------------------------------------------------------------- redução
function simpler(v) {
  if (!isFin(v)) return [];
  const z = (t) => (t === 0 ? 0 : t);
  return [...new Set([0, Math.trunc(v), Math.round(v)].map(z))].filter((t) => t !== v);
}

function shrinkCands(c) {
  const out = [];
  for (const key of ['a', 'b']) {
    const s = c[key];
    if (s) s.forEach((_, i) => out.push({ ...c, [key]: s.filter((_, j) => j !== i) }));
  }
  for (const key of ['a', 'b']) {
    const s = c[key];
    if (!s) continue;
    s.forEach((I, i) => {
      const alts = [];
      for (const f of ['lo', 'hi']) for (const v of simpler(I[f])) alts.push({ ...I, [f]: v });
      if (I.loClosed) alts.push({ ...I, loClosed: false });
      if (I.hiClosed) alts.push({ ...I, hiClosed: false });
      for (const J of alts) out.push({ ...c, [key]: s.map((K, j) => (j === i ? J : K)) });
    });
  }
  if (c.x !== undefined) for (const v of simpler(c.x)) out.push({ ...c, x: v });
  return out;
}

function shrink(check, c, I) {
  let cur = c;
  let budget = 800;
  for (let improved = true; improved && budget > 0;) {
    improved = false;
    for (const cand of shrinkCands(cur)) {
      if (--budget <= 0) break;
      if (check(cand, I)) { cur = cand; improved = true; break; }
    }
  }
  return cur;
}

// ---------------------------------------------------------------- driver
function runAll(c, I, where) {
  for (const [name, check] of CHECKS) {
    const f = check(c, I);
    if (f) {
      const min = shrink((cc, II) => check(cc, II), c, I);
      const mf = check(min, I) || f;
      console.log(`FALHA na propriedade "${name}" (${where}), após redução:`);
      console.log(`  entrada:  ${show(mf.input)}`);
      console.log(`  obtido:   ${show(mf.got)}`);
      console.log(`  esperado: ${show(mf.expected)}`);
      return false;
    }
  }
  return true;
}

const I_ = (lo, hi, loClosed = true, hiClosed = false) => ({ lo, hi, loClosed, hiClosed });
const EXAMPLES = [
  [],
  [I_(2, 2, true, true)],
  [I_(2, 2, false, true)],
  [I_(2, 2, true, false)],
  [I_(3, 1, true, true)],
  [I_(-Infinity, Infinity, true, true)],
  [I_(-Infinity, 2, true, true)],
  [I_(5, Infinity, true, true)],
  [I_(-Infinity, -Infinity, true, true)],
  [I_(1, 2, true, false), I_(2, 3, false, true)],
  [I_(1, 2, true, false), I_(2, 3, true, true)],
  [I_(1, 3, true, true), I_(2, 2, true, true)],
  [I_(0, 1, false, false), I_(1, 2, false, false), I_(1, 1, true, true)],
  [I_(-Infinity, 0, false, false), I_(0, Infinity, false, false)],
  [I_(-Infinity, 0, false, true), I_(0, Infinity, true, false)],
  [I_(-3, -1, true, false), I_(-2.5, 0.5, false, true), I_(0.25, 0.25, true, true)],
  [I_(-Infinity, Infinity, false, false), I_(0, 1, true, true)],
  [I_(2, 1, true, true), I_(0, 0, true, true), I_(1, 4, false, true)],
];

async function run(args) {
  const target = args[0] ? pathToFileURL(resolve(args[0])).href : new URL('../src/intervals.js', import.meta.url).href;
  let I;
  try {
    I = await import(target);
  } catch (e) {
    console.log(`FALHA: não foi possível importar ${target}: ${e && e.message}`);
    process.exit(1);
  }

  // 1) exemplos fixos (inclui os da especificação e casos de borda)
  let ex = 0;
  for (let i = 0; i < EXAMPLES.length; i++) {
    const a = EXAMPLES[i];
    const b = EXAMPLES[(i + 1) % EXAMPLES.length];
    const base = { a, b, x: 0.5, st: DEF_ST, mut: { kind: 0, pos: 0 } };
    if (!runAll(base, I, `exemplo ${i}`)) process.exit(1);
    for (let j = 0; j < EXAMPLES.length; j++) {
      const c = { a, b: EXAMPLES[j], x: 0.5, st: DEF_ST, mut: { kind: 2, pos: 0 } };
      if (!runAll(c, I, `exemplo ${i} × ${j}`)) process.exit(1);
      ex++;
    }
    for (const x of [-Infinity, Infinity, ...seqOf(finiteEnds([a])).map((s) => s.x)]) {
      if (!runAll({ a, b, x, st: DEF_ST, mut: { kind: 1, pos: 1 } }, I, `exemplo ${i}, x=${x}`)) process.exit(1);
    }
  }

  // 2) geração pseudoaleatória com semente fixa
  for (let it = 0; it < RUNS; it++) {
    if (it % 1000 === 0) console.log(`… iteração ${it}`);
    const a = genSet();
    const b = genSet();
    const E = finiteEnds([a, b]);
    const pool = seqOf(E).map((s) => s.x);
    const x = chance(0.05) ? pick([-Infinity, Infinity]) : pick(pool);
    const c = { a, b, x, st: genStyle(), mut: { kind: int(3), pos: int(10000) } };
    if (!runAll(c, I, `iteração ${it}`)) process.exit(1);
  }

  console.log(`OK: ${EXAMPLES.length} exemplos (+${ex} pares), ${RUNS} iterações, semente 0x${SEED.toString(16)}.`);
  process.exit(0);
}

function main() {
  const rest = process.argv.slice(2);
  if (process.argv.includes('--child')) {
    run(rest.filter((a) => a !== '--child'));
    return;
  }
  // Processo filho com prazo: travamento da implementação conta como falha.
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--child', ...rest], { stdio: 'inherit' });
  let killed = false;
  const timer = setTimeout(() => {
    killed = true;
    child.kill('SIGKILL');
  }, WALL_MS);
  child.on('exit', (code) => {
    clearTimeout(timer);
    if (killed) {
      console.log(`FALHA: travamento, a execução não terminou em ${WALL_MS / 1000} s (última saída acima indica a fase).`);
      process.exit(1);
    }
    process.exit(code ?? 1);
  });
}

main();
