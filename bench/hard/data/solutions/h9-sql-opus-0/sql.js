// Mini motor SQL com semântica do SQLite (sem dependências).

// ---------- Valores ----------
// Inteiros: number JS inteiro; reais: instância de R; texto: string; NULL: null.
class R { constructor(v) { this.v = v; } }
const real = (v) => (Number.isNaN(v) ? null : new R(v));
const isNum = (v) => typeof v === 'number' || v instanceof R;
const nv = (v) => (v instanceof R ? v.v : v);

function fromJS(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'number') return Number.isInteger(v) ? v : new R(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'bigint') return Number(v);
  return String(v);
}
const toJS = (v) => (v instanceof R ? v.v : v);

// Emula sqlite3FpDecode + printf("%!.17g") do SQLite.
const F64 = new DataView(new ArrayBuffer(8));
const pwr2to10 = (q) => Math.floor((q * 78913) / 262144);
function fpDecode17(r) {
  F64.setFloat64(0, r);
  const bits = F64.getBigUint64(0);
  let e = Number((bits >> 52n) & 0x7ffn);
  let m = bits & 0xfffffffffffffn;
  if (e === 0) {
    let nn = 0;
    while (((m << BigInt(nn)) & (1n << 63n)) === 0n) nn++;
    m <<= BigInt(nn);
    e = -1074 - nn;
  } else {
    m = (m << 11n) | (1n << 63n);
    e -= 1086;
  }
  const p = 17 - pwr2to10(e + 63);
  let num = m, den = 1n;
  if (p >= 0) num *= 10n ** BigInt(p); else den *= 10n ** BigInt(-p);
  if (e >= 0) num <<= BigInt(e); else den <<= BigInt(-e);
  const h = (num * 2n) / den;
  const D = (h + (h & 1n)) >> 1n;
  let z = D.toString().split('');
  let n = z.length;
  const exp = -p;
  let iDP = n + exp;
  let iRound = 17;
  if (iRound < n || n > 20) {
    if (z[15] === '9' && z[14] === '9') {
      let jj = 14;
      while (jj > 0 && z[jj - 1] === '9') jj--;
      let v2 = jj === 0 ? 1n : BigInt(z.slice(0, jj).join('')) + 1n;
      if (r === Number(v2.toString() + 'e' + (exp + n - jj))) iRound = jj + 1;
    } else if (iDP >= n || (z[15] === '0' && z[14] === '0' && z[13] === '0')) {
      let jj = 13;
      while (z[jj - 1] === '0') jj--;
      const v2 = BigInt(z.slice(0, jj).join(''));
      if (r === Number(v2.toString() + 'e' + (exp + n - jj))) iRound = jj + 1;
    }
    n = iRound;
    if (z[iRound] >= '5') {
      let j = iRound - 1;
      for (;;) {
        z[j] = String.fromCharCode(z[j].charCodeAt(0) + 1);
        if (z[j] <= '9') break;
        z[j] = '0';
        if (j === 0) { z.unshift('1'); n++; iDP++; break; }
        j--;
      }
    }
  }
  z = z.slice(0, n);
  while (n > 1 && z[n - 1] === '0') n--;
  return { z: z.slice(0, n).join(''), iDP };
}
function fmtReal(x) {
  if (x === Infinity) return 'Inf';
  if (x === -Infinity) return '-Inf';
  if (Number.isNaN(x)) return 'NaN';
  if (x === 0) return '0.0';
  const neg = x < 0;
  const { z, iDP } = fpDecode17(Math.abs(x));
  const e = iDP - 1;
  let out;
  if (e < -4 || e > 16) {
    out = z[0] + '.' + (z.length > 1 ? z.slice(1) : '0');
    const ae = Math.abs(e);
    out += 'e' + (e < 0 ? '-' : '+') + (ae < 10 ? '0' + ae : String(ae));
  } else if (e < 0) {
    out = '0.' + '0'.repeat(-e - 1) + z;
  } else {
    const ip = z.length > e + 1 ? z.slice(0, e + 1) : z + '0'.repeat(e + 1 - z.length);
    const fp = z.length > e + 1 ? z.slice(e + 1) : '0';
    out = ip + '.' + fp;
  }
  return (neg ? '-' : '') + out;
}

function toText(v) {
  if (v === null) return null;
  if (typeof v === 'string') return v;
  if (v instanceof R) return fmtReal(v.v);
  return String(v);
}

// Converte texto em número pelo prefixo numérico (como o SQLite faz na aritmética).
function textToNum(s) {
  const m = /^[ \t\n\r\f]*([+-]?)(\d*)(\.\d*)?([eE][+-]?\d+)?/.exec(s);
  if (!m) return 0;
  const intPart = m[2], frac = m[3], exp = m[4];
  if (!intPart && (!frac || frac === '.')) return 0;
  const str = m[1] + (intPart || '0') + (frac && frac !== '.' ? frac : '') + (intPart || (frac && frac !== '.') ? (exp || '') : '');
  if (!frac && !exp) {
    const n = Number(m[1] + intPart);
    return n;
  }
  return new R(Number(str));
}
function toNumeric(v) {
  if (v === null) return null;
  if (typeof v === 'string') return textToNum(v);
  return v;
}
function toInt(v) {
  const n = toNumeric(v);
  if (n === null) return null;
  const x = nv(n);
  if (!Number.isFinite(x)) return x > 0 ? Number.MAX_SAFE_INTEGER : -Number.MAX_SAFE_INTEGER;
  return Math.trunc(x);
}
function truth(v) {
  if (v === null) return null;
  const n = toNumeric(v);
  return nv(n) !== 0;
}
const boolV = (b) => (b === null ? null : b ? 1 : 0);

// Comparação total (ordem de tipos do SQLite): NULL < números < texto.
function typeRank(v) {
  if (v === null) return 0;
  if (isNum(v)) return 1;
  return 2;
}
function cmpStr(a, b) {
  if (a === b) return 0;
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n) {
    const ca = a.codePointAt(i), cb = b.codePointAt(i);
    if (ca !== cb) return ca < cb ? -1 : 1;
    i += ca > 0xffff ? 2 : 1;
  }
  return a.length - b.length < 0 ? -1 : a.length === b.length ? 0 : 1;
}
function cmpTotal(a, b) {
  const ra = typeRank(a), rb = typeRank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 0) return 0;
  if (ra === 1) { const x = nv(a), y = nv(b); return x < y ? -1 : x > y ? 1 : 0; }
  return cmpStr(a, b);
}
// Comparação SQL: NULL se algum operando for NULL.
function cmpSql(a, b) {
  if (a === null || b === null) return null;
  return cmpTotal(a, b);
}
function keyOf(v) {
  if (v === null) return 'z';
  if (isNum(v)) return 'n' + nv(v);
  return 's' + v;
}
const rowKey = (arr) => arr.map(keyOf).join('\u0000');

