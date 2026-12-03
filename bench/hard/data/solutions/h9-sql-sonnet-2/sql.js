// Mini motor SQL com semântica do SQLite. Inteiros = BigInt, reais = number.
const MAXI = 9223372036854775807n, MINI = -9223372036854775808n;
const err = (m) => { throw new Error(m); };

// ---------- tokenizer ----------
function tokenize(sql) {
  const t = []; let i = 0; const n = sql.length;
  while (i < n) {
    const c = sql[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && sql[i + 1] === '-') { while (i < n && sql[i] !== '\n') i++; continue; }
    if (c === '/' && sql[i + 1] === '*') { const j = sql.indexOf('*/', i + 2); i = j < 0 ? n : j + 2; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(sql[i + 1] || ''))) {
      const m = /^(0[xX][0-9a-fA-F]+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)/.exec(sql.slice(i));
      const s = m[0]; i += s.length;
      if (/^0[xX]/.test(s)) t.push({ t: 'num', v: BigInt.asIntN(64, BigInt(s)) });
      else if (/^\d+$/.test(s)) { const b = BigInt(s); t.push({ t: 'num', v: b > MAXI ? Number(s) : b }); }
      else t.push({ t: 'num', v: Number(s) });
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < n && /[A-Za-z0-9_$]/.test(sql[j])) j++;
      t.push({ t: 'id', v: sql.slice(i, j), u: sql.slice(i, j).toUpperCase() }); i = j; continue;
    }
    if (c === "'") {
      let j = i + 1, s = '';
      for (;;) {
        if (j >= n) err('string não terminada');
        if (sql[j] === "'") { if (sql[j + 1] === "'") { s += "'"; j += 2; continue; } break; }
        s += sql[j++];
      }
      t.push({ t: 'str', v: s }); i = j + 1; continue;
    }
    if (c === '"' || c === '`' || c === '[') {
      const close = c === '[' ? ']' : c; let j = i + 1, s = '';
      for (;;) {
        if (j >= n) err('identificador não terminado');
        if (sql[j] === close) { if (close !== ']' && sql[j + 1] === close) { s += close; j += 2; continue; } break; }
        s += sql[j++];
      }
      t.push({ t: 'id', v: s, u: null, q: true }); i = j + 1; continue;
    }
    const two = sql.slice(i, i + 2);
    if (['<=', '>=', '<>', '!=', '==', '||', '<<', '>>'].includes(two)) { t.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/%<>=(),.&|~;'.includes(c)) { t.push({ t: 'op', v: c }); i++; continue; }
    err('caractere inesperado ' + c);
  }
  return t;
}

const RESERVED = new Set(['SELECT', 'FROM', 'WHERE', 'GROUP', 'ORDER', 'LIMIT', 'OFFSET', 'JOIN', 'INNER', 'LEFT', 'OUTER', 'CROSS', 'ON', 'UNION', 'INTERSECT', 'EXCEPT', 'HAVING', 'AS', 'AND', 'OR', 'NOT', 'IN', 'IS', 'LIKE', 'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'NULL', 'DISTINCT', 'ALL', 'BY', 'NATURAL', 'USING', 'ISNULL', 'NOTNULL', 'ASC', 'DESC']);
const AGG = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'TOTAL', 'GROUP_CONCAT']);

