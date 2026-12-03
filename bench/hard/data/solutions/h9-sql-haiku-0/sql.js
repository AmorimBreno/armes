// Mini motor SQL com semântica do SQLite. Sem dependências.
//
// Representação interna dos valores:
//   null            -> NULL
//   number (inteiro)-> INTEGER (Number.isInteger)
//   Real            -> REAL (wrapper, preserva o tipo mesmo com valor inteiro)
//   string          -> TEXT
// Entrada: número não inteiro vira Real; inteiro vira INTEGER.
// Saída: Real vira número JS.

class Real {
  constructor(v) {
    this.v = v;
  }
}

const fail = (msg) => {
  throw new Error(msg);
};

const RESERVED = new Set([
  'select', 'from', 'where', 'group', 'having', 'order', 'limit', 'offset', 'union', 'all',
  'join', 'inner', 'left', 'outer', 'cross', 'on', 'as', 'and', 'or', 'not', 'in', 'is',
  'like', 'between', 'null', 'case', 'when', 'then', 'else', 'end', 'distinct', 'asc',
  'desc', 'by', 'true', 'false',
]);

const AGG_NAMES = new Set(['count', 'sum', 'avg', 'min', 'max']);
const EOF = { t: 'eof', v: '' };

// ---------- utilidades de texto / valor ----------

function lowerAscii(s) {
  return s.replace(/[A-Z]+/g, (m) => m.toLowerCase());
}

function upperAscii(s) {
  return s.replace(/[a-z]+/g, (m) => m.toUpperCase());
}

function numVal(v) {
  return v instanceof Real ? v.v : v;
}

function fmtReal(x) {
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0';
  const [mant, ex] = x.toExponential(14).split('e');
  const exp = parseInt(ex, 10);
  if (exp < -4 || exp >= 15) {
    let m = mant.includes('.') ? mant.replace(/0+$/, '').replace(/\.$/, '') : mant;
    if (!m.includes('.')) m += '.0';
    const a = Math.abs(exp);
    return `${m}e${exp < 0 ? '-' : '+'}${a < 10 ? '0' : ''}${a}`;
  }
  let s = x.toFixed(Math.max(0, 14 - exp));
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (!s.includes('.')) s += '.0';
  return s;
}

function toText(v) {
  if (typeof v === 'string') return v;
  if (v instanceof Real) return fmtReal(v.v);
  return String(v);
}

// Converte texto para número como o SQLite (prefixo numérico; senão 0).
function textToNumber(s) {
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(s);
  if (!m) return 0;
  const t = m[1];
  if (/[.eE]/.test(t)) return new Real(parseFloat(t));
  return parseInt(t, 10) + 0;
}

// Para valores não nulos: retorna número (INTEGER) ou Real.
function toNumber(v) {
  if (typeof v === 'string') return textToNumber(v);
  return v;
}

function toIntN(n) {
  if (typeof n === 'number') return n;
  return Math.trunc(n.v) + 0;
}

function truth(v) {
  if (v === null) return null;
  if (typeof v === 'string') return numVal(textToNumber(v)) !== 0;
  return numVal(v) !== 0;
}

function rank(v) {
  if (v === null) return 0;
  if (typeof v === 'string') return 2;
  return 1;
}

