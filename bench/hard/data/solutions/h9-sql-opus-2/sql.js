// Mini motor SQL com semântica do SQLite (sem dependências).
// Representação interna: inteiro = number JS inteiro; real = instância de R; texto = string; NULL = null.

class R {
  constructor(v) { this.v = v; }
}

const isReal = (v) => v instanceof R;
const isInt = (v) => typeof v === 'number';
const isNum = (v) => typeof v === 'number' || v instanceof R;
const numOf = (v) => (v instanceof R ? v.v : v);

function mkInt(n) {
  if (!Number.isFinite(n)) return new R(n);
  if (Math.abs(n) >= 9223372036854775808) return new R(n);
  return n;
}

function fromInput(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isInteger(v) ? v : new R(v);
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  return String(v);
}

function toOutput(v) {
  if (v instanceof R) return v.v;
  return v;
}

// ---------- conversões ----------
const NUM_PREFIX = /^[ \t\n\r\f\v]*([+-]?(?:\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?)/;

function textToNumeric(s) {
  const m = NUM_PREFIX.exec(s);
  if (!m) return 0;
  const str = m[1];
  if (!/[.eE]/.test(str)) {
    const n = Number(str);
    if (Math.abs(n) < 9223372036854775808) return n;
    return new R(n);
  }
  return new R(Number(str));
}

function toNumeric(v) {
  if (v === null) return null;
  if (isNum(v)) return v;
  return textToNumeric(v);
}

function realToText(x) {
  if (Number.isNaN(x)) return 'NaN';
  if (x === Infinity) return 'Inf';
  if (x === -Infinity) return '-Inf';
  if (x === 0) return '0.0';
  let s = x.toPrecision(15);
  if (Number(s) !== x) s = x.toPrecision(17);
  // decompor
  let neg = false;
  if (s[0] === '-') { neg = true; s = s.slice(1); }
  let mant = s, exp = 0;
  const ei = s.indexOf('e');
  if (ei >= 0) { mant = s.slice(0, ei); exp = parseInt(s.slice(ei + 1), 10); }
  let digits = mant.replace('.', '');
  const dot = mant.indexOf('.');
  const intLen = dot >= 0 ? dot : mant.length;
  // normalizar: valor = 0.digits * 10^(intLen+exp)  -> remover zeros à esquerda
  let e10 = intLen + exp; // posição do ponto decimal em relação a digits
  while (digits.length > 1 && digits[0] === '0') { digits = digits.slice(1); e10--; }
  digits = digits.replace(/0+$/, '');
  if (digits === '') digits = '0';
  const sciExp = e10 - 1;
  let out;
  if (sciExp < -4 || sciExp >= 17) {
    const m = digits[0] + '.' + (digits.length > 1 ? digits.slice(1) : '0');
    const ae = Math.abs(sciExp);
    out = m + 'e' + (sciExp < 0 ? '-' : '+') + (ae < 10 ? '0' + ae : String(ae));
  } else if (e10 <= 0) {
    out = '0.' + '0'.repeat(-e10) + digits;
  } else if (e10 >= digits.length) {
    out = digits + '0'.repeat(e10 - digits.length) + '.0';
  } else {
    out = digits.slice(0, e10) + '.' + digits.slice(e10);
  }
  return (neg ? '-' : '') + out;
}

function toText(v) {
  if (v === null) return null;
  if (typeof v === 'string') return v;
  if (v instanceof R) return realToText(v.v);
  return String(v);
}

function truth(v) {
  // retorna null, true ou false
  if (v === null) return null;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof R) return v.v !== 0;
  return numOf(textToNumeric(v)) !== 0;
}

function toIntValue(v) {
  // CAST AS INTEGER
  if (v === null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof R) {
    const x = v.v;
    if (Number.isNaN(x)) return 0;
    if (x >= 9223372036854775807) return 9223372036854775807;
    if (x <= -9223372036854775808) return -9223372036854775808;
    return Math.trunc(x) + 0;
  }
  const m = /^[ \t\n\r\f\v]*([+-]?\d+)/.exec(v);
  if (!m) return 0;
  return Number(m[1]);
}

function toRealValue(v) {
  if (v === null) return null;
  if (v instanceof R) return v;
  if (typeof v === 'number') return new R(v);
  return new R(numOf(textToNumeric(v)));
}

// ---------- comparação ----------
function typeRank(v) {
  if (v === null) return 0;
  if (typeof v === 'string') return 2;
  return 1;
}

function cmpText(a, b) {
  if (a === b) return 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a.charCodeAt(i), y = b.charCodeAt(i);
    if (x !== y) {
      const xs = x >= 0xd800 && x <= 0xdfff, ys = y >= 0xd800 && y <= 0xdfff;
      if (xs !== ys) return xs ? 1 : -1;
      return x < y ? -1 : 1;
    }
  }
  return a.length < b.length ? -1 : a.length > b.length ? 1 : 0;
}

function cmpValues(a, b) {
  const ra = typeRank(a), rb = typeRank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 0) return 0;
  if (ra === 1) {
    const x = numOf(a), y = numOf(b);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  return cmpText(a, b);
}

function valKey(v) {
  if (v === null) return 'N';
  if (typeof v === 'string') return 's' + v;
  const x = numOf(v);
  return 'n' + (Object.is(x, -0) ? 0 : x);
}