// ---------- Aritmética ----------
function arith(op, a, b) {
  if (a === null || b === null) return null;
  a = toNumeric(a); b = toNumeric(b);
  const bothInt = typeof a === 'number' && typeof b === 'number';
  if (bothInt) {
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': if (b === 0) return null; return Math.trunc(a / b) || 0;
      case '%': if (b === 0) return null; return (a % b) || 0;
    }
  }
  const x = nv(a), y = nv(b);
  switch (op) {
    case '+': return real(x + y);
    case '-': return real(x - y);
    case '*': return real(x * y);
    case '/': if (y === 0) return null; return real(x / y);
    case '%': {
      const ia = Math.trunc(x), ib = Math.trunc(y);
      if (ib === 0) return null;
      return real((ia % ib) || 0);
    }
  }
  throw new Error('operador desconhecido ' + op);
}

function likeMatch(pat, str) {
  const lc = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
  const p = Array.from(lc(pat)), s = Array.from(lc(str));
  // DP iterativo com backtracking em '%'
  let pi = 0, si = 0, starP = -1, starS = 0;
  while (si < s.length) {
    if (pi < p.length && (p[pi] === '_' || (p[pi] !== '%' && p[pi] === s[si]))) { pi++; si++; }
    else if (pi < p.length && p[pi] === '%') { starP = pi++; starS = si; }
    else if (starP >= 0) { pi = starP + 1; si = ++starS; }
    else return false;
  }
  while (pi < p.length && p[pi] === '%') pi++;
  return pi === p.length;
}

// ---------- Tokenizador ----------
const KEYWORDS = new Set(('SELECT FROM WHERE GROUP BY HAVING ORDER LIMIT OFFSET JOIN LEFT RIGHT FULL INNER OUTER CROSS ON AS ' +
  'UNION ALL DISTINCT AND OR NOT IN IS NULL LIKE BETWEEN CASE WHEN THEN ELSE END ASC DESC EXCEPT INTERSECT ' +
  'CAST NATURAL USING ISNULL NOTNULL GLOB COLLATE ESCAPE EXISTS TRUE FALSE').split(' '));

function tokenize(sql) {
  const toks = [];
  let i = 0;
  const n = sql.length;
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
      toks.push({ t: 'str', v: s });
      continue;
    }
    if (c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c;
      let s = ''; i++;
      for (;;) {
        if (i >= n) throw new Error('identificador não terminado');
        if (sql[i] === close) { if (close !== ']' && sql[i + 1] === close) { s += close; i += 2; continue; } i++; break; }
        s += sql[i++];
      }
      toks.push({ t: 'id', v: s, q: true, dq: c === '"' });
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(sql[i + 1] || ''))) {
      if (c === '0' && (sql[i + 1] === 'x' || sql[i + 1] === 'X')) {
        let j = i + 2;
        while (j < n && /[0-9a-fA-F]/.test(sql[j])) j++;
        if (j === i + 2) throw new Error('número inválido');
        toks.push({ t: 'num', v: parseInt(sql.slice(i + 2, j), 16) });
        i = j; continue;
      }
      let j = i, isReal = false;
      while (j < n && /[0-9]/.test(sql[j])) j++;
      if (sql[j] === '.') { isReal = true; j++; while (j < n && /[0-9]/.test(sql[j])) j++; }
      if (sql[j] === 'e' || sql[j] === 'E') {
        let k = j + 1;
        if (sql[k] === '+' || sql[k] === '-') k++;
        if (/[0-9]/.test(sql[k] || '')) { isReal = true; j = k; while (j < n && /[0-9]/.test(sql[j])) j++; }
        else throw new Error('número inválido');
      }
      if (/[A-Za-z_]/.test(sql[j] || '')) throw new Error('número inválido');
      const txt = sql.slice(i, j);
      const num = Number(txt);
      toks.push({ t: 'num', v: isReal || !Number.isSafeInteger(num) ? new R(num) : num });
      i = j; continue;
    }
    if (/[A-Za-z_\u0080-￿]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_$\u0080-￿]/.test(sql[j])) j++;
      const w = sql.slice(i, j);
      const up = w.toUpperCase();
      if (KEYWORDS.has(up)) toks.push({ t: 'kw', v: up });
      else toks.push({ t: 'id', v: w });
      i = j; continue;
    }
    const three = sql.slice(i, i + 2);
    if (['<=', '>=', '<>', '!=', '==', '||', '<<', '>>'].includes(three)) { toks.push({ t: 'op', v: three }); i += 2; continue; }
    if ('+-*/%<>=(),.;&|~'.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
    throw new Error('caractere inesperado: ' + c);
  }
  toks.push({ t: 'eof' });
  return toks;
}

// ---------- Parser ----------
const AGG = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'TOTAL', 'GROUP_CONCAT']);

class Parser {
  constructor(sql) { this.toks = tokenize(sql); this.p = 0; }
  peek(o = 0) { return this.toks[this.p + o]; }
  next() { return this.toks[this.p++]; }
  isKw(k, o = 0) { const t = this.peek(o); return t.t === 'kw' && t.v === k; }
  isOp(k, o = 0) { const t = this.peek(o); return t.t === 'op' && t.v === k; }
  acceptKw(k) { if (this.isKw(k)) { this.p++; return true; } return false; }
  acceptOp(k) { if (this.isOp(k)) { this.p++; return true; } return false; }
  expectKw(k) { if (!this.acceptKw(k)) throw new Error(`esperado ${k} perto de ${this.desc()}`); }
  expectOp(k) { if (!this.acceptOp(k)) throw new Error(`esperado '${k}' perto de ${this.desc()}`); }
  desc() { const t = this.peek(); return t.t === 'eof' ? 'fim' : JSON.stringify(t.v); }
  ident() {
    const t = this.peek();
    if (t.t === 'id') { this.p++; return t.v; }
    throw new Error('esperado identificador perto de ' + this.desc());
  }

  parseStatement() {
    const s = this.parseCompound();
    this.acceptOp(';');
    if (this.peek().t !== 'eof') throw new Error('erro de sintaxe perto de ' + this.desc());
    return s;
  }

  parseCompound() {
    const first = this.parseSelectCore();
    const parts = [first];
    const ops = [];
    for (;;) {
      if (this.acceptKw('UNION')) ops.push(this.acceptKw('ALL') ? 'UNION ALL' : 'UNION');
      else if (this.acceptKw('EXCEPT')) ops.push('EXCEPT');
      else if (this.acceptKw('INTERSECT')) ops.push('INTERSECT');
      else break;
      parts.push(this.parseSelectCore());
    }
    let orderBy = null, limit = null, offset = null;
    if (this.acceptKw('ORDER')) { this.expectKw('BY'); orderBy = this.parseOrderList(); }
    if (this.acceptKw('LIMIT')) {
      limit = this.parseExpr();
      if (this.acceptKw('OFFSET')) offset = this.parseExpr();
      else if (this.acceptOp(',')) { offset = limit; limit = this.parseExpr(); }
    }
    return { parts, ops, orderBy, limit, offset };
  }

  parseOrderList() {
    const list = [];
    do {
      const e = this.parseExpr();
      let desc = false;
      if (this.acceptKw('DESC')) desc = true; else this.acceptKw('ASC');
      let nulls = null;
      if (this.peek().t === 'id' && this.peek().v.toUpperCase() === 'NULLS') {
        this.p++;
        const w = this.ident().toUpperCase();
        if (w !== 'FIRST' && w !== 'LAST') throw new Error('erro de sintaxe em NULLS');
        nulls = w;
      }
      list.push({ e, desc, nulls });
    } while (this.acceptOp(','));
    return list;
  }

