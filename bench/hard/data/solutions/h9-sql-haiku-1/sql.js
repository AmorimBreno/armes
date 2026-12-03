// Mini motor SQL com a semântica do SQLite. Sem dependências.
//
// Representação de valores:
//   null               -> NULL
//   number inteiro     -> INTEGER (Number.isInteger)
//   number fracionário -> REAL
//   Real { v }         -> REAL cujo valor é inteiro (ex.: 2.0), para que 7/2.0 e 7/2 se distingam
//   string             -> TEXT
// Booleanos são os inteiros 1 e 0.

const KEYWORDS = new Set([
  'SELECT', 'DISTINCT', 'ALL', 'FROM', 'WHERE', 'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC',
  'LIMIT', 'OFFSET', 'JOIN', 'INNER', 'LEFT', 'OUTER', 'CROSS', 'ON', 'AS', 'AND', 'OR', 'NOT',
  'IS', 'IN', 'LIKE', 'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'NULL', 'UNION',
  'TRUE', 'FALSE',
]);

const AGG_NAMES = new Set(['count', 'sum', 'avg', 'min', 'max']);

// ---------------------------------------------------------------- valores

class Real {
  constructor(v) { this.v = v; }
}

const z = (v) => (v === 0 ? 0 : v); // normaliza -0
const isReal = (v) => v instanceof Real || (typeof v === 'number' && !Number.isInteger(v));
const numOf = (v) => (v instanceof Real ? v.v : v);
const mkReal = (x) => (Number.isInteger(x) ? new Real(x) : x);
const bool = (c) => (c ? 1 : 0);
const unwrap = (v) => {
  const x = v instanceof Real ? v.v : v;
  return x === 0 ? 0 : x;
};

const NUM_PREFIX = /^[ \t\n\r\f\v]*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/;

// Conversão de texto para número (prefixo numérico, como no SQLite).
function toNumeric(v) {
  if (typeof v !== 'string') return v;
  const m = NUM_PREFIX.exec(v);
  if (!m) return 0;
  const t = m[1];
  if (/[.eE]/.test(t)) return mkReal(Number(t));
  return z(Number(t));
}

// Formatação de REAL como texto (%!.15g do SQLite).
function fmtReal(x) {
  if (x === Infinity) return 'Inf';
  if (x === -Infinity) return '-Inf';
  if (Number.isNaN(x)) return 'NaN';
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0';
  const [mant, expStr] = x.toExponential(14).split('e');
  const E = Number(expStr);
  if (E < -4 || E >= 15) {
    let m = mant.replace(/0+$/, '');
    if (m.endsWith('.')) m += '0';
    if (!m.includes('.')) m += '.0';
    return `${m}e${E < 0 ? '-' : '+'}${String(Math.abs(E)).padStart(2, '0')}`;
  }
  let s = x.toFixed(Math.max(0, 14 - E));
  if (s.includes('.')) {
    s = s.replace(/0+$/, '');
    if (s.endsWith('.')) s += '0';
  } else {
    s += '.0';
  }
  return s;
}

function toText(v) {
  if (typeof v === 'string') return v;
  if (v instanceof Real) return fmtReal(v.v);
  return Number.isInteger(v) ? String(z(v)) : fmtReal(v);
}

const cls = (v) => (v === null ? 0 : typeof v === 'string' ? 2 : 1);

function cmpText(a, b) {
  if (a === b) return 0;
  return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

// NULL < números < texto. Retorna -1, 0 ou 1.
function cmp(a, b) {
  const ca = cls(a);
  const cb = cls(b);
  if (ca !== cb) return ca < cb ? -1 : 1;
  if (ca === 0) return 0;
  if (ca === 1) {
    const x = numOf(a);
    const y = numOf(b);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  return cmpText(a, b);
}

function cmpArr(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const c = cmp(a[i], b[i]);
    if (c !== 0) return c;
  }
  return a.length < b.length ? -1 : a.length > b.length ? 1 : 0;
}

// Chave de igualdade (1 e 1.0 são iguais; NULLs são iguais entre si).
function keyOf(v) {
  if (v === null) return 'N';
  if (typeof v === 'string') return 'S' + v;
  return 'D' + String(z(numOf(v)));
}
const keyArr = (arr) => JSON.stringify(arr.map(keyOf));

function uniq(arr, keyFn) {
  const seen = new Set();
  const out = [];
  for (const x of arr) {
    const k = keyFn(x);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(x);
    }
  }
  return out;
}

// Lógica de três valores sobre 1 / 0 / null.
function tv(v) {
  if (v === null) return null;
  return numOf(typeof v === 'string' ? toNumeric(v) : v) !== 0 ? 1 : 0;
}
const and3 = (a, b) => (a === 0 || b === 0 ? 0 : a === null || b === null ? null : 1);
const or3 = (a, b) => (a === 1 || b === 1 ? 1 : a === null || b === null ? null : 0);
const not3 = (a) => (a === null ? null : a ? 0 : 1);

