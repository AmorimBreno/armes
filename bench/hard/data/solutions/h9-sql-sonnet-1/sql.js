// Mini motor SQL com semântica do SQLite.
class R { constructor(v) { this.v = v; } }
const val = (x) => (x instanceof R ? x.v : x);
const isNum = (x) => typeof x === 'number' || x instanceof R;
let DB = {};

function fail(m) { throw new Error(m); }

// ---------- tokenizer ----------
function tokenize(s) {
  const toks = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && s[i + 1] === '-') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); if (e < 0) fail('syntax error: comentário'); i = e + 2; continue; }
    if (c === "'") {
      let j = i + 1, out = '';
      for (;;) {
        if (j >= s.length) fail('syntax error: string não terminada');
        if (s[j] === "'") { if (s[j + 1] === "'") { out += "'"; j += 2; continue; } break; }
        out += s[j++];
      }
      toks.push({ t: 'str', v: out }); i = j + 1; continue;
    }
    if (c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c; let j = i + 1, out = '';
      for (;;) {
        if (j >= s.length) fail('syntax error: identificador');
        if (s[j] === close) { if (c !== '[' && s[j + 1] === close) { out += close; j += 2; continue; } break; }
        out += s[j++];
      }
      toks.push({ t: 'qid', v: out }); i = j + 1; continue;
    }
    if (/\d/.test(c) || (c === '.' && /\d/.test(s[i + 1] || ''))) {
      const m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i));
      toks.push({ t: 'num', v: m[0] }); i += m[0].length; continue;
    }
    if (/[A-Za-z_\u0080-￿]/.test(c)) {
      let j = i; while (j < s.length && /[A-Za-z0-9_$\u0080-￿]/.test(s[j])) j++;
      toks.push({ t: 'id', v: s.slice(i, j) }); i = j; continue;
    }
    const two = s.slice(i, i + 2);
    if (['<=', '>=', '<>', '!=', '==', '||', '<<', '>>'].includes(two)) { toks.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/%<>=(),.;&|~'.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
    fail('syntax error: caractere inesperado ' + c);
  }
  toks.push({ t: 'eof' });
  return toks;
}

// ---------- parser ----------
const STOP = new Set(['FROM', 'WHERE', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'UNION', 'INTERSECT', 'EXCEPT', 'OFFSET',
  'JOIN', 'INNER', 'LEFT', 'CROSS', 'ON', 'NATURAL', 'OUTER', 'RIGHT', 'FULL', 'USING', 'AS']);

class Parser {
  constructor(toks) { this.toks = toks; this.p = 0; }
  get tok() { return this.toks[this.p]; }
  peek(n = 1) { return this.toks[Math.min(this.p + n, this.toks.length - 1)]; }
  isKw(kw, t = this.tok) { return t.t === 'id' && t.v.toUpperCase() === kw; }
  isOp(op, t = this.tok) { return t.t === 'op' && t.v === op; }
  acceptKw(kw) { if (this.isKw(kw)) { this.p++; return true; } return false; }
  acceptOp(op) { if (this.isOp(op)) { this.p++; return true; } return false; }
  expectKw(kw) { if (!this.acceptKw(kw)) fail('syntax error: esperado ' + kw); }
  expectOp(op) { if (!this.acceptOp(op)) fail('syntax error: esperado ' + op); }
  ident() {
    const t = this.tok;
    if (t.t === 'qid' || (t.t === 'id' && !STOP.has(t.v.toUpperCase()))) { this.p++; return t.v; }
    fail('syntax error: identificador esperado');
  }

  compound() {
    const selects = [this.core()], ops = [];
    for (;;) {
      if (this.acceptKw('UNION')) ops.push(this.acceptKw('ALL') ? 'UNION ALL' : 'UNION');
      else if (this.acceptKw('INTERSECT')) ops.push('INTERSECT');
      else if (this.acceptKw('EXCEPT')) ops.push('EXCEPT');
      else break;
      selects.push(this.core());
    }
    let orderBy = [], limit = null, offset = null;
    if (this.acceptKw('ORDER')) {
      this.expectKw('BY');
      do {
        const e = this.expr(); let desc = false;
        if (this.acceptKw('DESC')) desc = true; else this.acceptKw('ASC');
        orderBy.push({ e, desc });
      } while (this.acceptOp(','));
    }
    if (this.acceptKw('LIMIT')) {
      limit = this.expr();
      if (this.acceptKw('OFFSET')) offset = this.expr();
      else if (this.acceptOp(',')) { offset = limit; limit = this.expr(); }
    }
    return { selects, ops, orderBy, limit, offset };
  }

