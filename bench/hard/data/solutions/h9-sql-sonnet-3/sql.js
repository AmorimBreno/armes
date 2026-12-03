// Mini motor SQL com semântica do SQLite. ints = BigInt, reais = number.
const KW = new Set(['select','distinct','all','from','where','group','by','having','order','limit','offset','join','inner','left','outer','cross','on','as','and','or','not','is','in','like','between','null','case','when','then','else','end','union','asc','desc','true','false','isnull','notnull','escape']);
const AGG = new Set(['count', 'sum', 'avg', 'min', 'max', 'total']);
const MAXI = 9223372036854775807n, MINI = -9223372036854775808n;

function tokenize(sql) {
  const t = []; let i = 0; const n = sql.length;
  while (i < n) {
    const c = sql[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && sql[i + 1] === '-') { while (i < n && sql[i] !== '\n') i++; continue; }
    if (c === '/' && sql[i + 1] === '*') { const e = sql.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === "'") {
      let s = ''; i++;
      for (;;) {
        if (i >= n) throw new Error('string não terminada');
        if (sql[i] === "'") { if (sql[i + 1] === "'") { s += "'"; i += 2; continue; } i++; break; }
        s += sql[i++];
      }
      t.push({ k: 'str', v: s }); continue;
    }
    if (c === '"' || c === '`' || c === '[') {
      const q = c === '[' ? ']' : c; let s = ''; i++;
      for (;;) {
        if (i >= n) throw new Error('identificador não terminado');
        if (sql[i] === q) { if (q !== ']' && sql[i + 1] === q) { s += q; i += 2; continue; } i++; break; }
        s += sql[i++];
      }
      t.push({ k: 'id', v: s, q: true }); continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(sql[i + 1] || ''))) {
      const m = /^(0[xX][0-9a-fA-F]+|[0-9]*\.?[0-9]*([eE][+-]?[0-9]+)?)/.exec(sql.slice(i));
      const s = m[0]; i += s.length;
      let v;
      if (/^0[xX]/.test(s)) v = BigInt(s);
      else if (/^[0-9]+$/.test(s)) { v = BigInt(s); if (v > MAXI) v = Number(s); }
      else v = Number(s);
      t.push({ k: 'num', v }); continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < n && /[A-Za-z0-9_$]/.test(sql[j])) j++;
      t.push({ k: 'id', v: sql.slice(i, j) }); i = j; continue;
    }
    const three = sql.slice(i, i + 2);
    if (['||', '<=', '>=', '<>', '!=', '==', '<<', '>>'].includes(three)) { t.push({ k: 'op', v: three }); i += 2; continue; }
    if ('+-*/%(),.=<>&|~;'.includes(c)) { t.push({ k: 'op', v: c }); i++; continue; }
    throw new Error('caractere inválido: ' + c);
  }
  t.push({ k: 'eof' });
  return t;
}

