// Mini motor SQL com semântica do SQLite (sem dependências).

// ---------------------------------------------------------------- valores
// Inteiros: number (inteiro). Reais: instância de Real. Texto: string. NULL: null.
class Real {
  constructor(v) { this.v = v; }
}
const mkReal = (v) => new Real(v);
const isNum = (v) => typeof v === 'number' || v instanceof Real;
const nv = (v) => (v instanceof Real ? v.v : v);

function fromInput(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'number') return Number.isInteger(v) ? v : mkReal(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'bigint') return Number(v);
  return String(v);
}
const toOutput = (v) => (v instanceof Real ? v.v : v);

function realToText(x) {
  if (Number.isNaN(x)) return null;
  if (x === Infinity) return 'Inf';
  if (x === -Infinity) return '-Inf';
  if (x === 0) return '0.0';
  const ex = x.toExponential(); // dígitos mínimos
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(ex);
  const sign = m[1];
  const digits = m[2] + (m[3] || '');
  const e = parseInt(m[4], 10);
  if (e < -4 || e >= 17) {
    const mant = digits[0] + '.' + (digits.length > 1 ? digits.slice(1) : '0');
    const ae = Math.abs(e);
    return sign + mant + 'e' + (e < 0 ? '-' : '+') + (ae < 10 ? '0' + ae : String(ae));
  }
  let s;
  if (e >= 0) {
    if (digits.length <= e + 1) s = digits + '0'.repeat(e + 1 - digits.length) + '.0';
    else s = digits.slice(0, e + 1) + '.' + digits.slice(e + 1);
  } else {
    s = '0.' + '0'.repeat(-e - 1) + digits;
  }
  return sign + s;
}

function toText(v) {
  if (v === null) return null;
  if (typeof v === 'string') return v;
  if (v instanceof Real) return realToText(v.v);
  return String(v);
}

// Converte texto em número (prefixo numérico), como o SQLite faz na aritmética.
function textToNum(s) {
  const m = /^[ \t\n\f\r\v]*([+-]?(?:\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?)/.exec(s);
  if (!m) return 0;
  const str = m[1];
  if (m[2] === undefined && m[3] === undefined && !/^[+-]?\./.test(str)) {
    const n = Number(str);
    if (Number.isSafeInteger(n) || Math.abs(n) < 9.2e18) return n;
    return mkReal(n);
  }
  return mkReal(Number(str));
}

function toNumeric(v) {
  if (v === null) return null;
  if (typeof v === 'string') return textToNum(v);
  return v;
}

function truthy(v) {
  if (v === null) return null;
  if (typeof v === 'string') return nv(textToNum(v)) !== 0;
  return nv(v) !== 0;
}

function cmpText(a, b) {
  if (a === b) return 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    let ca = a.charCodeAt(i), cb = b.charCodeAt(i);
    if (ca !== cb) {
      // comparação por ponto de código (equivale a bytes UTF-8)
      const sa = ca >= 0xd800 && ca <= 0xdfff, sb = cb >= 0xd800 && cb <= 0xdfff;
      if (sa !== sb) return sa ? 1 : -1;
      return ca < cb ? -1 : 1;
    }
  }
  return a.length < b.length ? -1 : a.length > b.length ? 1 : 0;
}

const typeRank = (v) => (v === null ? 0 : isNum(v) ? 1 : 2);

// Ordem total do SQLite: NULL < números < texto.
function cmpVal(a, b) {
  const ra = typeRank(a), rb = typeRank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 0) return 0;
  if (ra === 1) {
    const x = nv(a), y = nv(b);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  return cmpText(a, b);
}

function valKey(v) {
  if (v === null) return 'N';
  if (isNum(v)) return 'n' + nv(v);
  return 's' + v;
}
const rowKey = (vals) => vals.map(valKey).join('\u0000');

const bool = (b) => (b === null ? null : b ? 1 : 0);

// ---------------------------------------------------------------- tokenizador
const KEYWORDS = new Set([
  'SELECT', 'DISTINCT', 'ALL', 'FROM', 'WHERE', 'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC',
  'LIMIT', 'OFFSET', 'AS', 'JOIN', 'INNER', 'LEFT', 'OUTER', 'CROSS', 'ON', 'AND', 'OR', 'NOT',
  'NULL', 'IS', 'IN', 'LIKE', 'GLOB', 'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'UNION',
  'ESCAPE', 'COLLATE', 'EXISTS', 'ISNULL', 'NOTNULL', 'CAST', 'INTERSECT', 'EXCEPT', 'USING', 'NATURAL', 'RIGHT', 'FULL',
]);

function tokenize(sql) {
  const toks = [];
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && sql[i + 1] === '-') {
      while (i < n && sql[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && sql[i + 1] === '*') {
      const j = sql.indexOf('*/', i + 2);
      i = j < 0 ? n : j + 2;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(sql[i + 1] || ''))) {
      const m = /^(?:0[xX][0-9a-fA-F]+|(?:\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?)/.exec(sql.slice(i));
      const s = m[0];
      i += s.length;
      if (i < n && /[A-Za-z_]/.test(sql[i])) throw new Error('unrecognized token: ' + s);
      let v;
      if (/^0[xX]/.test(s)) v = Number(BigInt.asIntN(64, BigInt(s)));
      else if (m[1] !== undefined || m[2] !== undefined || s[0] === '.') v = mkReal(Number(s));
      else {
        const num = Number(s);
        v = num > 9223372036854775807 ? mkReal(num) : num;
      }
      toks.push({ t: 'num', v });
      continue;
    }
    if (c === "'") {
      let j = i + 1, s = '';
      for (;;) {
        if (j >= n) throw new Error('unterminated string');
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") { s += "'"; j += 2; continue; }
          break;
        }
        s += sql[j++];
      }
      toks.push({ t: 'str', v: s });
      i = j + 1;
      continue;
    }
    if (c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c;
      let j = i + 1, s = '';
      for (;;) {
        if (j >= n) throw new Error('unterminated identifier');
        if (sql[j] === close) {
          if (close !== ']' && sql[j + 1] === close) { s += close; j += 2; continue; }
          break;
        }
        s += sql[j++];
      }
      toks.push({ t: 'id', v: s, quoted: c === '"' ? 'dq' : 'q' });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_\u0080-￿]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_$\u0080-￿]/.test(sql[j])) j++;
      const w = sql.slice(i, j);
      const u = w.toUpperCase();
      if (KEYWORDS.has(u)) toks.push({ t: 'kw', v: u });
      else toks.push({ t: 'id', v: w });
      i = j;
      continue;
    }
    const three = sql.slice(i, i + 2);
    if (['||', '<=', '>=', '==', '!=', '<>', '<<', '>>'].includes(three)) {
      toks.push({ t: 'op', v: three });
      i += 2;
      continue;
    }
    if ('*/%+-<>=(),.;~&|'.includes(c)) {
      toks.push({ t: 'op', v: c });
      i++;
      continue;
    }
    throw new Error('unrecognized token: ' + c);
  }
  toks.push({ t: 'eof' });
  return toks;
}

// ---------------------------------------------------------------- parser
const AGG = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'TOTAL', 'GROUP_CONCAT']);

class Parser {
  constructor(sql) {
    this.toks = tokenize(sql);
    this.p = 0;
  }
  peek(o = 0) { return this.toks[this.p + o]; }
  next() { return this.toks[this.p++]; }
  isKw(k, o = 0) { const t = this.peek(o); return t.t === 'kw' && t.v === k; }
  isOp(k, o = 0) { const t = this.peek(o); return t.t === 'op' && t.v === k; }
  acceptKw(k) { if (this.isKw(k)) { this.p++; return true; } return false; }
  acceptOp(k) { if (this.isOp(k)) { this.p++; return true; } return false; }
  expectKw(k) { if (!this.acceptKw(k)) this.err(); }
  expectOp(k) { if (!this.acceptOp(k)) this.err(); }
  err() {
    const t = this.peek();
    throw new Error('syntax error near ' + (t.t === 'eof' ? 'end of input' : JSON.stringify(t.v)));
  }
  ident() {
    const t = this.peek();
    if (t.t === 'id') { this.p++; return t.v; }
    this.err();
  }