// ---------------------------------------------------------------- operadores

function arith(op, a, b) {
  if (a === null || b === null) return null;
  const x0 = toNumeric(a);
  const y0 = toNumeric(b);
  const x = numOf(x0);
  const y = numOf(y0);
  if (op === '%') {
    const yi = Math.trunc(y);
    if (yi === 0) return null;
    return z(Math.trunc(x) % yi);
  }
  const real = isReal(x0) || isReal(y0);
  if (op === '/') {
    if (y === 0) return null;
    return real ? mkReal(x / y) : z(Math.trunc(x / y));
  }
  const r = op === '+' ? x + y : op === '-' ? x - y : x * y;
  if (Number.isNaN(r)) return null;
  return real ? mkReal(r) : z(r);
}

const toBig = (v) => {
  const x = numOf(toNumeric(v));
  return Number.isFinite(x) ? BigInt(Math.trunc(x)) : 0n;
};
const fromBig = (b) => z(Number(BigInt.asIntN(64, b)));

function shl(x, y) {
  if (y < 0n) return shr(x, -y);
  if (y >= 64n) return 0n;
  return BigInt.asIntN(64, x << y);
}
function shr(x, y) {
  if (y < 0n) return shl(x, -y);
  if (y >= 64n) return x < 0n ? -1n : 0n;
  return x >> y;
}

function bitop(op, a, b) {
  if (a === null || b === null) return null;
  const x = toBig(a);
  const y = toBig(b);
  let r;
  if (op === '&') r = x & y;
  else if (op === '|') r = x | y;
  else if (op === '<<') r = shl(x, y);
  else r = shr(x, y);
  return fromBig(r);
}

function binop(op, a, b) {
  switch (op) {
    case '+': case '-': case '*': case '/': case '%':
      return arith(op, a, b);
    case '||':
      if (a === null || b === null) return null;
      return toText(a) + toText(b);
    case '&': case '|': case '<<': case '>>':
      return bitop(op, a, b);
    case 'IS':
      return bool(a === null ? b === null : b !== null && cmp(a, b) === 0);
    case 'IS NOT':
      return bool(!(a === null ? b === null : b !== null && cmp(a, b) === 0));
    default: {
      if (a === null || b === null) return null;
      const c = cmp(a, b);
      switch (op) {
        case '=': return bool(c === 0);
        case '!=': return bool(c !== 0);
        case '<': return bool(c < 0);
        case '<=': return bool(c <= 0);
        case '>': return bool(c > 0);
        case '>=': return bool(c >= 0);
      }
      throw new Error(`operador desconhecido: ${op}`);
    }
  }
}

// LIKE: '%' e '_', sem diferenciar maiúsculas de minúsculas (só ASCII).
const foldArr = (s) => [...s].map((c) => (c >= 'A' && c <= 'Z' ? c.toLowerCase() : c));

function likeMatch(p, s) {
  let pi = 0;
  let si = 0;
  let sp = -1;
  let ss = 0;
  while (si < s.length) {
    if (pi < p.length && p[pi] === '%') {
      sp = pi++;
      ss = si;
    } else if (pi < p.length && (p[pi] === '_' || p[pi] === s[si])) {
      pi++;
      si++;
    } else if (sp >= 0) {
      pi = sp + 1;
      si = ++ss;
    } else {
      return false;
    }
  }
  while (pi < p.length && p[pi] === '%') pi++;
  return pi === p.length;
}

// substr com as regras do SQLite (1-based, índices negativos e comprimento negativo).
function substr(args) {
  if (args.some((v) => v === null)) return null;
  const s = [...toText(args[0])];
  const len = s.length;
  let p1 = Math.trunc(numOf(toNumeric(args[1])));
  let p2 = Number.MAX_SAFE_INTEGER;
  let negP2 = false;
  if (args.length === 3) {
    p2 = Math.trunc(numOf(toNumeric(args[2])));
    if (p2 < 0) {
      p2 = -p2;
      negP2 = true;
    }
  }
  if (p1 < 0) {
    p1 += len;
    if (p1 < 0) {
      p2 += p1;
      if (p2 < 0) p2 = 0;
      p1 = 0;
    }
  } else if (p1 > 0) {
    p1--;
  } else if (p2 > 0) {
    p2--;
  }
  if (negP2) {
    p1 -= p2;
    if (p1 < 0) {
      p2 += p1;
      if (p2 < 0) p2 = 0;
      p1 = 0;
    }
  }
  if (p1 >= len || p2 <= 0) return '';
  if (p2 > len - p1) p2 = len - p1;
  return s.slice(p1, p1 + p2).join('');
}

