// Mini motor SQL com semântica do SQLite. ESM, sem dependências.
//
// Representação interna de valores:
//   NULL     -> null
//   INTEGER  -> número inteiro (Number.isInteger)
//   REAL     -> número não inteiro, ou `Real` (wrapper para reais de valor inteiro, ex.: 3.0)
//   TEXT     -> string
// Só na saída os valores são convertidos para números/strings/null puros.

class Real {
  constructor(v) {
    this.v = v;
  }
}

const mkReal = (x) => (Number.isInteger(x) ? new Real(x) : x);
const isIntV = (v) => typeof v === 'number' && Number.isInteger(v);
const numOf = (v) => (v instanceof Real ? v.v : v);
const inVal = (v) => (v === undefined ? null : typeof v === 'number' && Number.isInteger(v) ? v + 0 : v);
const outVal = (v) => (v instanceof Real ? v.v : typeof v === 'number' ? v + 0 : v);

// ---------- conversões ----------

function formatReal(x) {
  if (x === Infinity) return 'Inf';
  if (x === -Infinity) return '-Inf';
  if (Number.isNaN(x)) return '';
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0';
  // Equivalente ao %!.15g do SQLite.
  const [mant, ex] = x.toExponential(14).split('e');
  const E = Number(ex);
  if (E < -4 || E >= 15) {
    let m = mant.includes('.') ? mant.replace(/0+$/, '').replace(/\.$/, '') : mant;
    if (!m.includes('.')) m += '.0';
    return `${m}e${E < 0 ? '-' : '+'}${String(Math.abs(E)).padStart(2, '0')}`;
  }
  let s = x.toFixed(14 - E);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (!s.includes('.')) s += '.0';
  return s;
}

function toText(v) {
  if (v === null) return null;
  if (typeof v === 'string') return v;
  if (v instanceof Real) return formatReal(v.v);
  return Number.isInteger(v) ? String(v) : formatReal(v);
}

// Conversão numérica de texto (prefixo numérico, como o SQLite).
function toNumeric(v) {
  if (v === null || typeof v === 'number' || v instanceof Real) return v;
  const m = /^[ \t\n\r\f\v]*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(v);
  if (!m) return 0;
  const n = Number(m[1]);
  return /[.eE]/.test(m[1]) ? mkReal(n) : n + 0;
}

const intOf = (v) => Math.trunc(numOf(toNumeric(v)));

// Valor verdade de três valores: true, false ou null (NULL).
function truth3(v) {
  if (v === null) return null;
  return numOf(toNumeric(v)) !== 0;
}

function and3(a, b) {
  const x = truth3(a);
  const y = truth3(b);
  if (x === false || y === false) return 0;
  if (x === null || y === null) return null;
  return 1;
}

function or3(a, b) {
  const x = truth3(a);
  const y = truth3(b);
  if (x === true || y === true) return 1;
  if (x === null || y === null) return null;
  return 0;
}

// ---------- ordenação e comparação ----------

const rank = (v) => (v === null ? 0 : typeof v === 'string' ? 2 : 1);

function cmpText(a, b) {
  if (a === b) return 0;
  return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function compare(a, b) {
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 0) return 0;
  if (ra === 1) {
    const x = numOf(a);
    const y = numOf(b);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  return cmpText(a, b);
}

function cmpLex(a, b) {
  for (let i = 0; i < a.length; i++) {
    const c = compare(a[i], b[i]);
    if (c) return c;
  }
  return 0;
}

// Chave de igualdade (NULLs iguais, 1 e 1.0 iguais, '1' e 1 diferentes).
const typedKey = (v) => (v === null ? 'N' : typeof v === 'string' ? 'T' + v : 'R' + String(numOf(v)));
const rowKey = (r) => JSON.stringify(r.map(typedKey));

function uniqBy(items, keyOf) {
  const seen = new Set();
  const out = [];
  for (const x of items) {
    const k = keyOf(x);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(x);
    }
  }
  return out;
}

// Operadores com NULL.
function cmpBin(op, a, b) {
  if (a === null || b === null) return null;
  const c = compare(a, b);
  let r;
  switch (op) {
    case '=':
      r = c === 0;
      break;
    case '<>':
      r = c !== 0;
      break;
    case '<':
      r = c < 0;
      break;
    case '<=':
      r = c <= 0;
      break;
    case '>':
      r = c > 0;
      break;
    default:
      r = c >= 0;
  }
  return r ? 1 : 0;
}

function isBin(a, b, neg) {
  let eq;
  if (a === null || b === null) eq = a === null && b === null;
  else eq = compare(a, b) === 0;
  return eq !== neg ? 1 : 0;
}

// ---------- aritmética, texto, LIKE ----------

