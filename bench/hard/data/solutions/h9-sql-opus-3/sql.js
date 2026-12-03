// Mini motor SQL com semântica do SQLite (sem dependências).
// Representação interna: inteiro = BigInt, real = number, texto = string, NULL = null.

const MAXI = 9223372036854775807n;
const MINI = -9223372036854775808n;

const KW = new Set(`SELECT FROM WHERE GROUP BY HAVING ORDER LIMIT OFFSET UNION ALL JOIN INNER LEFT OUTER CROSS ON AS AND OR NOT IS NULL IN LIKE GLOB BETWEEN CASE WHEN THEN ELSE END DISTINCT ASC DESC EXCEPT INTERSECT NATURAL USING COLLATE CAST EXISTS ISNULL NOTNULL ESCAPE RIGHT FULL`.split(/\s+/));

function err(msg) { return new Error(msg); }

// ---------------------------------------------------------------- tokenizer
function tokenize(sql) {
  const toks = [];
  let i = 0;
  const n = sql.length;
  const isD = (c) => c >= '0' && c <= '9';
  const isIdStart = (c) => c !== undefined && (/[A-Za-z_]/.test(c) || c.charCodeAt(0) > 127);
  const isId = (c) => c !== undefined && (/[A-Za-z0-9_$]/.test(c) || c.charCodeAt(0) > 127);
  while (i < n) {
    const c = sql[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && sql[i + 1] === '-') { while (i < n && sql[i] !== '\n') i++; continue; }
    if (c === '/' && sql[i + 1] === '*') { const j = sql.indexOf('*/', i + 2); i = j < 0 ? n : j + 2; continue; }
    if (isD(c) || (c === '.' && isD(sql[i + 1]))) {
      let j = i;
      if (c === '0' && (sql[i + 1] === 'x' || sql[i + 1] === 'X') && /[0-9a-fA-F]/.test(sql[i + 2] || '')) {
        j = i + 2;
        while (/[0-9a-fA-F]/.test(sql[j] || '')) j++;
        if (isId(sql[j])) throw err('unrecognized token');
        toks.push({ k: 'num', v: BigInt.asIntN(64, BigInt(sql.slice(i, j))) });
        i = j; continue;
      }
      while (isD(sql[j])) j++;
      let real = false;
      if (sql[j] === '.') { real = true; j++; while (isD(sql[j])) j++; }
      if (sql[j] === 'e' || sql[j] === 'E') {
        let k = j + 1;
        if (sql[k] === '+' || sql[k] === '-') k++;
        if (!isD(sql[k])) throw err('unrecognized token');
        real = true; j = k; while (isD(sql[j])) j++;
      }
      if (isId(sql[j])) throw err('unrecognized token');
      const text = sql.slice(i, j);
      let v;
      if (real) v = Number(text);
      else { const b = BigInt(text); v = b > MAXI ? Number(text) : b; }
      toks.push({ k: 'num', v });
      i = j; continue;
    }
    if (c === "'") {
      let j = i + 1, s = '';
      for (;;) {
        if (j >= n) throw err('unrecognized token');
        if (sql[j] === "'") { if (sql[j + 1] === "'") { s += "'"; j += 2; continue; } break; }
        s += sql[j++];
      }
      toks.push({ k: 'str', v: s });
      i = j + 1; continue;
    }
    if (c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c;
      let j = i + 1, s = '';
      for (;;) {
        if (j >= n) throw err('unrecognized token');
        if (sql[j] === close) { if (close !== ']' && sql[j + 1] === close) { s += close; j += 2; continue; } break; }
        s += sql[j++];
      }
      toks.push({ k: 'id', v: s, q: true });
      i = j + 1; continue;
    }
    if (isIdStart(c)) {
      let j = i;
      while (isId(sql[j])) j++;
      const w = sql.slice(i, j);
      const u = w.toUpperCase();
      toks.push(KW.has(u) ? { k: 'kw', v: u } : { k: 'id', v: w });
      i = j; continue;
    }
    const two = sql.slice(i, i + 2);
    if (['||', '<=', '>=', '<>', '!=', '==', '<<', '>>'].includes(two)) { toks.push({ k: 'op', v: two }); i += 2; continue; }
    if ('=<>+-*/%(),.;&|~'.includes(c)) { toks.push({ k: 'op', v: c }); i++; continue; }
    throw err(`unrecognized token: "${c}"`);
  }
  toks.push({ k: 'eof' });
  return toks;
}

// ---------------------------------------------------------------- parser
class Parser {
  constructor(toks) { this.t = toks; this.p = 0; }
  peek(o = 0) { return this.t[this.p + o]; }
  next() { return this.t[this.p++]; }
  isKw(v, o = 0) { const t = this.peek(o); return t.k === 'kw' && t.v === v; }
  isOp(v, o = 0) { const t = this.peek(o); return t.k === 'op' && t.v === v; }
  acceptKw(v) { if (this.isKw(v)) { this.p++; return true; } return false; }
  acceptOp(v) { if (this.isOp(v)) { this.p++; return true; } return false; }
  expectKw(v) { if (!this.acceptKw(v)) throw this.syntax(); }
  expectOp(v) { if (!this.acceptOp(v)) throw this.syntax(); }
  syntax() { const t = this.peek(); return err(`near "${t.k === 'eof' ? 'EOF' : t.v}": syntax error`); }
  ident() { const t = this.peek(); if (t.k === 'id') { this.p++; return t.v; } throw this.syntax(); }

  statement() {
    const s = this.compound();
    while (this.acceptOp(';'));
    if (this.peek().k !== 'eof') throw this.syntax();
    return s;
  }
  compound() {
    let left = this.core();
    for (;;) {
      let op = null;
      if (this.acceptKw('UNION')) op = this.acceptKw('ALL') ? 'union all' : 'union';
      else if (this.acceptKw('INTERSECT')) op = 'intersect';
      else if (this.acceptKw('EXCEPT')) op = 'except';
      else break;
      const right = this.core();
      left = { t: 'compound', op, left, right };
    }
    if (this.acceptKw('ORDER')) {
      this.expectKw('BY');
      left.orderBy = [];
      do {
        const e = this.expr();
        if (this.acceptKw('COLLATE')) this.ident();
        let desc = false;
        if (this.acceptKw('DESC')) desc = true; else this.acceptKw('ASC');
        left.orderBy.push({ e, desc });
      } while (this.acceptOp(','));
    }
    if (this.acceptKw('LIMIT')) {
      const a = this.expr();
      if (this.acceptKw('OFFSET')) { left.limit = a; left.offset = this.expr(); }
      else if (this.acceptOp(',')) { left.offset = a; left.limit = this.expr(); }
      else left.limit = a;
    }
    return left;
  }
  core() {
    this.expectKw('SELECT');
    const s = { t: 'select', distinct: false, items: [], from: [], where: null, groupBy: null, having: null };
    if (this.acceptKw('DISTINCT')) s.distinct = true; else this.acceptKw('ALL');
    do {
      if (this.acceptOp('*')) { s.items.push({ star: true }); continue; }
      if (this.peek().k === 'id' && this.isOp('.', 1) && this.isOp('*', 2)) {
        const tb = this.ident(); this.p += 2; s.items.push({ star: true, table: tb }); continue;
      }
      const start = this.p;
      const e = this.expr();
      let alias = null;
      if (this.acceptKw('AS')) alias = this.aliasName();
      else if (this.peek().k === 'id' || this.peek().k === 'str') alias = this.next().v;
      s.items.push({ expr: e, alias, span: this.t.slice(start, this.p) });
    } while (this.acceptOp(','));
    if (this.acceptKw('FROM')) {
      s.from.push(this.tableRef('first'));
      for (;;) {
        let join = null;
        if (this.acceptOp(',')) join = 'cross';
        else {
          this.acceptKw('NATURAL') && (() => { throw err('NATURAL JOIN not supported'); })();
          if (this.acceptKw('LEFT')) { this.acceptKw('OUTER'); this.expectKw('JOIN'); join = 'left'; }
          else if (this.acceptKw('INNER')) { this.expectKw('JOIN'); join = 'inner'; }
          else if (this.acceptKw('CROSS')) { this.expectKw('JOIN'); join = 'inner'; }
          else if (this.acceptKw('JOIN')) join = 'inner';
          else if (this.isKw('RIGHT') || this.isKw('FULL')) throw err('RIGHT/FULL JOIN not supported');
        }
        if (!join) break;
        const tr = this.tableRef(join);
        if (join !== 'cross' && this.acceptKw('ON')) tr.on = this.expr();
        else if (join !== 'cross' && this.acceptKw('USING')) {
          this.expectOp('(');
          tr.using = [];
          do tr.using.push(this.ident()); while (this.acceptOp(','));
          this.expectOp(')');
        }
        s.from.push(tr);
      }
    }
    if (this.acceptKw('WHERE')) s.where = this.expr();
    if (this.acceptKw('GROUP')) {
      this.expectKw('BY');
      s.groupBy = [];
      do s.groupBy.push(this.expr()); while (this.acceptOp(','));
    }
    if (this.acceptKw('HAVING')) s.having = this.expr();
    return s;
  }
  aliasName() { const t = this.peek(); if (t.k === 'id' || t.k === 'str') { this.p++; return t.v; } throw this.syntax(); }
  tableRef(join) {
    const name = this.ident();
    let alias = null;
    if (this.acceptKw('AS')) alias = this.ident();
    else if (this.peek().k === 'id') alias = this.ident();
    return { name, alias, join, on: null };
  }