function strCmp(a, b) {
  if (a === b) return 0;
  return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

// Ordem total do SQLite: NULL < números < texto.
function cmp(a, b) {
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 0) return 0;
  if (ra === 1) {
    const x = numVal(a);
    const y = numVal(b);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  return strCmp(a, b);
}

function cmpList(a, b) {
  for (let i = 0; i < a.length; i++) {
    const c = cmp(a[i], b[i]);
    if (c !== 0) return c;
  }
  return 0;
}

// Chave de igualdade para DISTINCT / GROUP BY / UNION (NULLs iguais entre si).
function keyOf(v) {
  if (v === null) return 'n';
  if (typeof v === 'string') return 's' + v;
  return 'd' + String(numVal(v) + 0);
}

function cmpOp(op, a, b) {
  if (a === null || b === null) return null;
  const c = cmp(a, b);
  let r;
  switch (op) {
    case '=': r = c === 0; break;
    case '!=': r = c !== 0; break;
    case '<': r = c < 0; break;
    case '<=': r = c <= 0; break;
    case '>': r = c > 0; break;
    default: r = c >= 0; break;
  }
  return r ? 1 : 0;
}

function isEq(a, b) {
  if (a === null || b === null) return a === b ? 1 : 0;
  return cmp(a, b) === 0 ? 1 : 0;
}

function and3(a, b) {
  if (a === 0 || b === 0) return 0;
  if (a === null || b === null) return null;
  return 1;
}

function arith(op, a, b) {
  if (a === null || b === null) return null;
  const x = toNumber(a);
  const y = toNumber(b);
  const bothInt = typeof x === 'number' && typeof y === 'number';
  switch (op) {
    case '+':
      return bothInt ? x + y + 0 : new Real(numVal(x) + numVal(y));
    case '-':
      return bothInt ? x - y + 0 : new Real(numVal(x) - numVal(y));
    case '*':
      return bothInt ? x * y + 0 : new Real(numVal(x) * numVal(y));
    case '/': {
      if (bothInt) {
        if (y === 0) return null;
        return Math.trunc(x / y) + 0;
      }
      const d = numVal(y);
      if (d === 0) return null;
      return new Real(numVal(x) / d);
    }
    default: {
      // '%': só inteiros (reais são truncados, como no SQLite)
      const p = toIntN(x);
      const q = toIntN(y);
      if (q === 0) return null;
      return (p % q) + 0;
    }
  }
}

function neg(v) {
  if (v === null) return null;
  const x = toNumber(v);
  if (typeof x === 'number') return -x + 0;
  return new Real(-x.v);
}

function likeMatch(pat, str) {
  const p = Array.from(pat, lowerAscii);
  const s = Array.from(str, lowerAscii);
  let i = 0;
  let j = 0;
  let star = -1;
  let mark = 0;
  while (j < s.length) {
    if (i < p.length && p[i] === '%') {
      star = i++;
      mark = j;
    } else if (i < p.length && (p[i] === '_' || p[i] === s[j])) {
      i++;
      j++;
    } else if (star >= 0) {
      i = star + 1;
      j = ++mark;
    } else {
      return false;
    }
  }
  while (i < p.length && p[i] === '%') i++;
  return i === p.length;
}

function substrFn(args) {
  const [sv, iv, nv] = args;
  if (sv === null || iv === null || (args.length > 2 && nv === null)) return null;
  const chars = Array.from(toText(sv));
  const len = chars.length;
  let p1 = toIntN(toNumber(iv));
  let p2;
  let negP2 = false;
  if (args.length > 2) {
    p2 = toIntN(toNumber(nv));
    if (p2 < 0) {
      p2 = -p2;
      negP2 = true;
    }
  } else {
    p2 = Number.MAX_SAFE_INTEGER;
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
  return chars.slice(p1, p1 + p2).join('');
}

const SCALARS = {
  coalesce: (a) => {
    for (const v of a) if (v !== null) return v;
    return null;
  },
  ifnull: ([a, b]) => (a === null ? b : a),
  nullif: ([a, b]) => {
    if (a === null) return null;
    if (b !== null && cmp(a, b) === 0) return null;
    return a;
  },
  abs: ([v]) => {
    if (v === null) return null;
    // Texto que não é número inteiro/real completo vira REAL (como no SQLite).
    if (typeof v === 'string' && !/^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?\s*$/.test(v)) {
      return new Real(Math.abs(numVal(textToNumber(v))));
    }
    const x = toNumber(v);
    return typeof x === 'number' ? Math.abs(x) + 0 : new Real(Math.abs(x.v));
  },
  length: ([v]) => (v === null ? null : Array.from(toText(v)).length),
  upper: ([v]) => (v === null ? null : upperAscii(toText(v))),
  lower: ([v]) => (v === null ? null : lowerAscii(toText(v))),
  substr: substrFn,
  substring: substrFn,
  min: (a) => {
    if (a.some((v) => v === null)) return null;
    let b = a[0];
    for (const v of a) if (cmp(v, b) < 0) b = v;
    return b;
  },
  max: (a) => {
    if (a.some((v) => v === null)) return null;
    let b = a[0];
    for (const v of a) if (cmp(v, b) > 0) b = v;
    return b;
  },
};

// ---------- tokenizador ----------

function tokenize(src) {
  const toks = [];
  const n = src.length;
  let i = 0;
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
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      if (e < 0) fail('erro de sintaxe: comentário não fechado');
      i = e + 2;
      continue;
    }
    if (c === "'") {
      let s = '';
      i++;
      for (;;) {
        if (i >= n) fail('erro de sintaxe: string não fechada');
        if (src[i] === "'") {
          if (src[i + 1] === "'") {
            s += "'";
            i += 2;
            continue;
          }
          i++;
          break;
        }
        s += src[i++];
      }
      toks.push({ t: 'str', v: s });
      continue;
    }
    if (c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c;
      let s = '';
      i++;
      for (;;) {
        if (i >= n) fail('erro de sintaxe: identificador não fechado');
        if (src[i] === close) {
          if (close !== ']' && src[i + 1] === close) {
            s += close;
            i += 2;
            continue;
          }
          i++;
          break;
        }
        s += src[i++];
      }
      toks.push({ t: 'id', v: lowerAscii(s), q: true });
      continue;
    }
    if ((c >= '0' && c <= '9') || (c === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      const re = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
      re.lastIndex = i;
      const text = re.exec(src)[0];
      i += text.length;
      if (/[.eE]/.test(text)) toks.push({ t: 'num', v: new Real(parseFloat(text)) });
      else toks.push({ t: 'num', v: parseInt(text, 10) });
      continue;
    }
    if (/[A-Za-z_\u0080-￿]/.test(c)) {
      const re = /[A-Za-z0-9_$\u0080-￿]*/y;
      re.lastIndex = i + 1;
      const rest = re.exec(src)[0];
      const word = src.slice(i, i + 1 + rest.length);
      i += word.length;
      toks.push({ t: 'id', v: lowerAscii(word), q: false });
      continue;
    }
    const two = src.substr(i, 2);
    if (['||', '<=', '>=', '<>', '!=', '=='].includes(two)) {
      toks.push({ t: 'op', v: two });
      i += 2;
      continue;
    }
    if ('(),.*+-/%=<>;'.includes(c)) {
      toks.push({ t: 'op', v: c });
      i++;
      continue;
    }
    fail(`erro de sintaxe perto de '${c}'`);
  }
  return toks;
}

// ---------- parser (descida recursiva) ----------

function isPlainIdent(t) {
  return t.t === 'id' && (t.q || !RESERVED.has(t.v));
}

class Parser {
  constructor(toks) {
    this.toks = toks;
    this.p = 0;
  }

  peek(o = 0) {
    return this.toks[this.p + o] || EOF;
  }

  next() {
    const t = this.peek();
    this.p++;
    return t;
  }

  isKw(w, o = 0) {
    const t = this.peek(o);
    return t.t === 'id' && !t.q && t.v === w;
  }

  acceptKw(w) {
    if (this.isKw(w)) {
      this.p++;
      return true;
    }
    return false;
  }

  expectKw(w) {
    if (!this.acceptKw(w)) fail(`erro de sintaxe: esperado ${w.toUpperCase()}`);
  }

  isOp(o, k = 0) {
    const t = this.peek(k);
    return t.t === 'op' && t.v === o;
  }

  acceptOp(o) {
    if (this.isOp(o)) {
      this.p++;
      return true;
    }
    return false;
  }

  expectOp(o) {
    if (!this.acceptOp(o)) fail(`erro de sintaxe: esperado '${o}'`);
  }

  ident() {
    const t = this.peek();
    if (!isPlainIdent(t)) fail('erro de sintaxe: identificador esperado');
    this.p++;
    return t.v;
  }

  parseStatement() {
    const parts = [{ op: null, core: this.parseCore() }];
    while (this.acceptKw('union')) {
      const all = this.acceptKw('all');
      parts.push({ op: all ? 'UNION ALL' : 'UNION', core: this.parseCore() });
    }
    let order = [];
    if (this.acceptKw('order')) {
      this.expectKw('by');
      order = this.parseOrderList();
    }
    let limit = null;
    if (this.acceptKw('limit')) {
      const first = this.parseExpr();
      let cnt = first;
      let off = null;
      if (this.acceptKw('offset')) off = this.parseExpr();
      else if (this.acceptOp(',')) {
        off = first;
        cnt = this.parseExpr();
      }
      limit = { cnt, off };
    }
    this.acceptOp(';');
    if (this.peek().t !== 'eof') fail(`erro de sintaxe perto de '${this.peek().v}'`);
    return { parts, order, limit };
  }

  parseCore() {
    this.expectKw('select');
    let distinct = false;
    if (this.acceptKw('distinct')) distinct = true;
    else this.acceptKw('all');
    const items = [];
    do {
      items.push(this.parseItem());
    } while (this.acceptOp(','));
    const from = this.acceptKw('from') ? this.parseFrom() : null;
    const where = this.acceptKw('where') ? this.parseExpr() : null;
    let group = null;
    if (this.acceptKw('group')) {
      this.expectKw('by');
      group = [];
      do {
        group.push(this.parseExpr());
      } while (this.acceptOp(','));
    }
    const having = this.acceptKw('having') ? this.parseExpr() : null;
    return { distinct, items, from, where, group, having };
  }

  parseItem() {
    if (this.acceptOp('*')) return { k: 'star', q: null };
    if (this.peek().t === 'id' && this.isOp('.', 1) && this.isOp('*', 2)) {
      const q = this.peek().v;
      this.p += 3;
      return { k: 'star', q };
    }
    const e = this.parseExpr();
    let alias = null;
    if (this.acceptKw('as')) {
      const t = this.next();
      if (t.t === 'str' || isPlainIdent(t)) alias = t.v;
      else fail('erro de sintaxe: alias esperado');
    } else if (isPlainIdent(this.peek())) {
      alias = this.next().v;
    }
    return { k: 'item', e, alias };
  }

  parseTableRef() {
    const name = this.ident();
    let alias = name;
    if (this.acceptKw('as')) alias = this.ident();
    else if (isPlainIdent(this.peek())) alias = this.ident();
    return { table: name, alias };
  }

  parseFrom() {
    const items = [{ ref: this.parseTableRef(), join: null, on: null }];
    for (;;) {
      if (this.acceptOp(',')) {
        items.push({ ref: this.parseTableRef(), join: 'INNER', on: null });
        continue;
      }
      let join;
      if (this.acceptKw('cross')) {
        this.expectKw('join');
        join = 'INNER';
      } else if (this.acceptKw('inner')) {
        this.expectKw('join');
        join = 'INNER';
      } else if (this.acceptKw('left')) {
        this.acceptKw('outer');
        this.expectKw('join');
        join = 'LEFT';
      } else if (this.acceptKw('join')) {
        join = 'INNER';
      } else {
        break;
      }
      const ref = this.parseTableRef();
      const on = this.acceptKw('on') ? this.parseExpr() : null;
      items.push({ ref, join, on });
    }
    return items;
  }

  parseOrderList() {
    const terms = [];
    do {
      const e = this.parseExpr();
      let desc = false;
      if (this.acceptKw('desc')) desc = true;
      else this.acceptKw('asc');
      terms.push({ e, desc });
    } while (this.acceptOp(','));
    return terms;
  }

  parseExpr() {
    let l = this.parseAnd();
    while (this.acceptKw('or')) l = { k: 'bin', op: 'OR', l, r: this.parseAnd() };
    return l;
  }

  parseAnd() {
    let l = this.parseNot();
    while (this.acceptKw('and')) l = { k: 'bin', op: 'AND', l, r: this.parseNot() };
    return l;
  }

  parseNot() {
    if (this.acceptKw('not')) return { k: 'un', op: 'NOT', e: this.parseNot() };
    return this.parseCmp();
  }

  parseCmp() {
    let l = this.parseRel();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && ['=', '==', '!=', '<>'].includes(t.v)) {
        this.p++;
        const op = t.v === '==' ? '=' : t.v === '<>' ? '!=' : t.v;
        l = { k: 'bin', op, l, r: this.parseRel() };
        continue;
      }
      if (this.acceptKw('is')) {
        const neg = this.acceptKw('not');
        l = { k: 'bin', op: neg ? 'ISNOT' : 'IS', l, r: this.parseRel() };
        continue;
      }
      let neg = false;
      if (this.isKw('not') && (this.isKw('in', 1) || this.isKw('like', 1) || this.isKw('between', 1))) {
        this.p++;
        neg = true;
      }
      if (this.acceptKw('in')) {
        this.expectOp('(');
        const list = [];
        if (!this.isOp(')')) {
          do {
            list.push(this.parseExpr());
          } while (this.acceptOp(','));
        }
        this.expectOp(')');
        l = { k: 'in', neg, l, list };
        continue;
      }
      if (this.acceptKw('like')) {
        l = { k: 'like', neg, l, r: this.parseRel() };
        continue;
      }
      if (this.acceptKw('between')) {
        const lo = this.parseRel();
        this.expectKw('and');
        const hi = this.parseRel();
        l = { k: 'between', neg, e: l, lo, hi };
        continue;
      }
      break;
    }
    return l;
  }

  parseRel() {
    let l = this.parseAdd();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && ['<', '<=', '>', '>='].includes(t.v)) {
        this.p++;
        l = { k: 'bin', op: t.v, l, r: this.parseAdd() };
      } else break;
    }
    return l;
  }

  parseAdd() {
    let l = this.parseMul();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '+' || t.v === '-')) {
        this.p++;
        l = { k: 'bin', op: t.v, l, r: this.parseMul() };
      } else break;
    }
    return l;
  }

  parseMul() {
    let l = this.parseCat();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '*' || t.v === '/' || t.v === '%')) {
        this.p++;
        l = { k: 'bin', op: t.v, l, r: this.parseCat() };
      } else break;
    }
    return l;
  }

  parseCat() {
    let l = this.parseUnary();
    while (this.acceptOp('||')) l = { k: 'bin', op: '||', l, r: this.parseUnary() };
    return l;
  }

  parseUnary() {
    if (this.acceptOp('-')) return { k: 'un', op: '-', e: this.parseUnary() };
    if (this.acceptOp('+')) return { k: 'un', op: '+', e: this.parseUnary() };
    return this.parsePrimary();
  }

  parsePrimary() {
    const t = this.peek();
    if (t.t === 'num' || t.t === 'str') {
      this.p++;
      return { k: 'lit', v: t.v };
    }
    if (t.t === 'op' && t.v === '(') {
      this.p++;
      const e = this.parseExpr();
      this.expectOp(')');
      return e;
    }
    if (t.t === 'id') {
      if (!t.q) {
        if (t.v === 'null') {
          this.p++;
          return { k: 'lit', v: null };
        }
        if (t.v === 'true' || t.v === 'false') {
          this.p++;
          return { k: 'lit', v: t.v === 'true' ? 1 : 0 };
        }
        if (t.v === 'case') return this.parseCase();
        if (RESERVED.has(t.v)) fail(`erro de sintaxe perto de '${t.v}'`);
      }
      this.p++;
      if (this.acceptOp('(')) {
        const args = [];
        let star = false;
        let distinct = false;
        if (this.acceptOp('*')) star = true;
        else if (!this.isOp(')')) {
          distinct = this.acceptKw('distinct');
          do {
            args.push(this.parseExpr());
          } while (this.acceptOp(','));
        }
        this.expectOp(')');
        return { k: 'call', name: t.v, args, star, distinct };
      }
      if (this.acceptOp('.')) {
        const n = this.ident();
        return { k: 'col', q: t.v, n };
      }
      return { k: 'col', q: null, n: t.v };
    }
    fail(t.t === 'eof' ? 'erro de sintaxe: fim inesperado' : `erro de sintaxe perto de '${t.v}'`);
  }

  parseCase() {
    this.p++; // CASE
    const base = this.isKw('when') ? null : this.parseExpr();
    const whens = [];
    while (this.acceptKw('when')) {
      const c = this.parseExpr();
      this.expectKw('then');
      whens.push([c, this.parseExpr()]);
    }
    if (whens.length === 0) fail('erro de sintaxe: CASE sem WHEN');
    const els = this.acceptKw('else') ? this.parseExpr() : null;
    this.expectKw('end');
    return { k: 'case', base, whens, els };
  }
}