// ---------- parser ----------
function parse(sql) {
  const tk = tokenize(sql); let p = 0;
  const peek = (k = 0) => tk[p + k];
  const isKw = (w, k = 0) => { const x = tk[p + k]; return x && x.t === 'id' && !x.q && x.u === w; };
  const isOp = (o, k = 0) => { const x = tk[p + k]; return x && x.t === 'op' && x.v === o; };
  const eatKw = (w) => isKw(w) ? (p++, true) : false;
  const eatOp = (o) => isOp(o) ? (p++, true) : false;
  const expKw = (w) => { if (!eatKw(w)) err('esperado ' + w); };
  const expOp = (o) => { if (!eatOp(o)) err('esperado ' + o); };
  const ident = () => { const x = peek(); if (!x || x.t !== 'id' || (!x.q && RESERVED.has(x.u))) err('identificador esperado'); p++; return x.v; };

  function parseStmt() {
    const cores = [parseCore()], ops = [];
    for (;;) {
      if (eatKw('UNION')) ops.push(eatKw('ALL') ? 'UNION ALL' : 'UNION');
      else if (eatKw('INTERSECT')) ops.push('INTERSECT');
      else if (eatKw('EXCEPT')) ops.push('EXCEPT');
      else break;
      cores.push(parseCore());
    }
    let orderBy = [], limit = null, offset = null;
    if (eatKw('ORDER')) {
      expKw('BY');
      do {
        const e = parseExpr(); let desc = false;
        if (eatKw('DESC')) desc = true; else eatKw('ASC');
        orderBy.push({ e, desc });
      } while (eatOp(','));
    }
    if (eatKw('LIMIT')) {
      limit = parseExpr();
      if (eatKw('OFFSET')) offset = parseExpr();
      else if (eatOp(',')) { offset = limit; limit = parseExpr(); }
    }
    return { cores, ops, orderBy, limit, offset };
  }

  function parseCore() {
    expKw('SELECT');
    let distinct = false;
    if (eatKw('DISTINCT')) distinct = true; else eatKw('ALL');
    const items = [];
    do {
      if (isOp('*')) { p++; items.push({ star: true }); continue; }
      if (peek() && peek().t === 'id' && isOp('.', 1) && isOp('*', 2)) { const t = ident(); p += 2; items.push({ star: true, table: t }); continue; }
      const e = parseExpr(); let alias = null;
      if (eatKw('AS')) { const x = peek(); if (!x || (x.t !== 'id' && x.t !== 'str')) err('alias esperado'); p++; alias = x.v; }
      else if (peek() && peek().t === 'id' && (peek().q || !RESERVED.has(peek().u))) alias = ident();
      items.push({ e, alias });
    } while (eatOp(','));
    const core = { distinct, items, from: [], where: null, groupBy: [], having: null };
    if (eatKw('FROM')) {
      core.from.push({ ...parseTableRef(), kind: 'first' });
      for (;;) {
        if (eatOp(',')) { core.from.push({ ...parseTableRef(), kind: 'cross' }); continue; }
        let kind = null;
        if (isKw('JOIN')) { p++; kind = 'inner'; }
        else if (isKw('INNER') && isKw('JOIN', 1)) { p += 2; kind = 'inner'; }
        else if (isKw('CROSS') && isKw('JOIN', 1)) { p += 2; kind = 'inner'; }
        else if (isKw('LEFT')) { p++; eatKw('OUTER'); expKw('JOIN'); kind = 'left'; }
        if (!kind) break;
        const ref = parseTableRef(); let on = null;
        if (eatKw('ON')) on = parseExpr();
        core.from.push({ ...ref, kind, on });
      }
    }
    if (eatKw('WHERE')) core.where = parseExpr();
    if (eatKw('GROUP')) { expKw('BY'); do core.groupBy.push(parseExpr()); while (eatOp(',')); }
    if (eatKw('HAVING')) core.having = parseExpr();
    return core;
  }
  function parseTableRef() {
    const name = ident(); let alias = name;
    if (eatKw('AS')) alias = ident();
    else if (peek() && peek().t === 'id' && (peek().q || !RESERVED.has(peek().u))) alias = ident();
    return { name, alias };
  }

  const bin = (op, a, b) => ({ k: 'bin', op, a, b });
  function parseExpr() { return parseOr(); }
  function parseOr() { let a = parseAnd(); while (eatKw('OR')) a = { k: 'or', a, b: parseAnd() }; return a; }
  function parseAnd() { let a = parseNot(); while (eatKw('AND')) a = { k: 'and', a, b: parseNot() }; return a; }
  function parseNot() { if (eatKw('NOT')) return { k: 'not', a: parseNot() }; return parseEq(); }
  function parseEq() {
    let a = parseRel();
    for (;;) {
      const x = peek();
      if (!x) break;
      if (x.t === 'op' && ['=', '==', '!=', '<>'].includes(x.v)) { p++; const b = parseRel(); a = bin(x.v === '==' ? '=' : x.v === '<>' ? '!=' : x.v, a, b); continue; }
      if (isKw('IS')) {
        p++; const neg = eatKw('NOT'); eatKw('DISTINCT') && eatKw('FROM');
        a = { k: 'is', a, b: parseRel(), neg }; continue;
      }
      if (isKw('ISNULL')) { p++; a = { k: 'is', a, b: { k: 'lit', v: null }, neg: false }; continue; }
      if (isKw('NOTNULL')) { p++; a = { k: 'is', a, b: { k: 'lit', v: null }, neg: true }; continue; }
      let neg = false, save = p;
      if (isKw('NOT') && (isKw('IN', 1) || isKw('LIKE', 1) || isKw('BETWEEN', 1) || isKw('NULL', 1))) { p++; neg = true; }
      if (isKw('NULL') && neg) { p++; a = { k: 'is', a, b: { k: 'lit', v: null }, neg: true }; continue; }
      if (eatKw('IN')) {
        expOp('('); const list = [];
        if (!isOp(')')) do list.push(parseExpr()); while (eatOp(','));
        expOp(')'); a = { k: 'in', a, list, neg }; continue;
      }
      if (eatKw('LIKE')) { const b = parseRel(); a = { k: 'like', a, b, neg }; continue; }
      if (eatKw('BETWEEN')) { const lo = parseRel(); expKw('AND'); const hi = parseRel(); a = { k: 'between', a, lo, hi, neg }; continue; }
      p = save; break;
    }
    return a;
  }
  function parseRel() {
    let a = parseBit();
    while (peek() && peek().t === 'op' && ['<', '<=', '>', '>='].includes(peek().v)) { const op = tk[p++].v; a = bin(op, a, parseBit()); }
    return a;
  }
  function parseBit() {
    let a = parseAdd();
    while (peek() && peek().t === 'op' && ['&', '|', '<<', '>>'].includes(peek().v)) { const op = tk[p++].v; a = bin(op, a, parseAdd()); }
    return a;
  }
  function parseAdd() {
    let a = parseMul();
    while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) { const op = tk[p++].v; a = bin(op, a, parseMul()); }
    return a;
  }
  function parseMul() {
    let a = parseCat();
    while (peek() && peek().t === 'op' && ['*', '/', '%'].includes(peek().v)) { const op = tk[p++].v; a = bin(op, a, parseCat()); }
    return a;
  }
  function parseCat() {
    let a = parseUnary();
    while (isOp('||')) { p++; a = bin('||', a, parseUnary()); }
    return a;
  }
  function parseUnary() {
    if (eatOp('-')) return { k: 'neg', a: parseUnary() };
    if (eatOp('+')) return parseUnary();
    if (eatOp('~')) return { k: 'bnot', a: parseUnary() };
    return parsePrimary();
  }
  function parsePrimary() {
    const x = peek(); if (!x) err('fim inesperado');
    if (x.t === 'num') { p++; return { k: 'lit', v: x.v }; }
    if (x.t === 'str') { p++; return { k: 'lit', v: x.v }; }
    if (x.t === 'op' && x.v === '(') { p++; const e = parseExpr(); expOp(')'); return e; }
    if (x.t === 'id' && !x.q) {
      if (x.u === 'NULL') { p++; return { k: 'lit', v: null }; }
      if (x.u === 'CASE') {
        p++; let base = null;
        if (!isKw('WHEN')) base = parseExpr();
        const whens = [];
        while (eatKw('WHEN')) { const c = parseExpr(); expKw('THEN'); whens.push([c, parseExpr()]); }
        if (!whens.length) err('CASE sem WHEN');
        let els = null; if (eatKw('ELSE')) els = parseExpr();
        expKw('END'); return { k: 'case', base, whens, els };
      }
      if (x.u === 'CAST' && isOp('(', 1)) {
        p += 2; const a = parseExpr(); expKw('AS'); let ty = ''; while (!isOp(')')) { if (!peek()) err('fim'); ty += tk[p++].v + ' '; }
        expOp(')'); return { k: 'cast', a, ty: ty.toUpperCase() };
      }
      if (RESERVED.has(x.u) && !isOp('(', 1)) err('palavra reservada ' + x.v);
    }
    if (x.t === 'id') {
      if (isOp('(', 1) && !x.q || (x.q && isOp('(', 1))) {
        p += 2; const name = x.v.toUpperCase(); let distinct = false, args = [], star = false;
        if (eatOp('*')) star = true;
        else if (!isOp(')')) { if (eatKw('DISTINCT')) distinct = true; do args.push(parseExpr()); while (eatOp(',')); }
        expOp(')');
        if (AGG.has(name) && (args.length === 1 || star)) return { k: 'agg', name, args, star, distinct };
        return { k: 'fn', name, args };
      }
      p++;
      if (isOp('.') && peek(1) && peek(1).t === 'id') { p++; const c = tk[p++].v; return { k: 'col', t: x.v, c }; }
      return { k: 'col', t: null, c: x.v };
    }
    err('token inesperado');
  }
  const s = parseStmt();
  eatOp(';');
  if (p < tk.length) err('texto extra no fim');
  return s;
}