  expr() { return this.or(); }
  or() {
    let l = this.and();
    while (this.acceptKw('OR')) l = { t: 'or', l, r: this.and() };
    return l;
  }
  and() {
    let l = this.not();
    while (this.acceptKw('AND')) {
      const r = this.not();
      if ((isFalseLit(l) || isFalseLit(r)) && !hasFunc(l) && !hasFunc(r)) l = { t: 'lit', v: 0n };
      else l = { t: 'and', l, r };
    }
    return l;
  }
  not() {
    if (this.acceptKw('NOT')) return { t: 'not', e: this.not() };
    return this.eq();
  }
  eq() {
    let l = this.cmp();
    for (;;) {
      const t = this.peek();
      if (t.k === 'op' && (t.v === '=' || t.v === '==' || t.v === '!=' || t.v === '<>')) {
        this.p++;
        const op = t.v === '==' ? '=' : t.v === '<>' ? '!=' : t.v;
        l = { t: 'bin', op, l, r: this.cmp() };
        continue;
      }
      if (this.acceptKw('IS')) {
        let not = this.acceptKw('NOT');
        if (this.acceptKw('DISTINCT')) { this.expectKw('FROM'); not = !not; }
        const r = this.cmp();
        l = foldIsNull({ t: 'is', not, l, r });
        continue;
      }
      if (this.acceptKw('ISNULL')) { l = foldIsNull({ t: 'is', not: false, l, r: { t: 'lit', v: null } }); continue; }
      if (this.acceptKw('NOTNULL')) { l = foldIsNull({ t: 'is', not: true, l, r: { t: 'lit', v: null } }); continue; }
      let not = false;
      if (this.isKw('NOT') && (this.isKw('IN', 1) || this.isKw('LIKE', 1) || this.isKw('GLOB', 1) || this.isKw('BETWEEN', 1) || this.isKw('NULL', 1))) {
        this.p++; not = true;
      }
      if (not && this.acceptKw('NULL')) { l = foldIsNull({ t: 'is', not: true, l, r: { t: 'lit', v: null } }); continue; }
      if (this.acceptKw('IN')) {
        this.expectOp('(');
        const list = [];
        if (this.isKw('SELECT')) throw err('subqueries not supported');
        if (!this.isOp(')')) { do list.push(this.expr()); while (this.acceptOp(',')); }
        this.expectOp(')');
        l = { t: 'in', not, e: l, list };
        continue;
      }
      if (this.acceptKw('LIKE')) {
        const r = this.cmp();
        let esc = null;
        if (this.acceptKw('ESCAPE')) esc = this.cmp();
        l = { t: 'like', not, l, r, esc };
        continue;
      }
      if (this.acceptKw('GLOB')) { l = { t: 'glob', not, l, r: this.cmp() }; continue; }
      if (this.acceptKw('BETWEEN')) {
        const lo = this.cmp();
        this.expectKw('AND');
        const hi = this.cmp();
        l = { t: 'between', not, e: l, lo, hi };
        continue;
      }
      if (not) throw this.syntax();
      break;
    }
    return l;
  }
  cmp() {
    let l = this.bit();
    for (;;) {
      const t = this.peek();
      if (t.k === 'op' && ['<', '<=', '>', '>='].includes(t.v)) { this.p++; l = { t: 'bin', op: t.v, l, r: this.bit() }; }
      else return l;
    }
  }
  bit() {
    let l = this.add();
    for (;;) {
      const t = this.peek();
      if (t.k === 'op' && ['&', '|', '<<', '>>'].includes(t.v)) { this.p++; l = { t: 'bin', op: t.v, l, r: this.add() }; }
      else return l;
    }
  }
  add() {
    let l = this.mul();
    for (;;) {
      const t = this.peek();
      if (t.k === 'op' && (t.v === '+' || t.v === '-')) { this.p++; l = { t: 'bin', op: t.v, l, r: this.mul() }; }
      else return l;
    }
  }
  mul() {
    let l = this.concat();
    for (;;) {
      const t = this.peek();
      if (t.k === 'op' && (t.v === '*' || t.v === '/' || t.v === '%')) { this.p++; l = { t: 'bin', op: t.v, l, r: this.concat() }; }
      else return l;
    }
  }
  concat() {
    let l = this.unary();
    while (this.acceptOp('||')) l = { t: 'bin', op: '||', l, r: this.unary() };
    return l;
  }
  unary() {
    if (this.acceptOp('-')) {
      const e = this.unary();
      if (e.t === 'lit' && typeof e.v === 'bigint') return { t: 'lit', v: e.v === MINI ? -Number(e.v) : -e.v, neg: true };
      if (e.t === 'lit' && typeof e.v === 'number') return { t: 'lit', v: -e.v };
      return { t: 'neg', e };
    }
    if (this.acceptOp('+')) { const e = this.unary(); return e.t === 'lit' ? e : { t: 'pos', e }; }
    if (this.acceptOp('~')) return { t: 'bitnot', e: this.unary() };
    let e = this.primary();
    while (this.acceptKw('COLLATE')) this.ident();
    return e;
  }
  primary() {
    const t = this.next();
    if (t.k === 'num') return { t: 'lit', v: t.v };
    if (t.k === 'str') return { t: 'lit', v: t.v };
    if (t.k === 'kw') {
      if (t.v === 'NULL') return { t: 'lit', v: null };
      if (t.v === 'CASE') {
        let base = null;
        if (!this.isKw('WHEN')) base = this.expr();
        const whens = [];
        while (this.acceptKw('WHEN')) { const w = this.expr(); this.expectKw('THEN'); whens.push([w, this.expr()]); }
        if (!whens.length) throw this.syntax();
        let els = null;
        if (this.acceptKw('ELSE')) els = this.expr();
        this.expectKw('END');
        return { t: 'case', base, whens, els };
      }
      if (t.v === 'CAST') {
        this.expectOp('(');
        const e = this.expr();
        this.expectKw('AS');
        let ty = '';
        while (this.peek().k === 'id') ty += ' ' + this.next().v;
        if (this.acceptOp('(')) { while (!this.acceptOp(')')) { if (this.next().k === 'eof') throw this.syntax(); } }
        this.expectOp(')');
        return { t: 'cast', e, ty: ty.trim().toUpperCase() };
      }
      this.p--; throw this.syntax();
    }
    if (t.k === 'op' && t.v === '(') {
      if (this.isKw('SELECT')) throw err('subqueries not supported');
      const e = this.expr();
      if (this.isOp(',')) throw err('row values not supported');
      this.expectOp(')');
      return e.t === 'lit' ? { ...e, paren: true } : e;
    }
    if (t.k === 'id') {
      if (this.acceptOp('(')) {
        const name = t.v.toLowerCase();
        const f = { t: 'fn', name, args: [], distinct: false, star: false };
        if (this.acceptOp('*')) f.star = true;
        else if (!this.isOp(')')) {
          if (this.acceptKw('DISTINCT')) f.distinct = true; else this.acceptKw('ALL');
          do f.args.push(this.expr()); while (this.acceptOp(','));
        }
        this.expectOp(')');
        return f;
      }
      if (this.acceptOp('.')) {
        const c = this.ident();
        return { t: 'col', table: t.v, name: c };
      }
      return { t: 'col', table: null, name: t.v, q: t.q };
    }
    this.p--; throw this.syntax();
  }
}

