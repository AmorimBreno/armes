// Mini motor SQL com semântica do SQLite (sem dependências).
// Representação interna: null | bigint (INTEGER) | number (REAL) | string (TEXT).

const I64_MIN = -(2n ** 63n);
const I64_MAX = 2n ** 63n - 1n;

// ---------------------------------------------------------------- valores

function fromJs(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER ? BigInt(v) : v;
  if (typeof v === 'bigint') return v;
  if (typeof v === 'boolean') return v ? 1n : 0n;
  return String(v);
}

function toJs(v) {
  if (typeof v === 'bigint') return Number(v);
  return v;
}

function fmtReal(r) {
  if (Number.isNaN(r)) return null;
  if (r === Infinity) return 'Inf';
  if (r === -Infinity) return '-Inf';
  if (r === 0) return Object.is(r, -0) ? '-0.0' : '0.0';
  const neg = r < 0;
  const s = Math.abs(r).toExponential();
  const m = /^(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  let digits = m[1] + (m[2] || '');
  const exp = parseInt(m[3], 10);
  digits = digits.replace(/0+$/, '') || '0';
  let out;
  if (exp < -4 || exp >= 17) {
    const ae = Math.abs(exp);
    out = digits[0] + '.' + (digits.slice(1) || '0') + 'e' + (exp < 0 ? '-' : '+') + (ae < 10 ? '0' + ae : String(ae));
  } else if (exp < 0) {
    out = '0.' + '0'.repeat(-exp - 1) + digits;
  } else {
    const intPart = digits.length > exp + 1 ? digits.slice(0, exp + 1) : digits + '0'.repeat(exp + 1 - digits.length);
    const frac = digits.length > exp + 1 ? digits.slice(exp + 1) : '0';
    out = intPart + '.' + frac;
  }
  return neg ? '-' + out : out;
}

function toText(v) {
  if (v === null) return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'bigint') return v.toString();
  return fmtReal(v);
}

const NUM_RE = /^[ \t\n\r\f\v]*([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?/;

// Converte texto em número (prefixo numérico, como o SQLite faz em aritmética).
function textToNum(s) {
  const m = NUM_RE.exec(s);
  if (!m || (m[2] === '' && (m[3] === undefined || m[3] === ''))) return 0n;
  if (m[3] === undefined && m[4] === undefined) {
    const b = BigInt((m[1] === '-' ? '-' : '') + m[2]);
    if (b >= I64_MIN && b <= I64_MAX) return b;
    return Number(b);
  }
  let txt = m[0].trim();
  if (m[3] !== undefined && m[2] === '') txt = txt.replace(/^([+-]?)\./, '$10.');
  txt = txt.replace(/\.(?=$|[eE])/, '');
  const r = Number(txt);
  if (Number.isInteger(r) && r >= -9223372036854775808 && r < 9223372036854775808) {
    const b = BigInt(r);
    if (b >= I64_MIN && b <= I64_MAX) return b;
  }
  return r;
}

function toNum(v) {
  if (v === null) return null;
  if (typeof v === 'string') return textToNum(v);
  return v;
}

function toInt(v) {
  // sqlite3_value_int64
  if (v === null) return 0n;
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number') return realToInt(v);
  const n = textToNum(v);
  return typeof n === 'bigint' ? n : realToInt(n);
}

function realToInt(r) {
  if (Number.isNaN(r)) return 0n;
  if (r <= -9223372036854775808) return I64_MIN;
  if (r >= 9223372036854775808) return I64_MAX;
  return BigInt(Math.trunc(r));
}

function toReal(v) {
  if (v === null) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'bigint') return Number(v);
  return Number(textToNum(v));
}

function truth(v) {
  // null -> null, senão booleano
  if (v === null) return null;
  if (typeof v === 'bigint') return v !== 0n;
  if (typeof v === 'number') return v !== 0;
  const n = textToNum(v);
  return typeof n === 'bigint' ? n !== 0n : n !== 0;
}

const B = (b) => (b === null ? null : b ? 1n : 0n);

function rank(v) {
  if (v === null) return 0;
  if (typeof v === 'string') return 2;
  return 1;
}

function cmpStr(a, b) {
  if (a === b) return 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a.charCodeAt(i), y = b.charCodeAt(i);
    if (x !== y) {
      const cx = a.codePointAt(i), cy = b.codePointAt(i);
      const sx = x >= 0xd800 && x <= 0xdfff, sy = y >= 0xd800 && y <= 0xdfff;
      if (sx || sy) return cx < cy ? -1 : 1;
      return x < y ? -1 : 1;
    }
  }
  return a.length < b.length ? -1 : a.length > b.length ? 1 : 0;
}

// Comparação total (NULL < números < texto).
function cmp(a, b) {
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 0) return 0;
  if (ra === 1) {
    if (typeof a === 'number' && Number.isNaN(a)) return typeof b === 'number' && Number.isNaN(b) ? 0 : -1;
    if (typeof b === 'number' && Number.isNaN(b)) return 1;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  return cmpStr(a, b);
}

function keyOf(v) {
  // chave para agrupamento/distinct: números iguais compartilham chave
  if (v === null) return 'n';
  if (typeof v === 'string') return 's' + v;
  if (typeof v === 'bigint') return 'i' + v.toString();
  if (Number.isInteger(v) && Math.abs(v) < 9.3e18) {
    const b = BigInt(v);
    if (b >= I64_MIN && b <= I64_MAX) return 'i' + b.toString();
  }
  return 'r' + String(v);
}
const rowKey = (vals) => vals.map(keyOf).join('\u0000');

// ---------------------------------------------------------------- aritmética

function arith(op, a, b) {
  if (a === null || b === null) return null;
  a = toNum(a);
  b = toNum(b);
  if (typeof a === 'bigint' && typeof b === 'bigint') {
    let r;
    switch (op) {
      case '+': r = a + b; break;
      case '-': r = a - b; break;
      case '*': r = a * b; break;
      case '/':
        if (b === 0n) return null;
        if (a === I64_MIN && b === -1n) return Number(a) / -1;
        return a / b;
      case '%':
        if (b === 0n) return null;
        if (b === -1n) return 0n;
        return a % b;
    }
    if (r < I64_MIN || r > I64_MAX) {
      const x = Number(a), y = Number(b);
      return op === '+' ? x + y : op === '-' ? x - y : x * y;
    }
    return r;
  }
  if (op === '%') {
    const ia = toInt(a);
    let ib = toInt(b);
    if (ib === 0n) return null;
    if (ib === -1n) ib = 1n;
    return Number(ia % ib);
  }
  const x = Number(a), y = Number(b);
  let r;
  switch (op) {
    case '+': r = x + y; break;
    case '-': r = x - y; break;
    case '*': r = x * y; break;
    case '/': if (y === 0) return null; r = x / y; break;
  }
  if (Number.isNaN(r)) return null;
  return r;
}