// ---------- valores ----------
const isInt = (v) => typeof v === 'bigint';
const isNum = (v) => typeof v === 'bigint' || typeof v === 'number';
const NUMRE = /^[ \t\n\r\f\v]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/;
function strToNum(s) {
  const m = NUMRE.exec(s); if (!m) return 0n;
  const t = m[0].trim();
  if (/^[+-]?\d+$/.test(t)) { const b = BigInt(t); if (b >= MINI && b <= MAXI) return b; return Number(t); }
  return Number(t);
}
function toNumeric(v) { return typeof v === 'string' ? strToNum(v) : v; }
function toInt(v) {
  v = toNumeric(v);
  if (typeof v === 'bigint') return v;
  if (Number.isNaN(v)) return 0n;
  if (v >= 9223372036854775807) return MAXI; if (v <= -9223372036854775808) return MINI;
  return BigInt(Math.trunc(v));
}
function fmtReal(v) {
  if (v === Infinity) return 'Inf'; if (v === -Infinity) return '-Inf'; if (Number.isNaN(v)) return 'NaN';
  if (v === 0) return Object.is(v, -0) ? '-0.0' : '0.0';
  let s = v.toPrecision(15);
  let [m, e] = s.split('e');
  if (m.includes('.')) m = m.replace(/0+$/, '').replace(/\.$/, '');
  const exp = Math.floor(Math.log10(Math.abs(Number(s))));
  if (e === undefined && exp >= -5 && exp < 15) { if (!m.includes('.')) m += '.0'; return m; }
  // notação científica
  let [mm, ee] = Number(v).toExponential(14).split('e');
  mm = mm.replace(/0+$/, '').replace(/\.$/, ''); if (!mm.includes('.')) mm += '.0';
  const sign = ee[0] === '-' ? '-' : '+'; let d = ee.replace(/^[+-]/, ''); if (d.length < 2) d = '0' + d;
  return mm + 'e' + sign + d;
}
function toText(v) {
  if (v === null) return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'bigint') return v.toString();
  return fmtReal(v);
}
function toBool(v) {
  if (v === null) return null;
  v = toNumeric(v);
  return typeof v === 'bigint' ? v !== 0n : v !== 0;
}
const B = (b) => (b ? 1n : 0n);
const bufCmp = (a, b) => {
  if (a === b) return 0;
  const A = Buffer.from(a), Bb = Buffer.from(b); return Buffer.compare(A, Bb);
};
function cmp(a, b) {
  if (a === null) return b === null ? 0 : -1;
  if (b === null) return 1;
  const sa = typeof a === 'string', sb = typeof b === 'string';
  if (sa || sb) { if (sa && sb) return bufCmp(a, b); return sa ? 1 : -1; }
  if (typeof a === 'bigint' && typeof b === 'bigint') return a < b ? -1 : a > b ? 1 : 0;
  const x = Number(a), y = Number(b);
  if (typeof a === 'bigint' || typeof b === 'bigint') {
    // comparação exata inteiro/real
    const bi = typeof a === 'bigint' ? a : b, re = typeof a === 'bigint' ? y : x;
    let r;
    if (Number.isNaN(re)) r = 1; else if (re >= 9223372036854775808) r = -1; else if (re < -9223372036854775808) r = 1;
    else { const f = Math.floor(re); const fb = BigInt(f); r = bi < fb ? -1 : bi > fb ? 1 : (re > f ? -1 : 0); }
    return typeof a === 'bigint' ? r : -r;
  }
  return x < y ? -1 : x > y ? 1 : 0;
}
function keyOf(v) {
  if (v === null) return 'n';
  if (typeof v === 'string') return 's' + v;
  if (typeof v === 'bigint') return 'i' + v;
  return Number.isInteger(v) && Math.abs(v) < 2 ** 63 ? 'i' + BigInt(v) : 'r' + v;
}
function arith(op, a, b) {
  if (a === null || b === null) return null;
  a = toNumeric(a); b = toNumeric(b);
  if (op === '/' || op === '%') {
    if (op === '%') {
      const x = toInt(a), y = toInt(b); if (y === 0n) return null;
      const r = y === -1n ? 0n : x % y;
      return (isInt(a) && isInt(b)) ? r : Number(r);
    }
    if (isInt(a) && isInt(b)) { if (b === 0n) return null; if (a === MINI && b === -1n) return Number(a) / -1; return a / b; }
    const y = Number(b); if (y === 0) return null; return Number(a) / y;
  }
  if (isInt(a) && isInt(b)) {
    const r = op === '+' ? a + b : op === '-' ? a - b : a * b;
    if (r > MAXI || r < MINI) return Number(a) === 0 ? r : (op === '+' ? Number(a) + Number(b) : op === '-' ? Number(a) - Number(b) : Number(a) * Number(b));
    return r;
  }
  const x = Number(a), y = Number(b);
  return op === '+' ? x + y : op === '-' ? x - y : x * y;
}
function likeMatch(s, pat) {
  const re = '^' + [...pat].map((c) => c === '%' ? '[\\s\\S]*' : c === '_' ? '[\\s\\S]' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('') + '$';
  const lower = (x) => x.replace(/[A-Z]/g, (c) => c.toLowerCase());
  return new RegExp(lower(re).replace(/\\s\\s/g, '\\s\\S').replace(/\[\\s\\s\]/g, '[\\s\\S]'), 'u').test(lower(s));
}
function likeRe(pat) {
  let r = '';
  for (const c of pat) {
    if (c === '%') r += '[^]*'; else if (c === '_') r += '[^]';
    else r += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + r + '$', 'u');
}
const asciiLower = (x) => x.replace(/[A-Z]/g, (c) => c.toLowerCase());
const asciiUpper = (x) => x.replace(/[a-z]/g, (c) => c.toUpperCase());
function substr(s, i, n) {
  const chars = [...s]; const len = chars.length;
  let p1 = Number(toInt(i)), p2, neg = false;
  if (n === undefined) p2 = len + 1e9; else { p2 = Number(toInt(n)); if (p2 < 0) { p2 = -p2; neg = true; } }
  if (p1 < 0) { p1 += len; if (p1 < 0) { p2 += p1; if (p2 < 0) p2 = 0; p1 = 0; } }
  else if (p1 > 0) p1--;
  else if (p2 > 0) p2--;
  if (neg) { p1 -= p2; if (p1 < 0) { p2 += p1; p1 = 0; } }
  return chars.slice(p1, p1 + p2).join('');
}

// ---------- avaliação ----------
function hasAgg(e) {
  if (!e || typeof e !== 'object') return false;
  if (e.k === 'agg') return true;
  for (const key of Object.keys(e)) {
    const v = e[key];
    if (Array.isArray(v)) { for (const x of v) { if (Array.isArray(x) ? x.some(hasAgg) : hasAgg(x)) return true; } }
    else if (v && typeof v === 'object' && v.k && hasAgg(v)) return true;
  }
  return false;
}
function findCol(scope, e) {
  const name = e.c.toLowerCase(), tn = e.t === null ? null : e.t.toLowerCase();
  let found = -1;
  for (const s of scope) {
    if (tn !== null && s.alias !== tn) continue;
    const j = s.cols.indexOf(name);
    if (j >= 0) { if (found >= 0) err('coluna ambígua ' + e.c); found = s.off + j; }
  }
  return found;
}

function ev(e, c) {
  switch (e.k) {
    case 'lit': return e.v;
    case 'col': {
      let idx = findCol(c.scope, e);
      if (idx < 0) {
        if (e.t === null && c.aliases) {
          const a = c.aliases.get(e.c.toLowerCase());
          if (a && !c.inAlias) { return ev(a, { ...c, inAlias: true }); }
        }
        err('coluna inexistente ' + e.c);
      }
      return c.row[idx];
    }
    case 'neg': { const v = toNumeric(ev(e.a, c)); if (v === null) return null; if (isInt(v)) return v === MINI ? 9223372036854775808 : -v; return -v; }
    case 'bnot': { const v = ev(e.a, c); return v === null ? null : BigInt.asIntN(64, ~toInt(v)); }
    case 'not': { const v = toBool(ev(e.a, c)); return v === null ? null : B(!v); }
    case 'and': { const a = toBool(ev(e.a, c)); if (a === false) return 0n; const b = toBool(ev(e.b, c)); if (b === false) return 0n; return a === null || b === null ? null : 1n; }
    case 'or': { const a = toBool(ev(e.a, c)); if (a === true) return 1n; const b = toBool(ev(e.b, c)); if (b === true) return 1n; return a === null || b === null ? null : 0n; }
    case 'is': { const a = ev(e.a, c), b = ev(e.b, c); const r = cmp(a, b) === 0 && (a === null) === (b === null); return B(e.neg ? !r : r); }
    case 'bin': {
      const a = ev(e.a, c), b = ev(e.b, c); const op = e.op;
      if (op === '||') { if (a === null || b === null) return null; return toText(a) + toText(b); }
      if (op === '+' || op === '-' || op === '*' || op === '/' || op === '%') return arith(op, a, b);
      if (op === '&' || op === '|' || op === '<<' || op === '>>') {
        if (a === null || b === null) return null; const x = toInt(a), y = toInt(b);
        if (op === '&') return x & y; if (op === '|') return x | y;
        let sh = op === '<<' ? y : -y;
        if (sh >= 64n) return 0n; if (sh <= -64n) return x < 0n ? -1n : 0n;
        return BigInt.asIntN(64, sh >= 0n ? x << sh : x >> -sh);
      }
      if (a === null || b === null) return null;
      const r = cmp(a, b);
      switch (op) { case '=': return B(r === 0); case '!=': return B(r !== 0); case '<': return B(r < 0); case '<=': return B(r <= 0); case '>': return B(r > 0); case '>=': return B(r >= 0); }
      err('op ' + op);
    }
    case 'in': {
      const a = ev(e.a, c);
      if (!e.list.length) return B(e.neg);
      if (a === null) return null;
      let sawNull = false, hit = false;
      for (const x of e.list) { const v = ev(x, c); if (v === null) sawNull = true; else if (cmp(a, v) === 0) { hit = true; break; } }
      const r = hit ? 1 : sawNull ? null : 0;
      return r === null ? null : B(e.neg ? !r : r);
    }
    case 'between': {
      const a = ev(e.a, c), lo = ev(e.lo, c), hi = ev(e.hi, c);
      const g = a === null || lo === null ? null : cmp(a, lo) >= 0;
      const l = a === null || hi === null ? null : cmp(a, hi) <= 0;
      let r;
      if (g === false || l === false) r = false; else if (g === null || l === null) r = null; else r = true;
      return r === null ? null : B(e.neg ? !r : r);
    }
    case 'like': {
      const a = ev(e.a, c), b = ev(e.b, c); if (a === null || b === null) return null;
      const re = likeRe(asciiLower(toText(b))); const r = re.test(asciiLower(toText(a)));
      return B(e.neg ? !r : r);
    }
    case 'case': {
      if (e.base) {
        const base = ev(e.base, c);
        for (const [w, t] of e.whens) { const v = ev(w, c); if (base !== null && v !== null && cmp(base, v) === 0) return ev(t, c); }
      } else for (const [w, t] of e.whens) { if (toBool(ev(w, c)) === true) return ev(t, c); }
      return e.els ? ev(e.els, c) : null;
    }
    case 'cast': {
      const v = ev(e.a, c); if (v === null) return null; const ty = e.ty;
      if (ty.includes('INT')) return toInt(typeof v === 'string' ? strToNum(v) : v);
      if (ty.includes('CHAR') || ty.includes('TEXT') || ty.includes('CLOB')) return toText(v);
      if (ty.includes('REAL') || ty.includes('FLOA') || ty.includes('DOUB')) return Number(toNumeric(v));
      if (ty.includes('NUM')) { const n = toNumeric(v); return n; }
      return v;
    }
    case 'agg': return evalAgg(e, c);
    case 'fn': return evalFn(e, c);
  }
  err('expr desconhecida');
}

function evalAgg(e, c) {
  if (!c.rows) err('agregado em contexto inválido');
  const sub = { scope: c.scope, aliases: c.aliases };
  let vals = [];
  if (e.star) { if (e.name !== 'COUNT') err('* inválido'); return BigInt(c.rows.length); }
  for (const r of c.rows) { const v = ev(e.args[0], { ...sub, row: r }); if (v !== null) vals.push(v); }
  if (e.distinct) { const seen = new Set(); vals = vals.filter((v) => { const k = keyOf(v); if (seen.has(k)) return false; seen.add(k); return true; }); }
  switch (e.name) {
    case 'COUNT': return BigInt(vals.length);
    case 'SUM': case 'TOTAL': case 'AVG': {
      if (!vals.length) return e.name === 'TOTAL' ? 0 : null;
      let allInt = true; const nums = vals.map((v) => { const n = toNumeric(v); if (typeof v === 'string' ? !(typeof n === 'bigint' && /^\s*[+-]?\d+\s*$/.test(v)) : !isInt(n)) allInt = false; return n; });
      if (e.name === 'SUM' && allInt) {
        let s = 0n; for (const n of nums) s += n;
        if (s > MAXI || s < MINI) err('integer overflow'); return s;
      }
      let s = 0; for (const n of nums) s += Number(n);
      return e.name === 'AVG' ? s / vals.length : s;
    }
    case 'MIN': case 'MAX': {
      if (!vals.length) return null; let m = vals[0];
      for (const v of vals) { const r = cmp(v, m); if (e.name === 'MIN' ? r < 0 : r > 0) m = v; }
      return m;
    }
    case 'GROUP_CONCAT': return vals.length ? vals.map(toText).join(',') : null;
  }
}

function evalFn(e, c) {
  const n = e.name, args = e.args;
  const a = () => args.map((x) => ev(x, c));
  const need = (lo, hi) => { if (args.length < lo || args.length > hi) err('número de argumentos de ' + n); };
  switch (n) {
    case 'COALESCE': { if (args.length < 2) err('coalesce'); for (const x of args) { const v = ev(x, c); if (v !== null) return v; } return null; }
    case 'IFNULL': { need(2, 2); const v = ev(args[0], c); return v !== null ? v : ev(args[1], c); }
    case 'NULLIF': { need(2, 2); const [x, y] = a(); return x !== null && y !== null && cmp(x, y) === 0 ? null : x; }
    case 'ABS': { need(1, 1); const [x] = a(); if (x === null) return null; const v = toNumeric(x); if (typeof x === 'string') return Math.abs(Number(v)); if (isInt(v)) { if (v === MINI) err('integer overflow'); return v < 0n ? -v : v; } return Math.abs(typeof x === 'string' ? Number(v) : v); }
    case 'LENGTH': { need(1, 1); const [x] = a(); if (x === null) return null; return BigInt([...toText(x)].length); }
    case 'UPPER': { need(1, 1); const [x] = a(); return x === null ? null : asciiUpper(toText(x)); }
    case 'LOWER': { need(1, 1); const [x] = a(); return x === null ? null : asciiLower(toText(x)); }
    case 'SUBSTR': case 'SUBSTRING': {
      need(2, 3); const v = a(); if (v.some((x) => x === null)) return null;
      return substr(toText(v[0]), v[1], v[2]);
    }
    case 'MIN': case 'MAX': {
      const v = a(); if (v.some((x) => x === null)) return null;
      let m = v[0]; for (const x of v) { const r = cmp(x, m); if (n === 'MIN' ? r < 0 : r > 0) m = x; } return m;
    }
    case 'TYPEOF': { need(1, 1); const [x] = a(); return x === null ? 'null' : typeof x === 'string' ? 'text' : isInt(x) ? 'integer' : 'real'; }
    case 'ROUND': {
      need(1, 2); const v = a(); if (v[0] === null) return null; const d = v[1] === undefined ? 0 : Number(toInt(v[1]));
      const x = Number(toNumeric(v[0])); const f = 10 ** Math.max(0, Math.min(d, 30));
      return Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9 * 0) / f;
    }
    case 'TRIM': case 'LTRIM': case 'RTRIM': {
      need(1, 2); const v = a(); if (v.some((x) => x === null)) return null; const s = toText(v[0]); const set = v[1] === undefined ? ' ' : toText(v[1]);
      let ch = [...s]; if (n !== 'RTRIM') while (ch.length && set.includes(ch[0])) ch.shift(); if (n !== 'LTRIM') while (ch.length && set.includes(ch[ch.length - 1])) ch.pop();
      return ch.join('');
    }
    case 'REPLACE': { need(3, 3); const v = a(); if (v.some((x) => x === null)) return null; const f = toText(v[1]); return f === '' ? toText(v[0]) : toText(v[0]).split(f).join(toText(v[2])); }
    case 'INSTR': { need(2, 2); const v = a(); if (v.some((x) => x === null)) return null; const i = toText(v[0]).indexOf(toText(v[1])); return BigInt(i < 0 ? 0 : [...toText(v[0]).slice(0, i)].length + 1); }
  }
  err('função desconhecida ' + n);
}