  core() {
    this.expectKw('SELECT');
    let distinct = false;
    if (this.acceptKw('DISTINCT')) distinct = true; else this.acceptKw('ALL');
    const items = [];
    do {
      if (this.isOp('*')) { this.p++; items.push({ star: true }); continue; }
      if (this.tok.t !== 'eof' && (this.tok.t === 'id' || this.tok.t === 'qid') && this.isOp('.', this.peek()) && this.isOp('*', this.peek(2))) {
        const t = this.tok.v; this.p += 3; items.push({ star: true, table: t }); continue;
      }
      const e = this.expr(); let alias = null;
      if (this.acceptKw('AS')) alias = this.ident();
      else if (this.tok.t === 'qid' || (this.tok.t === 'id' && !STOP.has(this.tok.v.toUpperCase()))) alias = this.ident();
      items.push({ e, alias });
    } while (this.acceptOp(','));
    const sel = { distinct, items, from: null, where: null, groupBy: [], having: null };
    if (this.acceptKw('FROM')) {
      const first = this.tableRef(); const joins = [];
      for (;;) {
        if (this.acceptOp(',')) { joins.push({ kind: 'INNER', table: this.tableRef(), on: null }); continue; }
        let kind = null;
        if (this.acceptKw('INNER')) kind = 'INNER';
        else if (this.acceptKw('CROSS')) kind = 'INNER';
        else if (this.acceptKw('LEFT')) { this.acceptKw('OUTER'); kind = 'LEFT'; }
        if (kind || this.isKw('JOIN')) {
          this.expectKw('JOIN');
          const table = this.tableRef(); let on = null;
          if (this.acceptKw('ON')) on = this.expr();
          joins.push({ kind: kind || 'INNER', table, on });
          continue;
        }
        break;
      }
      sel.from = { first, joins };
    }
    if (this.acceptKw('WHERE')) sel.where = this.expr();
    if (this.acceptKw('GROUP')) { this.expectKw('BY'); do sel.groupBy.push(this.expr()); while (this.acceptOp(',')); }
    if (this.acceptKw('HAVING')) sel.having = this.expr();
    return sel;
  }

  tableRef() {
    const name = this.ident(); let alias = name;
    if (this.acceptKw('AS')) alias = this.ident();
    else if (this.tok.t === 'qid' || (this.tok.t === 'id' && !STOP.has(this.tok.v.toUpperCase()))) alias = this.ident();
    return { name, alias };
  }