function arith(op, a, b) {
  if (a === null || b === null) return null;
  const x = toNumeric(a);
  const y = toNumeric(b);
  const bothInt = isIntV(x) && isIntV(y);
  const p = numOf(x);
  const q = numOf(y);
  if (op === '/') {
    if (q === 0) return null;
    return bothInt ? Math.trunc(p / q) + 0 : mkReal(p / q);
  }
  if (op === '%') {
    const pi = Math.trunc(p);
    const qi = Math.trunc(q);
    if (qi === 0) return null;
    return (pi % qi) + 0;
  }
  const r = op === '+' ? p + q : op === '-' ? p - q : p * q;
  return bothInt ? r + 0 : mkReal(r);
}

const lowerAscii = (c) => (c >= 'A' && c <= 'Z' ? c.toLowerCase() : c);

function likeMatch(p, s) {
  let pi = 0;
  let si = 0;
  let star = -1;
  let mark = 0;
  while (si < s.length) {
    if (pi < p.length && p[pi] === '%') {
      star = pi++;
      mark = si;
    } else if (pi < p.length && (p[pi] === '_' || p[pi] === s[si])) {
      pi++;
      si++;
    } else if (star !== -1) {
      pi = star + 1;
      si = ++mark;
    } else {
      return false;
    }
  }
  while (pi < p.length && p[pi] === '%') pi++;
  return pi === p.length;
}

function like(a, b) {
  if (a === null || b === null) return null;
  const s = Array.from(toText(a), lowerAscii);
  const p = Array.from(toText(b), lowerAscii);
  return likeMatch(p, s) ? 1 : 0;
}

function substrFn(s, i, n) {
  const chars = Array.from(s);
  const len = chars.length;
  let p1 = i;
  let p2 = n === undefined ? Infinity : n;
  let negP2 = false;
  if (p2 < 0) {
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
  } else if (p1 > 0) {
    p1--;
  } else if (p2 > 0) {
    p2--;
  }
  if (negP2) {
    p1 -= p2;
    if (p1 < 0) {
      p2 += p1;
      p1 = 0;
    }
  }
  if (p2 <= 0) return '';
  return chars.slice(p1, p1 + p2).join('');
}

// ---------- agregações ----------

// Soma de Kahan-Babuska-Neumaier, como o SQLite faz em SUM/AVG.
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

function aggregate(name, distinct, argFn, rows) {
  let vals = [];
  for (const r of rows) {
    const v = argFn({ row: r, rows: null });
    if (v !== null) vals.push(v);
  }
  if (distinct) vals = uniqBy(vals, typedKey);
  if (name === 'count') return vals.length;
  if (vals.length === 0) return null;
  if (name === 'min' || name === 'max') {
    let best = vals[0];
    for (const v of vals) {
      const c = compare(v, best);
      if (name === 'min' ? c < 0 : c > 0) best = v;
    }
    return best;
  }
  const nums = vals.map((v) => toNumeric(v));
  const allInt = nums.every((x) => isIntV(x));
  const s = kbnSum(nums.map((x) => numOf(x)));
  if (name === 'sum') return allInt ? s + 0 : mkReal(s);
  return mkReal(s / vals.length); // avg
}

const AGG_NAMES = new Set(['count', 'sum', 'avg', 'min', 'max']);

function isAggNode(node) {
  if (node.t !== 'fn' || !AGG_NAMES.has(node.name)) return false;
  if ((node.name === 'min' || node.name === 'max') && node.args.length >= 2) return false;
  return true;
}

function children(node) {
  switch (node.t) {
    case 'un':
      return [node.e];
    case 'bin':
      return [node.l, node.r];
    case 'in':
      return [node.e, ...node.list];
    case 'between':
      return [node.e, node.lo, node.hi];
    case 'case': {
      const c = [];
      if (node.base) c.push(node.base);
      for (const [w, t] of node.whens) c.push(w, t);
      if (node.els) c.push(node.els);
      return c;
    }
    case 'fn':
      return node.args;
    default:
      return [];
  }
}

const containsAgg = (node) => isAggNode(node) || children(node).some(containsAgg);
const containsCol = (node) => node.t === 'col' || children(node).some(containsCol);

// ---------- tokenizador ----------

const KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'GROUP', 'BY', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET', 'UNION', 'ALL',
  'DISTINCT', 'AS', 'JOIN', 'INNER', 'LEFT', 'OUTER', 'CROSS', 'ON', 'AND', 'OR', 'NOT', 'IS', 'IN',
  'LIKE', 'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'NULL', 'ASC', 'DESC', 'TRUE', 'FALSE',
  'ISNULL', 'NOTNULL',
]);
const NUM_RE = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const WORD_RE = /[A-Za-z_][A-Za-z0-9_]*/y;
const TWO_OPS = ['<=', '>=', '<>', '!=', '==', '||'];
const ONE_OPS = '=<>+-*/%(),.;';