// ---------- execução ----------
function execCore(core, tables, orderBy, ncols) {
  // FROM
  const scope = []; let rows = [[]]; let off = 0;
  const lc = {}; for (const k of Object.keys(tables)) lc[k.toLowerCase()] = tables[k];
  core.from.forEach((f, i) => {
    const t = lc[f.name.toLowerCase()]; if (!t) err('tabela inexistente ' + f.name);
    const cols = t.columns.map((x) => x.toLowerCase());
    const trows = t.rows.map((r) => cols.map((_, j) => { const v = r[j]; return v === undefined || v === null ? null : typeof v === 'number' && Number.isInteger(v) ? BigInt(v) : v; }));
    const sc = { alias: f.alias.toLowerCase(), cols, off };
    scope.push(sc); off += cols.length;
    const out = []; const nulls = new Array(cols.length).fill(null);
    const ctxFor = (row) => ({ scope, row });
    for (const l of rows) {
      let matched = false;
      for (const r of trows) {
        const row = l.concat(r);
        if (f.on && toBool(ev(f.on, ctxFor(row))) !== true) continue;
        matched = true; out.push(row);
      }
      if (!matched && f.kind === 'left') out.push(l.concat(nulls));
    }
    rows = out;
  });
  const aliases = new Map();
  // expandir itens
  const items = [];
  for (const it of core.items) {
    if (it.star) {
      let any = false;
      for (const s of scope) {
        if (it.table && s.alias !== it.table.toLowerCase()) continue;
        any = true;
        s.cols.forEach((cn, j) => items.push({ e: { k: 'idx', i: s.off + j, name: cn }, name: cn }));
      }
      if (!any) err('* inválido');
    } else {
      const name = it.alias !== null ? it.alias : it.e.k === 'col' ? it.e.c : null;
      items.push({ e: it.e, name });
      if (it.alias !== null && !aliases.has(it.alias.toLowerCase())) aliases.set(it.alias.toLowerCase(), it.e);
    }
  }
  const origEv = ev;
  for (const it of items) if (it.e.k === 'idx') it.e = { k: 'col', t: null, c: '\0', _idx: it.e.i };
  // coluna idx especial
  const base = { scope, aliases };
  const wrapCtx = (extra) => ({ ...base, ...extra });
  if (core.where) rows = rows.filter((r) => toBool(evX(core.where, wrapCtx({ row: r }))) === true);

  const grpExprs = core.groupBy.map((g) => {
    if (g.k === 'lit' && isInt(g.v)) { const i = Number(g.v); if (i < 1 || i > items.length) err('GROUP BY fora do intervalo'); return items[i - 1].e; }
    return g;
  });
  const isAgg = grpExprs.length > 0 || items.some((i) => hasAgg(i.e)) || hasAgg(core.having) || orderBy.some((o) => hasAgg(o.e));
  const nullRow = new Array(off).fill(null);
  let contexts = [];
  if (isAgg) {
    let groups;
    if (grpExprs.length) {
      const m = new Map();
      for (const r of rows) {
        const key = grpExprs.map((g) => keyOf(evX(g, wrapCtx({ row: r })))).join('\u0001');
        let g = m.get(key); if (!g) { g = []; m.set(key, g); } g.push(r);
      }
      groups = [...m.values()];
    } else groups = [rows];
    // linha representativa p/ colunas soltas com um único min/max
    const mm = []; const collect = (e) => { if (!e || typeof e !== 'object') return; if (e.k === 'agg') { if ((e.name === 'MIN' || e.name === 'MAX') && !e.star) mm.push(e); return; } for (const k of Object.keys(e)) { const v = e[k]; if (Array.isArray(v)) v.forEach((x) => Array.isArray(x) ? x.forEach(collect) : collect(x)); else if (v && typeof v === 'object' && v.k) collect(v); } };
    items.forEach((i) => collect(i.e)); collect(core.having); orderBy.forEach((o) => collect(o.e));
    for (const g of groups) {
      let rep = g[0] || nullRow;
      if (mm.length === 1 && g.length) {
        const a = mm[0]; let best = null, bv = null;
        for (const r of g) { const v = evX(a.args[0], wrapCtx({ row: r })); if (v === null) continue; if (best === null || (a.name === 'MIN' ? cmp(v, bv) < 0 : cmp(v, bv) > 0)) { best = r; bv = v; } }
        if (best) rep = best;
      }
      contexts.push(wrapCtx({ row: rep, rows: g }));
    }
    if (core.having) contexts = contexts.filter((cx) => toBool(evX(core.having, cx)) === true);
  } else {
    if (core.having) err('HAVING sem agregação');
    contexts = rows.map((r) => wrapCtx({ row: r }));
  }
  // ordem
  const ords = orderBy.map((o) => {
    const e = o.e;
    if (e.k === 'lit' && isInt(e.v)) { const i = Number(e.v); if (i < 1 || i > items.length) err('ORDER BY fora do intervalo'); return { idx: i - 1, desc: o.desc }; }
    if (e.k === 'col' && e.t === null) {
      const nm = e.c.toLowerCase();
      const j = items.findIndex((it, ix) => core.items.some((ci) => ci.alias && ci.alias.toLowerCase() === nm) && it.name && it.name.toLowerCase() === nm && it.e === (aliases.get(nm)));
      if (j >= 0) return { idx: j, desc: o.desc };
    }
    return { e, desc: o.desc };
  });
  const res = contexts.map((cx) => {
    const out = items.map((it) => evX(it.e, cx));
    const keys = ords.map((o) => (o.idx !== undefined ? out[o.idx] : evX(o.e, cx)));
    return { out, keys };
  });
  return { res, ords, names: items.map((i) => i.name) };
}
function evX(e, c) {
  if (e.k === 'col' && e._idx !== undefined) return c.row[e._idx];
  return ev(e, c);
}