// ---------- compilação de expressões ----------
// Cada expressão vira uma função (ctx) => valor, com ctx = { env, aggs }.
// env: array de linhas (uma por fonte); aggs: valores de agregados do grupo.

function resolveCol(sources, q, n) {
  const found = [];
  for (let si = 0; si < sources.length; si++) {
    const s = sources[si];
    if (q !== null && s.alias !== q) continue;
    const ci = s.idx.get(n);
    if (ci !== undefined) found.push([si, ci]);
  }
  if (found.length === 0) {
    if (q !== null && !sources.some((s) => s.alias === q)) fail(`no such table: ${q}`);
    fail(`no such column: ${q !== null ? q + '.' : ''}${n}`);
  }
  if (found.length > 1) fail(`ambiguous column name: ${n}`);
  const [si, ci] = found[0];
  return (c) => c.env[si][ci];
}

function hasCol(sources, n) {
  return sources.some((s) => s.idx.has(n));
}

function compile(node, sc) {
  switch (node.k) {
    case 'lit': {
      const v = node.v;
      return () => v;
    }
    case 'col':
      return resolveCol(sc.sources, node.q, node.n);
    case 'star':
      return fail('erro de sintaxe: * fora de SELECT');
    case 'un': {
      const f = compile(node.e, sc);
      if (node.op === 'NOT') {
        return (c) => {
          const t = truth(f(c));
          return t === null ? null : t ? 0 : 1;
        };
      }
      if (node.op === '-') return (c) => neg(f(c));
      return f;
    }
    case 'bin':
      return compileBin(node, sc);
    case 'like': {
      const lf = compile(node.l, sc);
      const rf = compile(node.r, sc);
      const ng = node.neg;
      return (c) => {
        const a = lf(c);
        const b = rf(c);
        if (a === null || b === null) return null;
        const r = likeMatch(toText(b), toText(a));
        return r !== ng ? 1 : 0;
      };
    }
    case 'in': {
      const xf = compile(node.l, sc);
      const fs = node.list.map((e) => compile(e, sc));
      const ng = node.neg;
      return (c) => {
        if (fs.length === 0) return ng ? 1 : 0;
        const x = xf(c);
        if (x === null) return null;
        let hasNull = false;
        for (const f of fs) {
          const v = f(c);
          if (v === null) {
            hasNull = true;
            continue;
          }
          if (cmp(x, v) === 0) return ng ? 0 : 1;
        }
        if (hasNull) return null;
        return ng ? 1 : 0;
      };
    }
    case 'between': {
      const ef = compile(node.e, sc);
      const lof = compile(node.lo, sc);
      const hif = compile(node.hi, sc);
      const ng = node.neg;
      return (c) => {
        const x = ef(c);
        const r = and3(cmpOp('>=', x, lof(c)), cmpOp('<=', x, hif(c)));
        if (r === null) return null;
        return ng ? 1 - r : r;
      };
    }
    case 'case': {
      const bf = node.base ? compile(node.base, sc) : null;
      const ws = node.whens.map(([w, r]) => [compile(w, sc), compile(r, sc)]);
      const ef = node.els ? compile(node.els, sc) : null;
      return (c) => {
        if (bf) {
          const b = bf(c);
          for (const [w, r] of ws) {
            const v = w(c);
            if (b !== null && v !== null && cmp(b, v) === 0) return r(c);
          }
        } else {
          for (const [w, r] of ws) if (truth(w(c)) === true) return r(c);
        }
        return ef ? ef(c) : null;
      };
    }
    case 'call':
      return compileCall(node, sc);
    default:
      return fail('erro de sintaxe');
  }
}