function scalar(name, args) {
  switch (name) {
    case 'coalesce':
      for (const v of args) if (v !== null) return v;
      return null;
    case 'ifnull':
      return args[0] !== null ? args[0] : args[1];
    case 'nullif': {
      const [a, b] = args;
      if (a === null) return null;
      if (b === null) return a;
      return cmp(a, b) === 0 ? null : a;
    }
    case 'abs': {
      const v = args[0];
      if (v === null) return null;
      const x = toNumeric(v);
      return isReal(x) ? mkReal(Math.abs(numOf(x))) : z(Math.abs(x));
    }
    case 'length': {
      const v = args[0];
      if (v === null) return null;
      return [...toText(v)].length;
    }
    case 'upper': {
      const v = args[0];
      return v === null ? null : toText(v).replace(/[a-z]+/g, (m) => m.toUpperCase());
    }
    case 'lower': {
      const v = args[0];
      return v === null ? null : toText(v).replace(/[A-Z]+/g, (m) => m.toLowerCase());
    }
    case 'substr':
      return substr(args);
    case 'min':
    case 'max': {
      if (args.some((v) => v === null)) return null;
      let best = args[0];
      for (let i = 1; i < args.length; i++) {
        const c = cmp(args[i], best);
        if (name === 'min' ? c < 0 : c > 0) best = args[i];
      }
      return best;
    }
  }
  throw new Error(`no such function: ${name}`);
}

// ---------------------------------------------------------------- AST

function isAgg(n) {
  return n.k === 'fn' && AGG_NAMES.has(n.name) &&
    (n.name === 'min' || n.name === 'max' ? n.args.length === 1 : true);
}

function kids(n) {
  switch (n.k) {
    case 'un': case 'not': return [n.e];
    case 'bin': case 'and': case 'or': return [n.l, n.r];
    case 'in': return [n.e, ...n.list];
    case 'like': return [n.e, n.p];
    case 'between': return [n.e, n.lo, n.hi];
    case 'case': {
      const a = [];
      if (n.base) a.push(n.base);
      for (const [c, t] of n.whens) a.push(c, t);
      if (n.els) a.push(n.els);
      return a;
    }
    case 'fn': return n.args;
    default: return [];
  }
}

function hasAgg(n) {
  if (isAgg(n)) return true;
  return kids(n).some(hasAgg);
}

const ARITY = {
  count: (n) => n.star || n.args.length === 1,
  sum: (n) => n.args.length === 1,
  avg: (n) => n.args.length === 1,
  min: (n) => n.args.length >= 1,
  max: (n) => n.args.length >= 1,
  coalesce: (n) => n.args.length >= 2,
  ifnull: (n) => n.args.length === 2,
  nullif: (n) => n.args.length === 2,
  abs: (n) => n.args.length === 1,
  length: (n) => n.args.length === 1,
  upper: (n) => n.args.length === 1,
  lower: (n) => n.args.length === 1,
  substr: (n) => n.args.length === 2 || n.args.length === 3,
};

// Procura a coluna; -1 se não existe; erro se ambígua.
function tryResolve(sc, table, name) {
  const ln = name.toLowerCase();
  const tl = table === null ? null : table.toLowerCase();
  let found = -1;
  let count = 0;
  for (const s of sc) {
    if (tl !== null && s.name !== tl) continue;
    const i = s.cols.indexOf(ln);
    if (i >= 0) {
      count++;
      found = s.offset + i;
    }
  }
  if (count > 1) throw new Error(`ambiguous column name: ${name}`);
  return count === 1 ? found : -1;
}

// Valida nomes e funções, e grava o slot de cada coluna na árvore.
function chk(n, sc, noAgg) {
  if (n.k === 'col') {
    const slot = tryResolve(sc, n.t, n.n);
    if (slot >= 0) {
      n.slot = slot;
      return;
    }
    throw new Error(`no such column: ${n.t ? n.t + '.' : ''}${n.n}`);
  }
  if (n.k === 'fn') {
    const arity = ARITY[n.name];
    if (!arity) throw new Error(`no such function: ${n.name}`);
    if (!arity(n)) throw new Error(`wrong number of arguments to function ${n.name}()`);
    if (isAgg(n)) {
      if (noAgg) throw new Error(`misuse of aggregate: ${n.name}()`);
      for (const a of n.args) chk(a, sc, true);
      return;
    }
  }
  for (const c of kids(n)) chk(c, sc, noAgg);
}

// ---------------------------------------------------------------- avaliação

function nullRow(width) {
  return new Array(width).fill(null);
}

