// Inferência de tipos Hindley-Milner (algoritmo W com substituição destrutiva).

const KEYWORDS = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);

function tokenize(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (src.startsWith('--', i)) {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '->' || two === '::' || two === '==') { toks.push({ t: two }); i += 2; continue; }
    if ('\\=+-*<()[],'.includes(c)) { toks.push({ t: c }); i++; continue; }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9]/.test(src[j])) j++;
      toks.push({ t: 'int', v: Number(src.slice(i, j)) });
      i = j; continue;
    }
    if (/[a-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_']/.test(src[j])) j++;
      const w = src.slice(i, j);
      toks.push(KEYWORDS.has(w) ? { t: w } : { t: 'id', v: w });
      i = j; continue;
    }
    throw new SyntaxError(`caractere inesperado '${c}' na posição ${i}`);
  }
  toks.push({ t: 'eof' });
  return toks;
}

function parse(src) {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p].t;
  const next = () => toks[p++];
  const expect = (t) => {
    if (peek() !== t) throw new SyntaxError(`esperado '${t}', encontrado '${peek()}'`);
    return next();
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
      const c = expr(); expect('then');
      const a = expr(); expect('else');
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
    const tk = next();
    switch (tk.t) {
      case 'int': return { k: 'int' };
      case 'true': case 'false': return { k: 'bool' };
      case 'id': return { k: 'var', name: tk.v };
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
      default: throw new SyntaxError(`token inesperado '${tk.t}'`);
    }
  }
  const e = expr();
  if (peek() !== 'eof') throw new SyntaxError(`token inesperado '${peek()}'`);
  return e;
}

// ---- Tipos ----
// { k:'var', id, ref:null|type, level } | { k:'con', name, args:[] }
let counter = 0;
const newVar = (level) => ({ k: 'var', id: counter++, ref: null, level });
const con = (name, ...args) => ({ k: 'con', name, args });
const INT = con('Int'), BOOL = con('Bool');
const fn = (a, b) => con('->', a, b);
const list = (a) => con('[]', a);
const pair = (a, b) => con(',', a, b);

function prune(t) {
  while (t.k === 'var' && t.ref) t = t.ref;
  return t;
}

function occursAdjust(v, t) {
  t = prune(t);
  if (t.k === 'var') {
    if (t === v) throw new TypeError('tipo infinito (occurs check)');
    if (t.level > v.level) t.level = v.level;
    return;
  }
  for (const a of t.args) occursAdjust(v, a);
}

function unify(a, b) {
  a = prune(a); b = prune(b);
  if (a === b) return;
  if (a.k === 'var') { occursAdjust(a, b); a.ref = b; return; }
  if (b.k === 'var') { occursAdjust(b, a); b.ref = a; return; }
  if (a.name !== b.name || a.args.length !== b.args.length)
    throw new TypeError(`tipos incompatíveis: ${show(a)} e ${show(b)}`);
  for (let i = 0; i < a.args.length; i++) unify(a.args[i], b.args[i]);
}

// Esquema: { vars: Set<var>, type }
function generalize(t, level) {
  const vars = new Set();
  (function go(t) {
    t = prune(t);
    if (t.k === 'var') { if (t.level > level) vars.add(t); return; }
    t.args.forEach(go);
  })(t);
  return { vars, type: t };
}

function instantiate(s, level) {
  if (s.vars.size === 0) return s.type;
  const map = new Map();
  const go = (t) => {
    t = prune(t);
    if (t.k === 'var') {
      if (!s.vars.has(t)) return t;
      if (!map.has(t)) map.set(t, newVar(level));
      return map.get(t);
    }
    return t.args.length ? con(t.name, ...t.args.map(go)) : t;
  };
  return go(s.type);
}

const mono = (t) => ({ vars: new Set(), type: t });

function builtins() {
  const poly = (f) => { const t = f(newVar(1), newVar(1)); return generalize(t, 0); };
  return new Map([
    ['fst', poly((a, b) => fn(pair(a, b), a))],
    ['snd', poly((a, b) => fn(pair(a, b), b))],
    ['head', poly((a) => fn(list(a), a))],
    ['tail', poly((a) => fn(list(a), list(a)))],
    ['isNil', poly((a) => fn(list(a), BOOL))],
    ['not', mono(fn(BOOL, BOOL))],
  ]);
}

function infer_(e, env, level) {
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
      const env2 = new Map(env); env2.set(e.x, mono(tv));
      return fn(tv, infer_(e.body, env2, level));
    }
    case 'app': {
      const tf = infer_(e.f, env, level);
      const ta = infer_(e.a, env, level);
      const tr = newVar(level);
      unify(tf, fn(ta, tr));
      return tr;
    }
    case 'let': {
      const t1 = infer_(e.e1, env, level + 1);
      const env2 = new Map(env); env2.set(e.name, generalize(t1, level));
      return infer_(e.e2, env2, level);
    }
    case 'letrec': {
      const tv = newVar(level + 1);
      const envR = new Map(env); envR.set(e.name, mono(tv));
      const t1 = infer_(e.e1, envR, level + 1);
      unify(tv, t1);
      const env2 = new Map(env); env2.set(e.name, generalize(t1, level));
      return infer_(e.e2, env2, level);
    }
    case 'if': {
      unify(infer_(e.c, env, level), BOOL);
      const ta = infer_(e.a, env, level);
      unify(ta, infer_(e.b, env, level));
      return ta;
    }
    case 'pair': return pair(infer_(e.a, env, level), infer_(e.b, env, level));
    case 'list': {
      const tv = newVar(level);
      for (const it of e.items) unify(tv, infer_(it, env, level));
      return list(tv);
    }
    case 'bin': {
      const l = infer_(e.l, env, level), r = infer_(e.r, env, level);
      switch (e.op) {
        case '+': case '-': case '*': unify(l, INT); unify(r, INT); return INT;
        case '<': unify(l, INT); unify(r, INT); return BOOL;
        case '==': unify(l, r); return BOOL;
        case '::': unify(list(l), r); return r;
      }
    }
  }
  throw new Error('nó desconhecido');
}

function show(t, names = new Map()) {
  const name = (v) => {
    if (!names.has(v)) {
      let n = names.size, s = '';
      do { s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
      names.set(v, s);
    }
    return names.get(v);
  };
  const go = (t, leftOfArrow) => {
    t = prune(t);
    if (t.k === 'var') return name(t);
    switch (t.name) {
      case '->': {
        const s = `${go(t.args[0], true)} -> ${go(t.args[1], false)}`;
        return leftOfArrow ? `(${s})` : s;
      }
      case '[]': return `[${go(t.args[0], false)}]`;
      case ',': return `(${go(t.args[0], false)}, ${go(t.args[1], false)})`;
      default: return t.name;
    }
  };
  return go(t, false);
}

export function infer(source) {
  const ast = parse(String(source));
  const t = infer_(ast, builtins(), 1);
  return show(t);
}
