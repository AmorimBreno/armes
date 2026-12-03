// Inferência de tipos Hindley-Milner (algoritmo W com substituição destrutiva).

const KEYWORDS = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);

// ---------- Léxico ----------
function tokenize(src) {
  const toks = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (src.startsWith('--', i)) {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < n && /[0-9]/.test(src[j])) j++;
      toks.push({ t: 'int', v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (/[a-z_]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_']/.test(src[j])) j++;
      const w = src.slice(i, j);
      toks.push(KEYWORDS.has(w) ? { t: w } : { t: 'id', v: w });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '->' || two === '==' || two === '::') { toks.push({ t: two }); i += 2; continue; }
    if ('\\=+-*<()[],'.includes(c)) { toks.push({ t: c }); i++; continue; }
    throw new SyntaxError(`caractere inesperado '${c}' na posição ${i}`);
  }
  toks.push({ t: 'eof' });
  return toks;
}

// ---------- Sintaxe ----------
function parse(src) {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p].t;
  const next = () => toks[p++];
  const expect = (t) => {
    if (toks[p].t !== t) throw new SyntaxError(`esperado '${t}', encontrado '${toks[p].t}'`);
    return toks[p++];
  };
  const ATOM_START = new Set(['int', 'true', 'false', 'id', '(', '[']);

  function expr() {
    const t = peek();
    if (t === 'let') {
      next();
      let rec = false;
      if (peek() === 'rec') { next(); rec = true; }
      const name = expect('id').v;
      expect('=');
      const e1 = expr();
      expect('in');
      const e2 = expr();
      return { k: rec ? 'letrec' : 'let', name, e1, e2 };
    }
    if (t === '\\') {
      next();
      const params = [expect('id').v];
      while (peek() === 'id') params.push(next().v);
      expect('->');
      let body = expr();
      for (let i = params.length - 1; i >= 0; i--) body = { k: 'lam', x: params[i], body };
      return body;
    }
    if (t === 'if') {
      next();
      const c = expr();
      expect('then');
      const a = expr();
      expect('else');
      const b = expr();
      return { k: 'if', c, a, b };
    }
    return cmp();
  }
  function cmp() {
    const l = cons();
    if (peek() === '==' || peek() === '<') {
      const op = next().t;
      const r = cons();
      if (peek() === '==' || peek() === '<') throw new SyntaxError('operador de comparação não associativo');
      return { k: 'bin', op, l, r };
    }
    return l;
  }
  function cons() {
    const l = add();
    if (peek() === '::') { next(); return { k: 'bin', op: '::', l, r: cons() }; }
    return l;
  }
  function add() {
    let l = mul();
    while (peek() === '+' || peek() === '-') { const op = next().t; l = { k: 'bin', op, l, r: mul() }; }
    return l;
  }
  function mul() {
    let l = app();
    while (peek() === '*') { next(); l = { k: 'bin', op: '*', l, r: app() }; }
    return l;
  }
  function app() {
    let f = atom();
    while (ATOM_START.has(peek())) f = { k: 'app', f, a: atom() };
    return f;
  }
  function atom() {
    const tok = next();
    switch (tok.t) {
      case 'int': return { k: 'int' };
      case 'true': case 'false': return { k: 'bool' };
      case 'id': return { k: 'var', name: tok.v };
      case '(': {
        const e = expr();
        if (peek() === ',') {
          next();
          const e2 = expr();
          expect(')');
          return { k: 'pair', a: e, b: e2 };
        }
        expect(')');
        return e;
      }
      case '[': {
        const items = [];
        if (peek() !== ']') {
          items.push(expr());
          while (peek() === ',') { next(); items.push(expr()); }
        }
        expect(']');
        return { k: 'list', items };
      }
      default:
        throw new SyntaxError(`token inesperado '${tok.t}'`);
    }
  }

  const e = expr();
  if (peek() !== 'eof') throw new SyntaxError(`token inesperado '${peek()}'`);
  return e;
}

// ---------- Tipos ----------
let counter = 0;
const newVar = (level) => ({ tag: 'var', id: counter++, ref: null, level });
const INT = { tag: 'con', name: 'Int' };
const BOOL = { tag: 'con', name: 'Bool' };
const fn = (a, b) => ({ tag: 'fn', a, b });
const list = (t) => ({ tag: 'list', t });
const pair = (a, b) => ({ tag: 'pair', a, b });

function prune(t) {
  while (t.tag === 'var' && t.ref) t = t.ref;
  return t;
}

function occursAdjust(v, t) {
  t = prune(t);
  switch (t.tag) {
    case 'var':
      if (t === v) throw new TypeError('tipo infinito (occurs check)');
      if (t.level > v.level) t.level = v.level;
      return;
    case 'con': return;
    case 'list': return occursAdjust(v, t.t);
    default: occursAdjust(v, t.a); occursAdjust(v, t.b);
  }
}

function unify(x, y) {
  x = prune(x); y = prune(y);
  if (x === y) return;
  if (x.tag === 'var') { occursAdjust(x, y); x.ref = y; return; }
  if (y.tag === 'var') { occursAdjust(y, x); y.ref = x; return; }
  if (x.tag !== y.tag) throw new TypeError('tipos incompatíveis');
  switch (x.tag) {
    case 'con':
      if (x.name !== y.name) throw new TypeError(`tipos incompatíveis: ${x.name} e ${y.name}`);
      return;
    case 'list': return unify(x.t, y.t);
    default: unify(x.a, y.a); unify(x.b, y.b);
  }
}