  parseStatement() {
    const q = this.parseCompound();
    this.acceptOp(';');
    if (this.peek().t !== 'eof') this.err();
    return q;
  }

  parseCompound() {
    const selects = [this.parseSelectCore()];
    const ops = [];
    for (;;) {
      if (this.acceptKw('UNION')) ops.push(this.acceptKw('ALL') ? 'UNION ALL' : 'UNION');
      else if (this.acceptKw('INTERSECT')) ops.push('INTERSECT');
      else if (this.acceptKw('EXCEPT')) ops.push('EXCEPT');
      else break;
      selects.push(this.parseSelectCore());
    }
    let orderBy = null, limit = null, offset = null;
    if (this.acceptKw('ORDER')) {
      this.expectKw('BY');
      orderBy = this.parseOrderList();
    }
    if (this.acceptKw('LIMIT')) {
      limit = this.parseExpr();
      if (this.acceptKw('OFFSET')) offset = this.parseExpr();
      else if (this.acceptOp(',')) { offset = limit; limit = this.parseExpr(); }
    }
    return { selects, ops, orderBy, limit, offset };
  }

  parseOrderList() {
    const list = [];
    do {
      const e = this.parseExpr();
      let desc = false;
      if (this.acceptKw('DESC')) desc = true;
      else this.acceptKw('ASC');
      list.push({ e, desc });
    } while (this.acceptOp(','));
    return list;
  }

  parseSelectCore() {
    this.expectKw('SELECT');
    let distinct = false;
    if (this.acceptKw('DISTINCT')) distinct = true;
    else this.acceptKw('ALL');
    const items = [];
    do {
      if (this.acceptOp('*')) { items.push({ star: true }); continue; }
      const t = this.peek();
      if (t.t === 'id' && this.isOp('.', 1) && this.isOp('*', 2)) {
        this.p += 3;
        items.push({ star: true, table: t.v });
        continue;
      }
      const start = this.p;
      const e = this.parseExpr();
      let alias = null;
      if (this.acceptKw('AS')) alias = this.aliasName();
      else if (this.peek().t === 'id' || this.peek().t === 'str') alias = this.next().v;
      items.push({ e, alias, text: this.toks.slice(start, this.p) });
    } while (this.acceptOp(','));

    let from = null;
    if (this.acceptKw('FROM')) from = this.parseFrom();
    let where = null, groupBy = null, having = null;
    if (this.acceptKw('WHERE')) where = this.parseExpr();
    if (this.acceptKw('GROUP')) {
      this.expectKw('BY');
      groupBy = [];
      do groupBy.push(this.parseExpr()); while (this.acceptOp(','));
    }
    if (this.acceptKw('HAVING')) having = this.parseExpr();
    return { distinct, items, from, where, groupBy, having };
  }

  aliasName() {
    const t = this.peek();
    if (t.t === 'id' || t.t === 'str') { this.p++; return t.v; }
    this.err();
  }

  parseTableRef() {
    if (this.isOp('(')) this.err();
    const name = this.ident();
    let alias = null;
    if (this.acceptKw('AS')) alias = this.aliasName();
    else if (this.peek().t === 'id') alias = this.next().v;
    return { name, alias };
  }

  parseFrom() {
    const list = [{ ...this.parseTableRef(), join: 'first', on: null }];
    for (;;) {
      if (this.acceptOp(',')) {
        list.push({ ...this.parseTableRef(), join: 'inner', on: null });
        continue;
      }
      let kind = null;
      if (this.isKw('JOIN')) { this.p++; kind = 'inner'; }
      else if (this.isKw('INNER') && this.isKw('JOIN', 1)) { this.p += 2; kind = 'inner'; }
      else if (this.isKw('CROSS') && this.isKw('JOIN', 1)) { this.p += 2; kind = 'inner'; }
      else if (this.isKw('LEFT')) {
        this.p++;
        this.acceptKw('OUTER');
        this.expectKw('JOIN');
        kind = 'left';
      } else if (this.isKw('NATURAL') || this.isKw('RIGHT') || this.isKw('FULL')) this.err();
      if (!kind) break;
      const ref = this.parseTableRef();
      let on = null, using = null;
      if (this.acceptKw('ON')) on = this.parseExpr();
      else if (this.acceptKw('USING')) {
        this.expectOp('(');
        using = [];
        do using.push(this.ident()); while (this.acceptOp(','));
        this.expectOp(')');
      }
      list.push({ ...ref, join: kind, on, using });
    }
    return list;
  }