function tokenize(src) {
  const toks = [];
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '-' && src[i + 1] === '-') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      if (e < 0) throw new Error('erro de sintaxe: comentário não fechado');
      i = e + 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      let s = '';
      i++;
      for (;;) {
        if (i >= n) throw new Error('erro de sintaxe: texto não terminado');
        if (src[i] === c) {
          if (src[i + 1] === c) {
            s += c;
            i += 2;
            continue;
          }
          i++;
          break;
        }
        s += src[i++];
      }
      toks.push(c === "'" ? { k: 'str', v: s } : { k: 'id', v: s.toLowerCase() });
      continue;
    }
    if ((c >= '0' && c <= '9') || (c === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      NUM_RE.lastIndex = i;
      const m = NUM_RE.exec(src);
      toks.push({ k: 'num', v: m[0] });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      WORD_RE.lastIndex = i;
      const w = WORD_RE.exec(src)[0];
      i += w.length;
      const up = w.toUpperCase();
      toks.push(KEYWORDS.has(up) ? { k: 'kw', v: up } : { k: 'id', v: w.toLowerCase() });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (TWO_OPS.includes(two)) {
      toks.push({ k: 'op', v: two });
      i += 2;
      continue;
    }
    if (ONE_OPS.includes(c)) {
      toks.push({ k: 'op', v: c });
      i++;
      continue;
    }
    throw new Error(`erro de sintaxe: caractere inesperado '${c}'`);
  }
  toks.push({ k: 'eof', v: null });
  return toks;
}

// ---------- parser ----------

const lit = (v) => ({ t: 'lit', v });
const bin = (op, l, r) => ({ t: 'bin', op, l, r });
const un = (op, e) => ({ t: 'un', op, e });

function parseNumLit(s) {
  const n = Number(s);
  if (/[.eE]/.test(s)) return mkReal(n);
  return Math.abs(n) > Number.MAX_SAFE_INTEGER ? mkReal(n) : n + 0;
}

class Parser {
  constructor(toks) {
    this.t = toks;
    this.i = 0;
  }

  peek(o = 0) {
    return this.t[Math.min(this.i + o, this.t.length - 1)];
  }

  isKw(v, o = 0) {
    const t = this.peek(o);
    return t.k === 'kw' && t.v === v;
  }

  isOp(v, o = 0) {
    const t = this.peek(o);
    return t.k === 'op' && t.v === v;
  }

  opIn(list) {
    const t = this.peek();
    return t.k === 'op' && list.includes(t.v);
  }

  acceptKw(v) {
    if (this.isKw(v)) {
      this.i++;
      return true;
    }
    return false;
  }

  acceptOp(v) {
    if (this.isOp(v)) {
      this.i++;
      return true;
    }
    return false;
  }

  fail(msg) {
    const t = this.peek();
    const near = t.k === 'eof' ? 'fim da consulta' : `'${t.v}'`;
    throw new Error(`erro de sintaxe: ${msg} perto de ${near}`);
  }

  expectKw(v) {
    if (!this.acceptKw(v)) this.fail(`esperado ${v}`);
  }

  expectOp(v) {
    if (!this.acceptOp(v)) this.fail(`esperado '${v}'`);
  }

  expectId() {
    const t = this.peek();
    if (t.k !== 'id') this.fail('identificador esperado');
    this.i++;
    return t.v;
  }

  parseStatement() {
    const cores = [this.parseCore()];
    const ops = [];
    while (this.isKw('UNION')) {
      this.i++;
      ops.push(this.acceptKw('ALL') ? 'UNION ALL' : 'UNION');
      cores.push(this.parseCore());
    }
    const orderBy = [];
    if (this.acceptKw('ORDER')) {
      this.expectKw('BY');
      do {
        const e = this.parseExpr();
        let dir = 1;
        if (this.acceptKw('DESC')) dir = -1;
        else this.acceptKw('ASC');
        orderBy.push({ e, dir });
      } while (this.acceptOp(','));
    }
    let limit = null;
    let offset = null;
    if (this.acceptKw('LIMIT')) {
      limit = this.parseExpr();
      if (this.acceptKw('OFFSET')) offset = this.parseExpr();
      else if (this.acceptOp(',')) {
        offset = limit;
        limit = this.parseExpr();
      }
    }
    this.acceptOp(';');
    if (this.peek().k !== 'eof') this.fail('texto inesperado');
    return { cores, ops, orderBy, limit, offset };
  }

  parseCore() {
    this.expectKw('SELECT');
    const distinct = this.acceptKw('DISTINCT');
    if (!distinct) this.acceptKw('ALL');
    const items = [this.parseItem()];
    while (this.acceptOp(',')) items.push(this.parseItem());
    const from = this.acceptKw('FROM') ? this.parseFrom() : null;
    const where = this.acceptKw('WHERE') ? this.parseExpr() : null;
    const groupBy = [];
    if (this.acceptKw('GROUP')) {
      this.expectKw('BY');
      do {
        groupBy.push(this.parseExpr());
      } while (this.acceptOp(','));
    }
    const having = this.acceptKw('HAVING') ? this.parseExpr() : null;
    return { distinct, items, from, where, groupBy, having };
  }

