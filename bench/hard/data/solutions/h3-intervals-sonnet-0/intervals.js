const isEmpty = (i) => !(i.lo < i.hi || (i.lo === i.hi && i.loClosed && i.hiClosed));
const clean = (i) => ({
  lo: i.lo,
  hi: i.hi,
  loClosed: i.lo === -Infinity || i.lo === Infinity ? false : !!i.loClosed,
  hiClosed: i.hi === Infinity || i.hi === -Infinity ? false : !!i.hiClosed,
});

export function normalize(set) {
  const xs = [];
  for (const i of set) {
    if (typeof i.lo !== 'number' || typeof i.hi !== 'number' || Number.isNaN(i.lo) || Number.isNaN(i.hi)) continue;
    const c = clean(i);
    if (!isEmpty(c)) xs.push(c);
  }
  xs.sort((p, q) => p.lo - q.lo || (p.lo === q.lo ? (q.loClosed - p.loClosed) : 0));
  const out = [];
  for (const x of xs) {
    const cur = out[out.length - 1];
    if (cur && (x.lo < cur.hi || (x.lo === cur.hi && (cur.hiClosed || x.loClosed)))) {
      if (x.hi > cur.hi) { cur.hi = x.hi; cur.hiClosed = x.hiClosed; }
      else if (x.hi === cur.hi) cur.hiClosed = cur.hiClosed || x.hiClosed;
    } else out.push({ ...x });
  }
  return out;
}

export const union = (a, b) => normalize([...a, ...b]);

export function complement(a) {
  const s = normalize(a);
  const out = [];
  let lo = -Infinity, loClosed = false;
  for (const i of s) {
    out.push({ lo, hi: i.lo, loClosed, hiClosed: !i.loClosed });
    lo = i.hi; loClosed = !i.hiClosed;
  }
  out.push({ lo, hi: Infinity, loClosed, hiClosed: false });
  return normalize(out);
}

export function intersect(a, b) {
  const A = normalize(a), B = normalize(b), out = [];
  for (const x of A) for (const y of B) {
    let lo, loClosed, hi, hiClosed;
    if (x.lo > y.lo) { lo = x.lo; loClosed = x.loClosed; }
    else if (x.lo < y.lo) { lo = y.lo; loClosed = y.loClosed; }
    else { lo = x.lo; loClosed = x.loClosed && y.loClosed; }
    if (x.hi < y.hi) { hi = x.hi; hiClosed = x.hiClosed; }
    else if (x.hi > y.hi) { hi = y.hi; hiClosed = y.hiClosed; }
    else { hi = x.hi; hiClosed = x.hiClosed && y.hiClosed; }
    out.push({ lo, hi, loClosed, hiClosed });
  }
  return normalize(out);
}

export const difference = (a, b) => intersect(a, complement(b));
export const symmetricDifference = (a, b) => union(difference(a, b), difference(b, a));

export function contains(set, x) {
  return normalize(set).some((i) =>
    (x > i.lo || (x === i.lo && i.loClosed)) && (x < i.hi || (x === i.hi && i.hiClosed)));
}

export const isSubset = (a, b) => difference(a, b).length === 0;

export function measure(set) {
  let m = 0;
  for (const i of normalize(set)) m += i.hi - i.lo;
  return m;
}

const num = (n) => (n === Infinity ? '+∞' : n === -Infinity ? '-∞' : String(n));
export function format(set) {
  const s = normalize(set);
  if (!s.length) return '∅';
  return s.map((i) => i.lo === i.hi ? `{${i.lo}}` :
    `${i.loClosed ? '[' : '('}${num(i.lo)}, ${num(i.hi)}${i.hiClosed ? ']' : ')'}`).join(' ∪ ');
}

const NUM = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
function parseNum(t) {
  t = t.trim();
  if (/^(\+?∞|\+?inf)$/i.test(t)) return Infinity;
  if (/^(-∞|-inf)$/i.test(t)) return -Infinity;
  if (NUM.test(t)) return Number(t);
  throw new SyntaxError(`número inválido: "${t}"`);
}

export function parse(text) {
  if (typeof text !== 'string') throw new SyntaxError('entrada inválida');
  const t = text.trim();
  if (t === '∅') return [];
  if (!t) throw new SyntaxError('entrada vazia');
  const out = [];
  for (const raw of t.split(/∪|U/)) {
    const p = raw.trim();
    let m;
    if ((m = /^\{([^{}]*)\}$/.exec(p))) {
      const v = parseNum(m[1]);
      if (!Number.isFinite(v)) throw new SyntaxError('ponto infinito');
      out.push({ lo: v, hi: v, loClosed: true, hiClosed: true });
    } else if ((m = /^([\[(])([^,\[\]()]*),([^,\[\]()]*)([\])])$/.exec(p))) {
      out.push({ lo: parseNum(m[2]), hi: parseNum(m[3]), loClosed: m[1] === '[', hiClosed: m[4] === ']' });
    } else throw new SyntaxError(`intervalo inválido: "${p}"`);
  }
  return normalize(out);
}
