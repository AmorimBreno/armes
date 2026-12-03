const isEmpty = (i) => i.lo > i.hi || (i.lo === i.hi && !(i.loClosed && i.hiClosed));

export function normalize(set) {
  const xs = [];
  for (const i of set) {
    const v = {
      lo: i.lo, hi: i.hi,
      loClosed: i.lo === -Infinity || i.lo === Infinity ? false : !!i.loClosed,
      hiClosed: i.hi === Infinity || i.hi === -Infinity ? false : !!i.hiClosed,
    };
    if (!isEmpty(v)) xs.push(v);
  }
  xs.sort((p, q) => p.lo - q.lo || (p.lo === q.lo ? (q.loClosed - p.loClosed) : 0));
  const out = [];
  for (const n of xs) {
    const c = out[out.length - 1];
    if (c && (n.lo < c.hi || (n.lo === c.hi && (c.hiClosed || n.loClosed)))) {
      if (n.hi > c.hi) { c.hi = n.hi; c.hiClosed = n.hiClosed; }
      else if (n.hi === c.hi) c.hiClosed = c.hiClosed || n.hiClosed;
    } else out.push({ ...n });
  }
  return out;
}

export const union = (a, b) => normalize([...a, ...b]);

export function intersect(a, b) {
  const A = normalize(a), B = normalize(b), r = [];
  for (const x of A) for (const y of B) {
    let lo, loClosed, hi, hiClosed;
    if (x.lo > y.lo) { lo = x.lo; loClosed = x.loClosed; }
    else if (x.lo < y.lo) { lo = y.lo; loClosed = y.loClosed; }
    else { lo = x.lo; loClosed = x.loClosed && y.loClosed; }
    if (x.hi < y.hi) { hi = x.hi; hiClosed = x.hiClosed; }
    else if (x.hi > y.hi) { hi = y.hi; hiClosed = y.hiClosed; }
    else { hi = x.hi; hiClosed = x.hiClosed && y.hiClosed; }
    r.push({ lo, hi, loClosed, hiClosed });
  }
  return normalize(r);
}

export function complement(a) {
  const A = normalize(a), r = [];
  let lo = -Infinity, loClosed = false;
  for (const i of A) {
    r.push({ lo, hi: i.lo, loClosed, hiClosed: !i.loClosed });
    lo = i.hi; loClosed = !i.hiClosed;
  }
  r.push({ lo, hi: Infinity, loClosed, hiClosed: false });
  return normalize(r);
}

export const difference = (a, b) => intersect(a, complement(b));
export const symmetricDifference = (a, b) => union(difference(a, b), difference(b, a));

export function contains(set, x) {
  if (typeof x !== 'number' || Number.isNaN(x)) return false;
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
  return n.map((i) => (i.lo === i.hi ? `{${String(i.lo)}}` :
    `${i.loClosed ? '[' : '('}${num(i.lo)}, ${num(i.hi)}${i.hiClosed ? ']' : ')'}`)).join(' ∪ ');
}

const NUM = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?|[+-]?(?:∞|inf)';
const numRe = new RegExp(`^(?:${NUM})$`, 'i');
function pnum(s) {
  s = s.trim();
  if (!numRe.test(s)) throw new SyntaxError(`número inválido: ${s}`);
  if (/∞|inf/i.test(s)) return s[0] === '-' ? -Infinity : Infinity;
  return Number(s);
}

export function parse(text) {
  if (typeof text !== 'string') throw new SyntaxError('entrada inválida');
  const t = text.trim();
  if (t === '∅') return [];
  if (!t) throw new SyntaxError('vazio');
  const parts = t.split(/[∪U]/);
  const out = [];
  for (let p of parts) {
    p = p.trim();
    let m;
    if ((m = /^\{\s*([^{},]*?)\s*\}$/.exec(p))) {
      const v = pnum(m[1]);
      if (!Number.isFinite(v)) throw new SyntaxError('ponto infinito');
      out.push({ lo: v, hi: v, loClosed: true, hiClosed: true });
    } else if ((m = /^([\[(])\s*([^,\[\]()]*?)\s*,\s*([^,\[\]()]*?)\s*([\])])$/.exec(p))) {
      out.push({ lo: pnum(m[2]), hi: pnum(m[3]), loClosed: m[1] === '[', hiClosed: m[4] === ']' });
    } else throw new SyntaxError(`inválido: ${p}`);
  }
  return normalize(out);
}