function sortRes(res, ords) {
  if (!ords.length) return res;
  return res.map((r, i) => [r, i]).sort((x, y) => {
    for (let k = 0; k < ords.length; k++) {
      let r = cmp(x[0].keys[k], y[0].keys[k]); if (ords[k].desc) r = -r; if (r) return r;
    }
    return x[1] - y[1];
  }).map((x) => x[0]);
}
function dedupe(rows) { const s = new Set(); return rows.filter((r) => { const k = r.map(keyOf).join('\u0001'); if (s.has(k)) return false; s.add(k); return true; }); }

function limitOf(st, rows) {
  if (!st.limit) return rows;
  const c = { scope: [], row: [] };
  let l = Number(toInt(ev(st.limit, c))); let o = st.offset ? Number(toInt(ev(st.offset, c))) : 0;
  if (o < 0) o = 0;
  return l < 0 ? rows.slice(o) : rows.slice(o, o + l);
}

export function query(tables, sql) {
  const st = parse(sql);
  let out;
  if (st.cores.length === 1) {
    const core = st.cores[0];
    const { res, ords } = execCore(core, tables, st.orderBy);
    let sorted = sortRes(res, ords).map((r) => r.out);
    if (core.distinct) sorted = dedupe(sorted);
    out = limitOf(st, sorted);
  } else {
    let acc = null, names = null;
    st.cores.forEach((core, i) => {
      const { res, names: nm } = execCore(core, tables, []);
      let rows = res.map((r) => r.out); if (core.distinct) rows = dedupe(rows);
      if (i === 0) { acc = rows; names = nm; return; }
      if (rows[0] && acc[0] && rows[0].length !== acc[0].length) err('número de colunas diferente');
      if (!acc.length && !rows.length) return;
      const op = st.ops[i - 1];
      if (op === 'UNION ALL') acc = acc.concat(rows);
      else if (op === 'UNION') acc = dedupe(acc.concat(rows));
      else {
        const ks = new Set(rows.map((r) => r.map(keyOf).join('\u0001')));
        acc = dedupe(acc.filter((r) => ks.has(r.map(keyOf).join('\u0001')) === (op === 'INTERSECT')));
      }
    });
    if (st.orderBy.length) {
      const ords = st.orderBy.map((o) => {
        const e = o.e; let idx = -1;
        if (e.k === 'lit' && isInt(e.v)) idx = Number(e.v) - 1;
        else if (e.k === 'col' && e.t === null) idx = names.findIndex((x) => x && x.toLowerCase() === e.c.toLowerCase());
        if (idx < 0 || (acc[0] && idx >= acc[0].length)) err('ORDER BY inválido em composto');
        return { idx, desc: o.desc };
      });
      const res = acc.map((r) => ({ out: r, keys: ords.map((o) => r[o.idx]) }));
      acc = sortRes(res, ords).map((r) => r.out);
    }
    out = limitOf(st, acc);
  }
  return out.map((r) => r.map((v) => (typeof v === 'bigint' ? Number(v) : v)));
}