function hasFunc(e) {
  if (!e || typeof e !== 'object') return false;
  if (Array.isArray(e)) return e.some(hasFunc);
  if (e.t === 'fn' || e.t === 'like' || e.t === 'glob') return true;
  for (const k of ['l', 'r', 'e', 'lo', 'hi', 'base', 'els', 'list', 'whens']) if (e[k] && hasFunc(e[k])) return true;
  return false;
}
function isColNum(e) { return e.t === 'lit' && typeof e.v === 'bigint' && e.v >= -2147483647n && e.v <= 2147483647n; }
function isFalseLit(e) { return e.t === 'lit' && typeof e.v === 'bigint' && e.v === 0n && !e.neg; }
function foldIsNull(e) {
  // SQLite transforma "literal IS [NOT] NULL" em inteiro no parse (NULL literal não).
  const L = e.l.t === 'neg' ? e.l.e : e.l;
  if (e.r.t === 'lit' && e.r.v === null && L.t === 'lit' && L.v !== null) return { t: 'lit', v: e.not ? 1n : 0n };
  return e;
}

// ---------------------------------------------------------------- values
function isNum(v) { return typeof v === 'bigint' || typeof v === 'number'; }

function typeRank(v) { return v === null ? 0 : typeof v === 'string' ? 2 : 1; }

function cmpStr(a, b) {
  if (a === b) return 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    let x = a.codePointAt(i), y = b.codePointAt(i);
    if (x !== y) return x < y ? -1 : 1;
    if (x > 0xffff) i++;
  }
  return a.length < b.length ? -1 : a.length > b.length ? 1 : 0;
}

function cmp(a, b) {
  const ra = typeRank(a), rb = typeRank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 0) return 0;
  if (ra === 2) return cmpStr(a, b);
  if (typeof a === 'number' && Number.isNaN(a)) return typeof b === 'number' && Number.isNaN(b) ? 0 : -1;
  if (typeof b === 'number' && Number.isNaN(b)) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function exactDigits(x) {
  // dígitos decimais exatos (até ~60 significativos) de |x| e expoente decimal do primeiro dígito
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, x);
  const hi = dv.getUint32(0), lo = dv.getUint32(4);
  const e = (hi >>> 20) & 0x7ff;
  let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  let ex;
  if (e === 0) ex = -1074; else { m |= 1n << 52n; ex = e - 1075; }
  let num = m, den = 1n;
  if (ex > 0) num <<= BigInt(ex); else den <<= BigInt(-ex);
  const ip = num / den;
  let rem = num % den;
  const si = ip.toString();
  let digits = si === '0' ? '' : si;
  let e10 = si === '0' ? -1 : si.length - 1;
  let lead = digits.length === 0;
  for (let i = 0; i < 40 || lead; i++) {
    rem *= 10n;
    const dg = rem / den;
    rem %= den;
    if (lead && dg === 0n) { e10--; continue; }
    lead = false;
    digits += dg.toString();
    if (digits.length > 40) break;
  }
  return [digits, e10];
}
function roundDigits(ds, e10, n) {
  if (ds.length <= n) return [ds.padEnd(n, '0'), e10];
  const a = ds.slice(0, n).split('').map(Number);
  if (+ds[n] >= 5) {
    let i = n - 1;
    while (i >= 0) { a[i]++; if (a[i] < 10) break; a[i] = 0; i--; }
    if (i < 0) { a.unshift(1); a.pop(); e10++; }
  }
  return [a.join(''), e10];
}
function fmtReal(x) {
  if (Number.isNaN(x)) return null;
  if (x === Infinity) return 'Inf';
  if (x === -Infinity) return '-Inf';
  if (x === 0) return '0.0';
  const neg = x < 0;
  const ax = Math.abs(x);
  const [ex, e0] = exactDigits(ax);
  const [d18, e18] = roundDigits(ex, e0, 18);
  let [digits, e10] = roundDigits(d18, e18, 15);
  if (Number(digits[0] + '.' + digits.slice(1) + 'e' + e10) !== ax) [digits, e10] = roundDigits(d18, e18, 17);
  digits = digits.replace(/0+$/, '');
  if (digits === '') digits = '0';
  let out;
  if (e10 < -4 || e10 >= 17) {
    out = digits[0] + '.' + (digits.length > 1 ? digits.slice(1) : '0') + 'e' + (e10 < 0 ? '-' : '+') + String(Math.abs(e10)).padStart(2, '0');
  } else if (e10 < 0) {
    out = '0.' + '0'.repeat(-e10 - 1) + digits;
  } else if (e10 + 1 >= digits.length) {
    out = digits + '0'.repeat(e10 + 1 - digits.length) + '.0';
  } else {
    out = digits.slice(0, e10 + 1) + '.' + digits.slice(e10 + 1);
  }
  return (neg ? '-' : '') + out;
}

function toText(v) {
  if (v === null || typeof v === 'string') return v;
  if (typeof v === 'bigint') return v.toString();
  return fmtReal(v);
}