// ---------- tokenizer ----------
const KEYWORDS = new Set([
  'SELECT', 'DISTINCT', 'ALL', 'FROM', 'WHERE', 'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC', 'LIMIT',
  'OFFSET', 'AS', 'JOIN', 'INNER', 'LEFT', 'OUTER', 'CROSS', 'ON', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN',
  'LIKE', 'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'UNION', 'INTERSECT', 'EXCEPT', 'CAST',
  'ESCAPE', 'GLOB', 'USING', 'NATURAL', 'EXISTS', 'COLLATE', 'NULLS', 'FIRST', 'LAST', 'RIGHT', 'FULL',
  'ISNULL', 'NOTNULL',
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
      const m = /^(?:0[xX][0-9a-fA-F]+|(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?)/.exec(sql.slice(i));
      const s = m[0];
      i += s.length;
      if (/[A-Za-z_]/.test(sql[i] || '')) throw new Error('unrecognized token: "' + s + sql[i] + '"');
      if (/^0[xX]/.test(s)) toks.push({ t: 'num', v: Number(BigInt.asIntN(64, BigInt(s))), real: false, text: s });
      else if (m[2] !== undefined || m[3] !== undefined || s[0] === '.') toks.push({ t: 'num', v: Number(s), real: true, text: s });
      else {
        const v = Number(s);
        if (v >= 9223372036854775808) toks.push({ t: 'num', v, real: true, text: s });
        else toks.push({ t: 'num', v, real: false, text: s });
      }
      continue;
    }
    if (c === "'") {
      let j = i + 1, s = '';
      for (;;) {
        if (j >= n) throw new Error('unrecognized token');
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
        if (j >= n) throw new Error('unrecognized token');
        if (sql[j] === close) {
          if (close !== ']' && sql[j + 1] === close) { s += close; j += 2; continue; }
          break;
        }
        s += sql[j++];
      }
      toks.push({ t: 'id', v: s, quoted: true });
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
    if ('+-*/%<>=(),.;&|~'.includes(c)) {
      toks.push({ t: 'op', v: c });
      i++;
      continue;
    }
    throw new Error('unrecognized token: "' + c + '"');
  }
  toks.push({ t: 'eof' });
  return toks;
}

// ---------- parser ----------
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
    throw new Error('near "' + (t.t === 'eof' ? '' : t.v) + '": syntax error');
  }
  ident() {
    const t = this.peek();
    if (t.t === 'id') { this.p++; return t.v; }
    this.err();
  }

  parseStatement() {
    const s = this.parseCompound();
    while (this.acceptOp(';'));
    if (this.peek().t !== 'eof') this.err();
    return s;
  }

  parseCompound() {
    let left = this.parseCore();
    const cores = [left];
    for (;;) {
      let op = null;
      if (this.isKw('UNION')) {
        this.p++;
        op = this.acceptKw('ALL') ? 'UNION ALL' : 'UNION';
      } else if (this.isKw('INTERSECT')) { this.p++; op = 'INTERSECT'; }
      else if (this.isKw('EXCEPT')) { this.p++; op = 'EXCEPT'; }
      else break;
      const right = this.parseCore();
      cores.push(right);
      left = { type: 'compound', op, left, right };
    }
    let orderBy = null, limit = null, offset = null;
    if (this.isKw('ORDER')) {
      this.p++;
      this.expectKw('BY');
      orderBy = this.parseOrderList();
    }
    if (this.acceptKw('LIMIT')) {
      limit = this.parseExpr();
      if (this.acceptKw('OFFSET')) offset = this.parseExpr();
      else if (this.acceptOp(',')) { offset = limit; limit = this.parseExpr(); }
    }
    left.orderBy = orderBy;
    left.limit = limit;
    left.offset = offset;
    return left;
  }

  parseOrderList() {
    const list = [];
    do {
      const e = this.parseExpr();
      let desc = false;
      if (this.acceptKw('DESC')) desc = true;
      else this.acceptKw('ASC');
      let nulls = null;
      if (this.acceptKw('NULLS')) {
        if (this.acceptKw('FIRST')) nulls = 'first';
        else { this.expectKw('LAST'); nulls = 'last'; }
      }
      list.push({ e, desc, nulls });
    } while (this.acceptOp(','));
    return list;
  }

  parseCore() {
    this.expectKw('SELECT');
    let distinct = false;
    if (this.acceptKw('DISTINCT')) distinct = true;
    else this.acceptKw('ALL');
    const items = [];
    do {
      if (this.isOp('*')) {
        this.p++;
        items.push({ star: true });
      } else if (this.peek().t === 'id' && this.isOp('.', 1) && this.isOp('*', 2)) {
        const tn = this.next().v;
        this.p += 2;
        items.push({ star: true, table: tn });
      } else {
        const start = this.p;
        const e = this.parseExpr();
        let alias = null;
        if (this.acceptKw('AS')) {
          const t = this.next();
          if (t.t === 'id' || t.t === 'str') alias = t.v;
          else { this.p--; this.err(); }
        } else if (this.peek().t === 'id') alias = this.next().v;
        else if (this.peek().t === 'str') alias = this.next().v;
        items.push({ e, alias, text: this.tokText(start, this.p) });
      }
    } while (this.acceptOp(','));
    let from = null;
    if (this.acceptKw('FROM')) from = this.parseFrom();
    let where = null, groupBy = null, having = null;
    if (this.acceptKw('WHERE')) where = this.parseExpr();
    if (this.isKw('GROUP')) {
      this.p++;
      this.expectKw('BY');
      groupBy = [];
      do groupBy.push(this.parseExpr()); while (this.acceptOp(','));
    }
    if (this.acceptKw('HAVING')) having = this.parseExpr();
    return { type: 'select', distinct, items, from, where, groupBy, having };
  }

  tokText(a, b) {
    return this.toks.slice(a, b).map((t) => (t.t === 'str' ? "'" + t.v + "'" : t.t === 'num' ? t.text : t.v)).join(' ');
  }

  parseTableRef() {
    if (this.isOp('(')) {
      this.p++;
      const sub = this.parseCompound();
      this.expectOp(')');
      let alias = null;
      if (this.acceptKw('AS')) alias = this.ident();
      else if (this.peek().t === 'id') alias = this.next().v;
      return { sub, alias };
    }
    const name = this.ident();
    let alias = null;
    if (this.acceptKw('AS')) alias = this.ident();
    else if (this.peek().t === 'id') alias = this.next().v;
    return { name, alias };
  }

  parseFrom() {
    const list = [];
    const first = this.parseTableRef();
    first.join = 'first';
    list.push(first);
    for (;;) {
      let join = null, natural = false;
      if (this.acceptOp(',')) join = 'cross';
      else {
        if (this.acceptKw('NATURAL')) natural = true;
        if (this.acceptKw('JOIN')) join = 'inner';
        else if (this.isKw('INNER') && this.isKw('JOIN', 1)) { this.p += 2; join = 'inner'; }
        else if (this.isKw('CROSS') && this.isKw('JOIN', 1)) { this.p += 2; join = 'inner'; }
        else if (this.isKw('LEFT')) {
          this.p++;
          this.acceptKw('OUTER');
          this.expectKw('JOIN');
          join = 'left';
        } else if (natural) this.err();
        else break;
      }
      const ref = this.parseTableRef();
      ref.join = join;
      ref.natural = natural;
      if (join !== 'cross') {
        if (this.acceptKw('ON')) ref.on = this.parseExpr();
        else if (this.acceptKw('USING')) {
          this.expectOp('(');
          ref.using = [];
          do ref.using.push(this.ident()); while (this.acceptOp(','));
          this.expectOp(')');
        }
      }
      list.push(ref);
    }
    return list;
  }

  // precedência (estilo lemon do SQLite)
  parseExpr() { return this.parseP(1); }
  binPrec() {
    const t = this.peek();
    if (t.t === 'kw') {
      switch (t.v) {
        case 'OR': return 1;
        case 'AND': return 2;
        case 'IS': case 'ISNULL': case 'NOTNULL': case 'IN': case 'LIKE': case 'GLOB': case 'BETWEEN': return 4;
        case 'NOT':
          if (this.isKw('IN', 1) || this.isKw('LIKE', 1) || this.isKw('BETWEEN', 1) || this.isKw('GLOB', 1) || this.isKw('NULL', 1)) return 4;
          return 0;
      }
      return 0;
    }
    if (t.t !== 'op') return 0;
    switch (t.v) {
      case '=': case '==': case '!=': case '<>': return 4;
      case '<': case '<=': case '>': case '>=': return 5;
      case '&': case '|': case '<<': case '>>': return 6;
      case '+': case '-': return 7;
      case '*': case '/': case '%': return 8;
      case '||': return 9;
    }
    return 0;
  }
  parseP(min) {
    let l;
    if (this.acceptKw('NOT')) l = { k: 'not', e: this.parseP(3) };
    else l = this.parseUnary();
    for (;;) {
      const p = this.binPrec();
      if (!p || p < min) break;
      const t = this.next();
      if (t.t === 'op') {
        const r = this.parseP(p + 1);
        if (p === 4 || p === 5) {
          const op = t.v === '==' ? '=' : t.v === '<>' ? '!=' : t.v;
          l = { k: 'cmp', op, l, r };
        } else if (p === 6) l = { k: 'bit', op: t.v, l, r };
        else if (p === 9) l = { k: 'concat', l, r };
        else l = { k: 'arith', op: t.v, l, r };
        continue;
      }
      if (t.v === 'OR') { l = { k: 'or', l, r: this.parseP(2) }; continue; }
      if (t.v === 'AND') {
        const r = this.parseP(3);
        if (alwaysFalse(l) || alwaysFalse(r)) l = { k: 'lit', v: 0, intLit: true };
        else l = { k: 'and', l, r };
        continue;
      }
      if (t.v === 'ISNULL') { l = foldIsNull(l, false); continue; }
      if (t.v === 'NOTNULL') { l = foldIsNull(l, true); continue; }
      if (t.v === 'IS') {
        const not = this.acceptKw('NOT');
        const r = this.parseP(5);
        if (r.k === 'lit' && r.v === null && r.nullLit) l = foldIsNull(l, not);
        else l = { k: 'is', not, l, r };
        continue;
      }
      let not = false, kw = t.v;
      if (kw === 'NOT') { not = true; kw = this.next().v; }
      if (kw === 'NULL') { l = foldIsNull(l, true); continue; }
      if (kw === 'IN') {
        this.expectOp('(');
        if (this.isKw('SELECT')) {
          const sub = this.parseCompound();
          this.expectOp(')');
          l = { k: 'insub', not, e: l, sub };
          continue;
        }
        const list = [];
        if (!this.isOp(')')) {
          do list.push(this.parseExpr()); while (this.acceptOp(','));
        }
        this.expectOp(')');
        l = { k: 'in', not, e: l, list };
        continue;
      }
      if (kw === 'LIKE' || kw === 'GLOB') {
        const pat = this.parseP(5);
        let esc = null;
        if (this.acceptKw('ESCAPE')) esc = this.parseP(5);
        l = { k: kw === 'GLOB' ? 'glob' : 'like', not, e: l, pat, esc };
        continue;
      }
      if (kw === 'BETWEEN') {
        const lo = this.parseP(4);
        this.expectKw('AND');
        const hi = this.parseP(5);
        l = { k: 'between', not, e: l, lo, hi };
        continue;
      }
      this.err();
    }
    return l;
  }
  parseUnary() {
    if (this.acceptOp('-')) {
      const e = this.parseUnary();
      return { k: 'neg', e };
    }
    if (this.acceptOp('+')) return { k: 'pos', e: this.parseUnary() };
    if (this.acceptOp('~')) return { k: 'bnot', e: this.parseUnary() };
    let e = this.parsePrimary();
    while (this.acceptKw('COLLATE')) {
      const c = this.ident();
      e = { k: 'collate', e, coll: c.toUpperCase() };
    }
    return e;
  }
  parsePrimary() {
    const t = this.next();
    if (t.t === 'num') return { k: 'lit', v: t.real ? new R(t.v) : t.v, intLit: !t.real };
    if (t.t === 'str') return { k: 'lit', v: t.v, strLit: true };
    if (t.t === 'kw') {
      if (t.v === 'NULL') return { k: 'lit', v: null, nullLit: true };
      if (t.v === 'CASE') {
        let base = null;
        if (!this.isKw('WHEN')) base = this.parseExpr();
        const whens = [];
        while (this.acceptKw('WHEN')) {
          const w = this.parseExpr();
          this.expectKw('THEN');
          whens.push([w, this.parseExpr()]);
        }
        if (!whens.length) this.err();
        let els = null;
        if (this.acceptKw('ELSE')) els = this.parseExpr();
        this.expectKw('END');
        return { k: 'case', base, whens, els };
      }
      if (t.v === 'CAST') {
        this.expectOp('(');
        const e = this.parseExpr();
        this.expectKw('AS');
        let type = '';
        while (this.peek().t === 'id') type += this.next().v + ' ';
        if (this.acceptOp('(')) {
          while (!this.isOp(')')) this.next();
          this.expectOp(')');
        }
        this.expectOp(')');
        return { k: 'cast', e, type: type.trim().toUpperCase() };
      }
      if (t.v === 'EXISTS' || (t.v === 'NOT' && this.isKw('EXISTS'))) {
        this.p--;
        this.err();
      }
      if (t.v === 'EXISTS') this.err();
      this.p--;
      this.err();
    }
    if (t.t === 'op' && t.v === '(') {
      if (this.isKw('SELECT')) {
        const sub = this.parseCompound();
        this.expectOp(')');
        return { k: 'subq', sub };
      }
      const e = this.parseExpr();
      if (this.isOp(',')) {
        this.err();
      }
      this.expectOp(')');
      return e;
    }
    if (t.t === 'id') {
      if (this.isOp('(') && !t.quoted) {
        this.p++;
        const name = t.v.toLowerCase();
        if (this.acceptOp('*')) {
          this.expectOp(')');
          return { k: 'fn', name, args: [], star: true };
        }
        let distinct = false;
        if (this.acceptKw('DISTINCT')) distinct = true;
        else this.acceptKw('ALL');
        const args = [];
        if (!this.isOp(')')) {
          do args.push(this.parseExpr()); while (this.acceptOp(','));
        }
        this.expectOp(')');
        return { k: 'fn', name, args, distinct };
      }
      if (this.isOp('.')) {
        this.p++;
        const col = this.ident();
        return { k: 'col', table: t.v, name: col };
      }
      return { k: 'col', table: null, name: t.v };
    }
    this.p--;
    this.err();
  }
}

