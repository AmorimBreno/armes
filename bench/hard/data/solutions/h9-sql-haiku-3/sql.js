// Mini motor SQL com semântica do SQLite. Sem dependências.
// Valores internos: null | string | inteiro (number inteiro) | real.
// Reais com valor inteiro (ex.: 3.0) são embrulhados em Real para não se
// confundirem com inteiros em JS.

class Real {
  constructor(v) {
    this.v = v;
  }
}

const isReal = (v) => v instanceof Real || (typeof v === 'number' && !Number.isInteger(v));
const numOf = (v) => (v instanceof Real ? v.v : v);
const mkReal = (x) => (Number.isInteger(x) ? new Real(x) : x);
const mkInt = (x) => (x === 0 ? 0 : x); // evita -0
const outVal = (v) => (v instanceof Real ? v.v : v === 0 ? 0 : v);

function asciiLower(s) {
  return s.replace(/[A-Z]+/g, (m) => m.toLowerCase());
}
function asciiUpper(s) {
  return s.replace(/[a-z]+/g, (m) => m.toUpperCase());
}

const KEYWORDS = new Set([
  'SELECT', 'DISTINCT', 'ALL', 'FROM', 'AS', 'JOIN', 'INNER', 'LEFT', 'OUTER', 'CROSS', 'ON',
  'WHERE', 'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC', 'LIMIT', 'OFFSET', 'UNION',
  'AND', 'OR', 'NOT', 'IS', 'NULL', 'IN', 'LIKE', 'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE',
  'END', 'TRUE', 'FALSE',
]);
const AGGS = new Set(['count', 'sum', 'avg']);
const SCALARS = new Set(['coalesce', 'ifnull', 'nullif', 'abs', 'length', 'upper', 'lower',
  'substr', 'substring', 'min', 'max']);

// ---------- Tokenizador ----------

const NUM_RE = /0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const ID_RE = /[A-Za-z_\u0080-￿][A-Za-z0-9_\u0080-￿]*/y;
const OPS2 = ['||', '<=', '>=', '<>', '!=', '=='];
const OPS1 = '()+-*/%,.;<>=';