const NUM_PREFIX = /^[ \t\n\f\r\v]*([+-]?)(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/;
// Conversão de texto para número (prefixo), como em operações aritméticas.
function textToNum(s) {
  const m = NUM_PREFIX.exec(s);
  if (!m) return 0n;
  const isInt = !m[3] && !m[2].startsWith('.') && !m[4];
  if (isInt) {
    const b = BigInt(m[1] + m[2]);
    if (b >= MINI && b <= MAXI) return b;
    return Number(m[1] + m[2]);
  }
  return Number(m[0].trim());
}
function toNum(v) {
  if (v === null) return null;
  if (typeof v === 'string') return textToNum(v);
  return v;
}
// Afinidade numérica: só se a string inteira for um número.
function numericAffinity(s) {
  const m = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?\s*$/.exec(s);
  if (!m) return s;
  return textToNum(s);
}
function realToInt(x) {
  if (Number.isNaN(x)) return 0n;
  if (x >= 9223372036854775807) return MAXI;
  if (x <= -9223372036854775808) return MINI;
  return BigInt(Math.trunc(x));
}
function intPrefix(s) {
  const m = /^[ \t\n\f\r\v]*([+-]?\d+)/.exec(s);
  if (!m) return 0n;
  const b = BigInt(m[1]);
  return b > MAXI ? MAXI : b < MINI ? MINI : b;
}
function toInt(v) {
  if (typeof v === 'string') return intPrefix(v);
  v = toNum(v);
  if (v === null) return null;
  if (typeof v === 'number') return realToInt(v);
  return v;
}
function toReal(v) {
  v = toNum(v);
  if (v === null) return null;
  return Number(v);
}
function truth(v) {
  if (v === null) return null;
  if (typeof v === 'bigint') return v !== 0n;
  if (typeof v === 'number') return v !== 0;
  const n = textToNum(v);
  return typeof n === 'bigint' ? n !== 0n : n !== 0;
}
const B = (b) => (b === null ? null : b ? 1n : 0n);

function intResult(r, fallback) {
  if (r > MAXI || r < MINI) return fallback();
  return r;
}

function arith(op, a, b) {
  if (a === null || b === null) return null;
  const a0 = a, b0 = b;
  a = toNum(a); b = toNum(b);
  if (typeof a === 'bigint' && typeof b === 'bigint') {
    switch (op) {
      case '+': return intResult(a + b, () => Number(a) + Number(b));
      case '-': return intResult(a - b, () => Number(a) - Number(b));
      case '*': return intResult(a * b, () => Number(a) * Number(b));
      case '/':
        if (b === 0n) return null;
        if (a === MINI && b === -1n) return Number(a) / -1;
        return a / b;
      case '%':
        if (b === 0n) return null;
        if (b === -1n) return 0n;
        return a % b;
    }
  }
  const x = Number(a), y = Number(b);
  let r;
  switch (op) {
    case '+': r = x + y; break;
    case '-': r = x - y; break;
    case '*': r = x * y; break;
    case '/': if (y === 0) return null; r = x / y; break;
    case '%': {
      const ia = toInt(a0);
      let ib = toInt(b0);
      if (ib === 0n) return null;
      if (ib === -1n) ib = 1n;
      r = Number(ia % ib);
      break;
    }
  }
  if (Number.isNaN(r)) return null;
  return r;
}

function bitop(op, a, b) {
  if (a === null || b === null) return null;
  a = toInt(a); b = toInt(b);
  switch (op) {
    case '&': return a & b;
    case '|': return a | b;
    case '<<': case '>>': {
      let left = op === '<<';
      if (b < 0n) { left = !left; b = b > -64n ? -b : 64n; }
      if (b >= 64n) return left || a >= 0n ? 0n : -1n;
      return left ? BigInt.asIntN(64, a << b) : a >> b;
    }
  }
}

const likeCache = new Map();
function asciiLower(s) { return s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32)); }
function likeMatch(pat, str, esc) {
  const key = pat + '\u0000' + (esc ?? '');
  let re = likeCache.get(key);
  if (!re) {
    let src = '';
    const chars = Array.from(asciiLower(pat));
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i];
      if (esc !== null && c === esc) { i++; if (i < chars.length) src += escRe(chars[i]); continue; }
      if (c === '%') src += '[\\s\\S]*';
      else if (c === '_') src += '[\\s\\S]';
      else src += escRe(c);
    }
    re = new RegExp('^' + src + '$', 'u');
    likeCache.set(key, re);
  }
  return re.test(asciiLower(str));
}
function globMatch(pat, str) {
  let src = '';
  const chars = Array.from(pat);
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === '*') src += '[\\s\\S]*';
    else if (c === '?') src += '[\\s\\S]';
    else if (c === '[') {
      let j = i + 1, cls = '';
      if (chars[j] === '^') { cls += '^'; j++; }
      if (chars[j] === ']') { cls += '\\]'; j++; }
      while (j < chars.length && chars[j] !== ']') { cls += chars[j] === '\\' ? '\\\\' : chars[j]; j++; }
      if (j >= chars.length) return false;
      src += '[' + cls + ']';
      i = j;
    } else src += escRe(c);
  }
  return new RegExp('^' + src + '$', 'u').test(str);
}
function escRe(c) { return c.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'); }

// ---------------------------------------------------------------- functions
const AGGS = new Set(['count', 'sum', 'avg', 'min', 'max', 'total', 'group_concat']);
function isAggFn(e) {
  if (e.t !== 'fn' || !AGGS.has(e.name)) return false;
  if ((e.name === 'min' || e.name === 'max') && e.args.length !== 1) return false;
  return true;
}

function substr(args) {
  const [s0, a1, a2] = args;
  if (s0 === null || a1 === null || (args.length === 3 && a2 === null)) return null;
  const chars = Array.from(toText(s0));
  const len = BigInt(chars.length);
  let p1 = toInt(a1);
  let p2, negP2 = false;
  if (args.length === 3) {
    p2 = toInt(a2);
    if (p2 < 0n) { p2 = -p2; negP2 = true; }
  } else p2 = MAXI;
  if (p1 < 0n) {
    p1 += len;
    if (p1 < 0n) { p2 += p1; if (p2 < 0n) p2 = 0n; p1 = 0n; }
  } else if (p1 > 0n) p1--;
  else if (p2 > 0n) p2--;
  if (negP2) { p1 -= p2; if (p1 < 0n) { p2 += p1; p1 = 0n; } }
  if (p2 < 0n) p2 = 0n;
  if (p1 > len) return '';
  const end = p1 + p2 > len ? len : p1 + p2;
  return chars.slice(Number(p1), Number(end)).join('');
}

function callScalar(name, args, nargs) {
  const need = (lo, hi = lo) => { if (nargs < lo || nargs > hi) throw err(`wrong number of arguments to function ${name}()`); };
  switch (name) {
    case 'coalesce': if (nargs < 2) need(2, 99); for (const a of args) if (a !== null) return a; return null;
    case 'ifnull': need(2); return args[0] !== null ? args[0] : args[1];
    case 'nullif': need(2); return args[0] !== null && args[1] !== null && cmp(args[0], args[1]) === 0 ? null : args[0];
    case 'abs': {
      need(1); const v = args[0];
      if (v === null) return null;
      if (typeof v === 'bigint') { if (v === MINI) throw err('integer overflow'); return v < 0n ? -v : v; }
      if (typeof v === 'number') return v < 0 ? -v : v;
      { const x = Number(toNum(v)); return x < 0 ? -x : x; }
    }
    case 'length': need(1); { const v = args[0]; if (v === null) return null; return BigInt(Array.from(toText(v)).length); }
    case 'upper': need(1); { const v = args[0]; if (v === null) return null; return toText(v).replace(/[a-z]/g, (c) => c.toUpperCase()); }
    case 'lower': need(1); { const v = args[0]; if (v === null) return null; return asciiLower(toText(v)); }
    case 'substr': case 'substring': need(2, 3); return substr(args);
    case 'typeof': need(1); { const v = args[0]; return v === null ? 'null' : typeof v === 'bigint' ? 'integer' : typeof v === 'number' ? 'real' : 'text'; }
    case 'min': case 'max': {
      if (nargs < 2) need(2, 99);
      let best = null;
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === null) return null;
        if (i === 0 || (name === 'min' ? cmp(a, best) < 0 : cmp(a, best) > 0)) best = a;
      }
      return best;
    }
    case 'instr': need(2); {
      const [a, b] = args; if (a === null || b === null) return null;
      const s = Array.from(toText(a)), t = toText(b);
      const idx = toText(a).indexOf(t);
      if (idx < 0) return 0n;
      return BigInt(Array.from(toText(a).slice(0, idx)).length + 1) + (s ? 0n : 0n);
    }
    case 'replace': need(3); {
      const [a, b, c] = args; if (a === null || b === null || c === null) return null;
      const t = toText(b); if (t === '') return toText(a);
      return toText(a).split(t).join(toText(c));
    }
    case 'trim': case 'ltrim': case 'rtrim': need(1, 2); {
      const [a, b] = args; if (a === null || (nargs === 2 && b === null)) return null;
      const set = new Set(Array.from(nargs === 2 ? toText(b) : ' '));
      let ch = Array.from(toText(a));
      let i = 0, j = ch.length;
      if (name !== 'rtrim') while (i < j && set.has(ch[i])) i++;
      if (name !== 'ltrim') while (j > i && set.has(ch[j - 1])) j--;
      return ch.slice(i, j).join('');
    }
    case 'sign': need(1); { const v = toNum(args[0]); if (v === null) return null; const x = Number(v); return x > 0 ? 1n : x < 0 ? -1n : 0n; }
    case 'round': need(1, 2); {
      const [a, b] = args; if (a === null || (nargs === 2 && b === null)) return null;
      let n = nargs === 2 ? Number(toInt(b)) : 0; if (n > 30) n = 30; if (n < 0) n = 0;
      const x = Number(toNum(a));
      if (n === 0) return x < 0 ? -Math.round(-x) : Math.round(x) === x + 0.5 && false ? 0 : (x < 0 ? -Math.floor(-x + 0.5) : Math.floor(x + 0.5));
      return Number((x < 0 ? '-' : '') + Math.abs(x).toFixed(n));
    }
  }
  throw err(`no such function: ${name}`);
}

