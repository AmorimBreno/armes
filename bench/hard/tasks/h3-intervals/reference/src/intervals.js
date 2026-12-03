const fix = i => ({ lo: i.lo, hi: i.hi, loClosed: i.lo === -Infinity ? false : !!i.loClosed, hiClosed: i.hi === Infinity ? false : !!i.hiClosed });
const empty = i => i.lo > i.hi || (i.lo === i.hi && !(i.loClosed && i.hiClosed));
export function normalize(set) {
  const xs = set.map(fix).filter(i => !empty(i)).sort((a, b) => a.lo - b.lo || (b.loClosed - a.loClosed));
  const out = [];
  for (const i of xs) {
    const c = out[out.length - 1];
    if (c && (i.lo < c.hi || (i.lo === c.hi && (c.hiClosed || i.loClosed)))) {
      if (i.hi > c.hi || (i.hi === c.hi && i.hiClosed)) { c.hi = i.hi; c.hiClosed = i.hiClosed; }
    } else out.push({ ...i });
  }
  return out;
}
export const union = (a, b) => normalize([...a, ...b]);
export function intersect(a, b) {
  const out = [];
  for (const x of normalize(a)) for (const y of normalize(b)) {
    let lo, loClosed, hi, hiClosed;
    if (x.lo > y.lo) { lo = x.lo; loClosed = x.loClosed; } else if (x.lo < y.lo) { lo = y.lo; loClosed = y.loClosed; } else { lo = x.lo; loClosed = x.loClosed && y.loClosed; }
    if (x.hi < y.hi) { hi = x.hi; hiClosed = x.hiClosed; } else if (x.hi > y.hi) { hi = y.hi; hiClosed = y.hiClosed; } else { hi = x.hi; hiClosed = x.hiClosed && y.hiClosed; }
    out.push({ lo, hi, loClosed, hiClosed });
  }
  return normalize(out);
}
export function complement(a) {
  const n = normalize(a), out = [];
  let lo = -Infinity, loClosed = false;
  for (const i of n) {
    out.push({ lo, loClosed, hi: i.lo, hiClosed: !i.loClosed });
    lo = i.hi; loClosed = !i.hiClosed;
  }
  out.push({ lo, loClosed, hi: Infinity, hiClosed: false });
  return normalize(out);
}
export const difference = (a, b) => intersect(a, complement(b));
export const symmetricDifference = (a, b) => union(difference(a, b), difference(b, a));
export function contains(set, x) {
  return normalize(set).some(i => (x > i.lo || (x === i.lo && i.loClosed)) && (x < i.hi || (x === i.hi && i.hiClosed)));
}
export const isSubset = (a, b) => difference(a, b).length === 0;
export const measure = set => normalize(set).reduce((s, i) => s + (i.hi - i.lo), 0);
const num = n => n === Infinity ? '+∞' : n === -Infinity ? '-∞' : String(n);
export function format(set) {
  const n = normalize(set);
  if (!n.length) return '∅';
  return n.map(i => i.lo === i.hi ? `{${i.lo}}` : `${i.loClosed ? '[' : '('}${num(i.lo)}, ${num(i.hi)}${i.hiClosed ? ']' : ')'}`).join(' ∪ ');
}
function parseNum(s) {
  s = s.trim();
  if (/^\+?(∞|inf)$/i.test(s)) return Infinity;
  if (/^-(∞|inf)$/i.test(s)) return -Infinity;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) throw new SyntaxError('número inválido: ' + s);
  return Number(s);
}
export function parse(text) {
  const t = text.trim();
  if (t === '∅') return [];
  const out = []; let i = 0;
  const ws = () => { while (/\s/.test(t[i] ?? 'x')) i++; };
  for (;;) {
    ws();
    if (t[i] === '{') {
      const j = t.indexOf('}', i); if (j < 0) throw new SyntaxError('{ não fechado');
      const v = parseNum(t.slice(i + 1, j)); out.push({ lo: v, hi: v, loClosed: true, hiClosed: true }); i = j + 1;
    } else if (t[i] === '[' || t[i] === '(') {
      const j = t.slice(i).search(/[\])]/); if (j < 0) throw new SyntaxError('intervalo não fechado');
      const body = t.slice(i + 1, i + j), parts = body.split(',');
      if (parts.length !== 2) throw new SyntaxError('esperava dois extremos');
      out.push({ lo: parseNum(parts[0]), hi: parseNum(parts[1]), loClosed: t[i] === '[', hiClosed: t[i + j] === ']' }); i += j + 1;
    } else throw new SyntaxError('esperava intervalo em ' + i);
    ws();
    if (i >= t.length) break;
    if (t[i] === '∪' || t[i] === 'U') i++; else throw new SyntaxError('esperava união em ' + i);
  }
  return normalize(out);
}