function tokenize(src) {
  const toks = [];
  const n = src.length;
  let i = 0;
  for (;;) {
    while (i < n) {
      const c = src[i];
      if (/\s/.test(c)) i++;
      else if (src.startsWith('--', i)) {
        const e = src.indexOf('\n', i);
        i = e < 0 ? n : e + 1;
      } else if (src.startsWith('/*', i)) {
        const e = src.indexOf('*/', i + 2);
        if (e < 0) throw new Error('comentário não terminado');
        i = e + 2;
      } else break;
    }
    if (i >= n) {
      toks.push({ t: 'eof', raw: '' });
      return toks;
    }
    const start = i;
    const c = src[i];
    if (c === "'") {
      let s = '';
      i++;
      for (;;) {
        if (i >= n) throw new Error('string não terminada');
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
      toks.push({ t: 'str', v: s, raw: src.slice(start, i) });
    } else if (c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c;
      let s = '';
      i++;
      for (;;) {
        if (i >= n) throw new Error('identificador não terminado');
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
      toks.push({ t: 'qid', v: asciiLower(s), inner: s, raw: src.slice(start, i) });
    } else if ((c >= '0' && c <= '9') || (c === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      NUM_RE.lastIndex = i;
      const m = NUM_RE.exec(src);
      const s = m[0];
      i += s.length;
      let v;
      if (/^0[xX]/.test(s)) v = mkInt(parseInt(s.slice(2), 16));
      else if (/[.eE]/.test(s)) v = mkReal(Number(s));
      else v = mkInt(Number(s));
      toks.push({ t: 'num', v, raw: s });
    } else {
      ID_RE.lastIndex = i;
      const m = ID_RE.exec(src);
      if (m) {
        const w = m[0];
        i += w.length;
        const up = asciiUpper(w);
        if (KEYWORDS.has(up)) toks.push({ t: 'kw', v: up, raw: w });
        else toks.push({ t: 'id', v: asciiLower(w), inner: w, raw: w });
      } else {
        const two = src.substr(i, 2);
        if (OPS2.includes(two)) {
          toks.push({ t: 'op', v: two, raw: two });
          i += 2;
        } else if (OPS1.includes(c)) {
          toks.push({ t: 'op', v: c, raw: c });
          i++;
        } else {
          throw new Error(`caractere inesperado: ${c}`);
        }
      }
    }
  }
}

// ---------- Parser (descida recursiva) ----------

class Parser {
  constructor(src) {
    this.toks = tokenize(src);
    this.p = 0;
  }
  peek(o = 0) {
    return this.toks[Math.min(this.p + o, this.toks.length - 1)];
  }
  isKw(w, o = 0) {
    const t = this.peek(o);
    return t.t === 'kw' && t.v === w;
  }
  isOp(w, o = 0) {
    const t = this.peek(o);
    return t.t === 'op' && t.v === w;
  }
  isIdent(o = 0) {
    const t = this.peek(o);
    return t.t === 'id' || t.t === 'qid';
  }
  eatKw(w) {
    if (this.isKw(w)) {
      this.p++;
      return true;
    }
    return false;
  }
  eatOp(w) {
    if (this.isOp(w)) {
      this.p++;
      return true;
    }
    return false;
  }
  expectKw(w) {
    if (!this.eatKw(w)) this.fail();
  }
  expectOp(w) {
    if (!this.eatOp(w)) this.fail();
  }
  next() {
    const t = this.peek();
    this.p++;
    return t;
  }
  ident() {
    if (!this.isIdent()) this.fail();
    return this.next();
  }
  fail() {
    const t = this.peek();
    throw new Error(`erro de sintaxe perto de ${t.t === 'eof' ? 'fim da consulta' : `"${t.raw}"`}`);
  }

  parseStatement() {
    const first = this.parseCore();
    const parts = [];
    while (this.eatKw('UNION')) {
      const op = this.eatKw('ALL') ? 'UNION ALL' : 'UNION';
      parts.push({ op, sel: this.parseCore() });
    }
    let orderBy = [];
    if (this.eatKw('ORDER')) {
      this.expectKw('BY');
      orderBy = this.parseOrderList();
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
    if (this.peek().t !== 'eof') this.fail();
    return { first, parts, orderBy, limit, offset };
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
    let groupBy = [];
    if (this.eatKw('GROUP')) {
      this.expectKw('BY');
      groupBy = this.parseExprList();
    }
    let having = null;
    if (this.eatKw('HAVING')) having = this.parseExpr();
    return { distinct, items, from, where, groupBy, having };
  }

  parseItem() {
    if (this.eatOp('*')) return { star: true };
    if (this.isIdent() && this.isOp('.', 1) && this.isOp('*', 2)) {
      const table = this.next().v;
      this.p += 2;
      return { star: true, table };
    }
    const expr = this.parseExpr();
    let alias = null;
    if (this.eatKw('AS')) alias = this.ident().v;
    else if (this.isIdent()) alias = this.ident().v;
    return { expr, alias };
  }

  parseFrom() {
    const sources = [this.parseTableRef(null)];
    for (;;) {
      if (this.eatOp(',')) {
        sources.push(this.parseTableRef('cross'));
        continue;
      }
      let join;
      if (this.eatKw('CROSS')) {
        this.expectKw('JOIN');
        join = 'cross';
      } else if (this.eatKw('INNER')) {
        this.expectKw('JOIN');
        join = 'inner';
      } else if (this.eatKw('LEFT')) {
        this.eatKw('OUTER');
        this.expectKw('JOIN');
        join = 'left';
      } else if (this.eatKw('JOIN')) {
        join = 'inner';
      } else break;
      const ref = this.parseTableRef(join);
      if (this.eatKw('ON')) ref.on = this.parseExpr();
      sources.push(ref);
    }
    return sources;
  }

  parseTableRef(join) {
    const t = this.ident();
    let alias = t.v;
    if (this.eatKw('AS')) alias = this.ident().v;
    else if (this.isIdent()) alias = this.next().v;
    return { table: t.v, alias, join, on: null };
  }

  parseOrderList() {
    const out = [];
    do {
      const expr = this.parseExpr();
      let desc = false;
      if (this.eatKw('DESC')) desc = true;
      else this.eatKw('ASC');
      out.push({ expr, desc });
    } while (this.eatOp(','));
    return out;
  }

  parseExprList() {
    const out = [];
    do {
      out.push(this.parseExpr());
    } while (this.eatOp(','));
    return out;
  }

  // Precedência (do mais fraco ao mais forte): OR, AND, NOT, = IS IN LIKE BETWEEN,
  // < <= > >=, + -, * / %, ||, unário.
  parseExpr() {
    let l = this.parseAnd();
    while (this.eatKw('OR')) l = { k: 'bin', op: 'OR', l, r: this.parseAnd() };
    return l;
  }
  parseAnd() {
    let l = this.parseNot();
    while (this.eatKw('AND')) l = { k: 'bin', op: 'AND', l, r: this.parseNot() };
    return l;
  }
  parseNot() {
    if (this.eatKw('NOT')) return { k: 'un', op: 'NOT', e: this.parseNot() };
    return this.parseEq();
  }
  parseEq() {
    let l = this.parseRel();
    for (;;) {
      if (this.isOp('=') || this.isOp('==')) {
        this.p++;
        l = { k: 'bin', op: '=', l, r: this.parseRel() };
      } else if (this.isOp('!=') || this.isOp('<>')) {
        this.p++;
        l = { k: 'bin', op: '!=', l, r: this.parseRel() };
      } else if (this.eatKw('IS')) {
        const neg = this.eatKw('NOT');
        const dist = this.eatKw('DISTINCT');
        if (dist) this.expectKw('FROM');
        l = { k: 'bin', op: 'IS', l, r: this.parseRel(), neg: neg !== dist };
      } else if (this.isKw('NOT') && (this.isKw('IN', 1) || this.isKw('LIKE', 1) || this.isKw('BETWEEN', 1))) {
        this.p++;
        l = this.parsePredicate(l, true);
      } else if (this.isKw('IN') || this.isKw('LIKE') || this.isKw('BETWEEN')) {
        l = this.parsePredicate(l, false);
      } else break;
    }
    return l;
  }
  parsePredicate(l, neg) {
    if (this.eatKw('IN')) {
      this.expectOp('(');
      const list = this.isOp(')') ? [] : this.parseExprList();
      this.expectOp(')');
      return { k: 'in', e: l, list, neg };
    }
    if (this.eatKw('LIKE')) return { k: 'like', e: l, pat: this.parseRel(), neg };
    this.expectKw('BETWEEN');
    const lo = this.parseRel();
    this.expectKw('AND');
    const hi = this.parseRel();
    return { k: 'between', e: l, lo, hi, neg };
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
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.next().v;
      l = { k: 'bin', op, l, r: this.parseMul() };
    }
    return l;
  }
  parseMul() {
    let l = this.parseConcat();
    while (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
      const op = this.next().v;
      l = { k: 'bin', op, l, r: this.parseConcat() };
    }
    return l;
  }
  parseConcat() {
    let l = this.parseUnary();
    while (this.eatOp('||')) l = { k: 'bin', op: '||', l, r: this.parseUnary() };
    return l;
  }
  parseUnary() {
    if (this.isOp('-') || this.isOp('+')) {
      const op = this.next().v;
      return { k: 'un', op, e: this.parseUnary() };
    }
    return this.parsePrimary();
  }
  parsePrimary() {
    const t = this.peek();
    if (t.t === 'num') {
      this.p++;
      return { k: 'lit', v: t.v, numTok: true };
    }
    if (t.t === 'str') {
      this.p++;
      return { k: 'lit', v: t.v };
    }
    if (t.t === 'kw') {
      if (t.v === 'NULL') {
        this.p++;
        return { k: 'lit', v: null };
      }
      if (t.v === 'TRUE') {
        this.p++;
        return { k: 'lit', v: 1 };
      }
      if (t.v === 'FALSE') {
        this.p++;
        return { k: 'lit', v: 0 };
      }
      if (t.v === 'CASE') return this.parseCase();
      this.fail();
    }
    if (this.eatOp('(')) {
      const e = this.parseExpr();
      this.expectOp(')');
      return e;
    }
    if (this.isIdent()) {
      const id = this.next();
      if (this.eatOp('(')) {
        if (this.eatOp('*')) {
          this.expectOp(')');
          return { k: 'call', name: id.v, args: [], star: true, distinct: false };
        }
        const distinct = this.eatKw('DISTINCT');
        const args = this.isOp(')') ? [] : this.parseExprList();
        this.expectOp(')');
        return { k: 'call', name: id.v, args, star: false, distinct };
      }
      if (this.isOp('.') && this.isIdent(1)) {
        this.p++;
        const c = this.next();
        return { k: 'col', table: id.v, name: c.v, raw: c.inner, quoted: c.t === 'qid' };
      }
      return { k: 'col', table: undefined, name: id.v, raw: id.inner, quoted: id.t === 'qid' };
    }
    this.fail();
    return null;
  }
  parseCase() {
    this.expectKw('CASE');
    let base = null;
    if (!this.isKw('WHEN')) base = this.parseExpr();
    const whens = [];
    while (this.eatKw('WHEN')) {
      const w = this.parseExpr();
      this.expectKw('THEN');
      whens.push({ w, t: this.parseExpr() });
    }
    if (!whens.length) this.fail();
    let els = null;
    if (this.eatKw('ELSE')) els = this.parseExpr();
    this.expectKw('END');
    return { k: 'case', base, whens, els };
  }
}

// ---------- Semântica de valores ----------

const NUM_PREFIX = /^[ \t\n\r\f\v]*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/;

// Conversão numérica (usada em aritmética e em contextos booleanos).
function toNum(v) {
  if (v === null || typeof v === 'number' || v instanceof Real) return v;
  const m = NUM_PREFIX.exec(v);
  if (!m) return 0;
  const s = m[1];
  if (/[.eE]/.test(s)) return mkReal(Number(s));
  return mkInt(Number(s));
}

const intOf = (v) => Math.trunc(numOf(toNum(v))) || 0;

function textOf(v) {
  if (typeof v === 'string') return v;
  return isReal(v) ? fmtReal(numOf(v)) : String(v);
}

// Formatação de reais no estilo do SQLite (15 dígitos, ou 17 se não ida-e-volta).
function fmtReal(x) {
  if (Number.isNaN(x)) return '';
  if (x === Infinity) return 'Inf';
  if (x === -Infinity) return '-Inf';
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0';
  const digits = Number(x.toPrecision(15)) === x ? 15 : 17;
  const a = Math.abs(x);
  if (a >= 1e17 || a < 1e-4) {
    const [mant0, ex] = x.toExponential(digits - 1).split('e');
    let mant = mant0.includes('.') ? mant0.replace(/0+$/, '').replace(/\.$/, '') : mant0;
    if (!mant.includes('.')) mant += '.0';
    const e = Number(ex);
    return `${mant}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
  }
  // %.{digits}g sem notação: digits sig. digits, zeros finais removidos
  const e10 = Math.floor(Math.log10(a));
  let out = x.toFixed(Math.max(0, digits - 1 - e10));
  if (out.includes('.')) out = out.replace(/0+$/, '').replace(/\.$/, '');
  if (!out.includes('.')) out += '.0';
  return out;
}

// Ordem de comparação entre valores não nulos: números < texto; texto em bytes.
function cmp(a, b) {
  const ta = typeof a === 'string';
  const tb = typeof b === 'string';
  if (ta && tb) {
    if (a === b) return 0;
    return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  }
  if (ta) return 1;
  if (tb) return -1;
  const x = numOf(a);
  const y = numOf(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

// Ordem para ORDER BY / MIN / MAX / GROUP BY: NULL primeiro.
function ordCmp(a, b) {
  if (a === null) return b === null ? 0 : -1;
  if (b === null) return 1;
  return cmp(a, b);
}

function lexCmp(a, b) {
  for (let i = 0; i < a.length; i++) {
    const c = ordCmp(a[i], b[i]);
    if (c !== 0) return c;
  }
  return 0;
}

// Chave de igualdade (NULLs iguais entre si; 1 e 1.0 iguais; '1' diferente de 1).
function keyOf(vals) {
  return JSON.stringify(vals.map((v) => (v === null ? null : typeof v === 'string' ? 's' + v : 'n' + String(numOf(v)))));
}

function rel(a, b, f) {
  if (a === null || b === null) return null;
  return f(cmp(a, b)) ? 1 : 0;
}

function and3(a, b) {
  const x = truth(a);
  const y = truth(b);
  if (x === false || y === false) return 0;
  if (x === null || y === null) return null;
  return 1;
}
function or3(a, b) {
  const x = truth(a);
  const y = truth(b);
  if (x === true || y === true) return 1;
  if (x === null || y === null) return null;
  return 0;
}
function truth(v) {
  if (v === null) return null;
  return numOf(toNum(v)) !== 0;
}

function arith(op, a, b) {
  if (a === null || b === null) return null;
  const na = toNum(a);
  const nb = toNum(b);
  const real = isReal(na) || isReal(nb);
  const x = numOf(na);
  const y = numOf(nb);
  switch (op) {
    case '+':
      return real ? mkReal(x + y) : mkInt(x + y);
    case '-':
      return real ? mkReal(x - y) : mkInt(x - y);
    case '*':
      return real ? mkReal(x * y) : mkInt(x * y);
    case '/':
      if (y === 0) return null;
      return real ? mkReal(x / y) : mkInt(Math.trunc(x / y));
    case '%': {
      // % opera sobre inteiros, mas o resultado é real se algum operando for real (como no SQLite)
      const xi = Math.trunc(x);
      const yi = Math.trunc(y);
      if (yi === 0) return null;
      return real ? mkReal(mkInt(xi % yi)) : mkInt(xi % yi);
    }
    default:
      throw new Error(`operador desconhecido: ${op}`);
  }
}

const lowerAscii = (c) => (c >= 'A' && c <= 'Z' ? c.toLowerCase() : c);

// LIKE: sem diferença de maiúsculas para ASCII; % e _.
function likeMatch(pat, str) {
  const P = Array.from(pat, lowerAscii);
  const S = Array.from(str, lowerAscii);
  let i = 0;
  let j = 0;
  let star = -1;
  let mark = 0;
  while (j < S.length) {
    if (i < P.length && P[i] === '%') {
      star = i;
      mark = j;
      i++;
    } else if (i < P.length && (P[i] === '_' || P[i] === S[j])) {
      i++;
      j++;
    } else if (star !== -1) {
      i = star + 1;
      mark++;
      j = mark;
    } else return false;
  }
  while (i < P.length && P[i] === '%') i++;
  return i === P.length;
}

// SUBSTR com as regras do SQLite (1-based; valores <= 0 e negativos).
function substrSql(s, p1, p2) {
  const chars = Array.from(s);
  const len = chars.length;
  let negP2 = false;
  if (p2 === undefined) p2 = 1e15;
  else if (p2 < 0) {
    p2 = -p2;
    negP2 = true;
  }
  if (p1 < 0) {
    p1 += len;
    if (p1 < 0) {
      p2 += p1;
      if (p2 < 0) p2 = 0;
      p1 = 0;
    }
  } else if (p1 > 0) p1--;
  else if (p2 > 0) p2--;
  if (negP2) {
    p1 -= p2;
    if (p1 < 0) {
      p2 += p1;
      if (p2 < 0) p2 = 0;
      p1 = 0;
    }
  }
  if (p1 >= len) return '';
  return chars.slice(p1, p1 + p2).join('');
}

// Soma com compensação (Kahan-Babuska-Neumaier), como o SQLite faz para reais.
function kbnSum(xs) {
  let s = 0;
  let c = 0;
  for (const x of xs) {
    const t = s + x;
    if (Math.abs(s) >= Math.abs(x)) c += s - t + x;
    else c += x - t + s;
    s = t;
  }
  return s + c;
}

// ---------- Árvore de expressões ----------

const isAggCall = (n) =>
  n.k === 'call' && (AGGS.has(n.name) || ((n.name === 'min' || n.name === 'max') && n.args.length === 1));

function children(n) {
  switch (n.k) {
    case 'un':
      return [n.e];
    case 'bin':
      return [n.l, n.r];
    case 'in':
      return [n.e, ...n.list];
    case 'like':
      return [n.e, n.pat];
    case 'between':
      return [n.e, n.lo, n.hi];
    case 'call':
      return n.args;
    case 'case': {
      const out = [];
      if (n.base) out.push(n.base);
      for (const w of n.whens) out.push(w.w, w.t);
      if (n.els) out.push(n.els);
      return out;
    }
    default:
      return [];
  }
}

const containsAgg = (n) => isAggCall(n) || children(n).some(containsAgg);
// Termos de ORDER BY que o SQLite dobra para inteiro (x AND 0, lit IS [NOT] NULL) => número de coluna.
function foldedIndex(e) {
  if (e.k === 'lit' && e.numTok && !isReal(e.v)) return e.v;
  if (e.k === 'un' && e.op === '-' && e.e.k === 'lit' && e.e.numTok && !isReal(e.e.v)) return -e.e.v;
  if (e.k === 'bin' && e.op === 'AND') {
    const zero = (x) => x.k === 'lit' && x.v === 0;
    if (zero(e.l) || zero(e.r)) return 0;
  }
  if (e.k === 'bin' && e.op === 'IS' && e.r.k === 'lit' && e.r.v === null && e.l.k === 'lit' && e.l.v !== null) {
    return e.neg ? 1 : 0;
  }
  return undefined;
}

function collectAggs(n, out) {
  if (isAggCall(n)) out.push(n);
  else for (const c of children(n)) collectAggs(c, out);
  return out;
}

function findCol(n, frames) {
  let hit = null;
  for (const f of frames) {
    if (n.table !== undefined && f.alias !== n.table) continue;
    const i = f.idx.get(n.name);
    if (i === undefined) continue;
    if (hit && n.table === undefined) throw new Error(`coluna ambígua: ${n.raw}`);
    hit = { f, i };
  }
  return hit;
}

function colVal(n, cx) {
  const hit = findCol(n, cx.frames);
  if (hit) return hit.f.row[hit.i];
  if (n.table === undefined && cx.aliases && !cx.noAlias && cx.aliases.has(n.name)) {
    return ev(cx.aliases.get(n.name), { ...cx, noAlias: true });
  }
  if (n.table === undefined && n.quoted) return n.raw; // SQLite: "texto" vira literal se não for coluna
  throw new Error(`no such column: ${n.raw}`);
}

function aggRecord(n, cx) {
  let r = cx.cache.get(n);
  if (!r) {
    r = computeAgg(n, cx);
    cx.cache.set(n, r);
  }
  return r;
}

function computeAgg(n, cx) {
  const group = cx.group;
  if (n.name === 'count' && n.star) return { value: group.length, idx: -1 };
  let items = [];
  group.forEach((combo, i) => {
    const v = ev(n.args[0], { frames: combo, aliases: cx.aliases });
    if (v !== null) items.push({ v, i });
  });
  if (n.distinct) {
    const seen = new Set();
    items = items.filter((x) => {
      const k = keyOf([x.v]);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  switch (n.name) {
    case 'count':
      return { value: items.length, idx: -1 };
    case 'sum':
    case 'avg': {
      if (!items.length) return { value: null, idx: -1 };
      const nums = items.map((x) => toNum(x.v));
      if (n.name === 'avg') {
        return { value: mkReal(kbnSum(nums.map(numOf)) / items.length), idx: -1 };
      }
      if (nums.some(isReal)) return { value: mkReal(kbnSum(nums.map(numOf))), idx: -1 };
      let s = 0;
      for (const x of nums) s += numOf(x);
      return { value: mkInt(s), idx: -1 };
    }
    case 'min':
    case 'max': {
      let best = null;
      let idx = -1;
      for (const x of items) {
        if (best === null) {
          best = x.v;
          idx = x.i;
          continue;
        }
        const c = cmp(x.v, best);
        if (n.name === 'min' ? c < 0 : c > 0) {
          best = x.v;
          idx = x.i;
        }
      }
      return { value: best, idx };
    }
    default:
      throw new Error(`no such function: ${n.name}`);
  }
}

function callScalar(n, cx) {
  const a = n.args;
  switch (n.name) {
    case 'coalesce': {
      for (const x of a) {
        const v = ev(x, cx);
        if (v !== null) return v;
      }
      return null;
    }
    case 'ifnull': {
      const v = ev(a[0], cx);
      return v !== null ? v : ev(a[1], cx);
    }
    case 'nullif': {
      const x = ev(a[0], cx);
      const y = ev(a[1], cx);
      if (x === null) return null;
      return rel(x, y, (c) => c === 0) === 1 ? null : x;
    }
    case 'abs': {
      const v = ev(a[0], cx);
      if (v === null) return null;
      // SQLite: ABS de texto devolve sempre real; de inteiro devolve inteiro
      if (typeof v === 'string') return mkReal(Math.abs(numOf(toNum(v))));
      const x = toNum(v);
      return isReal(x) ? mkReal(Math.abs(numOf(x))) : mkInt(Math.abs(numOf(x)));
    }
    case 'length': {
      const v = ev(a[0], cx);
      if (v === null) return null;
      return Array.from(textOf(v)).length;
    }
    case 'upper':
    case 'lower': {
      const v = ev(a[0], cx);
      if (v === null) return null;
      const s = textOf(v);
      return n.name === 'upper' ? asciiUpper(s) : asciiLower(s);
    }
    case 'substr':
    case 'substring': {
      const v = ev(a[0], cx);
      const y = ev(a[1], cx);
      const z = a.length > 2 ? ev(a[2], cx) : undefined;
      if (v === null || y === null || z === null) return null;
      return substrSql(textOf(v), intOf(y), z === undefined ? undefined : intOf(z));
    }
    case 'min':
    case 'max': {
      const vals = a.map((x) => ev(x, cx));
      if (vals.some((v) => v === null)) return null;
      let best = vals[0];
      for (const v of vals.slice(1)) {
        const c = cmp(v, best);
        if (n.name === 'min' ? c < 0 : c > 0) best = v;
      }
      return best;
    }
    default:
      throw new Error(`no such function: ${n.name}`);
  }
}

// cx: { frames, aliases?, noAlias?, group?, cache? }
function ev(n, cx) {
  switch (n.k) {
    case 'lit':
      return n.v;
    case 'col':
      return colVal(n, cx);
    case 'un': {
      const v = ev(n.e, cx);
      if (n.op === 'NOT') {
        const t = truth(v);
        return t === null ? null : t ? 0 : 1;
      }
      if (n.op === '+') return v;
      if (v === null) return null;
      const x = toNum(v);
      // SQLite: literal é dobrado (-0.0 fica -0.0); expressão vira 0 - x
      const neg = n.e.k === 'lit' ? -numOf(x) : 0 - numOf(x);
      return isReal(x) ? mkReal(neg) : mkInt(neg);
    }
    case 'bin': {
      if (n.op === 'AND') return and3(ev(n.l, cx), ev(n.r, cx));
      if (n.op === 'OR') return or3(ev(n.l, cx), ev(n.r, cx));
      const a = ev(n.l, cx);
      const b = ev(n.r, cx);
      switch (n.op) {
        case '=':
          return rel(a, b, (c) => c === 0);
        case '!=':
          return rel(a, b, (c) => c !== 0);
        case '<':
          return rel(a, b, (c) => c < 0);
        case '<=':
          return rel(a, b, (c) => c <= 0);
        case '>':
          return rel(a, b, (c) => c > 0);
        case '>=':
          return rel(a, b, (c) => c >= 0);
        case 'IS': {
          let r;
          if (a === null || b === null) r = a === null && b === null ? 1 : 0;
          else r = cmp(a, b) === 0 ? 1 : 0;
          return n.neg ? 1 - r : r;
        }
        case '||':
          if (a === null || b === null) return null;
          return textOf(a) + textOf(b);
        default:
          return arith(n.op, a, b);
      }
    }
    case 'in': {
      const v = ev(n.e, cx);
      if (!n.list.length) return n.neg ? 1 : 0;
      let r = 0;
      if (v !== null) {
        let sawNull = false;
        for (const item of n.list) {
          const x = ev(item, cx);
          const e = x === null ? null : cmp(v, x) === 0 ? 1 : 0;
          if (e === 1) {
            r = 1;
            break;
          }
          if (e === null) sawNull = true;
        }
        if (r === 0 && sawNull) r = null;
      } else r = null;
      if (r === null) return null;
      return n.neg ? 1 - r : r;
    }
    case 'between': {
      const v = ev(n.e, cx);
      const lo = ev(n.lo, cx);
      const hi = ev(n.hi, cx);
      const r = and3(rel(v, lo, (c) => c >= 0), rel(v, hi, (c) => c <= 0));
      if (r === null) return null;
      return n.neg ? 1 - r : r;
    }
    case 'like': {
      const v = ev(n.e, cx);
      const p = ev(n.pat, cx);
      if (v === null || p === null) return null;
      const r = likeMatch(textOf(p), textOf(v)) ? 1 : 0;
      return n.neg ? 1 - r : r;
    }
    case 'case': {
      if (n.base) {
        const b = ev(n.base, cx);
        for (const w of n.whens) {
          if (rel(b, ev(w.w, cx), (c) => c === 0) === 1) return ev(w.t, cx);
        }
      } else {
        for (const w of n.whens) {
          if (truth(ev(w.w, cx)) === true) return ev(w.t, cx);
        }
      }
      return n.els ? ev(n.els, cx) : null;
    }
    case 'call': {
      if (isAggCall(n)) {
        if (!cx.group) throw new Error(`misuse of aggregate: ${n.name}()`);
        return aggRecord(n, cx).value;
      }
      return callScalar(n, cx);
    }
    default:
      throw new Error(`expressão desconhecida: ${n.k}`);
  }
}

// ---------- Validação (nomes e agregados) ----------

function findSrcCol(n, sources) {
  let hits = 0;
  for (const s of sources) {
    if (n.table !== undefined && s.alias !== n.table) continue;
    if (s.idx.has(n.name)) hits++;
  }
  if (hits > 1 && n.table === undefined) throw new Error(`ambiguous column name: ${n.raw}`);
  return hits > 0;
}

function check(n, sources, aliases, aggOk) {
  if (n.k === 'col') {
    if (findSrcCol(n, sources)) return;
    if (n.table === undefined && n.quoted) return;
    if (n.table === undefined && aliases && aliases.has(n.name)) return;
    throw new Error(`no such column: ${n.raw}`);
  }
  if (n.k === 'call') {
    if (!isAggCall(n) && !SCALARS.has(n.name) && !AGGS.has(n.name)) {
      throw new Error(`no such function: ${n.name}`);
    }
    if (isAggCall(n) && !aggOk) throw new Error(`misuse of aggregate: ${n.name}()`);
    for (const a of n.args) check(a, sources, aliases, aggOk && !isAggCall(n));
    return;
  }
  for (const c of children(n)) check(c, sources, aliases, aggOk);
}

// ---------- Execução ----------

function normalize(tables) {
  const db = new Map();
  for (const [name, t] of Object.entries(tables)) {
    const columns = t.columns.map(asciiLower);
    const idx = new Map();
    columns.forEach((c, i) => idx.set(c, i));
    db.set(asciiLower(name), { columns, idx, rows: t.rows });
  }
  return db;
}

function buildSources(from, db) {
  const seen = new Set();
  return from.map((s) => {
    const t = db.get(s.table);
    if (!t) throw new Error(`no such table: ${s.table}`);
    if (seen.has(s.alias)) throw new Error(`ambiguous alias: ${s.alias}`);
    seen.add(s.alias);
    return {
      alias: s.alias,
      cols: t.columns,
      idx: t.idx,
      rows: t.rows,
      join: s.join,
      on: s.on,
      nullRow: t.columns.map(() => null),
    };
  });
}

function expandItems(items, sources) {
  const out = [];
  for (const it of items) {
    if (!it.star) {
      const name = it.alias ?? (it.expr.k === 'col' ? it.expr.name : null);
      out.push({ expr: it.expr, alias: it.alias, name });
      continue;
    }
    if (!sources.length) throw new Error('no tables specified');
    const srcs = it.table === undefined ? sources : sources.filter((s) => s.alias === it.table);
    if (!srcs.length) throw new Error(`no such table: ${it.table}`);
    for (const s of srcs) {
      for (const c of s.cols) {
        out.push({ expr: { k: 'col', table: s.alias, name: c, raw: c }, alias: null, name: c });
      }
    }
  }
  return out;
}

function joinRows(sources) {
  let combos = [[]];
  for (const src of sources) {
    const next = [];
    for (const combo of combos) {
      let matched = false;
      for (const r of src.rows) {
        const nc = combo.concat([{ alias: src.alias, idx: src.idx, row: r }]);
        if (src.on && truth(ev(src.on, { frames: nc })) !== true) continue;
        matched = true;
        next.push(nc);
      }
      if (!matched && src.join === 'left') {
        next.push(combo.concat([{ alias: src.alias, idx: src.idx, row: src.nullRow }]));
      }
    }
    combos = next;
  }
  return combos;
}

function nullFrames(sources) {
  return sources.map((s) => ({ alias: s.alias, idx: s.idx, row: s.nullRow }));
}

function makePair(items, terms, cx) {
  const row = items.map((it) => ev(it.expr, cx));
  const keys = terms.map((t) => (t.kind === 'idx' ? row[t.idx] : ev(t.expr, cx)));
  return { row, keys };
}

function sortPairs(pairs, terms) {
  if (!terms.length) return pairs;
  pairs.sort((p, q) => {
    for (let i = 0; i < terms.length; i++) {
      const c = ordCmp(p.keys[i], q.keys[i]);
      if (c !== 0) return terms[i].desc ? -c : c;
    }
    return 0;
  });
  return pairs;
}

function dedupePairs(pairs) {
  const seen = new Set();
  return pairs.filter((p) => {
    const k = keyOf(p.row);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function runCore(sel, db, orderBy) {
  const sources = buildSources(sel.from, db);
  const items = expandItems(sel.items, sources);

  const aliasIdx = new Map();
  const aliasMap = new Map();
  items.forEach((it, i) => {
    if (it.alias !== null && !aliasIdx.has(it.alias)) {
      aliasIdx.set(it.alias, i);
      aliasMap.set(it.alias, it.expr);
    }
  });

  const groupBy = sel.groupBy.map((g) => {
    if (g.k === 'lit' && g.numTok && !isReal(g.v)) {
      if (g.v < 1 || g.v > items.length) throw new Error('GROUP BY fora do intervalo');
      return items[g.v - 1].expr;
    }
    if (g.k === 'col' && g.table === undefined && aliasMap.has(g.name)) return aliasMap.get(g.name);
    return g;
  });

  // validação antes de executar (erros mesmo sem linhas)
  if (sel.where) check(sel.where, sources, aliasMap, false);
  for (const s of sources) if (s.on) check(s.on, sources, null, false);
  for (const g of groupBy) check(g, sources, null, false);
  if (sel.having) check(sel.having, sources, aliasMap, true);
  for (const it of items) check(it.expr, sources, null, true);

  const terms = orderBy.map((o) => {
    const e = o.expr;
    // SQLite dobra alguns termos constantes já no parse e os trata como número de coluna
    const folded = foldedIndex(e);
    if (folded !== undefined) {
      if (folded < 1 || folded > items.length) throw new Error('ORDER BY fora do intervalo');
      return { kind: 'idx', idx: folded - 1, desc: o.desc };
    }
    if (e.k === 'col' && e.table === undefined && aliasIdx.has(e.name)) {
      return { kind: 'idx', idx: aliasIdx.get(e.name), desc: o.desc };
    }
    check(e, sources, aliasMap, true);
    return { kind: 'expr', expr: e, desc: o.desc };
  });

  let combos = joinRows(sources);
  if (sel.where) {
    combos = combos.filter((c) => truth(ev(sel.where, { frames: c, aliases: aliasMap })) === true);
  }

  const hasAgg =
    groupBy.length > 0 ||
    sel.having !== null ||
    items.some((it) => containsAgg(it.expr)) ||
    terms.some((t) => t.kind === 'expr' && containsAgg(t.expr));

  let pairs = [];
  if (!hasAgg) {
    for (const c of combos) pairs.push(makePair(items, terms, { frames: c, aliases: aliasMap }));
  } else {
    let groups;
    if (!groupBy.length) {
      groups = [{ vals: [], combos }];
    } else {
      const map = new Map();
      groups = [];
      for (const c of combos) {
        const vals = groupBy.map((g) => ev(g, { frames: c }));
        const k = keyOf(vals);
        let g = map.get(k);
        if (!g) {
          g = { vals, combos: [] };
          map.set(k, g);
          groups.push(g);
        }
        g.combos.push(c);
      }
      // SQLite: com o mesmo número de termos, GROUP BY herda o sentido do ORDER BY
      const dirs = terms.length === groupBy.length ? terms.map((t) => t.desc) : groupBy.map(() => false);
      groups.sort((a, b) => {
        for (let i = 0; i < a.vals.length; i++) {
          const c = ordCmp(a.vals[i], b.vals[i]);
          if (c !== 0) return dirs[i] ? -c : c;
        }
        return 0;
      });
    }

    // a coluna solta segue o último MIN/MAX de select, HAVING e ORDER BY (aproximação do SQLite)
    const aggNodes = [];
    for (const it of items) collectAggs(it.expr, aggNodes);
    if (sel.having) collectAggs(sel.having, aggNodes);
    for (const t of terms) if (t.kind === 'expr') collectAggs(t.expr, aggNodes);
    const lastMinMax = aggNodes.filter((n) => n.name === 'min' || n.name === 'max').pop();

    for (const g of groups) {
      const cx = { frames: null, aliases: aliasMap, group: g.combos, cache: new Map() };
      let rep;
      if (!g.combos.length) rep = nullFrames(sources);
      else if (lastMinMax) {
        const r = aggRecord(lastMinMax, cx);
        rep = r.idx < 0 ? g.combos[g.combos.length - 1] : g.combos[r.idx];
      } else rep = g.combos[0];
      cx.frames = rep;
      if (sel.having && truth(ev(sel.having, cx)) !== true) continue;
      pairs.push(makePair(items, terms, cx));
    }
  }

  if (sel.distinct) pairs = dedupePairs(pairs);
  return { pairs, terms };
}

function applyLimit(rows, limE, offE) {
  const cx = { frames: [] };
  let off = offE ? intOf(ev(offE, cx)) : 0;
  const lim = limE ? intOf(ev(limE, cx)) : -1;
  if (off < 0) off = 0;
  if (lim < 0) return rows.slice(off);
  return rows.slice(off, off + lim);
}

export function query(tables, sql) {
  const db = normalize(tables);
  const st = new Parser(sql).parseStatement();
  let rows;

  if (st.parts.length === 0) {
    const { pairs, terms } = runCore(st.first, db, st.orderBy);
    rows = sortPairs(pairs, terms).map((p) => p.row);
  } else {
    const first = runCore(st.first, db, []);
    let acc = first.pairs.map((p) => p.row);
    for (const { op, sel } of st.parts) {
      const part = runCore(sel, db, []).pairs.map((p) => p.row);
      acc = acc.concat(part);
      if (op === 'UNION') {
        const seen = new Set();
        acc = acc.filter((r) => {
          const k = keyOf(r);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        acc.sort(lexCmp);
      }
    }
    // ORDER BY de UNION: número ou nome de coluna do resultado
    const names = expandItems(st.first.items, buildSources(st.first.from, db)).map((it) => it.name);
    const terms = st.orderBy.map((o) => {
      const e = o.expr;
      if (e.k === 'lit' && e.numTok && !isReal(e.v)) {
        if (e.v < 1 || e.v > names.length) throw new Error('ORDER BY fora do intervalo');
        return { idx: e.v - 1, desc: o.desc };
      }
      if (e.k === 'col' && e.table === undefined) {
        const i = names.indexOf(e.name);
        if (i >= 0) return { idx: i, desc: o.desc };
      }
      throw new Error('ORDER BY de UNION deve usar número ou nome de coluna do resultado');
    });
    const pairs = acc.map((r) => ({ row: r, keys: terms.map((t) => r[t.idx]) }));
    rows = sortPairs(pairs, terms).map((p) => p.row);
  }

  rows = applyLimit(rows, st.limit, st.offset);
  return rows.map((r) => r.map(outVal));
}