// env = { row, grp (linhas do grupo ou null), cache (Map ou null) }
function ev(n, env) {
  switch (n.k) {
    case 'lit':
      return n.v;
    case 'col':
      return env.row[n.slot];
    case 'un': {
      const v = ev(n.e, env);
      if (v === null) return null;
      if (n.op === '+') return v;
      if (n.op === '-') {
        const x = toNumeric(v);
        return isReal(x) ? mkReal(-numOf(x)) : z(-x);
      }
      return fromBig(~toBig(v));
    }
    case 'not':
      return not3(tv(ev(n.e, env)));
    case 'and':
      return and3(tv(ev(n.l, env)), tv(ev(n.r, env)));
    case 'or':
      return or3(tv(ev(n.l, env)), tv(ev(n.r, env)));
    case 'bin':
      return binop(n.op, ev(n.l, env), ev(n.r, env));
    case 'in': {
      if (n.list.length === 0) return n.neg ? 1 : 0;
      const e = ev(n.e, env);
      if (e === null) return null;
      let found = false;
      let sawNull = false;
      for (const it of n.list) {
        const v = ev(it, env);
        if (v === null) sawNull = true;
        else if (cmp(e, v) === 0) {
          found = true;
          break;
        }
      }
      const r = found ? 1 : sawNull ? null : 0;
      return n.neg ? not3(r) : r;
    }
    case 'like': {
      const e = ev(n.e, env);
      const p = ev(n.p, env);
      if (e === null || p === null) return null;
      const r = bool(likeMatch(foldArr(toText(p)), foldArr(toText(e))));
      return n.neg ? 1 - r : r;
    }
    case 'between': {
      const x = ev(n.e, env);
      const lo = ev(n.lo, env);
      const hi = ev(n.hi, env);
      const r = and3(binop('>=', x, lo), binop('<=', x, hi));
      return n.neg ? not3(r) : r;
    }
    case 'case': {
      if (n.base) {
        const b = ev(n.base, env);
        for (const [w, t] of n.whens) {
          const x = ev(w, env);
          if (b !== null && x !== null && cmp(b, x) === 0) return ev(t, env);
        }
      } else {
        for (const [w, t] of n.whens) {
          if (tv(ev(w, env)) === 1) return ev(t, env);
        }
      }
      return n.els ? ev(n.els, env) : null;
    }
    case 'fn':
      if (isAgg(n)) return aggregate(n, env);
      return scalar(n.name, n.args.map((a) => ev(a, env)));
  }
  throw new Error(`nó desconhecido: ${n.k}`);
}

function aggregate(n, env) {
  if (env.grp === null) throw new Error(`misuse of aggregate: ${n.name}()`);
  if (env.cache.has(n)) return env.cache.get(n);
  let r;
  if (n.star) {
    r = env.grp.length;
  } else {
    let vals = [];
    for (const row of env.grp) {
      const v = ev(n.args[0], { row, grp: null, cache: null });
      if (v !== null) vals.push(v);
    }
    if (n.distinct) vals = uniq(vals, keyOf);
    switch (n.name) {
      case 'count':
        r = vals.length;
        break;
      case 'sum':
      case 'avg': {
        if (vals.length === 0) {
          r = null;
          break;
        }
        let real = false;
        let s = 0;
        for (const v of vals) {
          const x = toNumeric(v);
          if (isReal(x)) real = true;
          s += numOf(x);
        }
        if (n.name === 'avg') r = mkReal(s / vals.length);
        else r = real ? mkReal(s) : z(s);
        break;
      }
      case 'min':
      case 'max': {
        if (vals.length === 0) {
          r = null;
          break;
        }
        let best = vals[0];
        for (let i = 1; i < vals.length; i++) {
          const c = cmp(vals[i], best);
          if (n.name === 'min' ? c < 0 : c > 0) best = vals[i];
        }
        r = best;
        break;
      }
    }
  }
  env.cache.set(n, r);
  return r;
}

// ---------------------------------------------------------------- parser

const SYMBOLS2 = ['||', '<=', '>=', '<>', '!=', '==', '<<', '>>'];
const SYMBOLS1 = '(),.*/%+-=<>&|~;';
const NUM_SRC = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const HEX_SRC = /0[xX][0-9a-fA-F]+/y;
const WORD_SRC = /[A-Za-z_][A-Za-z0-9_]*/y;

function tokenize(src) {
  const toks = [];
  const n = src.length;
  let i = 0;
  const fail = (what) => {
    throw new Error(`unrecognized token: ${what}`);
  };
  const readQuoted = (close, allowDouble) => {
    let s = '';
    i++;
    for (;;) {
      if (i >= n) fail('unterminated quoted text');
      if (src[i] === close) {
        if (allowDouble && src[i + 1] === close) {
          s += close;
          i += 2;
          continue;
        }
        i++;
        return s;
      }
      s += src[i++];
    }
  };
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v') {
      i++;
      continue;
    }
    if (c === '-' && src[i + 1] === '-') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === "'") {
      toks.push({ t: 'str', v: readQuoted("'", true) });
      continue;
    }
    if (c === '"') {
      toks.push({ t: 'id', v: readQuoted('"', true) });
      continue;
    }
    if (c === '`') {
      toks.push({ t: 'id', v: readQuoted('`', true) });
      continue;
    }
    if (c === '[') {
      toks.push({ t: 'id', v: readQuoted(']', false) });
      continue;
    }
    if ((c >= '0' && c <= '9') || (c === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      HEX_SRC.lastIndex = i;
      let m = HEX_SRC.exec(src);
      if (m) {
        toks.push({ t: 'num', v: z(Number(BigInt(m[0]))), isInt: true });
        i += m[0].length;
        continue;
      }
      NUM_SRC.lastIndex = i;
      m = NUM_SRC.exec(src);
      const text = m[0];
      i += text.length;
      if (/[.eE]/.test(text)) toks.push({ t: 'num', v: mkReal(Number(text)), isInt: false });
      else toks.push({ t: 'num', v: Number(text), isInt: true });
      continue;
    }
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_') {
      WORD_SRC.lastIndex = i;
      const w = WORD_SRC.exec(src)[0];
      i += w.length;
      const up = w.toUpperCase();
      if (KEYWORDS.has(up)) toks.push({ t: 'kw', v: up });
      else toks.push({ t: 'id', v: w });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (SYMBOLS2.includes(two)) {
      toks.push({ t: 'op', v: two });
      i += 2;
      continue;
    }
    if (SYMBOLS1.includes(c)) {
      toks.push({ t: 'op', v: c });
      i++;
      continue;
    }
    fail(`"${c}"`);
  }
  toks.push({ t: 'eof', v: null });
  return toks;
}