  parseSelectCore() {
    this.expectKw('SELECT');
    let distinct = false;
    if (this.acceptKw('DISTINCT')) distinct = true; else this.acceptKw('ALL');
    const items = [];
    do {
      if (this.isOp('*')) { this.p++; items.push({ star: true }); continue; }
      if (this.peek().t === 'id' && this.isOp('.', 1) && this.isOp('*', 2)) {
        const tn = this.ident(); this.p += 2; items.push({ star: true, table: tn }); continue;
      }
      const e = this.parseExpr();
      let alias = null;
      if (this.acceptKw('AS')) {
        const t = this.next();
        if (t.t !== 'id' && t.t !== 'str') throw new Error('alias inválido');
        alias = t.v;
      } else if (this.peek().t === 'id' || this.peek().t === 'str') alias = this.next().v;
      items.push({ e, alias });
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
    return { items, distinct, from, where, groupBy, having };
  }

  parseTableRef() {
    if (this.isOp('(')) {
      this.p++;
      const sub = this.parseCompound();
      this.expectOp(')');
      let alias = null;
      if (this.acceptKw('AS')) alias = this.ident();
      else if (this.peek().t === 'id') alias = this.ident();
      return { sub, alias };
    }
    const name = this.ident();
    let alias = null;
    if (this.acceptKw('AS')) alias = this.ident();
    else if (this.peek().t === 'id') alias = this.ident();
    return { name, alias };
  }

  parseFrom() {
    const first = this.parseTableRef();
    const joins = [];
    for (;;) {
      if (this.acceptOp(',')) { joins.push({ kind: 'cross', ref: this.parseTableRef(), on: null }); continue; }
      let kind = null;
      if (this.isKw('JOIN')) { this.p++; kind = 'inner'; }
      else if (this.isKw('INNER') && this.isKw('JOIN', 1)) { this.p += 2; kind = 'inner'; }
      else if (this.isKw('CROSS') && this.isKw('JOIN', 1)) { this.p += 2; kind = 'inner'; }
      else if (this.isKw('LEFT')) {
        this.p++; this.acceptKw('OUTER'); this.expectKw('JOIN'); kind = 'left';
      } else break;
      const ref = this.parseTableRef();
      let on = null, using = null;
      if (this.acceptKw('ON')) on = this.parseExpr();
      else if (this.acceptKw('USING')) {
        this.expectOp('(');
        using = [];
        do using.push(this.ident()); while (this.acceptOp(','));
        this.expectOp(')');
      }
      joins.push({ kind, ref, on, using });
    }
    return { first, joins };
  }

  // Precedência: OR < AND < NOT < igualdade < relacional < bit < +- < */% < || < unário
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
    let l = this.parseRelational();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '=' || t.v === '==' || t.v === '!=' || t.v === '<>')) {
        this.p++;
        const op = t.v === '==' ? '=' : t.v === '<>' ? '!=' : t.v;
        l = { k: 'cmp', op, l, r: this.parseRelational() };
        continue;
      }
      if (this.isKw('IS')) {
        this.p++;
        const not = this.acceptKw('NOT');
        if (this.acceptKw('DISTINCT')) { this.expectKw('FROM'); l = { k: 'is', not: !not, l, r: this.parseRelational() }; continue; }
        l = { k: 'is', not, l, r: this.parseRelational() };
        continue;
      }
      if (this.isKw('ISNULL')) { this.p++; l = { k: 'is', not: false, l, r: { k: 'lit', v: null } }; continue; }
      if (this.isKw('NOTNULL')) { this.p++; l = { k: 'is', not: true, l, r: { k: 'lit', v: null } }; continue; }
      if (this.isKw('NOT') && this.isKw('NULL', 1)) { this.p += 2; l = { k: 'is', not: true, l, r: { k: 'lit', v: null } }; continue; }
      let not = false;
      if (this.isKw('NOT') && (this.isKw('IN', 1) || this.isKw('LIKE', 1) || this.isKw('BETWEEN', 1) || this.isKw('GLOB', 1))) { this.p++; not = true; }
      if (this.acceptKw('IN')) {
        this.expectOp('(');
        if (this.isKw('SELECT')) {
          const sub = this.parseCompound();
          this.expectOp(')');
          l = { k: 'insub', not, e: l, sub };
          continue;
        }
        const list = [];
        if (!this.isOp(')')) { do list.push(this.parseExpr()); while (this.acceptOp(',')); }
        this.expectOp(')');
        l = { k: 'in', not, e: l, list };
        continue;
      }
      if (this.acceptKw('LIKE')) {
        const r = this.parseRelational();
        let esc = null;
        if (this.acceptKw('ESCAPE')) esc = this.parseRelational();
        l = { k: 'like', not, l, r, esc };
        continue;
      }
      if (this.acceptKw('GLOB')) { l = { k: 'glob', not, l, r: this.parseRelational() }; continue; }
      if (this.acceptKw('BETWEEN')) {
        const lo = this.parseRelational();
        this.expectKw('AND');
        const hi = this.parseRelational();
        l = { k: 'between', not, e: l, lo, hi };
        continue;
      }
      if (not) throw new Error('erro de sintaxe');
      break;
    }
    return l;
  }
  parseRelational() {
    let l = this.parseBit();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && ['<', '<=', '>', '>='].includes(t.v)) { this.p++; l = { k: 'cmp', op: t.v, l, r: this.parseBit() }; }
      else break;
    }
    return l;
  }
  parseBit() {
    let l = this.parseAdd();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && ['&', '|', '<<', '>>'].includes(t.v)) { this.p++; l = { k: 'bit', op: t.v, l, r: this.parseAdd() }; }
      else break;
    }
    return l;
  }
  parseAdd() {
    let l = this.parseMul();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '+' || t.v === '-')) { this.p++; l = { k: 'arith', op: t.v, l, r: this.parseMul() }; }
      else break;
    }
    return l;
  }
  parseMul() {
    let l = this.parseConcat();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && (t.v === '*' || t.v === '/' || t.v === '%')) { this.p++; l = { k: 'arith', op: t.v, l, r: this.parseConcat() }; }
      else break;
    }
    return l;
  }
  parseConcat() {
    let l = this.parseUnary();
    while (this.acceptOp('||')) l = { k: 'concat', l, r: this.parseUnary() };
    return l;
  }
  parseUnary() {
    if (this.acceptOp('-')) return { k: 'neg', e: this.parseUnary() };
    if (this.acceptOp('+')) return { k: 'pos', e: this.parseUnary() };
    if (this.acceptOp('~')) return { k: 'bnot', e: this.parseUnary() };
    let e = this.parsePrimary();
    while (this.acceptKw('COLLATE')) { const c = this.next(); e = { k: 'collate', e, c: String(c.v).toUpperCase() }; }
    return e;
  }
  parsePrimary() {
    const t = this.peek();
    if (t.t === 'num') { this.p++; return { k: 'lit', v: t.v }; }
    if (t.t === 'str') { this.p++; return { k: 'lit', v: t.v }; }
    if (t.t === 'kw') {
      if (t.v === 'NULL') { this.p++; return { k: 'lit', v: null }; }
      if (t.v === 'TRUE') { this.p++; return { k: 'lit', v: 1 }; }
      if (t.v === 'FALSE') { this.p++; return { k: 'lit', v: 0 }; }
      if (t.v === 'CASE') return this.parseCase();
      if (t.v === 'CAST') {
        this.p++; this.expectOp('(');
        const e = this.parseExpr();
        this.expectKw('AS');
        let type = '';
        while (this.peek().t === 'id') type += ' ' + this.next().v;
        if (this.acceptOp('(')) { while (!this.acceptOp(')')) { if (this.peek().t === 'eof') throw new Error('sintaxe'); this.p++; } }
        this.expectOp(')');
        return { k: 'cast', e, type: type.trim().toUpperCase() };
      }
      if (t.v === 'EXISTS') {
        this.p++; this.expectOp('(');
        const sub = this.parseCompound();
        this.expectOp(')');
        return { k: 'exists', sub };
      }
      if (t.v === 'LIKE' || t.v === 'GLOB') {
        // funções like(a,b)
        if (this.isOp('(', 1)) { this.p++; return this.parseFuncCall(t.v); }
      }
      throw new Error('erro de sintaxe perto de ' + t.v);
    }
    if (t.t === 'op' && t.v === '(') {
      this.p++;
      if (this.isKw('SELECT')) {
        const sub = this.parseCompound();
        this.expectOp(')');
        return { k: 'subq', sub };
      }
      const e = this.parseExpr();
      if (this.isOp(',')) {
        const list = [e];
        while (this.acceptOp(',')) list.push(this.parseExpr());
        this.expectOp(')');
        return { k: 'vector', list };
      }
      this.expectOp(')');
      return e;
    }
    if (t.t === 'id') {
      this.p++;
      if (this.isOp('(') && !t.q) return this.parseFuncCall(t.v.toUpperCase());
      if (this.isOp('.')) {
        this.p++;
        const col = this.ident();
        return { k: 'col', table: t.v, name: col };
      }
      return { k: 'col', table: null, name: t.v, dq: !!t.dq };
    }
    throw new Error('erro de sintaxe perto de ' + this.desc());
  }
  parseFuncCall(name) {
    this.expectOp('(');
    let distinct = false, star = false;
    const args = [];
    if (this.acceptOp('*')) star = true;
    else if (!this.isOp(')')) {
      if (this.acceptKw('DISTINCT')) distinct = true; else this.acceptKw('ALL');
      do args.push(this.parseExpr()); while (this.acceptOp(','));
    }
    this.expectOp(')');
    if (star && name !== 'COUNT') throw new Error('uso inválido de *');
    const isAgg = AGG.has(name) && !((name === 'MIN' || name === 'MAX') && args.length > 1);
    if (isAgg) {
      if (name === 'COUNT' && !star && args.length !== 1) throw new Error('número errado de argumentos para count');
      if ((name === 'SUM' || name === 'AVG' || name === 'TOTAL' || name === 'MIN' || name === 'MAX') && args.length !== 1)
        throw new Error('número errado de argumentos para ' + name);
      if (distinct && args.length !== 1) throw new Error('DISTINCT exige um argumento');
      return { k: 'agg', name, args, distinct, star };
    }
    if (distinct) throw new Error('DISTINCT em função não agregada');
    return { k: 'fn', name, args };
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
    if (!whens.length) throw new Error('CASE sem WHEN');
    let els = null;
    if (this.acceptKw('ELSE')) els = this.parseExpr();
    this.expectKw('END');
    return { k: 'case', base, whens, els };
  }
}