function compileBin(node, sc) {
  const op = node.op;
  const lf = compile(node.l, sc);
  const rf = compile(node.r, sc);
  switch (op) {
    case 'AND':
      return (c) => {
        const a = truth(lf(c));
        if (a === false) return 0;
        const b = truth(rf(c));
        if (b === false) return 0;
        return a === null || b === null ? null : 1;
      };
    case 'OR':
      return (c) => {
        const a = truth(lf(c));
        if (a === true) return 1;
        const b = truth(rf(c));
        if (b === true) return 1;
        return a === null || b === null ? null : 0;
      };
    case '=':
    case '!=':
    case '<':
    case '<=':
    case '>':
    case '>=':
      return (c) => cmpOp(op, lf(c), rf(c));
    case 'IS':
      return (c) => isEq(lf(c), rf(c));
    case 'ISNOT':
      return (c) => (isEq(lf(c), rf(c)) ? 0 : 1);
    case '||':
      return (c) => {
        const a = lf(c);
        const b = rf(c);
        return a === null || b === null ? null : toText(a) + toText(b);
      };
    default:
      return (c) => arith(op, lf(c), rf(c));
  }
}

function compileCall(node, sc) {
  const name = node.name;
  const aggregate = AGG_NAMES.has(name) && !((name === 'min' || name === 'max') && node.args.length > 1);
  if (aggregate) {
    if (!sc.aggs) fail(`misuse of aggregate function ${name}()`);
    if (node.star) {
      if (name !== 'count') fail(`wrong number of arguments to function ${name}()`);
    } else if (node.args.length !== 1) {
      fail(`wrong number of arguments to function ${name}()`);
    }
    const arg = node.star ? null : compile(node.args[0], { sources: sc.sources, aggs: null });
    const k = sc.aggs.length;
    sc.aggs.push({ name, star: node.star, distinct: node.distinct, arg });
    return (c) => c.aggs[k];
  }
  const fn = SCALARS[name];
  if (!fn) fail(`no such function: ${name}`);
  const fs = node.args.map((a) => compile(a, sc));
  return (c) => fn(fs.map((f) => f(c)));
}