function alwaysFalse(e) {
  if (e.weak) return false;
  const v = intLiteralValue(e);
  return v !== undefined && v === 0;
}

function intLiteralValue(e) {
  if (e.k === 'lit' && e.intLit) return e.v;
  if (e.k === 'neg') {
    const v = intLiteralValue(e.e);
    return v === undefined ? undefined : -v;
  }
  if (e.k === 'pos') return intLiteralValue(e.e);
  return undefined;
}

function foldIsNull(e, not) {
  if (e.k === 'neg' && e.e.k === 'lit' && e.e.v !== null && typeof e.e.v !== 'string') {
    return { k: 'lit', v: not ? 1 : 0, intLit: true, weak: true };
  }
  if (e.k === 'lit') {
    if (e.v === null) return { k: 'isnull', not, e };
    return { k: 'lit', v: not ? 1 : 0, intLit: true };
  }
  return { k: 'isnull', not, e };
}

// ---------- funções ----------
const AGG = new Set(['count', 'sum', 'avg', 'min', 'max', 'total', 'group_concat', 'string_agg']);

function isAggCall(e) {
  if (e.k !== 'fn' || !AGG.has(e.name)) return false;
  if ((e.name === 'min' || e.name === 'max') && e.args.length !== 1) return false;
  return true;
}

function likeMatch(pat, str, esc, caseInsensitive) {
  const P = Array.from(pat), S = Array.from(str);
  const low = (c) => (caseInsensitive && c >= 'A' && c <= 'Z' ? String.fromCharCode(c.charCodeAt(0) + 32) : c);
  // DP com memo
  const memo = new Map();
  function m(pi, si) {
    const key = pi * (S.length + 1) + si;
    if (memo.has(key)) return memo.get(key);
    let res;
    if (pi === P.length) res = si === S.length;
    else {
      const c = P[pi];
      if (esc !== null && c === esc) {
        const nc = P[pi + 1];
        if (nc === undefined) res = false;
        else res = si < S.length && low(S[si]) === low(nc) && m(pi + 2, si + 1);
      } else if (c === '%') {
        res = false;
        for (let k = si; k <= S.length; k++) if (m(pi + 1, k)) { res = true; break; }
      } else if (c === '_') res = si < S.length && m(pi + 1, si + 1);
      else res = si < S.length && low(S[si]) === low(c) && m(pi + 1, si + 1);
    }
    memo.set(key, res);
    return res;
  }
  return m(0, 0);
}

function globMatch(pat, str) {
  const P = Array.from(pat), S = Array.from(str);
  const memo = new Map();
  function m(pi, si) {
    const key = pi * (S.length + 1) + si;
    if (memo.has(key)) return memo.get(key);
    let res;
    if (pi === P.length) res = si === S.length;
    else {
      const c = P[pi];
      if (c === '*') {
        res = false;
        for (let k = si; k <= S.length; k++) if (m(pi + 1, k)) { res = true; break; }
      } else if (c === '?') res = si < S.length && m(pi + 1, si + 1);
      else if (c === '[') {
        let j = pi + 1, neg = false;
        if (P[j] === '^') { neg = true; j++; }
        const set = [];
        if (P[j] === ']') { set.push([']', ']']); j++; }
        while (j < P.length && P[j] !== ']') {
          if (P[j + 1] === '-' && P[j + 2] !== undefined && P[j + 2] !== ']') { set.push([P[j], P[j + 2]]); j += 3; }
          else { set.push([P[j], P[j]]); j++; }
        }
        if (j >= P.length || si >= S.length) res = false;
        else {
          const ch = S[si];
          let inSet = set.some(([a, b]) => ch >= a && ch <= b);
          if (neg) inSet = !inSet;
          res = inSet && m(j + 1, si + 1);
        }
      } else res = si < S.length && S[si] === c && m(pi + 1, si + 1);
    }
    memo.set(key, res);
    return res;
  }
  return m(0, 0);
}

function substrFn(args) {
  const [sv, iv, nv] = args;
  if (sv === null || iv === null || (args.length === 3 && nv === null)) return null;
  const s = Array.from(toText(sv));
  const len = s.length;
  let p1 = toIntValue(toNumeric(iv));
  let p2;
  let negP2 = false;
  if (args.length === 3) {
    p2 = toIntValue(toNumeric(nv));
    if (p2 < 0) { p2 = -p2; negP2 = true; }
  } else p2 = 1e18;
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
  if (p1 + p2 > len) {
    p2 = len - p1;
    if (p2 < 0) p2 = 0;
  }
  return s.slice(p1, p1 + p2).join('');
}

function asciiUpper(s) { return s.replace(/[a-z]+/g, (m) => m.toUpperCase()); }
function asciiLower(s) { return s.replace(/[A-Z]+/g, (m) => m.toLowerCase()); }

function roundFn(args) {
  const [x, d] = args;
  if (x === null) return null;
  let n = d === undefined ? 0 : d === null ? null : toIntValue(toNumeric(d));
  if (n === null) return null;
  if (n > 30) n = 30;
  if (n < 0) n = 0;
  const v = numOf(toNumeric(x));
  if (n === 0) {
    const r = v < 0 ? -Math.round(-v) : Math.round(v);
    // round half away from zero
    const a = Math.abs(v);
    const f = Math.floor(a);
    const rr = a - f >= 0.5 ? f + 1 : f;
    return new R(v < 0 ? -rr : rr + 0 * r);
  }
  const s = Math.abs(v).toFixed(n);
  let res = Number(s);
  // corrigir arredondamento "half away from zero" via toPrecision
  const alt = Number((Math.abs(v) + 0).toPrecision(15));
  const s2 = Number(alt.toFixed(n));
  res = s2;
  return new R(v < 0 ? -res : res);
}

function trimFn(args, mode) {
  const [x, y] = args;
  if (x === null) return null;
  if (args.length > 1 && y === null) return null;
  const s = Array.from(toText(x));
  const set = new Set(args.length > 1 ? Array.from(toText(y)) : [' ']);
  let a = 0, b = s.length;
  if (mode !== 'r') while (a < b && set.has(s[a])) a++;
  if (mode !== 'l') while (b > a && set.has(s[b - 1])) b--;
  return s.slice(a, b).join('');
}