// ---------- Funções escalares ----------
function substr(args) {
  const [sv, iv, nv_] = args;
  if (sv === null || iv === null || (args.length === 3 && nv_ === null)) return null;
  const s = Array.from(toText(sv));
  const len = s.length;
  let p1 = toInt(iv);
  let p2, negP2 = false;
  if (args.length === 3) { p2 = toInt(nv_); if (p2 < 0) { p2 = -p2; negP2 = true; } }
  else p2 = Number.MAX_SAFE_INTEGER;
  if (p1 < 0) {
    p1 += len;
    if (p1 < 0) { p2 += p1; if (p2 < 0) p2 = 0; p1 = 0; }
  } else if (p1 > 0) p1--;
  else if (p2 > 0) p2--;
  if (negP2) { p1 -= p2; if (p1 < 0) { p2 += p1; p1 = 0; } }
  return s.slice(p1, p1 + p2).join('');
}

function callFn(name, a) {
  const argc = (n, m = n) => { if (a.length < n || a.length > m) throw new Error('número errado de argumentos para ' + name); };
  switch (name) {
    case 'COALESCE':
      if (a.length < 2) throw new Error('número errado de argumentos para coalesce');
      for (const v of a) if (v !== null) return v;
      return null;
    case 'IFNULL': argc(2); return a[0] !== null ? a[0] : a[1];
    case 'NULLIF': argc(2); { const c = cmpSql(a[0], a[1]); return c === 0 ? null : a[0]; }
    case 'ABS': {
      argc(1);
      const v = a[0];
      if (v === null) return null;
      if (typeof v === 'number') return Math.abs(v);
      if (v instanceof R) return new R(Math.abs(v.v));
      return new R(Math.abs(nv(textToNum(v))));
    }
    case 'LENGTH': {
      argc(1);
      const v = a[0];
      if (v === null) return null;
      return Array.from(toText(v)).length;
    }
    case 'UPPER': argc(1); return a[0] === null ? null : toText(a[0]).replace(/[a-z]/g, (c) => c.toUpperCase());
    case 'LOWER': argc(1); return a[0] === null ? null : toText(a[0]).replace(/[A-Z]/g, (c) => c.toLowerCase());
    case 'SUBSTR': case 'SUBSTRING': argc(2, 3); return substr(a);
    case 'MIN': case 'MAX': {
      if (a.length < 2) throw new Error('número errado de argumentos');
      let best = a[0];
      for (const v of a) {
        if (v === null) return null;
        const c = cmpTotal(v, best);
        if (name === 'MIN' ? c < 0 : c > 0) best = v;
      }
      return best;
    }
    case 'TYPEOF': argc(1); { const v = a[0]; return v === null ? 'null' : typeof v === 'number' ? 'integer' : v instanceof R ? 'real' : 'text'; }
    case 'TRIM': case 'LTRIM': case 'RTRIM': {
      argc(1, 2);
      if (a[0] === null || (a.length > 1 && a[1] === null)) return null;
      const s = toText(a[0]);
      const chars = new Set(Array.from(a.length > 1 ? toText(a[1]) : ' '));
      const arr = Array.from(s);
      let i = 0, j = arr.length;
      if (name !== 'RTRIM') while (i < j && chars.has(arr[i])) i++;
      if (name !== 'LTRIM') while (j > i && chars.has(arr[j - 1])) j--;
      return arr.slice(i, j).join('');
    }
    case 'REPLACE': {
      argc(3);
      if (a.some((v) => v === null)) return null;
      const s = toText(a[0]), f = toText(a[1]), r = toText(a[2]);
      if (f === '') return s;
      return s.split(f).join(r);
    }
    case 'INSTR': {
      argc(2);
      if (a[0] === null || a[1] === null) return null;
      const s = toText(a[0]), f = toText(a[1]);
      const idx = s.indexOf(f);
      return idx < 0 ? 0 : Array.from(s.slice(0, idx)).length + 1;
    }
    case 'ROUND': {
      argc(1, 2);
      if (a[0] === null) return null;
      let d = a.length > 1 ? (a[1] === null ? null : toInt(a[1])) : 0;
      if (d === null) return null;
      if (d < 0) d = 0;
      const x = nv(toNumeric(a[0]));
      const f = Math.pow(10, d);
      const r = Math.round(Math.abs(x) * f) / f;
      return new R(x < 0 ? -r : r);
    }
    case 'SIGN': {
      argc(1);
      if (a[0] === null) return null;
      const x = nv(toNumeric(a[0]));
      return x > 0 ? 1 : x < 0 ? -1 : 0;
    }
    case 'LIKE': argc(2); if (a[0] === null || a[1] === null) return null; return likeMatch(toText(a[0]), toText(a[1])) ? 1 : 0;
    case 'IIF': argc(3); return truth(a[0]) ? a[1] : a[2];
    default: throw new Error('função desconhecida: ' + name);
  }
}