  parseItem() {
    if (this.acceptOp('*')) return { star: true, table: null };
    if (this.peek().k === 'id' && this.isOp('.', 1) && this.isOp('*', 2)) {
      const table = this.peek().v;
      this.i += 3;
      return { star: true, table };
    }
    const expr = this.parseExpr();
    let alias = null;
    if (this.acceptKw('AS')) alias = this.expectId();
    else if (this.peek().k === 'id') {
      alias = this.peek().v;
      this.i++;
    }
    return { star: false, expr, alias };
  }

  parseTableRef() {
    const name = this.expectId();
    let alias = null;
    if (this.acceptKw('AS')) alias = this.expectId();
    else if (this.peek().k === 'id') {
      alias = this.peek().v;
      this.i++;
    }
    return { name, alias };
  }

  parseFrom() {
    const first = this.parseTableRef();
    const joins = [];
    for (;;) {
      if (this.acceptOp(',')) {
        joins.push({ kind: 'cross', ref: this.parseTableRef(), on: null });
        continue;
      }
      let kind = null;
      if (this.acceptKw('LEFT')) {
        this.acceptKw('OUTER');
        kind = 'left';
      } else if (this.acceptKw('INNER')) kind = 'inner';
      else if (this.acceptKw('CROSS')) kind = 'cross';
      if (kind === null && !this.isKw('JOIN')) break;
      this.expectKw('JOIN');
      const ref = this.parseTableRef();
      const on = this.acceptKw('ON') ? this.parseExpr() : null;
      joins.push({ kind: kind || 'inner', ref, on });
    }
    return { first, joins };
  }

  parseExpr() {
    return this.parseOr();
  }

  parseOr() {
    let l = this.parseAnd();
    while (this.acceptKw('OR')) l = bin('OR', l, this.parseAnd());
    return l;
  }

  parseAnd() {
    let l = this.parseNot();
    while (this.acceptKw('AND')) l = bin('AND', l, this.parseNot());
    return l;
  }

  parseNot() {
    if (this.acceptKw('NOT')) return un('NOT', this.parseNot());
    return this.parseCmp();
  }

  parseInList() {
    this.expectOp('(');
    const list = [];
    if (!this.acceptOp(')')) {
      do {
        list.push(this.parseExpr());
      } while (this.acceptOp(','));
      this.expectOp(')');
    }
    return list;
  }

  parseCmp() {
    let l = this.parseRel();
    for (;;) {
      const t = this.peek();
      if (t.k === 'op' && (t.v === '=' || t.v === '==' || t.v === '!=' || t.v === '<>')) {
        this.i++;
        const op = t.v === '==' ? '=' : t.v === '!=' ? '<>' : t.v;
        l = bin(op, l, this.parseRel());
        continue;
      }
      if (this.acceptKw('IS')) {
        const neg = this.acceptKw('NOT');
        l = bin(neg ? 'IS NOT' : 'IS', l, this.parseRel());
        continue;
      }
      if (this.acceptKw('ISNULL')) {
        l = bin('IS', l, lit(null));
        continue;
      }
      if (this.acceptKw('NOTNULL')) {
        l = bin('IS NOT', l, lit(null));
        continue;
      }
      const save = this.i;
      const neg = this.acceptKw('NOT');
      if (this.acceptKw('IN')) {
        const node = { t: 'in', e: l, list: this.parseInList() };
        l = neg ? un('NOT', node) : node;
        continue;
      }
      if (this.acceptKw('LIKE')) {
        const node = bin('LIKE', l, this.parseRel());
        l = neg ? un('NOT', node) : node;
        continue;
      }
      if (this.acceptKw('BETWEEN')) {
        const lo = this.parseRel();
        this.expectKw('AND');
        const hi = this.parseRel();
        const node = { t: 'between', e: l, lo, hi };
        l = neg ? un('NOT', node) : node;
        continue;
      }
      if (neg && this.acceptKw('NULL')) {
        l = bin('IS NOT', l, lit(null));
        continue;
      }
      this.i = save;
      return l;
    }
  }

  parseRel() {
    let l = this.parseAdd();
    while (this.opIn(['<', '<=', '>', '>='])) {
      const op = this.peek().v;
      this.i++;
      l = bin(op, l, this.parseAdd());
    }
    return l;
  }

  parseAdd() {
    let l = this.parseMul();
    while (this.opIn(['+', '-'])) {
      const op = this.peek().v;
      this.i++;
      l = bin(op, l, this.parseMul());
    }
    return l;
  }

  parseMul() {
    let l = this.parseConcat();
    while (this.opIn(['*', '/', '%'])) {
      const op = this.peek().v;
      this.i++;
      l = bin(op, l, this.parseConcat());
    }
    return l;
  }

  parseConcat() {
    let l = this.parseUnary();
    while (this.opIn(['||'])) {
      this.i++;
      l = bin('||', l, this.parseUnary());
    }
    return l;
  }

  parseUnary() {
    if (this.opIn(['-', '+'])) {
      const op = this.peek().v;
      this.i++;
      return un(op, this.parseUnary());
    }
    return this.parsePrimary();
  }