function quoteFn(v) {
  if (v === null) return 'NULL';
  if (typeof v === 'string') return "'" + v.replace(/'/g, "''") + "'";
  return toText(v);
}

function scalarFn(name, args) {
  const n = args.length;
  const need = (lo, hi = lo) => {
    if (n < lo || n > hi) throw new Error('wrong number of arguments to function ' + name + '()');
  };
  switch (name) {
    case 'coalesce':
      if (n < 2) throw new Error('wrong number of arguments to function coalesce()');
      for (const a of args) if (a !== null) return a;
      return null;
    case 'ifnull':
      need(2);
      return args[0] !== null ? args[0] : args[1];
    case 'nullif':
      need(2);
      if (args[0] !== null && args[1] !== null && cmpValues(args[0], args[1]) === 0) return null;
      return args[0];
    case 'abs': {
      need(1);
      const v = args[0];
      if (v === null) return null;
      if (typeof v === 'number') {
        if (v === -9223372036854775808) throw new Error('integer overflow');
        return Math.abs(v);
      }
      if (v instanceof R) return new R(Math.abs(v.v));
      return new R(Math.abs(numOf(textToNumeric(v))));
    }
    case 'length': {
      need(1);
      const v = args[0];
      if (v === null) return null;
      return Array.from(toText(v)).length;
    }
    case 'upper':
      need(1);
      return args[0] === null ? null : asciiUpper(toText(args[0]));
    case 'lower':
      need(1);
      return args[0] === null ? null : asciiLower(toText(args[0]));
    case 'substr':
    case 'substring':
      need(2, 3);
      return substrFn(args);
    case 'typeof': {
      need(1);
      const v = args[0];
      return v === null ? 'null' : typeof v === 'string' ? 'text' : v instanceof R ? 'real' : 'integer';
    }
    case 'min':
    case 'max': {
      if (n < 2) throw new Error('wrong number of arguments to function ' + name + '()');
      let best = args[0];
      for (const a of args) {
        if (a === null) return null;
        const c = cmpValues(a, best);
        if (name === 'min' ? c < 0 : c > 0) best = a;
      }
      return best;
    }
    case 'round':
      need(1, 2);
      return roundFn(args);
    case 'instr': {
      need(2);
      if (args[0] === null || args[1] === null) return null;
      const a = Array.from(toText(args[0])), b = toText(args[1]);
      const idx = toText(args[0]).indexOf(b);
      if (idx < 0) return 0;
      return Array.from(toText(args[0]).slice(0, idx)).length + 1 + 0 * a.length;
    }
    case 'replace': {
      need(3);
      if (args.some((a) => a === null)) return null;
      const s = toText(args[0]), f = toText(args[1]), r = toText(args[2]);
      if (f === '') return s;
      return s.split(f).join(r);
    }
    case 'trim':
      need(1, 2);
      return trimFn(args, 'b');
    case 'ltrim':
      need(1, 2);
      return trimFn(args, 'l');
    case 'rtrim':
      need(1, 2);
      return trimFn(args, 'r');
    case 'quote':
      need(1);
      return quoteFn(args[0]);
    case 'sign': {
      need(1);
      const v = args[0];
      if (v === null) return null;
      if (typeof v === 'string') return null;
      const x = numOf(v);
      return x > 0 ? 1 : x < 0 ? -1 : 0;
    }
    case 'iif':
      need(3);
      return args[0]; // tratado em eval
    default:
      throw new Error('no such function: ' + name);
  }
}

// ---------- avaliação ----------
function arith(op, a, b) {
  if (a === null || b === null) return null;
  a = toNumeric(a);
  b = toNumeric(b);
  const bothInt = isInt(a) && isInt(b);
  const x = numOf(a), y = numOf(b);
  switch (op) {
    case '+':
      if (bothInt) return mkInt(x + y);
      return new R(x + y);
    case '-':
      if (bothInt) return mkInt(x - y);
      return new R(x - y);
    case '*':
      if (bothInt) return mkInt(x * y);
      return new R(x * y);
    case '/':
      if (bothInt) {
        if (y === 0) return null;
        return mkInt(Math.trunc(x / y) + 0);
      }
      if (y === 0) return null;
      return new R(x / y);
    case '%': {
      const xi = bothInt ? x : toIntValue(a instanceof R ? a : a);
      const yi = bothInt ? y : toIntValue(b instanceof R ? b : b);
      if (yi === 0) return null;
      if (bothInt) {
        if (Number.isSafeInteger(x) && Number.isSafeInteger(y)) return (x % y) + 0;
        return Number(BigInt(x) % BigInt(y));
      }
      // operandos reais: SQLite converte para inteiro e devolve real
      const r = (Math.trunc(numOf(a)) % Math.trunc(numOf(b))) + 0;
      if (Math.trunc(numOf(b)) === 0) return null;
      return new R(r + 0 * xi * yi);
    }
  }
}

function bitop(op, a, b) {
  if (a === null || b === null) return null;
  const x = BigInt(toIntValue(toNumeric(a))), y = BigInt(toIntValue(toNumeric(b)));
  let r;
  switch (op) {
    case '&': r = x & y; break;
    case '|': r = x | y; break;
    case '<<':
      if (y < 0n) r = y <= -64n ? (x < 0n ? -1n : 0n) : x >> -y;
      else r = y >= 64n ? 0n : x << y;
      break;
    case '>>':
      if (y < 0n) r = y <= -64n ? 0n : x << -y;
      else r = y >= 64n ? (x < 0n ? -1n : 0n) : x >> y;
      break;
  }
  return Number(BigInt.asIntN(64, r));
}

function compareOp(op, a, b) {
  if (a === null || b === null) return null;
  const c = cmpValues(a, b);
  switch (op) {
    case '=': return c === 0 ? 1 : 0;
    case '!=': return c !== 0 ? 1 : 0;
    case '<': return c < 0 ? 1 : 0;
    case '<=': return c <= 0 ? 1 : 0;
    case '>': return c > 0 ? 1 : 0;
    case '>=': return c >= 0 ? 1 : 0;
  }
}

function boolVal(t) { return t === null ? null : t ? 1 : 0; }

// ctx: { row: array plano, aggs: array | null, outer: ctx | null }
function evalExpr(e, ctx) {
  switch (e.k) {
    case 'lit': return e.v;
    case 'col': {
      let c = ctx;
      for (let d = 0; d < e.depth; d++) c = c.outer;
      return c.row[e.idx];
    }
    case 'agg':
      return ctx.aggs[e.aggId];
    case 'alias':
      return evalExpr(e.e, ctx);
    case 'or': {
      const a = truth(evalExpr(e.l, ctx));
      if (a === true) return 1;
      const b = truth(evalExpr(e.r, ctx));
      if (b === true) return 1;
      if (a === null || b === null) return null;
      return 0;
    }
    case 'and': {
      const a = truth(evalExpr(e.l, ctx));
      if (a === false) return 0;
      const b = truth(evalExpr(e.r, ctx));
      if (b === false) return 0;
      if (a === null || b === null) return null;
      return 1;
    }
    case 'not': {
      const a = truth(evalExpr(e.e, ctx));
      return a === null ? null : a ? 0 : 1;
    }
    case 'cmp':
      return compareOp(e.op, evalExpr(e.l, ctx), evalExpr(e.r, ctx));
    case 'is': {
      const a = evalExpr(e.l, ctx), b = evalExpr(e.r, ctx);
      let eq;
      if (a === null || b === null) eq = a === null && b === null;
      else eq = cmpValues(a, b) === 0;
      return (e.not ? !eq : eq) ? 1 : 0;
    }
    case 'isnull': {
      const a = evalExpr(e.e, ctx);
      return ((a === null) !== e.not) ? 1 : 0;
    }
    case 'in': {
      const v = evalExpr(e.e, ctx);
      if (e.list.length === 0) return e.not ? 1 : 0;
      if (v === null) return null;
      let sawNull = false;
      for (const it of e.list) {
        const w = evalExpr(it, ctx);
        if (w === null) { sawNull = true; continue; }
        if (cmpValues(v, w) === 0) return e.not ? 0 : 1;
      }
      if (sawNull) return null;
      return e.not ? 1 : 0;
    }
    case 'insub': {
      const v = evalExpr(e.e, ctx);
      const rows = runSub(e, ctx);
      if (rows.length === 0) return e.not ? 1 : 0;
      if (v === null) return null;
      let sawNull = false;
      for (const r of rows) {
        const w = r[0];
        if (w === null) { sawNull = true; continue; }
        if (cmpValues(v, w) === 0) return e.not ? 0 : 1;
      }
      if (sawNull) return null;
      return e.not ? 1 : 0;
    }
    case 'subq': {
      const rows = runSub(e, ctx);
      return rows.length ? rows[0][0] : null;
    }
    case 'like':
    case 'glob': {
      const v = evalExpr(e.e, ctx), p = evalExpr(e.pat, ctx);
      let esc = null;
      if (e.esc) {
        const ev = evalExpr(e.esc, ctx);
        if (ev === null) return null;
        esc = toText(ev);
        if (Array.from(esc).length !== 1) throw new Error('ESCAPE expression must be a single character');
      }
      if (v === null || p === null) return null;
      const r = e.k === 'like' ? likeMatch(toText(p), toText(v), esc, true) : globMatch(toText(p), toText(v));
      return (r !== e.not) ? 1 : 0;
    }
    case 'between': {
      const v = evalExpr(e.e, ctx), lo = evalExpr(e.lo, ctx), hi = evalExpr(e.hi, ctx);
      const a = truth(compareOp('>=', v, lo)), b = truth(compareOp('<=', v, hi));
      let r;
      if (a === false || b === false) r = 0;
      else if (a === null || b === null) r = null;
      else r = 1;
      if (e.not) return r === null ? null : r ? 0 : 1;
      return r;
    }
    case 'arith':
      return arith(e.op, evalExpr(e.l, ctx), evalExpr(e.r, ctx));
    case 'bit':
      return bitop(e.op, evalExpr(e.l, ctx), evalExpr(e.r, ctx));
    case 'concat': {
      const a = evalExpr(e.l, ctx), b = evalExpr(e.r, ctx);
      if (a === null || b === null) return null;
      return toText(a) + toText(b);
    }
    case 'neg': {
      const v = evalExpr(e.e, ctx);
      if (v === null) return null;
      const n = toNumeric(v);
      if (typeof n === 'number') {
        if (n === -9223372036854775808) return new R(9223372036854775808);
        return 0 - n;
      }
      return new R(-n.v);
    }
    case 'pos':
      return evalExpr(e.e, ctx);
    case 'bnot': {
      const v = evalExpr(e.e, ctx);
      if (v === null) return null;
      return Number(BigInt.asIntN(64, ~BigInt(toIntValue(toNumeric(v)))));
    }
    case 'collate':
      return evalExpr(e.e, ctx);
    case 'case': {
      if (e.base) {
        const b = evalExpr(e.base, ctx);
        for (const [w, t] of e.whens) {
          const wv = evalExpr(w, ctx);
          if (b !== null && wv !== null && cmpValues(b, wv) === 0) return evalExpr(t, ctx);
        }
      } else {
        for (const [w, t] of e.whens) if (truth(evalExpr(w, ctx)) === true) return evalExpr(t, ctx);
      }
      return e.els ? evalExpr(e.els, ctx) : null;
    }
    case 'cast': {
      const v = evalExpr(e.e, ctx);
      if (v === null) return null;
      const t = e.type;
      if (t.includes('INT')) return toIntValue(v);
      if (t.includes('CHAR') || t.includes('CLOB') || t.includes('TEXT')) return toText(v);
      if (t.includes('BLOB') || t === '') return v;
      if (t.includes('REAL') || t.includes('FLOA') || t.includes('DOUB')) return toRealValue(v);
      // NUMERIC
      if (typeof v === 'string') {
        const s = v.trim();
        if (/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s)) {
          const n = textToNumeric(s);
          if (n instanceof R && Number.isInteger(n.v) && Math.abs(n.v) < 9007199254740992) return n.v;
          return n;
        }
        return textToNumeric(v);
      }
      if (v instanceof R && Number.isInteger(v.v) && Math.abs(v.v) < 9007199254740992) return v.v;
      return v;
    }
    case 'fn': {
      if (e.name === 'iif' || e.name === 'if') {
        if (e.args.length !== 3 && e.args.length !== 2) throw new Error('wrong number of arguments to function iif()');
        return truth(evalExpr(e.args[0], ctx)) === true ? evalExpr(e.args[1], ctx) : e.args[2] ? evalExpr(e.args[2], ctx) : null;
      }
      if (e.name === 'coalesce' || e.name === 'ifnull') {
        if (e.name === 'ifnull' && e.args.length !== 2) throw new Error('wrong number of arguments to function ifnull()');
        if (e.args.length < 2) throw new Error('wrong number of arguments to function coalesce()');
        for (const a of e.args) {
          const v = evalExpr(a, ctx);
          if (v !== null) return v;
        }
        return null;
      }
      return scalarFn(e.name, e.args.map((a) => evalExpr(a, ctx)));
    }
  }
  throw new Error('expressão desconhecida: ' + e.k);
}