function castTo(v, type) {
  if (v === null) return null;
  if (/INT/.test(type)) {
    if (typeof v === 'string') { const n = textToNum(v); return typeof n === 'number' ? n : Math.trunc(n.v); }
    return Math.trunc(nv(v));
  }
  if (/CHAR|CLOB|TEXT/.test(type)) return toText(v);
  if (/REAL|FLOA|DOUB/.test(type)) return new R(nv(toNumeric(v)));
  if (type === '' || /BLOB/.test(type)) return v;
  // NUMERIC
  if (typeof v === 'string') {
    const n = textToNum(v);
    if (n instanceof R && Number.isInteger(n.v) && Math.abs(n.v) < 9e15) return n.v;
    return n;
  }
  return v;
}

// ---------- Execução ----------
function lcEq(a, b) { return a.toLowerCase() === b.toLowerCase(); }

function findTable(tables, name) {
  if (Object.prototype.hasOwnProperty.call(tables, name)) return tables[name];
  for (const k of Object.keys(tables)) if (lcEq(k, name)) return tables[k];
  throw new Error('tabela inexistente: ' + name);
}

function hasAgg(e) {
  if (!e || typeof e !== 'object') return false;
  if (e.k === 'agg') return true;
  if (e.k === 'subq' || e.k === 'exists' || e.k === 'insub' && false) return false;
  for (const key of Object.keys(e)) {
    if (key === 'sub') continue;
    const v = e[key];
    if (Array.isArray(v)) { for (const x of v) if (Array.isArray(x) ? x.some(hasAgg) : hasAgg(x)) return true; }
    else if (v && typeof v === 'object' && v.k) { if (hasAgg(v)) return true; }
  }
  return false;
}

class Engine {
  constructor(tables) { this.tables = tables; }

  // Executa um SELECT composto; devolve { names, rows }
  runCompound(stmt, outer) {
    const single = stmt.parts.length === 1;
    if (single) {
      return this.runCore(stmt.parts[0], outer, stmt.orderBy, stmt.limit, stmt.offset);
    }
    const results = stmt.parts.map((p) => this.runCore(p, outer, null, null, null));
    const ncol = results[0].names.length;
    for (const r of results) if (r.names.length !== ncol) throw new Error('SELECTs do UNION têm números diferentes de colunas');
    let rows = results[0].rows;
    let sortedSet = false;
    for (let i = 0; i < stmt.ops.length; i++) {
      const op = stmt.ops[i];
      const right = results[i + 1].rows;
      if (op === 'UNION ALL') { rows = rows.concat(right); sortedSet = false; continue; }
      const dedupSorted = (arr) => {
        const seen = new Map();
        for (const r of arr) { const k = rowKey(r); if (!seen.has(k)) seen.set(k, r); }
        return [...seen.values()].sort(cmpRows);
      };
      if (op === 'UNION') rows = dedupSorted(rows.concat(right));
      else if (op === 'EXCEPT') { const rk = new Set(right.map(rowKey)); rows = dedupSorted(rows.filter((r) => !rk.has(rowKey(r)))); }
      else if (op === 'INTERSECT') { const rk = new Set(right.map(rowKey)); rows = dedupSorted(rows.filter((r) => rk.has(rowKey(r)))); }
      sortedSet = true;
    }
    const names = results[0].names;
    if (stmt.orderBy) {
      const terms = stmt.orderBy.map((o) => {
        let idx = -1;
        const e = o.e;
        if (e.k === 'lit' && typeof e.v === 'number') {
          idx = e.v - 1;
          if (idx < 0 || idx >= ncol) throw new Error('termo de ORDER BY fora do intervalo');
        } else if (e.k === 'col' && !e.table) {
          idx = names.findIndex((n) => n !== null && lcEq(n, e.name));
        } else if (e.k === 'col' && e.table) {
          const first = stmt.parts[0];
          idx = first.items.findIndex((it) => it.e && it.e.k === 'col' && lcEq(it.e.name, e.name) && it.e.table && lcEq(it.e.table, e.table));
          if (idx < 0) idx = names.findIndex((n) => n !== null && lcEq(n, e.name));
        }
        if (idx < 0) {
          const s = JSON.stringify(e);
          idx = stmt.parts[0].items.findIndex((it) => it.e && JSON.stringify(it.e) === s);
        }
        if (idx < 0) throw new Error('termo de ORDER BY não corresponde a nenhuma coluna do resultado');
        return { idx, desc: o.desc, nulls: o.nulls };
      });
      rows = stableSort(rows, (a, b) => {
        for (const t of terms) {
          const c = orderCmp(a[t.idx], b[t.idx], t.desc, t.nulls);
          if (c) return c;
        }
        return 0;
      });
    }
    rows = this.applyLimit(rows, stmt.limit, stmt.offset, outer);
    void sortedSet;
    return { names, rows };
  }

  evalConst(e, outer) {
    const ctx = { scope: null, outer };
    return this.eval(this.resolveExpr(e, { cols: [], outer, aliases: null, allowAgg: false }), { row: [], outer });
    void ctx;
  }

  applyLimit(rows, limit, offset, outer) {
    if (limit === null) return rows;
    let lim = this.evalConst(limit, outer);
    let off = offset ? this.evalConst(offset, outer) : 0;
    const toLim = (v) => {
      if (v === null) return 0; // SQLite: LIMIT NULL -> erro de tipo? tratamos como 0
      const n = toNumeric(v);
      if (typeof n !== 'number') { if (Number.isInteger(n.v)) return n.v; throw new Error('tipo de dado incompatível'); }
      if (typeof v === 'string' && !/^\s*[+-]?\d+\s*$/.test(v)) throw new Error('tipo de dado incompatível');
      return n;
    };
    lim = toLim(lim); off = toLim(off);
    if (off < 0) off = 0;
    if (lim < 0) return rows.slice(off);
    return rows.slice(off, off + lim);
  }

