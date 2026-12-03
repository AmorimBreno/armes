// Mini motor SQL com semântica do SQLite (sem afinidade de coluna).
const MAXI = 9223372036854775807n, MINI = -9223372036854775808n;
const inRange = (x) => x >= MINI && x <= MAXI;
const isInt = (v) => typeof v === 'bigint';
const isReal = (v) => typeof v === 'number';

// ---------- tokenizer ----------
const RESERVED = new Set(['SELECT','FROM','WHERE','GROUP','HAVING','ORDER','LIMIT','OFFSET','JOIN','INNER','LEFT','OUTER','ON','UNION','ALL','INTERSECT','EXCEPT','CROSS','AS','BY','AND','OR','NOT','USING','NATURAL','DISTINCT','CASE','WHEN','THEN','ELSE','END','IS','IN','LIKE','BETWEEN','NULL','ASC','DESC','ESCAPE','GLOB','ISNULL','NOTNULL']);
function tokenize(sql) {
  const out = []; let i = 0; const n = sql.length;
  while (i < n) {
    const c = sql[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && sql[i + 1] === '-') { while (i < n && sql[i] !== '\n') i++; continue; }
    if (c === '/' && sql[i + 1] === '*') { const j = sql.indexOf('*/', i + 2); i = j < 0 ? n : j + 2; continue; }
    if (c === "'") {
      let s = ''; i++;
      for (;;) {
        if (i >= n) throw new Error('string não terminada');
        if (sql[i] === "'") { if (sql[i + 1] === "'") { s += "'"; i += 2; continue; } i++; break; }
        s += sql[i++];
      }
      out.push({ t: 'str', v: s }); continue;
    }
    if (c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c; let s = ''; i++;
      for (;;) {
        if (i >= n) throw new Error('identificador não terminado');
        if (sql[i] === close) { if (close !== ']' && sql[i + 1] === close) { s += close; i += 2; continue; } i++; break; }
        s += sql[i++];
      }
      out.push({ t: 'id', v: s, q: true }); continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(sql[i + 1] || ''))) {
      const m = /^(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(sql.slice(i));
      const txt = m[0]; i += txt.length;
      if (/^0[xX]/.test(txt)) { const b = BigInt(txt); out.push({ t: 'num', v: inRange(b) ? b : Number(b) }); }
      else if (/[.eE]/.test(txt)) out.push({ t: 'num', v: Number(txt) });
      else { const b = BigInt(txt); out.push({ t: 'num', v: inRange(b) ? b : Number(txt) }); }
      if (/[A-Za-z_]/.test(sql[i] || '')) throw new Error('número malformado');
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < n && /[A-Za-z0-9_$]/.test(sql[j])) j++;
      out.push({ t: 'id', v: sql.slice(i, j), q: false }); i = j; continue;
    }
    const two = sql.slice(i, i + 2);
    if (['<=', '>=', '<>', '!=', '==', '||', '<<', '>>'].includes(two)) { out.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/%<>=(),.;&|~'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new Error('caractere inesperado: ' + c);
  }
  out.push({ t: 'eof' });
  return out;
}

// ---------- parser ----------
class Parser {
  constructor(sql) { this.tk = tokenize(sql); this.p = 0; }
  get cur() { return this.tk[this.p]; }
  peekAt(k) { return this.tk[Math.min(this.p + k, this.tk.length - 1)]; }
  isKw(w, k = 0) { const t = this.peekAt(k); return t.t === 'id' && !t.q && t.v.toUpperCase() === w; }
  eatKw(w) { if (this.isKw(w)) { this.p++; return true; } return false; }
  expectKw(w) { if (!this.eatKw(w)) throw new Error('esperado ' + w); }
  isOp(v, k = 0) { const t = this.peekAt(k); return t.t === 'op' && t.v === v; }
  eatOp(v) { if (this.isOp(v)) { this.p++; return true; } return false; }
  expectOp(v) { if (!this.eatOp(v)) throw new Error('esperado ' + v); }
  ident() { const t = this.cur; if (t.t !== 'id') throw new Error('esperado identificador'); this.p++; return t.v; }