  parsePrimary() {
    const t = this.peek();
    if (t.k === 'num') {
      this.i++;
      return lit(parseNumLit(t.v));
    }
    if (t.k === 'str') {
      this.i++;
      return lit(t.v);
    }
    if (t.k === 'kw') {
      if (t.v === 'NULL') {
        this.i++;
        return lit(null);
      }
      if (t.v === 'TRUE') {
        this.i++;
        return lit(1);
      }
      if (t.v === 'FALSE') {
        this.i++;
        return lit(0);
      }
      if (t.v === 'CASE') return this.parseCase();
      this.fail('expressão esperada');
    }
    if (t.k === 'op' && t.v === '(') {
      this.i++;
      const e = this.parseExpr();
      this.expectOp(')');
      return e;
    }
    if (t.k === 'id') {
      this.i++;
      if (this.acceptOp('(')) return this.parseCall(t.v);
      if (this.acceptOp('.')) return { t: 'col', table: t.v, name: this.expectId() };
      return { t: 'col', table: null, name: t.v };
    }
    return this.fail('expressão esperada');
  }

  parseCall(name) {
    if (this.acceptOp('*')) {
      this.expectOp(')');
      return { t: 'fn', name, args: [], distinct: false, star: true };
    }
    const distinct = this.acceptKw('DISTINCT');
    const args = [];
    if (!this.isOp(')')) {
      do {
        args.push(this.parseExpr());
      } while (this.acceptOp(','));
    }
    this.expectOp(')');
    return { t: 'fn', name, args, distinct, star: false };
  }

  parseCase() {
    this.expectKw('CASE');
    const base = this.isKw('WHEN') ? null : this.parseExpr();
    const whens = [];
    while (this.acceptKw('WHEN')) {
      const w = this.parseExpr();
      this.expectKw('THEN');
      whens.push([w, this.parseExpr()]);
    }
    if (whens.length === 0) this.fail('WHEN esperado');
    const els = this.acceptKw('ELSE') ? this.parseExpr() : null;
    this.expectKw('END');
    return { t: 'case', base, whens, els };
  }
}

// ---------- compilação de expressões ----------
// Cada expressão vira uma função (env) => valor, onde env = { row, rows }:
// `row` é a linha corrente (flat, com todas as fontes) e `rows` as linhas do grupo (só em agregações).

function resolveCol(scope, table, name) {
  const hits = scope.filter((c) => c.name === name && (table === null || c.src === table));
  if (hits.length === 0) throw new Error(`no such column: ${table ? `${table}.` : ''}${name}`);
  if (hits.length > 1) throw new Error(`ambiguous column name: ${name}`);
  return hits[0].idx;
}

function scalarFn(name, args) {
  const n = args.length;
  const arity = (min, max) => {
    if (n < min || n > max) throw new Error(`wrong number of arguments to function ${name}()`);
  };
  switch (name) {
    case 'coalesce':
      arity(1, Infinity);
      return (env) => {
        for (const f of args) {
          const v = f(env);
          if (v !== null) return v;
        }
        return null;
      };
    case 'ifnull':
      arity(2, 2);
      return (env) => {
        const a = args[0](env);
        return a !== null ? a : args[1](env);
      };
    case 'nullif':
      arity(2, 2);
      return (env) => {
        const a = args[0](env);
        const b = args[1](env);
        if (a === null) return null;
        if (b !== null && compare(a, b) === 0) return null;
        return a;
      };
    case 'abs':
      arity(1, 1);
      return (env) => {
        const v = args[0](env);
        if (v === null) return null;
        const x = toNumeric(v);
        return isIntV(x) ? Math.abs(x) + 0 : mkReal(Math.abs(numOf(x)));
      };
    case 'length':
      arity(1, 1);
      return (env) => {
        const v = args[0](env);
        if (v === null) return null;
        return Array.from(toText(v)).length;
      };
    case 'upper':
    case 'lower':
      arity(1, 1);
      return (env) => {
        const v = args[0](env);
        if (v === null) return null;
        const s = toText(v);
        return name === 'upper' ? s.replace(/[a-z]/g, (c) => c.toUpperCase()) : s.replace(/[A-Z]/g, (c) => c.toLowerCase());
      };
    case 'substr':
        arity(2, 3);
      return (env) => {
        const s = args[0](env);
        const i = args[1](env);
        const k = n === 3 ? args[2](env) : undefined;
        if (s === null || i === null || k === null) return null;
        return substrFn(toText(s), intOf(i), k === undefined ? undefined : intOf(k));
      };
    case 'min':
    case 'max':
      arity(2, Infinity);
      return (env) => {
        const vals = args.map((f) => f(env));
        if (vals.some((v) => v === null)) return null;
        let best = vals[0];
        for (const v of vals.slice(1)) {
          const c = compare(v, best);
          if (name === 'min' ? c < 0 : c > 0) best = v;
        }
        return best;
      };
    default:
      throw new Error(`no such function: ${name}`);
  }
}