function bitop(op, a, b) {
  if (a === null || b === null) return null;
  const x = toInt(a), y = toInt(b);
  const wrap = (v) => BigInt.asIntN(64, v);
  switch (op) {
    case '&': return x & y;
    case '|': return x | y;
    case '<<': case '>>': {
      let n = y, left = op === '<<';
      if (n < 0n) { n = -n; left = !left; }
      if (left) return n >= 64n ? 0n : wrap(x << n);
      if (n >= 64n) return x < 0n ? -1n : 0n;
      return x >> n;
    }
  }
}

function compareOp(op, a, b) {
  if (a === null || b === null) return null;
  const c = cmp(a, b);
  switch (op) {
    case '=': return B(c === 0);
    case '!=': return B(c !== 0);
    case '<': return B(c < 0);
    case '<=': return B(c <= 0);
    case '>': return B(c > 0);
    case '>=': return B(c >= 0);
  }
}

// ---------------------------------------------------------------- LIKE

const likeCache = new Map();
function asciiLower(s) {
  return s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}
function likeMatch(pat, str, esc) {
  const ck = pat + '\u0001' + (esc ?? '');
  let re = likeCache.get(ck);
  if (!re) {
    const p = asciiLower(pat);
    let src = '^';
    const chars = Array.from(p);
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i];
      if (esc != null && c === esc) {
        i++;
        if (i < chars.length) src += chars[i].replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&');
        else return false;
      } else if (c === '%') src += '[\\s\\S]*';
      else if (c === '_') src += '.';
      else src += c.replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&');
    }
    src += '$';
    re = new RegExp(src, 'su');
    if (likeCache.size > 5000) likeCache.clear();
    likeCache.set(ck, re);
  }
  return re.test(asciiLower(str));
}

function globMatch(pat, str) {
  let src = '^';
  const chars = Array.from(pat);
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === '*') src += '[\\s\\S]*';
    else if (c === '?') src += '.';
    else if (c === '[') {
      let j = i + 1, cls = '';
      if (chars[j] === '^') { cls += '^'; j++; }
      if (chars[j] === ']') { cls += '\\]'; j++; }
      while (j < chars.length && chars[j] !== ']') { cls += chars[j] === '\\' ? '\\\\' : chars[j]; j++; }
      if (j >= chars.length) return false;
      src += '[' + cls + ']';
      i = j;
    } else src += c.replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&');
  }
  return new RegExp(src + '$', 'su').test(str);
}

// ---------------------------------------------------------------- tokenizer

const KEYWORDS = new Set([
  'SELECT', 'DISTINCT', 'ALL', 'FROM', 'WHERE', 'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC', 'LIMIT', 'OFFSET',
  'AS', 'JOIN', 'INNER', 'LEFT', 'OUTER', 'CROSS', 'ON', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'LIKE', 'GLOB',
  'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'UNION', 'INTERSECT', 'EXCEPT', 'CAST', 'ESCAPE', 'ISNULL',
  'NOTNULL', 'NULLS', 'FIRST', 'LAST', 'EXISTS', 'COLLATE', 'NATURAL', 'USING', 'RIGHT', 'FULL',
]);
// palavras que não podem ser alias implícito
const RESERVED = new Set([
  'SELECT', 'DISTINCT', 'ALL', 'FROM', 'WHERE', 'GROUP', 'BY', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET', 'AS', 'JOIN',
  'INNER', 'LEFT', 'OUTER', 'CROSS', 'ON', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'LIKE', 'GLOB', 'BETWEEN', 'CASE',
  'WHEN', 'THEN', 'ELSE', 'END', 'UNION', 'INTERSECT', 'EXCEPT', 'CAST', 'ESCAPE', 'ISNULL', 'NOTNULL', 'EXISTS',
  'COLLATE', 'NATURAL', 'USING', 'RIGHT', 'FULL', 'ASC', 'DESC',
]);

function tokenize(sql) {
  const toks = [];
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && sql[i + 1] === '-') { while (i < n && sql[i] !== '\n') i++; continue; }
    if (c === '/' && sql[i + 1] === '*') {
      const e = sql.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
      continue;
    }
    if (c === "'") {
      let j = i + 1, s = '';
      for (;;) {
        if (j >= n) throw new Error('unrecognized token: unterminated string');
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
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(sql[i + 1] || ''))) {
      if (c === '0' && (sql[i + 1] === 'x' || sql[i + 1] === 'X')) {
        let j = i + 2;
        while (j < n && /[0-9a-fA-F]/.test(sql[j])) j++;
        if (j === i + 2) throw new Error('unrecognized token');
        const v = BigInt.asIntN(64, BigInt(sql.slice(i, j)));
        toks.push({ t: 'num', v });
        i = j;
        continue;
      }
      let j = i, real = false;
      while (j < n && /[0-9]/.test(sql[j])) j++;
      if (sql[j] === '.') { real = true; j++; while (j < n && /[0-9]/.test(sql[j])) j++; }
      if (sql[j] === 'e' || sql[j] === 'E') {
        let k = j + 1;
        if (sql[k] === '+' || sql[k] === '-') k++;
        if (/[0-9]/.test(sql[k] || '')) {
          real = true;
          j = k;
          while (j < n && /[0-9]/.test(sql[j])) j++;
        } else throw new Error('unrecognized token');
      }
      if (j < n && /[A-Za-z_]/.test(sql[j])) throw new Error('unrecognized token');
      const txt = sql.slice(i, j);
      let v;
      if (real) v = Number(txt);
      else {
        const b = BigInt(txt);
        v = b <= I64_MAX ? b : Number(txt);
      }
      toks.push({ t: 'num', v });
      i = j;
      continue;
    }
    if (/[A-Za-z_\u0080-￿]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_$\u0080-￿]/.test(sql[j])) j++;
      const w = sql.slice(i, j);
      const up = w.toUpperCase();
      if (KEYWORDS.has(up)) toks.push({ t: 'kw', v: up, raw: w });
      else toks.push({ t: 'id', v: w });
      i = j;
      continue;
    }
    const three = sql.slice(i, i + 2);
    const ops2 = ['||', '<=', '>=', '==', '!=', '<>', '<<', '>>'];
    if (ops2.includes(three)) { toks.push({ t: 'op', v: three }); i += 2; continue; }
    if ('+-*/%<>=(),.;&|~'.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
    throw new Error(`unrecognized token: "${c}"`);
  }
  toks.push({ t: 'eof' });
  return toks;
}

// ---------------------------------------------------------------- parser

class Parser {
  constructor(sql) {
    this.toks = tokenize(sql);
    this.p = 0;
  }
  peek(o = 0) { return this.toks[this.p + o]; }
  next() { return this.toks[this.p++]; }
  isKw(v, o = 0) { const t = this.peek(o); return t.t === 'kw' && t.v === v; }
  isOp(v, o = 0) { const t = this.peek(o); return t.t === 'op' && t.v === v; }
  acceptKw(v) { if (this.isKw(v)) { this.p++; return true; } return false; }
  acceptOp(v) { if (this.isOp(v)) { this.p++; return true; } return false; }
  expectKw(v) { if (!this.acceptKw(v)) this.err(); }
  expectOp(v) { if (!this.acceptOp(v)) this.err(); }
  err() {
    const t = this.peek();
    throw new Error(`near "${t.t === 'eof' ? 'end of input' : t.raw ?? t.v}": syntax error`);
  }
  ident() {
    const t = this.peek();
    if (t.t === 'id') { this.p++; return t.v; }
    // algumas palavras-chave podem ser usadas como identificadores
    if (t.t === 'kw' && !RESERVED.has(t.v)) { this.p++; return t.raw; }
    this.err();
  }

