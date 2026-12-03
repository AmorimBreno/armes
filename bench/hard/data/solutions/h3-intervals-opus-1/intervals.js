// Álgebra de conjuntos de reais formados por intervalos.

function clean(iv) {
  const lo = Number(iv.lo), hi = Number(iv.hi);
  const loClosed = lo === -Infinity || lo === Infinity ? false : !!iv.loClosed;
  const hiClosed = hi === Infinity || hi === -Infinity ? false : !!iv.hiClosed;
  return { lo, hi, loClosed, hiClosed };
}

function isEmpty(iv) {
  if (Number.isNaN(iv.lo) || Number.isNaN(iv.hi)) return true;
  if (iv.lo > iv.hi) return true;
  if (iv.lo === iv.hi) return !(iv.loClosed && iv.hiClosed);
  return false;
}

export function normalize(set) {
  const items = (set || []).map(clean).filter((iv) => !isEmpty(iv));
  items.sort((a, b) => a.lo - b.lo || (a.lo === b.lo ? (b.loClosed - a.loClosed) : 0));
  const out = [];
  for (const iv of items) {
    const cur = out[out.length - 1];
    if (cur && (iv.lo < cur.hi || (iv.lo === cur.hi && (cur.hiClosed || iv.loClosed)))) {
      if (iv.lo === cur.lo) cur.loClosed = cur.loClosed || iv.loClosed;
      if (iv.hi > cur.hi) { cur.hi = iv.hi; cur.hiClosed = iv.hiClosed; }
      else if (iv.hi === cur.hi) cur.hiClosed = cur.hiClosed || iv.hiClosed;
    } else {
      out.push({ ...iv });
    }
  }
  return out.map(({ lo, hi, loClosed, hiClosed }) => ({ lo, hi, loClosed, hiClosed }));
}

export function union(a, b) { return normalize([...(a || []), ...(b || [])]); }

export function intersect(a, b) {
  const A = normalize(a), B = normalize(b), res = [];
  for (const x of A) for (const y of B) {
    let lo, loClosed, hi, hiClosed;
    if (x.lo > y.lo) { lo = x.lo; loClosed = x.loClosed; }
    else if (y.lo > x.lo) { lo = y.lo; loClosed = y.loClosed; }
    else { lo = x.lo; loClosed = x.loClosed && y.loClosed; }
    if (x.hi < y.hi) { hi = x.hi; hiClosed = x.hiClosed; }
    else if (y.hi < x.hi) { hi = y.hi; hiClosed = y.hiClosed; }
    else { hi = x.hi; hiClosed = x.hiClosed && y.hiClosed; }
    res.push({ lo, hi, loClosed, hiClosed });
  }
  return normalize(res);
}

export function complement(a) {
  const A = normalize(a), res = [];
  let prev = -Infinity, prevClosed = false;
  for (const iv of A) {
    res.push({ lo: prev, hi: iv.lo, loClosed: !prevClosed, hiClosed: !iv.loClosed });
    prev = iv.hi; prevClosed = iv.hiClosed;
  }
  res.push({ lo: prev, hi: Infinity, loClosed: !prevClosed, hiClosed: false });
  return normalize(res);
}

export function difference(a, b) { return intersect(a, complement(b)); }

export function symmetricDifference(a, b) { return union(difference(a, b), difference(b, a)); }

export function contains(set, x) {
  if (typeof x !== 'number' || Number.isNaN(x)) return false;
  return normalize(set).some((iv) =>
    (x > iv.lo || (x === iv.lo && iv.loClosed)) && (x < iv.hi || (x === iv.hi && iv.hiClosed)));
}

export function isSubset(a, b) { return difference(a, b).length === 0; }

export function measure(set) {
  let m = 0;
  for (const iv of normalize(set)) m += iv.hi - iv.lo;
  return m;
}

function fmtNum(n) {
  if (n === Infinity) return '+∞';
  if (n === -Infinity) return '-∞';
  return String(n);
}

export function format(set) {
  const N = normalize(set);
  if (N.length === 0) return '∅';
  return N.map((iv) => iv.lo === iv.hi
    ? `{${fmtNum(iv.lo)}}`
    : `${iv.loClosed ? '[' : '('}${fmtNum(iv.lo)}, ${fmtNum(iv.hi)}${iv.hiClosed ? ']' : ')'}`
  ).join(' ∪ ');
}

export function parse(text) {
  if (typeof text !== 'string') throw new SyntaxError('entrada deve ser texto');
  const s = text;
  let i = 0;
  const fail = (msg) => { throw new SyntaxError(`${msg} na posição ${i}: ${JSON.stringify(s)}`); };
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const peek = () => { ws(); return s[i]; };
  const expect = (ch) => { if (peek() !== ch) fail(`esperado '${ch}'`); i++; };

  const num = () => {
    ws();
    let sign = 1;
    if (s[i] === '+' || s[i] === '-') { if (s[i] === '-') sign = -1; i++; ws(); }
    const rest = s.slice(i);
    let m;
    if ((m = /^(∞|infinity|inf)/i.exec(rest))) { i += m[0].length; return sign * Infinity; }
    if ((m = /^(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(rest))) {
      i += m[0].length;
      const v = sign * Number(m[0]);
      if (Number.isNaN(v)) fail('número inválido');
      return v;
    }
    fail('número esperado');
  };

  const term = (out) => {
    const c = peek();
    if (c === '∅') { i++; return; }
    if (c === '{') {
      i++;
      const v = num();
      if (!Number.isFinite(v)) fail('ponto deve ser finito');
      out.push({ lo: v, hi: v, loClosed: true, hiClosed: true });
      while (peek() === ',') {
        i++;
        const w = num();
        if (!Number.isFinite(w)) fail('ponto deve ser finito');
        out.push({ lo: w, hi: w, loClosed: true, hiClosed: true });
      }
      expect('}');
      return;
    }
    if (c === '[' || c === '(') {
      i++;
      const lo = num();
      expect(',');
      const hi = num();
      const e = peek();
      if (e !== ']' && e !== ')') fail("esperado ']' ou ')'");
      i++;
      if ((c === '[' && lo === -Infinity) || (e === ']' && hi === Infinity)) {
        // extremo infinito fechado: tratado como aberto
      }
      out.push({ lo, hi, loClosed: c === '[', hiClosed: e === ']' });
      return;
    }
    fail('termo esperado');
  };

  const out = [];
  term(out);
  for (;;) {
    const c = peek();
    if (c === undefined) break;
    if (c === '∪' || c === 'U' || c === 'u') { i++; term(out); continue; }
    fail('caractere inesperado');
  }
  return normalize(out);
}