class Parser {
  constructor(sql) { this.t = tokenize(sql); this.p = 0; }
  get cur() { return this.t[this.p]; }
  isKw(w, o = 0) { const x = this.t[this.p + o]; return x && x.k === 'id' && !x.q && x.v.toLowerCase() === w; }
  isOp(v, o = 0) { const x = this.t[this.p + o]; return x && x.k === 'op' && x.v === v; }
  acceptKw(w) { if (this.isKw(w)) { this.p++; return true; } return false; }
  acceptOp(v) { if (this.isOp(v)) { this.p++; return true; } return false; }
  expectKw(w) { if (!this.acceptKw(w)) throw new Error('esperava ' + w); }
  expectOp(v) { if (!this.acceptOp(v)) throw new Error('esperava ' + v); }
  isReserved(x) { return x.k === 'id' && !x.q && KW.has(x.v.toLowerCase()); }
  ident() {
    const x = this.cur;
    if (x.k !== 'id' || this.isReserved(x)) throw new Error('identificador esperado');
    this.p++; return x.v;
  }
  parseStatement() {
    const s = this.parseCompound();
    this.acceptOp(';');
    if (this.cur.k !== 'eof') throw new Error('sintaxe: sobra texto');
    return s;
  }
  parseCompound() {
    const parts = [this.parseCore()]; const ops = [];
    while (this.isKw('union')) {
      this.p++; ops.push(this.acceptKw('all') ? 'all' : 'distinct');
      parts.push(this.parseCore());
    }
    let order = null, limit = null, offset = null;
    if (this.isKw('order')) { this.p++; this.expectKw('by'); order = this.parseOrder(); }
    if (this.acceptKw('limit')) {
      limit = this.parseExpr();
      if (this.acceptKw('offset')) offset = this.parseExpr();
      else if (this.acceptOp(',')) { offset = limit; limit = this.parseExpr(); }
    }
    return { parts, ops, order, limit, offset };
  }
  parseOrder() {
    const r = [];
    do {
      const e = this.parseExpr(); let desc = false;
      if (this.acceptKw('desc')) desc = true; else this.acceptKw('asc');
      r.push({ e, desc });
    } while (this.acceptOp(','));
    return r;
  }
  parseCore() {
    this.expectKw('select');
    const c = { distinct: false, items: [], from: null, joins: [], where: null, group: null, having: null };
    if (this.acceptKw('distinct')) c.distinct = true; else this.acceptKw('all');
    do {
      if (this.isOp('*')) { this.p++; c.items.push({ star: true }); continue; }
      if (this.cur.k === 'id' && this.isOp('.', 1) && this.isOp('*', 2)) {
        const tb = this.ident(); this.p += 2; c.items.push({ star: true, table: tb }); continue;
      }
      const e = this.parseExpr(); let alias = null;
      if (this.acceptKw('as')) alias = this.aliasName();
      else if (this.cur.k === 'id' && !this.isReserved(this.cur)) alias = this.ident();
      c.items.push({ e, alias });
    } while (this.acceptOp(','));
    if (this.acceptKw('from')) {
      c.from = this.parseTableRef();
      for (;;) {
        if (this.acceptOp(',')) { c.joins.push({ type: 'inner', t: this.parseTableRef(), on: null }); continue; }
        let type = null;
        if (this.isKw('join')) type = 'inner';
        else if (this.isKw('inner') || this.isKw('cross')) { this.p++; type = 'inner'; }
        else if (this.isKw('left')) { this.p++; this.acceptKw('outer'); type = 'left'; }
        if (!type) break;
        this.expectKw('join');
        const t = this.parseTableRef(); let on = null;
        if (this.acceptKw('on')) on = this.parseExpr();
        c.joins.push({ type, t, on });
      }
    }
    if (this.acceptKw('where')) c.where = this.parseExpr();
    if (this.isKw('group')) {
      this.p++; this.expectKw('by'); c.group = [];
      do c.group.push(this.parseExpr()); while (this.acceptOp(','));
    }
    if (this.acceptKw('having')) c.having = this.parseExpr();
    return c;
  }
  aliasName() {
    const x = this.cur;
    if (x.k === 'str') { this.p++; return x.v; }
    return this.ident();
  }
  parseTableRef() {
    const name = this.ident(); let alias = name;
    if (this.acceptKw('as')) alias = this.ident();
    else if (this.cur.k === 'id' && !this.isReserved(this.cur)) alias = this.ident();
    return { name, alias };
  }
  parseExpr() { return this.parseOr(); }
  parseOr() {
    let l = this.parseAnd();
    while (this.acceptKw('or')) l = { t: 'or', l, r: this.parseAnd() };
    return l;
  }
  parseAnd() {
    let l = this.parseNot();
    while (this.acceptKw('and')) l = { t: 'and', l, r: this.parseNot() };
    return l;
  }
  parseNot() {
    if (this.acceptKw('not')) return { t: 'not', e: this.parseNot() };
    return this.parseEq();
  }
  parseEq() {
    let l = this.parseCmp();
    for (;;) {
      const x = this.cur;
      if (x.k === 'op' && ['=', '==', '!=', '<>'].includes(x.v)) {
        this.p++; const r = this.parseCmp();
        l = { t: 'bin', op: x.v === '=' || x.v === '==' ? '=' : '!=', l, r }; continue;
      }
      if (this.isKw('is')) {
        this.p++; const neg = this.acceptKw('not');
        if (this.acceptKw('distinct')) { this.expectKw('from'); }
        const r = this.parseCmp();
        l = { t: 'is', l, r, neg }; continue;
      }
      if (this.isKw('isnull')) { this.p++; l = { t: 'isnull', e: l, neg: false }; continue; }
      if (this.isKw('notnull')) { this.p++; l = { t: 'isnull', e: l, neg: true }; continue; }
      let neg = false, o = 0;
      if (this.isKw('not')) {
        if (this.isKw('in', 1) || this.isKw('like', 1) || this.isKw('between', 1)) { neg = true; o = 1; }
        else if (this.isKw('null', 1)) { this.p += 2; l = { t: 'isnull', e: l, neg: true }; continue; }
        else break;
      }
      if (this.isKw('in', o)) {
        this.p += o + 1; this.expectOp('(');
        const list = [];
        if (!this.isOp(')')) do list.push(this.parseExpr()); while (this.acceptOp(','));
        this.expectOp(')');
        l = { t: 'in', e: l, list, neg }; continue;
      }
      if (this.isKw('like', o)) {
        this.p += o + 1; const r = this.parseCmp(); let esc = null;
        if (this.acceptKw('escape')) esc = this.parseCmp();
        l = { t: 'like', e: l, r, esc, neg }; continue;
      }
      if (this.isKw('between', o)) {
        this.p += o + 1; const lo = this.parseCmp(); this.expectKw('and'); const hi = this.parseCmp();
        l = { t: 'between', e: l, lo, hi, neg }; continue;
      }
      break;
    }
    return l;
  }
  parseCmp() {
    let l = this.parseBit();
    while (this.cur.k === 'op' && ['<', '<=', '>', '>='].includes(this.cur.v)) {
      const op = this.cur.v; this.p++; l = { t: 'bin', op, l, r: this.parseBit() };
    }
    return l;
  }
  parseBit() {
    let l = this.parseAdd();
    while (this.cur.k === 'op' && ['&', '|', '<<', '>>'].includes(this.cur.v)) {
      const op = this.cur.v; this.p++; l = { t: 'bin', op, l, r: this.parseAdd() };
    }
    return l;
  }
  parseAdd() {
    let l = this.parseMul();
    while (this.cur.k === 'op' && (this.cur.v === '+' || this.cur.v === '-')) {
      const op = this.cur.v; this.p++; l = { t: 'bin', op, l, r: this.parseMul() };
    }
    return l;
  }
  parseMul() {
    let l = this.parseConcat();
    while (this.cur.k === 'op' && ['*', '/', '%'].includes(this.cur.v)) {
      const op = this.cur.v; this.p++; l = { t: 'bin', op, l, r: this.parseConcat() };
    }
    return l;
  }
  parseConcat() {
    let l = this.parseUnary();
    while (this.acceptOp('||')) l = { t: 'bin', op: '||', l, r: this.parseUnary() };
    return l;
  }
  parseUnary() {
    if (this.acceptOp('-')) return { t: 'neg', e: this.parseUnary() };
    if (this.acceptOp('+')) return this.parseUnary();
    if (this.acceptOp('~')) return { t: 'bitnot', e: this.parseUnary() };
    return this.parsePrimary();
  }
  parsePrimary() {
    const x = this.cur;
    if (x.k === 'num') { this.p++; return { t: 'lit', v: x.v }; }
    if (x.k === 'str') { this.p++; return { t: 'lit', v: x.v }; }
    if (x.k === 'op' && x.v === '(') {
      this.p++; const e = this.parseExpr(); this.expectOp(')'); return e;
    }
    if (x.k === 'id' && !x.q) {
      const w = x.v.toLowerCase();
      if (w === 'null') { this.p++; return { t: 'lit', v: null }; }
      if (w === 'true') { this.p++; return { t: 'lit', v: 1n }; }
      if (w === 'false') { this.p++; return { t: 'lit', v: 0n }; }
      if (w === 'case') {
        this.p++; let base = null;
        if (!this.isKw('when')) base = this.parseExpr();
        const whens = [];
        while (this.acceptKw('when')) { const c = this.parseExpr(); this.expectKw('then'); whens.push([c, this.parseExpr()]); }
        if (!whens.length) throw new Error('CASE sem WHEN');
        let els = null;
        if (this.acceptKw('else')) els = this.parseExpr();
        this.expectKw('end');
        return { t: 'case', base, whens, els };
      }
      if (KW.has(w)) throw new Error('sintaxe: ' + x.v);
    }
    if (x.k === 'id') {
      this.p++;
      if (this.isOp('(') ) {
        this.p++;
        const name = x.v.toLowerCase(); let distinct = false, star = false; const args = [];
        if (this.acceptOp('*')) star = true;
        else if (!this.isOp(')')) {
          if (this.acceptKw('distinct')) distinct = true;
          do args.push(this.parseExpr()); while (this.acceptOp(','));
        }
        this.expectOp(')');
        return { t: 'fn', name, args, distinct, star };
      }
      if (this.isOp('.')) {
        this.p++; const col = this.ident();
        return { t: 'col', table: x.v, name: col };
      }
      return { t: 'col', table: null, name: x.v };
    }
    throw new Error('sintaxe: token inesperado');
  }
}