function runSub(e, ctx) {
  if (e.correlated || !('cache' in e)) {
    const rows = execCompiled(e.compiled, ctx);
    if (!e.correlated) e.cache = rows;
    return rows;
  }
  return e.cache;
}

// ---------- agregação ----------
class AggState {
  constructor(node) {
    this.node = node;
    this.name = node.name;
    this.count = 0;
    this.seen = node.distinct ? new Set() : null;
    this.isum = 0;
    this.approx = false;
    this.rs = 0;
    this.rc = 0;
    this.best = undefined;
    this.parts = [];
    this.sep = undefined;
    this.bigi = null;
  }
  kbn(x) {
    const s = this.rs;
    const t = s + x;
    if (Math.abs(s) >= Math.abs(x)) this.rc += (s - t) + x;
    else this.rc += (x - t) + s;
    this.rs = t;
  }
  step(vals) {
    // retorna true se este passo atualizou min/max
    const name = this.name;
    if (this.node.star) { this.count++; return false; }
    const v = vals[0];
    if (name === 'group_concat' || name === 'string_agg') {
      if (v === null) return false;
      if (this.seen) {
        const k = valKey(v);
        if (this.seen.has(k)) return false;
        this.seen.add(k);
      }
      let sep = vals.length > 1 ? vals[1] : ',';
      if (this.count > 0) this.parts.push(sep === null ? '' : toText(sep));
      this.parts.push(toText(v));
      this.count++;
      return false;
    }
    if (v === null) return false;
    if (this.seen) {
      const k = valKey(v);
      if (this.seen.has(k)) return false;
      this.seen.add(k);
    }
    this.count++;
    switch (name) {
      case 'count':
        return false;
      case 'sum':
      case 'avg':
      case 'total':
        if (typeof v === 'number' && !this.approx) {
          const s = this.isum + v;
          if (!Number.isSafeInteger(s)) {
            const big = BigInt(this.isum) + BigInt(v);
            if (big > 9223372036854775807n || big < -9223372036854775808n) {
              this.overflow = true;
              this.approx = true;
              this.rs = 0; this.rc = 0;
              this.kbn(this.isum);
              this.kbn(v);
              return false;
            }
          }
          this.isum = s;
        } else {
          if (!this.approx) {
            this.approx = true;
            this.rs = 0; this.rc = 0;
            this.kbn(this.isum);
          }
          this.kbn(typeof v === 'number' ? v : v instanceof R ? v.v : numOf(textToNumeric(v)));
        }
        return false;
      case 'min':
      case 'max':
        if (this.best === undefined) { this.best = v; return true; }
        {
          const c = cmpValues(v, this.best);
          if (name === 'min' ? c < 0 : c > 0) { this.best = v; return true; }
        }
        return false;
    }
    return false;
  }
  result() {
    switch (this.name) {
      case 'count': return this.count;
      case 'sum':
        if (this.count === 0) return null;
        if (this.overflow && this.name === 'sum') throw new Error('integer overflow');
        return this.approx ? new R(this.rs + this.rc) : this.isum;
      case 'total':
        return new R(this.approx ? this.rs + this.rc : this.isum);
      case 'avg':
        if (this.count === 0) return null;
        return new R((this.approx ? this.rs + this.rc : this.isum) / this.count);
      case 'min':
      case 'max':
        return this.best === undefined ? null : this.best;
      case 'group_concat':
      case 'string_agg':
        return this.count === 0 ? null : this.parts.join('');
    }
  }
}

// ---------- compilação / resolução ----------
function lc(s) { return s.toLowerCase(); }

function exprEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (a instanceof R || b instanceof R) return a instanceof R && b instanceof R && a.v === b.v;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => !['compiled', 'cache', 'aggId', 'idx', 'depth', 'correlated'].includes(k));
  const kb = Object.keys(b).filter((k) => !['compiled', 'cache', 'aggId', 'idx', 'depth', 'correlated'].includes(k));
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    let x = a[k], y = b[k];
    if (k === 'name' || k === 'table') {
      x = typeof x === 'string' ? x.toLowerCase() : x;
      y = typeof y === 'string' ? y.toLowerCase() : y;
    }
    if (!exprEqual(x, y)) return false;
  }
  return true;
}

function cloneExpr(e) {
  if (e === null || typeof e !== 'object' || e instanceof R) return e;
  if (Array.isArray(e)) return e.map(cloneExpr);
  const o = {};
  for (const k of Object.keys(e)) {
    if (k === 'compiled' || k === 'cache') continue;
    o[k] = cloneExpr(e[k]);
  }
  return o;
}

// Scope: { sources: [{name(lc), alias(lc), columns:[lc], orig:[names], offset}], width, outer }
function lookupColumn(scope, table, name) {
  const tn = table ? lc(table) : null, cn = lc(name);
  let depth = 0;
  for (let s = scope; s; s = s.outer, depth++) {
    let found = null;
    for (const src of s.sources) {
      if (tn && src.key !== tn) continue;
      const i = src.columns.indexOf(cn);
      if (i >= 0) {
        if (found && !(src.usingHidden && src.usingHidden.has(cn))) {
          if (!found.dupOk) throw new Error('ambiguous column name: ' + (table ? table + '.' : '') + name);
        }
        if (!found) found = { idx: src.offset + i, depth, dupOk: !!(src.usingSet && src.usingSet.has(cn)) };
      }
    }
    if (found) return found;
    if (tn && s.sources.some((src) => src.key === tn)) break;
  }
  return null;
}

// Resolve uma expressão no lugar (retorna nova expressão).
// opts: { scope, aliases: [{name, e}] | null, allowAgg, aggList, inAgg }
function resolve(e, opts) {
  switch (e.k) {
    case 'lit': return e;
    case 'col': {
      const r = lookupColumn(opts.scope, e.table, e.name);
      if (r) return { k: 'col', table: e.table, name: e.name, idx: r.idx, depth: r.depth };
      if (!e.table && opts.aliases) {
        const a = opts.aliases.find((x) => x.name !== null && lc(x.name) === lc(e.name));
        if (a) {
          if (a.resolving) throw new Error('misuse of aliased expression ' + e.name);
          a.resolving = true;
          try {
            return { k: 'alias', e: resolve(cloneExpr(a.e), opts) };
          } finally {
            a.resolving = false;
          }
        }
      }
      if (!e.table && e.name && /^(true|false)$/i.test(e.name)) {
        return { k: 'lit', v: /^true$/i.test(e.name) ? 1 : 0 };
      }
      throw new Error('no such column: ' + (e.table ? e.table + '.' : '') + e.name);
    }
    case 'fn': {
      if (isAggCall(e)) {
        if (!opts.allowAgg) throw new Error('misuse of aggregate function ' + e.name + '()');
        if (opts.inAgg) throw new Error('misuse of aggregate function ' + e.name + '()');
        const argOpts = { ...opts, inAgg: true };
        if (e.name === 'count' && e.args.length > 1) throw new Error('wrong number of arguments to function count()');
        if ((e.name === 'sum' || e.name === 'avg' || e.name === 'total' || e.name === 'min' || e.name === 'max') && e.args.length !== 1)
          throw new Error('wrong number of arguments to function ' + e.name + '()');
        if (e.star && e.name !== 'count') throw new Error('wrong number of arguments to function ' + e.name + '()');
        if (e.distinct && e.args.length !== 1) throw new Error('DISTINCT aggregates must have exactly one argument');
        const node = {
          k: 'agg', name: e.name, distinct: !!e.distinct, star: !!e.star || (e.name === 'count' && e.args.length === 0),
          args: e.args.map((a) => resolve(a, argOpts)),
        };
        node.aggId = opts.aggList.length;
        opts.aggList.push(node);
        return node;
      }
      if (e.star) throw new Error('wrong number of arguments to function ' + e.name + '()');
      if (e.distinct) throw new Error('DISTINCT aggregates must have exactly one argument');
      return { ...e, args: e.args.map((a) => resolve(a, opts)) };
    }
    case 'insub':
    case 'subq': {
      const out = { ...e };
      if (e.k === 'insub') out.e = resolve(e.e, opts);
      out.compiled = compileQuery(e.sub, opts.scope);
      out.correlated = out.compiled.correlated;
      if (out.correlated) opts.scope.correlatedUse = true;
      if (e.k === 'insub' && out.compiled.ncols !== 1) throw new Error('sub-select returns ' + out.compiled.ncols + ' columns - expected 1');
      if (e.k === 'subq' && out.compiled.ncols !== 1) throw new Error('sub-select returns ' + out.compiled.ncols + ' columns - expected 1');
      return out;
    }
    default: {
      const o = { ...e };
      for (const k of ['l', 'r', 'e', 'pat', 'esc', 'lo', 'hi', 'base', 'els']) if (o[k]) o[k] = resolve(o[k], opts);
      if (o.list) o.list = o.list.map((x) => resolve(x, opts));
      if (o.whens) o.whens = o.whens.map(([w, t]) => [resolve(w, opts), resolve(t, opts)]);
      return o;
    }
  }
}