  expr() { return this.or(); }
  or() { let l = this.and(); while (this.acceptKw('OR')) l = { type: 'bin', op: 'OR', l, r: this.and() }; return l; }
  and() { let l = this.not(); while (this.acceptKw('AND')) l = { type: 'bin', op: 'AND', l, r: this.not() }; return l; }
  not() { if (this.acceptKw('NOT')) return { type: 'un', op: 'NOT', e: this.not() }; return this.equality(); }
  equality() {
    let l = this.rel();
    for (;;) {
      const t = this.tok;
      if (t.t === 'op' && ['=', '==', '!=', '<>'].includes(t.v)) {
        this.p++; l = { type: 'bin', op: t.v === '==' ? '=' : t.v === '<>' ? '!=' : t.v, l, r: this.rel() }; continue;
      }
      if (this.isKw('IS')) {
        this.p++; const not = this.acceptKw('NOT');
        l = { type: 'is', not, l, r: this.rel() }; continue;
      }
      if (this.isKw('ISNULL')) { this.p++; l = { type: 'isnull', not: false, e: l }; continue; }
      if (this.isKw('NOTNULL')) { this.p++; l = { type: 'isnull', not: true, e: l }; continue; }
      let not = false;
      if (this.isKw('NOT') && ['IN', 'LIKE', 'BETWEEN', 'NULL'].some((k) => this.isKw(k, this.peek()))) { not = true; this.p++; }
      if (this.isKw('NULL') && not) { this.p++; l = { type: 'isnull', not: true, e: l }; continue; }
      if (this.acceptKw('IN')) {
        this.expectOp('(');
        if (this.isKw('SELECT')) { const sub = this.compound(); this.expectOp(')'); l = { type: 'in', not, e: l, sub }; continue; }
        const list = [];
        if (!this.isOp(')')) do list.push(this.expr()); while (this.acceptOp(','));
        this.expectOp(')'); l = { type: 'in', not, e: l, list }; continue;
      }
      if (this.acceptKw('LIKE')) { l = { type: 'like', not, e: l, p: this.rel() }; continue; }
      if (this.acceptKw('BETWEEN')) {
        const lo = this.rel(); this.expectKw('AND'); const hi = this.rel();
        l = { type: 'between', not, e: l, lo, hi }; continue;
      }
      if (not) fail('syntax error');
      return l;
    }
  }
  rel() {
    let l = this.bit();
    while (this.tok.t === 'op' && ['<', '<=', '>', '>='].includes(this.tok.v)) { const op = this.tok.v; this.p++; l = { type: 'bin', op, l, r: this.bit() }; }
    return l;
  }
  bit() {
    let l = this.add();
    while (this.tok.t === 'op' && ['&', '|', '<<', '>>'].includes(this.tok.v)) { const op = this.tok.v; this.p++; l = { type: 'bin', op, l, r: this.add() }; }
    return l;
  }
  add() {
    let l = this.mul();
    while (this.tok.t === 'op' && (this.tok.v === '+' || this.tok.v === '-')) { const op = this.tok.v; this.p++; l = { type: 'bin', op, l, r: this.mul() }; }
    return l;
  }
  mul() {
    let l = this.concat();
    while (this.tok.t === 'op' && ['*', '/', '%'].includes(this.tok.v)) { const op = this.tok.v; this.p++; l = { type: 'bin', op, l, r: this.concat() }; }
    return l;
  }
  concat() {
    let l = this.unary();
    while (this.isOp('||')) { this.p++; l = { type: 'bin', op: '||', l, r: this.unary() }; }
    return l;
  }
  unary() {
    if (this.isOp('-')) { this.p++; return { type: 'un', op: '-', e: this.unary() }; }
    if (this.isOp('+')) { this.p++; return { type: 'un', op: '+', e: this.unary() }; }
    if (this.isOp('~')) { this.p++; return { type: 'un', op: '~', e: this.unary() }; }
    return this.primary();
  }
  primary() {
    const t = this.tok;
    if (t.t === 'num') {
      this.p++;
      if (/^\d+$/.test(t.v)) { const n = Number(t.v); return { type: 'lit', v: Number.isSafeInteger(n) ? n : new R(n), int: Number.isSafeInteger(n) }; }
      return { type: 'lit', v: new R(parseFloat(t.v)) };
    }
    if (t.t === 'str') { this.p++; return { type: 'lit', v: t.v }; }
    if (this.isOp('(')) {
      this.p++;
      if (this.isKw('SELECT')) { const sub = this.compound(); this.expectOp(')'); return { type: 'sub', sub }; }
      const e = this.expr(); this.expectOp(')'); return e;
    }
    if (t.t === 'id') {
      const u = t.v.toUpperCase();
      if (u === 'NULL') { this.p++; return { type: 'lit', v: null }; }
      if (u === 'TRUE') { this.p++; return { type: 'lit', v: 1 }; }
      if (u === 'FALSE') { this.p++; return { type: 'lit', v: 0 }; }
      if (u === 'CASE') {
        this.p++; let base = null;
        if (!this.isKw('WHEN')) base = this.expr();
        const whens = [];
        while (this.acceptKw('WHEN')) { const c = this.expr(); this.expectKw('THEN'); whens.push([c, this.expr()]); }
        if (!whens.length) fail('syntax error: CASE');
        let els = null; if (this.acceptKw('ELSE')) els = this.expr();
        this.expectKw('END');
        return { type: 'case', base, whens, els };
      }
      if (STOP.has(u) && !this.isOp('(', this.peek())) fail('syntax error: palavra reservada ' + t.v);
    }
    if (t.t === 'id' || t.t === 'qid') {
      if (t.t === 'id' && this.isOp('(', this.peek())) {
        this.p += 2; const name = t.v.toUpperCase(); const node = { type: 'call', name, args: [], distinct: false, star: false };
        if (this.acceptOp('*')) node.star = true;
        else if (!this.isOp(')')) {
          if (this.acceptKw('DISTINCT')) node.distinct = true;
          do node.args.push(this.expr()); while (this.acceptOp(','));
        }
        this.expectOp(')'); return node;
      }
      this.p++;
      if (this.isOp('.') && (this.peek().t === 'id' || this.peek().t === 'qid')) {
        this.p++; const c = this.tok.v; this.p++; return { type: 'col', table: t.v, name: c };
      }
      return { type: 'col', table: null, name: t.v };
    }
    fail('syntax error near ' + (t.v ?? 'fim'));
  }
}

function parse(sql) {
  const p = new Parser(tokenize(sql));
  const c = p.compound();
  p.acceptOp(';');
  if (p.tok.t !== 'eof') fail('syntax error near ' + p.tok.v);
  return c;
}

