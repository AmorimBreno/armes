import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const BUDGET_MS = 15000, STALL_MS = 3000;
const here = fileURLToPath(import.meta.url);

if (isMainThread) {
  const sab = new SharedArrayBuffer(8192);
  const ctl = new Int32Array(new SharedArrayBuffer(8)); // [0]=progress counter
  const w = new Worker(here, { workerData: { sab, ctl: ctl.buffer, budget: BUDGET_MS } });
  let last = -1, lastT = Date.now(), done = false;
  const cur = () => { const u = new Uint8Array(sab); const n = new DataView(sab).getUint32(0); return new TextDecoder().decode(u.slice(4, 4 + n)); };
  const fail = (m) => { if (done) return; done = true; console.log(m); w.terminate().then(() => process.exit(1)); };
  const iv = setInterval(() => {
    const p = Atomics.load(ctl, 0);
    if (p !== last) { last = p; lastT = Date.now(); }
    else if (Date.now() - lastT > STALL_MS) fail('FALHA: travamento (sem progresso por ' + STALL_MS + 'ms)\nentrada: ' + cur());
  }, 200);
  w.on('message', (m) => {
    clearInterval(iv);
    if (m.ok) { console.log('OK: ' + m.n + ' casos'); done = true; process.exit(0); }
    else fail(m.msg);
  });
  w.on('error', (e) => fail('FALHA do fuzzer/implementação: ' + (e && e.stack || e)));
} else {
  const { sab, budget } = workerData;
  const ctl = new Int32Array(workerData.ctl);
  const I = await import(pathToFileURL(path.resolve(path.dirname(here), '../src/intervals.js')).href);
  const enc = new TextEncoder();
  const show = (v) => JSON.stringify(v, (k, x) => x === Infinity ? '+Inf' : x === -Infinity ? '-Inf' : x === undefined ? 'undef' : x);
  const setCur = (s) => { const r = enc.encodeInto(s, new Uint8Array(sab, 4, sab.byteLength - 4)); new DataView(sab).setUint32(0, r.written); Atomics.add(ctl, 0, 1); };

  // PRNG mulberry32
  let st = 0x1234abcd;
  const rnd = () => { st = (st + 0x6D2B79F5) | 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = (n) => Math.floor(rnd() * n);

  // ---- modelo: células. K = -4..4 ; cada ponto k e cada vão (k,k+1); caudas.
  const KMIN = -4, KMAX = 4;
  const cells = []; // {rep, kind, k}
  cells.push({ rep: -100, kind: 'gap', lo: -Infinity, hi: KMIN });
  for (let k = KMIN; k <= KMAX; k++) {
    cells.push({ rep: k, kind: 'pt', k });
    cells.push({ rep: k < KMAX ? k + 0.5 : 100, kind: 'gap', lo: k, hi: k < KMAX ? k + 1 : Infinity });
  }
  const isEmpty = (i) => i.lo > i.hi || (i.lo === i.hi && !(i.loClosed && i.hiClosed));
  const mem = (set, x) => set.some(i => !isEmpty(i) &&
    (x > i.lo || (x === i.lo && i.loClosed && i.lo !== -Infinity)) &&
    (x < i.hi || (x === i.hi && i.hiClosed && i.hi !== Infinity)));
  const fromPred = (f) => {
    const out = []; let run = null;
    const flush = () => { if (run) { out.push(run); run = null; } };
    for (const c of cells) {
      if (f(c.rep)) {
        if (c.kind === 'pt') {
          if (!run) run = { lo: c.k, hi: c.k, loClosed: true, hiClosed: true };
          else { run.hi = c.k; run.hiClosed = true; }
        } else {
          if (!run) run = { lo: c.lo, hi: c.hi, loClosed: false, hiClosed: false };
          else { run.hi = c.hi; run.hiClosed = false; }
        }
      } else flush();
    }
    flush();
    for (const r of out) { if (r.lo === -Infinity) r.loClosed = false; if (r.hi === Infinity) r.hiClosed = false; }
    return out;
  };
  const sameSet = (a, b) => show(a) === show(b);
  const refMeasure = (c) => c.reduce((s, i) => s + (i.hi - i.lo), 0);
  const refFormat = (c) => c.length === 0 ? '∅' : c.map(i => {
    if (i.lo === i.hi) return '{' + String(i.lo) + '}';
    const l = (i.lo === -Infinity ? '(-∞' : (i.loClosed ? '[' : '(') + String(i.lo));
    const h = (i.hi === Infinity ? '+∞)' : String(i.hi) + (i.hiClosed ? ']' : ')'));
    return l + ', ' + h;
  }).join(' ∪ ');

  const genEndpoint = () => { const r = rnd(); if (r < 0.1) return -Infinity; if (r < 0.2) return Infinity; return ri(7) - 3; };
  const genInterval = () => {
    const lo = genEndpoint(), hi = rnd() < 0.15 ? lo : genEndpoint();
    let loClosed = rnd() < 0.5, hiClosed = rnd() < 0.5;
    if (rnd() < 0.1) { return { lo: hi, hi: lo, loClosed, hiClosed }; } // possivelmente invertido
    return { lo, hi, loClosed, hiClosed };
  };
  const genSet = (maxN) => Array.from({ length: ri(maxN + 1) }, genInterval);

  const checkCanon = (out) => {
    if (!Array.isArray(out)) return 'não é array';
    for (let j = 0; j < out.length; j++) {
      const i = out[j];
      if (!i || typeof i !== 'object') return 'item inválido';
      const ks = Object.keys(i).sort().join();
      if (ks !== 'hi,hiClosed,lo,loClosed') return 'propriedades: ' + ks;
      if (typeof i.loClosed !== 'boolean' || typeof i.hiClosed !== 'boolean') return 'flags não booleanas';
      if (isEmpty(i)) return 'intervalo vazio na saída';
      if (i.lo === -Infinity && i.loClosed) return 'extremo infinito fechado';
      if (i.hi === Infinity && i.hiClosed) return 'extremo infinito fechado';
    }
    return null;
  };

  let count = 0;
  const T0 = Date.now();
  const bad = (what, input, got, exp) => {
    parentPort.postMessage({ ok: false, msg: `FALHA em ${what}\nentrada: ${input}\nobtido:  ${typeof got === 'string' ? got : show(got)}\nesperado: ${typeof exp === 'string' ? exp : show(exp)}` });
    process.exit(0);
  };
  const run = (what, input, fn, expected, cmp = sameSet, canon = true) => {
    setCur(what + ' ' + input);
    let got;
    try { got = fn(); } catch (e) { bad(what, input, 'exceção: ' + (e && e.stack ? e.stack.split('\n').slice(0, 2).join(' | ') : e), expected); }
    if (canon) { const m = checkCanon(got); if (m) bad(what, input, got, `canônico (${m})`); }
    if (!cmp(got, expected)) bad(what, input, got, expected);
  };
  const clone = (x) => JSON.parse(JSON.stringify(x, (k, v) => v === Infinity ? '__p' : v === -Infinity ? '__m' : v), (k, v) => v === '__p' ? Infinity : v === '__m' ? -Infinity : v);

  const fmtVariants = (c) => {
    // reescreve a saída de refFormat com variações aceitas pela especificação
    let s = refFormat(c);
    const sp = () => ' '.repeat(ri(3));
    s = s.replace(/ ∪ /g, () => sp() + (rnd() < 0.5 ? '∪' : (rnd() < 0.5 ? 'U' : '∪')) + sp());
    s = s.replace(/\+∞/g, () => ['∞', '+∞', 'inf', '+inf'][ri(4)]);
    s = s.replace(/-∞/g, () => ['-∞', '-inf'][ri(2)]);
    s = s.replace(/, /g, () => sp() + ',' + sp());
    s = s.replace(/([\[({])/g, (m) => m + sp()).replace(/([\])}])/g, (m) => sp() + m);
    return sp() + s + sp();
  };

  const bads = ['[1, 2', '1, 2', '[a, b]', '[1 2]', '[1, 2] ∪', '(1, 2))', '∪ [1,2]', '[1, 2] [3, 4]', 'abc', '[1,,2]', '{', '{a}', '[1, 2] ∪ ∪ [3,4]', '((1, 2)', '[1, 2]]', '[1; 2]', '[--1, 2]', '[1, 2] x'];

  const fixedSets = [[], [{lo:2,hi:2,loClosed:true,hiClosed:true}], [{lo:1,hi:2,loClosed:true,hiClosed:false},{lo:2,hi:3,loClosed:true,hiClosed:true}],
    [{lo:1,hi:2,loClosed:true,hiClosed:false},{lo:2,hi:3,loClosed:false,hiClosed:true}], [{lo:-Infinity,hi:Infinity,loClosed:true,hiClosed:true}]];

  const oneCase = (n) => {
    const a = genSet(n), b = genSet(n);
    const ja = show(a), jb = show(b), both = ja + ' , ' + jb;
    const ca = clone(a), cb = clone(b);
    const ma = (x) => mem(ca, x), mb = (x) => mem(cb, x);
    const A = fromPred(ma), B = fromPred(mb);
    run('normalize', ja, () => I.normalize(a), A);
    if (show(a) !== ja) bad('normalize (mutou entrada)', ja, show(a), ja);
    run('union', both, () => I.union(a, b), fromPred(x => ma(x) || mb(x)));
    run('intersect', both, () => I.intersect(a, b), fromPred(x => ma(x) && mb(x)));
    run('difference', both, () => I.difference(a, b), fromPred(x => ma(x) && !mb(x)));
    run('symmetricDifference', both, () => I.symmetricDifference(a, b), fromPred(x => ma(x) !== mb(x)));
    run('complement', ja, () => I.complement(a), fromPred(x => !ma(x)));
    if (show(a) !== ja || show(b) !== jb) bad('operações (mutaram entrada)', both, show([a, b]), show([ca, cb]));
    run('isSubset', both, () => I.isSubset(a, b), cells.every(c => !ma(c.rep) || mb(c.rep)), (g, e) => g === e, false);
    run('measure', ja, () => I.measure(a), refMeasure(A), (g, e) => g === e, false);
    run('format', ja, () => I.format(a), refFormat(A), (g, e) => g === e, false);
    // contains
    for (let t = 0; t < 4; t++) {
      const x = [ri(13) / 2 - 3, ri(9) - 4, rnd() < 0.5 ? 1e9 : -1e9, Infinity, -Infinity][ri(5)];
      // infinito como x: a especificação fala de números; pule
      if (!isFinite(x)) continue;
      const exp = mem(ca, x);
      run('contains x=' + x, ja, () => I.contains(a, x), exp, (g, e) => g === e, false);
    }
    // parse ida e volta
    run('parse(format)', refFormat(A), () => I.parse(I.format(a)), A);
    const v = fmtVariants(A);
    run('parse variante', JSON.stringify(v), () => I.parse(v), A);
    // propriedades metamórficas
    run('union idempotente', ja, () => I.union(a, a), A);
    run('complement duplo', ja, () => I.complement(I.complement(a)), A);
    run('normalize idempotente', ja, () => I.normalize(I.normalize(a)), A);
    run('isSubset(a,a)', ja, () => I.isSubset(a, a), true, (g, e) => g === e, false);
  };

  // casos fixos
  for (const s of fixedSets) for (const t of fixedSets) {
    const a = s, b = t, ca = clone(a), cb = clone(b);
    run('union fixo', show([a, b]), () => I.union(a, b), fromPred(x => mem(ca, x) || mem(cb, x)));
    run('difference fixo', show([a, b]), () => I.difference(a, b), fromPred(x => mem(ca, x) && !mem(cb, x)));
  }
  // medida com decimais e parse decimal
  run('parse decimal', '[0.5, 1.25) ∪ (-2.5, -1]', () => I.parse('[0.5, 1.25) ∪ (-2.5, -1]'),
    [{ lo: -2.5, hi: -1, loClosed: false, hiClosed: true }, { lo: 0.5, hi: 1.25, loClosed: true, hiClosed: false }]);
  run('parse ∅', ' ∅ ', () => I.parse(' ∅ '), []);
  run('parse ponto', '{3}', () => I.parse('{3}'), [{ lo: 3, hi: 3, loClosed: true, hiClosed: true }]);
  run('format decimal', '[0.5,1.25)', () => I.format([{ lo: 0.5, hi: 1.25, loClosed: true, hiClosed: false }]), '[0.5, 1.25)', (g, e) => g === e, false);
  run('measure decimal', '[0.5,1.25)+(2,3]', () => I.measure([{ lo: 0.5, hi: 1.25, loClosed: true, hiClosed: false }, { lo: 2, hi: 3, loClosed: false, hiClosed: true }]), 1.75, (g, e) => Math.abs(g - e) < 1e-9, false);
  for (const s of bads) {
    setCur('parse inválido ' + JSON.stringify(s));
    let threw = null;
    try { I.parse(s); } catch (e) { threw = e; }
    if (!(threw instanceof SyntaxError)) bad('parse inválido', JSON.stringify(s), threw ? 'lançou ' + threw : 'não lançou', 'SyntaxError');
  }

  // aleatórios: tamanhos crescentes
  let n = 0;
  while (Date.now() - T0 < budget) {
    const size = 1 + Math.min(8, Math.floor(n / 3000));
    oneCase(size); n++; count++;
    if (n >= 60000) break;
  }
  parentPort.postMessage({ ok: true, n: count });
}