  parseStatement() {
    const s = this.parseCompound();
    this.acceptOp(';');
    if (this.peek().t !== 'eof') this.err();
    return s;
  }

  parseCompound() {
    const cores = [this.parseCore()];
    const ops = [];
    for (;;) {
      let op = null;
      if (this.acceptKw('UNION')) op = this.acceptKw('ALL') ? 'UNION ALL' : 'UNION';
      else if (this.acceptKw('INTERSECT')) op = 'INTERSECT';
      else if (this.acceptKw('EXCEPT')) op = 'EXCEPT';
      if (!op) break;
      ops.push(op);
      cores.push(this.parseCore());
    }
    let orderBy = null, limit = null, offset = null;
    if (this.acceptKw('ORDER')) {
      this.expectKw('BY');
      orderBy = [];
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
        orderBy.push({ e, desc, nulls });
      } while (this.acceptOp(','));
    }
    if (this.acceptKw('LIMIT')) {
      limit = this.parseExpr();
      if (this.acceptKw('OFFSET')) offset = this.parseExpr();
      else if (this.acceptOp(',')) { offset = limit; limit = this.parseExpr(); }
    }
    return { cores, ops, orderBy, limit, offset };
  }

  parseCore() {
    this.expectKw('SELECT');
    let distinct = false;
    if (this.acceptKw('DISTINCT')) distinct = true;
    else this.acceptKw('ALL');
    const items = [];
    do {
      if (this.acceptOp('*')) { items.push({ star: true }); continue; }
      const t0 = this.peek();
      if ((t0.t === 'id' || (t0.t === 'kw' && !RESERVED.has(t0.v))) && this.isOp('.', 1) && this.isOp('*', 2)) {
        const tbl = this.ident();
        this.p += 2;
        items.push({ star: true, table: tbl });
        continue;
      }
      const start = this.p;
      const e = this.parseExpr();
      let alias = null;
      if (this.acceptKw('AS')) alias = this.identOrStr();
      else if (this.peek().t === 'id' || this.peek().t === 'str') alias = this.identOrStr();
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

  identOrStr() {
    const t = this.peek();
    if (t.t === 'str') { this.p++; return t.v; }
    return this.ident();
  }

  parseTableRef() {
    const name = this.ident();
    let alias = null;
    if (this.acceptKw('AS')) alias = this.ident();
    else if (this.peek().t === 'id') alias = this.ident();
    return { name, alias };
  }

  parseFrom() {
    const items = [{ ...this.parseTableRef(), join: null, on: null }];
    for (;;) {
      let join = null;
      if (this.acceptOp(',')) join = 'inner';
      else if (this.acceptKw('JOIN')) join = 'inner';
      else if (this.isKw('INNER') || this.isKw('CROSS')) { this.p++; this.expectKw('JOIN'); join = 'inner'; }
      else if (this.acceptKw('LEFT')) { this.acceptKw('OUTER'); this.expectKw('JOIN'); join = 'left'; }
      else break;
      const ref = this.parseTableRef();
      let on = null;
      if (this.acceptKw('ON')) on = this.parseExpr();
      items.push({ ...ref, join, on });
    }
    return items;
  }

  // ---- expressões
  parseExpr() { return this.parseOr(); }
  parseOr() {
    let l = this.parseAnd();
    while (this.acceptKw('OR')) l = { t: 'or', l, r: this.parseAnd() };
    return l;
  }
  parseAnd() {
    let l = this.parseNot();
    while (this.acceptKw('AND')) l = { t: 'and', l, r: this.parseNot() };
    return l;
  }
  parseNot() {
    if (this.acceptKw('NOT')) return { t: 'not', e: this.parseNot() };
    return this.parseEquality();
  }
  parseEquality() {
    let l = this.parseRel();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '=' || t.v === '==' || t.v === '!=' || t.v === '<>')) {
        this.p++;
        const op = t.v === '==' ? '=' : t.v === '<>' ? '!=' : t.v;
        l = { t: 'cmp', op, l, r: this.parseRel() };
        continue;
      }
      if (this.isKw('IS')) {
        this.p++;
        const not = this.acceptKw('NOT');
        l = { t: 'is', not, l, r: this.parseRel() };
        continue;
      }
      if (this.isKw('ISNULL')) { this.p++; l = { t: 'isnull', not: false, e: l }; continue; }
      if (this.isKw('NOTNULL')) { this.p++; l = { t: 'isnull', not: true, e: l }; continue; }
      let not = false;
      const save = this.p;
      if (this.isKw('NOT')) {
        if (this.isKw('NULL', 1)) { this.p += 2; l = { t: 'isnull', not: true, e: l }; continue; }
        if (this.isKw('IN', 1) || this.isKw('LIKE', 1) || this.isKw('GLOB', 1) || this.isKw('BETWEEN', 1)) { this.p++; not = true; }
        else break;
      }
      if (this.acceptKw('IN')) {
        this.expectOp('(');
        const list = [];
        if (this.isKw('SELECT')) this.err();
        if (!this.isOp(')')) {
          do list.push(this.parseExpr()); while (this.acceptOp(','));
        }
        this.expectOp(')');
        l = { t: 'in', not, e: l, list };
        continue;
      }
      if (this.isKw('LIKE') || this.isKw('GLOB')) {
        const glob = this.next().v === 'GLOB';
        const r = this.parseRel();
        let esc = null;
        if (this.acceptKw('ESCAPE')) esc = this.parseRel();
        l = { t: 'like', glob, not, l, r, esc };
        continue;
      }
      if (this.acceptKw('BETWEEN')) {
        const lo = this.parseRel();
        this.expectKw('AND');
        const hi = this.parseRel();
        l = { t: 'between', not, e: l, lo, hi };
        continue;
      }
      this.p = save;
      break;
    }
    return l;
  }
  parseRel() {
    let l = this.parseBit();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '<' || t.v === '<=' || t.v === '>' || t.v === '>=')) {
        this.p++;
        l = { t: 'cmp', op: t.v, l, r: this.parseBit() };
      } else break;
    }
    return l;
  }
  parseBit() {
    let l = this.parseAdd();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '&' || t.v === '|' || t.v === '<<' || t.v === '>>')) {
        this.p++;
        l = { t: 'bit', op: t.v, l, r: this.parseAdd() };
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
        l = { t: 'arith', op: t.v, l, r: this.parseMul() };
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
        l = { t: 'arith', op: t.v, l, r: this.parseConcat() };
      } else break;
    }
    return l;
  }
  parseConcat() {
    let l = this.parseUnary();
    while (this.acceptOp('||')) l = { t: 'concat', l, r: this.parseUnary() };
    return l;
  }
  parseUnary() {
    if (this.acceptOp('-')) return { t: 'neg', e: this.parseUnary() };
    if (this.acceptOp('+')) return { t: 'pos', e: this.parseUnary() };
    if (this.acceptOp('~')) return { t: 'bnot', e: this.parseUnary() };
    let e = this.parsePrimary();
    while (this.acceptKw('COLLATE')) this.ident();
    return e;
  }
  parsePrimary() {
    const t = this.peek();
    if (t.t === 'num') { this.p++; return { t: 'lit', v: t.v }; }
    if (t.t === 'str') { this.p++; return { t: 'lit', v: t.v }; }
    if (t.t === 'kw') {
      if (t.v === 'NULL') { this.p++; return { t: 'lit', v: null }; }
      if (t.v === 'CASE') return this.parseCase();
      if (t.v === 'CAST') {
        this.p++;
        this.expectOp('(');
        const e = this.parseExpr();
        this.expectKw('AS');
        const words = [];
        while (this.peek().t === 'id' || (this.peek().t === 'kw' && !this.isOp(')'))) words.push(this.next().v.toUpperCase());
        if (this.acceptOp('(')) {
          while (!this.isOp(')')) { if (this.peek().t === 'eof') this.err(); this.p++; }
          this.p++;
        }
        this.expectOp(')');
        return { t: 'cast', e, type: words.join(' ') };
      }
    }
    if (t.t === 'op' && t.v === '(') {
      this.p++;
      if (this.isKw('SELECT')) this.err();
      const e = this.parseExpr();
      if (this.isOp(',')) this.err();
      this.expectOp(')');
      return e;
    }
    if (t.t === 'id' || (t.t === 'kw' && !RESERVED.has(t.v))) {
      const name = this.ident();
      if (this.acceptOp('(')) {
        const fname = name.toUpperCase();
        if (this.acceptOp('*')) { this.expectOp(')'); return { t: 'fn', name: fname, args: [], star: true }; }
        let distinct = false;
        if (this.acceptKw('DISTINCT')) distinct = true;
        else this.acceptKw('ALL');
        const args = [];
        if (!this.isOp(')')) {
          do args.push(this.parseExpr()); while (this.acceptOp(','));
        }
        this.expectOp(')');
        return { t: 'fn', name: fname, args, distinct };
      }
      if (this.acceptOp('.')) {
        const col = this.ident();
        return { t: 'col', table: name, name: col };
      }
      return { t: 'col', table: null, name };
    }
    this.err();
  }
  parseCase() {
    this.expectKw('CASE');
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
    return { t: 'case', base, whens, els };
  }
}

