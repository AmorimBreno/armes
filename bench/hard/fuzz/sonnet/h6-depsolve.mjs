// Fuzzer determinístico para src/solver.js. Uso: node fuzz/fuzz.mjs
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const TOTAL_MS = 17000; // orçamento do worker
const CASE_MS = 8000; // limite por caso
const SELF = fileURLToPath(import.meta.url);

if (isMainThread) {
  const w = new Worker(SELF);
  let cur = '(início)', curT = Date.now(), done = false;
  const fail = (msg) => {
    if (done) return; done = true;
    console.log('FALHA\n' + msg);
    process.exit(1);
  };
  w.on('message', (m) => {
    if (m.cur !== undefined) { cur = m.cur; curT = Date.now(); }
    else if (m.fail) fail(m.fail);
    else if (m.ok) { done = true; console.log('OK: ' + m.ok); process.exit(0); }
  });
  w.on('error', (e) => fail('exceção no fuzzer/worker: ' + (e && e.stack || e) + '\ncaso: ' + cur));
  setInterval(() => {
    if (Date.now() - curT > CASE_MS) fail(`TRAVAMENTO/lentidão (> ${CASE_MS} ms)\nentrada: ${cur}`);
    if (Date.now() - curT > 0 && Date.now() > globalEnd) fail('estouro do tempo total\nentrada: ' + cur);
  }, 200);
  var globalEnd = Date.now() + 26000;
} else {
  try { await worker(); } catch (e) { parentPort.postMessage({ fail: (e && e.message && e.constructor.name === 'Fail') ? e.message : 'erro interno: ' + (e && e.stack || e) }); }
}