  // Precedência (da menor para a maior): OR, AND, NOT, igualdade, comparação,
  // bit, soma, produto, concatenação, unário.
  parseExpr() { return this.parseOr(); }
  parseOr() {
    let l = this.parseAnd();
    while (this.acceptKw('OR')) l = { k: 'or', l, r: this.parseAnd() };
    return l;
  }
  parseAnd() {
    let l = this.parseNot();
    while (this.acceptKw('AND')) l = { k: 'and', l, r: this.parseNot() };
    return l;
  }
  parseNot() {
    if (this.acceptKw('NOT')) return { k: 'not', e: this.parseNot() };
    return this.parseEquality();
  }
  parseEquality() {
    let l = this.parseComparison();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '=' || t.v === '==' || t.v === '!=' || t.v === '<>')) {
        this.p++;
        const op = t.v === '==' ? '=' : t.v === '<>' ? '!=' : t.v;
        l = { k: 'cmp', op, l, r: this.parseComparison() };
        continue;
      }
      if (this.isKw('IS')) {
        this.p++;
        const not = this.acceptKw('NOT');
        l = { k: 'is', not, l, r: this.parseComparison() };
        continue;
      }
      if (this.isKw('ISNULL')) { this.p++; l = { k: 'is', not: false, l, r: { k: 'lit', v: null } }; continue; }
      if (this.isKw('NOTNULL')) { this.p++; l = { k: 'is', not: true, l, r: { k: 'lit', v: null } }; continue; }
      let not = false;
      if (this.isKw('NOT')) {
        if (this.isKw('NULL', 1)) { this.p += 2; l = { k: 'is', not: true, l, r: { k: 'lit', v: null } }; continue; }
        if (this.isKw('IN', 1) || this.isKw('LIKE', 1) || this.isKw('GLOB', 1) || this.isKw('BETWEEN', 1)) {
          this.p++;
          not = true;
        } else break;
      }
      if (this.acceptKw('IN')) {
        this.expectOp('(');
        const list = [];
        if (this.isKw('SELECT')) {
          const q = this.parseCompound();
          this.expectOp(')');
          l = { k: 'insel', not, e: l, q };
          continue;
        }
        if (!this.isOp(')')) {
          do list.push(this.parseExpr()); while (this.acceptOp(','));
        }
        this.expectOp(')');
        l = { k: 'in', not, e: l, list };
        continue;
      }
      if (this.isKw('LIKE') || this.isKw('GLOB')) {
        const glob = this.next().v === 'GLOB';
        const pat = this.parseComparison();
        let esc = null;
        if (this.acceptKw('ESCAPE')) esc = this.parseComparison();
        l = { k: 'like', glob, not, e: l, pat, esc };
        continue;
      }
      if (this.acceptKw('BETWEEN')) {
        const lo = this.parseComparison();
        this.expectKw('AND');
        const hi = this.parseComparison();
        l = { k: 'between', not, e: l, lo, hi };
        continue;
      }
      if (not) this.err();
      break;
    }
    return l;
  }
  parseComparison() {
    let l = this.parseBit();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && ['<', '<=', '>', '>='].includes(t.v)) {
        this.p++;
        l = { k: 'cmp', op: t.v, l, r: this.parseBit() };
      } else break;
    }
    return l;
  }
  parseBit() {
    let l = this.parseAdd();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && ['&', '|', '<<', '>>'].includes(t.v)) {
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
    let l = this.parseConcat();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '*' || t.v === '/' || t.v === '%')) {
        this.p++;
        l = { k: 'bin', op: t.v, l, r: this.parseConcat() };
      } else break;
    }
    return l;
  }
  parseConcat() {
    let l = this.parseUnary();
    while (this.acceptOp('||')) l = { k: 'bin', op: '||', l, r: this.parseUnary() };
    return l;
  }
  parseUnary() {
    if (this.acceptOp('-')) return { k: 'neg', e: this.parseUnary() };
    if (this.acceptOp('+')) return { k: 'pos', e: this.parseUnary() };
    if (this.acceptOp('~')) return { k: 'bnot', e: this.parseUnary() };
    let e = this.parsePrimary();
    while (this.acceptKw('COLLATE')) {
      const t = this.next();
      if (t.t !== 'id' && t.t !== 'str') { this.p--; this.err(); }
      const coll = t.v.toUpperCase();
      if (!['BINARY', 'NOCASE', 'RTRIM'].includes(coll)) throw new Error('no such collation sequence: ' + t.v);
      e = { k: 'collate', e, coll };
    }
    return e;
  }
  parsePrimary() {
    const t = this.next();
    if (t.t === 'num') return { k: 'lit', v: t.v };
    if (t.t === 'str') return { k: 'lit', v: t.v };
    if (t.t === 'kw') {
      if (t.v === 'NULL') return { k: 'lit', v: null };
      if (t.v === 'CASE') return this.parseCase();
      if (t.v === 'EXISTS') {
        this.expectOp('(');
        const q = this.parseCompound();
        this.expectOp(')');
        return { k: 'exists', q };
      }
      if (t.v === 'CAST') {
        this.expectOp('(');
        const e = this.parseExpr();
        this.expectKw('AS');
        const parts = [];
        while (this.peek().t === 'id') parts.push(this.next().v);
        if (this.acceptOp('(')) {
          while (!this.isOp(')')) { if (this.peek().t === 'eof') this.err(); this.p++; }
          this.p++;
        }
        this.expectOp(')');
        return { k: 'cast', e, type: parts.join(' ').toUpperCase() };
      }
      this.p--;
      this.err();
    }
    if (t.t === 'op' && t.v === '(') {
      if (this.isKw('SELECT')) {
        const q = this.parseCompound();
        this.expectOp(')');
        return { k: 'subq', q };
      }
      const e = this.parseExpr();
      if (this.isOp(',')) this.err();
      this.expectOp(')');
      return e;
    }
    if (t.t === 'id') {
      if (this.isOp('(') && !t.quoted) {
        this.p++;
        const name = t.v.toUpperCase();
        let distinct = false, star = false;
        const args = [];
        if (this.acceptOp('*')) star = true;
        else if (!this.isOp(')')) {
          if (this.acceptKw('DISTINCT')) distinct = true;
          else this.acceptKw('ALL');
          do args.push(this.parseExpr()); while (this.acceptOp(','));
        }
        this.expectOp(')');
        return { k: 'fn', name, args, distinct, star };
      }
      if (this.isOp('.')) {
        this.p++;
        const c = this.ident();
        return { k: 'col', table: t.v, name: c };
      }
      if (!t.quoted) {
        const u = t.v.toUpperCase();
        if (u === 'TRUE') return { k: 'col', name: t.v, boolLit: 1 };
        if (u === 'FALSE') return { k: 'col', name: t.v, boolLit: 0 };
      }
      return { k: 'col', table: null, name: t.v, dq: t.quoted === 'dq' };
    }
    this.p--;
    this.err();
  }
  parseCase() {
    let base = null;
    if (!this.isKw('WHEN')) base = this.parseExpr();
    const whens = [];
    while (this.acceptKw('WHEN')) {
      const c = this.parseExpr();
      this.expectKw('THEN');
      whens.push([c, this.parseExpr()]);
    }
    if (!whens.length) this.err();
    let els = null;
    if (this.acceptKw('ELSE')) els = this.parseExpr();
    this.expectKw('END');
    return { k: 'case', base, whens, els };
  }
}

// ---------------------------------------------------------------- avaliação
function arith(op, a, b) {
  if (a === null || b === null) return null;
  a = toNumeric(a);
  b = toNumeric(b);
  const bothInt = typeof a === 'number' && typeof b === 'number';
  const x = nv(a), y = nv(b);
  switch (op) {
    case '+': case '-': case '*': {
      const r = op === '+' ? x + y : op === '-' ? x - y : x * y;
      if (bothInt) {
        if (Math.abs(r) >= 9223372036854775808) return mkReal(r);
        return r;
      }
      return mkReal(r);
    }
    case '/':
      if (bothInt) {
        if (y === 0) return null;
        return Math.trunc(x / y);
      }
      if (y === 0) return null;
      return mkReal(x / y);
    case '%': {
      const ix = Math.trunc(x), iy = Math.trunc(y);
      if (iy === 0) return null;
      const r = ix % iy;
      return bothInt ? r + 0 : mkReal(r + 0);
    }
  }
  throw new Error('bad op');
}

function bitop(op, a, b) {
  if (a === null || b === null) return null;
  const x = BigInt.asIntN(64, BigInt(Math.trunc(nv(toNumeric(a)))));
  const y = BigInt.asIntN(64, BigInt(Math.trunc(nv(toNumeric(b)))));
  let r;
  if (op === '&') r = x & y;
  else if (op === '|') r = x | y;
  else if (op === '<<') r = y < 0n ? (y <= -64n ? (x < 0n ? -1n : 0n) : x >> -y) : y >= 64n ? 0n : x << y;
  else r = y < 0n ? (y <= -64n ? 0n : x << -y) : y >= 64n ? (x < 0n ? -1n : 0n) : x >> y;
  return Number(BigInt.asIntN(64, r));
}

function compareOp(op, a, b) {
  if (a === null || b === null) return null;
  const c = cmpVal(a, b);
  switch (op) {
    case '=': return c === 0 ? 1 : 0;
    case '!=': return c !== 0 ? 1 : 0;
    case '<': return c < 0 ? 1 : 0;
    case '<=': return c <= 0 ? 1 : 0;
    case '>': return c > 0 ? 1 : 0;
    case '>=': return c >= 0 ? 1 : 0;
  }
}

function likeMatch(pat, str, esc) {
  const p = Array.from(pat), s = Array.from(str);
  const lower = (c) => (c >= 'A' && c <= 'Z' ? c.toLowerCase() : c);
  const memo = new Map();
  const rec = (i, j) => {
    const key = i * (s.length + 1) + j;
    if (memo.has(key)) return memo.get(key);
    let r;
    if (i === p.length) r = j === s.length;
    else {
      const c = p[i];
      if (esc !== null && c === esc) {
        if (i + 1 >= p.length) r = false;
        else r = j < s.length && lower(p[i + 1]) === lower(s[j]) && rec(i + 2, j + 1);
      } else if (c === '%') {
        r = false;
        for (let k = j; k <= s.length; k++) if (rec(i + 1, k)) { r = true; break; }
      } else if (c === '_') r = j < s.length && rec(i + 1, j + 1);
      else r = j < s.length && lower(c) === lower(s[j]) && rec(i + 1, j + 1);
    }
    memo.set(key, r);
    return r;
  };
  return rec(0, 0);
}