// ---------------------------------------------------------------- evaluation
function ev(e, env) {
  switch (e.t) {
    case 'lit': return e.v;
    case 'ref': { const r = env.row[e.s]; return r ? r[e.i] : null; }
    case 'agg': return env.aggs.get(e);
    case 'bin': {
      const a = ev(e.l, env), b = ev(e.r, env);
      switch (e.op) {
        case '+': case '-': case '*': case '/': case '%': return arith(e.op, a, b);
        case '||': if (a === null || b === null) return null; return toText(a) + toText(b);
        case '&': case '|': case '<<': case '>>': return bitop(e.op, a, b);
      }
      if (a === null || b === null) return null;
      const c = cmp(a, b);
      switch (e.op) {
        case '=': return B(c === 0);
        case '!=': return B(c !== 0);
        case '<': return B(c < 0);
        case '<=': return B(c <= 0);
        case '>': return B(c > 0);
        case '>=': return B(c >= 0);
      }
      throw err('bad op');
    }
    case 'and': {
      const a = truth(ev(e.l, env));
      if (a === false) return 0n;
      const b = truth(ev(e.r, env));
      if (b === false) return 0n;
      if (a === null || b === null) return null;
      return 1n;
    }
    case 'or': {
      const a = truth(ev(e.l, env));
      if (a === true) return 1n;
      const b = truth(ev(e.r, env));
      if (b === true) return 1n;
      if (a === null || b === null) return null;
      return 0n;
    }
    case 'not': { const a = truth(ev(e.e, env)); return a === null ? null : B(!a); }
    case 'neg': {
      const v = toNum(ev(e.e, env));
      if (v === null) return null;
      if (typeof v === 'bigint') return v === MINI ? -Number(v) : -v;
      return 0 - v;
    }
    case 'pos': return ev(e.e, env);
    case 'bitnot': { const v = toInt(ev(e.e, env)); return v === null ? null : ~v; }
    case 'is': {
      const a = ev(e.l, env), b = ev(e.r, env);
      const eq = a === null || b === null ? a === b : cmp(a, b) === 0;
      return B(e.not ? !eq : eq);
    }
    case 'like': {
      const a = ev(e.l, env), p = ev(e.r, env);
      let esc = null;
      if (e.esc) { const x = ev(e.esc, env); if (x === null) return null; esc = toText(x); if (Array.from(esc).length !== 1) throw err('ESCAPE expression must be a single character'); }
      if (a === null || p === null) return null;
      const m = likeMatch(toText(p), toText(a), esc);
      return B(e.not ? !m : m);
    }
    case 'glob': {
      const a = ev(e.l, env), p = ev(e.r, env);
      if (a === null || p === null) return null;
      const m = globMatch(toText(p), toText(a));
      return B(e.not ? !m : m);
    }
    case 'in': {
      if (e.list.length === 0) return B(e.not);
      const x = ev(e.e, env);
      if (x === null) return null;
      let sawNull = false;
      for (const it of e.list) {
        const v = ev(it, env);
        if (v === null) { sawNull = true; continue; }
        if (cmp(x, v) === 0) return B(!e.not);
      }
      if (sawNull) return null;
      return B(e.not);
    }
    case 'between': {
      const x = ev(e.e, env), lo = ev(e.lo, env), hi = ev(e.hi, env);
      const a = x === null || lo === null ? null : cmp(x, lo) >= 0;
      const b = x === null || hi === null ? null : cmp(x, hi) <= 0;
      let r;
      if (a === false || b === false) r = false;
      else if (a === null || b === null) r = null;
      else r = true;
      if (r === null) return null;
      return B(e.not ? !r : r);
    }
    case 'case': {
      if (e.base) {
        const x = ev(e.base, env);
        for (const [w, t] of e.whens) {
          const v = ev(w, env);
          if (x !== null && v !== null && cmp(x, v) === 0) return ev(t, env);
        }
      } else {
        for (const [w, t] of e.whens) if (truth(ev(w, env)) === true) return ev(t, env);
      }
      return e.els ? ev(e.els, env) : null;
    }
    case 'cast': {
      const v = ev(e.e, env);
      if (v === null) return null;
      const ty = e.ty;
      if (/INT/.test(ty)) return toInt(v);
      if (/CHAR|CLOB|TEXT/.test(ty)) return toText(v);
      if (/BLOB/.test(ty) || ty === '') return v;
      if (/REAL|FLOA|DOUB/.test(ty)) return toReal(v);
      // NUMERIC
      if (typeof v === 'string') { const n = textToNum(v); return n; }
      if (typeof v === 'number' && Number.isInteger(v) && Math.abs(v) < 9.2e18) return BigInt(v);
      return v;
    }
    case 'fn': {
      const args = e.args.map((a) => ev(a, env));
      return callScalar(e.name, args, args.length);
    }
  }
  throw err('bad expr ' + e.t);
}

// ---------------------------------------------------------------- binding
function containsAgg(e) {
  if (!e || typeof e !== 'object') return false;
  if (e.t === 'agg') return true;
  for (const k of ['l', 'r', 'e', 'lo', 'hi', 'base', 'els', 'esc']) if (e[k] && containsAgg(e[k])) return true;
  if (e.args && e.args.some(containsAgg)) return true;
  if (e.list && e.list.some(containsAgg)) return true;
  if (e.whens && e.whens.some(([a, b]) => containsAgg(a) || containsAgg(b))) return true;
  return false;
}