class Parser {
  constructor(toks) {
    this.toks = toks;
    this.p = 0;
  }

  get cur() { return this.toks[this.p]; }

  peekAt(k) { return this.toks[Math.min(this.p + k, this.toks.length - 1)]; }

  isKw(w, k = 0) {
    const t = this.peekAt(k);
    return t.t === 'kw' && t.v === w;
  }

  isOp(o, k = 0) {
    const t = this.peekAt(k);
    return t.t === 'op' && t.v === o;
  }

  eatKw(w) {
    if (this.isKw(w)) {
      this.p++;
      return true;
    }
    return false;
  }

  eatOp(o) {
    if (this.isOp(o)) {
      this.p++;
      return true;
    }
    return false;
  }

  fail() {
    const t = this.cur;
    const near = t.t === 'eof' ? 'end of input' : JSON.stringify(String(t.v));
    throw new Error(`syntax error near ${near}`);
  }

  expectKw(w) {
    if (!this.eatKw(w)) this.fail();
  }

  expectOp(o) {
    if (!this.eatOp(o)) this.fail();
  }

  ident() {
    const t = this.cur;
    if (t.t === 'id' || t.t === 'str') {
      this.p++;
      return t.v;
    }
    this.fail();
  }

  parseStatement() {
    const cores = [this.parseCore()];
    const ops = [];
    while (this.isKw('UNION')) {
      this.p++;
      ops.push(this.eatKw('ALL') ? 'UNION ALL' : 'UNION');
      cores.push(this.parseCore());
    }
    const order = [];
    if (this.eatKw('ORDER')) {
      this.expectKw('BY');
      do {
        const e = this.parseExpr();
        let desc = false;
        if (this.eatKw('DESC')) desc = true;
        else this.eatKw('ASC');
        const pos = e.k === 'lit' && e.intTok ? e.v : null;
        order.push({ e, pos, desc });
      } while (this.eatOp(','));
    }
    let limit = null;
    let offset = null;
    if (this.eatKw('LIMIT')) {
      limit = this.parseExpr();
      if (this.eatOp(',')) {
        offset = limit;
        limit = this.parseExpr();
      } else if (this.eatKw('OFFSET')) {
        offset = this.parseExpr();
      }
    }
    this.eatOp(';');
    if (this.cur.t !== 'eof') this.fail();
    return { cores, ops, order, limit, offset };
  }

  parseCore() {
    this.expectKw('SELECT');
    let distinct = false;
    if (this.eatKw('DISTINCT')) distinct = true;
    else this.eatKw('ALL');
    const items = [];
    do {
      items.push(this.parseItem());
    } while (this.eatOp(','));
    let from = [];
    if (this.eatKw('FROM')) from = this.parseFrom();
    let where = null;
    if (this.eatKw('WHERE')) where = this.parseExpr();
    const groupBy = [];
    if (this.eatKw('GROUP')) {
      this.expectKw('BY');
      do {
        groupBy.push(this.parseExpr());
      } while (this.eatOp(','));
    }
    let having = null;
    if (this.eatKw('HAVING')) having = this.parseExpr();
    return { distinct, items, from, where, groupBy, having };
  }

  parseItem() {
    if (this.eatOp('*')) return { star: true, table: null };
    if (this.cur.t === 'id' && this.isOp('.', 1) && this.isOp('*', 2)) {
      const table = this.cur.v;
      this.p += 3;
      return { star: true, table };
    }
    const e = this.parseExpr();
    let alias = null;
    if (this.eatKw('AS')) alias = this.ident();
    else if (this.cur.t === 'id' || this.cur.t === 'str') alias = this.ident();
    return { e, alias };
  }

  parseTableRef() {
    if (this.cur.t !== 'id') this.fail();
    const table = this.cur.v;
    this.p++;
    let alias = null;
    if (this.eatKw('AS')) alias = this.ident();
    else if (this.cur.t === 'id') alias = this.ident();
    return { table, alias };
  }