function globMatch(pat, str) {
  const p = Array.from(pat), s = Array.from(str);
  const memo = new Map();
  const rec = (i, j) => {
    const key = i * (s.length + 1) + j;
    if (memo.has(key)) return memo.get(key);
    let r;
    if (i === p.length) r = j === s.length;
    else {
      const c = p[i];
      if (c === '*') {
        r = false;
        for (let k = j; k <= s.length; k++) if (rec(i + 1, k)) { r = true; break; }
      } else if (c === '?') r = j < s.length && rec(i + 1, j + 1);
      else if (c === '[') {
        let k = i + 1, neg = false, ok = false;
        if (p[k] === '^') { neg = true; k++; }
        const ch = s[j];
        let first = true;
        while (k < p.length && (p[k] !== ']' || first)) {
          if (p[k + 1] === '-' && p[k + 2] !== undefined && p[k + 2] !== ']') {
            if (ch >= p[k] && ch <= p[k + 2]) ok = true;
            k += 3;
          } else {
            if (p[k] === ch) ok = true;
            k++;
          }
          first = false;
        }
        if (k >= p.length) r = false;
        else r = j < s.length && ok !== neg && rec(k + 1, j + 1);
      } else r = j < s.length && c === s[j] && rec(i + 1, j + 1);
    }
    memo.set(key, r);
    return r;
  };
  return rec(0, 0);
}

function toInt(v) {
  v = toNumeric(v);
  return Math.trunc(nv(v));
}

function substr(args) {
  const [sv, iv, nvl] = args;
  if (sv === null || iv === null || (args.length > 2 && nvl === null)) return null;
  const chars = Array.from(toText(sv));
  const len = chars.length;
  let p1 = toInt(iv);
  let p2 = args.length > 2 ? toInt(nvl) : 1e15;
  let negP2 = false;
  if (p2 < 0) { p2 = -p2; negP2 = true; }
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
    if (p1 < 0) { p2 += p1; p1 = 0; }
  }
  if (p1 + p2 > len) { p2 = len - p1; if (p2 < 0) p2 = 0; }
  return chars.slice(p1, p1 + p2).join('');
}

function callScalar(name, args) {
  const a = args;
  const need = (lo, hi = lo) => {
    if (a.length < lo || a.length > hi) throw new Error('wrong number of arguments to function ' + name.toLowerCase() + '()');
  };
  switch (name) {
    case 'COALESCE':
      if (a.length < 2) need(2, Infinity);
      for (const v of a) if (v !== null) return v;
      return null;
    case 'IFNULL':
      need(2);
      return a[0] !== null ? a[0] : a[1];
    case 'NULLIF':
      need(2);
      return a[0] !== null && a[1] !== null && cmpVal(a[0], a[1]) === 0 ? null : a[0];
    case 'ABS': {
      need(1);
      const v = a[0];
      if (v === null) return null;
      if (typeof v === 'number') return Math.abs(v) + 0;
      if (v instanceof Real) return mkReal(Math.abs(v.v));
      return mkReal(Math.abs(nv(textToNum(v))));
    }
    case 'LENGTH':
      need(1);
      if (a[0] === null) return null;
      return Array.from(toText(a[0])).length;
    case 'UPPER':
      need(1);
      return a[0] === null ? null : toText(a[0]).replace(/[a-z]/g, (c) => c.toUpperCase());
    case 'LOWER':
      need(1);
      return a[0] === null ? null : toText(a[0]).replace(/[A-Z]/g, (c) => c.toLowerCase());
    case 'SUBSTR': case 'SUBSTRING':
      need(2, 3);
      return substr(a);
    case 'TYPEOF':
      need(1);
      return a[0] === null ? 'null' : typeof a[0] === 'number' ? 'integer' : a[0] instanceof Real ? 'real' : 'text';
    case 'MIN': case 'MAX': {
      need(2, Infinity);
      let best = null;
      for (const v of a) {
        if (v === null) return null;
        if (best === null || (name === 'MIN' ? cmpVal(v, best) < 0 : cmpVal(v, best) > 0)) best = v;
      }
      return best;
    }
    case 'TRIM': case 'LTRIM': case 'RTRIM': {
      need(1, 2);
      if (a[0] === null || (a.length > 1 && a[1] === null)) return null;
      const s = Array.from(toText(a[0]));
      const set = new Set(a.length > 1 ? Array.from(toText(a[1])) : [' ']);
      let i = 0, j = s.length;
      if (name !== 'RTRIM') while (i < j && set.has(s[i])) i++;
      if (name !== 'LTRIM') while (j > i && set.has(s[j - 1])) j--;
      return s.slice(i, j).join('');
    }
    case 'REPLACE': {
      need(3);
      if (a.some((v) => v === null)) return null;
      const s = toText(a[0]), f = toText(a[1]), r = toText(a[2]);
      if (f === '') return s;
      return s.split(f).join(r);
    }
    case 'INSTR': {
      need(2);
      if (a[0] === null || a[1] === null) return null;
      const s = Array.from(toText(a[0])).join('\u0000');
      const hs = Array.from(toText(a[0])), nd = Array.from(toText(a[1]));
      for (let i = 0; i + nd.length <= hs.length; i++) {
        let ok = true;
        for (let k = 0; k < nd.length; k++) if (hs[i + k] !== nd[k]) { ok = false; break; }
        if (ok) return i + 1;
      }
      void s;
      return 0;
    }
    case 'ROUND': {
      need(1, 2);
      if (a[0] === null) return null;
      let d = a.length > 1 ? (a[1] === null ? 0 : toInt(a[1])) : 0;
      if (d < 0) d = 0;
      const x = nv(toNumeric(a[0]));
      const f = Math.pow(10, d);
      const r = Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9 * 0) / f;
      return mkReal(Number(r.toFixed(Math.min(d, 100))));
    }
    case 'SIGN': {
      need(1);
      if (a[0] === null) return null;
      const v = toNumeric(a[0]);
      return Math.sign(nv(v));
    }
    case 'IIF': {
      need(3);
      return truthy(a[0]) ? a[1] : a[2];
    }
  }
  throw new Error('no such function: ' + name.toLowerCase());
}

function castVal(v, type) {
  if (v === null) return null;
  if (/INT/.test(type)) {
    const n = toNumeric(v);
    return Math.trunc(nv(n)) + 0;
  }
  if (/CHAR|CLOB|TEXT/.test(type)) return toText(v);
  if (/REAL|FLOA|DOUB/.test(type)) return mkReal(nv(toNumeric(v)));
  if (type === '' || /BLOB/.test(type)) return v;
  // NUMERIC
  if (typeof v === 'string') {
    const n = textToNum(v);
    if (n instanceof Real && Number.isInteger(n.v) && Math.abs(n.v) < 9.2e18) return n.v;
    return n;
  }
  if (v instanceof Real && Number.isInteger(v.v) && Math.abs(v.v) < 9.2e18) return v.v;
  return v;
}

function collOf(e) {
  return e && e.k === 'collate' && e.coll !== 'BINARY' ? e.coll : null;
}
function collKey(v, coll) {
  if (typeof v !== 'string') return v;
  if (coll === 'NOCASE') return v.replace(/[A-Z]/g, (c) => c.toLowerCase());
  if (coll === 'RTRIM') return v.replace(/ +$/, '');
  return v;
}
function subRows(e, ncol) {
  if (!e.cache) {
    const rows = execQuery(e.tables, e.q);
    if (ncol !== null && rows.length && rows[0].length !== ncol) throw new Error('sub-select returns ' + rows[0].length + ' columns - expected ' + ncol);
    e.cache = rows;
  }
  return e.cache;
}