// ---------------------------------------------------------------- funções

const AGG = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'TOTAL', 'GROUP_CONCAT']);

function isAggCall(node) {
  if (node.t !== 'fn') return false;
  if (node.name === 'MIN' || node.name === 'MAX') return node.args.length === 1;
  return AGG.has(node.name);
}

function substr(args) {
  if (args.some((a) => a === null)) return null;
  const s0 = args[0];
  const chars = Array.from(toText(s0));
  const len = chars.length;
  let p1 = Number(BigInt.asIntN(53, toInt(args[1])));
  let p2, negP2 = false;
  if (args.length === 3) {
    p2 = Number(BigInt.asIntN(53, toInt(args[2])));
    if (p2 < 0) { p2 = -p2; negP2 = true; }
  } else p2 = 1e15;
  if (p1 < 0) {
    p1 += len;
    if (p1 < 0) { p2 += p1; if (p2 < 0) p2 = 0; p1 = 0; }
  } else if (p1 > 0) p1--;
  else if (p2 > 0) p2--;
  if (negP2) {
    p1 -= p2;
    if (p1 < 0) { p2 += p1; p1 = 0; }
  }
  if (p1 + p2 > len) p2 = Math.max(0, len - p1);
  return chars.slice(p1, p1 + p2).join('');
}

function roundFn(x, d) {
  if (x === null) return null;
  let n = d === undefined ? 0 : Number(toInt(d));
  if (d === null) return null;
  if (n > 30) n = 30;
  if (n < 0) n = 0;
  const r = toReal(x);
  if (Math.abs(r) >= 4503599627370496) return r;
  if (n === 0) return r < 0 ? -Math.round(-r) : Math.round(r);
  const s = Math.abs(r).toFixed(n);
  // usa representação decimal exata com arredondamento meia-unidade para cima
  const v = Number(Math.round(Number(Math.abs(r) + 'e' + n)) + 'e-' + n);
  const out = Number.isFinite(v) ? v : Number(s);
  return r < 0 ? -out : out;
}

function trimFn(s, chars, mode) {
  if (s === null) return null;
  let str = toText(s);
  let set;
  if (chars === undefined) set = [' '];
  else { if (chars === null) return null; set = Array.from(toText(chars)); }
  let a = Array.from(str);
  let i = 0, j = a.length;
  if (mode !== 'r') while (i < j && set.includes(a[i])) i++;
  if (mode !== 'l') while (j > i && set.includes(a[j - 1])) j--;
  return a.slice(i, j).join('');
}

function scalarCall(name, args, nargs) {
  const need = (lo, hi = lo) => {
    if (nargs < lo || nargs > hi) throw new Error(`wrong number of arguments to function ${name.toLowerCase()}()`);
  };
  switch (name) {
    case 'COALESCE': if (nargs < 2) need(2, Infinity); return null;
    case 'IFNULL': need(2); return null;
    case 'NULLIF': need(2); return null;
    case 'ABS': case 'LENGTH': case 'UPPER': case 'LOWER': case 'TYPEOF': case 'HEX': case 'UNICODE': need(1); return null;
    case 'SUBSTR': case 'SUBSTRING': need(2, 3); return null;
    case 'ROUND': need(1, 2); return null;
    case 'INSTR': need(2); return null;
    case 'REPLACE': need(3); return null;
    case 'TRIM': case 'LTRIM': case 'RTRIM': need(1, 2); return null;
    case 'MIN': case 'MAX': need(1, Infinity); return null;
    case 'SIGN': need(1); return null;
    case 'IIF': need(3); return null;
    case 'CHAR': return null;
    default: throw new Error(`no such function: ${name}`);
  }
}