// ---------- agregados ----------
// Retorna [valor, envRepresentativo]. O env só importa para MIN/MAX (colunas soltas).

function computeAgg(spec, envs) {
  if (spec.star) return [envs.length, undefined];
  let vals = [];
  let reps = [];
  for (const env of envs) {
    const v = spec.arg({ env, aggs: null });
    if (v === null) continue;
    vals.push(v);
    reps.push(env);
  }
  if (spec.distinct) {
    const seen = new Set();
    const nv = [];
    const nr = [];
    vals.forEach((v, i) => {
      const k = keyOf(v);
      if (seen.has(k)) return;
      seen.add(k);
      nv.push(v);
      nr.push(reps[i]);
    });
    vals = nv;
    reps = nr;
  }
  switch (spec.name) {
    case 'count':
      return [vals.length, undefined];
    case 'sum': {
      if (vals.length === 0) return [null, undefined];
      let allInt = true;
      let si = 0;
      let sr = 0;
      for (const v of vals) {
        const x = toNumber(v);
        if (typeof x === 'number') {
          si += x;
          sr += x;
        } else {
          allInt = false;
          sr += x.v;
        }
      }
      return [allInt ? si + 0 : new Real(sr), undefined];
    }
    case 'avg': {
      if (vals.length === 0) return [null, undefined];
      let s = 0;
      for (const v of vals) s += numVal(toNumber(v));
      return [new Real(s / vals.length), undefined];
    }
    default: {
      // min / max
      if (vals.length === 0) return [null, undefined];
      const isMin = spec.name === 'min';
      let bi = 0;
      for (let i = 1; i < vals.length; i++) {
        const c = cmp(vals[i], vals[bi]);
        if (isMin ? c < 0 : c > 0) bi = i;
      }
      return [vals[bi], reps[bi]];
    }
  }
}