// ---------- valores ----------
function fmtReal(v) {
  if (Number.isNaN(v)) return 'NaN';
  if (v === Infinity) return 'Inf';
  if (v === -Infinity) return '-Inf';
  if (v === 0) return Object.is(v, -0) ? '-0.0' : '0.0';
  const ex = v.toExponential(14); const X = Number(ex.split('e')[1]);
  if (X < -4 || X >= 15) {
    let [m, e] = ex.split('e'); m = m.replace(/0+$/, ''); if (m.endsWith('.')) m += '0';
    const en = Number(e); return m + 'e' + (en < 0 ? '-' : '+') + String(Math.abs(en)).padStart(2, '0');
  }
  let s = v.toFixed(Math.max(0, 14 - X));
  if (s.includes('.')) s = s.replace(/0+$/, '');
  if (s.endsWith('.')) s += '0'; else if (!s.includes('.')) s += '.0';
  return s;
}
const toText = (v) => (typeof v === 'string' ? v : v instanceof R ? fmtReal(v.v) : String(v));
function toNumeric(v) {
  if (isNum(v)) return v;
  const m = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(v);
  if (!m) return 0;
  if (/[.eE]/.test(m[0])) return new R(parseFloat(m[0]));
  const n = Number(m[0]); return Number.isSafeInteger(n) ? n : new R(n);
}
function toBool(v) {
  if (v === null) return null;
  return val(toNumeric(v)) !== 0;
}
const B = (b) => (b === null ? null : b ? 1 : 0);
function cmpStr(a, b) {
  if (/[\ud800-\udfff]/.test(a) || /[\ud800-\udfff]/.test(b)) return Buffer.compare(Buffer.from(a), Buffer.from(b));
  return a < b ? -1 : a > b ? 1 : 0;
}
function cmp(a, b) { // não nulos
  const ta = typeof a === 'string' ? 1 : 0, tb = typeof b === 'string' ? 1 : 0;
  if (ta !== tb) return ta - tb;
  if (ta) return cmpStr(a, b);
  const x = val(a), y = val(b); return x < y ? -1 : x > y ? 1 : 0;
}
function ordCmp(a, b) {
  if (a === null) return b === null ? 0 : -1;
  if (b === null) return 1;
  return cmp(a, b);
}
function keyOf(v) { return v === null ? 'n' : typeof v === 'string' ? 's' + v : 'd' + val(v); }
const rowKey = (vals) => JSON.stringify(vals.map(keyOf));
function mkNum(x, real) { if (Number.isNaN(x)) return null; if (real || !Number.isSafeInteger(x)) return new R(x); return x + 0; }

function arith(op, a, b) {
  if (a === null || b === null) return null;
  if (op === '&' || op === '|' || op === '<<' || op === '>>') {
    const x = BigInt(Math.trunc(val(toNumeric(a)))), y = BigInt(Math.trunc(val(toNumeric(b))));
    let r;
    if (op === '&') r = x & y; else if (op === '|') r = x | y;
    else {
      let n = y, left = op === '<<'; if (n < 0n) { n = -n; left = !left; }
      if (n >= 64n) r = left ? 0n : x < 0n ? -1n : 0n; else r = left ? x << n : x >> n;
    }
    return Number(BigInt.asIntN(64, r));
  }
  const na = toNumeric(a), nb = toNumeric(b);
  const real = na instanceof R || nb instanceof R; const x = val(na), y = val(nb);
  switch (op) {
    case '+': return mkNum(x + y, real);
    case '-': return mkNum(x - y, real);
    case '*': return mkNum(x * y, real);
    case '/': if (y === 0) return null; return real ? mkNum(x / y, true) : mkNum(Math.trunc(x / y), false);
    case '%': { const xi = Math.trunc(x), yi = Math.trunc(y); if (yi === 0) return null; return mkNum(xi % yi, real); }
  }
}

const likeCache = new Map();
const asciiLower = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const asciiUpper = (s) => s.replace(/[a-z]/g, (c) => c.toUpperCase());
function like(v, p) {
  if (v === null || p === null) return null;
  const pat = asciiLower(toText(p)); let re = likeCache.get(pat);
  if (!re) {
    let s = '^';
    for (const ch of pat) s += ch === '%' ? '[^]*' : ch === '_' ? '[^]' : ch.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
    re = new RegExp(s + '$', 'u'); likeCache.set(pat, re);
  }
  return re.test(asciiLower(toText(v))) ? 1 : 0;
}

function substr(args) {
  if (args.some((a) => a === null)) return null;
  const chars = [...toText(args[0])]; const len = chars.length;
  let p1 = Math.trunc(val(toNumeric(args[1]))), p2, neg = false;
  if (args.length > 2) { p2 = Math.trunc(val(toNumeric(args[2]))); if (p2 < 0) { p2 = -p2; neg = true; } } else p2 = Infinity;
  if (p1 < 0) { p1 += len; if (p1 < 0) { p2 += p1; if (p2 < 0) p2 = 0; p1 = 0; } }
  else if (p1 > 0) p1--;
  else if (p2 > 0) p2--;
  if (neg) { p1 -= p2; if (p1 < 0) { p2 += p1; p1 = 0; } }
  return chars.slice(p1, p2 === Infinity ? undefined : p1 + p2).join('');
}