function applyScalar(name, a) {
  switch (name) {
    case 'IFNULL':
    case 'COALESCE':
      for (const v of a) if (v !== null) return v;
      return null;
    case 'NULLIF':
      return a[0] !== null && a[1] !== null && cmp(a[0], a[1]) === 0 ? null : a[0];
    case 'ABS': {
      const v = a[0];
      if (v === null) return null;
      if (typeof v === 'bigint') {
        if (v === I64_MIN) throw new Error('integer overflow');
        return v < 0n ? -v : v;
      }
      return Math.abs(toReal(v));
    }
    case 'LENGTH': {
      const v = a[0];
      if (v === null) return null;
      const s = toText(v);
      let n = 0;
      for (const _ of s) n++;
      return BigInt(n);
    }
    case 'UPPER': return a[0] === null ? null : toText(a[0]).replace(/[a-z]/g, (c) => c.toUpperCase());
    case 'LOWER': return a[0] === null ? null : asciiLower(toText(a[0]));
    case 'TYPEOF': return a[0] === null ? 'null' : typeof a[0] === 'bigint' ? 'integer' : typeof a[0] === 'number' ? 'real' : 'text';
    case 'SUBSTR':
    case 'SUBSTRING':
      return substr(a);
    case 'ROUND': return roundFn(a[0], a[1]);
    case 'INSTR': {
      if (a[0] === null || a[1] === null) return null;
      const h = toText(a[0]), nd = toText(a[1]);
      const idx = h.indexOf(nd);
      if (idx < 0) return 0n;
      return BigInt(Array.from(h.slice(0, idx)).length + 1);
    }
    case 'REPLACE': {
      if (a.some((x) => x === null)) return null;
      const s = toText(a[0]), f = toText(a[1]), r = toText(a[2]);
      if (f === '') return s;
      return s.split(f).join(r);
    }
    case 'TRIM': return trimFn(a[0], a[1], 'b');
    case 'LTRIM': return trimFn(a[0], a[1], 'l');
    case 'RTRIM': return trimFn(a[0], a[1], 'r');
    case 'MIN':
    case 'MAX': {
      let best = a[0];
      for (const v of a) {
        if (v === null) return null;
        const c = cmp(v, best);
        if (name === 'MIN' ? c < 0 : c > 0) best = v;
      }
      return best;
    }
    case 'SIGN': {
      const v = a[0];
      if (v === null) return null;
      const n = toNum(v);
      if (typeof v === 'string') {
        if (!/^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(v)) return null;
      }
      return n > 0 ? 1n : n < 0 ? -1n : 0n;
    }
    case 'HEX': {
      if (a[0] === null) return '';
      return Buffer.from(toText(a[0]), 'utf8').toString('hex').toUpperCase();
    }
    case 'UNICODE': {
      if (a[0] === null) return null;
      const s = toText(a[0]);
      return s.length ? BigInt(s.codePointAt(0)) : null;
    }
    case 'CHAR':
      return a.map((v) => String.fromCodePoint(Number(toInt(v)))).join('');
  }
}

function castTo(v, type) {
  if (v === null) return null;
  const t = type.toUpperCase();
  if (t.includes('INT')) return toInt(v);
  if (t.includes('CHAR') || t.includes('CLOB') || t.includes('TEXT')) return toText(v);
  if (t.includes('BLOB') || t === '') return v;
  if (t.includes('REAL') || t.includes('FLOA') || t.includes('DOUB')) return toReal(v);
  // NUMERIC
  if (typeof v === 'string') return textToNum(v);
  if (typeof v === 'number' && Number.isInteger(v) && Math.abs(v) < 9.2e18) return BigInt(v);
  return v;
}

// ---------------------------------------------------------------- agregados

function kbnStep(st, r) {
  const s = st.rSum;
  const t = s + r;
  if (Math.abs(s) > Math.abs(r)) st.rErr += (s - t) + r;
  else st.rErr += (r - t) + s;
  st.rSum = t;
}
function kbnStepInt(st, iv) {
  if (iv <= -4503599627370496n || iv >= 4503599627370496n) {
    const sm = iv % 16384n;
    kbnStep(st, Number(iv - sm));
    kbnStep(st, Number(sm));
  } else kbnStep(st, Number(iv));
}
function kbnInit(st, iv) {
  if (iv <= -4503599627370496n || iv >= 4503599627370496n) {
    const sm = iv % 16384n;
    st.rSum = Number(iv - sm);
    st.rErr = Number(sm);
  } else {
    st.rSum = Number(iv);
    st.rErr = 0;
  }
}