  // Constrói as fontes do FROM. Retorna { cols: [{table, name}], rows: [[...]] }
  buildFrom(from, outer) {
    if (!from) return { cols: [], rows: [[]], tablesInfo: [] };
    const load = (ref) => {
      if (ref.sub) {
        const r = this.runCompound(ref.sub, outer);
        const alias = ref.alias || '(subquery)';
        return { alias, columns: r.names.map((n, i) => n ?? 'column' + (i + 1)), rows: r.rows };
      }
      const t = findTable(this.tables, ref.name);
      return { alias: ref.alias || ref.name, columns: t.columns, rows: t.rows.map((r) => r.map(fromJS)) };
    };
    const firstT = load(from.first);
    let cols = firstT.columns.map((c) => ({ table: firstT.alias, name: c }));
    let rows = firstT.rows.map((r) => r.slice());
    const seenAliases = [firstT.alias];
    for (const j of from.joins) {
      const t = load(j.ref);
      if (seenAliases.some((a) => lcEq(a, t.alias))) throw new Error('nome de tabela ambíguo: ' + t.alias);
      seenAliases.push(t.alias);
      const usingSet = (j.using || []).map((u) => u.toLowerCase());
      const newCols = cols.concat(t.columns.map((c) => ({ table: t.alias, name: c, hidden: usingSet.includes(c.toLowerCase()) })));
      let cond = null;
      if (j.on) {
        cond = this.resolveExpr(j.on, { cols: newCols, outer, aliases: null, allowAgg: false });
      } else if (j.using) {
        // USING: igualdade nas colunas
        let acc = null;
        for (const u of j.using) {
          const li = cols.findIndex((c) => lcEq(c.name, u));
          const ri = t.columns.findIndex((c) => lcEq(c, u));
          if (li < 0 || ri < 0) throw new Error('coluna inexistente em USING: ' + u);
          const eq = { k: 'cmp', op: '=', l: { k: 'ref', idx: li }, r: { k: 'ref', idx: cols.length + ri } };
          acc = acc ? { k: 'and', l: acc, r: eq } : eq;
        }
        cond = acc;
      }
      const out = [];
      const nullPad = t.columns.map(() => null);
      for (const lr of rows) {
        let matched = false;
        for (const rr of t.rows) {
          const combined = lr.concat(rr);
          if (cond) {
            const v = this.eval(cond, { row: combined, outer });
            if (truth(v) !== true) continue;
          }
          matched = true;
          out.push(combined);
        }
        if (!matched && j.kind === 'left') out.push(lr.concat(nullPad));
      }
      cols = newCols;
      rows = out;
    }
    return { cols, rows };
  }

  // Resolução de nomes: transforma 'col' em 'ref' (índice) ou 'oref' (escopo externo)
  resolveExpr(e, sc) {
    const self = this;
    function lookup(node, scope) {
      const matches = [];
      for (let i = 0; i < scope.cols.length; i++) {
        const c = scope.cols[i];
        if (!lcEq(c.name, node.name)) continue;
        if (node.table && !lcEq(c.table, node.table)) continue;
        matches.push(i);
      }
      if (node.table && !scope.cols.some((c) => lcEq(c.table, node.table)) && matches.length === 0) return { missingTable: true };
      if (matches.length > 1) {
        throw new Error('nome de coluna ambíguo: ' + node.name);
      }
      return matches.length ? { idx: matches[0] } : null;
    }
    function rec(node, allowAgg, inAgg) {
      if (!node || typeof node !== 'object') return node;
      switch (node.k) {
        case 'col': {
          const m = lookup(node, sc);
          if (m && m.idx !== undefined) return { k: 'ref', idx: m.idx };
          if (!node.table && sc.aliases) {
            const a = sc.aliases.find((x) => x.alias && lcEq(x.alias, node.name));
            if (a) {
              if (a.resolving) throw new Error('referência circular a alias');
              a.resolving = true;
              try { return rec(a.e, allowAgg, inAgg); } finally { a.resolving = false; }
            }
          }
          // escopo externo
          let o = sc.outer, depth = 0;
          while (o) {
            const mm = lookup(node, o.scope);
            if (mm && mm.idx !== undefined) return { k: 'oref', depth, idx: mm.idx };
            o = o.outer; depth++;
          }
          if (node.dq && !node.table) return { k: 'lit', v: node.name };
          throw new Error('coluna inexistente: ' + (node.table ? node.table + '.' : '') + node.name);
        }
        case 'agg': {
          if (!allowAgg) throw new Error('uso indevido da função agregada ' + node.name);
          if (inAgg) throw new Error('uso indevido da função agregada ' + node.name);
          return { ...node, args: node.args.map((a) => rec(a, allowAgg, true)) };
        }
        case 'subq': case 'exists':
          return { ...node, scope: sc };
        case 'insub':
          return { ...node, e: rec(node.e, allowAgg, inAgg), scope: sc };
        case 'ref': case 'lit': case 'oref':
          return node;
        default: {
          const out = { ...node };
          for (const key of Object.keys(node)) {
            const v = node[key];
            if (key === 'k') continue;
            if (Array.isArray(v)) out[key] = v.map((x) => (Array.isArray(x) ? x.map((y) => rec(y, allowAgg, inAgg)) : rec(x, allowAgg, inAgg)));
            else if (v && typeof v === 'object' && v.k) out[key] = rec(v, allowAgg, inAgg);
          }
          return out;
        }
      }
    }
    void self;
    return rec(e, sc.allowAgg, false);
  }

  runSub(node, env, sub) {
    const outer = { scope: node.scope, env, outer: node.scope.outer };
    return this.runCompound(sub, outer);
  }