function compileFn(node, ctx) {
  if (isAggNode(node)) {
    if (!ctx.aggOk) throw new Error(`misuse of aggregate: ${node.name}()`);
    if (node.star) {
      if (node.name !== 'count') throw new Error(`misuse of aggregate: ${node.name}(*)`);
      return (env) => env.rows.length;
    }
    if (node.args.length !== 1) throw new Error(`wrong number of arguments to ${node.name}()`);
    if (containsAgg(node.args[0])) throw new Error('misuse of aggregate: nested');
    const argFn = compile(node.args[0], { scope: ctx.scope, aggOk: false });
    const { name, distinct } = node;
    return (env) => aggregate(name, distinct, argFn, env.rows);
  }
  if (node.star || node.distinct) throw new Error(`no such function: ${node.name}`);
  return scalarFn(
    node.name,
    node.args.map((a) => compile(a, ctx)),
  );
}

function compileBin(node, ctx) {
  const l = compile(node.l, ctx);
  const r = compile(node.r, ctx);
  const op = node.op;
  switch (op) {
    case 'AND':
      return (env) => and3(l(env), r(env));
    case 'OR':
      return (env) => or3(l(env), r(env));
    case '+':
    case '-':
    case '*':
    case '/':
    case '%':
      return (env) => arith(op, l(env), r(env));
    case '||':
      return (env) => {
        const a = l(env);
        const b = r(env);
        return a === null || b === null ? null : toText(a) + toText(b);
      };
    case '=':
    case '<>':
    case '<':
    case '<=':
    case '>':
    case '>=':
      return (env) => cmpBin(op, l(env), r(env));
    case 'IS':
      return (env) => isBin(l(env), r(env), false);
    case 'IS NOT':
      return (env) => isBin(l(env), r(env), true);
    case 'LIKE':
      return (env) => like(l(env), r(env));
    default:
      throw new Error(`operador desconhecido: ${op}`);
  }
}

function compile(node, ctx) {
  switch (node.t) {
    case 'lit': {
      const v = node.v;
      return () => v;
    }
    case 'col': {
      const idx = resolveCol(ctx.scope, node.table, node.name);
      return (env) => env.row[idx];
    }
    case 'un': {
      const f = compile(node.e, ctx);
      if (node.op === 'NOT') {
        return (env) => {
          const t = truth3(f(env));
          return t === null ? null : t ? 0 : 1;
        };
      }
      if (node.op === '+') return f;
      return (env) => {
        const v = f(env);
        if (v === null) return null;
        const x = toNumeric(v);
        return isIntV(x) ? -x + 0 : mkReal(-numOf(x));
      };
    }
    case 'bin':
      return compileBin(node, ctx);
    case 'in': {
      const e = compile(node.e, ctx);
      const list = node.list.map((x) => compile(x, ctx));
      return (env) => {
        if (list.length === 0) return 0;
        const v = e(env);
        if (v === null) return null;
        let sawNull = false;
        for (const f of list) {
          const w = f(env);
          if (w === null) sawNull = true;
          else if (compare(v, w) === 0) return 1;
        }
        return sawNull ? null : 0;
      };
    }
    case 'between': {
      const e = compile(node.e, ctx);
      const lo = compile(node.lo, ctx);
      const hi = compile(node.hi, ctx);
      return (env) => {
        const v = e(env);
        return and3(cmpBin('>=', v, lo(env)), cmpBin('<=', v, hi(env)));
      };
    }
    case 'case': {
      const base = node.base ? compile(node.base, ctx) : null;
      const whens = node.whens.map(([w, t]) => [compile(w, ctx), compile(t, ctx)]);
      const els = node.els ? compile(node.els, ctx) : null;
      return (env) => {
        if (base) {
          const x = base(env);
          for (const [w, t] of whens) if (cmpBin('=', x, w(env)) === 1) return t(env);
        } else {
          for (const [w, t] of whens) if (truth3(w(env)) === true) return t(env);
        }
        return els ? els(env) : null;
      };
    }
    case 'fn':
      return compileFn(node, ctx);
    default:
      throw new Error('expressão desconhecida');
  }
}

// Avalia expressão constante (sem colunas).
function evalConst(node) {
  return compile(node, { scope: [], aggOk: false })({ row: [], rows: null });
}

// Valor constante de um termo de ORDER/GROUP BY (undefined se não for constante).
function foldConst(node) {
  if (containsCol(node) || containsAgg(node)) {
    if (node.t === 'bin' && (node.op === 'AND' || node.op === 'OR')) {
      const dom = node.op === 'AND' ? false : true;
      for (const side of [node.l, node.r]) {
        const v = foldConst(side);
        if (v !== undefined && truth3(v) === dom) return dom ? 1 : 0;
      }
    }
    return undefined;
  }
  return evalConst(node);
}