const AGG = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'TOTAL', 'GROUP_CONCAT']);
const isAgg = (n) => n.type === 'call' && AGG.has(n.name) && (n.star || n.args.length === 1 || (n.name === 'GROUP_CONCAT' && n.args.length === 2));

function children(n) {
  switch (n.type) {
    case 'un': return [n.e];
    case 'bin': case 'is': return [n.l, n.r];
    case 'isnull': return [n.e];
    case 'in': return [n.e, ...(n.list || [])];
    case 'between': return [n.e, n.lo, n.hi];
    case 'like': return [n.e, n.p];
    case 'case': return [...(n.base ? [n.base] : []), ...n.whens.flat(), ...(n.els ? [n.els] : [])];
    case 'call': return n.args;
    case 'ref': return [n.expr];
    default: return [];
  }
}
const hasAgg = (n) => isAgg(n) || children(n).some(hasAgg);

// ---------- resolução ----------
function findCol(scope, n) {
  let found = null; const t = n.table && n.table.toLowerCase(), c = n.name.toLowerCase();
  for (const s of scope) {
    if (t && s.alias !== t) continue;
    const i = s.cols.indexOf(c);
    if (i >= 0) { if (found !== null) { if (t) break; fail('ambiguous column name: ' + n.name); } found = s.offset + i; }
  }
  return found;
}
function resolve(n, scope, aliases, aliasFirst) {
  if (n.type === 'col') {
    if (n.idx !== undefined) return;
    const al = !n.table && aliases && aliases.get(n.name.toLowerCase());
    if (al && aliasFirst) { n.type = 'ref'; n.expr = al; return; }
    const i = findCol(scope, n);
    if (i === null) {
      if (al) { n.type = 'ref'; n.expr = al; return; }
      fail('no such column: ' + (n.table ? n.table + '.' : '') + n.name);
    }
    n.idx = i; return;
  }
  if (n.type === 'ref') return;
  if (n.type === 'call' && !isAgg(n) && !['COALESCE', 'IFNULL', 'NULLIF', 'ABS', 'LENGTH', 'UPPER', 'LOWER', 'SUBSTR', 'SUBSTRING', 'TYPEOF', 'ROUND', 'MIN', 'MAX', 'IIF'].includes(n.name)) fail('no such function: ' + n.name);
  for (const c of children(n)) resolve(c, scope, aliases, aliasFirst);
}

