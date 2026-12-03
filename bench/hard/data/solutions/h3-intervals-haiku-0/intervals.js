// Álgebra de conjuntos de números reais formados por intervalos.
// Intervalo: { lo, hi, loClosed, hiClosed }. Conjunto: array de intervalos.

const NEG = -Infinity;
const POS = Infinity;

// Cópia com flags corrigidas: extremo infinito é sempre aberto e -0 vira 0.
function fix(iv) {
  let lo = iv.lo === 0 ? 0 : iv.lo;
  let hi = iv.hi === 0 ? 0 : iv.hi;
  let loClosed = !!iv.loClosed;
  let hiClosed = !!iv.hiClosed;
  if (lo === NEG || lo === POS) loClosed = false;
  if (hi === NEG || hi === POS) hiClosed = false;
  return { lo, hi, loClosed, hiClosed };
}

function isEmpty(iv) {
  return iv.lo > iv.hi || (iv.lo === iv.hi && !(iv.loClosed && iv.hiClosed));
}

// Forma canônica: sem vazios, ordenada, fundida ao máximo. Não altera a entrada.
export function normalize(set) {
  const items = set.map(fix).filter((iv) => !isEmpty(iv));
  items.sort((p, q) => {
    if (p.lo !== q.lo) return p.lo < q.lo ? -1 : 1;
    if (p.loClosed !== q.loClosed) return p.loClosed ? -1 : 1; // fechado primeiro
    return 0;
  });
  const out = [];
  for (const iv of items) {
    const last = out[out.length - 1];
    const touches =
      last !== undefined &&
      (iv.lo < last.hi || (iv.lo === last.hi && (last.hiClosed || iv.loClosed)));
    if (touches) {
      if (iv.hi > last.hi) {
        last.hi = iv.hi;
        last.hiClosed = iv.hiClosed;
      } else if (iv.hi === last.hi) {
        last.hiClosed = last.hiClosed || iv.hiClosed;
      }
    } else {
      out.push(iv);
    }
  }
  return out;
}

export function union(a, b) {
  return normalize([...a, ...b]);
}

function intersectPair(p, q) {
  let lo, loClosed, hi, hiClosed;
  if (p.lo > q.lo) { lo = p.lo; loClosed = p.loClosed; }
  else if (p.lo < q.lo) { lo = q.lo; loClosed = q.loClosed; }
  else { lo = p.lo; loClosed = p.loClosed && q.loClosed; }
  if (p.hi < q.hi) { hi = p.hi; hiClosed = p.hiClosed; }
  else if (p.hi > q.hi) { hi = q.hi; hiClosed = q.hiClosed; }
  else { hi = p.hi; hiClosed = p.hiClosed && q.hiClosed; }
  return { lo, hi, loClosed, hiClosed };
}

export function intersect(a, b) {
  const A = normalize(a);
  const B = normalize(b);
  const out = [];
  for (const p of A) for (const q of B) out.push(intersectPair(p, q));
  return normalize(out);
}

export function complement(a) {
  const A = normalize(a);
  const out = [];
  let cur = NEG;
  let curClosed = false;
  for (const iv of A) {
    out.push({ lo: cur, hi: iv.lo, loClosed: curClosed, hiClosed: !iv.loClosed });
    cur = iv.hi;
    curClosed = !iv.hiClosed;
  }
  out.push({ lo: cur, hi: POS, loClosed: curClosed, hiClosed: false });
  return normalize(out);
}

export function difference(a, b) {
  return intersect(a, complement(b));
}

export function symmetricDifference(a, b) {
  return union(difference(a, b), difference(b, a));
}

export function contains(set, x) {
  return set.map(fix).some((iv) => {
    if (isEmpty(iv)) return false;
    const aboveLo = x > iv.lo || (x === iv.lo && iv.loClosed);
    const belowHi = x < iv.hi || (x === iv.hi && iv.hiClosed);
    return aboveLo && belowHi;
  });
}

export function isSubset(a, b) {
  return normalize(difference(a, b)).length === 0;
}

export function measure(set) {
  let total = 0;
  for (const iv of normalize(set)) {
    if (iv.lo === NEG || iv.hi === POS) return Infinity;
    total += iv.hi - iv.lo;
  }
  return total;
}

export function format(set) {
  const N = normalize(set);
  if (N.length === 0) return '∅';
  return N.map((iv) => {
    if (iv.lo === iv.hi) return `{${String(iv.lo)}}`;
    const lo = iv.lo === NEG ? '-∞' : String(iv.lo);
    const hi = iv.hi === POS ? '+∞' : String(iv.hi);
    return (iv.loClosed ? '[' : '(') + lo + ', ' + hi + (iv.hiClosed ? ']' : ')');
  }).join(' ∪ ');
}

// Tokenizador: espaços em qualquer lugar são ignorados.
const TOKEN_RE =
  /\s*(?:(∅)|(\{)|(\})|(\[)|(\])|(\()|(\))|(,)|(∪|U)|([+-]?(?:∞|inf|Infinity))|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?))/y;
const TOKEN_TYPES = ['empty', '{', '}', '[', ']', '(', ')', ',', 'union', 'inf', 'num'];

function tokenize(text) {
  const toks = [];
  const re = new RegExp(TOKEN_RE.source, 'y');
  let pos = 0;
  while (pos < text.length) {
    re.lastIndex = pos;
    const m = re.exec(text);
    if (!m) {
      if (/^\s*$/.test(text.slice(pos))) break;
      throw new SyntaxError(`entrada inválida na posição ${pos}: ${JSON.stringify(text.slice(pos, pos + 10))}`);
    }
    pos = re.lastIndex;
    const idx = m.slice(1).findIndex((g) => g !== undefined);
    const type = TOKEN_TYPES[idx];
    const raw = m[idx + 1];
    if (type === 'union') toks.push({ type: 'union' });
    else if (type === 'inf') toks.push({ type: 'num', value: raw[0] === '-' ? NEG : POS });
    else if (type === 'num') toks.push({ type: 'num', value: Number(raw) });
    else toks.push({ type });
  }
  return toks;
}

export function parse(text) {
  if (typeof text !== 'string') throw new SyntaxError('entrada deve ser texto');
  const toks = tokenize(text);
  let i = 0;
  const out = [];

  const expect = (type) => {
    const t = toks[i];
    if (!t || t.type !== type) {
      throw new SyntaxError(`esperado "${type}" na posição do token ${i}`);
    }
    i++;
    return t;
  };

  const parseItem = () => {
    const t = toks[i];
    if (!t) throw new SyntaxError('entrada incompleta');
    if (t.type === 'empty') {
      i++;
      return;
    }
    if (t.type === '{') {
      i++;
      const n = expect('num');
      expect('}');
      out.push({ lo: n.value, hi: n.value, loClosed: true, hiClosed: true });
      return;
    }
    if (t.type === '[' || t.type === '(') {
      i++;
      const lo = expect('num');
      expect(',');
      const hi = expect('num');
      const c = toks[i];
      if (!c || (c.type !== ']' && c.type !== ')')) {
        throw new SyntaxError('esperado "]" ou ")" para fechar o intervalo');
      }
      i++;
      out.push({ lo: lo.value, hi: hi.value, loClosed: t.type === '[', hiClosed: c.type === ']' });
      return;
    }
    throw new SyntaxError(`token inesperado no início de um item: ${t.type}`);
  };

  parseItem();
  while (i < toks.length) {
    if (toks[i].type !== 'union') {
      throw new SyntaxError(`esperado "∪" ou "U" na posição do token ${i}`);
    }
    i++;
    parseItem();
  }
  return normalize(out);
}
