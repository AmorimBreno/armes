// Álgebra de conjuntos de números reais formados por intervalos.

function mk(lo, hi, loClosed, hiClosed) {
  return {
    lo,
    hi,
    loClosed: lo === -Infinity || lo === Infinity ? false : !!loClosed,
    hiClosed: hi === Infinity || hi === -Infinity ? false : !!hiClosed,
  };
}

function isEmpty(iv) {
  if (Number.isNaN(iv.lo) || Number.isNaN(iv.hi)) return true;
  if (iv.lo > iv.hi) return true;
  if (iv.lo === iv.hi) return !(iv.loClosed && iv.hiClosed);
  return false;
}

export function normalize(set) {
  if (!Array.isArray(set)) throw new TypeError('o conjunto deve ser um array');
  const items = [];
  for (const raw of set) {
    if (raw == null || typeof raw !== 'object') throw new TypeError('intervalo inválido');
    const lo = Number(raw.lo);
    const hi = Number(raw.hi);
    const iv = mk(lo === 0 ? 0 : lo, hi === 0 ? 0 : hi, raw.loClosed, raw.hiClosed);
    if (!isEmpty(iv)) items.push(iv);
  }
  items.sort((x, y) => (x.lo < y.lo ? -1 : x.lo > y.lo ? 1 : y.loClosed - x.loClosed));
  const out = [];
  for (const iv of items) {
    const cur = out[out.length - 1];
    if (cur && (iv.lo < cur.hi || (iv.lo === cur.hi && (cur.hiClosed || iv.loClosed)))) {
      if (iv.lo === cur.lo) cur.loClosed = cur.loClosed || iv.loClosed;
      if (iv.hi > cur.hi) {
        cur.hi = iv.hi;
        cur.hiClosed = iv.hiClosed;
      } else if (iv.hi === cur.hi) {
        cur.hiClosed = cur.hiClosed || iv.hiClosed;
      }
    } else {
      out.push({ ...iv });
    }
  }
  return out;
}

export function union(a, b) {
  return normalize([...a, ...b]);
}

export function intersect(a, b) {
  const A = normalize(a);
  const B = normalize(b);
  const res = [];
  let i = 0;
  let j = 0;
  while (i < A.length && j < B.length) {
    const x = A[i];
    const y = B[j];
    let lo, loClosed, hi, hiClosed;
    if (x.lo > y.lo) { lo = x.lo; loClosed = x.loClosed; }
    else if (y.lo > x.lo) { lo = y.lo; loClosed = y.loClosed; }
    else { lo = x.lo; loClosed = x.loClosed && y.loClosed; }
    if (x.hi < y.hi) { hi = x.hi; hiClosed = x.hiClosed; }
    else if (y.hi < x.hi) { hi = y.hi; hiClosed = y.hiClosed; }
    else { hi = x.hi; hiClosed = x.hiClosed && y.hiClosed; }
    res.push(mk(lo, hi, loClosed, hiClosed));
    // avança o que termina primeiro
    if (x.hi < y.hi || (x.hi === y.hi && !x.hiClosed)) i++;
    else j++;
  }
  return normalize(res);
}

export function complement(a) {
  const A = normalize(a);
  const res = [];
  let lo = -Infinity;
  let loClosed = false;
  for (const iv of A) {
    res.push(mk(lo, iv.lo, loClosed, !iv.loClosed));
    lo = iv.hi;
    loClosed = !iv.hiClosed;
  }
  res.push(mk(lo, Infinity, loClosed, false));
  return normalize(res);
}

export function difference(a, b) {
  return intersect(a, complement(b));
}

export function symmetricDifference(a, b) {
  return union(difference(a, b), difference(b, a));
}

export function contains(set, x) {
  if (typeof x !== 'number' || Number.isNaN(x)) return false;
  for (const iv of normalize(set)) {
    const okLo = x > iv.lo || (x === iv.lo && iv.loClosed);
    const okHi = x < iv.hi || (x === iv.hi && iv.hiClosed);
    if (okLo && okHi) return true;
  }
  return false;
}

export function isSubset(a, b) {
  return difference(a, b).length === 0;
}

export function measure(set) {
  let total = 0;
  for (const iv of normalize(set)) total += iv.hi - iv.lo;
  return total;
}

function fmtNum(n) {
  if (n === Infinity) return '+∞';
  if (n === -Infinity) return '-∞';
  return String(n);
}

export function format(set) {
  const N = normalize(set);
  if (N.length === 0) return '∅';
  return N.map((iv) => {
    if (iv.lo === iv.hi) return `{${fmtNum(iv.lo)}}`;
    return `${iv.loClosed ? '[' : '('}${fmtNum(iv.lo)}, ${fmtNum(iv.hi)}${iv.hiClosed ? ']' : ')'}`;
  }).join(' ∪ ');
}

export function parse(text) {
  if (typeof text !== 'string') throw new SyntaxError('entrada deve ser texto');
  const s = text;
  let p = 0;
  const err = (msg) => { throw new SyntaxError(`${msg} na posição ${p}: ${JSON.stringify(text)}`); };
  const ws = () => { while (p < s.length && /\s/.test(s[p])) p++; };
  const eat = (ch) => { ws(); if (s[p] === ch) { p++; return true; } return false; };
  const expect = (ch) => { if (!eat(ch)) err(`esperado '${ch}'`); };

  const value = () => {
    ws();
    let sign = 1;
    if (s[p] === '+' || s[p] === '-') {
      if (s[p] === '-') sign = -1;
      p++;
      ws();
    }
    if (s[p] === '∞') { p++; return sign * Infinity; }
    const rest = s.slice(p);
    let m = /^(infinity|inf)(?![A-Za-z0-9_.])/i.exec(rest);
    if (m) { p += m[0].length; return sign * Infinity; }
    m = /^(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?(?![A-Za-z0-9_.])/.exec(rest);
    if (m) { p += m[0].length; const v = sign * Number(m[0]); return v === 0 ? 0 : v; }
    err('número esperado');
  };

  const term = () => {
    ws();
    const c = s[p];
    if (c === '∅') { p++; return null; }
    if (c === '{') {
      p++;
      const v = value();
      if (!Number.isFinite(v)) err('ponto deve ser finito');
      expect('}');
      return mk(v, v, true, true);
    }
    if (c === '[' || c === '(') {
      p++;
      const lo = value();
      expect(',');
      const hi = value();
      ws();
      const d = s[p];
      if (d !== ']' && d !== ')') err("esperado ']' ou ')'");
      p++;
      return mk(lo, hi, c === '[', d === ']');
    }
    err('termo esperado');
  };

  const items = [];
  const first = term();
  if (first) items.push(first);
  for (;;) {
    ws();
    if (p >= s.length) break;
    if (s[p] === 'U' || s[p] === 'u' || s[p] === '∪') {
      p++;
      const t = term();
      if (t) items.push(t);
    } else {
      err('esperado união ou fim');
    }
  }
  return normalize(items);
}