// ---------- avaliação ----------
function evalNode(n, ctx) {
  switch (n.type) {
    case 'lit': return n.v;
    case 'col': return ctx.row[n.idx];
    case 'ref': return evalNode(n.expr, ctx);
    case 'sub': { const r = runCompound(n.sub); return r.length ? r[0][0] : null; }
    case 'un': {
      const v = evalNode(n.e, ctx);
      if (n.op === 'NOT') { const b = toBool(v); return b === null ? null : b ? 0 : 1; }
      if (v === null) return null;
      if (n.op === '+') return v;
      if (n.op === '~') return Number(BigInt.asIntN(64, ~BigInt(Math.trunc(val(toNumeric(v))))));
      const x = toNumeric(v); return x instanceof R ? new R(-x.v) : mkNum(0 - x, false);
    }
    case 'bin': {
      if (n.op === 'AND') {
        const a = toBool(evalNode(n.l, ctx)); if (a === false) return 0;
        const b = toBool(evalNode(n.r, ctx)); if (b === false) return 0;
        return a === null || b === null ? null : 1;
      }
      if (n.op === 'OR') {
        const a = toBool(evalNode(n.l, ctx)); if (a === true) return 1;
        const b = toBool(evalNode(n.r, ctx)); if (b === true) return 1;
        return a === null || b === null ? null : 0;
      }
      const a = evalNode(n.l, ctx), b = evalNode(n.r, ctx);
      switch (n.op) {
        case '||': return a === null || b === null ? null : toText(a) + toText(b);
        case '=': case '!=': case '<': case '<=': case '>': case '>=': {
          if (a === null || b === null) return null;
          const c = cmp(a, b);
          return B(n.op === '=' ? c === 0 : n.op === '!=' ? c !== 0 : n.op === '<' ? c < 0 : n.op === '<=' ? c <= 0 : n.op === '>' ? c > 0 : c >= 0);
        }
        default: return arith(n.op, a, b);
      }
    }
    case 'is': {
      const a = evalNode(n.l, ctx), b = evalNode(n.r, ctx);
      const eq = a === null || b === null ? a === b : cmp(a, b) === 0;
      return B(n.not ? !eq : eq);
    }
    case 'isnull': { const a = evalNode(n.e, ctx); return B(n.not ? a !== null : a === null); }
    case 'in': {
      const a = evalNode(n.e, ctx);
      let list;
      if (n.sub) { if (!n.cache) n.cache = runCompound(n.sub).map((r) => r[0]); list = n.cache; }
      else list = n.list.map((e) => evalNode(e, ctx));
      if (!list.length) return n.not ? 1 : 0;
      if (a === null) return null;
      let sawNull = false, hit = false;
      for (const x of list) { if (x === null) sawNull = true; else if (cmp(a, x) === 0) { hit = true; break; } }
      const r = hit ? 1 : sawNull ? null : 0;
      return r === null ? null : n.not ? 1 - r : r;
    }
    case 'between': {
      const a = evalNode(n.e, ctx), lo = evalNode(n.lo, ctx), hi = evalNode(n.hi, ctx);
      const g = a === null || lo === null ? null : cmp(a, lo) >= 0;
      const l = a === null || hi === null ? null : cmp(a, hi) <= 0;
      let r;
      if (g === false || l === false) r = 0; else if (g === null || l === null) r = null; else r = 1;
      return r === null ? null : n.not ? 1 - r : r;
    }
    case 'like': {
      const r = like(evalNode(n.e, ctx), evalNode(n.p, ctx));
      return r === null ? null : n.not ? 1 - r : r;
    }
    case 'case': {
      const base = n.base ? evalNode(n.base, ctx) : undefined;
      for (const [c, t] of n.whens) {
        const cv = evalNode(c, ctx);
        const ok = n.base ? base !== null && cv !== null && cmp(base, cv) === 0 : toBool(cv) === true;
        if (ok) return evalNode(t, ctx);
      }
      return n.els ? evalNode(n.els, ctx) : null;
    }
    case 'call': return evalCall(n, ctx);
  }
  fail('expresión inválida');
}

function evalCall(n, ctx) {
  if (isAgg(n)) {
    if (!ctx.rows) fail('misuse of aggregate: ' + n.name + '()');
    return evalAgg(n, ctx.rows);
  }
  const N = n.name, a = n.args;
  const need = (lo, hi = lo) => { if (a.length < lo || a.length > hi) fail('wrong number of arguments to function ' + N + '()'); };
  if (N === 'COALESCE') { need(2, 1e9); for (const x of a) { const v = evalNode(x, ctx); if (v !== null) return v; } return null; }
  if (N === 'IFNULL') { need(2); const v = evalNode(a[0], ctx); return v !== null ? v : evalNode(a[1], ctx); }
  if (N === 'IIF') { need(3); return toBool(evalNode(a[0], ctx)) === true ? evalNode(a[1], ctx) : evalNode(a[2], ctx); }
  const v = a.map((x) => evalNode(x, ctx));
  switch (N) {
    case 'NULLIF': need(2); return v[0] !== null && v[1] !== null && cmp(v[0], v[1]) === 0 ? null : v[0];
    case 'ABS': { need(1); if (v[0] === null) return null; const x = toNumeric(v[0]); return x instanceof R ? new R(Math.abs(x.v)) : typeof v[0] === 'string' ? new R(Math.abs(x)) : Math.abs(x); }
    case 'LENGTH': need(1); return v[0] === null ? null : [...toText(v[0])].length;
    case 'UPPER': need(1); return v[0] === null ? null : asciiUpper(toText(v[0]));
    case 'LOWER': need(1); return v[0] === null ? null : asciiLower(toText(v[0]));
    case 'SUBSTR': case 'SUBSTRING': need(2, 3); return substr(v);
    case 'TYPEOF': need(1); return v[0] === null ? 'null' : typeof v[0] === 'string' ? 'text' : v[0] instanceof R ? 'real' : 'integer';
    case 'ROUND': {
      need(1, 2); if (v[0] === null || (v[1] === null && a.length > 1)) return null;
      const x = val(toNumeric(v[0])), d = a.length > 1 ? Math.trunc(val(toNumeric(v[1]))) : 0, f = 10 ** d;
      const r = Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9 * 0) / f; return new R(Number.isFinite(r) ? r : x);
    }
    case 'MIN': case 'MAX': {
      need(2, 1e9); if (v.some((x) => x === null)) return null;
      let best = v[0]; for (const x of v) if (N === 'MIN' ? cmp(x, best) < 0 : cmp(x, best) > 0) best = x; return best;
    }
  }
  fail('no such function: ' + N);
}