// ctx: { row: array of table rows (arrays or null), aggs: Map(node -> value) }
function evalExpr(e, ctx) {
  switch (e.k) {
    case 'lit': return e.v;
    case 'ref': {
      const r = ctx.row[e.ti];
      return r ? r[e.ci] : null;
    }
    case 'aggref': return ctx.aggs.get(e.agg);
    case 'or': {
      const a = truthy(evalExpr(e.l, ctx));
      if (a === true) return 1;
      const b = truthy(evalExpr(e.r, ctx));
      if (b === true) return 1;
      if (a === null || b === null) return null;
      return 0;
    }
    case 'and': {
      const a = truthy(evalExpr(e.l, ctx));
      if (a === false) return 0;
      const b = truthy(evalExpr(e.r, ctx));
      if (b === false) return 0;
      if (a === null || b === null) return null;
      return 1;
    }
    case 'not': {
      const a = truthy(evalExpr(e.e, ctx));
      return a === null ? null : a ? 0 : 1;
    }
    case 'cmp': {
      const coll = collOf(e.l) || collOf(e.r);
      let a = evalExpr(e.l, ctx), b = evalExpr(e.r, ctx);
      if (coll) { a = collKey(a, coll); b = collKey(b, coll); }
      return compareOp(e.op, a, b);
    }
    case 'is': {
      const a = evalExpr(e.l, ctx), b = evalExpr(e.r, ctx);
      let eq;
      if (a === null || b === null) eq = a === null && b === null;
      else eq = cmpVal(a, b) === 0;
      return eq !== e.not ? 1 : 0;
    }
    case 'in': {
      const v = evalExpr(e.e, ctx);
      if (e.list.length === 0) return e.not ? 1 : 0;
      if (v === null) return null;
      let sawNull = false;
      for (const it of e.list) {
        const w = evalExpr(it, ctx);
        if (w === null) { sawNull = true; continue; }
        if (cmpVal(v, w) === 0) return e.not ? 0 : 1;
      }
      if (sawNull) return null;
      return e.not ? 1 : 0;
    }
    case 'between': {
      const v = evalExpr(e.e, ctx);
      const lo = evalExpr(e.lo, ctx), hi = evalExpr(e.hi, ctx);
      const a = compareOp('>=', v, lo), b = compareOp('<=', v, hi);
      let r;
      if (a === 0 || b === 0) r = 0;
      else if (a === null || b === null) r = null;
      else r = 1;
      if (e.not) r = r === null ? null : 1 - r;
      return r;
    }
    case 'like': {
      const v = evalExpr(e.e, ctx), p = evalExpr(e.pat, ctx);
      let esc = null;
      if (e.esc) {
        const ev = evalExpr(e.esc, ctx);
        if (ev === null) return null;
        esc = toText(ev);
        if (Array.from(esc).length !== 1) throw new Error('ESCAPE expression must be a single character');
      }
      if (v === null || p === null) return null;
      const m = e.glob ? globMatch(toText(p), toText(v)) : likeMatch(toText(p), toText(v), esc);
      return (m !== e.not) ? 1 : 0;
    }
    case 'bin': {
      const a = evalExpr(e.l, ctx), b = evalExpr(e.r, ctx);
      if (e.op === '||') {
        if (a === null || b === null) return null;
        return toText(a) + toText(b);
      }
      if (e.op === '&' || e.op === '|' || e.op === '<<' || e.op === '>>') return bitop(e.op, a, b);
      return arith(e.op, a, b);
    }
    case 'neg': {
      const v = evalExpr(e.e, ctx);
      if (v === null) return null;
      const n = toNumeric(v);
      if (n instanceof Real) return mkReal(-n.v);
      return n === 0 ? 0 : -n;
    }
    case 'pos': return evalExpr(e.e, ctx);
    case 'bnot': {
      const v = evalExpr(e.e, ctx);
      if (v === null) return null;
      return Number(BigInt.asIntN(64, ~BigInt(Math.trunc(nv(toNumeric(v))))));
    }
    case 'case': {
      if (e.base) {
        const b = evalExpr(e.base, ctx);
        for (const [w, t] of e.whens) {
          const wv = evalExpr(w, ctx);
          if (b !== null && wv !== null && cmpVal(b, wv) === 0) return evalExpr(t, ctx);
        }
      } else {
        for (const [w, t] of e.whens) if (truthy(evalExpr(w, ctx)) === true) return evalExpr(t, ctx);
      }
      return e.els ? evalExpr(e.els, ctx) : null;
    }
    case 'cast': return castVal(evalExpr(e.e, ctx), e.type);
    case 'collate': return evalExpr(e.e, ctx);
    case 'subq': {
      const rows = subRows(e, 1);
      return rows.length ? rows[0][0] : null;
    }
    case 'exists': return subRows(e, null).length ? 1 : 0;
    case 'insel': {
      const rows = subRows(e, 1);
      const v = evalExpr(e.e, ctx);
      if (!rows.length) return e.not ? 1 : 0;
      if (v === null) return null;
      let sawNull = false;
      for (const r of rows) {
        if (r[0] === null) { sawNull = true; continue; }
        if (cmpVal(v, r[0]) === 0) return e.not ? 0 : 1;
      }
      if (sawNull) return null;
      return e.not ? 1 : 0;
    }
    case 'fn': return callScalar(e.name, e.args.map((x) => evalExpr(x, ctx)));
  }
  throw new Error('bad expression');
}

// ---------------------------------------------------------------- agregados
function newAgg(node) {
  return { node, count: 0, sum: 0, isInt: true, any: false, best: null, seen: node.distinct ? new Set() : null, parts: [] };
}

function stepAgg(st, ctx) {
  const node = st.node;
  if (node.star) { st.count++; return false; }
  const vals = node.args.map((a) => evalExpr(a, ctx));
  const v = vals[0];
  const name = node.name;
  if (v === null) return false;
  if (st.seen) {
    const k = valKey(v);
    if (st.seen.has(k)) return false;
    st.seen.add(k);
  }
  switch (name) {
    case 'COUNT': st.count++; return false;
    case 'SUM': case 'AVG': case 'TOTAL': {
      st.count++;
      let n;
      if (typeof v === 'string') {
        const t = textToNum(v);
        // valor numérico apenas se o texto todo for número
        if (/^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?\s*$/.test(v)) n = t;
        else n = mkReal(nv(t));
      } else n = v;
      if (n instanceof Real) st.isInt = false;
      const x = nv(n);
      if (st.isInt) st.sum += x;
      else {
        if (!st.kbn) { st.kbn = true; st.c = 0; }
        // soma de Kahan-Babuska-Neumaier (como o SQLite)
        const t = st.sum + x;
        if (Math.abs(st.sum) >= Math.abs(x)) st.c += (st.sum - t) + x;
        else st.c += (x - t) + st.sum;
        st.sum = t;
      }
      st.any = true;
      return false;
    }
    case 'MIN': case 'MAX': {
      if (st.best === null) { st.best = v; return true; }
      const c = cmpVal(v, st.best);
      if ((name === 'MIN' && c < 0) || (name === 'MAX' && c > 0)) { st.best = v; return true; }
      return false;
    }
    case 'GROUP_CONCAT': {
      let sep = ',';
      if (vals.length > 1) sep = vals[1] === null ? '' : toText(vals[1]);
      st.parts.push([toText(v), sep]);
      return false;
    }
  }
  return false;
}

function finalAgg(st) {
  const name = st.node.name;
  switch (name) {
    case 'COUNT': return st.count;
    case 'SUM':
      if (!st.any) return null;
      return st.isInt ? st.sum : mkReal(st.sum + (st.c || 0));
    case 'TOTAL': return mkReal(st.sum + (st.c || 0));
    case 'AVG': return st.count ? mkReal((st.sum + (st.c || 0)) / st.count) : null;
    case 'MIN': case 'MAX': return st.best;
    case 'GROUP_CONCAT': {
      if (!st.parts.length) return null;
      let s = st.parts[0][0];
      for (let i = 1; i < st.parts.length; i++) s += st.parts[i][1] + st.parts[i][0];
      return s;
    }
  }
}

// ---------------------------------------------------------------- binder
function lookupTable(tables, name) {
  if (Object.prototype.hasOwnProperty.call(tables, name)) return tables[name];
  const ln = name.toLowerCase();
  for (const k of Object.keys(tables)) if (k.toLowerCase() === ln) return tables[k];
  throw new Error('no such table: ' + name);
}

function isAggFnName(node) {
  if (node.k !== 'fn') return false;
  if (node.name === 'MIN' || node.name === 'MAX') return node.args.length === 1;
  if (node.name === 'COUNT') {
    if (node.star) return true;
    if (node.args.length !== 1) throw new Error('wrong number of arguments to function count()');
    return true;
  }
  if (node.name === 'GROUP_CONCAT') {
    if (node.args.length < 1 || node.args.length > 2) throw new Error('wrong number of arguments to function group_concat()');
    return true;
  }
  if (AGG.has(node.name)) {
    if (node.args.length !== 1 || node.star) throw new Error('wrong number of arguments to function ' + node.name.toLowerCase() + '()');
    return true;
  }
  return false;
}