  parseStatement() {
    const q = this.parseCompound();
    this.eatOp(';');
    if (this.cur.t !== 'eof') throw new Error('sintaxe: sobra texto');
    return q;
  }
  parseCompound() {
    let first = this.parseCore();
    const parts = [first]; const ops = [];
    while (this.isKw('UNION') || this.isKw('INTERSECT') || this.isKw('EXCEPT')) {
      let op = this.cur.v.toUpperCase(); this.p++;
      if (op === 'UNION' && this.eatKw('ALL')) op = 'UNION ALL';
      ops.push(op); parts.push(this.parseCore());
    }
    if (parts.length === 1) return first;
    const last = parts[parts.length - 1];
    for (let i = 0; i < parts.length - 1; i++) if (parts[i].order || parts[i].limit) throw new Error('ORDER BY/LIMIT em posição inválida');
    const order = last.order, limit = last.limit, offset = last.offset;
    last.order = null; last.limit = null; last.offset = null;
    return { compound: true, parts, ops, order, limit, offset };
  }
  parseCore() {
    this.expectKw('SELECT');
    const c = { items: [], from: null, where: null, group: null, having: null, order: null, limit: null, offset: null, distinct: false };
    if (this.eatKw('DISTINCT')) c.distinct = true; else this.eatKw('ALL');
    for (;;) {
      if (this.isOp('*')) { this.p++; c.items.push({ star: true }); }
      else if (this.cur.t === 'id' && this.isOp('.', 1) && this.isOp('*', 2)) { const t = this.ident(); this.p += 2; c.items.push({ star: true, t }); }
      else {
        const e = this.parseExpr(); let alias = null;
        if (this.eatKw('AS')) alias = this.cur.t === 'str' ? this.tk[this.p++].v : this.ident();
        else if (this.cur.t === 'id' && (this.cur.q || !RESERVED.has(this.cur.v.toUpperCase()))) alias = this.ident();
        c.items.push({ e, alias });
      }
      if (!this.eatOp(',')) break;
    }
    if (this.eatKw('FROM')) {
      c.from = [this.parseTableRef(null)];
      for (;;) {
        if (this.eatOp(',')) { c.from.push(this.parseTableRef('cross')); continue; }
        let kind = null;
        if (this.isKw('JOIN')) { kind = 'inner'; this.p++; }
        else if (this.isKw('INNER') && this.isKw('JOIN', 1)) { kind = 'inner'; this.p += 2; }
        else if (this.isKw('CROSS') && this.isKw('JOIN', 1)) { kind = 'inner'; this.p += 2; }
        else if (this.isKw('LEFT')) { this.p++; this.eatKw('OUTER'); this.expectKw('JOIN'); kind = 'left'; }
        if (!kind) break;
        const r = this.parseTableRef(kind);
        if (this.eatKw('ON')) r.on = this.parseExpr();
        else if (kind === 'left') throw new Error('LEFT JOIN requer ON');
        c.from.push(r);
      }
    }
    if (this.eatKw('WHERE')) c.where = this.parseExpr();
    if (this.isKw('GROUP')) { this.p++; this.expectKw('BY'); c.group = [this.parseExpr()]; while (this.eatOp(',')) c.group.push(this.parseExpr()); }
    if (this.eatKw('HAVING')) c.having = this.parseExpr();
    if (this.isKw('ORDER')) {
      this.p++; this.expectKw('BY'); c.order = [];
      do {
        const e = this.parseExpr(); let desc = false;
        if (this.eatKw('DESC')) desc = true; else this.eatKw('ASC');
        c.order.push({ e, desc });
      } while (this.eatOp(','));
    }
    if (this.eatKw('LIMIT')) {
      c.limit = this.parseExpr();
      if (this.eatKw('OFFSET')) c.offset = this.parseExpr();
      else if (this.eatOp(',')) { c.offset = c.limit; c.limit = this.parseExpr(); }
    }
    return c;
  }
  parseTableRef(kind) {
    let name, sub = null;
    if (this.isOp('(')) { this.p++; sub = this.parseCompound(); this.expectOp(')'); name = null; }
    else name = this.ident();
    let alias = null;
    if (this.eatKw('AS')) alias = this.ident();
    else if (this.cur.t === 'id' && (this.cur.q || !RESERVED.has(this.cur.v.toUpperCase()))) alias = this.ident();
    if (sub && !alias) alias = '';
    return { kind, name, sub, alias: alias ?? name, on: null };
  }
  parseExpr() { return this.parseOr(); }
  parseOr() { let l = this.parseAnd(); while (this.eatKw('OR')) l = { k: 'or', l, r: this.parseAnd() }; return l; }
  parseAnd() { let l = this.parseNot(); while (this.eatKw('AND')) l = { k: 'and', l, r: this.parseNot() }; return l; }
  parseNot() { if (this.eatKw('NOT')) return { k: 'not', e: this.parseNot() }; return this.parseEq(); }
  parseEq() {
    let l = this.parseRel();
    for (;;) {
      const t = this.cur;
      if (t.t === 'op' && ['=', '==', '!=', '<>'].includes(t.v)) { this.p++; l = { k: 'bin', op: t.v === '==' ? '=' : t.v === '!=' ? '<>' : t.v, l, r: this.parseRel() }; continue; }
      if (this.isKw('IS')) {
        this.p++; const neg = this.eatKw('NOT');
        l = { k: 'is', neg, l, r: this.parseRel() }; continue;
      }
      if (this.isKw('ISNULL')) { this.p++; l = { k: 'is', neg: false, l, r: { k: 'lit', v: null } }; continue; }
      if (this.isKw('NOTNULL')) { this.p++; l = { k: 'is', neg: true, l, r: { k: 'lit', v: null } }; continue; }
      let neg = false, save = this.p;
      if (this.isKw('NOT')) { neg = true; this.p++; }
      if (this.isKw('NULL') && neg) { this.p++; l = { k: 'is', neg: true, l, r: { k: 'lit', v: null } }; continue; }
      if (this.eatKw('IN')) {
        this.expectOp('(');
        if (this.isKw('SELECT')) { const sub = this.parseCompound(); this.expectOp(')'); l = { k: 'in', e: l, sub, neg }; }
        else {
          const list = [];
          if (!this.isOp(')')) { do list.push(this.parseExpr()); while (this.eatOp(',')); }
          this.expectOp(')'); l = { k: 'in', e: l, list, neg };
        }
        continue;
      }
      if (this.isKw('LIKE') || this.isKw('GLOB')) {
        const glob = this.cur.v.toUpperCase() === 'GLOB'; this.p++;
        const pat = this.parseRel(); let esc = null;
        if (this.eatKw('ESCAPE')) esc = this.parseRel();
        l = { k: 'like', e: l, pat, esc, neg, glob }; continue;
      }
      if (this.eatKw('BETWEEN')) {
        const lo = this.parseRel(); this.expectKw('AND'); const hi = this.parseRel();
        l = { k: 'between', e: l, lo, hi, neg }; continue;
      }
      this.p = save; break;
    }
    return l;
  }
  parseRel() {
    let l = this.parseBit();
    while (this.cur.t === 'op' && ['<', '<=', '>', '>='].includes(this.cur.v)) { const op = this.cur.v; this.p++; l = { k: 'bin', op, l, r: this.parseBit() }; }
    return l;
  }
  parseBit() {
    let l = this.parseAdd();
    while (this.cur.t === 'op' && ['&', '|', '<<', '>>'].includes(this.cur.v)) { const op = this.cur.v; this.p++; l = { k: 'bin', op, l, r: this.parseAdd() }; }
    return l;
  }
  parseAdd() {
    let l = this.parseMul();
    while (this.cur.t === 'op' && (this.cur.v === '+' || this.cur.v === '-')) { const op = this.cur.v; this.p++; l = { k: 'bin', op, l, r: this.parseMul() }; }
    return l;
  }
  parseMul() {
    let l = this.parseConcat();
    while (this.cur.t === 'op' && ['*', '/', '%'].includes(this.cur.v)) { const op = this.cur.v; this.p++; l = { k: 'bin', op, l, r: this.parseConcat() }; }
    return l;
  }
  parseConcat() {
    let l = this.parseUnary();
    while (this.isOp('||')) { this.p++; l = { k: 'bin', op: '||', l, r: this.parseUnary() }; }
    return l;
  }
  parseUnary() {
    if (this.isOp('-')) { this.p++; return { k: 'un', op: '-', e: this.parseUnary() }; }
    if (this.isOp('+')) { this.p++; return { k: 'un', op: '+', e: this.parseUnary() }; }
    if (this.isOp('~')) { this.p++; return { k: 'un', op: '~', e: this.parseUnary() }; }
    let e = this.parsePrimary();
    while (this.isKw('COLLATE')) { this.p++; this.ident(); }
    return e;
  }
  parsePrimary() {
    const t = this.cur;
    if (t.t === 'num') { this.p++; return { k: 'lit', v: t.v }; }
    if (t.t === 'str') { this.p++; return { k: 'lit', v: t.v }; }
    if (t.t === 'op' && t.v === '(') {
      this.p++;
      if (this.isKw('SELECT')) { const sub = this.parseCompound(); this.expectOp(')'); return { k: 'subq', sub }; }
      const e = this.parseExpr(); this.expectOp(')'); return e;
    }
    if (t.t === 'id') {
      if (!t.q) {
        const u = t.v.toUpperCase();
        if (u === 'NULL') { this.p++; return { k: 'lit', v: null }; }
        if (u === 'TRUE' && !this.isOp('(', 1)) { this.p++; return { k: 'lit', v: 1n }; }
        if (u === 'FALSE' && !this.isOp('(', 1)) { this.p++; return { k: 'lit', v: 0n }; }
        if (u === 'CASE') return this.parseCase();
        if (u === 'EXISTS' && this.isOp('(', 1)) { this.p += 2; const sub = this.parseCompound(); this.expectOp(')'); return { k: 'exists', sub }; }
        if (u === 'CAST' && this.isOp('(', 1)) {
          this.p += 2; const e = this.parseExpr(); this.expectKw('AS');
          let ty = ''; while (this.cur.t === 'id') ty += this.tk[this.p++].v; this.expectOp(')');
          return { k: 'cast', e, ty: ty.toUpperCase() };
        }
        if (RESERVED.has(u) && !this.isOp('(', 1)) throw new Error('sintaxe: palavra reservada ' + t.v);
      }
      this.p++;
      if (this.isOp('(')) {
        this.p++;
        const f = { k: 'fn', name: t.v.toLowerCase(), args: [], star: false, distinct: false };
        if (this.eatOp('*')) f.star = true;
        else if (!this.isOp(')')) {
          if (this.eatKw('DISTINCT')) f.distinct = true;
          do f.args.push(this.parseExpr()); while (this.eatOp(','));
        }
        this.expectOp(')');
        return f;
      }
      if (this.isOp('.')) { this.p++; const n = this.ident(); return { k: 'col', t: t.v.toLowerCase(), n: n.toLowerCase() }; }
      return { k: 'col', t: null, n: t.v.toLowerCase() };
    }
    throw new Error('erro de sintaxe');
  }
  parseCase() {
    this.p++;
    let base = null;
    if (!this.isKw('WHEN')) base = this.parseExpr();
    const whens = [];
    while (this.eatKw('WHEN')) { const w = this.parseExpr(); this.expectKw('THEN'); whens.push([w, this.parseExpr()]); }
    if (!whens.length) throw new Error('CASE sem WHEN');
    let els = null;
    if (this.eatKw('ELSE')) els = this.parseExpr();
    this.expectKw('END');
    return { k: 'case', base, whens, els };
  }
}