function evalAgg(n, rows) {
  if (n.star) { if (n.name !== 'COUNT') fail('wrong number of arguments'); return rows.length; }
  let vals = [];
  for (const r of rows) { const x = evalNode(n.args[0], { row: r, rows: null }); if (x !== null) vals.push(x); }
  if (n.distinct) { const seen = new Set(); vals = vals.filter((x) => { const k = keyOf(x); if (seen.has(k)) return false; seen.add(k); return true; }); }
  switch (n.name) {
    case 'COUNT': return vals.length;
    case 'MIN': case 'MAX': {
      if (!vals.length) return null; let b = vals[0];
      for (const x of vals) if (n.name === 'MIN' ? cmp(x, b) < 0 : cmp(x, b) > 0) b = x;
      return b;
    }
    case 'SUM': case 'TOTAL': case 'AVG': {
      if (!vals.length) return n.name === 'TOTAL' ? new R(0) : null;
      let allInt = true, s = 0;
      for (const x of vals) {
        const nx = toNumeric(x);
        if (nx instanceof R || (typeof x === 'string' && !/^\s*[+-]?\d+\s*$/.test(x))) allInt = false;
        s += val(nx);
      }
      if (n.name === 'AVG') return new R(s / vals.length);
      if (n.name === 'TOTAL') return new R(s);
      return allInt ? mkNum(s, false) : new R(s);
    }
    case 'GROUP_CONCAT': {
      if (!vals.length) return null;
      const sep = n.args.length > 1 ? toText(evalNode(n.args[1], { row: [], rows: null })) : ',';
      return vals.map(toText).join(sep);
    }
  }
}

// ---------- execução ----------
function loadTable(ref, offset) {
  const key = Object.keys(DB).find((k) => k.toLowerCase() === ref.name.toLowerCase());
  if (key === undefined) fail('no such table: ' + ref.name);
  const t = DB[key];
  return {
    alias: ref.alias.toLowerCase(), cols: t.columns.map((c) => String(c).toLowerCase()), names: t.columns, offset,
    rows: t.rows.map((r) => t.columns.map((_, i) => { const v = r[i] === undefined ? null : r[i]; return typeof v === 'number' && !Number.isInteger(v) ? new R(v) : typeof v === 'number' && !Number.isSafeInteger(v) ? new R(v) : v; })),
  };
}