function compileSelect(core, tables) {
  // escopo de tabelas
  const scope = [];
  if (core.from) {
    for (const ref of core.from) {
      const t = lookupTable(tables, ref.name);
      const name = (ref.alias || ref.name).toLowerCase();
      if (scope.some((s) => s.name === name)) throw new Error('ambiguous table name: ' + name);
      scope.push({
        name,
        columns: t.columns.slice(),
        lcols: t.columns.map((c) => String(c).toLowerCase()),
        rows: t.rows.map((r) => r.map(fromInput)),
        join: ref.join,
        on: ref.on,
        using: ref.using,
      });
    }
  }

  // expansão dos itens
  const items = [];
  for (const it of core.items) {
    if (it.star) {
      if (!scope.length) throw new Error('no tables specified');
      let found = false;
      scope.forEach((s, ti) => {
        if (it.table && s.name !== it.table.toLowerCase()) return;
        found = true;
        s.columns.forEach((c, ci) => items.push({ e: { k: 'ref', ti, ci }, name: String(c) }));
      });
      if (!found) throw new Error('no such table: ' + it.table);
    } else {
      let name = it.alias;
      if (name === null) {
        if (it.e.k === 'col') name = it.e.name;
        else name = it.text.map((t) => (t.t === 'str' ? "'" + t.v + "'" : t.t === 'num' ? String(nv(t.v)) : t.v)).join('');
      }
      items.push({ e: it.e, raw: true, name, alias: it.alias });
    }
  }

  const aliasMap = new Map();
  items.forEach((it, i) => {
    if (it.alias != null) {
      const k = it.alias.toLowerCase();
      if (!aliasMap.has(k)) aliasMap.set(k, i);
    }
  });

  const aggs = [];
  // resolve uma expressão; mode: { allowAgg, allowAlias, maxTable }
  const resolve = (e, mode, inAgg = false) => {
    switch (e.k) {
      case 'lit': case 'ref': return e;
      case 'subq': case 'exists': return { ...e, tables };
      case 'insel': return { ...e, tables, e: resolve(e.e, mode, inAgg) };
      case 'col': {
        if (e.boolLit !== undefined) {
          // TRUE/FALSE, a não ser que exista coluna com esse nome
          const r = tryCol(e, mode);
          return r || { k: 'lit', v: e.boolLit };
        }
        const r = tryCol(e, mode);
        if (r) return r;
        if (!e.table && mode.allowAlias && aliasMap.has(e.name.toLowerCase())) {
          const idx = aliasMap.get(e.name.toLowerCase());
          if (mode.aliasStack && mode.aliasStack.has(idx)) throw new Error('circular alias');
          const st = new Set(mode.aliasStack || []);
          st.add(idx);
          const res = resolve(items[idx].e, { ...mode, aliasStack: st }, inAgg);
          if (!mode.allowAgg && containsAgg(res)) throw new Error('misuse of aliased aggregate ' + e.name);
          return res;
        }
        if (e.dq && !e.table) return { k: 'lit', v: e.name };
        throw new Error('no such column: ' + (e.table ? e.table + '.' : '') + e.name);
      }
      case 'fn': {
        if (isAggFnName(e)) {
          if (!mode.allowAgg) throw new Error('misuse of aggregate function ' + e.name.toLowerCase() + '()');
          if (inAgg) throw new Error('misuse of aggregate function ' + e.name.toLowerCase() + '()');
          const node = { ...e, args: e.args.map((a) => resolve(a, mode, true)) };
          aggs.push(node);
          return { k: 'aggref', agg: node };
        }
        if (e.distinct || e.star) throw new Error('syntax error');
        return { ...e, args: e.args.map((a) => resolve(a, mode, inAgg)) };
      }
      default: {
        const out = { ...e };
        for (const key of ['l', 'r', 'e', 'lo', 'hi', 'pat', 'esc', 'base', 'els']) {
          if (e[key]) out[key] = resolve(e[key], mode, inAgg);
        }
        if (e.list) out.list = e.list.map((x) => resolve(x, mode, inAgg));
        if (e.whens) out.whens = e.whens.map(([w, t]) => [resolve(w, mode, inAgg), resolve(t, mode, inAgg)]);
        return out;
      }
    }
  };
  const tryCol = (e, mode) => {
    const lname = e.name.toLowerCase();
    const limit = mode.maxTable === undefined ? scope.length : mode.maxTable;
    if (e.table) {
      const lt = e.table.toLowerCase();
      for (let ti = 0; ti < limit; ti++) {
        const s = scope[ti];
        if (s.name !== lt) continue;
        const ci = s.lcols.indexOf(lname);
        if (ci < 0) throw new Error('no such column: ' + e.table + '.' + e.name);
        return { k: 'ref', ti, ci };
      }
      if (e.boolLit !== undefined) return null;
      throw new Error('no such column: ' + e.table + '.' + e.name);
    }
    let found = null;
    for (let ti = 0; ti < limit; ti++) {
      const ci = scope[ti].lcols.indexOf(lname);
      if (ci >= 0) {
        if (found) {
          // colunas de USING são fundidas
          if (mode.usingMerged && mode.usingMerged(found, { ti, ci })) continue;
          throw new Error('ambiguous column name: ' + e.name);
        }
        found = { k: 'ref', ti, ci };
      }
    }
    return found;
  };

  // USING: colunas de mesmo nome — a referência não qualificada usa a primeira tabela
  const usingCols = [];
  scope.forEach((s, ti) => {
    if (s.using) {
      for (const u of s.using) {
        const lu = u.toLowerCase();
        const ci = s.lcols.indexOf(lu);
        if (ci < 0) throw new Error('cannot join using column ' + u);
        let left = null;
        for (let tj = 0; tj < ti; tj++) {
          const cj = scope[tj].lcols.indexOf(lu);
          if (cj >= 0) { left = { ti: tj, ci: cj }; break; }
        }
        if (!left) throw new Error('cannot join using column ' + u);
        usingCols.push({ left, right: { ti, ci } });
      }
    }
  });
  const usingMerged = usingCols.length
    ? (a, b) => usingCols.some((u) => u.right.ti === b.ti && u.right.ci === b.ci && u.left.ti === a.ti && u.left.ci === a.ci)
    : null;
  // se houver USING, remover colunas duplicadas de '*'
  if (usingCols.length) {
    const drop = new Set(usingCols.map((u) => u.right.ti + ':' + u.right.ci));
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (!it.raw && it.e.k === 'ref' && drop.has(it.e.ti + ':' + it.e.ci) && !core.items.some((x) => x.star && x.table)) items.splice(i, 1);
    }
  }

  const baseMode = { allowAgg: false, allowAlias: true, usingMerged };

  // ON
  const joins = scope.map((s, ti) => {
    let on = s.on ? resolve(s.on, { ...baseMode, allowAlias: false, maxTable: ti + 1 }) : null;
    if (s.using) {
      for (const u of usingCols.filter((x) => x.right.ti === ti)) {
        const c = { k: 'cmp', op: '=', l: { k: 'ref', ...u.left }, r: { k: 'ref', ...u.right } };
        on = on ? { k: 'and', l: on, r: c } : c;
      }
    }
    return on;
  });

  const where = core.where ? resolve(core.where, baseMode) : null;
  // LEFT JOIN cujo lado direito o WHERE exige não nulo vira INNER JOIN (como no SQLite)
  if (where) scope.forEach((s, ti) => { if (s.join === 'left' && impliesNonNullRow(where, ti)) s.join = 'inner'; });

  // itens do resultado
  const aggMode = { allowAgg: true, allowAlias: true, usingMerged };
  for (const it of items) {
    if (it.raw) it.re = resolve(it.e, { ...aggMode, aliasStack: new Set() });
    else it.re = it.e;
  }

  let groupBy = null;
  if (core.groupBy) {
    groupBy = core.groupBy.map((g) => {
      const gi = intTerm(g);
      if (gi !== undefined) {
        if (gi < 1 || gi > items.length) throw new Error('GROUP BY term out of range');
        const r = items[gi - 1].re;
        if (containsAgg(r)) throw new Error('aggregate functions are not allowed in the GROUP BY clause');
        return r;
      }
      const r = resolve(g, { ...baseMode });
      return r;
    });
  }
  const having = core.having ? resolve(core.having, aggMode) : null;

  return { scope, joins, items, where, groupBy, having, aggs, distinct: core.distinct, resolve, aliasMap, aggMode };
}