// Número de coluna (ORDER BY 2) quando o termo é um inteiro constante.
function positionalTerm(e) {
  const v = foldConst(e);
  return v !== undefined && isIntV(v) ? v : null;
}

// ---------- FROM / JOIN ----------

function findTable(tables, name) {
  const key = Object.keys(tables).find((k) => k.toLowerCase() === name);
  if (key === undefined) throw new Error(`no such table: ${name}`);
  return tables[key];
}

function buildFrom(tables, from) {
  if (!from) return { scope: [], width: 0, srcs: [] };
  const list = [
    { ref: from.first, kind: 'cross', on: null },
    ...from.joins.map((j) => ({ ref: j.ref, kind: j.kind, on: j.on })),
  ];
  const scope = [];
  const srcs = [];
  const seen = new Set();
  let offset = 0;
  for (const s of list) {
    const t = findTable(tables, s.ref.name);
    const alias = s.ref.alias || s.ref.name;
    if (seen.has(alias)) throw new Error(`ambiguous table name: ${alias}`);
    seen.add(alias);
    const cols = (t.columns || []).map((c) => String(c).toLowerCase());
    cols.forEach((name, j) => scope.push({ src: alias, name, idx: offset + j }));
    const rows = (t.rows || []).map((r) => cols.map((_, j) => inVal(r[j])));
    srcs.push({ kind: s.kind, on: s.on, rows, offset, width: cols.length });
    offset += cols.length;
  }
  return { scope, width: offset, srcs };
}

function joinRows(built, onFns) {
  let rows = [new Array(built.width).fill(null)];
  built.srcs.forEach((s, k) => {
    const next = [];
    for (const p of rows) {
      let matched = false;
      for (const r of s.rows) {
        const q = p.slice();
        for (let j = 0; j < s.width; j++) q[s.offset + j] = r[j];
        if (onFns[k] && truth3(onFns[k]({ row: q, rows: null })) !== true) continue;
        matched = true;
        next.push(q);
      }
      if (!matched && s.kind === 'left') next.push(p);
    }
    rows = next;
  });
  return rows;
}

// Linha de grupo: a linha do min/max (se houver um único MIN/MAX) ou a primeira.
function extremeRow(rows, fn, isMin) {
  let best = null;
  let bestRow = null;
  for (const r of rows) {
    const v = fn({ row: r, rows: null });
    if (v === null) continue;
    if (bestRow === null) {
      best = v;
      bestRow = r;
    } else {
      const c = compare(v, best);
      if (isMin ? c < 0 : c > 0) {
        best = v;
        bestRow = r;
      }
    }
  }
  return bestRow;
}

// Ordena e aplica LIMIT/OFFSET. Cada registro tem { out, keys }.
function finish(records, dirs, limitNode, offsetNode) {
  if (dirs.length) {
    records.sort((a, b) => {
      for (let k = 0; k < dirs.length; k++) {
        const c = compare(a.keys[k], b.keys[k]);
        if (c) return dirs[k] < 0 ? -c : c;
      }
      return 0;
    });
  }
  const lim = limitNode ? evalConst(limitNode) : null;
  const off = offsetNode ? evalConst(offsetNode) : null;
  const start = off === null ? 0 : Math.max(0, intOf(off));
  let end = Infinity;
  if (lim !== null) {
    const L = intOf(lim);
    if (L >= 0) end = start + L;
  }
  return records.slice(start, end);
}

// ---------- execução de um SELECT (sem UNION) ----------

