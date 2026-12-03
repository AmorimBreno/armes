const isEmpty = (i) => i.lo > i.hi || (i.lo === i.hi && !(i.loClosed && i.hiClosed));

function clean(i) {
  const lo = Number(i.lo), hi = Number(i.hi);
  return {
    lo, hi,
    loClosed: lo === -Infinity ? false : !!i.loClosed,
    hiClosed: hi === Infinity ? false : !!i.hiClosed,
  };
}

export function normalize(set) {
  const xs = set.map(clean).filter((i) => !isEmpty(i));
  xs.sort((p, q) => p.lo - q.lo || (p.lo === q.lo ? (q.loClosed - p.loClosed) : 0));
  const out = [];
  for (const i of xs) {
    const cur = out[out.length - 1];
    if (cur && (i.lo < cur.hi || (i.lo === cur.hi && (cur.hiClosed || i.loClosed)))) {
      if (i.hi > cur.hi) { cur.hi = i.hi; cur.hiClosed = i.hiClosed; }
      else if (i.hi === cur.hi) cur.hiClosed = cur.hiClosed || i.hiClosed;
    } else out.push({ ...i });
  }
  return out;
}

export function complement(a) {
  const n = normalize(a);
  const out = [];
  let lo = -Infinity, loClosed = false;
  for (const i of n) {
    out.push({ lo, hi: i.lo, loClosed, hiClosed: !i.loClosed });
    lo = i.hi; loClosed = !i.hiClosed;
  }
  out.push({ lo, hi: Infinity, loClosed, hiClosed: false });
  return normalize(out);
}

export const union = (a, b) => normalize([...a, ...b]);

export function intersect(a, b) {
  const A = normalize(a), B = normalize(b), out = [];
  for (const p of A) for (const q of B) {
    let lo, loClosed, hi, hiClosed;
    if (p.lo > q.lo) { lo = p.lo; loClosed = p.loClosed; }
    else if (p.lo < q.lo) { lo = q.lo; loClosed = q.loClosed; }
    else { lo = p.lo; loClosed = p.loClosed && q.loClosed; }
    if (p.hi < q.hi) { hi = p.hi; hiClosed = p.hiClosed; }
    else if (p.hi > q.hi) { hi = q.hi; hiClosed = q.hiClosed; }
    else { hi = p.hi; hiClosed = p.hiClosed && q.hiClosed; }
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
  let s = 0;
  for (const i of normalize(set)) s += i.hi - i.lo;
  return s;
}

const num = (n) => (n === Infinity ? '+∞' : n === -Infinity ? '-∞' : String(n));

export function format(set) {
  const n = normalize(set);
  if (!n.length) return '∅';
  return n.map((i) => (i.lo === i.hi ? `{${String(i.lo)}}`
    : `${i.loClosed ? '[' : '('}${num(i.lo)}, ${num(i.hi)}${i.hiClosed ? ']' : ')'}`)).join(' ∪ ');
}

function parseNum(s) {
  s = s.trim();
  if (/^[+-]?(∞|inf)$/.test(s)) return s[0] === '-' ? -Infinity : Infinity;
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return Number(s);
  throw new SyntaxError(`número inválido: ${s}`);
}

export function parse(text) {
  if (typeof text !== 'string') throw new SyntaxError('entrada inválida');
  const t = text.trim();
  if (t === '') throw new SyntaxError('entrada vazia');
  const out = [];
  for (const raw of t.split(/[U∪]/)) {
    const p = raw.trim();
    if (p === '∅') continue;
    let m;
    if ((m = /^\{([^{},]*)\}$/.exec(p))) {
      const v = parseNum(m[1]);
      if (!Number.isFinite(v)) throw new SyntaxError('ponto infinito');
      out.push({ lo: v, hi: v, loClosed: true, hiClosed: true });
    } else if ((m = /^([\[(])([^\[\]()]*),([^\[\]()]*)([\])])$/.exec(p))) {
      out.push({ lo: parseNum(m[2]), hi: parseNum(m[3]), loClosed: m[1] === '[', hiClosed: m[4] === ']' });
    } else throw new SyntaxError(`inválido: ${p}`);
  }
  return normalize(out);
}