function hasColumnRef(e) {
  if (!e || typeof e !== 'object') return false;
  if (e.k === 'col' || e.k === 'agg' || e.k === 'subq' || e.k === 'insub') return true;
  if (e.k === 'fn' && isAggCall(e)) return true;
  for (const k of ['l', 'r', 'e', 'pat', 'esc', 'lo', 'hi', 'base', 'els']) if (e[k] && hasColumnRef(e[k])) return true;
  if (e.list && e.list.some(hasColumnRef)) return true;
  if (e.args && e.args.some(hasColumnRef)) return true;
  if (e.whens && e.whens.some(([a, b]) => hasColumnRef(a) || hasColumnRef(b))) return true;
  return false;
}

function exprRefsOuter(e, depth) {
  // verifica se a expressão resolvida referencia escopo externo (depth>=1)
  if (!e || typeof e !== 'object') return false;
  if (e.k === 'col') return e.depth > depth;
  for (const k of ['l', 'r', 'e', 'pat', 'esc', 'lo', 'hi', 'base', 'els']) if (e[k] && exprRefsOuter(e[k], depth)) return true;
  if (e.list && e.list.some((x) => exprRefsOuter(x, depth))) return true;
  if (e.args && e.args.some((x) => exprRefsOuter(x, depth))) return true;
  if (e.whens && e.whens.some(([a, b]) => exprRefsOuter(a, depth) || exprRefsOuter(b, depth))) return true;
  return false;
}

let TABLES = null;

function getTable(name) {
  const key = lc(name);
  for (const k of Object.keys(TABLES)) {
    if (lc(k) === key) return TABLES[k];
  }
  throw new Error('no such table: ' + name);
}

function exprName(item) {
  if (item.alias !== null && item.alias !== undefined) return item.alias;
  if (item.e.k === 'col') return item.e.name;
  return item.text;
}

function compileQuery(q, outerScope) {
  if (q.type === 'compound') return compileCompound(q, outerScope);
  return compileSelect(q, outerScope);
}

function compileCompound(q, outerScope) {
  // achatar
  const parts = [];
  const ops = [];
  (function flat(x) {
    if (x.type === 'compound') {
      flat(x.left);
      ops.push(x.op);
      parts.push(x.right);
    } else parts.push(x);
  })(q);
  if (q.orderBy) for (const p of parts) p.orderHint = q.orderBy;
  const compiled = parts.map((p) => compileSelect(p, outerScope));
  const ncols = compiled[0].ncols;
  for (const c of compiled) {
    if (c.ncols !== ncols) throw new Error('SELECTs to the left and right of ' + ops[0] + ' do not have the same number of result columns');
  }
  for (let i = 0; i < parts.length - 1; i++) {
    if (parts[i].orderBy || parts[i].limit) throw new Error('ORDER BY clause should come after ' + ops[i] + ' not before');
  }
  // ORDER BY do composto
  let order = null;
  if (q.orderBy) {
    order = q.orderBy.map((o) => {
      let idx = -1;
      const iv = intLiteralValue(o.e);
      if (iv !== undefined) {
        if (iv < 1 || iv > ncols) throw new Error('1st ORDER BY term out of range - should be between 1 and ' + ncols);
        idx = iv - 1;
      } else {
        let e = o.e;
        let coll = null;
        if (e.k === 'collate') { coll = e.coll; e = e.e; }
        for (let pi = 0; pi < compiled.length && idx < 0; pi++) {
          const names = compiled[pi].names;
          if (e.k === 'col' && !e.table) {
            const j = names.findIndex((n) => n !== null && lc(n) === lc(e.name));
            if (j >= 0) { idx = j; break; }
          }
          const items = compiled[pi].itemExprs;
          const j = items.findIndex((x) => x && exprEqual(x, e));
          if (j >= 0) idx = j;
        }
        if (idx < 0) throw new Error('1st ORDER BY term does not match any column in the result set');
        o = { ...o, coll };
      }
      return { idx, desc: o.desc, nulls: o.nulls, coll: o.coll || null };
    });
  }
  const correlated = compiled.some((c) => c.correlated);
  return {
    ncols,
    names: compiled[0].names,
    itemExprs: compiled[0].itemExprs,
    correlated,
    run(ctxOuter) {
      let rows = compiled[0].run(ctxOuter);
      for (let i = 0; i < ops.length; i++) {
        const right = compiled[i + 1].run(ctxOuter);
        const op = ops[i];
        if (op === 'UNION ALL') rows = rows.concat(right);
        else if (op === 'UNION') rows = sortDistinct(rows.concat(right));
        else if (op === 'INTERSECT') {
          const ks = new Set(right.map(rowKey));
          rows = sortDistinct(rows.filter((r) => ks.has(rowKey(r))));
        } else if (op === 'EXCEPT') {
          const ks = new Set(right.map(rowKey));
          rows = sortDistinct(rows.filter((r) => !ks.has(rowKey(r))));
        }
      }
      if (order) {
        rows = rows.map((r) => ({ r, keys: order.map((o) => r[o.idx]) }));
        sortKeyed(rows, order);
        rows = rows.map((x) => x.r);
      }
      return applyLimit(rows, q, ctxOuter);
    },
  };
}

function rowKey(r) { return r.map(valKey).join('\u0000'); }

function sortDistinct(rows) {
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    const k = rowKey(r);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  out.sort((a, b) => {
    for (let i = 0; i < a.length; i++) {
      const c = cmpValues(a[i], b[i]);
      if (c) return c;
    }
    return 0;
  });
  return out;
}

function cmpColl(a, b, coll) {
  if (coll === 'NOCASE' && typeof a === 'string' && typeof b === 'string') return cmpText(asciiLower(a), asciiLower(b));
  if (coll === 'RTRIM' && typeof a === 'string' && typeof b === 'string') return cmpText(a.replace(/ +$/, ''), b.replace(/ +$/, ''));
  return cmpValues(a, b);
}

function keyCmp(x, y, order) {
  for (let i = 0; i < order.length; i++) {
    const a = x.keys[i], b = y.keys[i];
    const o = order[i];
    if (a === null || b === null) {
      if (a === null && b === null) continue;
      const nullsFirst = o.nulls ? o.nulls === 'first' : !o.desc;
      return (a === null) === nullsFirst ? -1 : 1;
    }
    const c = cmpColl(a, b, o.coll);
    if (c) return o.desc ? -c : c;
  }
  return 0;
}

function sortKeyed(rows, order) {
  rows.sort((x, y) => {
    for (let i = 0; i < order.length; i++) {
      const a = x.keys[i], b = y.keys[i];
      const o = order[i];
      if (a === null || b === null) {
        if (a === null && b === null) continue;
        const nullsFirst = o.nulls ? o.nulls === 'first' : !o.desc;
        return (a === null) === nullsFirst ? -1 : 1;
      }
      let c = cmpColl(a, b, o.coll);
      if (c) return o.desc ? -c : c;
    }
    return 0;
  });
}

function evalLimitVal(e, ctx) {
  const v = evalExpr(resolve(e, { scope: { sources: [], outer: null }, aliases: null, allowAgg: false, aggList: [] }), ctx);
  if (v === null) throw new Error('datatype mismatch');
  const n = toNumeric(v);
  if (typeof v === 'string' && !/^\s*[+-]?\d+\s*$/.test(v)) throw new Error('datatype mismatch');
  if (n instanceof R) {
    if (!Number.isInteger(n.v)) throw new Error('datatype mismatch');
    return n.v;
  }
  return n;
}

function applyLimit(rows, q, ctx) {
  if (q.limit == null) return rows;
  let lim = evalLimitVal(q.limit, ctx || { row: [] });
  let off = q.offset ? evalLimitVal(q.offset, ctx || { row: [] }) : 0;
  if (off < 0) off = 0;
  if (lim < 0) return rows.slice(off);
  return rows.slice(off, off + lim);
}

function columnsReferenced(e, out) {
  if (!e || typeof e !== 'object') return out;
  if (e.k === 'col') { if (e.depth === 0) out.add(e.idx); return out; }
  if (e.k === 'agg') { e.args.forEach((a) => columnsReferenced(a, out)); return out; }
  for (const k of ['l', 'r', 'e', 'pat', 'esc', 'lo', 'hi', 'base', 'els']) if (e[k]) columnsReferenced(e[k], out);
  if (e.list) e.list.forEach((x) => columnsReferenced(x, out));
  if (e.args) e.args.forEach((x) => columnsReferenced(x, out));
  if (e.whens) e.whens.forEach(([a, b]) => { columnsReferenced(a, out); columnsReferenced(b, out); });
  return out;
}

function splitAnd(e, out) {
  if (e.k === 'and') { splitAnd(e.l, out); splitAnd(e.r, out); }
  else out.push(e);
  return out;
}

// Aproximação de sqlite3ExprImpliesNonNullRow
function nullRejects(e, lo, hi) {
  while (e.k === 'collate') e = e.e;
  if (e.k === 'isnull' && e.not) return nnWalk(e.e, lo, hi);
  if (e.k === 'and') return nullRejects(e.l, lo, hi) || nullRejects(e.r, lo, hi);
  return nnWalk(e, lo, hi);
}