// Termo inteiro constante em ORDER BY/GROUP BY (como o SQLite enxerga após o parser).
function intTerm(e) {
  if (e.k === 'lit') return typeof e.v === 'number' ? e.v : undefined;
  if (e.k === 'pos') return intTerm(e.e);
  if (e.k === 'neg') { const v = intTerm(e.e); return v === undefined ? undefined : -v; }
  if (e.k === 'is' && e.r.k === 'lit' && e.r.v === null && notNullConst(e.l)) return e.not ? 1 : 0;
  if (e.k === 'and' && falseConst(e)) return 0;
  return undefined;
}
function falseConst(e) {
  if (e.k === 'lit') return e.v === 0;
  if (e.k === 'is') return intTerm(e) === 0;
  if (e.k === 'and') return (falseConst(e.l) && !hasFn(e.r)) || (falseConst(e.r) && !hasFn(e.l));
  return false;
}
function hasFn(e) {
  if (!e || typeof e !== 'object') return false;
  if (Array.isArray(e)) return e.some(hasFn);
  if (e.k === 'fn') return true;
  for (const key of Object.keys(e)) if (typeof e[key] === 'object' && hasFn(e[key])) return true;
  return false;
}
function notNullConst(e) {
  if (e.k === 'lit') return e.v !== null;
  if (e.k === 'neg' || e.k === 'pos') return notNullConst(e.e);
  return intTerm(e) !== undefined;
}

function impliesNonNullRow(w, ti) {
  let p = w;
  if (p.k === 'is' && p.not && p.r.k === 'lit' && p.r.v === null) p = p.l;
  else {
    while (p.k === 'and') {
      if (impliesNonNullRow(p.l, ti)) return true;
      p = p.r;
    }
  }
  return walkNN(p, ti);
}
function walkNN(e, ti) {
  if (!e || typeof e !== 'object') return false;
  switch (e.k) {
    case 'ref': return e.ti === ti;
    case 'is': case 'fn': case 'case': case 'like': case 'lit': case 'aggref': case 'cast': return false;
    case 'and': case 'or': return walkNN(e.l, ti) && walkNN(e.r, ti);
    case 'in': return e.list.length > 0 && walkNN(e.e, ti);
    case 'between': return walkNN(e.e, ti);
    case 'cmp': case 'bin': return walkNN(e.l, ti) || walkNN(e.r, ti);
    case 'not': case 'neg': case 'pos': case 'bnot': return walkNN(e.e, ti);
  }
  return false;
}

function containsAgg(e) {
  if (!e || typeof e !== 'object') return false;
  if (e.k === 'aggref') return true;
  for (const key of ['l', 'r', 'e', 'lo', 'hi', 'pat', 'esc', 'base', 'els']) if (e[key] && containsAgg(e[key])) return true;
  if (e.args && e.args.some(containsAgg)) return true;
  if (e.list && e.list.some(containsAgg)) return true;
  if (e.whens && e.whens.some(([w, t]) => containsAgg(w) || containsAgg(t))) return true;
  return false;
}

// ---------------------------------------------------------------- execução
function refTables(e, set) {
  if (!e || typeof e !== 'object') return set;
  if (Array.isArray(e)) { for (const x of e) refTables(x, set); return set; }
  if (e.k === 'ref') { set.add(e.ti); return set; }
  if (e.k === 'aggref') return set;
  if (e.k === 'subq' || e.k === 'exists') { set.add(-1); return set; }
  for (const key of Object.keys(e)) if (key !== 'tables' && key !== 'q' && key !== 'cache' && typeof e[key] === 'object') refTables(e[key], set);
  return set;
}
function conjuncts(e, out) {
  if (!e) return out;
  if (e.k === 'and') { conjuncts(e.l, out); conjuncts(e.r, out); } else out.push(e);
  return out;
}

// Ordem de laço aproximando o planejador do SQLite: tabelas com mais restrições
// próprias (termos do WHERE/ON que só as referenciam) vão para fora.
function planOrder(c) {
  const n = c.scope.length;
  const order = c.scope.map((_, i) => i);
  if (n < 2 || c.scope.some((s) => s.join === 'left')) return order;
  const score = new Array(n).fill(0);
  const terms = conjuncts(c.where, []);
  c.joins.forEach((j) => conjuncts(j, terms));
  for (const t of terms) {
    const set = refTables(t, new Set());
    if (set.size === 1) score[[...set][0]]++;
  }
  order.sort((a, b) => score[b] - score[a] || a - b);
  return order;
}

function buildSourceRows(c) {
  let rows = [[]];
  if (!c.scope.length) return rows;
  const order = planOrder(c);
  if (order.some((v, i) => v !== i)) {
    // laço na ordem planejada; condições aplicadas quando todas as tabelas estão presentes
    const n = c.scope.length;
    const terms = [];
    c.joins.forEach((j) => conjuncts(j, terms));
    const placed = terms.map((t) => {
      const set = refTables(t, new Set());
      let at = 0;
      order.forEach((ti, pos) => { if (set.has(ti)) at = Math.max(at, pos); });
      return { t, at };
    });
    let partial = [new Array(n).fill(null)];
    order.forEach((ti, pos) => {
      const out = [];
      const mine = placed.filter((p) => p.at === pos);
      for (const left of partial) {
        for (const r of c.scope[ti].rows) {
          const combo = left.slice();
          combo[ti] = r;
          if (mine.some((p) => truthy(evalExpr(p.t, { row: combo })) !== true)) continue;
          out.push(combo);
        }
      }
      partial = out;
    });
    return partial;
  }
  c.scope.forEach((s, ti) => {
    const on = c.joins[ti];
    const out = [];
    for (const left of rows) {
      let matched = false;
      for (const r of s.rows) {
        const combo = left.concat([r]);
        if (on && truthy(evalExpr(on, { row: combo })) !== true) continue;
        matched = true;
        out.push(combo);
      }
      if (!matched && s.join === 'left') out.push(left.concat([null]));
    }
    rows = out;
  });
  return rows;
}

function cmpKeys(a, b, descs) {
  for (let i = 0; i < a.length; i++) {
    let c = cmpVal(a[i], b[i]);
    if (c !== 0) return descs && descs[i] ? -c : c;
  }
  return 0;
}