// ---------- values ----------
function fmtReal(v) {
  if (Number.isNaN(v)) return 'NaN';
  if (v === Infinity) return 'Inf';
  if (v === -Infinity) return '-Inf';
  if (v === 0) return Object.is(v, -0) ? '-0.0' : '0.0';
  const ex = v.toExponential(14); const [m, e] = ex.split('e'); const exp = parseInt(e, 10);
  const strip = (s) => { if (s.includes('.')) s = s.replace(/0+$/, ''); if (s.endsWith('.')) s += '0'; if (!s.includes('.')) s += '.0'; return s; };
  if (exp < -4 || exp >= 15) {
    const mm = strip(m);
    return mm + 'e' + (exp < 0 ? '-' : '+') + String(Math.abs(exp)).padStart(2, '0');
  }
  return strip(v.toFixed(Math.max(0, 14 - exp)));
}
function toText(v) { return isInt(v) ? v.toString() : isReal(v) ? fmtReal(v) : v; }
const NUMRE = /^[ \t\n\r\f\v]*([+-]?(?:\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?)/;
function toNumeric(v) {
  if (typeof v !== 'string') return v;
  const m = NUMRE.exec(v);
  if (!m) return 0n;
  if (m[2] === undefined && m[3] === undefined && !m[1].includes('.')) { const b = BigInt(m[1]); return inRange(b) ? b : Number(m[1]); }
  return Number(m[1]);
}
function toInt(v) {
  v = toNumeric(v);
  if (isInt(v)) return v;
  if (Number.isNaN(v)) return 0n;
  if (v >= 9.2233720368547758e18) return MAXI;
  if (v <= -9.2233720368547758e18) return MINI;
  return BigInt(Math.trunc(v));
}
const toDouble = (v) => { v = toNumeric(v); return isInt(v) ? Number(v) : v; };
function truth(v) {
  if (v === null) return null;
  v = toNumeric(v);
  return isInt(v) ? v !== 0n : v !== 0;
}
const bool = (b) => (b === null ? null : b ? 1n : 0n);
const cls = (v) => (v === null ? 0 : typeof v === 'string' ? 2 : 1);
function cmp(a, b) {
  const ca = cls(a), cb = cls(b);
  if (ca !== cb) return ca < cb ? -1 : 1;
  if (ca === 0) return 0;
  if (ca === 1) return a < b ? -1 : a > b ? 1 : 0;
  if (a === b) return 0;
  if (/^[\x00-\x7f]*$/.test(a) && /^[\x00-\x7f]*$/.test(b)) return a < b ? -1 : 1;
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}
function key(v) {
  if (v === null) return 'z';
  if (typeof v === 'string') return 's' + v;
  if (isInt(v)) return 'n' + v;
  return Number.isInteger(v) && Math.abs(v) < 1e300 ? 'n' + BigInt(v) : 'n' + v;
}
const rowKey = (r) => r.map(key).join('\u0001');
function norm(b) { return inRange(b) ? b : Number(b); }

function arith(op, a, b) {
  if (a === null || b === null) return null;
  if (op === '&' || op === '|' || op === '<<' || op === '>>') {
    const x = toInt(a), y = toInt(b);
    if (op === '&') return x & y;
    if (op === '|') return x | y;
    let s = op === '<<' ? y : -y;
    if (s >= 64n) return 0n;
    if (s <= -64n) return x < 0n ? -1n : 0n;
    return BigInt.asIntN(64, s >= 0n ? x << s : x >> -s);
  }
  a = toNumeric(a); b = toNumeric(b);
  if (op === '%') {
    const x = toInt(a), y = toInt(b);
    if (y === 0n) return null;
    const r = x % y;
    return isInt(a) && isInt(b) ? r : Number(r);
  }
  if (isInt(a) && isInt(b)) {
    switch (op) {
      case '+': { const r = a + b; return inRange(r) ? r : Number(a) + Number(b); }
      case '-': { const r = a - b; return inRange(r) ? r : Number(a) - Number(b); }
      case '*': { const r = a * b; return inRange(r) ? r : Number(a) * Number(b); }
      case '/': if (b === 0n) return null; return norm(a / b);
    }
  }
  const x = Number(a), y = Number(b);
  switch (op) {
    case '+': return x + y;
    case '-': return x - y;
    case '*': return x * y;
    case '/': return y === 0 ? null : x / y;
  }
}

function likeMatch(str, pat, esc, glob) {
  const lc = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
  const s = Array.from(glob ? str : lc(str)), p = Array.from(glob ? pat : lc(pat));
  const e = esc === null ? null : glob ? esc : lc(esc);
  const ANY = glob ? '*' : '%', ONE = glob ? '?' : '_';
  function m(i, j) {
    while (j < p.length) {
      const c = p[j];
      if (e !== null && c === e && j + 1 < p.length) { if (i >= s.length || s[i] !== p[j + 1]) return false; i++; j += 2; continue; }
      if (c === ANY) {
        while (j < p.length && p[j] === ANY) j++;
        if (j === p.length) return true;
        for (let k = i; k <= s.length; k++) if (m(k, j)) return true;
        return false;
      }
      if (c === ONE) { if (i >= s.length) return false; i++; j++; continue; }
      if (i >= s.length || s[i] !== c) return false;
      i++; j++;
    }
    return i === s.length;
  }
  return m(0, 0);
}

const AGG = new Set(['count', 'sum', 'avg', 'min', 'max', 'total', 'group_concat']);
const isAggFn = (n) => n.k === 'fn' && AGG.has(n.name) && (n.star || n.args.length === 1 || (n.name === 'group_concat' && n.args.length === 2) || (n.name === 'count' && n.args.length === 0));
function hasAgg(n) {
  if (!n || typeof n !== 'object') return false;
  if (Array.isArray(n)) return n.some(hasAgg);
  if (n.k === 'subq' || n.k === 'exists' || n.sub) { /* subconsultas têm escopo próprio */ }
  if (isAggFn(n)) return true;
  for (const k of Object.keys(n)) { if (k === 'sub') continue; if (hasAgg(n[k])) return true; }
  return false;
}

// ---------- scope ----------
class Scope {
  constructor(cols) { this.cols = cols; this.cache = new Map(); }
  find(t, n) {
    const ck = (t ?? '') + '\u0000' + n;
    if (this.cache.has(ck)) return this.cache.get(ck);
    let found = -1, cnt = 0;
    this.cols.forEach((c, i) => { if (c.n === n && (t === null || c.t === t)) { if (cnt === 0) found = i; cnt++; } });
    const r = cnt > 1 ? -2 : found;
    this.cache.set(ck, r); return r;
  }
}

// ---------- evaluation ----------
function makeEngine(tables) {
  const tbl = new Map();
  for (const [name, t] of Object.entries(tables || {})) {
    tbl.set(name.toLowerCase(), { columns: t.columns, rows: t.rows.map((r) => r.map((v) => (v === null || v === undefined ? null : typeof v === 'number' ? (Number.isInteger(v) && Number.isSafeInteger(v) ? BigInt(v) : v) : typeof v === 'bigint' ? v : typeof v === 'boolean' ? (v ? 1n : 0n) : String(v)))) });
  }

  function ev(n, env) {
    switch (n.k) {
      case 'lit': return n.v;
      case 'col': {
        const i = env.scope.find(n.t, n.n);
        if (i === -2) throw new Error('coluna ambígua: ' + n.n);
        if (i >= 0) return env.row[i];
        if (!n.t && env.aliases && env.aliases.has(n.n)) {
          if (env.busy && env.busy.has(n.n)) throw new Error('coluna inexistente: ' + n.n);
          const busy = new Set(env.busy || []); busy.add(n.n);
          return ev(env.aliases.get(n.n), { ...env, busy });
        }
        throw new Error('coluna inexistente: ' + (n.t ? n.t + '.' : '') + n.n);
      }
      case 'un': {
        const v = ev(n.e, env);
        if (v === null) return null;
        if (n.op === '+') return v;
        if (n.op === '~') return ~toInt(v);
        const x = toNumeric(v);
        return isInt(x) ? norm(-x) : -x;
      }
      case 'not': { const t = truth(ev(n.e, env)); return t === null ? null : bool(!t); }
      case 'and': {
        const a = truth(ev(n.l, env));
        if (a === false) return 0n;
        const b = truth(ev(n.r, env));
        if (b === false) return 0n;
        return a === null || b === null ? null : 1n;
      }
      case 'or': {
        const a = truth(ev(n.l, env));
        if (a === true) return 1n;
        const b = truth(ev(n.r, env));
        if (b === true) return 1n;
        return a === null || b === null ? null : 0n;
      }
      case 'bin': {
        const a = ev(n.l, env), b = ev(n.r, env);
        switch (n.op) {
          case '=': case '<>': case '<': case '<=': case '>': case '>=': {
            if (a === null || b === null) return null;
            const c = cmp(a, b);
            return bool(n.op === '=' ? c === 0 : n.op === '<>' ? c !== 0 : n.op === '<' ? c < 0 : n.op === '<=' ? c <= 0 : n.op === '>' ? c > 0 : c >= 0);
          }
          case '||': if (a === null || b === null) return null; return toText(a) + toText(b);
          default: return arith(n.op, a, b);
        }
      }
      case 'is': { const a = ev(n.l, env), b = ev(n.r, env); const eq = cmp(a, b) === 0; return bool(n.neg ? !eq : eq); }
      case 'between': {
        const v = ev(n.e, env), lo = ev(n.lo, env), hi = ev(n.hi, env);
        const g = v === null || lo === null ? null : cmp(v, lo) >= 0;
        const l = v === null || hi === null ? null : cmp(v, hi) <= 0;
        let r;
        if (g === false || l === false) r = false; else if (g === null || l === null) r = null; else r = true;
        return r === null ? null : bool(n.neg ? !r : r);
      }
      case 'in': {
        const v = ev(n.e, env);
        let items;
        if (n.sub) items = runQuery(n.sub).rows.map((r) => r[0]); else items = n.list.map((x) => ev(x, env));
        if (items.length === 0) return bool(!!n.neg);
        if (v === null) return null;
        let sawNull = false, hit = false;
        for (const x of items) { if (x === null) sawNull = true; else if (cmp(v, x) === 0) { hit = true; break; } }
        if (hit) return bool(!n.neg);
        if (sawNull) return null;
        return bool(!!n.neg);
      }
      case 'like': {
        const v = ev(n.e, env), p = ev(n.pat, env), e = n.esc ? ev(n.esc, env) : null;
        if (v === null || p === null || (n.esc && e === null)) return null;
        const r = likeMatch(toText(v), toText(p), n.esc ? Array.from(toText(e))[0] ?? null : null, n.glob);
        return bool(n.neg ? !r : r);
      }
      case 'case': {
        if (n.base) {
          const b = ev(n.base, env);
          for (const [w, t] of n.whens) { const x = ev(w, env); if (b !== null && x !== null && cmp(b, x) === 0) return ev(t, env); }
        } else {
          for (const [w, t] of n.whens) if (truth(ev(w, env)) === true) return ev(t, env);
        }
        return n.els ? ev(n.els, env) : null;
      }
      case 'cast': {
        const v = ev(n.e, env);
        if (v === null) return null;
        if (/INT/.test(n.ty)) return toInt(v);
        if (/REAL|FLOA|DOUB/.test(n.ty)) return toDouble(v);
        if (/CHAR|CLOB|TEXT/.test(n.ty)) return toText(v);
        return toNumeric(v);
      }
      case 'subq': { const r = runQuery(n.sub).rows; return r.length ? r[0][0] : null; }
      case 'exists': return bool(runQuery(n.sub).rows.length > 0);
      case 'fn': return evalFn(n, env);
    }
    throw new Error('expressão desconhecida');
  }

  function aggregate(n, env) {
    if (!env.group) throw new Error('uso inválido de agregado: ' + n.name);
    const sub = { scope: env.scope, aliases: env.aliases, group: null };
    let vals;
    if (n.star || n.args.length === 0) vals = env.group.map(() => 1n);
    else vals = env.group.map((r) => ev(n.args[0], { ...sub, row: r }));
    if (!n.star && n.args.length) {
      vals = vals.filter((v) => v !== null);
      if (n.distinct) { const seen = new Set(); vals = vals.filter((v) => { const k = key(v); if (seen.has(k)) return false; seen.add(k); return true; }); }
    }
    switch (n.name) {
      case 'count': return BigInt(vals.length);
      case 'min': return vals.length ? vals.reduce((a, b) => (cmp(b, a) < 0 ? b : a)) : null;
      case 'max': return vals.length ? vals.reduce((a, b) => (cmp(b, a) > 0 ? b : a)) : null;
      case 'sum': case 'total': case 'avg': {
        if (!vals.length) return n.name === 'sum' ? null : n.name === 'total' ? 0 : null;
        let allInt = true, isum = 0n;
        for (const v of vals) { if (isInt(v)) isum += v; else allInt = false; }
        if (allInt && n.name === 'sum') { if (!inRange(isum)) throw new Error('integer overflow'); return isum; }
        let s = 0, c = 0;
        for (const v of vals) {
          const x = toDouble(v);
          const t = s + x;
          if (Math.abs(s) > Math.abs(x)) c += (s - t) + x; else c += (x - t) + s;
          s = t;
        }
        const tot = s + c;
        const fin = Number.isFinite(tot) ? tot : s;
        return n.name === 'avg' ? fin / vals.length : fin;
      }
      case 'group_concat': {
        if (!vals.length) return null;
        const sep = n.args.length > 1 ? toText(ev(n.args[1], { ...sub, row: env.group[0] })) : ',';
        return vals.map(toText).join(sep);
      }
    }
  }

  function evalFn(n, env) {
    if (isAggFn(n)) return aggregate(n, env);
    const a = n.args.map((x) => ev(x, env));
    const need = (lo, hi = lo) => { if (a.length < lo || a.length > hi) throw new Error('número errado de argumentos para ' + n.name); };
    switch (n.name) {
      case 'coalesce': if (a.length < 2) throw new Error('coalesce'); for (const v of a) if (v !== null) return v; return null;
      case 'ifnull': need(2); return a[0] !== null ? a[0] : a[1];
      case 'nullif': need(2); return a[0] !== null && a[1] !== null && cmp(a[0], a[1]) === 0 ? null : a[0];
      case 'abs': {
        need(1); if (a[0] === null) return null;
        const x = toNumeric(a[0]);
        if (typeof a[0] === 'string') return Math.abs(Number(x));
        return isInt(x) ? (x < 0n ? norm(-x) : x) : Math.abs(x);
      }
      case 'length': {
        need(1); if (a[0] === null) return null;
        let s = toText(a[0]); const z = s.indexOf('\0'); if (z >= 0) s = s.slice(0, z);
        return BigInt(Array.from(s).length);
      }
      case 'upper': need(1); return a[0] === null ? null : toText(a[0]).replace(/[a-z]/g, (c) => c.toUpperCase());
      case 'lower': need(1); return a[0] === null ? null : toText(a[0]).replace(/[A-Z]/g, (c) => c.toLowerCase());
      case 'typeof': need(1); return a[0] === null ? 'null' : isInt(a[0]) ? 'integer' : isReal(a[0]) ? 'real' : 'text';
      case 'substr': case 'substring': {
        need(2, 3);
        if (a.some((v) => v === null)) return null;
        const chars = Array.from(toText(a[0])); const len = chars.length;
        let p1 = Number(toInt(a[1])), p2, neg = false;
        if (a.length === 3) { p2 = Number(toInt(a[2])); if (p2 < 0) { p2 = -p2; neg = true; } } else p2 = 1e9;
        if (p1 < 0) { p1 += len; if (p1 < 0) { p2 += p1; if (p2 < 0) p2 = 0; p1 = 0; } }
        else if (p1 > 0) p1--;
        else if (p2 > 0) p2--;
        if (neg) { p1 -= p2; if (p1 < 0) { p2 += p1; p1 = 0; } }
        return chars.slice(p1, p1 + p2).join('');
      }
      case 'round': {
        need(1, 2); if (a[0] === null) return null;
        const d = a.length > 1 ? Number(toInt(a[1])) : 0;
        const x = toDouble(a[0]);
        const f = 10 ** Math.max(0, Math.min(d, 30));
        return Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9 * 0) / f;
      }
      case 'min': case 'max': {
        if (a.length < 2) throw new Error('uso inválido de ' + n.name);
        if (a.some((v) => v === null)) return null;
        return a.reduce((x, y) => ((n.name === 'min' ? cmp(y, x) < 0 : cmp(y, x) > 0) ? y : x));
      }
      case 'trim': case 'ltrim': case 'rtrim': {
        need(1, 2); if (a[0] === null) return null;
        const chars = new Set(a.length > 1 ? Array.from(toText(a[1])) : [' ']);
        const s = Array.from(toText(a[0])); let i = 0, j = s.length;
        if (n.name !== 'rtrim') while (i < j && chars.has(s[i])) i++;
        if (n.name !== 'ltrim') while (j > i && chars.has(s[j - 1])) j--;
        return s.slice(i, j).join('');
      }
      case 'replace': {
        need(3); if (a.some((v) => v === null)) return null;
        const f = toText(a[1]); if (f === '') return toText(a[0]);
        return toText(a[0]).split(f).join(toText(a[2]));
      }
      case 'instr': {
        need(2); if (a[0] === null || a[1] === null) return null;
        return BigInt(toText(a[0]).indexOf(toText(a[1])) + 1);
      }
      case 'iif': need(3); return truth(a[0]) === true ? a[1] : a[2];
    }
    throw new Error('função desconhecida: ' + n.name);
  }

  function buildFrom(core) {
    if (!core.from) return { scope: new Scope([]), rows: [[]] };
    let cols = [], rows = null;
    for (const ref of core.from) {
      let tcols, trows;
      if (ref.sub) {
        const r = runQuery(ref.sub);
        tcols = r.names.map((n) => ({ t: (ref.alias || '').toLowerCase(), n: n.toLowerCase() })); trows = r.rows;
      } else {
        const t = tbl.get(ref.name.toLowerCase());
        if (!t) throw new Error('tabela inexistente: ' + ref.name);
        tcols = t.columns.map((n) => ({ t: ref.alias.toLowerCase(), n: String(n).toLowerCase() })); trows = t.rows;
      }
      if (rows === null) { cols = tcols; rows = trows.map((r) => r.slice()); continue; }
      const ncols = cols.concat(tcols); const sc = new Scope(ncols);
      const out = [];
      for (const l of rows) {
        let matched = false;
        for (const r of trows) {
          const row = l.concat(r);
          if (ref.on && truth(ev(ref.on, { scope: sc, row, group: null })) !== true) continue;
          matched = true; out.push(row);
        }
        if (!matched && ref.kind === 'left') out.push(l.concat(tcols.map(() => null)));
      }
      cols = ncols; rows = out;
    }
    return { scope: new Scope(cols), rows };
  }

  // devolve { names, out: [{vals, keys}], order }
  function runCore(core, applyTail) {
    const { scope, rows: src } = buildFrom(core);
    const items = [];
    for (const it of core.items) {
      if (it.star) {
        let any = false;
        scope.cols.forEach((c, i) => {
          if (it.t && c.t !== it.t.toLowerCase()) return;
          any = true; items.push({ e: { k: 'col', t: c.t, n: c.n, idx: i }, name: c.n, star: i });
        });
        if (!any && (it.t || !core.from)) throw new Error('* inválido');
      } else {
        const name = it.alias ?? (it.e.k === 'col' ? it.e.n : '\u0000expr');
        items.push({ e: it.e, name, alias: it.alias ? it.alias.toLowerCase() : null });
      }
    }
    const aliases = new Map();
    for (const it of items) if (it.alias && !aliases.has(it.alias)) aliases.set(it.alias, it.e);
    const names = items.map((i) => i.name);
    const isAgg = !!core.group || items.some((i) => hasAgg(i.e)) || hasAgg(core.having) || (core.order && core.order.some((o) => hasAgg(o.e)));
    const base = { scope, aliases, group: null };
    // filtro WHERE
    let rows = src;
    if (core.where) {
      if (hasAgg(core.where)) throw new Error('agregado em WHERE');
      rows = rows.filter((r) => truth(ev(core.where, { ...base, row: r })) === true);
    }
    // order terms resolvidos
    const orderSpec = (core.order || []).map((o) => {
      const e = o.e;
      if (e.k === 'lit' && isInt(e.v)) {
        const k = Number(e.v);
        if (k < 1 || k > items.length) throw new Error('ORDER BY fora do intervalo');
        return { out: k - 1, desc: o.desc };
      }
      if (e.k === 'col' && !e.t) {
        const idx = items.findIndex((i) => i.alias === e.n);
        if (idx >= 0) return { out: idx, desc: o.desc };
      }
      return { e, desc: o.desc };
    });
    const out = [];
    const emit = (env) => {
      const vals = items.map((it) => (it.star !== undefined ? env.row[it.star] : ev(it.e, env)));
      const keys = orderSpec.map((o) => (o.out !== undefined ? vals[o.out] : ev(o.e, env)));
      out.push({ vals, keys });
    };
    if (isAgg) {
      if (items.some((i) => i.star !== undefined)) { if (!core.group) throw new Error('* com agregado'); }
      let groups;
      if (core.group) {
        const gexprs = core.group.map((g) => {
          if (g.k === 'lit' && isInt(g.v)) { const k = Number(g.v); if (k < 1 || k > items.length) throw new Error('GROUP BY fora do intervalo'); return items[k - 1].e; }
          return g;
        });
        const map = new Map();
        for (const r of rows) {
          const k = rowKey(gexprs.map((g) => ev(g, { ...base, row: r })));
          if (!map.has(k)) map.set(k, []);
          map.get(k).push(r);
        }
        groups = [...map.values()];
      } else groups = [rows];
      const nulls = scope.cols.map(() => null);
      for (const g of groups) {
        const env = { ...base, row: g.length ? g[g.length - 1] : nulls, group: g };
        if (core.having && truth(ev(core.having, env)) !== true) continue;
        emit(env);
      }
    } else {
      if (core.having) throw new Error('HAVING sem agregação');
      for (const r of rows) emit({ ...base, row: r });
    }
    let res = out;
    if (core.distinct) {
      const seen = new Set();
      res = res.filter((o) => { const k = rowKey(o.vals); if (seen.has(k)) return false; seen.add(k); return true; });
    }
    if (applyTail) res = tail(res, orderSpec, core);
    return { names, out: res };
  }

  function tail(res, orderSpec, q) {
    if (orderSpec.length) {
      res = res.map((o, i) => [o, i]).sort((x, y) => {
        for (let i = 0; i < orderSpec.length; i++) {
          const c = cmp(x[0].keys[i], y[0].keys[i]);
          if (c) return orderSpec[i].desc ? -c : c;
        }
        return x[1] - y[1];
      }).map((x) => x[0]);
    }
    if (q.limit) {
      const env = { scope: new Scope([]), row: [], group: null };
      const lim = Number(toInt(ev(q.limit, env)));
      const off = q.offset ? Number(toInt(ev(q.offset, env))) : 0;
      const o = Math.max(0, off);
      res = lim < 0 ? res.slice(o) : res.slice(o, o + lim);
    }
    return res;
  }

  function runQuery(q) {
    if (!q.compound) { const r = runCore(q, true); return { names: r.names, rows: r.out.map((o) => o.vals) }; }
    let acc = null, names = null;
    q.parts.forEach((p, i) => {
      const r = runCore(p, false); const rows = r.out.map((o) => o.vals);
      if (i === 0) { acc = rows; names = r.names; return; }
      if (rows.length && acc.length && rows[0].length !== acc[0].length) throw new Error('número de colunas diferente');
      if (r.names.length !== names.length) throw new Error('número de colunas diferente');
      const op = q.ops[i - 1];
      const sorted = (arr) => {
        const seen = new Set(); const o = [];
        for (const x of arr) { const k = rowKey(x); if (!seen.has(k)) { seen.add(k); o.push(x); } }
        return o.sort((a, b) => { for (let j = 0; j < a.length; j++) { const c = cmp(a[j], b[j]); if (c) return c; } return 0; });
      };
      if (op === 'UNION ALL') acc = acc.concat(rows);
      else if (op === 'UNION') acc = sorted(acc.concat(rows));
      else if (op === 'INTERSECT') { const s = new Set(rows.map(rowKey)); acc = sorted(acc.filter((x) => s.has(rowKey(x)))); }
      else { const s = new Set(rows.map(rowKey)); acc = sorted(acc.filter((x) => !s.has(rowKey(x)))); }
    });
    const lname = names.map((n) => n.toLowerCase());
    const spec = (q.order || []).map((o) => {
      const e = o.e;
      if (e.k === 'lit' && isInt(e.v)) { const k = Number(e.v); if (k < 1 || k > names.length) throw new Error('ORDER BY fora do intervalo'); return { out: k - 1, desc: o.desc }; }
      if (e.k === 'col' && !e.t) { const i = lname.indexOf(e.n); if (i >= 0) return { out: i, desc: o.desc }; }
      throw new Error('ORDER BY inválido em consulta composta');
    });
    let res = acc.map((vals) => ({ vals, keys: spec.map((s) => vals[s.out]) }));
    res = tail(res, spec, q);
    return { names, rows: res.map((o) => o.vals) };
  }
  return runQuery;
}

const toJs = (v) => (isInt(v) ? Number(v) : v);

export function query(tables, sql) {
  const ast = new Parser(String(sql)).parseStatement();
  const run = makeEngine(tables);
  return run(ast).rows.map((r) => r.map(toJs));
}