// ---------- execução ----------

function normalize(tables) {
  const T = new Map();
  for (const name of Object.keys(tables)) {
    const t = tables[name];
    const cols = t.columns.map((c) => lowerAscii(String(c)));
    const idx = new Map();
    cols.forEach((c, i) => {
      if (!idx.has(c)) idx.set(c, i);
    });
    const rows = t.rows.map((r) =>
      r.map((v) => {
        if (v === undefined || v === null) return null;
        if (typeof v === 'number' && !Number.isInteger(v)) return new Real(v);
        return v;
      }),
    );
    T.set(lowerAscii(name), { cols, idx, rows });
  }
  return T;
}

function getTable(T, name) {
  const t = T.get(name);
  if (!t) fail(`no such table: ${name}`);
  return t;
}

function evalConst(expr) {
  return compile(expr, { sources: [], aggs: null })({ env: [], aggs: null });
}

function applyLimit(rows, limit) {
  if (!limit) return rows;
  const cv = evalConst(limit.cnt);
  const cnt = cv === null ? 0 : toIntN(toNumber(cv));
  const ov = limit.off ? evalConst(limit.off) : 0;
  const off = ov === null ? 0 : toIntN(toNumber(ov));
  const start = Math.max(0, off);
  if (cnt < 0) return rows.slice(start);
  return rows.slice(start, start + cnt);
}