function nnWalk(e, lo, hi) {
  if (!e || typeof e !== 'object') return false;
  switch (e.k) {
    case 'col': return e.depth === 0 && e.idx >= lo && e.idx < hi;
    case 'is': case 'isnull': case 'fn': case 'case': case 'like': case 'glob': case 'lit': case 'agg': case 'subq':
      return false;
    case 'or': case 'and':
      return nnWalk(e.l, lo, hi) && nnWalk(e.r, lo, hi);
    case 'in':
      return e.list.length > 0 && nnWalk(e.e, lo, hi);
    case 'insub':
      return nnWalk(e.e, lo, hi);
    case 'between':
      return nnWalk(e.e, lo, hi);
    case 'not':
      if (e.e.k === 'in' || e.e.k === 'between') return nnWalk(e.e, lo, hi);
      return nnWalk(e.e, lo, hi);
  }
  for (const k of ['l', 'r', 'e']) if (e[k] && nnWalk(e[k], lo, hi)) return true;
  return false;
}

function compileSelect(q, outerScope) {
  // fontes
  const sources = [];
  let width = 0;
  const fromList = q.from || [];
  const srcData = [];
  for (const ref of fromList) {
    let columns, rowsGetter;
    if (ref.sub) {
      const c = compileQuery(ref.sub, outerScope);
      columns = c.names.map((n) => (n === null ? '' : n));
      rowsGetter = (ctx) => c.run(ctx);
    } else {
      const t = getTable(ref.name);
      columns = t.columns;
      const conv = t.rows.map((r) => columns.map((_, i) => fromInput(r[i])));
      rowsGetter = () => conv;
    }
    const key = lc(ref.alias || ref.name || '');
    if (key && sources.some((s) => s.key === key)) throw new Error('ambiguous table name: ' + (ref.alias || ref.name));
    const src = { key, columns: columns.map(lc), orig: columns.slice(), offset: width, ref };
    sources.push(src);
    srcData.push(rowsGetter);
    width += columns.length;
  }
  const scope = { sources, outer: outerScope };

  // USING / NATURAL -> condições ON
  for (let i = 1; i < sources.length; i++) {
    const ref = sources[i].ref;
    let using = ref.using;
    if (ref.natural) {
      using = sources[i].columns.filter((c) => sources.slice(0, i).some((s) => s.columns.includes(c)));
    }
    if (using) {
      sources[i].usingHidden = new Set(using.map(lc));
      const conds = [];
      for (const u of using) {
        const cn = lc(u);
        const ri = sources[i].columns.indexOf(cn);
        const left = sources.slice(0, i).find((s) => s.columns.includes(cn));
        if (ri < 0 || !left) throw new Error('cannot join using column ' + u + ' - column not present in both tables');
        conds.push({ k: 'cmp', op: '=', l: { k: 'col', idx: left.offset + left.columns.indexOf(cn), depth: 0 }, r: { k: 'col', idx: sources[i].offset + ri, depth: 0 } });
        left.usingSet = left.usingSet || new Set();
        left.usingSet.add(cn);
        sources[i].usingSet = sources[i].usingSet || new Set();
        sources[i].usingSet.add(cn);
      }
      ref.usingCond = conds.reduce((a, b) => ({ k: 'and', l: a, r: b }));
    }
  }

  // itens
  const items = [];
  for (const it of q.items) {
    if (it.star) {
      if (!q.from) throw new Error('no tables specified');
      let srcs = sources;
      if (it.table) {
        srcs = sources.filter((s) => s.key === lc(it.table));
        if (!srcs.length) throw new Error('no such table: ' + it.table);
      }
      for (const s of srcs) {
        s.columns.forEach((c, i) => {
          if (!it.table && s.usingHidden && s.usingHidden.has(c) && s.ref.natural) return;
          if (!it.table && s.usingHidden && s.usingHidden.has(c)) return;
          items.push({ e: { k: 'col', table: s.key, name: s.orig[i] }, alias: null, rexpr: { k: 'col', idx: s.offset + i, depth: 0 }, name: s.orig[i] });
        });
      }
    } else items.push({ e: it.e, alias: it.alias, text: it.text });
  }
  const aliases = items.map((it) => ({ name: it.alias, e: it.e }));
  const aggList = [];
  const base = { scope, aliases: null, allowAgg: true, aggList };
  for (const it of items) {
    if (!it.rexpr) it.rexpr = resolve(it.e, base);
    if (it.name === undefined) it.name = exprName(it);
  }
  const ncols = items.length;
  const whereE = q.where ? resolve(q.where, { scope, aliases, allowAgg: false, aggList }) : null;
  const onConds = fromList.map((ref) => {
    let c = ref.on ? resolve(ref.on, { scope, aliases: null, allowAgg: false, aggList }) : null;
    if (ref.usingCond) c = c ? { k: 'and', l: ref.usingCond, r: c } : ref.usingCond;
    return c;
  });

  // GROUP BY
  let groupE = null;
  if (q.groupBy) {
    groupE = q.groupBy.map((g) => {
      const iv = intLiteralValue(g);
      if (iv !== undefined) {
        if (iv < 1 || iv > ncols) throw new Error('1st GROUP BY term out of range - should be between 1 and ' + ncols);
        const r = items[iv - 1].rexpr;
        if (containsAgg(r)) throw new Error('aggregate functions are not allowed in the GROUP BY clause');
        return r;
      }
      const before = aggList.length;
      const r = resolve(g, { scope, aliases, allowAgg: true, aggList });
      if (aggList.length !== before) throw new Error('aggregate functions are not allowed in the GROUP BY clause');
      return r;
    });
  }
  const havingE = q.having ? resolve(q.having, { scope, aliases, allowAgg: true, aggList }) : null;

  // ORDER BY
  let orderE = null;
  if (q.orderBy) {
    orderE = q.orderBy.map((o) => {
      let e = o.e;
      let coll = null;
      if (e.k === 'collate') { coll = e.coll; e = e.e; }
      const iv = intLiteralValue(e);
      if (iv !== undefined) {
        if (iv < 1 || iv > ncols) throw new Error('1st ORDER BY term out of range - should be between 1 and ' + ncols);
        return { col: iv - 1, desc: o.desc, nulls: o.nulls, coll };
      }
      if (e.k === 'col' && !e.table) {
        const j = items.findIndex((it) => it.alias !== null && it.alias !== undefined && lc(it.alias) === lc(e.name));
        if (j >= 0) return { col: j, desc: o.desc, nulls: o.nulls, coll };
      }
      const r = resolve(e, { scope, aliases, allowAgg: true, aggList });
      return { e: r, desc: o.desc, nulls: o.nulls, coll };
    });
  }

  if (q.having && !groupE && aggList.length === 0) {
    // SQLite: HAVING sem GROUP BY e sem agregados -> erro
    throw new Error('HAVING clause on a non-aggregate query');
  }
  const isAgg = !!groupE || aggList.length > 0;
  const itemExprs = items.map((it) => it.e);

  // Planejamento simples da ordem dos laços (aproximação do planejador do SQLite)
  const nsrc = sources.length;
  const whereTerms = whereE ? splitAnd(whereE, []) : [];
  // LEFT JOIN -> INNER quando WHERE rejeita NULL do lado direito
  const joinTypes = fromList.map((r) => r.join);
  for (let i = 1; i < nsrc; i++) {
    if (joinTypes[i] === 'left') {
      const lo = sources[i].offset, hi = lo + sources[i].columns.length;
      if (whereTerms.some((t) => nullRejects(t, lo, hi))) joinTypes[i] = 'inner';
    }
  }
  const loopOrder = planOrder(sources, joinTypes, onConds, whereTerms, srcData);

  // Índices automáticos do SQLite: laços internos com termo de igualdade passam a percorrer as
  // linhas ordenadas por (colunas da igualdade, demais colunas usadas, rowid).
  const usedCols = new Set();
  for (const e of [whereE, havingE, ...onConds, ...items.map((i) => i.rexpr), ...(groupE || []), ...(orderE || []).map((o) => o.e)]) {
    if (e) columnsReferenced(e, usedCols);
  }
  const autoIdx = loopOrder.map((lv, li) => {
    if (li === 0) return null;
    const s = sources[lv.src];
    const lo = s.offset, hi = lo + s.columns.length;
    const earlier = new Set(loopOrder.slice(0, li).map((x) => x.src));
    const cand = [];
    if (joinTypes[lv.src] === 'left') { if (onConds[lv.src]) cand.push(...splitAnd(onConds[lv.src], [])); }
    else {
      for (let i = 0; i < nsrc; i++) if (onConds[i] && joinTypes[i] !== 'left') cand.push(...splitAnd(onConds[i], []));
      cand.push(...whereTerms);
    }
    const eqCols = [];
    for (const t of cand) {
      if (!(t.k === 'cmp' && t.op === '=') && !(t.k === 'is' && !t.not)) continue;
      for (const [a, b] of [[t.l, t.r], [t.r, t.l]]) {
        if (a.k !== 'col' || a.depth !== 0 || a.idx < lo || a.idx >= hi) continue;
        const refs = [...columnsReferenced(b, new Set())];
        if (exprRefsOuter(b, 0) && false) continue;
        if (refs.some((r) => !earlier.has(sources.findIndex((x) => r >= x.offset && r < x.offset + x.columns.length)))) continue;
        if (!eqCols.includes(a.idx - lo)) eqCols.push(a.idx - lo);
        break;
      }
    }
    if (!eqCols.length) return null;
    const keyCols = eqCols.slice();
    for (let c = 0; c < s.columns.length; c++) if (!keyCols.includes(c) && usedCols.has(lo + c)) keyCols.push(c);
    return keyCols;
  });

  const correlated = !!scope.correlatedUse || exprsRefOuter([whereE, havingE, ...onConds, ...items.map((i) => i.rexpr), ...(groupE || []), ...(orderE || []).map((o) => o.e)]);

  function run(outerCtx) {
    // produzir linhas
    const tablesRows = srcData.map((g) => g(outerCtx));
    const levelRows = loopOrder.map((lv, li) => {
      const rs = tablesRows[lv.src];
      const kc = autoIdx[li];
      if (!kc) return rs;
      return rs.slice().sort((x, y) => {
        for (const c of kc) {
          const r = cmpValues(x[c], y[c]);
          if (r) return r;
        }
        return 0;
      });
    });
    let rows = [];
    if (nsrc === 0) rows = [[]];
    else {
      const cur = new Array(width).fill(null);
      const ctx = { row: cur, aggs: null, outer: outerCtx };
      // condições: ON de cada tabela é avaliado no nível dela (ordem de laço reordenada só para joins internos)
      const levels = loopOrder;
      const rec = (li) => {
        if (li === levels.length) {
          if (whereE && truth(evalExpr(whereE, ctx)) !== true) return;
          rows.push(cur.slice());
          return;
        }
        const lv = levels[li];
        const s = sources[lv.src];
        const trs = levelRows[li];
        const w = s.columns.length;
        let matched = false;
        for (const tr of trs) {
          for (let k = 0; k < w; k++) cur[s.offset + k] = tr[k];
          let ok = true;
          for (const c of lv.conds) {
            if (truth(evalExpr(c, ctx)) !== true) { ok = false; break; }
          }
          if (!ok) continue;
          matched = true;
          rec(li + 1);
        }
        if (!matched && lv.left) {
          for (let k = 0; k < w; k++) cur[s.offset + k] = null;
          rec(li + 1);
        }
        for (let k = 0; k < w; k++) cur[s.offset + k] = null;
      };
      rec(0);
    }

    let out; // [{vals, keys}]
    if (!isAgg) {
      out = [];
      for (const r of rows) {
        const ctx = { row: r, aggs: null, outer: outerCtx };
        const vals = items.map((it) => evalExpr(it.rexpr, ctx));
        const keys = orderE ? orderE.map((o) => (o.col !== undefined ? vals[o.col] : evalExpr(o.e, ctx))) : null;
        out.push({ vals, keys });
      }
    } else {
      // agrupar
      let groups;
      if (groupE) {
        const map = new Map();
        groups = [];
        for (const r of rows) {
          const ctx = { row: r, aggs: null, outer: outerCtx };
          const gv = groupE.map((g) => evalExpr(g, ctx));
          const k = gv.map(valKey).join('\u0000');
          let g = map.get(k);
          if (!g) {
            g = { gv, rows: [] };
            map.set(k, g);
            groups.push(g);
          }
          g.rows.push(r);
        }
        const ob = q.orderBy || q.orderHint;
        const gdesc = ob && ob.length === groupE.length ? ob.map((o) => o.desc) : null;
        groups.sort((a, b) => {
          for (let i = 0; i < a.gv.length; i++) {
            const c = cmpValues(a.gv[i], b.gv[i]);
            if (c) return gdesc && gdesc[i] ? -c : c;
          }
          return 0;
        });
      } else groups = [{ rows }];
      const minmax = aggList.filter((a) => a.name === 'min' || a.name === 'max');
      const hasMinMax = minmax.length > 0;
      const lastMinMax = hasMinMax ? minmax[minmax.length - 1] : null;
      out = [];
      for (const g of groups) {
        const states = aggList.map((a) => new AggState(a));
        let rep = g.rows.length ? g.rows[hasMinMax ? g.rows.length - 1 : 0] : new Array(width).fill(null);
        let updated = false;
        for (const r of g.rows) {
          const ctx = { row: r, aggs: null, outer: outerCtx };
          for (let i = 0; i < aggList.length; i++) {
            const a = aggList[i];
            const vals = a.args.map((x) => evalExpr(x, ctx));
            const upd = states[i].step(vals);
            if (upd && a === lastMinMax) updated = true;
          }
          if (updated) { rep = r; updated = false; }
          if (false) {
          }
        }
        const aggs = states.map((s) => s.result());
        const ctx = { row: rep, aggs, outer: outerCtx };
        if (havingE && truth(evalExpr(havingE, ctx)) !== true) continue;
        const vals = items.map((it) => evalExpr(it.rexpr, ctx));
        const keys = orderE ? orderE.map((o) => (o.col !== undefined ? vals[o.col] : evalExpr(o.e, ctx))) : null;
        out.push({ vals, keys });
      }
    }
    if (q.distinct) {
      const seen = new Set();
      out = out.filter((x) => {
        const k = rowKey(x.vals);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }
    if (orderE) sortKeyed(out, orderE);
    let res = out.map((x) => x.vals);
    res = applyLimit(res, q, outerCtx);
    return res;
  }

  return { ncols, names: items.map((it) => it.name), itemExprs, correlated, run };
}

function containsAgg(e) {
  if (!e || typeof e !== 'object') return false;
  if (e.k === 'agg') return true;
  for (const k of ['l', 'r', 'e', 'pat', 'esc', 'lo', 'hi', 'base', 'els']) if (e[k] && containsAgg(e[k])) return true;
  if (e.list && e.list.some(containsAgg)) return true;
  if (e.args && e.args.some(containsAgg)) return true;
  if (e.whens && e.whens.some(([a, b]) => containsAgg(a) || containsAgg(b))) return true;
  return false;
}

function exprsRefOuter(list) {
  return list.some((e) => e && exprRefsOuter(e, 0));
}

// Decide a ordem dos laços. Cada nível: { src, conds, left }
function planOrder(sources, joinTypes, onConds, whereTerms, srcData) {
  const n = sources.length;
  const ranges = sources.map((s) => [s.offset, s.offset + s.columns.length]);
  const srcOf = (idx) => ranges.findIndex(([a, b]) => idx >= a && idx < b);
  const termSrcs = (t) => {
    const set = new Set();
    for (const i of columnsReferenced(t, new Set())) set.add(srcOf(i));
    return set;
  };
  // Ordem padrão: ordem do FROM. Reordenação simples apenas quando todos os joins são internos.
  let order = [...Array(n).keys()];
  const allInner = joinTypes.every((j, i) => i === 0 || j !== 'left');
  if (allInner && n > 1) {
    order = chooseInnerOrder(n, onConds, whereTerms, termSrcs);
  }
  // atribuir condições: ON de joins internos e termos do WHERE vão para o nível mais cedo possível,
  // exceto para LEFT JOIN, cujo ON fica no seu nível.
  const levels = order.map((src) => ({ src, conds: [], left: joinTypes[src] === 'left' }));
  const posOf = new Array(n);
  order.forEach((s, i) => (posOf[s] = i));
  const place = (t, minLevel) => {
    const ss = termSrcs(t);
    let lvl = minLevel;
    for (const s of ss) if (s >= 0) lvl = Math.max(lvl, posOf[s]);
    levels[lvl].conds.push(t);
  };
  for (let i = 0; i < n; i++) {
    const c = onConds[i];
    if (!c) continue;
    if (joinTypes[i] === 'left') levels[posOf[i]].conds.push(c);
    else for (const t of splitAnd(c, [])) place(t, 0);
  }
  // termos do WHERE: só podem ser antecipados se não houver LEFT JOIN depois deles que os afete;
  // como avaliamos o WHERE completo no fim, aqui não antecipamos nada (seguro).
  return levels;
}

function chooseInnerOrder(n, onConds, whereTerms, termSrcs) {
  // Heurística: a tabela com mais termos (WHERE/ON) que referenciam só ela vai para fora.
  const terms = [];
  for (const c of onConds) if (c) terms.push(...splitAnd(c, []));
  terms.push(...whereTerms);
  const single = new Array(n).fill(0);
  for (const t of terms) {
    const st = simplifyAndOr(t);
    if (st.k === 'lit') continue;
    const ss = [...termSrcs(st)].filter((x) => x >= 0);
    if (ss.length === 1) single[ss[0]]++;
  }
  const order = [...Array(n).keys()];
  // ordenação estável por número de termos (decrescente)
  order.sort((a, b) => single[b] - single[a] || a - b);
  return order;
}

function alwaysTrueLit(e) {
  return e.k === 'lit' && e.intLit && !e.weak && e.v !== 0;
}

function simplifyAndOr(e) {
  if (e.k !== 'and' && e.k !== 'or') return e;
  const l = simplifyAndOr(e.l), r = simplifyAndOr(e.r);
  if (alwaysTrueLit(l) || alwaysFalse(r)) return e.k === 'and' ? r : l;
  if (alwaysTrueLit(r) || alwaysFalse(l)) return e.k === 'and' ? l : r;
  return { ...e, l, r };
}

function isIndexableTerm(t) {
  return t.k === 'cmp' || t.k === 'is' || t.k === 'isnull' || t.k === 'in' || t.k === 'between' || t.k === 'like';
}

function execCompiled(c, outerCtx) {
  return c.run(outerCtx);
}

export function query(tables, sql) {
  if (typeof sql !== 'string') throw new Error('sql deve ser string');
  TABLES = tables || {};
  const ast = new Parser(sql).parseStatement();
  const c = compileQuery(ast, null);
  const rows = c.run(null);
  return rows.map((r) => r.map(toOutput));
}