// ctx: { srcs, items (aliases), aggs (array or null if not allowed), clause }
function bind(e, ctx, inAgg = false) {
  switch (e.t) {
    case 'lit': return e;
    case 'col': {
      const name = e.name.toLowerCase();
      if (e.table) {
        const tn = e.table.toLowerCase();
        const src = ctx.srcs.findIndex((s) => s.alias === tn);
        if (src < 0) throw err(`no such column: ${e.table}.${e.name}`);
        const ci = ctx.srcs[src].cols.indexOf(name);
        if (ci < 0) throw err(`no such column: ${e.table}.${e.name}`);
        return { t: 'ref', s: src, i: ci };
      }
      let found = null;
      for (let s = 0; s < ctx.srcs.length; s++) {
        const ci = ctx.srcs[s].cols.indexOf(name);
        if (ci >= 0) {
          if (found) {
            // colunas de USING são mescladas
            if (ctx.srcs[s].usingCols && ctx.srcs[s].usingCols.has(name)) continue;
            throw err(`ambiguous column name: ${e.name}`);
          }
          found = { t: 'ref', s, i: ci };
        }
      }
      if (found) return found;
      if (ctx.items) {
        const it = ctx.items.find((x) => x.alias && x.alias.toLowerCase() === name);
        if (it) {
          if (containsAgg(it.bound)) {
            if (!ctx.aggs) throw err(`misuse of aliased aggregate ${e.name}`);
            if (inAgg) throw err(`misuse of aliased aggregate ${e.name}`);
          }
          return it.bound;
        }
      }
      if (name === 'true' && !e.q) return { t: 'lit', v: 1n };
      if (name === 'false' && !e.q) return { t: 'lit', v: 0n };
      if (e.q) return { t: 'lit', v: e.name };
      throw err(`no such column: ${e.name}`);
    }
    case 'fn': {
      if (isAggFn(e)) {
        if (!ctx.aggs) throw err(`misuse of aggregate function ${e.name}()`);
        if (inAgg) throw err(`misuse of aggregate function ${e.name}()`);
        if (e.star && e.name !== 'count') throw err('syntax error');
        const n = e.args.length;
        if (e.name === 'count' ? (!e.star && n !== 1) : e.name === 'group_concat' ? (n < 1 || n > 2) : n !== 1) throw err(`wrong number of arguments to function ${e.name}()`);
        if (e.distinct && n !== 1) throw err('DISTINCT aggregates must have exactly one argument');
        const node = { t: 'agg', name: e.name, star: e.star, distinct: e.distinct, args: e.args.map((a) => bind(a, ctx, true)) };
        ctx.aggs.push(node);
        return node;
      }
      if (e.star) throw err('syntax error');
      if (e.distinct) throw err(`DISTINCT aggregates must have exactly one argument`);
      const KNOWN = ['coalesce', 'ifnull', 'nullif', 'abs', 'length', 'upper', 'lower', 'substr', 'substring', 'typeof', 'min', 'max', 'instr', 'replace', 'trim', 'ltrim', 'rtrim', 'sign', 'round'];
      if (!KNOWN.includes(e.name)) throw err(`no such function: ${e.name}`);
      const f = { ...e, args: e.args.map((a) => bind(a, ctx, inAgg)) };
      // checa aridade em tempo de compilação
      try { callScalar(e.name, f.args.map(() => null), f.args.length); } catch (x) { if (/wrong number/.test(x.message)) throw x; }
      return f;
    }
    case 'case': return { ...e, base: e.base && bind(e.base, ctx, inAgg), whens: e.whens.map(([w, t]) => [bind(w, ctx, inAgg), bind(t, ctx, inAgg)]), els: e.els && bind(e.els, ctx, inAgg) };
    case 'in': return { ...e, e: bind(e.e, ctx, inAgg), list: e.list.map((x) => bind(x, ctx, inAgg)) };
    case 'between': return { ...e, e: bind(e.e, ctx, inAgg), lo: bind(e.lo, ctx, inAgg), hi: bind(e.hi, ctx, inAgg) };
    default: {
      const o = { ...e };
      for (const k of ['l', 'r', 'e', 'esc']) if (e[k]) o[k] = bind(e[k], ctx, inAgg);
      return o;
    }
  }
}

// ---------------------------------------------------------------- execution
function keyOf(v) {
  if (v === null) return 'z';
  if (typeof v === 'string') return 's' + v;
  if (typeof v === 'number') {
    if (Number.isInteger(v) && Math.abs(v) <= 9223372036854775807) return 'n' + BigInt(v).toString();
    return 'n' + String(v);
  }
  return 'n' + v.toString();
}
function rowKey(vals) { return vals.map(keyOf).join('\u0001'); }

function cmpRows(a, b) {
  for (let i = 0; i < a.length; i++) { const c = cmp(a[i], b[i]); if (c) return c; }
  return 0;
}

function toInternal(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) < 2 ** 63 ? BigInt(v) : v;
  if (typeof v === 'bigint') return v;
  if (typeof v === 'boolean') return v ? 1n : 0n;
  return String(v);
}
function toExternal(v) {
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'number' && Number.isNaN(v)) return null;
  return v;
}

function findTable(db, name) {
  const ln = name.toLowerCase();
  for (const k of Object.keys(db.tables)) {
    if (k.toLowerCase() === ln) {
      let c = db.cache.get(k);
      if (!c) {
        const tb = db.tables[k];
        c = { cols: tb.columns.map((x) => String(x).toLowerCase()), rows: tb.rows.map((r) => r.map(toInternal)) };
        db.cache.set(k, c);
      }
      return c;
    }
  }
  throw err(`no such table: ${name}`);
}

function evalLimit(e) {
  if (!e) return null;
  const ctx = { srcs: [], items: null, aggs: null };
  let v = ev(bind(e, ctx), { row: [], aggs: null });
  if (typeof v === 'string') { const n = numericAffinity(v); v = n; }
  if (typeof v === 'number' && Number.isInteger(v)) v = BigInt(v);
  if (typeof v !== 'bigint') throw err('datatype mismatch');
  return v;
}

function applyLimit(rows, s) {
  if (s.limit === undefined && s.offset === undefined) return rows;
  let lim = s.limit !== undefined ? evalLimit(s.limit) : -1n;
  let off = s.offset !== undefined ? evalLimit(s.offset) : 0n;
  if (off < 0n) off = 0n;
  const o = Number(off);
  if (lim < 0n) return rows.slice(o);
  return rows.slice(o, o + Number(lim));
}

function exprName(it) {
  if (it.alias) return it.alias;
  if (it.expr && it.expr.t === 'col') return it.expr.name;
  return it.span ? it.span.map((t) => t.v).join('') : '';
}

function execNode(db, s, hint) {
  if (s.t === 'compound') return execCompound(db, s, hint);
  return execSelect(db, s, hint);
}

function execCompound(db, s, hint) {
  const h = s.orderBy ? s.orderBy.map((o) => o.desc) : hint;
  const L = execNode(db, s.left, h);
  const R = execNode(db, s.right, h);
  if (L.names.length !== R.names.length) throw err(`SELECTs to the left and right of ${s.op.toUpperCase()} do not have the same number of result columns`);
  let rows;
  const dedupSort = (arr) => {
    const seen = new Map();
    for (const r of arr) seen.set(rowKey(r), r);
    return [...seen.values()].sort(cmpRows);
  };
  const lim1 = !s.orderBy && s.offset === undefined && s.limit && s.limit.t === 'lit' && s.limit.v === 1n;
  if (s.op === 'union all' || (s.op === 'union' && lim1)) rows = L.rows.concat(R.rows);
  else if (s.op === 'union') rows = dedupSort(L.rows.concat(R.rows));
  else if (s.op === 'intersect') { const rk = new Set(R.rows.map(rowKey)); rows = dedupSort(L.rows.filter((r) => rk.has(rowKey(r)))); }
  else { const rk = new Set(R.rows.map(rowKey)); rows = dedupSort(L.rows.filter((r) => !rk.has(rowKey(r)))); }
  if (s.orderBy) {
    const n = L.names.length;
    const terms = s.orderBy.map((o, idx) => {
      let e = o.e;
      let col = -1;
      if (isColNum(e)) {
        col = Number(e.v) - 1;
        if (col < 0 || col >= n) throw err(`${ordinal(idx + 1)} ORDER BY term out of range - should be between 1 and ${n}`);
      } else if (e.t === 'col') {
        const nm = e.name.toLowerCase();
        col = L.names.findIndex((x) => x.toLowerCase() === nm);
        if (col < 0 && L.exprs) col = L.exprs.findIndex((x) => sameExpr(x, e));
      } else if (L.exprs) {
        col = L.exprs.findIndex((x) => sameExpr(x, e));
      }
      if (col < 0) throw err(`${ordinal(idx + 1)} ORDER BY term does not match any column in the result set`);
      return { col, desc: o.desc };
    });
    rows = rows.slice().sort((a, b) => {
      for (const t of terms) { let c = cmp(a[t.col], b[t.col]); if (c) return t.desc ? -c : c; }
      return 0;
    });
  }
  rows = applyLimit(rows, s);
  return { names: L.names, rows, exprs: L.exprs };
}