async function worker() {
  const impl = await import('../src/solver.js');
  const { compareVersions, satisfies, maxSatisfying, solve } = impl;
  const t0 = Date.now();
  const timeLeft = () => Date.now() - t0 < TOTAL_MS;
  const post = (cur) => parentPort.postMessage({ cur });
  const J = (x) => JSON.stringify(x);
  class Fail extends Error {}
  const bad = (msg) => { throw new Fail(msg); };

  // PRNG mulberry32
  let st = 0x9e3779b9;
  const rnd = () => {
    st = (st + 0x6d2b79f5) | 0;
    let t = st;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const ri = (n) => Math.floor(rnd() * n);
  const pick = (a) => a[ri(a.length)];
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = ri(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // ---------- modelo de referência ----------
  const parseV = (s) => s.split('.').map(Number);
  const cmpT = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0; };
  const PART = /^(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?$/;
  function partial(s) {
    const m = PART.exec(s);
    if (!m) return null;
    const out = [1, 2, 3].map((i) => (m[i] === undefined || /[xX*]/.test(m[i]) ? null : Number(m[i])));
    return out;
  }
  const ANY = 'any', NONE = 'none';
  function bounds(op, p) {
    const [M, m, pa] = p;
    if (M === null) return op === '>' || op === '<' ? NONE : ANY;
    const lo = [M, m ?? 0, pa ?? 0];
    const nextUp = m === null ? [M + 1, 0, 0] : [M, m + 1, 0];
    const full = pa !== null;
    switch (op) {
      case '': case '=':
        return full ? [['=', p]] : [['>=', lo], ['<', nextUp]];
      case '>': return full ? [['>', p]] : [['>=', nextUp]];
      case '>=': return [['>=', lo]];
      case '<': return [['<', lo]];
      case '<=': return full ? [['<=', p]] : [['<', nextUp]];
      case '~': return [['>=', lo], ['<', nextUp]];
      case '^': {
        let up;
        if (M > 0 || m === null) up = [M + 1, 0, 0];
        else if (m > 0) up = [0, m + 1, 0];
        else up = pa === null ? [0, 1, 0] : [0, 0, pa + 1];
        return [['>=', lo], ['<', up]];
      }
    }
  }
  const test1 = (v, [op, t]) => {
    const c = cmpT(v, t);
    return op === '=' ? c === 0 : op === '>' ? c > 0 : op === '>=' ? c >= 0 : op === '<' ? c < 0 : c <= 0;
  };
  // devolve lista de alternativas; cada uma ANY/NONE/lista de limites. Gerador só produz ranges válidos.
  function refParse(range) {
    if (range.trim() === '') return [ANY];
    return range.split('||').map((alt) => {
      alt = alt.trim();
      const h = alt.split(' - ');
      if (h.length === 2) {
        const a = partial(h[0].trim()), b = partial(h[1].trim());
        const lo = [a[0], a[1] ?? 0, a[2] ?? 0];
        let hi;
        if (b[2] !== null) hi = ['<=', b];
        else if (b[1] === null) hi = ['<', [b[0] + 1, 0, 0]];
        else hi = ['<', [b[0], b[1] + 1, 0]];
        return [['>=', lo], hi];
      }
      let all = [];
      for (const tok of alt.split(/\s+/)) {
        const m = /^(>=|<=|>|<|=|~|\^)?(.*)$/.exec(tok);
        const bd = bounds(m[1] ?? '', partial(m[2]));
        if (bd === NONE) return NONE;
        if (bd === ANY) continue;
        all = all.concat(bd);
      }
      return all;
    });
  }
  const refSat = (version, range) => {
    const v = parseV(version);
    return refParse(range).some((alt) => alt === NONE ? false : alt === ANY ? true : alt.every((b) => test1(v, b)));
  };

  // ---------- geradores ----------
  const num = (big) => (big && rnd() < 0.3 ? 8 + ri(6) : ri(4));
  function genPartial(big, allowWild = true) {
    const k = ri(allowWild ? 8 : 3);
    const n = () => num(big);
    switch (k) {
      case 0: return `${n()}`;
      case 1: return `${n()}.${n()}`;
      case 2: return `${n()}.${n()}.${n()}`;
      case 3: return `${n()}.${pick(['x', 'X', '*'])}`;
      case 4: return `${n()}.${n()}.${pick(['x', 'X', '*'])}`;
      case 5: return `${n()}.${pick(['x', '*'])}.${pick(['x', '*'])}`.replace(/^\d+/, String(n()));
      case 6: return pick(['x', 'X', '*']);
      default: return `${n()}.${n()}.${n()}`;
    }
  }
  function genAlt(big) {
    if (rnd() < 0.2) {
      const hiP = genPartial(big, false);
      return `${genPartial(big, false)} - ${hiP}`;
    }
    const n = 1 + ri(3);
    const t = [];
    for (let i = 0; i < n; i++) t.push(pick(['', '', '=', '>', '>=', '<', '<=', '~', '^', '^', '~']) + genPartial(big));
    return t.join(' ');
  }
  function genRange(big = true) {
    if (rnd() < 0.04) return pick(['', '*', 'x', 'X']);
    const n = 1 + (rnd() < 0.3 ? ri(3) : 0);
    const a = [];
    for (let i = 0; i < n; i++) a.push(genAlt(big));
    return a.join(' || ');
  }
  const genVer = (big) => `${num(big)}.${num(big)}.${num(big)}`;

  // ---------- testes simples ----------
  const cases = [];
  let nChecks = 0;
  function guard(label, fn) {
    post(label);
    try { fn(); } catch (e) {
      if (e instanceof Fail) throw e;
      bad(`entrada: ${label}\nexceção da implementação: ${e && e.stack || e}`);
    }
  }

  // exemplos fixos da especificação
  const fixed = [
    ['1.2.3', '1.2', true], ['1.3.0', '1.2', false], ['1.9.9', '1', true], ['2.0.0', '1', false],
    ['1.2.0', '>1.2', false], ['1.3.0', '>1.2', true], ['1.2.9', '<=1.2', true], ['1.3.0', '<=1.2', false],
    ['1.9.0', '<=1', true], ['2.0.0', '<=1', false], ['2.0.0', '>1', true], ['1.9.9', '>1', false],
    ['0.0.0', '>=*', true], ['5.5.5', '<=*', true], ['5.5.5', '>*', false], ['0.0.0', '<*', false],
    ['0.0.3', '^0.0.3', true], ['0.0.4', '^0.0.3', false], ['0.2.9', '^0.2.3', true], ['0.3.0', '^0.2.3', false],
    ['0.0.9', '^0.0', true], ['0.1.0', '^0.0', false], ['0.9.9', '^0', true], ['1.0.0', '^0', false],
    ['1.9.9', '^1.x', true], ['2.3.4', '1.2.3 - 2.3.4', true], ['2.3.5', '1.2.3 - 2.3.4', false],
    ['2.3.9', '1.2.3 - 2.3', true], ['2.4.0', '1.2.3 - 2.3', false], ['2.9.9', '1.2.3 - 2', true],
    ['3.0.0', '1.2.3 - 2', false], ['1.2.0', '1.2 - 2.3.4', true], ['9.9.9', '', true], ['10.0.0', '>9.9.9', true],
    ['1.2.3', '=1.2.3', true], ['1.2.4', '1.2.3 || 1.2.4', true], ['1.2.5', '1.2.3 || 1.2.4', false],
  ];
  for (const [v, r, e] of fixed) guard(`satisfies(${J(v)}, ${J(r)}) esperado ${e}`, () => {
    const g = satisfies(v, r);
    if (g !== e) bad(`entrada: satisfies(${J(v)}, ${J(r)})\nobtido: ${J(g)}\nesperado: ${e}`);
  });

  // inválidos
  for (const r of ['foo', '1.2.3.4', '>=', '^', '~', '1.a.3', '1..3', 'abc || 1.0.0', '>=1.0.0 foo', '1.2.3 - ']) {
    post('invalid ' + r);
    let threw = null;
    try { satisfies('1.0.0', r); } catch (e) { threw = e; }
    if (!(threw instanceof TypeError)) bad(`entrada: satisfies("1.0.0", ${J(r)})\nobtido: ${threw ? 'erro ' + threw : 'sem exceção'}\nesperado: TypeError`);
  }

  // compareVersions
  for (let i = 0; i < 3000 && timeLeft(); i++) {
    const a = genVer(true), b = rnd() < 0.2 ? a : genVer(true);
    guard(`compareVersions(${J(a)}, ${J(b)})`, () => {
      const e = cmpT(parseV(a), parseV(b));
      const g = compareVersions(a, b);
      if (g !== e) bad(`entrada: compareVersions(${J(a)}, ${J(b)})\nobtido: ${J(g)}\nesperado: ${e}`);
      const g2 = compareVersions(b, a);
      if (g2 !== -e) bad(`entrada: compareVersions(${J(b)}, ${J(a)})\nobtido: ${J(g2)}\nesperado: ${-e}`);
    });
  }

  // satisfies diferencial + maxSatisfying
  const grid = [];
  for (const a of [0, 1, 2, 3, 9, 10, 11]) for (const b of [0, 1, 2, 3, 10]) for (const c of [0, 1, 2, 3, 10]) grid.push(`${a}.${b}.${c}`);
  for (let i = 0; i < 6000 && timeLeft(); i++) {
    const r = genRange(true);
    const vs = [];
    for (let k = 0; k < 6; k++) vs.push(pick(grid));
    guard(`range ${J(r)}`, () => {
      for (const v of vs) {
        const e = refSat(v, r), g = satisfies(v, r);
        if (g !== e) bad(`entrada: satisfies(${J(v)}, ${J(r)})\nobtido: ${J(g)}\nesperado: ${e}`);
      }
      const arr = shuffle(vs.concat(rnd() < 0.5 ? [pick(grid)] : []));
      let best = null;
      for (const v of arr) if (refSat(v, r) && (best === null || cmpT(parseV(v), parseV(best)) > 0)) best = v;
      const g = maxSatisfying(arr, r);
      if (g !== best) bad(`entrada: maxSatisfying(${J(arr)}, ${J(r)})\nobtido: ${J(g)}\nesperado: ${J(best)}`);
    });
    if (i % 3 === 0) {
      // varredura densa de versões
      guard(`range-sweep ${J(r)}`, () => {
        for (const v of grid) {
          const e = refSat(v, r), g = satisfies(v, r);
          if (g !== e) bad(`entrada: satisfies(${J(v)}, ${J(r)})\nobtido: ${J(g)}\nesperado: ${e}`);
        }
      });
    }
  }
  guard('maxSatisfying vazio', () => {
    if (maxSatisfying([], '*') !== null) bad('entrada: maxSatisfying([], "*")\nobtido: não-null\nesperado: null');
    if (maxSatisfying(['1.0.0', '2.0.0'], '>=3') !== null) bad('entrada: maxSatisfying(["1.0.0","2.0.0"], ">=3")\nesperado: null');
  });

  // ---------- solve ----------
  function reach(reg, roots, sol) {
    const seen = new Set(), st = Object.keys(roots);
    while (st.length) {
      const p = st.pop();
      if (seen.has(p)) continue;
      seen.add(p);
      const v = sol[p];
      const deps = reg[p]?.[v];
      if (deps) for (const d of Object.keys(deps)) st.push(d);
    }
    return seen;
  }
  // devolve null se válida, ou motivo
  function validity(reg, roots, sol) {
    if (sol === null || typeof sol !== 'object' || Array.isArray(sol)) return 'resultado não é objeto';
    for (const [p, v] of Object.entries(sol)) {
      if (!Object.hasOwn(reg, p)) return `pacote ${p} não existe no registro`;
      if (typeof v !== 'string' || !Object.hasOwn(reg[p], v)) return `${p}@${v} não existe no registro`;
    }
    for (const [p, r] of Object.entries(roots)) {
      if (!Object.hasOwn(sol, p)) return `raiz ${p} ausente`;
      if (!refSat(sol[p], r)) return `raiz ${p}@${sol[p]} não satisfaz ${r}`;
    }
    for (const [p, v] of Object.entries(sol)) {
      for (const [d, r] of Object.entries(reg[p][v])) {
        if (!Object.hasOwn(sol, d)) return `dependência ${d} de ${p}@${v} ausente`;
        if (!refSat(sol[d], r)) return `${d}@${sol[d]} não satisfaz ${r} (exigido por ${p}@${v})`;
      }
    }
    const rc = reach(reg, roots, sol);
    for (const p of Object.keys(sol)) if (!rc.has(p)) return `pacote ${p} instalado mas inalcançável`;
    return null;
  }
  function allSolutions(reg, roots) {
    const names = Object.keys(reg);
    for (const r of Object.keys(roots)) if (!Object.hasOwn(reg, r)) return [];
    const out = [], cur = {};
    const rec = (i) => {
      if (i === names.length) { if (validity(reg, roots, cur) === null) out.push({ ...cur }); return; }
      const p = names[i];
      rec(i + 1);
      for (const v of Object.keys(reg[p])) { cur[p] = v; rec(i + 1); }
      delete cur[p];
    };
    rec(0);
    return out;
  }
  // verifica um caso; devolve null ou texto
  function checkSolve(reg, roots, brute = true) {
    let got;
    try { got = solve(structuredClone(reg), structuredClone(roots)); } catch (e) { return { why: 'exceção: ' + (e && e.stack || e), expected: '(resultado)' }; }
    if (brute) {
      const sols = allSolutions(reg, roots);
      if (sols.length === 0) return got === null ? null : { got, expected: 'null (não há instalação válida)', why: 'devolveu algo onde não há solução' };
      if (got === null) return { got, expected: 'uma solução, p.ex. ' + J(sols[0]), why: 'devolveu null mas existe solução' };
      const why = validity(reg, roots, got);
      if (why) return { got, expected: 'instalação válida, p.ex. ' + J(sols[0]), why };
      if (sols.length === 1 && J(Object.entries(got).sort()) !== J(Object.entries(sols[0]).sort())) return { got, expected: J(sols[0]), why: 'solução única difere' };
      return null;
    }
    if (got === null) return { got, expected: 'solução', why: 'null' };
    const why = validity(reg, roots, got);
    return why ? { got, expected: 'instalação válida', why } : null;
  }
  function shrink(reg, roots) {
    reg = structuredClone(reg); roots = structuredClone(roots);
    const fails = (r, ro) => checkSolve(r, ro) !== null;
    let prog = true;
    while (prog) {
      prog = false;
      for (const r of Object.keys(roots)) { const ro = { ...roots }; delete ro[r]; if (fails(reg, ro)) { roots = ro; prog = true; } }
      for (const p of Object.keys(reg)) {
        const rg = structuredClone(reg); delete rg[p];
        if (fails(rg, roots)) { reg = rg; prog = true; continue; }
        for (const v of Object.keys(reg[p])) {
          const rg2 = structuredClone(reg); delete rg2[p][v];
          if (fails(rg2, roots)) { reg = rg2; prog = true; continue; }
          for (const d of Object.keys(reg[p][v])) {
            const rg3 = structuredClone(reg); delete rg3[p][v][d];
            if (fails(rg3, roots)) { reg = rg3; prog = true; }
          }
        }
      }
    }
    return [reg, roots];
  }
  const report = (reg, roots, r) => {
    const [sr, so] = (() => { try { return shrink(reg, roots); } catch { return [reg, roots]; } })();
    const r2 = checkSolve(sr, so) || r;
    bad(`entrada mínima:\n  registry = ${J(sr)}\n  roots = ${J(so)}\nobtido: ${r2.got === undefined ? '(n/d)' : J(r2.got)}\nesperado: ${r2.expected}\nmotivo: ${r2.why}`);
  };

  const VERS = ['0.1.0', '0.2.0', '1.0.0', '1.1.0', '1.2.0', '2.0.0', '2.1.0'];
  const NAMES = ['a', 'b', 'c', 'd', 'e', 'f'];
  const DEPR = ['*', '^1.0.0', '~1.1.0', '1.x', '>=1.1.0', '<2.0.0', '2', '0.1.0', '^0.1.0', '1.0.0 - 1.1.0', '>=2 || 0.1.0', '>=0.2.0 <1.2.0', '3', '^1.2.0', '<1.0.0'];
  function genReg(np, nv) {
    const names = NAMES.slice(0, np);
    const reg = {};
    for (const n of shuffle(names)) {
      reg[n] = {};
      const k = 1 + ri(nv);
      for (const v of shuffle(VERS).slice(0, k)) {
        const deps = {};
        const nd = ri(3);
        for (let i = 0; i < nd; i++) deps[rnd() < 0.05 ? 'ghost' : pick(names)] = rnd() < 0.5 ? pick(DEPR) : genRange(false);
        reg[n][v] = deps;
      }
    }
    const roots = {};
    const nr = ri(3) + (rnd() < 0.9 ? 1 : 0);
    for (let i = 0; i < nr; i++) roots[rnd() < 0.03 ? 'ghost' : pick(names)] = rnd() < 0.5 ? pick(DEPR) : genRange(false);
    return [reg, roots];
  }
  // fixos
  const fixedSolve = [
    [{}, {}],
    [{ a: { '1.0.0': { a: '*' } } }, { a: '*' }],
    [{ a: { '1.0.0': { b: '*' } }, b: { '1.0.0': { a: '*' } } }, { a: '*' }],
    [{ a: { '1.0.0': {} } }, { a: '2' }],
    [{ a: { '1.0.0': {} } }, { z: '*' }],
    [{ a: { '1.0.0': { z: '*' } } }, { a: '*' }],
    [{ a: { '1.0.0': { a: '2.0.0' } } }, { a: '*' }],
  ];
  for (const [reg, roots] of fixedSolve) {
    post('fixo ' + J([reg, roots]));
    const r = checkSolve(reg, roots);
    if (r) report(reg, roots, r);
  }
  for (let i = 0; timeLeft() && i < 20000; i++) {
    const np = 1 + Math.min(5, Math.floor(i / 150) + ri(2));
    const [reg, roots] = genReg(Math.min(np, 6), 1 + Math.min(3, ri(2) + Math.floor(i / 400)));
    post('solve ' + J([reg, roots]));
    const r = checkSolve(reg, roots);
    if (r) report(reg, roots, r);
    if (i > 2500) break;
  }

  // ---------- desempenho ----------
  const keyOrder = (obj) => { const o = {}; for (const k of shuffle(Object.keys(obj))) o[k] = obj[k]; return o; };
  function perfCases() {
    const out = [];
    for (let variant = 0; variant < 4; variant++) {
      const N = 25 + variant * 5;
      const reg = {}, roots = {};
      for (let i = 0; i < N; i++) {
        const n = 'a' + String(i).padStart(2, '0');
        reg[n] = { '1.0.0': {}, '1.1.0': {}, '2.0.0': {} };
        roots[n] = '*';
      }
      reg.zz = { '1.0.0': { m1: '*', m2: '*' }, '2.0.0': { m1: '*', m2: '*' } };
      reg.m1 = { '1.0.0': { b: '1.x' } };
      reg.m2 = { '1.0.0': { b: '2.x' } };
      reg.b = { '1.0.0': {}, '2.0.0': {} };
      roots.zz = '*';
      out.push([variant < 2 ? reg : keyOrder(reg), variant < 2 ? roots : keyOrder(roots), false]);
    }
    // satisfazível: versões novas de zz conflitam; só a mais velha serve
    for (let variant = 0; variant < 3; variant++) {
      const N = 30 + variant * 5;
      const reg = {}, roots = {};
      for (let i = 0; i < N; i++) {
        const n = 'a' + String(i).padStart(2, '0');
        reg[n] = { '1.0.0': {}, '1.1.0': {}, '2.0.0': {} };
        roots[n] = '*';
      }
      reg.zz = { '1.0.0': {}, '2.0.0': { m1: '*', m2: '*' }, '3.0.0': { m1: '*', m2: '*' } };
      reg.m1 = { '1.0.0': { b: '1.x' } };
      reg.m2 = { '1.0.0': { b: '2.x' } };
      reg.b = { '1.0.0': {}, '2.0.0': {} };
      roots.zz = '*';
      out.push([variant === 2 ? keyOrder(reg) : reg, variant === 2 ? keyOrder(roots) : roots, true]);
    }
    // cadeia com muitas versões e conflitos tardios (cadeia p0..pN, cada versão fixa a próxima)
    {
      const N = 40, reg = {}, roots = { p00: '*' };
      for (let i = 0; i < N; i++) {
        const n = 'p' + String(i).padStart(2, '0'), nx = 'p' + String(i + 1).padStart(2, '0');
        reg[n] = {};
        for (const v of ['1.0.0', '1.1.0', '1.2.0', '2.0.0']) reg[n][v] = i === N - 1 ? {} : { [nx]: v.startsWith('2') ? '>=1.1.0' : '*' };
      }
      out.push([reg, roots, true]);
    }
    // cadeia diamante: x_i depende de y_i e w_i; y_i e w_i exigem versões incompatíveis do próximo x
    {
      const N = 14, reg = {}, roots = { x00: '*' };
      const nm = (c, i) => c + String(i).padStart(2, '0');
      for (let i = 0; i < N; i++) {
        reg[nm('x', i)] = {};
        for (const v of ['1.0.0', '2.0.0', '3.0.0']) reg[nm('x', i)][v] = i === N - 1 ? {} : { [nm('y', i)]: '*', [nm('w', i)]: '*' };
        reg[nm('y', i)] = { '1.0.0': i === N - 1 ? {} : { [nm('x', i + 1)]: '>=2' }, '2.0.0': i === N - 1 ? {} : { [nm('x', i + 1)]: '>=2' } };
        reg[nm('w', i)] = { '1.0.0': i === N - 1 ? {} : { [nm('x', i + 1)]: '<=2' } };
      }
      out.push([reg, roots, true]);
    }
    return out;
  }
  for (const [reg, roots, sat] of perfCases()) {
    const label = 'perf ' + J([reg, roots]);
    post(label);
    const t = Date.now();
    let got;
    try { got = solve(reg, roots); } catch (e) { bad(`entrada: ${label}\nexceção: ${e && e.stack || e}`); }
    const dt = Date.now() - t;
    if (dt > 5000) bad(`entrada: ${label}\nlento: ${dt} ms`);
    if (sat) {
      if (got === null) bad(`entrada: ${label}\nobtido: null\nesperado: instalação válida`);
      const why = validity(reg, roots, got);
      if (why) bad(`entrada: ${label}\nobtido: ${J(got)}\nesperado: instalação válida\nmotivo: ${why}`);
    } else if (got !== null) bad(`entrada: ${label}\nobtido: ${J(got)}\nesperado: null`);
  }

  // registros aleatórios maiores: só validade (verificação sem força bruta é incompleta p/ null; checa-se apenas se resultado não-null é válido)
  for (let i = 0; i < 300 && timeLeft(); i++) {
    const [reg, roots] = genReg(6, 3);
    post('solve-big ' + J([reg, roots]));
    let got;
    try { got = solve(structuredClone(reg), structuredClone(roots)); } catch (e) { bad(`entrada: ${J([reg, roots])}\nexceção: ${e}`); }
    if (got !== null) { const why = validity(reg, roots, got); if (why) bad(`entrada: registry=${J(reg)} roots=${J(roots)}\nobtido: ${J(got)}\nesperado: instalação válida\nmotivo: ${why}`); }
  }

  parentPort.postMessage({ ok: `${Date.now() - t0} ms` });
}