  eval(e, env) {
    switch (e.k) {
      case 'lit': return e.v;
      case 'ref': return env.row[e.idx];
      case 'oref': {
        let o = env.outer;
        for (let i = 0; i < e.depth; i++) o = o.outer;
        return o.env.row[e.idx];
      }
      case 'agg': return this.evalAgg(e, env);
      case 'neg': {
        const v = this.eval(e.e, env);
        if (v === null) return null;
        const n = toNumeric(v);
        return typeof n === 'number' ? (n === 0 ? 0 : -n) : new R(-n.v);
      }
      case 'pos': return this.eval(e.e, env);
      case 'bnot': { const v = toInt(this.eval(e.e, env)); return v === null ? null : ~v; }
      case 'collate': return this.eval(e.e, env);
      case 'arith': return arith(e.op, this.eval(e.l, env), this.eval(e.r, env));
      case 'bit': {
        const a = toInt(this.eval(e.l, env)), b = toInt(this.eval(e.r, env));
        if (a === null || b === null) return null;
        switch (e.op) {
          case '&': return Number(BigInt.asIntN(64, BigInt(a) & BigInt(b)));
          case '|': return Number(BigInt.asIntN(64, BigInt(a) | BigInt(b)));
          case '<<': return Number(BigInt.asIntN(64, b >= 64 ? 0n : b < 0 ? BigInt(a) >> BigInt(-b) : BigInt(a) << BigInt(b)));
          case '>>': return Number(BigInt.asIntN(64, b < 0 ? BigInt(a) << BigInt(-b) : BigInt(a) >> BigInt(Math.min(b, 64))));
        }
        return null;
      }
      case 'concat': {
        const a = this.eval(e.l, env), b = this.eval(e.r, env);
        if (a === null || b === null) return null;
        return toText(a) + toText(b);
      }
      case 'cmp': {
        const c = cmpSql(this.eval(e.l, env), this.eval(e.r, env));
        if (c === null) return null;
        switch (e.op) {
          case '=': return c === 0 ? 1 : 0;
          case '!=': return c !== 0 ? 1 : 0;
          case '<': return c < 0 ? 1 : 0;
          case '<=': return c <= 0 ? 1 : 0;
          case '>': return c > 0 ? 1 : 0;
          case '>=': return c >= 0 ? 1 : 0;
        }
        return null;
      }
      case 'is': {
        const c = cmpTotal(this.eval(e.l, env), this.eval(e.r, env));
        return (c === 0) !== e.not ? 1 : 0;
      }
      case 'and': {
        const a = truth(this.eval(e.l, env));
        if (a === false) return 0;
        const b = truth(this.eval(e.r, env));
        if (b === false) return 0;
        if (a === null || b === null) return null;
        return 1;
      }
      case 'or': {
        const a = truth(this.eval(e.l, env));
        if (a === true) return 1;
        const b = truth(this.eval(e.r, env));
        if (b === true) return 1;
        if (a === null || b === null) return null;
        return 0;
      }
      case 'not': { const a = truth(this.eval(e.e, env)); return a === null ? null : a ? 0 : 1; }
      case 'in': {
        const x = this.eval(e.e, env);
        if (e.list.length === 0) return e.not ? 1 : 0;
        if (x === null) return null;
        let sawNull = false;
        for (const it of e.list) {
          const v = this.eval(it, env);
          if (v === null) { sawNull = true; continue; }
          if (cmpTotal(x, v) === 0) return e.not ? 0 : 1;
        }
        if (sawNull) return null;
        return e.not ? 1 : 0;
      }
      case 'insub': {
        const x = this.eval(e.e, env);
        const r = this.runSub(e, env, e.sub);
        if (r.names.length !== 1) throw new Error('subconsulta deve devolver uma coluna');
        if (r.rows.length === 0) return e.not ? 1 : 0;
        if (x === null) return null;
        let sawNull = false;
        for (const [v] of r.rows) {
          if (v === null) { sawNull = true; continue; }
          if (cmpTotal(x, v) === 0) return e.not ? 0 : 1;
        }
        if (sawNull) return null;
        return e.not ? 1 : 0;
      }
      case 'subq': {
        const r = this.runSub(e, env, e.sub);
        return r.rows.length ? r.rows[0][0] : null;
      }
      case 'exists': {
        const r = this.runSub(e, env, e.sub);
        return r.rows.length ? 1 : 0;
      }
      case 'like': {
        const a = this.eval(e.l, env), p = this.eval(e.r, env);
        if (a === null || p === null) return null;
        const m = likeMatch(toText(p), toText(a));
        return m !== e.not ? 1 : 0;
      }
      case 'glob': {
        const a = this.eval(e.l, env), p = this.eval(e.r, env);
        if (a === null || p === null) return null;
        const re = new RegExp('^' + toText(p).replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 's');
        return re.test(toText(a)) !== e.not ? 1 : 0;
      }
      case 'between': {
        const x = this.eval(e.e, env);
        const lo = this.eval(e.lo, env), hi = this.eval(e.hi, env);
        const c1 = cmpSql(x, lo), c2 = cmpSql(x, hi);
        const a = c1 === null ? null : c1 >= 0;
        const b = c2 === null ? null : c2 <= 0;
        let r;
        if (a === false || b === false) r = false;
        else if (a === null || b === null) r = null;
        else r = true;
        if (r === null) return null;
        return r !== e.not ? 1 : 0;
      }
      case 'case': {
        if (e.base) {
          const b = this.eval(e.base, env);
          for (const [w, t] of e.whens) {
            const v = this.eval(w, env);
            if (cmpSql(b, v) === 0) return this.eval(t, env);
          }
        } else {
          for (const [w, t] of e.whens) if (truth(this.eval(w, env)) === true) return this.eval(t, env);
        }
        return e.els ? this.eval(e.els, env) : null;
      }
      case 'cast': return castTo(this.eval(e.e, env), e.type);
      case 'fn': {
        if (e.name === 'COALESCE' || e.name === 'IFNULL') {
          if (e.name === 'IFNULL' && e.args.length !== 2) throw new Error('número errado de argumentos para ifnull');
          if (e.name === 'COALESCE' && e.args.length < 2) throw new Error('número errado de argumentos para coalesce');
          for (const a of e.args) { const v = this.eval(a, env); if (v !== null) return v; }
          return null;
        }
        if (e.name === 'IIF') {
          if (e.args.length !== 3) throw new Error('número errado de argumentos para iif');
          return truth(this.eval(e.args[0], env)) ? this.eval(e.args[1], env) : this.eval(e.args[2], env);
        }
        return callFn(e.name, e.args.map((a) => this.eval(a, env)));
      }
      case 'vector': throw new Error('valor de linha usado indevidamente');
      default: throw new Error('nó desconhecido ' + e.k);
    }
  }

  evalAgg(e, env) {
    const g = env.group;
    if (!g) throw new Error('uso indevido de agregação');
    if (g.cache.has(e)) return g.cache.get(e);
    let vals;
    if (e.star) vals = null;
    else {
      vals = [];
      for (const row of g.rows) {
        const v = this.eval(e.args[0], { row, outer: env.outer });
        if (v !== null) vals.push(v);
      }
      if (e.distinct) {
        const seen = new Set();
        vals = vals.filter((v) => { const k = keyOf(v); if (seen.has(k)) return false; seen.add(k); return true; });
      }
    }
    let res;
    switch (e.name) {
      case 'COUNT': res = e.star ? g.rows.length : vals.length; break;
      case 'SUM': case 'TOTAL': case 'AVG': {
        if (!vals.length) { res = e.name === 'TOTAL' ? new R(0) : null; break; }
        let isInt = true, iSum = 0, rSum = 0, rErr = 0;
        const kbn = (r) => {
          const t = rSum + r;
          if (Math.abs(rSum) > Math.abs(r)) rErr += (rSum - t) + r; else rErr += (r - t) + rSum;
          rSum = t;
        };
        for (const v of vals) {
          const n = typeof v === 'string' ? textToNumForSum(v) : v;
          if (isInt && typeof n === 'number') { iSum += n; continue; }
          if (isInt) { isInt = false; rSum = iSum; rErr = 0; }
          kbn(nv(n));
        }
        const s = isInt ? iSum : rSum + rErr;
        if (e.name === 'AVG') res = real(s / vals.length);
        else if (e.name === 'TOTAL' || !isInt) res = real(s);
        else {
          if (!Number.isSafeInteger(s) && Math.abs(s) >= 2 ** 63) throw new Error('integer overflow');
          res = s;
        }
        break;
      }
      case 'MIN': case 'MAX': {
        if (!vals.length) { res = null; break; }
        let best = vals[0];
        for (const v of vals) {
          const c = cmpTotal(v, best);
          if (e.name === 'MIN' ? c < 0 : c > 0) best = v;
        }
        res = best;
        break;
      }
      case 'GROUP_CONCAT': {
        if (!vals.length) { res = null; break; }
        let sep = ',';
        if (e.args.length > 1) { const sv = this.eval(e.args[1], { row: g.rows[0] || [], outer: env.outer }); sep = sv === null ? '' : toText(sv); }
        res = vals.map(toText).join(sep);
        break;
      }
      default: throw new Error('agregação desconhecida');
    }
    g.cache.set(e, res);
    return res;
  }