function execCore(sel, orderBy) {
  const scope = []; let rows = [[]], width = 0;
  if (sel.from) {
    const first = loadTable(sel.from.first, 0); scope.push(first); width = first.cols.length; rows = first.rows;
    for (const j of sel.from.joins) {
      const t = loadTable(j.table, width); scope.push(t); width += t.cols.length;
      if (j.on) resolve(j.on, scope, null, false);
      const out = [], nulls = new Array(t.cols.length).fill(null);
      for (const l of rows) {
        let matched = false;
        for (const r of t.rows) {
          const row = l.concat(r);
          if (!j.on || toBool(evalNode(j.on, { row, rows: null })) === true) { out.push(row); matched = true; }
        }
        if (!matched && j.kind === 'LEFT') out.push(l.concat(nulls));
      }
      rows = out;
    }
  }
  // itens
  const items = [];
  for (const it of sel.items) {
    if (it.star) {
      let any = false;
      for (const s of scope) {
        if (it.table && s.alias !== it.table.toLowerCase()) continue;
        any = true;
        s.cols.forEach((c, i) => items.push({ expr: { type: 'col', idx: s.offset + i, name: c }, name: String(s.names[i]) }));
      }
      if (!any) fail(it.table ? 'no such table: ' + it.table : 'no tables specified');
    } else {
      resolve(it.e, scope, null, false);
      items.push({ expr: it.e, name: it.alias ?? (it.e.type === 'col' ? it.e.name : null), alias: it.alias });
    }
  }
  const aliases = new Map();
  for (const it of items) if (it.alias) aliases.set(it.alias.toLowerCase(), it.expr);
  if (sel.where) {
    resolve(sel.where, scope, aliases, false);
    if (hasAgg(sel.where)) fail('misuse of aggregate in WHERE');
    rows = rows.filter((row) => toBool(evalNode(sel.where, { row, rows: null })) === true);
  }
  const groupBy = sel.groupBy.map((g) => {
    if (g.type === 'lit' && g.int) { if (g.v < 1 || g.v > items.length) fail('GROUP BY term out of range'); return items[g.v - 1].expr; }
    resolve(g, scope, aliases, false); return g;
  });
  if (sel.having) resolve(sel.having, scope, aliases, false);
  const terms = [];
  for (const o of orderBy || []) {
    const e = o.e;
    if (e.type === 'lit' && e.int) { if (e.v < 1 || e.v > items.length) fail('ORDER BY term out of range'); terms.push({ idx: e.v - 1, desc: o.desc }); continue; }
    if (e.type === 'col' && !e.table) {
      const i = items.findIndex((it) => it.alias && it.alias.toLowerCase() === e.name.toLowerCase());
      if (i >= 0) { terms.push({ idx: i, desc: o.desc }); continue; }
    }
    resolve(e, scope, aliases, false); terms.push({ node: e, desc: o.desc });
  }
  const agg = groupBy.length > 0 || items.some((it) => hasAgg(it.expr)) || (sel.having && hasAgg(sel.having)) || terms.some((t) => t.node && hasAgg(t.node));
  let units;
  if (agg) {
    if (groupBy.length) {
      const m = new Map();
      for (const row of rows) {
        const k = rowKey(groupBy.map((g) => evalNode(g, { row, rows: null })));
        let u = m.get(k); if (!u) m.set(k, (u = { row, rows: [] })); u.rows.push(row);
      }
      units = [...m.values()];
    } else units = [{ row: rows.length ? rows[0] : new Array(width).fill(null), rows }];
  } else units = rows.map((row) => ({ row, rows: null }));
  if (sel.having) units = units.filter((u) => toBool(evalNode(sel.having, u)) === true);
  let out = units.map((u) => {
    const vals = items.map((it) => evalNode(it.expr, u));
    const keys = terms.map((t) => (t.node ? evalNode(t.node, u) : vals[t.idx]));
    return { vals, keys };
  });
  if (sel.distinct) {
    const seen = new Set();
    out = out.filter((o) => { const k = rowKey(o.vals); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  if (terms.length) {
    out = out.map((o, i) => [o, i]).sort(([a, ai], [b, bi]) => {
      for (let i = 0; i < terms.length; i++) { const c = ordCmp(a.keys[i], b.keys[i]); if (c) return terms[i].desc ? -c : c; }
      return ai - bi;
    }).map(([o]) => o);
  }
  return { names: items.map((it) => it.name), rows: out.map((o) => o.vals) };
}

function limitOf(c, rows) {
  if (!c.limit) return rows;
  const ev = (e) => { const v = evalNode(e, { row: [], rows: null }); return v === null ? 0 : Math.trunc(val(toNumeric(v))); };
  const lim = ev(c.limit), off = c.offset ? Math.max(0, ev(c.offset)) : 0;
  return lim < 0 ? rows.slice(off) : rows.slice(off, off + lim);
}

function runCompound(c) {
  if (c.selects.length === 1) {
    const r = execCore(c.selects[0], c.orderBy);
    return limitOf(c, r.rows);
  }
  const results = c.selects.map((s) => execCore(s, null));
  const w = results[0].rows.length || results[0].names.length;
  for (const r of results) if (r.names.length !== results[0].names.length) fail('SELECTs to the left and right of UNION do not have the same number of result columns');
  let acc = results[0].rows;
  const dedupe = (rs) => { const seen = new Set(); return rs.filter((r) => { const k = rowKey(r); if (seen.has(k)) return false; seen.add(k); return true; }); };
  c.ops.forEach((op, i) => {
    const b = results[i + 1].rows;
    if (op === 'UNION ALL') acc = acc.concat(b);
    else if (op === 'UNION') acc = dedupe(acc.concat(b));
    else {
      const bk = new Set(b.map(rowKey));
      acc = dedupe(acc.filter((r) => (op === 'INTERSECT') === bk.has(rowKey(r))));
    }
  });
  void w;
  if (c.orderBy.length) {
    const names = results[0].names.map((x) => (x == null ? null : String(x).toLowerCase()));
    const ts = c.orderBy.map((o) => {
      const e = o.e; let idx;
      if (e.type === 'lit' && e.int) idx = e.v - 1;
      else if (e.type === 'col' && !e.table) idx = names.indexOf(e.name.toLowerCase());
      else fail('ORDER BY term does not match any column in the result set');
      if (idx < 0 || idx >= names.length) fail('ORDER BY term out of range');
      return { idx, desc: o.desc };
    });
    acc = acc.map((r, i) => [r, i]).sort(([a, ai], [b, bi]) => {
      for (const t of ts) { const x = ordCmp(a[t.idx], b[t.idx]); if (x) return t.desc ? -x : x; }
      return ai - bi;
    }).map(([r]) => r);
  }
  return limitOf(c, acc);
}

export function query(tables, sql) {
  DB = tables || {};
  const ast = parse(String(sql));
  return runCompound(ast).map((r) => r.map(val));
}