// Esquema: { vars: Set<var>, t }. Generaliza variáveis com nível > level.
function generalize(t, level) {
  const vars = new Set();
  (function walk(t) {
    t = prune(t);
    if (t.tag === 'var') { if (t.level > level) vars.add(t); }
    else if (t.tag === 'list') walk(t.t);
    else if (t.tag !== 'con') { walk(t.a); walk(t.b); }
  })(t);
  return { vars, t };
}

function instantiate(s, level) {
  if (s.vars.size === 0) return s.t;
  const map = new Map();
  return (function copy(t) {
    t = prune(t);
    switch (t.tag) {
      case 'var':
        if (s.vars.has(t)) {
          if (!map.has(t)) map.set(t, newVar(level));
          return map.get(t);
        }
        return t;
      case 'con': return t;
      case 'list': return list(copy(t.t));
      case 'fn': return fn(copy(t.a), copy(t.b));
      case 'pair': return pair(copy(t.a), copy(t.b));
    }
  })(s.t);
}

const mono = (t) => ({ vars: new Set(), t });

function poly(build) {
  const a = newVar(1), b = newVar(1);
  return generalize(build(a, b), 0);
}

function initialEnv() {
  const env = new Map();
  env.set('fst', poly((a, b) => fn(pair(a, b), a)));
  env.set('snd', poly((a, b) => fn(pair(a, b), b)));
  env.set('head', poly((a) => fn(list(a), a)));
  env.set('tail', poly((a) => fn(list(a), list(a))));
  env.set('isNil', poly((a) => fn(list(a), BOOL)));
  env.set('not', mono(fn(BOOL, BOOL)));
  return env;
}

function extend(env, name, scheme) {
  const e = new Map(env);
  e.set(name, scheme);
  return e;
}

function inferExpr(env, e, level) {
  switch (e.k) {
    case 'int': return INT;
    case 'bool': return BOOL;
    case 'var': {
      const s = env.get(e.name);
      if (!s) throw new TypeError(`variável não definida: ${e.name}`);
      return instantiate(s, level);
    }
    case 'lam': {
      const tv = newVar(level);
      const body = inferExpr(extend(env, e.x, mono(tv)), e.body, level);
      return fn(tv, body);
    }
    case 'app': {
      const tf = inferExpr(env, e.f, level);
      const ta = inferExpr(env, e.a, level);
      const r = newVar(level);
      unify(tf, fn(ta, r));
      return r;
    }
    case 'let': {
      const t1 = inferExpr(env, e.e1, level + 1);
      return inferExpr(extend(env, e.name, generalize(t1, level)), e.e2, level);
    }
    case 'letrec': {
      const tv = newVar(level + 1);
      const t1 = inferExpr(extend(env, e.name, mono(tv)), e.e1, level + 1);
      unify(tv, t1);
      return inferExpr(extend(env, e.name, generalize(t1, level)), e.e2, level);
    }
    case 'if': {
      unify(inferExpr(env, e.c, level), BOOL);
      const a = inferExpr(env, e.a, level);
      const b = inferExpr(env, e.b, level);
      unify(a, b);
      return a;
    }
    case 'pair':
      return pair(inferExpr(env, e.a, level), inferExpr(env, e.b, level));
    case 'list': {
      const el = newVar(level);
      for (const it of e.items) unify(el, inferExpr(env, it, level));
      return list(el);
    }
    case 'bin': {
      const l = inferExpr(env, e.l, level);
      const r = inferExpr(env, e.r, level);
      switch (e.op) {
        case '+': case '-': case '*':
          unify(l, INT); unify(r, INT); return INT;
        case '<':
          unify(l, INT); unify(r, INT); return BOOL;
        case '==':
          unify(l, r); return BOOL;
        case '::':
          unify(r, list(l)); return r;
      }
    }
  }
  throw new Error('nó desconhecido');
}

// ---------- Impressão ----------
function show(t) {
  const names = new Map();
  const nameOf = (v) => {
    if (!names.has(v)) {
      let i = names.size, s = '';
      do { s = String.fromCharCode(97 + (i % 26)) + s; i = Math.floor(i / 26) - 1; } while (i >= 0);
      names.set(v, s);
    }
    return names.get(v);
  };
  function go(t, leftOfArrow) {
    t = prune(t);
    switch (t.tag) {
      case 'var': return nameOf(t);
      case 'con': return t.name;
      case 'list': return `[${go(t.t, false)}]`;
      case 'pair': { const a = go(t.a, false); return `(${a}, ${go(t.b, false)})`; }
      case 'fn': {
        const a = go(t.a, true);
        const s = `${a} -> ${go(t.b, false)}`;
        return leftOfArrow ? `(${s})` : s;
      }
    }
  }
  return go(t, false);
}

export function infer(source) {
  const ast = parse(String(source));
  counter = 0;
  const t = inferExpr(initialEnv(), ast, 1);
  return show(t);
}