// Executa um SELECT simples (sem UNION). Retorna { names, entries }.
function runCore(core, T, order) {
  const sources = [];
  let envs = [[]];

  if (core.from) {
    for (const it of core.from) {
      const tb = getTable(T, it.ref.table);
      sources.push({ alias: it.ref.alias, cols: tb.cols, idx: tb.idx });
      const onFn = it.on ? compile(it.on, { sources, aggs: null }) : null;
      const nullRow = new Array(tb.cols.length).fill(null);
      const next = [];
      for (const env of envs) {
        let matched = false;
        for (const r of tb.rows) {
          const cand = env.concat([r]);
          if (!onFn || truth(onFn({ env: cand, aggs: null })) === true) {
            next.push(cand);
            matched = true;
          }
        }
        if (it.join === 'LEFT' && !matched) next.push(env.concat([nullRow]));
      }
      envs = next;
    }
  }

  if (core.where) {
    const wf = compile(core.where, { sources, aggs: null });
    envs = envs.filter((env) => truth(wf({ env, aggs: null })) === true);
  }

  const registry = [];
  const rs = { sources, aggs: registry };

  const outFns = [];
  const outNames = [];
  for (const it of core.items) {
    if (it.k === 'star') {
      if (it.q !== null && !sources.some((s) => s.alias === it.q)) fail(`no such table: ${it.q}`);
      sources.forEach((s, si) => {
        if (it.q !== null && it.q !== s.alias) return;
        s.cols.forEach((name, ci) => {
          outFns.push((c) => c.env[si][ci]);
          outNames.push(name);
        });
      });
    } else {
      outFns.push(compile(it.e, rs));
      outNames.push(it.alias !== null ? it.alias : it.e.k === 'col' ? it.e.n : null);
    }
  }

  let groupFns = null;
  if (core.group) {
    groupFns = core.group.map((g) => {
      if (g.k === 'lit' && typeof g.v === 'number') {
        const k = g.v - 1;
        if (k < 0 || k >= outFns.length) fail('GROUP BY term out of range');
        return outFns[k];
      }
      if (g.k === 'col' && g.q === null && !hasCol(sources, g.n) && outNames.includes(g.n)) {
        return outFns[outNames.indexOf(g.n)];
      }
      return compile(g, { sources, aggs: null });
    });
  }

  const havingFn = core.having ? compile(core.having, rs) : null;

  const terms = order.map((t) => {
    const e = t.e;
    if (e.k === 'lit' && typeof e.v === 'number') {
      const k = e.v - 1;
      if (k < 0 || k >= outFns.length) fail('ORDER BY term out of range');
      return { idx: k, fn: null, desc: t.desc };
    }
    if (e.k === 'col' && e.q === null) {
      const k = outNames.indexOf(e.n);
      if (k >= 0) return { idx: k, fn: null, desc: t.desc };
    }
    return { idx: -1, fn: compile(e, rs), desc: t.desc };
  });

  const aggMode = registry.length > 0 || groupFns !== null || havingFn !== null;
  const entries = [];
  const emit = (ctx) => {
    if (havingFn && truth(havingFn(ctx)) !== true) return;
    const out = outFns.map((f) => f(ctx));
    const key = terms.map((t) => (t.fn ? t.fn(ctx) : out[t.idx]));
    entries.push({ out, key });
  };

  if (!aggMode) {
    for (const env of envs) emit({ env, aggs: null });
  } else {
    let groups;
    if (groupFns) {
      const map = new Map();
      for (const env of envs) {
        const ctx = { env, aggs: null };
        const kv = groupFns.map((f) => f(ctx));
        const k = JSON.stringify(kv.map(keyOf));
        let g = map.get(k);
        if (!g) {
          g = { kv, envs: [] };
          map.set(k, g);
        }
        g.envs.push(env);
      }
      groups = [...map.values()].sort((a, b) => cmpList(a.kv, b.kv));
    } else {
      groups = [{ kv: [], envs }];
    }
    const nullEnv = sources.map((s) => new Array(s.cols.length).fill(null));
    for (const g of groups) {
      let rep = g.envs.length ? g.envs[g.envs.length - 1] : nullEnv;
      const aggs = [];
      for (const spec of registry) {
        const [v, e] = computeAgg(spec, g.envs);
        aggs.push(v);
        if (registry.length === 1 && e !== undefined) rep = e;
      }
      emit({ env: rep, aggs });
    }
  }

  let rows = entries;
  if (core.distinct) {
    const seen = new Set();
    rows = entries.filter((e) => {
      const k = JSON.stringify(e.out.map(keyOf));
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  if (terms.length) {
    rows.sort((a, b) => {
      for (let i = 0; i < terms.length; i++) {
        const c = cmp(a.key[i], b.key[i]);
        if (c !== 0) return terms[i].desc ? -c : c;
      }
      return 0;
    });
  }

  return { names: outNames, entries: rows };
}

// UNION (sem ALL): conjunto ordenado, sem duplicatas.
function sortUnique(rows) {
  const seen = new Set();
  const uniq = [];
  for (const r of rows) {
    const k = JSON.stringify(r.map(keyOf));
    if (seen.has(k)) continue;
    seen.add(k);
    uniq.push(r);
  }
  uniq.sort(cmpList);
  return uniq;
}

function fromInternal(v) {
  return v instanceof Real ? v.v + 0 : v;
}

/**
 * Executa um único SELECT sobre `tables` e devolve as linhas (arrays de valores).
 * @param {Object<string, {columns: string[], rows: any[][]}>} tables
 * @param {string} sql
 */
export function query(tables, sql) {
  const T = normalize(tables);
  const ast = new Parser(tokenize(sql)).parseStatement();

  let rows;
  if (ast.parts.length === 1) {
    const r = runCore(ast.parts[0].core, T, ast.order);
    rows = applyLimit(r.entries.map((e) => e.out), ast.limit);
  } else {
    const first = runCore(ast.parts[0].core, T, []);
    const names = first.names;
    let acc = first.entries.map((e) => e.out);
    for (let i = 1; i < ast.parts.length; i++) {
      const part = ast.parts[i];
      const right = runCore(part.core, T, []).entries.map((e) => e.out);
      acc = part.op === 'UNION ALL' ? acc.concat(right) : sortUnique(acc.concat(right));
    }
    if (ast.order.length) {
      const terms = ast.order.map((t) => {
        const e = t.e;
        let idx = -1;
        if (e.k === 'lit' && typeof e.v === 'number') idx = e.v - 1;
        else if (e.k === 'col' && e.q === null) idx = names.indexOf(e.n);
        if (idx < 0 || idx >= names.length) fail('ORDER BY term does not match any column in the result set');
        return { idx, desc: t.desc };
      });
      acc.sort((a, b) => {
        for (const t of terms) {
          const c = cmp(a[t.idx], b[t.idx]);
          if (c !== 0) return t.desc ? -c : c;
        }
        return 0;
      });
    }
    rows = applyLimit(acc, ast.limit);
  }

  return rows.map((r) => r.map(fromInternal));
}