function execCore(tables, core, orderBy, limitNode, offsetNode) {
  const built = buildFrom(tables, core.from);
  const scope = built.scope;
  const ctxRow = { scope, aggOk: false };
  const ctxAgg = { scope, aggOk: true };

  // Lista de colunas do resultado (com * expandido).
  const outCols = [];
  for (const it of core.items) {
    if (it.star) {
      if (!scope.length && !it.table) throw new Error('no tables specified');
      const cols = it.table ? scope.filter((c) => c.src === it.table) : scope;
      if (it.table && cols.length === 0) throw new Error(`no such table: ${it.table}`);
      for (const c of cols) outCols.push({ name: c.name, alias: null, fn: (env) => env.row[c.idx] });
    } else {
      outCols.push({
        name: it.expr.t === 'col' ? it.expr.name : null,
        alias: it.alias,
        fn: compile(it.expr, ctxAgg),
      });
    }
  }

  const onFns = built.srcs.map((s) => (s.on ? compile(s.on, ctxRow) : null));
  const whereFn = core.where ? compile(core.where, ctxRow) : null;
  const havingFn = core.having ? compile(core.having, ctxAgg) : null;

  const groupFns = core.groupBy.map((g) => {
    const pos = positionalTerm(g);
    if (pos !== null) {
      if (pos < 1 || pos > outCols.length) throw new Error('GROUP BY term out of range');
      return outCols[pos - 1].fn;
    }
    if (g.t === 'col' && g.table === null && !scope.some((c) => c.name === g.name)) {
      const oc = outCols.find((c) => c.alias === g.name);
      if (oc) return oc.fn;
    }
    return compile(g, ctxRow);
  });

  const order = orderBy.map((term) => {
    const pos = positionalTerm(term.e);
    if (pos !== null) {
      if (pos < 1 || pos > outCols.length) throw new Error('ORDER BY term out of range');
      return { idx: pos - 1, dir: term.dir, fn: null };
    }
    if (term.e.t === 'col' && term.e.table === null) {
      const idx = outCols.findIndex((c) => c.alias === term.e.name);
      if (idx >= 0) return { idx, dir: term.dir, fn: null };
    }
    return { idx: -1, dir: term.dir, fn: compile(term.e, ctxAgg) };
  });

  // Agregações presentes na consulta.
  const aggs = [];
  const collect = (n) => {
    if (isAggNode(n)) aggs.push(n);
    children(n).forEach(collect);
  };
  for (const it of core.items) if (!it.star) collect(it.expr);
  if (core.having) collect(core.having);
  for (const t of orderBy) collect(t.e);
  const isAggregate = core.groupBy.length > 0 || core.having !== null || aggs.length > 0;

  const minMax =
    aggs.length === 1 &&
    (aggs[0].name === 'min' || aggs[0].name === 'max') &&
    aggs[0].args.length === 1 &&
    !aggs[0].distinct;
  const extremeFn = minMax ? compile(aggs[0].args[0], ctxRow) : null;
  const isMin = minMax && aggs[0].name === 'min';

  let rows = joinRows(built, onFns);
  if (whereFn) rows = rows.filter((r) => truth3(whereFn({ row: r, rows: null })) === true);

  const emit = (env) => {
    const out = outCols.map((c) => c.fn(env));
    const keys = order.map((o) => (o.fn ? o.fn(env) : out[o.idx]));
    return { out, keys };
  };

  let records = [];
  if (!isAggregate) {
    for (const row of rows) records.push(emit({ row, rows: null }));
  } else {
    let groups;
    if (groupFns.length) {
      const map = new Map();
      for (const row of rows) {
        const env = { row, rows: null };
        const kv = groupFns.map((f) => f(env));
        const key = JSON.stringify(kv.map(typedKey));
        let g = map.get(key);
        if (!g) {
          g = { kv, rows: [] };
          map.set(key, g);
        }
        g.rows.push(row);
      }
      groups = [...map.values()].sort((a, b) => cmpLex(a.kv, b.kv));
    } else {
      groups = [{ kv: [], rows }];
    }
    const nullRow = new Array(built.width).fill(null);
    for (const g of groups) {
      let bare = g.rows.length ? g.rows[0] : nullRow;
      if (extremeFn && g.rows.length) {
        const r = extremeRow(g.rows, extremeFn, isMin);
        if (r) bare = r;
      }
      const env = { row: bare, rows: g.rows };
      if (havingFn && truth3(havingFn(env)) !== true) continue;
      records.push(emit(env));
    }
  }

  if (core.distinct) records = uniqBy(records, (r) => JSON.stringify(r.out.map(typedKey)));
  records = finish(records, order.map((o) => o.dir), limitNode, offsetNode);

  return {
    names: outCols.map((c) => (c.alias !== null ? c.alias : c.name)),
    rows: records.map((r) => r.out.map(outVal)),
  };
}

// ---------- API ----------

export function query(tables, sql) {
  const ast = new Parser(tokenize(sql)).parseStatement();

  if (ast.cores.length === 1) {
    return execCore(tables, ast.cores[0], ast.orderBy, ast.limit, ast.offset).rows;
  }

  // Compound: UNION / UNION ALL, avaliados da esquerda para a direita.
  const first = execCore(tables, ast.cores[0], [], null, null);
  const names = first.names;
  let rows = first.rows;
  ast.cores.slice(1).forEach((core, i) => {
    const r = execCore(tables, core, [], null, null);
    if (r.names.length !== names.length) {
      throw new Error('SELECTs to the left and right of UNION do not have the same number of result columns');
    }
    if (ast.ops[i] === 'UNION ALL') {
      rows = rows.concat(r.rows);
    } else {
      rows = uniqBy(rows.concat(r.rows), rowKey);
      rows.sort(cmpLex);
    }
  });

  const order = ast.orderBy.map((term) => {
    const pos = positionalTerm(term.e);
    if (pos !== null) {
      if (pos < 1 || pos > names.length) throw new Error('ORDER BY term out of range');
      return { idx: pos - 1, dir: term.dir };
    }
    const idx = term.e.t === 'col' && term.e.table === null ? names.indexOf(term.e.name) : -1;
    if (idx < 0) throw new Error('ORDER BY term does not match any column in the result set');
    return { idx, dir: term.dir };
  });
  const records = rows.map((out) => ({ out, keys: order.map((o) => out[o.idx]) }));
  return finish(records, order.map((o) => o.dir), ast.limit, ast.offset).map((r) => r.out);
}