  parseFrom() {
    const from = [{ ...this.parseTableRef(), kind: 'first', on: null }];
    for (;;) {
      if (this.eatOp(',')) {
        from.push({ ...this.parseTableRef(), kind: 'cross', on: null });
        continue;
      }
      if (this.isKw('JOIN') || this.isKw('INNER') || this.isKw('LEFT') || this.isKw('CROSS')) {
        let kind = 'inner';
        if (this.eatKw('LEFT')) {
          kind = 'left';
          this.eatKw('OUTER');
        } else if (this.eatKw('CROSS')) {
          kind = 'cross';
        } else {
          this.eatKw('INNER');
        }
        this.expectKw('JOIN');
        const ref = this.parseTableRef();
        const on = this.eatKw('ON') ? this.parseExpr() : null;
        from.push({ ...ref, kind, on });
        continue;
      }
      break;
    }
    return from;
  }

  // Precedência (da mais fraca para a mais forte): OR, AND, NOT, = IS IN LIKE BETWEEN,
  // < <= > >=, & | << >>, + -, * / %, ||, unários.
  parseExpr() {
    let l = this.parseAnd();
    while (this.eatKw('OR')) l = { k: 'or', l, r: this.parseAnd() };
    return l;
  }

  parseAnd() {
    let l = this.parseNot();
    while (this.eatKw('AND')) l = { k: 'and', l, r: this.parseNot() };
    return l;
  }

  parseNot() {
    if (this.eatKw('NOT')) return { k: 'not', e: this.parseNot() };
    return this.parseEq();
  }

  parseEq() {
    let l = this.parseRel();
    for (;;) {
      if (this.eatOp('=') || this.eatOp('==')) {
        l = { k: 'bin', op: '=', l, r: this.parseRel() };
      } else if (this.eatOp('!=') || this.eatOp('<>')) {
        l = { k: 'bin', op: '!=', l, r: this.parseRel() };
      } else if (this.eatKw('IS')) {
        const neg = this.eatKw('NOT');
        l = { k: 'bin', op: neg ? 'IS NOT' : 'IS', l, r: this.parseRel() };
      } else {
        let neg = false;
        if (this.isKw('NOT') && (this.isKw('IN', 1) || this.isKw('LIKE', 1) || this.isKw('BETWEEN', 1))) {
          this.p++;
          neg = true;
        }
        if (this.eatKw('IN')) {
          this.expectOp('(');
          const list = [];
          if (!this.isOp(')')) {
            do {
              list.push(this.parseExpr());
            } while (this.eatOp(','));
          }
          this.expectOp(')');
          l = { k: 'in', e: l, list, neg };
        } else if (this.eatKw('LIKE')) {
          l = { k: 'like', e: l, p: this.parseRel(), neg };
        } else if (this.eatKw('BETWEEN')) {
          const lo = this.parseRel();
          this.expectKw('AND');
          const hi = this.parseRel();
          l = { k: 'between', e: l, lo, hi, neg };
        } else {
          if (neg) this.fail();
          return l;
        }
      }
    }
  }

  parseRel() {
    let l = this.parseBit();
    for (;;) {
      const t = this.cur;
      if (t.t === 'op' && (t.v === '<' || t.v === '<=' || t.v === '>' || t.v === '>=')) {
        this.p++;
        l = { k: 'bin', op: t.v, l, r: this.parseBit() };
      } else {
        return l;
      }
    }
  }

  parseBit() {
    let l = this.parseAdd();
    for (;;) {
      const t = this.cur;
      if (t.t === 'op' && (t.v === '&' || t.v === '|' || t.v === '<<' || t.v === '>>')) {
        this.p++;
        l = { k: 'bin', op: t.v, l, r: this.parseAdd() };
      } else {
        return l;
      }
    }
  }

  parseAdd() {
    let l = this.parseMul();
    for (;;) {
      const t = this.cur;
      if (t.t === 'op' && (t.v === '+' || t.v === '-')) {
        this.p++;
        l = { k: 'bin', op: t.v, l, r: this.parseMul() };
      } else {
        return l;
      }
    }
  }

  parseMul() {
    let l = this.parseConcat();
    for (;;) {
      const t = this.cur;
      if (t.t === 'op' && (t.v === '*' || t.v === '/' || t.v === '%')) {
        this.p++;
        l = { k: 'bin', op: t.v, l, r: this.parseConcat() };
      } else {
        return l;
      }
    }
  }

  parseConcat() {
    let l = this.parseUnary();
    while (this.eatOp('||')) l = { k: 'bin', op: '||', l, r: this.parseUnary() };
    return l;
  }

