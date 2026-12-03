// Álgebra de conjuntos de números reais formados por intervalos.
// Intervalo: { lo, hi, loClosed, hiClosed }. Conjunto: array de intervalos.

const INF = Infinity;

// Extremo infinito é sempre aberto; intervalo vazio se lo > hi ou se lo === hi sem fechamento dos dois lados.
function clean(i) {
  const lo = i.lo;
  const hi = i.hi;
  return {
    lo,
    hi,
    loClosed: Boolean(i.loClosed) && Number.isFinite(lo),
    hiClosed: Boolean(i.hiClosed) && Number.isFinite(hi),
  };
}

function isEmpty(i) {
  return i.lo > i.hi || (i.lo === i.hi && !(i.loClosed && i.hiClosed));
}

// Ordena por lo; em empate, extremo fechado vem antes do aberto.
function cmpLo(a, b) {
  if (a.lo !== b.lo) return a.lo < b.lo ? -1 : 1;
  return (b.loClosed ? 1 : 0) - (a.loClosed ? 1 : 0);
}

export function normalize(set) {
  const items = set.map(clean).filter((i) => !isEmpty(i)).sort(cmpLo);
  const out = [];
  for (const nx of items) {
    const cur = out[out.length - 1];
    // Funde se há sobreposição, ou se se tocam num ponto contido em pelo menos um deles.
    if (cur && (nx.lo < cur.hi || (nx.lo === cur.hi && (cur.hiClosed || nx.loClosed)))) {
      if (nx.hi > cur.hi) {
        cur.hi = nx.hi;
        cur.hiClosed = nx.hiClosed;
      } else if (nx.hi === cur.hi) {
        cur.hiClosed = cur.hiClosed || nx.hiClosed;
      }
    } else {
      out.push(nx);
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
  const out = [];
  for (const p of A) {
    for (const q of B) {
      let lo;
      let loClosed;
      if (p.lo > q.lo) {
        lo = p.lo; loClosed = p.loClosed;
      } else if (p.lo < q.lo) {
        lo = q.lo; loClosed = q.loClosed;
      } else {
        lo = p.lo; loClosed = p.loClosed && q.loClosed;
      }
      let hi;
      let hiClosed;
      if (p.hi < q.hi) {
        hi = p.hi; hiClosed = p.hiClosed;
      } else if (p.hi > q.hi) {
        hi = q.hi; hiClosed = q.hiClosed;
      } else {
        hi = p.hi; hiClosed = p.hiClosed && q.hiClosed;
      }
      out.push({ lo, hi, loClosed, hiClosed });
    }
  }
  return normalize(out);
}

export function complement(a) {
  const A = normalize(a);
  const out = [];
  // Lacunas entre intervalos consecutivos; o ponto de um extremo fechado sai da lacuna.
  let lo = -INF;
  let loClosed = false;
  for (const i of A) {
    out.push({ lo, hi: i.lo, loClosed, hiClosed: !i.loClosed });
    lo = i.hi;
    loClosed = !i.hiClosed;
  }
  out.push({ lo, hi: INF, loClosed, hiClosed: false });
  return normalize(out);
}

export function difference(a, b) {
  return intersect(a, complement(b));
}

export function symmetricDifference(a, b) {
  return union(difference(a, b), difference(b, a));
}

export function contains(set, x) {
  for (const r of set) {
    const i = clean(r);
    if (isEmpty(i)) continue;
    const aboveLo = x > i.lo || (x === i.lo && i.loClosed);
    const belowHi = x < i.hi || (x === i.hi && i.hiClosed);
    if (aboveLo && belowHi) return true;
  }
  return false;
}

export function isSubset(a, b) {
  return difference(a, b).length === 0;
}

export function measure(set) {
  let total = 0;
  for (const i of normalize(set)) total += i.hi - i.lo;
  return total;
}

function fmtNum(n) {
  if (n === INF) return '+∞';
  if (n === -INF) return '-∞';
  return String(n);
}

export function format(set) {
  const N = normalize(set);
  if (N.length === 0) return '∅';
  return N.map((i) => {
    if (i.lo === i.hi) return `{${String(i.lo)}}`; // ponto: ambos os extremos fechados
    return `${i.loClosed ? '[' : '('}${fmtNum(i.lo)}, ${fmtNum(i.hi)}${i.hiClosed ? ']' : ')'}`;
  }).join(' ∪ ');
}

// Tokens: ∅ { } [ ] ( ) , ∪ U, número (com sinal opcional e expoente), infinito (∞, inf, com sinal).
const TOKEN_SRC =
  '\\s*(' +
  '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?' +
  '|[+-]?(?:∞|inf)(?![a-zA-Z])' +
  '|[uU](?![a-zA-Z])' +
  '|[∅{}\\[\\]().,∪]' +
  ')\\s*';

function tokenize(text) {
  const s = String(text);
  const re = new RegExp(TOKEN_SRC, 'iy');
  const toks = [];
  let pos = 0;
  while (s.slice(pos).trim() !== '') {
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) {
      throw new SyntaxError(`entrada inválida na posição ${pos}: ${JSON.stringify(s.slice(pos, pos + 10))}`);
    }
    toks.push(m[1]);
    pos = re.lastIndex;
  }
  return toks;
}

function valueOf(tok) {
  if (/^[+-]?(?:∞|inf)$/i.test(tok)) return tok[0] === '-' ? -INF : INF;
  if (/^[+-]?(?:\d|\.\d)/.test(tok)) return Number(tok);
  return undefined;
}

export function parse(text) {
  const t = tokenize(text);
  let i = 0;

  const fail = (what) => {
    throw new SyntaxError(`esperado ${what} na posição ${i} de ${JSON.stringify(String(text))}`);
  };
  const bound = () => {
    const v = valueOf(t[i]);
    if (v === undefined) fail('número ou infinito');
    i++;
    return v;
  };
  const eat = (tok) => {
    if (t[i] !== tok) fail(`'${tok}'`);
    i++;
  };

  function parseItem() {
    const open = t[i];
    if (open === '∅') { i++; return []; }
    if (open === '{') {
      i++;
      const v = bound();
      eat('}');
      return [{ lo: v, hi: v, loClosed: true, hiClosed: true }];
    }
    if (open === '[' || open === '(') {
      i++;
      const lo = bound();
      eat(',');
      const hi = bound();
      const close = t[i];
      if (close !== ']' && close !== ')') fail("']' ou ')'");
      i++;
      return [{ lo, hi, loClosed: open === '[', hiClosed: close === ']' }];
    }
    fail("'[', '(', '{' ou '∅'");
    return undefined;
  }

  if (t.length === 0) fail('um conjunto');
  const out = parseItem();
  while (i < t.length) {
    if (t[i] !== '∪' && !/^u$/i.test(t[i])) fail("'∪'");
    i++;
    out.push(...parseItem());
  }
  return normalize(out);
}