function computeAgg(agg, rows, evalRow) {
  const { name, star, distinct } = agg;
  if (name === 'COUNT' && star) return { v: BigInt(rows.length) };
  let vals = [];
  for (const r of rows) vals.push(agg.arg(evalRow(r)));
  let idxs = null;
  if (name === 'MIN' || name === 'MAX') {
    let best = null, bi = -1;
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i];
      if (v === null) continue;
      if (bi < 0) { best = v; bi = i; continue; }
      const c = cmp(best, v);
      if (name === 'MAX' ? c < 0 : c > 0) { best = v; bi = i; }
    }
    return { v: best, row: bi >= 0 ? rows[bi] : undefined };
  }
  vals = vals.filter((v) => v !== null);
  if (distinct) {
    const seen = new Set();
    vals = vals.filter((v) => {
      const k = keyOf(v);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  switch (name) {
    case 'COUNT': return { v: BigInt(vals.length) };
    case 'SUM':
    case 'TOTAL':
    case 'AVG': {
      const st = { iSum: 0n, rSum: 0, rErr: 0, approx: false, ovrfl: false };
      for (const raw of vals) {
        let v = raw;
        if (typeof v === 'string') {
          // sqlite3_value_numeric_type: texto puramente numérico vira número
          const n = textToNum(v);
          v = /^\s*[+-]?\d+\s*$/.test(raw) && typeof n === 'bigint' ? n : toReal(raw);
          if (typeof v === 'number' && /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(raw) && typeof n === 'bigint') v = n;
        }
        if (typeof v === 'bigint') {
          if (!st.approx) {
            const s = st.iSum + v;
            if (s < I64_MIN || s > I64_MAX) {
              st.ovrfl = true;
              st.approx = true;
              kbnInit(st, st.iSum);
              kbnStepInt(st, v);
            } else st.iSum = s;
          } else kbnStepInt(st, v);
        } else {
          if (!st.approx) { st.approx = true; kbnInit(st, st.iSum); }
          kbnStep(st, v);
        }
      }
      const cnt = vals.length;
      const real = () => { let r = st.rSum; if (!Number.isNaN(st.rErr)) r += st.rErr; return r; };
      if (name === 'SUM') {
        if (cnt === 0) return { v: null };
        if (st.approx) {
          if (st.ovrfl && !vals.some((x) => typeof x === 'number')) throw new Error('integer overflow');
          return { v: real() };
        }
        return { v: st.iSum };
      }
      if (name === 'TOTAL') return { v: st.approx ? real() : Number(st.iSum) };
      if (cnt === 0) return { v: null };
      return { v: (st.approx ? real() : Number(st.iSum)) / cnt };
    }
    case 'GROUP_CONCAT': {
      if (!vals.length) return { v: null };
      let sep = ',';
      if (agg.sep) {
        const sv = agg.sep(evalRow(rows[0]));
        sep = sv === null ? '' : toText(sv);
      }
      return { v: vals.map(toText).join(sep) };
    }
  }
}

// ---------------------------------------------------------------- compilação

function astEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (typeof a === 'object') {
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (const k of ka) {
      if (k === 'name' || k === 'table') {
        const x = a[k], y = b[k];
        if (typeof x === 'string' && typeof y === 'string') { if (x.toLowerCase() !== y.toLowerCase()) return false; continue; }
      }
      if (!astEqual(a[k], b[k])) return false;
    }
    return true;
  }
  return false;
}

function containsAgg(node) {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some(containsAgg);
  if (node.t === 'fn' && isAggCall(node)) return true;
  for (const k of Object.keys(node)) if (typeof node[k] === 'object' && containsAgg(node[k])) return true;
  return false;
}

// scope: { cols: [{table, name, idx}], aliases: [{name, e}] | null, aggs: array|null, inAlias: Set }
function compile(node, scope) {
  switch (node.t) {
    case 'lit': { const v = node.v; return () => v; }
    case 'col': return compileCol(node, scope);
    case 'or': {
      const l = compile(node.l, scope), r = compile(node.r, scope);
      return (env) => {
        const a = truth(l(env));
        if (a === true) return 1n;
        const b = truth(r(env));
        if (b === true) return 1n;
        if (a === null || b === null) return null;
        return 0n;
      };
    }
    case 'and': {
      const l = compile(node.l, scope), r = compile(node.r, scope);
      return (env) => {
        const a = truth(l(env));
        if (a === false) return 0n;
        const b = truth(r(env));
        if (b === false) return 0n;
        if (a === null || b === null) return null;
        return 1n;
      };
    }
    case 'not': {
      const e = compile(node.e, scope);
      return (env) => { const v = truth(e(env)); return v === null ? null : v ? 0n : 1n; };
    }
    case 'cmp': {
      const l = compile(node.l, scope), r = compile(node.r, scope), op = node.op;
      return (env) => compareOp(op, l(env), r(env));
    }
    case 'is': {
      const l = compile(node.l, scope), r = compile(node.r, scope), not = node.not;
      return (env) => {
        const a = l(env), b = r(env);
        let eq;
        if (a === null || b === null) eq = a === null && b === null;
        else eq = cmp(a, b) === 0;
        return B(not ? !eq : eq);
      };
    }
    case 'isnull': {
      const e = compile(node.e, scope), not = node.not;
      return (env) => { const v = e(env); return B(not ? v !== null : v === null); };
    }
    case 'between': {
      const e = compile(node.e, scope), lo = compile(node.lo, scope), hi = compile(node.hi, scope), not = node.not;
      return (env) => {
        const x = e(env);
        const a = truth(compareOp('>=', x, lo(env)));
        let res;
        if (a === false) res = false;
        else {
          const b = truth(compareOp('<=', x, hi(env)));
          if (b === false) res = false;
          else if (a === null || b === null) res = null;
          else res = true;
        }
        if (res === null) return null;
        return B(not ? !res : res);
      };
    }
    case 'in': {
      const e = compile(node.e, scope), list = node.list.map((x) => compile(x, scope)), not = node.not;
      return (env) => {
        if (list.length === 0) return B(not);
        const x = e(env);
        if (x === null) return null;
        let sawNull = false;
        for (const f of list) {
          const v = f(env);
          if (v === null) { sawNull = true; continue; }
          if (cmp(x, v) === 0) return B(!not);
        }
        if (sawNull) return null;
        return B(not);
      };
    }
    case 'like': {
      const l = compile(node.l, scope), r = compile(node.r, scope), esc = node.esc ? compile(node.esc, scope) : null;
      const not = node.not, glob = node.glob;
      return (env) => {
        const s = l(env), p = r(env);
        let e = null;
        if (esc) {
          e = esc(env);
          if (e === null) return null;
          e = toText(e);
          if (Array.from(e).length !== 1) throw new Error('ESCAPE expression must be a single character');
        }
        if (s === null || p === null) return null;
        const m = glob ? globMatch(toText(p), toText(s)) : likeMatch(toText(p), toText(s), e);
        return B(not ? !m : m);
      };
    }
    case 'arith': {
      const l = compile(node.l, scope), r = compile(node.r, scope), op = node.op;
      return (env) => arith(op, l(env), r(env));
    }
    case 'bit': {
      const l = compile(node.l, scope), r = compile(node.r, scope), op = node.op;
      return (env) => bitop(op, l(env), r(env));
    }
    case 'concat': {
      const l = compile(node.l, scope), r = compile(node.r, scope);
      return (env) => {
        const a = l(env);
        if (a === null) return null;
        const b = r(env);
        if (b === null) return null;
        return toText(a) + toText(b);
      };
    }
    case 'neg': {
      const e = compile(node.e, scope);
      return (env) => {
        const v = toNum(e(env));
        if (v === null) return null;
        if (typeof v === 'bigint') return v === I64_MIN ? -Number(v) : -v;
        return -v;
      };
    }
    case 'pos': return compile(node.e, scope);
    case 'bnot': {
      const e = compile(node.e, scope);
      return (env) => { const v = e(env); return v === null ? null : ~toInt(v); };
    }
    case 'cast': {
      const e = compile(node.e, scope), type = node.type;
      return (env) => castTo(e(env), type);
    }
    case 'case': {
      const base = node.base ? compile(node.base, scope) : null;
      const whens = node.whens.map(([w, t]) => [compile(w, scope), compile(t, scope)]);
      const els = node.els ? compile(node.els, scope) : () => null;
      return (env) => {
        if (base) {
          const b = base(env);
          for (const [w, t] of whens) {
            const v = w(env);
            if (b !== null && v !== null && cmp(b, v) === 0) return t(env);
          }
        } else {
          for (const [w, t] of whens) if (truth(w(env)) === true) return t(env);
        }
        return els(env);
      };
    }
    case 'fn': {
      if (isAggCall(node)) {
        if (!scope.aggs) throw new Error(`misuse of aggregate function ${node.name.toLowerCase()}()`);
        const name = node.name;
        if (node.star && name !== 'COUNT') throw new Error(`wrong number of arguments to function ${name.toLowerCase()}()`);
        if (!node.star) {
          const n = node.args.length;
          const ok = name === 'COUNT' ? n <= 1 : name === 'GROUP_CONCAT' ? n === 1 || n === 2 : n === 1;
          if (!ok) throw new Error(`wrong number of arguments to function ${name.toLowerCase()}()`);
        }
        const inner = { ...scope, aggs: null };
        const agg = {
          name: name === 'COUNT' && node.args.length === 0 ? 'COUNT' : name,
          star: node.star || (name === 'COUNT' && node.args.length === 0),
          distinct: !!node.distinct,
          arg: node.args.length ? compile(node.args[0], inner) : null,
          sep: node.args.length > 1 ? compile(node.args[1], inner) : null,
        };
        if (agg.distinct && node.args.length !== 1) throw new Error('DISTINCT aggregates must have exactly one argument');
        const k = scope.aggs.length;
        scope.aggs.push(agg);
        return (env) => env.aggVals[k];
      }
      if (node.star) throw new Error(`wrong number of arguments to function ${node.name.toLowerCase()}()`);
      const name = node.name;
      scalarCall(name, null, node.args.length);
      if (node.distinct) throw new Error(`DISTINCT aggregates must have exactly one argument`);
      const args = node.args.map((a) => compile(a, scope));
      if (name === 'COALESCE' || name === 'IFNULL') {
        return (env) => {
          for (const f of args) { const v = f(env); if (v !== null) return v; }
          return null;
        };
      }
      if (name === 'IIF') {
        return (env) => (truth(args[0](env)) === true ? args[1](env) : args[2](env));
      }
      return (env) => applyScalar(name, args.map((f) => f(env)));
    }
  }
  throw new Error('expressão não suportada');
}

function compileCol(node, scope) {
  const name = node.name.toLowerCase();
  if (node.table) {
    const tl = node.table.toLowerCase();
    const hits = scope.cols.filter((c) => c.table === tl && c.name === name);
    if (hits.length === 0) {
      if (!scope.cols.some((c) => c.table === tl)) throw new Error(`no such column: ${node.table}.${node.name}`);
      throw new Error(`no such column: ${node.table}.${node.name}`);
    }
    if (hits.length > 1) throw new Error(`ambiguous column name: ${node.table}.${node.name}`);
    const idx = hits[0].idx;
    return (env) => env.row[idx];
  }
  const hits = scope.cols.filter((c) => c.name === name);
  if (hits.length > 1) throw new Error(`ambiguous column name: ${node.name}`);
  if (hits.length === 1) {
    const idx = hits[0].idx;
    return (env) => env.row[idx];
  }
  if (scope.aliases) {
    const a = scope.aliases.find((x) => x.name !== null && x.name.toLowerCase() === name);
    if (a) {
      if (scope.inAlias.has(a)) throw new Error(`no such column: ${node.name}`);
      if (!scope.aggs && containsAgg(a.e)) throw new Error(`misuse of aliased aggregate ${node.name}`);
      scope.inAlias.add(a);
      try {
        return compile(a.e, scope);
      } finally {
        scope.inAlias.delete(a);
      }
    }
  }
  throw new Error(`no such column: ${node.name}`);
}

// ---------------------------------------------------------------- execução

function lookupTable(tables, name) {
  if (Object.prototype.hasOwnProperty.call(tables, name)) return tables[name];
  const ln = name.toLowerCase();
  for (const k of Object.keys(tables)) if (k.toLowerCase() === ln) return tables[k];
  throw new Error(`no such table: ${name}`);
}

function sortRows(list, specs) {
  // list: [{key: [...]}]; specs: [{desc, nulls}]
  const decorated = list.map((x, i) => ({ x, i }));
  decorated.sort((A, Bv) => {
    for (let k = 0; k < specs.length; k++) {
      const a = A.x.key[k], b = Bv.x.key[k];
      const { desc, nulls } = specs[k];
      if (nulls && (a === null) !== (b === null)) {
        return a === null ? (nulls === 'first' ? -1 : 1) : nulls === 'first' ? 1 : -1;
      }
      let c = cmp(a, b);
      if (c !== 0) return desc ? -c : c;
    }
    return A.i - Bv.i;
  });
  return decorated.map((d) => d.x);
}

// Executa um SELECT simples. orderBy (opcional) é tratado aqui quando não é composto.
function runCore(core, tables, orderBy) {
  // ---- FROM
  const cols = [];
  const sources = [];
  let width = 0;
  if (core.from) {
    const seen = new Set();
    for (const item of core.from) {
      const tbl = lookupTable(tables, item.name);
      const tname = (item.alias ?? item.name).toLowerCase();
      if (seen.has(tname)) throw new Error(`ambiguous table name: ${tname}`);
      seen.add(tname);
      const tcols = tbl.columns.map((c) => String(c));
      const start = width;
      tcols.forEach((c, i) => cols.push({ table: tname, name: c.toLowerCase(), orig: c, idx: start + i }));
      sources.push({ item, tbl, tname, start, ncols: tcols.length, rows: tbl.rows.map((r) => tcols.map((_, i) => fromJs(r[i]))) });
      width += tcols.length;
    }
  }

  // ---- itens do SELECT
  const outItems = [];
  for (const it of core.items) {
    if (it.star) {
      if (!core.from) throw new Error('no tables specified');
      if (it.table) {
        const tl = it.table.toLowerCase();
        const src = sources.find((s) => s.tname === tl);
        if (!src) throw new Error(`no such table: ${it.table}`);
        for (let i = 0; i < src.ncols; i++) {
          const c = cols[src.start + i];
          outItems.push({ e: { t: 'col', table: c.table, name: c.name }, alias: c.orig });
        }
      } else {
        for (const c of cols) outItems.push({ e: { t: 'col', table: c.table, name: c.name }, alias: c.orig });
      }
    } else {
      let nm = it.alias;
      if (nm === null && it.e.t === 'col') nm = it.e.name;
      outItems.push({ e: it.e, alias: it.alias, name: nm });
    }
  }
  const aliases = outItems.filter((o) => o.alias !== null && o.alias !== undefined).map((o) => ({ name: o.alias, e: o.e }));

  const baseScope = { cols, aliases, aggs: null, inAlias: new Set() };

  // ---- junções
  let rows;
  if (!core.from) rows = [[]];
  else {
    rows = [[]];
    let curWidth = 0;
    for (let si = 0; si < sources.length; si++) {
      const src = sources[si];
      const onScope = { cols: cols.filter((c) => c.idx < src.start + src.ncols), aliases: null, aggs: null, inAlias: new Set() };
      const on = src.item.on ? compile(src.item.on, onScope) : null;
      const out = [];
      for (const left of rows) {
        let matched = false;
        for (const r of src.rows) {
          const row = left.concat(r);
          if (on && truth(on({ row })) !== true) continue;
          matched = true;
          out.push(row);
        }
        if (!matched && src.item.join === 'left') out.push(left.concat(new Array(src.ncols).fill(null)));
      }
      rows = out;
      curWidth += src.ncols;
    }
  }

  // ---- WHERE
  if (core.where) {
    const w = compile(core.where, { ...baseScope, inAlias: new Set() });
    rows = rows.filter((row) => truth(w({ row })) === true);
  }

  const aggs = [];
  const aggScope = { cols, aliases, aggs, inAlias: new Set() };
  const isAggQuery = !!core.groupBy || !!core.having || outItems.some((o) => containsAgg(o.e)) ||
    (orderBy && orderBy.some((o) => containsAgg(o.e)));
  const scope = isAggQuery ? aggScope : { ...baseScope, inAlias: new Set() };

  const selFns = outItems.map((o) => compile(o.e, scope));
  const nOut = selFns.length;

  // ORDER BY
  let orderFns = null;
  if (orderBy) {
    orderFns = orderBy.map((o) => {
      const e = o.e;
      if (e.t === 'lit' && typeof e.v === 'bigint') {
        const k = Number(e.v);
        if (k < 1 || k > nOut) throw new Error(`1st ORDER BY term out of range - should be between 1 and ${nOut}`);
        return { col: k - 1 };
      }
      if (e.t === 'col' && !e.table) {
        const k = outItems.findIndex((it) => it.alias != null && it.alias.toLowerCase() === e.name.toLowerCase());
        if (k >= 0) return { col: k };
      }
      const k = outItems.findIndex((it) => astEqual(it.e, e));
      if (k >= 0) return { col: k };
      return { fn: compile(e, scope) };
    });
  }

  const results = []; // {vals, key}
  const emit = (env) => {
    const vals = selFns.map((f) => f(env));
    const key = orderFns ? orderFns.map((o) => (o.fn ? o.fn(env) : vals[o.col])) : null;
    results.push({ vals, key });
  };

  if (isAggQuery) {
    let groupFns = [];
    if (core.groupBy) {
      groupFns = core.groupBy.map((e) => {
        if (e.t === 'lit' && typeof e.v === 'bigint') {
          const k = Number(e.v);
          if (k < 1 || k > nOut) throw new Error(`1st GROUP BY term out of range - should be between 1 and ${nOut}`);
          if (containsAgg(outItems[k - 1].e)) throw new Error('aggregate functions are not allowed in the GROUP BY clause');
          return compile(outItems[k - 1].e, { ...baseScope, inAlias: new Set() });
        }
        if (containsAgg(e)) throw new Error('aggregate functions are not allowed in the GROUP BY clause');
        return compile(e, { ...baseScope, inAlias: new Set() });
      });
    }
    const havingFn = core.having ? compile(core.having, scope) : null;
    let groups;
    if (core.groupBy) {
      const map = new Map();
      groups = [];
      for (const row of rows) {
        const kv = groupFns.map((f) => f({ row }));
        const k = rowKey(kv);
        let g = map.get(k);
        if (!g) { g = { key: kv, rows: [] }; map.set(k, g); groups.push(g); }
        g.rows.push(row);
      }
      groups = sortRows(groups, groupFns.map(() => ({ desc: false })));
    } else groups = [{ key: [], rows }];

    const minmax = aggs.filter((a) => a.name === 'MIN' || a.name === 'MAX');
    const evalRow = (row) => ({ row });
    for (const g of groups) {
      const aggVals = [];
      let rep = g.rows.length ? g.rows[g.rows.length - 1] : new Array(width).fill(null);
      for (const a of aggs) {
        const r = computeAgg(a, g.rows, evalRow);
        aggVals.push(r.v);
        if (minmax.length === 1 && a === minmax[0] && r.row) rep = r.row;
      }
      const env = { row: rep, aggVals };
      if (havingFn && truth(havingFn(env)) !== true) continue;
      emit(env);
    }
  } else {
    for (const row of rows) emit({ row });
  }

  let out = results;
  if (core.distinct) {
    const seen = new Set();
    out = out.filter((r) => {
      const k = rowKey(r.vals);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  return { rows: out, items: outItems };
}

function evalConst(e) {
  const f = compile(e, { cols: [], aliases: null, aggs: null, inAlias: new Set() });
  return f({ row: [] });
}

function applyLimit(rows, stmt) {
  if (!stmt.limit) return rows;
  const lv = evalConst(stmt.limit);
  let lim = lv === null ? -1n : toInt(lv);
  if (typeof lv === 'string' || typeof lv === 'number') {
    const n = toNum(lv);
    if (typeof lv === 'number' && !Number.isInteger(lv)) throw new Error('datatype mismatch');
    if (typeof lv === 'string' && typeof n !== 'bigint') throw new Error('datatype mismatch');
  }
  let off = 0n;
  if (stmt.offset) {
    const ov = evalConst(stmt.offset);
    off = ov === null ? 0n : toInt(ov);
    if (off < 0n) off = 0n;
  }
  const start = Number(off > BigInt(rows.length) ? BigInt(rows.length) : off);
  if (lim < 0n) return rows.slice(start);
  const end = BigInt(start) + lim;
  return rows.slice(start, end > BigInt(rows.length) ? rows.length : Number(end));
}

function dedupe(rows) {
  const seen = new Set();
  return rows.filter((r) => {
    const k = rowKey(r);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
function sortAll(rows) {
  if (!rows.length) return rows;
  const n = rows[0].length;
  const specs = Array.from({ length: n }, () => ({ desc: false }));
  return sortRows(rows.map((r) => ({ key: r })), specs).map((x) => x.key);
}

function runStatement(stmt, tables) {
  if (stmt.cores.length === 1) {
    const { rows } = runCore(stmt.cores[0], tables, stmt.orderBy);
    let res = rows;
    if (stmt.orderBy) res = sortRows(res, stmt.orderBy);
    return applyLimit(res.map((r) => r.vals), stmt);
  }
  const runs = stmt.cores.map((c) => runCore(c, tables, null));
  const n = runs[0].rows.length ? runs[0].rows[0].vals.length : runs[0].items.length;
  for (const r of runs) {
    if (r.items.length !== runs[0].items.length) throw new Error('SELECTs to the left and right of UNION do not have the same number of result columns');
  }
  let acc = runs[0].rows.map((r) => r.vals);
  for (let i = 1; i < runs.length; i++) {
    const op = stmt.ops[i - 1];
    const right = runs[i].rows.map((r) => r.vals);
    if (op === 'UNION ALL') acc = acc.concat(right);
    else if (op === 'UNION') acc = sortAll(dedupe(acc.concat(right)));
    else if (op === 'INTERSECT') {
      const rk = new Set(right.map(rowKey));
      acc = sortAll(dedupe(acc.filter((r) => rk.has(rowKey(r)))));
    } else {
      const rk = new Set(right.map(rowKey));
      acc = sortAll(dedupe(acc.filter((r) => !rk.has(rowKey(r)))));
    }
  }
  if (stmt.orderBy) {
    const items = runs[0].items;
    const nOut = items.length;
    const idxs = stmt.orderBy.map((o, oi) => {
      const e = o.e;
      if (e.t === 'lit' && typeof e.v === 'bigint') {
        const k = Number(e.v);
        if (k < 1 || k > nOut) throw new Error(`ORDER BY term out of range - should be between 1 and ${nOut}`);
        return k - 1;
      }
      for (const run of runs) {
        if (e.t === 'col' && !e.table) {
          const k = run.items.findIndex((it) => it.alias != null && it.alias.toLowerCase() === e.name.toLowerCase());
          if (k >= 0) return k;
        }
      }
      for (const run of runs) {
        const k = run.items.findIndex((it) => astEqual(it.e, e) ||
          (e.t === 'col' && it.e.t === 'col' && it.e.name.toLowerCase() === e.name.toLowerCase() && (!e.table || (it.e.table && it.e.table.toLowerCase() === e.table.toLowerCase()))));
        if (k >= 0) return k;
      }
      throw new Error(`${oi + 1}st ORDER BY term does not match any column in the result set`);
    });
    const list = acc.map((vals) => ({ vals, key: idxs.map((k) => vals[k]) }));
    acc = sortRows(list, stmt.orderBy).map((x) => x.vals);
  }
  void n;
  return applyLimit(acc, stmt);
}

export function query(tables, sql) {
  if (typeof sql !== 'string') throw new Error('SQL inválido');
  const stmt = new Parser(sql).parseStatement();
  const rows = runStatement(stmt, tables || {});
  return rows.map((r) => r.map(toJs));
}

export default query;