  parseUnary() {
    const t = this.cur;
    if (t.t === 'op' && (t.v === '-' || t.v === '+' || t.v === '~')) {
      this.p++;
      return { k: 'un', op: t.v, e: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  parsePrimary() {
    const t = this.cur;
    if (t.t === 'num') {
      this.p++;
      return { k: 'lit', v: t.v, intTok: t.isInt };
    }
    if (t.t === 'str') {
      this.p++;
      return { k: 'lit', v: t.v };
    }
    if (t.t === 'kw') {
      if (t.v === 'NULL') { this.p++; return { k: 'lit', v: null }; }
      if (t.v === 'TRUE') { this.p++; return { k: 'lit', v: 1 }; }
      if (t.v === 'FALSE') { this.p++; return { k: 'lit', v: 0 }; }
      if (t.v === 'CASE') { this.p++; return this.parseCase(); }
      this.fail();
    }
    if (t.t === 'op' && t.v === '(') {
      this.p++;
      const e = this.parseExpr();
      this.expectOp(')');
      return e;
    }
    if (t.t === 'id') {
      this.p++;
      if (this.eatOp('(')) {
        const name = t.v.toLowerCase();
        if (this.eatOp('*')) {
          this.expectOp(')');
          return { k: 'fn', name, args: [], distinct: false, star: true };
        }
        const distinct = this.eatKw('DISTINCT');
        const args = [];
        if (!this.isOp(')')) {
          do {
            args.push(this.parseExpr());
          } while (this.eatOp(','));
        }
        this.expectOp(')');
        return { k: 'fn', name, args, distinct, star: false };
      }
      if (this.eatOp('.')) {
        const col = this.cur;
        if (col.t !== 'id') this.fail();
        this.p++;
        return { k: 'col', t: t.v, n: col.v };
      }
      return { k: 'col', t: null, n: t.v };
    }
    this.fail();
  }

  parseCase() {
    let base = null;
    if (!this.isKw('WHEN')) base = this.parseExpr();
    const whens = [];
    while (this.eatKw('WHEN')) {
      const c = this.parseExpr();
      this.expectKw('THEN');
      whens.push([c, this.parseExpr()]);
    }
    if (whens.length === 0) this.fail();
    const els = this.eatKw('ELSE') ? this.parseExpr() : null;
    this.expectKw('END');
    return { k: 'case', base, whens, els };
  }
}

// ---------------------------------------------------------------- execução

// Monta FROM/JOIN. Devolve escopo (fontes com deslocamentos), linhas e largura.
function buildFrom(core, T) {
  if (core.from.length === 0) return { sc: [], rows: [[]], width: 0 };
  let sc = [];
  let rows = null;
  let width = 0;
  for (const f of core.from) {
    const t = T.get(f.table.toLowerCase());
    if (!t) throw new Error(`no such table: ${f.table}`);
    const src = {
      name: (f.alias ?? f.table).toLowerCase(),
      cols: t.columns.map((c) => String(c).toLowerCase()),
      offset: width,
    };
    width += t.columns.length;
    sc = [...sc, src];
    if (rows === null) {
      rows = t.rows;
      continue;
    }
    const on = f.on;
    if (on) chk(on, sc, true);
    const nulls = new Array(t.columns.length).fill(null);
    const out = [];
    for (const l of rows) {
      let matched = false;
      for (const r of t.rows) {
        const comb = l.concat(r);
        if (on === null || tv(ev(on, { row: comb, grp: null, cache: null })) === 1) {
          out.push(comb);
          matched = true;
        }
      }
      if (!matched && f.kind === 'left') out.push(l.concat(nulls));
    }
    rows = out;
  }
  return { sc, rows, width };
}

// Executa um SELECT simples. Devolve { names, rows: [{o, keys}], desc }.
function runCore(core, T, order) {
  const { sc, rows: allRows, width } = buildFrom(core, T);

  const proj = [];
  for (const it of core.items) {
    if (it.star) {
      if (sc.length === 0) throw new Error('no tables specified');
      const srcs = it.table === null ? sc : sc.filter((s) => s.name === it.table.toLowerCase());
      if (srcs.length === 0) throw new Error(`no such table: ${it.table}`);
      for (const s of srcs) {
        s.cols.forEach((c, i) => proj.push({ e: { k: 'col', slot: s.offset + i }, name: c, alias: null }));
      }
    } else {
      chk(it.e, sc, false);
      const name = it.alias ?? (it.e.k === 'col' ? it.e.n : '');
      proj.push({ e: it.e, name, alias: it.alias });
    }
  }

  const aliasIdx = new Map();
  proj.forEach((p, i) => {
    if (p.alias !== null && !aliasIdx.has(p.alias.toLowerCase())) aliasIdx.set(p.alias.toLowerCase(), i);
  });

  let rows = allRows;
  if (core.where) {
    chk(core.where, sc, true);
    const w = core.where;
    rows = rows.filter((r) => tv(ev(w, { row: r, grp: null, cache: null })) === 1);
  }
  if (core.having) chk(core.having, sc, false);

  const terms = order.map((t) => {
    if (t.pos !== null) {
      if (t.pos < 1 || t.pos > proj.length) throw new Error('ORDER BY term out of range');
      return { idx: t.pos - 1, desc: t.desc };
    }
    if (t.e.k === 'col' && t.e.t === null && aliasIdx.has(t.e.n.toLowerCase())) {
      return { idx: aliasIdx.get(t.e.n.toLowerCase()), desc: t.desc };
    }
    chk(t.e, sc, false);
    return { e: t.e, desc: t.desc };
  });

  const gterms = core.groupBy.map((g) => {
    if (g.k === 'lit' && g.intTok) {
      const p = proj[g.v - 1];
      if (!p) throw new Error('GROUP BY term out of range');
      return p.e;
    }
    if (g.k === 'col' && g.t === null && tryResolve(sc, null, g.n) < 0 && aliasIdx.has(g.n.toLowerCase())) {
      return proj[aliasIdx.get(g.n.toLowerCase())].e;
    }
    chk(g, sc, true);
    return g;
  });

  const aggregated = gterms.length > 0 || core.having !== null ||
    proj.some((p) => hasAgg(p.e)) || terms.some((t) => t.e !== undefined && hasAgg(t.e));

  let groups;
  if (aggregated) {
    if (gterms.length === 0) {
      groups = [{ row: rows.length ? rows[rows.length - 1] : nullRow(width), rows }];
    } else {
      const map = new Map();
      for (const r of rows) {
        const env = { row: r, grp: null, cache: null };
        const kv = gterms.map((g) => ev(g, env));
        const k = keyArr(kv);
        let g = map.get(k);
        if (!g) {
          g = { kv, rows: [] };
          map.set(k, g);
        }
        g.rows.push(r);
      }
      groups = [...map.values()].sort((a, b) => cmpArr(a.kv, b.kv));
      for (const g of groups) g.row = g.rows[g.rows.length - 1];
    }
  } else {
    groups = rows.map((r) => ({ row: r, rows: null }));
  }

  const out = [];
  for (const g of groups) {
    const env = { row: g.row, grp: aggregated ? g.rows : null, cache: aggregated ? new Map() : null };
    if (core.having !== null && tv(ev(core.having, env)) !== 1) continue;
    const o = proj.map((p) => ev(p.e, env));
    const keys = terms.map((t) => (t.idx !== undefined ? o[t.idx] : ev(t.e, env)));
    out.push({ o, keys });
  }
  return { names: proj.map((p) => p.name), rows: out, desc: terms.map((t) => t.desc) };
}

function sortRows(list, desc) {
  list.sort((x, y) => {
    for (let i = 0; i < desc.length; i++) {
      const c = cmp(x.keys[i], y.keys[i]);
      if (c !== 0) return desc[i] ? -c : c;
    }
    return 0;
  });
  return list;
}

function constInt(e) {
  chk(e, [], true);
  const v = ev(e, { row: [], grp: null, cache: null });
  if (v === null) return null;
  return Math.trunc(numOf(toNumeric(v)));
}

export function query(tables, sql) {
  const T = new Map();
  for (const [name, t] of Object.entries(tables)) T.set(name.toLowerCase(), t);

  const stmt = new Parser(tokenize(sql)).parseStatement();
  let list;

  if (stmt.cores.length === 1) {
    const core = stmt.cores[0];
    const res = runCore(core, T, stmt.order);
    list = res.rows;
    if (core.distinct) list = uniq(list, (x) => keyArr(x.o));
    if (res.desc.length) sortRows(list, res.desc);
  } else {
    let names = null;
    let acc = null;
    stmt.cores.forEach((core, i) => {
      const res = runCore(core, T, []);
      if (i === 0) names = res.names;
      else if (res.names.length !== names.length) {
        throw new Error('SELECTs to the left and right of UNION do not have the same number of result columns');
      }
      let part = res.rows;
      if (core.distinct) part = uniq(part, (x) => keyArr(x.o));
      if (i === 0) {
        acc = part;
      } else if (stmt.ops[i - 1] === 'UNION') {
        acc = uniq(acc.concat(part), (x) => keyArr(x.o));
        acc.sort((a, b) => cmpArr(a.o, b.o)); // UNION devolve em ordem, como no SQLite
      } else {
        acc = acc.concat(part);
      }
    });
    list = acc;
    if (stmt.order.length) {
      const terms = stmt.order.map((t) => {
        let idx = -1;
        if (t.pos !== null) {
          if (t.pos < 1 || t.pos > names.length) throw new Error('ORDER BY term out of range');
          idx = t.pos - 1;
        } else if (t.e.k === 'col' && t.e.t === null) {
          idx = names.findIndex((nm) => nm.toLowerCase() === t.e.n.toLowerCase());
        }
        if (idx < 0) throw new Error('1st ORDER BY term does not match any column in the result set');
        return { idx, desc: t.desc };
      });
      for (const x of list) x.keys = terms.map((t) => x.o[t.idx]);
      sortRows(list, terms.map((t) => t.desc));
    }
  }

  const lim = stmt.limit ? constInt(stmt.limit) : null;
  const off = stmt.offset ? constInt(stmt.offset) : null;
  const start = Math.max(0, off ?? 0);
  const rows = lim === null || lim < 0 ? list.slice(start) : list.slice(start, start + lim);
  return rows.map((x) => x.o.map(unwrap));
}
