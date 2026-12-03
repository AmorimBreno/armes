const mk = (lo, hi, loClosed, hiClosed) => ({
  lo, hi,
  loClosed: lo === -Infinity || lo === Infinity ? false : !!loClosed,
  hiClosed: hi === Infinity || hi === -Infinity ? false : !!hiClosed,
});

const isEmpty = (iv) =>
  Number.isNaN(iv.lo) || Number.isNaN(iv.hi) || iv.lo > iv.hi ||
  (iv.lo === iv.hi && !(iv.loClosed && iv.hiClosed));

export function normalize(set) {
  if (!Array.isArray(set)) throw new TypeError('conjunto deve ser um array');
  const items = set
    .map((iv) => mk(Number(iv.lo), Number(iv.hi), iv.loClosed, iv.hiClosed))
    .filter((iv) => !isEmpty(iv))
    .sort((a, b) => a.lo - b.lo || (a.lo === b.lo ? (b.loClosed - a.loClosed) : 0));
  const out = [];
  for (const iv of items) {
    const cur = out[out.length - 1];
    if (cur && (iv.lo < cur.hi || (iv.lo === cur.hi && (iv.loClosed || cur.hiClosed)))) {
      if (iv.lo === cur.lo) cur.loClosed = cur.loClosed || iv.loClosed;
      if (iv.hi > cur.hi) { cur.hi = iv.hi; cur.hiClosed = iv.hiClosed; }
      else if (iv.hi === cur.hi) cur.hiClosed = cur.hiClosed || iv.hiClosed;
    } else out.push({ ...iv });
  }
  return out;
}

export function union(a, b) { return normalize([...a, ...b]); }

export function complement(a) {
  const n = normalize(a);
  const out = [];
  let lo = -Infinity, loClosed = false;
  for (const iv of n) {
    out.push(mk(lo, iv.lo, loClosed, !iv.loClosed));
    lo = iv.hi; loClosed = !iv.hiClosed;
  }
  out.push(mk(lo, Infinity, loClosed, false));
  return normalize(out);
}

export function intersect(a, b) {
  const A = normalize(a), B = normalize(b);
  const out = [];
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    const x = A[i], y = B[j];
    let lo, loC, hi, hiC;
    if (x.lo > y.lo) { lo = x.lo; loC = x.loClosed; }
    else if (y.lo > x.lo) { lo = y.lo; loC = y.loClosed; }
    else { lo = x.lo; loC = x.loClosed && y.loClosed; }
    if (x.hi < y.hi) { hi = x.hi; hiC = x.hiClosed; }
    else if (y.hi < x.hi) { hi = y.hi; hiC = y.hiClosed; }
    else { hi = x.hi; hiC = x.hiClosed && y.hiClosed; }
    out.push(mk(lo, hi, loC, hiC));
    // advance the one that ends first
    if (x.hi < y.hi || (x.hi === y.hi && !x.hiClosed)) i++;
    else j++;
  }
  return normalize(out);
}

export function difference(a, b) { return intersect(a, complement(b)); }

export function symmetricDifference(a, b) {
  return union(difference(a, b), difference(b, a));
}

export function contains(set, x) {
  if (typeof x !== 'number' || Number.isNaN(x)) return false;
  return normalize(set).some((iv) =>
    (x > iv.lo || (x === iv.lo && iv.loClosed)) &&
    (x < iv.hi || (x === iv.hi && iv.hiClosed)));
}

export function isSubset(a, b) { return difference(a, b).length === 0; }

export function measure(set) {
  return normalize(set).reduce((s, iv) => s + (iv.hi - iv.lo), 0);
}

const fmtNum = (n) => (n === Infinity ? '+∞' : n === -Infinity ? '-∞' : String(n));

export function format(set) {
  const n = normalize(set);
  if (n.length === 0) return '∅';
  return n.map((iv) =>
    iv.lo === iv.hi
      ? `{${fmtNum(iv.lo)}}`
      : `${iv.loClosed ? '[' : '('}${fmtNum(iv.lo)}, ${fmtNum(iv.hi)}${iv.hiClosed ? ']' : ')'}`,
  ).join(' ∪ ');
}

function tokenize(text) {
  const toks = [];
  const numRe = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
  const infRe = /^([+-]?)(?:∞|infinity|inf)/i;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    if ('[](){},'.includes(c)) { toks.push({ t: c }); i++; continue; }
    if (c === '∪' || c === 'U' || c === 'u') {
      // 'u' alone (not part of a word)
      toks.push({ t: 'U' }); i++; continue;
    }
    if (c === '∅') { toks.push({ t: 'E' }); i++; continue; }
    const rest = text.slice(i);
    let m = infRe.exec(rest);
    if (m) { toks.push({ t: 'N', v: m[1] === '-' ? -Infinity : Infinity }); i += m[0].length; continue; }
    m = numRe.exec(rest);
    if (m) { toks.push({ t: 'N', v: Number(m[0]) }); i += m[0].length; continue; }
    throw new SyntaxError(`caractere inesperado '${c}' na posição ${i}`);
  }
  return toks;
}

export function parse(text) {
  if (typeof text !== 'string') throw new SyntaxError('entrada deve ser texto');
  const toks = tokenize(text);
  let p = 0;
  const peek = () => toks[p];
  const expect = (t) => {
    const k = toks[p];
    if (!k || k.t !== t) throw new SyntaxError(`esperado '${t}'`);
    p++; return k;
  };
  const num = () => {
    const k = expect('N');
    if (Number.isNaN(k.v)) throw new SyntaxError('número inválido');
    return k.v;
  };
  const out = [];
  const item = () => {
    const k = peek();
    if (!k) throw new SyntaxError('fim inesperado');
    if (k.t === 'E') { p++; return; }
    if (k.t === '{') {
      p++;
      for (;;) {
        const v = num();
        if (!Number.isFinite(v)) throw new SyntaxError('ponto infinito');
        out.push(mk(v, v, true, true));
        if (peek() && peek().t === ',') { p++; continue; }
        break;
      }
      expect('}');
      return;
    }
    if (k.t === '[' || k.t === '(') {
      p++;
      const lo = num(); expect(','); const hi = num();
      const c = peek();
      if (!c || (c.t !== ']' && c.t !== ')')) throw new SyntaxError("esperado ']' ou ')'");
      p++;
      out.push(mk(lo, hi, k.t === '[', c.t === ']'));
      return;
    }
    throw new SyntaxError(`token inesperado '${k.t}'`);
  };
  item();
  while (p < toks.length) { expect('U'); item(); }
  return normalize(out);
}
