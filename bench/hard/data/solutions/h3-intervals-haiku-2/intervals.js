// Álgebra de conjuntos de números reais formados por intervalos.
// Intervalo: { lo, hi, loClosed, hiClosed }. Conjunto: array de intervalos.

// Valida e limpa um intervalo. Devolve null se for vazio (ou inválido).
function clean(iv) {
  if (!iv) return null;
  let lo = Number(iv.lo);
  let hi = Number(iv.hi);
  if (Number.isNaN(lo) || Number.isNaN(hi)) return null;
  if (lo === 0) lo = 0; // evita -0
  if (hi === 0) hi = 0;
  const loClosed = !!iv.loClosed && lo !== -Infinity;
  const hiClosed = !!iv.hiClosed && hi !== Infinity;
  if (lo > hi || (lo === hi && !(loClosed && hiClosed))) return null;
  return { lo, hi, loClosed, hiClosed };
}

// Forma canônica: sem vazios, ordenada, fundida ao máximo.
export function normalize(set) {
  const items = [];
  for (const iv of set ?? []) {
    const c = clean(iv);
    if (c) items.push(c);
  }
  items.sort((p, q) => {
    if (p.lo < q.lo) return -1;
    if (p.lo > q.lo) return 1;
    return Number(q.loClosed) - Number(p.loClosed); // fechado antes de aberto
  });

  const out = [];
  for (const iv of items) {
    const last = out[out.length - 1];
    // Funde se sobrepõem, ou se se tocam e o ponto de contato é coberto.
    const touches = iv.lo === last?.hi && (last.hiClosed || iv.loClosed);
    if (last && (iv.lo < last.hi || touches)) {
      if (iv.hi > last.hi) {
        last.hi = iv.hi;
        last.hiClosed = iv.hiClosed;
      } else if (iv.hi === last.hi) {
        last.hiClosed = last.hiClosed || iv.hiClosed;
      }
      last.loClosed = last.loClosed || (iv.lo === last.lo && iv.loClosed);
    } else {
      out.push({ ...iv });
    }
  }
  return out;
}

export function union(a, b) {
  return normalize([...(a ?? []), ...(b ?? [])]);
}

export function intersect(a, b) {
  const A = normalize(a);
  const B = normalize(b);
  const out = [];
  for (const x of A) {
    for (const y of B) {
      let lo, loClosed, hi, hiClosed;
      if (x.lo > y.lo) { lo = x.lo; loClosed = x.loClosed; }
      else if (x.lo < y.lo) { lo = y.lo; loClosed = y.loClosed; }
      else { lo = x.lo; loClosed = x.loClosed && y.loClosed; }

      if (x.hi < y.hi) { hi = x.hi; hiClosed = x.hiClosed; }
      else if (x.hi > y.hi) { hi = y.hi; hiClosed = y.hiClosed; }
      else { hi = x.hi; hiClosed = x.hiClosed && y.hiClosed; }

      out.push({ lo, hi, loClosed, hiClosed });
    }
  }
  return normalize(out);
}

export function complement(a) {
  const A = normalize(a);
  const out = [];
  let lo = -Infinity;
  let loClosed = false;
  for (const iv of A) {
    out.push({ lo, hi: iv.lo, loClosed, hiClosed: !iv.loClosed });
    lo = iv.hi;
    loClosed = !iv.hiClosed;
  }
  out.push({ lo, hi: Infinity, loClosed, hiClosed: false });
  return normalize(out);
}

export function difference(a, b) {
  return intersect(a, complement(b));
}

export function symmetricDifference(a, b) {
  return union(difference(a, b), difference(b, a));
}

export function contains(set, x) {
  return (set ?? []).some((iv) => {
    const c = clean(iv);
    if (!c) return false;
    const aboveLo = x > c.lo || (x === c.lo && c.loClosed);
    const belowHi = x < c.hi || (x === c.hi && c.hiClosed);
    return aboveLo && belowHi;
  });
}

export function isSubset(a, b) {
  return difference(a, b).length === 0;
}

export function measure(set) {
  let total = 0;
  for (const iv of normalize(set)) total += iv.hi - iv.lo;
  return total;
}

function formatNumber(n) {
  if (n === Infinity) return '+∞';
  if (n === -Infinity) return '-∞';
  return String(n);
}

export function format(set) {
  const N = normalize(set);
  if (N.length === 0) return '∅';
  return N.map((iv) => {
    if (iv.lo === iv.hi) return `{${formatNumber(iv.lo)}}`;
    const open = iv.loClosed ? '[' : '(';
    const close = iv.hiClosed ? ']' : ')';
    return `${open}${formatNumber(iv.lo)}, ${formatNumber(iv.hi)}${close}`;
  }).join(' ∪ ');
}

// Aceita: número decimal (com sinal opcional), ∞, inf, +inf, -inf, +∞, -∞.
const BOUND_RE = /^([+-])?\s*(∞|inf(?:inity)?|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)$/i;

function parseBound(str) {
  const m = BOUND_RE.exec(str.trim());
  if (!m) throw new SyntaxError(`Extremo inválido: "${str.trim()}"`);
  const sign = m[1] === '-' ? -1 : 1;
  const body = m[2];
  if (body === '∞' || /^inf/i.test(body)) return sign * Infinity;
  return sign * Number(body);
}

export function parse(text) {
  if (typeof text !== 'string') throw new SyntaxError('Entrada deve ser texto');
  const s = text.trim();
  if (s === '∅') return [];

  const pieces = s.split(/\s*[U∪]\s*/);
  const intervals = [];
  for (const raw of pieces) {
    const p = raw.trim();
    if (p === '∅') continue;

    if (p.startsWith('{') && p.endsWith('}')) {
      const v = parseBound(p.slice(1, -1));
      if (!Number.isFinite(v)) throw new SyntaxError(`Ponto infinito: "${p}"`);
      intervals.push({ lo: v, hi: v, loClosed: true, hiClosed: true });
      continue;
    }

    const first = p[0];
    const last = p[p.length - 1];
    if ((first !== '[' && first !== '(') || (last !== ']' && last !== ')')) {
      throw new SyntaxError(`Intervalo inválido: "${p}"`);
    }
    const parts = p.slice(1, -1).split(',');
    if (parts.length !== 2) throw new SyntaxError(`Intervalo inválido: "${p}"`);
    intervals.push({
      lo: parseBound(parts[0]),
      hi: parseBound(parts[1]),
      loClosed: first === '[',
      hiClosed: last === ']',
    });
  }
  return normalize(intervals);
}