function sameExpr(a, b) { return JSON.stringify(normExpr(a)) === JSON.stringify(normExpr(b)); }
function normExpr(e) {
  return JSON.parse(JSON.stringify(e, (k, v) => {
    if (typeof v === 'bigint') return 'i' + v.toString();
    if (k === 'paren' || k === 'span') return undefined;
    if ((k === 'name' || k === 'table') && typeof v === 'string') return v.toLowerCase();
    return v;
  }));
}

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

function execSelect(db, s, hint) {
  const srcs = s.from.map((f) => {
    const tb = findTable(db, f.name);
    return { alias: (f.alias || f.name).toLowerCase(), cols: tb.cols, rows: tb.rows, join: f.join, onAst: f.on, using: f.using };
  });
  {
    const seen = new Set();
    for (const sr of srcs) { if (seen.has(sr.alias)) throw err(`ambiguous column name`); seen.add(sr.alias); }
  }
  // USING -> ON
  for (let k = 0; k < srcs.length; k++) {
    const sr = srcs[k];
    if (sr.using) {
      sr.usingCols = new Set();
      let on = null;
      for (const c of sr.using) {
        const nm = c.toLowerCase();
        const ri = sr.cols.indexOf(nm);
        let li = -1, ls = -1;
        for (let j = 0; j < k; j++) { const x = srcs[j].cols.indexOf(nm); if (x >= 0) { ls = j; li = x; break; } }
        if (ri < 0 || ls < 0) throw err(`cannot join using column ${c} - column not present in both tables`);
        sr.usingCols.add(nm);
        const eq = { t: 'bin', op: '=', l: { t: 'ref', s: ls, i: li }, r: { t: 'ref', s: k, i: ri } };
        on = on ? { t: 'and', l: on, r: eq } : eq;
      }
      sr.on = on;
    }
  }

  // expande itens
  const items = [];
  for (const it of s.items) {
    if (it.star) {
      if (!srcs.length) throw err('no tables specified');
      let any = false;
      srcs.forEach((sr, si) => {
        if (it.table && sr.alias !== it.table.toLowerCase()) return;
        any = true;
        sr.cols.forEach((c, ci) => {
          if (!it.table && sr.usingCols && sr.usingCols.has(c)) return;
          items.push({ expr: { t: 'col', table: sr.alias, name: c }, alias: null, name: c, bound: { t: 'ref', s: si, i: ci } });
        });
      });
      if (!any) throw err(`no such table: ${it.table}`);
    } else items.push({ expr: it.expr, alias: it.alias, name: exprName(it) });
  }

  const aggs = [];
  const baseCtx = { srcs, items: null, aggs };
  for (const it of items) if (!it.bound) it.bound = bind(it.expr, baseCtx);
  const aliasCtx = { srcs, items, aggs };
  const noAggCtx = { srcs, items, aggs: null };

  for (const sr of srcs) if (sr.onAst) sr.on = bind(sr.onAst, noAggCtx);
  const where = s.where ? bind(s.where, noAggCtx) : null;

  // GROUP BY
  let groupBy = null;
  if (s.groupBy) {
    groupBy = s.groupBy.map((g, idx) => {
      if (isColNum(g)) {
        const k = Number(g.v);
        if (k < 1 || k > items.length) throw err(`${ordinal(idx + 1)} GROUP BY term out of range - should be between 1 and ${items.length}`);
        const b = items[k - 1].bound;
        if (containsAgg(b)) throw err('aggregate functions are not allowed in the GROUP BY clause');
        return b;
      }
      const b = bind(g, noAggCtx);
      return b;
    });
  }
  const having = s.having ? bind(s.having, aliasCtx) : null;

  // ORDER BY
  let orderBy = null;
  if (s.orderBy) {
    orderBy = s.orderBy.map((o, idx) => {
      const e = o.e;
      if (isColNum(e)) {
        const k = Number(e.v);
        if (k < 1 || k > items.length) throw err(`${ordinal(idx + 1)} ORDER BY term out of range - should be between 1 and ${items.length}`);
        return { col: k - 1, desc: o.desc };
      }
      if (e.t === 'col' && !e.table) {
        const nm = e.name.toLowerCase();
        const k = items.findIndex((x) => x.alias && x.alias.toLowerCase() === nm);
        if (k >= 0) return { col: k, desc: o.desc };
      }
      return { e: bind(e, aliasCtx), desc: o.desc };
    });
  }

  const isAgg = !!groupBy || aggs.length > 0 || !!having;

  // FROM / JOIN
  let rows = joinRows(srcs, where, [items.map((it) => it.bound), groupBy, having, orderBy && orderBy.map((o) => o.e), aggs]);
  if (where) rows = rows.filter((r) => truth(ev(where, { row: r })) === true);

  // contextos de saída
  let outEnvs;
  if (isAgg) {
    let groups;
    if (groupBy) {
      const map = new Map();
      for (const r of rows) {
        const kv = groupBy.map((g) => ev(g, { row: r }));
        const k = rowKey(kv);
        let g = map.get(k);
        if (!g) { g = { kv, rows: [] }; map.set(k, g); }
        g.rows.push(r);
      }
      groups = [...map.values()];
      // GROUP BY usa ordenação: herda ASC/DESC do ORDER BY se mesmo número de termos
      const obDirs = orderBy ? orderBy.map((o) => o.desc) : hint;
      const dirs = groupBy.map((_, i) => (obDirs && obDirs.length === groupBy.length ? obDirs[i] : false));
      groups.sort((a, b) => {
        for (let i = 0; i < a.kv.length; i++) { const c = cmp(a.kv[i], b.kv[i]); if (c) return dirs[i] ? -c : c; }
        return 0;
      });
    } else {
      groups = [{ rows }];
    }
    outEnvs = [];
    for (const g of groups) {
      const env = computeAggs(aggs, g.rows, srcs.length);
      if (having && truth(ev(having, env)) !== true) continue;
      outEnvs.push(env);
    }
  } else {
    outEnvs = rows.map((r) => ({ row: r, aggs: null }));
  }

  let out = outEnvs.map((env) => {
    const vals = items.map((it) => ev(it.bound, env));
    const keys = orderBy ? orderBy.map((o) => (o.e ? ev(o.e, env) : vals[o.col])) : null;
    return { vals, keys };
  });

  if (s.distinct) {
    const seen = new Set();
    out = out.filter((o) => { const k = rowKey(o.vals); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  if (orderBy) {
    out.sort((a, b) => {
      for (let i = 0; i < orderBy.length; i++) { const c = cmp(a.keys[i], b.keys[i]); if (c) return orderBy[i].desc ? -c : c; }
      return 0;
    });
  }
  let res = out.map((o) => o.vals);
  res = applyLimit(res, s);
  return { names: items.map((it) => it.name), rows: res, exprs: items.map((it) => it.expr) };
}


function conjuncts(e, out = []) {
  if (!e) return out;
  if (e.t === 'and') { conjuncts(e.l, out); conjuncts(e.r, out); } else out.push(e);
  return out;
}
function refsOf(e, set = new Set()) {
  if (!e || typeof e !== 'object') return set;
  if (Array.isArray(e)) { for (const x of e) refsOf(x, set); return set; }
  if (e.t === 'ref') { set.add(e.s); return set; }
  for (const k of ['l', 'r', 'e', 'lo', 'hi', 'base', 'els', 'esc', 'args', 'list', 'whens']) if (e[k]) refsOf(e[k], set);
  return set;
}
function colsOf(e, s, set) {
  if (!e || typeof e !== 'object') return;
  if (Array.isArray(e)) { for (const x of e) colsOf(x, s, set); return; }
  if (e.t === 'ref') { if (e.s === s) set.add(e.i); return; }
  for (const k of ['l', 'r', 'e', 'lo', 'hi', 'base', 'els', 'esc', 'args', 'list', 'whens']) if (e[k]) colsOf(e[k], s, set);
}
// sqlite3ExprImpliesNonNullRow (aproximado)
function impliesNonNull(e, s) {
  if (!e) return false;
  switch (e.t) {
    case 'ref': return e.s === s;
    case 'and': return impliesNonNull(e.l, s) || impliesNonNull(e.r, s);
    case 'or': return impliesNonNull(e.l, s) && impliesNonNull(e.r, s);
    case 'bin': return e.op !== '||' && (impliesNonNull(e.l, s) || impliesNonNull(e.r, s));
    case 'not': case 'neg': case 'bitnot': case 'pos': return impliesNonNull(e.e, s);
    case 'in': return impliesNonNull(e.e, s);
    case 'between': return impliesNonNull(e.e, s);
    default: return false;
  }
}

function joinRows(srcs, where, used) {
  const n = srcs.length;
  const joins = srcs.map((sr) => sr.join);
  const wc = conjuncts(where);
  // LEFT JOIN vira INNER quando o WHERE rejeita NULL do lado direito
  for (let k = 1; k < n; k++) if (joins[k] === 'left' && impliesNonNull(where, k)) joins[k] = 'inner';
  let order = srcs.map((_, i) => i);
  const allInner = joins.every((j, i) => i === 0 || j !== 'left');
  const terms = wc.slice();
  for (let k = 1; k < n; k++) if (joins[k] !== 'left') terms.push(...conjuncts(srcs[k].on));
  if (n === 2 && allInner) {
    const cnt = [0, 0];
    for (const t of terms) { const r = refsOf(t); if (r.size === 1) cnt[[...r][0]]++; }
    if (cnt[1] > cnt[0]) order = [1, 0];
  }
  // linhas de cada tabela na ordem de visita (índice automático no laço interno)
  const scan = srcs.map((sr) => sr.rows);
  for (let pos = 1; pos < n; pos++) {
    const k = order[pos];
    const before = new Set(order.slice(0, pos));
    const cand = joins[k] === 'left' ? conjuncts(srcs[k].on) : terms;
    let eqCol = -1;
    for (const t of cand) {
      if (!((t.t === 'bin' && t.op === '=') || (t.t === 'is' && !t.not))) continue;
      for (const [a, b] of [[t.l, t.r], [t.r, t.l]]) {
        if (eqCol >= 0) break;
        if (a.t === 'ref' && a.s === k) {
          const rb = refsOf(b);
          if (rb.size > 0 && [...rb].every((x) => before.has(x))) eqCol = a.i;
        }
      }
      if (eqCol >= 0) break;
    }
    if (eqCol >= 0) {
      const usedCols = new Set();
      colsOf([used, where, srcs.map((x) => x.on)], k, usedCols);
      const keyCols = [eqCol, ...[...usedCols].filter((c) => c !== eqCol).sort((x, y) => x - y)];
      scan[k] = srcs[k].rows.map((r, i) => ({ r, i })).sort((x, y) => {
        for (const c of keyCols) { const d = cmp(x.r[c], y.r[c]); if (d) return d; }
        return x.i - y.i;
      }).map((x) => x.r);
    }
  }
  let rows = [new Array(n).fill(null)];
  for (let pos = 0; pos < n; pos++) {
    const k = order[pos];
    const sr = srcs[k];
    const next = [];
    for (const r of rows) {
      let matched = false;
      const on = joins[k] === 'left' ? sr.on : null;
      for (const tr of scan[k]) {
        const nr = r.slice(); nr[k] = tr;
        if (!on || truth(ev(on, { row: nr })) === true) { next.push(nr); matched = true; }
      }
      if (!matched && sr.join === 'left') next.push(r.slice());
    }
    rows = next;
  }
  for (let k = 0; k < n; k++) if (joins[k] !== 'left' && srcs[k].on) rows = rows.filter((r) => truth(ev(srcs[k].on, { row: r })) === true);
  return rows;
}

function computeAggs(aggs, rows, nsrc) {
  const vals = new Map();
  let bareRow = rows.length ? rows[0] : new Array(nsrc).fill(null);
  const states = aggs.map((a) => ({ a, best: undefined, vals: [], seen: a.distinct ? new Set() : null }));
  const minmax = states.filter((s) => s.a.name === 'min' || s.a.name === 'max');
  for (const r of rows) {
    const env = { row: r };
    let load = null;
    for (const st of states) {
      const a = st.a;
      if (a.star) { st.vals.push(1n); continue; }
      const v = ev(a.args[0], env);
      if (a.name === 'min' || a.name === 'max') {
        if (v === null) { load = st.best === undefined; continue; }
        if (st.best === undefined) { st.best = v; load = true; continue; }
        const c = cmp(v, st.best);
        if ((a.name === 'max' && c > 0) || (a.name === 'min' && c < 0)) { st.best = v; load = true; } else load = false;
        continue;
      }
      if (v === null) continue;
      if (st.seen) { const k = keyOf(v); if (st.seen.has(k)) continue; st.seen.add(k); }
      if (a.name === 'group_concat') st.vals.push([v, a.args[1] ? ev(a.args[1], env) : ',']);
      else st.vals.push(v);
    }
    if (minmax.length && load) bareRow = r;
  }
  for (const st of states) {
    const a = st.a;
    let res;
    switch (a.name) {
      case 'count': res = BigInt(st.vals.length); break;
      case 'min': case 'max': res = st.best === undefined ? null : st.best; break;
      case 'sum': case 'avg': case 'total': {
        let isInt = true, iacc = 0n, rs = 0, re = 0, n = 0;
        const step = (x) => { const t = rs + x; const bp = t - rs; re += (rs - (t - bp)) + (x - bp); rs = t; };
        for (let v of st.vals) {
          n++;
          if (typeof v === 'string') v = numericAffinity(v);
          if (typeof v === 'string') v = Number(textToNum(v));
          if (typeof v === 'bigint' && isInt) {
            const t = iacc + v;
            if (t > MAXI || t < MINI) { isInt = false; rs = Number(iacc); re = 0; step(Number(v)); } else iacc = t;
            continue;
          }
          if (isInt) { isInt = false; rs = Number(iacc); re = 0; }
          step(Number(v));
        }
        const racc = rs + re;
        if (a.name === 'sum') {
          if (n === 0) res = null;
          else if (isInt) res = iacc;
          else res = racc;
        } else if (a.name === 'total') res = isInt ? Number(iacc) : racc;
        else res = n === 0 ? null : (isInt ? Number(iacc) : racc) / n;
        break;
      }
      case 'group_concat': {
        if (!st.vals.length) { res = null; break; }
        let s = '';
        st.vals.forEach(([v, sep], i) => { if (i > 0 && sep !== null) s += toText(sep); s += toText(v); });
        res = s;
        break;
      }
    }
    vals.set(a, res);
  }
  return { row: bareRow, aggs: vals };
}

export function query(tables, sql) {
  if (typeof sql !== 'string') throw err('sql must be a string');
  const ast = new Parser(tokenize(sql)).statement();
  const db = { tables: tables || {}, cache: new Map() };
  const r = execNode(db, ast);
  return r.rows.map((row) => row.map(toExternal));
}

export default query;