// Executa um SELECT simples. orderTerms: lista já interpretada (ou null).
function runCore(c, orderBy) {
  let src = buildSourceRows(c);
  if (c.where) src = src.filter((row) => truthy(evalExpr(c.where, { row })) === true);

  // termos do ORDER BY
  const isAgg = c.groupBy !== null || c.aggs.length > 0 || c.having !== null;
  let orderTerms = null;
  if (orderBy) {
    orderTerms = orderBy.map((o) => {
      const e = o.e;
      const oi = intTerm(e);
      if (oi !== undefined) {
        if (oi < 1 || oi > c.items.length) throw new Error('ORDER BY term out of range');
        return { col: oi - 1, desc: o.desc };
      }
      if (e.k === 'col' && !e.table && c.aliasMap.has(e.name.toLowerCase())) {
        return { col: c.aliasMap.get(e.name.toLowerCase()), desc: o.desc };
      }
      return { expr: c.resolve(e, { ...c.aggMode, allowAgg: isAgg, aliasStack: new Set() }), desc: o.desc, coll: collOf(e) };
    });
  }
  const out = []; // { vals, keys }

  const produce = (ctx) => {
    const vals = c.items.map((it) => evalExpr(it.re, ctx));
    const keys = orderTerms ? orderTerms.map((t) => (t.col !== undefined ? vals[t.col] : t.coll ? collKey(evalExpr(t.expr, ctx), t.coll) : evalExpr(t.expr, ctx))) : null;
    out.push({ vals, keys });
  };

  if (!isAgg) {
    for (const row of src) produce({ row, aggs: null });
  } else {
    const groups = [];
    const gmap = new Map();
    if (c.groupBy) {
      for (const row of src) {
        const gv = c.groupBy.map((g) => evalExpr(g, { row }));
        const k = rowKey(gv);
        let g = gmap.get(k);
        if (!g) { g = { gv, rows: [] }; gmap.set(k, g); groups.push(g); }
        g.rows.push(row);
      }
      groups.sort((a, b) => cmpKeys(a.gv, b.gv));
    } else {
      groups.push({ gv: [], rows: src });
    }
    const minmax = c.aggs.filter((a) => a.name === 'MIN' || a.name === 'MAX');
    const plainMM = minmax.filter((a) => !a.distinct);
    const special = plainMM.length ? plainMM[plainMM.length - 1] : minmax.length ? minmax[minmax.length - 1] : null;
    const nullRow = c.scope.map(() => null);
    for (const g of groups) {
      const states = c.aggs.map(newAgg);
      let rep = null;
      for (const row of g.rows) {
        const ctx = { row };
        let bestUpdated = false;
        if (special && special.distinct) {
          // comportamento observado no SQLite com min/max DISTINCT: empates e NULL também atualizam
          const st = states[c.aggs.indexOf(special)];
          const v = evalExpr(special.args[0], ctx);
          if (v === null || st.best === null || (special.name === 'MIN' ? cmpVal(v, st.best) <= 0 : cmpVal(v, st.best) >= 0)) bestUpdated = true;
        }
        states.forEach((st) => {
          const u = stepAgg(st, ctx);
          if (st.node === special && !special.distinct && (u || st.best === null)) bestUpdated = true;
        });
        if (rep === null || (special && bestUpdated)) rep = row;
      }
      const aggVals = new Map();
      states.forEach((st) => aggVals.set(st.node, finalAgg(st)));
      const ctx = { row: rep || nullRow, aggs: aggVals };
      if (c.having && truthy(evalExpr(c.having, ctx)) !== true) continue;
      produce(ctx);
    }
  }

  let res = out;
  if (c.distinct) {
    const seen = new Set();
    res = [];
    for (const r of out) {
      const k = rowKey(r.vals);
      if (seen.has(k)) continue;
      seen.add(k);
      res.push(r);
    }
  }
  if (orderTerms) {
    const descs = orderTerms.map((t) => t.desc);
    res = res.slice().sort((a, b) => cmpKeys(a.keys, b.keys, descs));
  }
  return res.map((r) => r.vals);
}

function evalLimit(e) {
  if (!e) return null;
  const v = evalExpr(e, { row: [], aggs: null });
  if (v === null) throw new Error('datatype mismatch');
  const n = toNumeric(v);
  if (n instanceof Real) {
    if (!Number.isInteger(n.v)) throw new Error('datatype mismatch');
    return n.v;
  }
  if (typeof v === 'string' && !/^\s*[+-]?\d+\s*$/.test(v)) throw new Error('datatype mismatch');
  return n;
}

function applyLimit(rows, q) {
  if (!q.limit) return rows;
  const lim = evalLimit(q.limit);
  let off = q.offset ? evalLimit(q.offset) : 0;
  if (off < 0) off = 0;
  if (lim < 0) return rows.slice(off);
  return rows.slice(off, off + lim);
}

function exprEqual(a, b) {
  return JSON.stringify(stripE(a)) === JSON.stringify(stripE(b));
}
function stripE(e) {
  if (e instanceof Real) return { real: e.v };
  if (Array.isArray(e)) return e.map(stripE);
  if (e && typeof e === 'object') {
    const o = {};
    for (const k of Object.keys(e)) {
      if (k === 'text') continue;
      let v = e[k];
      if ((k === 'name' || k === 'table') && typeof v === 'string') v = v.toLowerCase();
      o[k] = stripE(v);
    }
    return o;
  }
  return e;
}

export function query(tables, sql) {
  if (typeof sql !== 'string') throw new Error('sql must be a string');
  const q = new Parser(sql).parseStatement();
  return execQuery(tables, q).map((r) => r.map(toOutput));
}

function execQuery(tables, q) {

  if (q.selects.length === 1) {
    const c = compileSelect(q.selects[0], tables);
    const rows = runCore(c, q.orderBy);
    return applyLimit(rows, q);
  }

  // SELECT composto
  const compiled = q.selects.map((s) => compileSelect(s, tables));
  const ncol = compiled[0].items.length;
  for (const c of compiled) {
    if (c.items.length !== ncol) throw new Error('SELECTs to the left and right of UNION do not have the same number of result columns');
  }
  let orderTerms = null;
  if (q.orderBy) {
    orderTerms = q.orderBy.map((o) => {
      const e = o.e;
      const oi = intTerm(e);
      if (oi !== undefined) {
        if (oi < 1 || oi > ncol) throw new Error('ORDER BY term out of range');
        return { col: oi - 1, desc: o.desc };
      }
      for (const c of compiled) {
        if (e.k === 'col' && !e.table) {
          const ln = e.name.toLowerCase();
          if (c.aliasMap.has(ln)) return { col: c.aliasMap.get(ln), desc: o.desc };
        }
      }
      for (const c of compiled) {
        for (let i = 0; i < c.items.length; i++) {
          const it = c.items[i];
          if (it.raw && exprEqual(it.e, e)) return { col: i, desc: o.desc };
          if (e.k === 'col' && !it.raw) {
            // coluna de '*'
            const s = c.scope[it.e.ti];
            if (s.lcols[it.e.ci] === e.name.toLowerCase() && (!e.table || e.table.toLowerCase() === s.name)) return { col: i, desc: o.desc };
          }
          if (e.k === 'col' && it.raw && it.e.k === 'col' && it.alias == null &&
              it.e.name.toLowerCase() === e.name.toLowerCase() && (!e.table || (it.e.table && it.e.table.toLowerCase() === e.table.toLowerCase()))) {
            return { col: i, desc: o.desc };
          }
        }
      }
      throw new Error('ORDER BY term does not match any column in the result set');
    });
  }

  let rows = runCore(compiled[0], null);
  for (let i = 0; i < q.ops.length; i++) {
    const right = runCore(compiled[i + 1], null);
    const op = q.ops[i];
    if (op === 'UNION ALL') rows = rows.concat(right);
    else {
      const sortRows = (arr) => arr.sort((a, b) => cmpKeys(a, b));
      const dedupe = (arr) => {
        const seen = new Set(), res = [];
        for (const r of arr) { const k = rowKey(r); if (!seen.has(k)) { seen.add(k); res.push(r); } }
        return res;
      };
      if (op === 'UNION') rows = sortRows(dedupe(rows.concat(right)));
      else if (op === 'INTERSECT') {
        const rk = new Set(right.map(rowKey));
        rows = sortRows(dedupe(rows.filter((r) => rk.has(rowKey(r)))));
      } else {
        const rk = new Set(right.map(rowKey));
        rows = sortRows(dedupe(rows.filter((r) => !rk.has(rowKey(r)))));
      }
    }
  }
  if (orderTerms) {
    const descs = orderTerms.map((t) => t.desc);
    rows = rows
      .map((r) => ({ r, k: orderTerms.map((t) => r[t.col]) }))
      .sort((a, b) => cmpKeys(a.k, b.k, descs))
      .map((x) => x.r);
  }
  return applyLimit(rows, q);
}
