const z = (n) => (n === 0 ? 0 : n);

function clean(iv) {
  let { lo, hi, loClosed, hiClosed } = iv;
  lo = z(Number(lo));
  hi = z(Number(hi));
  loClosed = !!loClosed && Number.isFinite(lo);
  hiClosed = !!hiClosed && Number.isFinite(hi);
  if (Number.isNaN(lo) || Number.isNaN(hi)) return null;
  if (lo > hi) return null;
  if (lo === hi && !(loClosed && hiClosed)) return null;
  return { lo, hi, loClosed, hiClosed };
}

export function normalize(set) {
  const items = [];
  for (const iv of set || []) {
    const c = iv && clean(iv);
    if (c) items.push(c);
  }
  items.sort((a, b) => a.lo - b.lo || (a.lo === b.lo ? (b.loClosed - a.loClosed) : 0));
  const out = [];
  for (const n of items) {
    const cur = out[out.length - 1];
    if (cur && (n.lo < cur.hi || (n.lo === cur.hi && (cur.hiClosed || n.loClosed)))) {
      if (n.lo === cur.lo) cur.loClosed = cur.loClosed || n.loClosed;
      if (n.hi > cur.hi) { cur.hi = n.hi; cur.hiClosed = n.hiClosed; }
      else if (n.hi === cur.hi) cur.hiClosed = cur.hiClosed || n.hiClosed;
    } else {
      out.push({ ...n });
    }
  }
  return out;
}

export function complement(a) {
  const s = normalize(a);
  const gaps = [];
  let lo = -Infinity, loClosed = false;
  for (const iv of s) {
    gaps.push({ lo, hi: iv.lo, loClosed, hiClosed: !iv.loClosed });
    lo = iv.hi; loClosed = !iv.hiClosed;
  }
  gaps.push({ lo, hi: Infinity, loClosed, hiClosed: false });
  return normalize(gaps);
}

export function union(a, b) { return normalize([...(a || []), ...(b || [])]); }
export function intersect(a, b) { return complement(union(complement(a), complement(b))); }
export function difference(a, b) { return intersect(a, complement(b)); }
export function symmetricDifference(a, b) { return union(difference(a, b), difference(b, a)); }

export function contains(set, x) {
  if (typeof x !== 'number' || Number.isNaN(x)) return false;
  return normalize(set).some((iv) =>
    (x > iv.lo || (x === iv.lo && iv.loClosed)) && (x < iv.hi || (x === iv.hi && iv.hiClosed)));
}

export function isSubset(a, b) { return difference(a, b).length === 0; }

export function measure(set) {
  let t = 0;
  for (const iv of normalize(set)) t += iv.hi - iv.lo;
  return z(t);
}

const num = (n) => (n === Infinity ? '+∞' : n === -Infinity ? '-∞' : String(n));

export function format(set) {
  const s = normalize(set);
  if (!s.length) return '∅';
  return s.map((iv) => iv.lo === iv.hi
    ? `{${num(iv.lo)}}`
    : `${iv.loClosed ? '[' : '('}${num(iv.lo)}, ${num(iv.hi)}${iv.hiClosed ? ']' : ')'}`).join(' ∪ ');
}

export function parse(text) {
  if (typeof text !== 'string') throw new SyntaxError('entrada deve ser string');
  let i = 0;
  const ws = () => { while (i < text.length && /\s/.test(text[i])) i++; };
  const fail = (m) => { throw new SyntaxError(`${m} na posição ${i}`); };
  const eat = (ch) => { ws(); if (text[i] === ch) { i++; return true; } return false; };
  const number = () => {
    ws();
    let sign = 1;
    if (text[i] === '+' || text[i] === '-') { if (text[i] === '-') sign = -1; i++; ws(); }
    if (text[i] === '∞') { i++; return sign * Infinity; }
    if (text.slice(i, i + 3).toLowerCase() === 'inf') {
      i += 3;
      if (/[a-z0-9_]/i.test(text[i] || '')) fail('número inválido');
      return sign * Infinity;
    }
    const m = /^(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(text.slice(i));
    if (!m) fail('número esperado');
    i += m[0].length;
    return z(sign * Number(m[0]));
  };
  const item = () => {
    ws();
    const c = text[i];
    if (c === '∅') { i++; return null; }
    if (c === '{') {
      i++;
      const v = number();
      if (!eat('}')) fail('"}" esperado');
      return { lo: v, hi: v, loClosed: true, hiClosed: true };
    }
    if (c === '[' || c === '(') {
      i++;
      const lo = number();
      if (!eat(',')) fail('"," esperado');
      const hi = number();
      ws();
      const d = text[i];
      if (d !== ']' && d !== ')') fail('"]" ou ")" esperado');
      i++;
      return { lo, hi, loClosed: c === '[', hiClosed: d === ']' };
    }
    fail('intervalo esperado');
  };
  const out = [];
  const first = item();
  if (first) out.push(first);
  for (;;) {
    ws();
    if (i >= text.length) break;
    if (text[i] === 'U' || text[i] === '∪') { i++; const it = item(); if (it) out.push(it); }
    else fail('"∪" esperado');
  }
  return normalize(out);
}