  runCore(core, outer, orderBy, limit, offset) {
    const src = this.buildFrom(core.from, outer);
    const cols = src.cols;
    // Expande itens
    const items = [];
    for (const it of core.items) {
      if (it.star) {
        if (it.table) {
          if (!cols.some((c) => lcEq(c.table, it.table))) throw new Error('tabela inexistente: ' + it.table);
          cols.forEach((c, i) => { if (lcEq(c.table, it.table)) items.push({ e: { k: 'ref', idx: i }, name: c.name, alias: null }); });
        } else {
          if (!core.from) throw new Error('nenhuma tabela especificada');
          cols.forEach((c, i) => { if (!c.hidden) items.push({ e: { k: 'ref', idx: i }, name: c.name, alias: null }); });
        }
      } else {
        items.push({ e: it.e, name: it.alias ?? (it.e.k === 'col' ? it.e.name : null), alias: it.alias, raw: it.e });
      }
    }
    const aggQuery = !!core.groupBy || !!core.having || core.items.some((it) => it.e && hasAgg(it.e)) ||
      (orderBy || []).some((o) => hasAgg(o.e));
    const aliasList = items.map((it) => ({ alias: it.alias, e: it.raw ?? it.e }));
    const scBase = { cols, outer, aliases: aliasList };

    const selExprs = items.map((it) => this.resolveExpr(it.e, { ...scBase, aliases: null, allowAgg: aggQuery }));
    const where = core.where ? this.resolveExpr(core.where, { ...scBase, allowAgg: false }) : null;

    let filtered = src.rows;
    if (where) filtered = filtered.filter((row) => truth(this.eval(where, { row, outer })) === true);

    // Termos de ORDER BY
    const orderTerms = (orderBy || []).map((o) => {
      const e = o.e;
      if (e.k === 'lit' && typeof e.v === 'number') {
        if (e.v < 1 || e.v > items.length) throw new Error('termo de ORDER BY fora do intervalo');
        return { idx: e.v - 1, desc: o.desc, nulls: o.nulls };
      }
      if (e.k === 'col' && !e.table) {
        const ai = items.findIndex((it) => it.alias && lcEq(it.alias, e.name));
        if (ai >= 0) return { idx: ai, desc: o.desc, nulls: o.nulls };
      }
      return { expr: this.resolveExpr(e, { ...scBase, allowAgg: aggQuery }), desc: o.desc, nulls: o.nulls };
    });

    let outRows = []; // { vals, env }
    if (aggQuery) {
      const groupBy = (core.groupBy || []).map((g) => {
        if (g.k === 'lit' && typeof g.v === 'number') {
          if (g.v < 1 || g.v > items.length) throw new Error('termo de GROUP BY fora do intervalo');
          const ex = selExprs[g.v - 1];
          if (hasAgg(ex)) throw new Error('agregação no GROUP BY');
          return ex;
        }
        return this.resolveExpr(g, { ...scBase, allowAgg: false });
      });
      const having = core.having ? this.resolveExpr(core.having, { ...scBase, allowAgg: true }) : null;
      let groups;
      if (groupBy.length) {
        const map = new Map();
        for (const row of filtered) {
          const kv = groupBy.map((g) => this.eval(g, { row, outer }));
          const k = rowKey(kv);
          let g = map.get(k);
          if (!g) { g = { key: kv, rows: [] }; map.set(k, g); }
          g.rows.push(row);
        }
        groups = [...map.values()];
        groups = stableSort(groups, (a, b) => cmpRows(a.key, b.key));
      } else {
        groups = [{ key: [], rows: filtered }];
      }
      // Linha representativa para colunas "nuas"
      const minmax = [];
      const collectMM = (e) => {
        if (!e || typeof e !== 'object') return;
        if (e.k === 'agg' && (e.name === 'MIN' || e.name === 'MAX')) minmax.push(e);
        for (const v of Object.values(e)) {
          if (Array.isArray(v)) v.forEach((x) => (Array.isArray(x) ? x.forEach(collectMM) : collectMM(x)));
          else if (v && typeof v === 'object' && v.k) collectMM(v);
        }
      };
      selExprs.forEach(collectMM);
      for (const g of groups) {
        let rep;
        if (g.rows.length === 0) rep = cols.map(() => null);
        else if (minmax.length === 1) {
          const mm = minmax[0];
          rep = g.rows[g.rows.length - 1];
          let best = null;
          for (const row of g.rows) {
            const v = this.eval(mm.args[0], { row, outer });
            if (v === null) continue;
            if (best === null || (mm.name === 'MIN' ? cmpTotal(v, best) < 0 : cmpTotal(v, best) > 0)) { best = v; rep = row; }
          }
        } else rep = g.rows[g.rows.length - 1];
        const env = { row: rep, group: { rows: g.rows, cache: new Map() }, outer };
        if (having && truth(this.eval(having, env)) !== true) continue;
        outRows.push({ vals: selExprs.map((e) => this.eval(e, env)), env });
      }
    } else {
      for (const row of filtered) {
        const env = { row, outer };
        outRows.push({ vals: selExprs.map((e) => this.eval(e, env)), env });
      }
    }

    if (core.distinct) {
      const seen = new Set();
      outRows = outRows.filter((r) => { const k = rowKey(r.vals); if (seen.has(k)) return false; seen.add(k); return true; });
    }

    if (orderTerms.length) {
      const keyed = outRows.map((r) => ({ r, keys: orderTerms.map((t) => (t.expr ? this.eval(t.expr, r.env) : r.vals[t.idx])) }));
      const sorted = stableSort(keyed, (a, b) => {
        for (let i = 0; i < orderTerms.length; i++) {
          const c = orderCmp(a.keys[i], b.keys[i], orderTerms[i].desc, orderTerms[i].nulls);
          if (c) return c;
        }
        return 0;
      });
      outRows = sorted.map((x) => x.r);
    }
    let rows = outRows.map((r) => r.vals);
    rows = this.applyLimit(rows, limit, offset, outer);
    return { names: items.map((it) => it.name), rows };
  }
}

function textToNumForSum(s) {
  // sqlite3_value_numeric_type: só converte se o texto inteiro for numérico
  const t = s.trim();
  if (/^[+-]?\d+$/.test(t)) return Number(t);
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return new R(Number(t));
  return new R(nv(textToNum(s)));
}

function orderCmp(a, b, desc, nulls) {
  if (nulls && (a === null) !== (b === null)) {
    const first = nulls === 'FIRST';
    return a === null ? (first ? -1 : 1) : (first ? 1 : -1);
  }
  const c = cmpTotal(a, b);
  return desc ? -c : c;
}

function cmpRows(a, b) {
  for (let i = 0; i < a.length; i++) {
    const c = cmpTotal(a[i], b[i]);
    if (c) return c;
  }
  return 0;
}

function stableSort(arr, cmp) {
  return arr.map((v, i) => [v, i]).sort((x, y) => cmp(x[0], y[0]) || x[1] - y[1]).map((x) => x[0]);
}

export function query(tables, sql) {
  if (typeof sql !== 'string') throw new Error('SQL inválido');
  const stmt = new Parser(sql).parseStatement();
  const eng = new Engine(tables || {});
  const res = eng.runCompound(stmt, null);
  return res.rows.map((r) => r.map(toJS));
}