// ---------- valores ----------
const isInt = (v) => typeof v === 'bigint';
const isNum = (v) => typeof v === 'bigint' || typeof v === 'number';
function normInt(b) { return b > MAXI || b < MINI ? Number(b) : b; }
function numPrefix(s) {
  const m = /^\s*[+-]?(\d+\.?\d*([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)/.exec(s);
  if (!m) return 0n;
  const str = m[0].trim();
  if (/^[+-]?\d+$/.test(str)) { const b = BigInt(str); return b > MAXI || b < MINI ? Number(str) : b; }
  return Number(str);
}
function toNumeric(v) { return typeof v === 'string' ? numPrefix(v) : v; }
function realToText(v) {
  if (Number.isNaN(v)) return 'NaN';
  if (v === Infinity) return 'Inf'; if (v === -Infinity) return '-Inf';
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return v.toFixed(0) + '.0';
  let p = v.toPrecision(15);
  if (Number(p) !== v) p = v.toPrecision(17);
  let n = Number(p);
  let s;
  const ex = n === 0 ? 0 : Math.floor(Math.log10(Math.abs(n)));
  if (ex >= 15 || ex < -4) {
    s = n.toExponential(p.replace(/^-/, '').replace(/[.e].*$/, '').length >= 0 ? (Number(p) === v ? 14 : 16) : 14);
    let [m, e] = s.split('e');
    if (m.includes('.')) m = m.replace(/0+$/, '').replace(/\.$/, '.0');
    else m += '.0';
    const sign = e[0] === '-' ? '-' : '+'; e = e.replace(/^[+-]/, '');
    return m + 'e' + sign + (e.length < 2 ? '0' + e : e);
  }
  s = String(n);
  if (s.includes('e')) s = n.toFixed(20).replace(/0+$/, '');
  if (!s.includes('.')) s += '.0';
  return s;
}
function toText(v) {
  if (v === null) return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'bigint') return v.toString();
  return realToText(v);
}
function truth(v) {
  if (v === null) return null;
  if (typeof v === 'string') v = numPrefix(v);
  return Number(v) !== 0;
}
const B = (b) => (b === null ? null : b ? 1n : 0n);
const rank = (v) => (v === null ? 0 : typeof v === 'string' ? 2 : 1);
function cmpStr(a, b) {
  if (a === b) return 0;
  let ascii = true;
  for (let i = 0; i < a.length && ascii; i++) if (a.charCodeAt(i) > 127) ascii = false;
  for (let i = 0; i < b.length && ascii; i++) if (b.charCodeAt(i) > 127) ascii = false;
  if (ascii) return a < b ? -1 : 1;
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}
function cmp(a, b) {
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 0) return 0;
  if (ra === 2) return cmpStr(a, b);
  if (a < b) return -1; if (a > b) return 1; return 0;
}
function arith(op, a, b) {
  if (a === null || b === null) return null;
  a = toNumeric(a); b = toNumeric(b);
  if (op === '%' || op === '&' || op === '|' || op === '<<' || op === '>>') {
    const toI = (x) => (typeof x === 'bigint' ? x : Number.isNaN(x) ? 0n : x >= 9.2233720368547758e18 ? MAXI : x <= -9.2233720368547758e18 ? MINI : BigInt(Math.trunc(x)));
    const x = toI(a), y = toI(b);
    if (op === '%') {
      if (y === 0n) return null;
      const r = x % y;
      return (isInt(a) && isInt(b)) ? r : Number(r);
    }
    if (op === '&') return BigInt.asIntN(64, x & y);
    if (op === '|') return BigInt.asIntN(64, x | y);
    let sh = op === '<<' ? y : -y;
    if (sh >= 64n) return 0n;
    if (sh <= -64n) return x < 0n ? -1n : 0n;
    return sh >= 0n ? BigInt.asIntN(64, x << sh) : x >> -sh;
  }
  if (isInt(a) && isInt(b)) {
    if (op === '+') return normInt(a + b);
    if (op === '-') return normInt(a - b);
    if (op === '*') return normInt(a * b);
    if (op === '/') return b === 0n ? null : normInt(a / b);
  }
  const x = Number(a), y = Number(b);
  if (op === '+') return x + y;
  if (op === '-') return x - y;
  if (op === '*') return x * y;
  if (op === '/') return y === 0 ? null : x / y;
}
function likeRe(pat, esc) {
  let s = '^';
  for (let i = 0; i < pat.length; i++) {
    const c = pat[i];
    if (esc !== null && c === esc && i + 1 < pat.length) { i++; s += pat[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); continue; }
    if (c === '%') s += '[\\s\\S]*';
    else if (c === '_') s += '[\\s\\S]';
    else s += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return s + '$';
}
const asciiLower = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const asciiUpper = (s) => s.replace(/[a-z]/g, (c) => c.toUpperCase());

function hasAgg(e) {
  if (!e || typeof e !== 'object') return false;
  if (e.t === 'fn' && AGG.has(e.name) && (e.name !== 'min' && e.name !== 'max' || e.args.length === 1)) return true;
  for (const k in e) {
    const v = e[k];
    if (Array.isArray(v)) { for (const x of v) { if (Array.isArray(x) ? x.some(hasAgg) : hasAgg(x)) return true; } }
    else if (v && typeof v === 'object' && hasAgg(v)) return true;
  }
  return false;
}

// ---------- avaliação ----------
function ev(e, env) {
  switch (e.t) {
    case 'lit': return e.v;
    case 'col': return lookup(e, env);
    case 'neg': { const v = ev(e.e, env); if (v === null) return null; const n = toNumeric(v); return typeof n === 'bigint' ? normInt(-n) : -n; }
    case 'bitnot': { const v = ev(e.e, env); if (v === null) return null; const n = toNumeric(v); return ~(typeof n === 'bigint' ? n : BigInt(Math.trunc(n))); }
    case 'not': { const v = truth(ev(e.e, env)); return v === null ? null : B(!v); }
    case 'and': {
      const a = truth(ev(e.l, env)); if (a === false) return 0n;
      const b = truth(ev(e.r, env)); if (b === false) return 0n;
      return a === null || b === null ? null : 1n;
    }
    case 'or': {
      const a = truth(ev(e.l, env)); if (a === true) return 1n;
      const b = truth(ev(e.r, env)); if (b === true) return 1n;
      return a === null || b === null ? null : 0n;
    }
    case 'bin': {
      const a = ev(e.l, env), b = ev(e.r, env);
      switch (e.op) {
        case '||': { if (a === null || b === null) return null; return toText(a) + toText(b); }
        case '=': case '!=': case '<': case '<=': case '>': case '>=': {
          if (a === null || b === null) return null;
          const c = cmp(a, b);
          return B(e.op === '=' ? c === 0 : e.op === '!=' ? c !== 0 : e.op === '<' ? c < 0 : e.op === '<=' ? c <= 0 : e.op === '>' ? c > 0 : c >= 0);
        }
        default: return arith(e.op, a, b);
      }
    }
    case 'is': { const c = cmp(ev(e.l, env), ev(e.r, env)) === 0; return B(e.neg ? !c : c); }
    case 'isnull': { const n = ev(e.e, env) === null; return B(e.neg ? !n : n); }
    case 'in': {
      const v = ev(e.e, env);
      if (v === null) return e.list.length === 0 ? B(e.neg) : null;
      let sawNull = false, found = false;
      for (const x of e.list) {
        const w = ev(x, env);
        if (w === null) sawNull = true; else if (cmp(v, w) === 0) { found = true; break; }
      }
      const r = found ? 1n : sawNull ? null : 0n;
      return e.neg ? (r === null ? null : B(r === 0n)) : r;
    }
    case 'between': {
      const v = ev(e.e, env), lo = ev(e.lo, env), hi = ev(e.hi, env);
      const a = v === null || lo === null ? null : cmp(v, lo) >= 0;
      const b = v === null || hi === null ? null : cmp(v, hi) <= 0;
      let r;
      if (a === false || b === false) r = false; else if (a === null || b === null) r = null; else r = true;
      return r === null ? null : B(e.neg ? !r : r);
    }
    case 'like': {
      const v = ev(e.e, env), p = ev(e.r, env); const esc = e.esc ? ev(e.esc, env) : null;
      if (v === null || p === null) return null;
      const re = new RegExp(likeRe(asciiLower(toText(p)), esc === null ? null : asciiLower(toText(esc))), 's');
      const r = re.test(asciiLower(toText(v)));
      return B(e.neg ? !r : r);
    }
    case 'case': {
      const base = e.base ? ev(e.base, env) : undefined;
      for (const [c, r] of e.whens) {
        const cv = ev(c, env);
        if (base !== undefined) { if (base !== null && cv !== null && cmp(base, cv) === 0) return ev(r, env); }
        else if (truth(cv) === true) return ev(r, env);
      }
      return e.els ? ev(e.els, env) : null;
    }
    case 'fn': return evFn(e, env);
  }
  throw new Error('expressão desconhecida');
}
function lookup(e, env) {
  const name = e.name.toLowerCase(); let found = null, count = 0;
  const tb = e.table ? e.table.toLowerCase() : null;
  for (let i = 0; i < env.srcs.length; i++) {
    const s = env.srcs[i];
    if (tb && s.alias.toLowerCase() !== tb) continue;
    const idx = s.lc.indexOf(name);
    if (idx >= 0) { count++; found = { i, idx }; }
  }
  if (count > 1 && !tb) throw new Error('coluna ambígua: ' + e.name);
  if (count === 0) {
    if (!tb && env.aliases && env.aliases.has(name) && !env.inAlias?.has(name)) {
      const ia = env.inAlias || (env.inAlias = new Set()); ia.add(name);
      try { return ev(env.aliases.get(name), env); } finally { ia.delete(name); }
    }
    throw new Error('coluna inexistente: ' + e.name);
  }
  const vals = env.vals;
  if (env.group && !vals) { // grupo vazio
    return null;
  }
  const row = vals[found.i];
  return row ? row[found.idx] : null;
}
function evFn(e, env) {
  const n = e.name;
  if (AGG.has(n) && (e.star || e.args.length === 1 || (n !== 'min' && n !== 'max'))) {
    if (!env.group) throw new Error('agregado fora de contexto');
    return aggregate(e, env);
  }
  const a = e.args.map((x) => ev(x, env));
  const need = (k) => { if (a.length !== k) throw new Error('argumentos inválidos para ' + n); };
  switch (n) {
    case 'coalesce': if (a.length < 2) throw new Error('coalesce'); for (const v of a) if (v !== null) return v; return null;
    case 'ifnull': need(2); return a[0] !== null ? a[0] : a[1];
    case 'nullif': need(2); return a[0] !== null && a[1] !== null && cmp(a[0], a[1]) === 0 ? null : a[0];
    case 'abs': { need(1); if (a[0] === null) return null; const v = toNumeric(a[0]); return typeof v === 'bigint' ? normInt(v < 0n ? -v : v) : Math.abs(v); }
    case 'length': { need(1); if (a[0] === null) return null; return BigInt(Array.from(toText(a[0])).length); }
    case 'upper': need(1); return a[0] === null ? null : asciiUpper(toText(a[0]));
    case 'lower': need(1); return a[0] === null ? null : asciiLower(toText(a[0]));
    case 'typeof': need(1); return a[0] === null ? 'null' : typeof a[0] === 'bigint' ? 'integer' : typeof a[0] === 'number' ? 'real' : 'text';
    case 'min': case 'max': {
      if (a.some((v) => v === null)) return null;
      let r = a[0]; for (const v of a) if (n === 'min' ? cmp(v, r) < 0 : cmp(v, r) > 0) r = v; return r;
    }
    case 'round': {
      if (a[0] === null) return null;
      const d = a.length > 1 ? Number(toNumeric(a[1])) : 0; const v = Number(toNumeric(a[0]));
      const f = 10 ** Math.max(0, Math.min(30, Math.trunc(d)));
      const r = Math.sign(v) * Math.round(Math.abs(v) * f) / f; return r;
    }
    case 'substr': case 'substring': {
      if (a.length < 2 || a.length > 3) throw new Error('substr');
      if (a.some((v) => v === null)) return null;
      const chars = Array.from(toText(a[0])); const len = chars.length;
      const iv = toNumeric(a[1]); let p1 = typeof iv === 'bigint' ? Number(iv) : Math.trunc(iv);
      let p2, neg = false;
      if (a.length === 3) { const nv = toNumeric(a[2]); p2 = typeof nv === 'bigint' ? Number(nv) : Math.trunc(nv); } else p2 = 1e9;
      if (p2 < 0) { p2 = -p2; neg = true; }
      if (p1 < 0) { p1 += len; if (p1 < 0) { p2 += p1; if (p2 < 0) p2 = 0; p1 = 0; } }
      else if (p1 > 0) p1--;
      else if (p2 > 0) p2--;
      if (neg) { p1 -= p2; if (p1 < 0) { p2 += p1; p1 = 0; } }
      return chars.slice(p1, p1 + p2).join('');
    }
  }
  throw new Error('função desconhecida: ' + n);
}
function aggregate(e, env) {
  const rows = env.group; const n = e.name;
  if (n === 'count' && e.star) return BigInt(rows.length);
  if (e.args.length !== 1) throw new Error('agregado: argumentos inválidos');
  let vals = [];
  for (const vs of rows) {
    const v = ev(e.args[0], { ...env, vals: vs, group: null });
    if (v !== null) vals.push(v);
  }
  if (e.distinct) { const out = []; for (const v of vals) if (!out.some((w) => cmp(v, w) === 0)) out.push(v); vals = out; }
  switch (n) {
    case 'count': return BigInt(vals.length);
    case 'min': case 'max': {
      if (!vals.length) return null;
      let r = vals[0]; for (const v of vals) if (n === 'min' ? cmp(v, r) < 0 : cmp(v, r) > 0) r = v; return r;
    }
    case 'sum': case 'total': case 'avg': {
      if (!vals.length) return n === 'sum' ? null : n === 'total' ? 0 : null;
      const nums = vals.map(toNumeric);
      if (n === 'avg') return nums.reduce((s, v) => s + Number(v), 0) / nums.length;
      if (n === 'sum' && nums.every(isInt)) {
        const s = nums.reduce((x, y) => x + y, 0n);
        if (s > MAXI || s < MINI) throw new Error('integer overflow');
        return s;
      }
      return nums.reduce((s, v) => s + Number(v), 0);
    }
  }
}

// ---------- execução ----------
function runCore(tables, c, order, forceOrderIdx) {
  const tmap = new Map();
  for (const k of Object.keys(tables)) tmap.set(k.toLowerCase(), tables[k]);
  const getT = (r) => {
    const t = tmap.get(r.name.toLowerCase());
    if (!t) throw new Error('tabela inexistente: ' + r.name);
    return { alias: r.alias, cols: t.columns, lc: t.columns.map((x) => String(x).toLowerCase()), rows: t.rows.map((row) => row.map(inVal)) };
  };
  const srcs = [];
  let combos = [[]];
  if (c.from) {
    const s0 = getT(c.from); srcs.push(s0);
    combos = s0.rows.map((r) => [r]);
    for (const j of c.joins) {
      const s = getT(j.t); srcs.push(s);
      const next = [];
      for (const left of combos) {
        let matched = false;
        for (const r of s.rows) {
          const cand = [...left, r];
          if (j.on) {
            const env = { srcs: srcs.slice(0, cand.length), vals: cand, aliases: null };
            if (truth(ev(j.on, env)) !== true) continue;
          }
          matched = true; next.push(cand);
        }
        if (!matched && j.type === 'left') next.push([...left, null]);
      }
      combos = next;
    }
  }
  const aliases = new Map();
  // itens
  const items = [];
  for (const it of c.items) {
    if (it.star) {
      if (!c.from) throw new Error('* sem FROM');
      let any = false;
      srcs.forEach((s, i) => {
        if (it.table && s.alias.toLowerCase() !== it.table.toLowerCase()) return;
        any = true;
        s.cols.forEach((col, k) => items.push({ e: { t: 'col', table: s.alias, name: String(col), _i: i, _k: k }, name: String(col), direct: [i, k] }));
      });
      if (!any) throw new Error('tabela inexistente: ' + it.table);
    } else {
      const name = it.alias ?? (it.e.t === 'col' ? it.e.name : '');
      items.push({ e: it.e, name, alias: it.alias });
      if (it.alias) aliases.set(it.alias.toLowerCase(), it.e);
    }
  }
  const baseEnv = { srcs, aliases };
  const full = srcs.length ? srcs : [];
  const mk = (vals, group) => ({ srcs: full, vals, group, aliases });
  let rowsEnv = combos.map((vals) => vals);
  if (c.where) {
    if (hasAgg(c.where)) throw new Error('agregado em WHERE');
    rowsEnv = rowsEnv.filter((vals) => truth(ev(c.where, mk(vals, null))) === true);
  }
  const orderTerms = order || [];
  const aggMode = !!c.group || items.some((i) => hasAgg(i.e)) || hasAgg(c.having) || orderTerms.some((o) => hasAgg(o.e));
  const resolveRef = (e) => {
    if (e.t === 'lit' && typeof e.v === 'bigint') {
      const k = Number(e.v);
      if (k < 1 || k > items.length) throw new Error('ORDER BY fora do intervalo');
      return { idx: k - 1 };
    }
    if (e.t === 'col' && !e.table) {
      const nm = e.name.toLowerCase();
      const k = items.findIndex((i) => i.alias && i.alias.toLowerCase() === nm);
      if (k >= 0) return { idx: k };
    }
    return { e };
  };
  const out = []; // {vals, keys}
  const emit = (vals, group) => {
    const env = mk(vals, group);
    if (c.having && truth(ev(c.having, env)) !== true) return;
    const outv = items.map((it) => ev(it.e, env));
    const keys = orderTerms.map((o) => { const r = resolveRef(o.e); return r.idx !== undefined ? outv[r.idx] : ev(r.e, env); });
    out.push({ outv, keys });
  };
  if (c.having && !aggMode) throw new Error('HAVING sem agregação');
  if (aggMode) {
    if (c.group) {
      const gexprs = c.group.map((g) => { const r = resolveRef(g); return r.idx !== undefined ? items[r.idx].e : r.e; });
      const map = new Map();
      for (const vals of rowsEnv) {
        const env = mk(vals, null);
        const kv = gexprs.map((g) => ev(g, env));
        const key = kv.map((v) => (v === null ? 'N' : typeof v === 'string' ? 'S' + v.length + ':' + v : 'n' + Number(v))).join('|');
        let g = map.get(key);
        if (!g) { g = { kv, rows: [] }; map.set(key, g); }
        g.rows.push(vals);
      }
      const groups = [...map.values()];
      groups.sort((x, y) => { for (let i = 0; i < x.kv.length; i++) { const r = cmp(x.kv[i], y.kv[i]); if (r) return r; } return 0; });
      for (const g of groups) emit(g.rows[0], g.rows);
    } else {
      emit(rowsEnv.length ? rowsEnv[0] : srcs.map(() => null), rowsEnv);
    }
  } else {
    for (const vals of rowsEnv) emit(vals, null);
  }
  let res = out;
  if (c.distinct) {
    const seen = []; res = [];
    for (const r of out) if (!seen.some((s) => s.every((v, i) => cmp(v, r.outv[i]) === 0))) { seen.push(r.outv); res.push(r); }
  }
  if (orderTerms.length) sortRows(res, orderTerms);
  return { rows: res, names: items.map((i) => i.name), items };
}
function sortRows(res, terms) {
  res.sort((x, y) => {
    for (let i = 0; i < terms.length; i++) {
      const r = cmp(x.keys[i], y.keys[i]);
      if (r) return terms[i].desc ? -r : r;
    }
    return 0;
  });
}
function inVal(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER ? BigInt(v) : v;
  if (typeof v === 'bigint') return v;
  if (typeof v === 'boolean') return v ? 1n : 0n;
  return String(v);
}
const outVal = (v) => (typeof v === 'bigint' ? Number(v) : v);
function evalConstInt(e, what) {
  const v = ev(e, { srcs: [], vals: [], aliases: null });
  const n = toNumeric(v);
  if (v === null || typeof n !== 'bigint' && !Number.isInteger(n)) throw new Error(what + ' inválido');
  return Number(n);
}

export function query(tables, sql) {
  const st = new Parser(String(sql)).parseStatement();
  let rows, names;
  if (st.parts.length === 1) {
    const r = runCore(tables, st.parts[0], st.order);
    rows = r.rows.map((x) => x.outv);
  } else {
    const rs = st.parts.map((p) => runCore(tables, p, null));
    const w = rs[0].names.length;
    for (const r of rs) if (r.names.length !== w) throw new Error('SELECTs com número de colunas diferente');
    rows = rs[0].rows.map((x) => x.outv);
    for (let i = 1; i < rs.length; i++) {
      const add = rs[i].rows.map((x) => x.outv);
      rows = rows.concat(add);
      if (st.ops[i - 1] === 'distinct') {
        const seen = []; const o = [];
        for (const r of rows) if (!seen.some((s) => s.every((v, k) => cmp(v, r[k]) === 0))) { seen.push(r); o.push(r); }
        rows = o.sort((a, b) => { for (let k = 0; k < w; k++) { const c = cmp(a[k], b[k]); if (c) return c; } return 0; });
      }
    }
    if (st.order) {
      const names = rs[0].names.map((x) => x.toLowerCase());
      const terms = st.order.map((o) => {
        const e = o.e;
        let idx;
        if (e.t === 'lit' && typeof e.v === 'bigint') { idx = Number(e.v) - 1; if (idx < 0 || idx >= w) throw new Error('ORDER BY fora do intervalo'); }
        else if (e.t === 'col' && !e.table) { idx = names.indexOf(e.name.toLowerCase()); if (idx < 0) throw new Error('ORDER BY inválido'); }
        else throw new Error('ORDER BY inválido em UNION');
        return { idx, desc: o.desc };
      });
      rows = rows.map((r) => ({ outv: r, keys: terms.map((t) => r[t.idx]) }));
      sortRows(rows, terms);
      rows = rows.map((x) => x.outv);
    }
  }
  if (st.limit) {
    let lim = evalConstInt(st.limit, 'LIMIT');
    const off = st.offset ? Math.max(0, evalConstInt(st.offset, 'OFFSET')) : 0;
    rows = lim < 0 ? rows.slice(off) : rows.slice(off, off + lim);
  }
  return rows.map((r) => r.map(outVal));
}
