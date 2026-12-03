// Inferência de tipos Hindley-Milner (algoritmo W com níveis e unificação destrutiva).

const KEYWORDS = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);

// ---------- Léxico ----------
function tokenize(src) {
  const toks = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (c === '-' && src[i + 1] === '-') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < n && /[0-9]/.test(src[j])) j++;
      toks.push({ t: 'int', v: Number(src.slice(i, j)), pos: i });
      i = j;
      continue;
    }
    if (/[a-z_]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_']/.test(src[j])) j++;
      const w = src.slice(i, j);
      toks.push(KEYWORDS.has(w) ? { t: w, pos: i } : { t: 'id', v: w, pos: i });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '->' || two === '==' || two === '::') {
      toks.push({ t: two, pos: i });
      i += 2;
      continue;
    }
    if ('\\=+-*<()[],'.includes(c)) {
      toks.push({ t: c, pos: i });
      i++;
      continue;
    }
    throw new SyntaxError(`caractere inesperado '${c}' na posição ${i}`);
  }
  toks.push({ t: 'eof', pos: n });
  return toks;
}

// ---------- Sintaxe ----------
function parse(src) {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const expect = (t) => {
    const tk = next();
    if (tk.t !== t) throw new SyntaxError(`esperado '${t}', encontrado '${tk.t}' na posição ${tk.pos}`);
    return tk;
  };
  const ATOM_START = new Set(['int', 'id', 'true', 'false', '(', '[']);

  function expr() {
    const tk = peek();
    if (tk.t === 'let') {
      next();
      let rec = false;
      if (peek().t === 'rec') { next(); rec = true; }
      const name = expect('id').v;
      expect('=');
      const e1 = expr();
      expect('in');
      const e2 = expr();
      return { k: rec ? 'letrec' : 'let', name, e1, e2 };
    }
    if (tk.t === '\\') {
      next();
      const params = [expect('id').v];
      while (peek().t === 'id') params.push(next().v);
      expect('->');
      let body = expr();
      for (let i = params.length - 1; i >= 0; i--) body = { k: 'lam', param: params[i], body };
      return body;
    }
    if (tk.t === 'if') {
      next();
      const c = expr();
      expect('then');
      const t = expr();
      expect('else');
      const e = expr();
      return { k: 'if', c, t, e };
    }
    return cmp();
  }

  function cmp() {
    const l = cons();
    const t = peek().t;
    if (t === '==' || t === '<') {
      next();
      const r = cons();
      const t2 = peek().t;
      if (t2 === '==' || t2 === '<') throw new SyntaxError(`operador de comparação não associativo na posição ${peek().pos}`);
      return { k: 'bin', op: t, l, r };
    }
    return l;
  }

  function cons() {
    const l = add();
    if (peek().t === '::') {
      next();
      return { k: 'bin', op: '::', l, r: cons() };
    }
    return l;
  }

  function add() {
    let l = mul();
    while (peek().t === '+' || peek().t === '-') {
      const op = next().t;
      l = { k: 'bin', op, l, r: mul() };
    }
    return l;
  }

  function mul() {
    let l = app();
    while (peek().t === '*') {
      next();
      l = { k: 'bin', op: '*', l, r: app() };
    }
    return l;
  }

  function app() {
    let f = atom();
    while (ATOM_START.has(peek().t)) f = { k: 'app', f, a: atom() };
    return f;
  }

  function atom() {
    const tk = next();
    switch (tk.t) {
      case 'int': return { k: 'int', v: tk.v };
      case 'true': return { k: 'bool', v: true };
      case 'false': return { k: 'bool', v: false };
      case 'id': return { k: 'var', name: tk.v };
      case '(': {
        const a = expr();
        if (peek().t === ',') {
          next();
          const b = expr();
          expect(')');
          return { k: 'pair', a, b };
        }
        expect(')');
        return a;
      }
      case '[': {
        const items = [];
        if (peek().t !== ']') {
          items.push(expr());
          while (peek().t === ',') { next(); items.push(expr()); }
        }
        expect(']');
        return { k: 'list', items };
      }
      default:
        throw new SyntaxError(`token inesperado '${tk.t}' na posição ${tk.pos}`);
    }
  }

  const e = expr();
  if (peek().t !== 'eof') throw new SyntaxError(`token inesperado '${peek().t}' na posição ${peek().pos}`);
  return e;
}

// ---------- Tipos ----------
// { tag:'var', id, level, ref } | { tag:'con', name } | { tag:'fn', a, r } | { tag:'list', e } | { tag:'pair', a, b }
// Esquemas: { vars: Set<var obj>, type } – variáveis genéricas marcadas por level = GENERIC.
const GENERIC = Infinity;
let counter = 0;
const INT = { tag: 'con', name: 'Int' };
const BOOL = { tag: 'con', name: 'Bool' };
const newVar = (level) => ({ tag: 'var', id: counter++, level, ref: null });
const fn = (a, r) => ({ tag: 'fn', a, r });
const list = (e) => ({ tag: 'list', e });
const pair = (a, b) => ({ tag: 'pair', a, b });

function prune(t) {
  while (t.tag === 'var' && t.ref) t = t.ref;
  return t;
}

function occursAdjust(v, t) {
  t = prune(t);
  switch (t.tag) {
    case 'var':
      if (t === v) throw new TypeError('tipo infinito (verificação de ocorrência)');
      if (t.level > v.level) t.level = v.level;
      return;
    case 'con': return;
    case 'fn': occursAdjust(v, t.a); occursAdjust(v, t.r); return;
    case 'list': occursAdjust(v, t.e); return;
    case 'pair': occursAdjust(v, t.a); occursAdjust(v, t.b); return;
  }
}

function unify(a, b) {
  a = prune(a);
  b = prune(b);
  if (a === b) return;
  if (a.tag === 'var') { occursAdjust(a, b); a.ref = b; return; }
  if (b.tag === 'var') { occursAdjust(b, a); b.ref = a; return; }
  if (a.tag !== b.tag) throw new TypeError(`tipos incompatíveis: ${show(a)} e ${show(b)}`);
  switch (a.tag) {
    case 'con':
      if (a.name !== b.name) throw new TypeError(`tipos incompatíveis: ${a.name} e ${b.name}`);
      return;
    case 'fn': unify(a.a, b.a); unify(a.r, b.r); return;
    case 'list': unify(a.e, b.e); return;
    case 'pair': unify(a.a, b.a); unify(a.b, b.b); return;
  }
}

// Generaliza: copia o tipo, transformando variáveis com nível > level em genéricas.
function generalize(t, level) {
  t = prune(t);
  switch (t.tag) {
    case 'var':
      if (t.level > level) t.level = GENERIC;
      return t;
    case 'con': return t;
    case 'fn': generalize(t.a, level); generalize(t.r, level); return t;
    case 'list': generalize(t.e, level); return t;
    case 'pair': generalize(t.a, level); generalize(t.b, level); return t;
  }
}

function instantiate(t, level, map = new Map()) {
  t = prune(t);
  switch (t.tag) {
    case 'var':
      if (t.level === GENERIC) {
        if (!map.has(t)) map.set(t, newVar(level));
        return map.get(t);
      }
      return t;
    case 'con': return t;
    case 'fn': return fn(instantiate(t.a, level, map), instantiate(t.r, level, map));
    case 'list': return list(instantiate(t.e, level, map));
    case 'pair': return pair(instantiate(t.a, level, map), instantiate(t.b, level, map));
  }
}

function genericVar() { return { tag: 'var', id: counter++, level: GENERIC, ref: null }; }

function builtins() {
  const env = new Map();
  const a = genericVar(), b = genericVar();
  env.set('fst', fn(pair(a, b), a));
  const c = genericVar(), d = genericVar();
  env.set('snd', fn(pair(c, d), d));
  const e = genericVar();
  env.set('head', fn(list(e), e));
  const f = genericVar();
  env.set('tail', fn(list(f), list(f)));
  const g = genericVar();
  env.set('isNil', fn(list(g), BOOL));
  env.set('not', fn(BOOL, BOOL));
  return env;
}

function extend(env, name, t) {
  const m = new Map(env);
  m.set(name, t);
  return m;
}

function inferExpr(e, env, level) {
  switch (e.k) {
    case 'int': return INT;
    case 'bool': return BOOL;
    case 'var': {
      if (!env.has(e.name)) throw new TypeError(`variável não definida: ${e.name}`);
      return instantiate(env.get(e.name), level);
    }
    case 'lam': {
      const pt = newVar(level);
      const bt = inferExpr(e.body, extend(env, e.param, pt), level);
      return fn(pt, bt);
    }
    case 'app': {
      const ft = inferExpr(e.f, env, level);
      const at = inferExpr(e.a, env, level);
      const rt = newVar(level);
      unify(ft, fn(at, rt));
      return rt;
    }
    case 'let': {
      const t1 = inferExpr(e.e1, env, level + 1);
      generalize(t1, level);
      return inferExpr(e.e2, extend(env, e.name, t1), level);
    }
    case 'letrec': {
      const fv = newVar(level + 1);
      const t1 = inferExpr(e.e1, extend(env, e.name, fv), level + 1);
      unify(fv, t1);
      generalize(fv, level);
      return inferExpr(e.e2, extend(env, e.name, fv), level);
    }
    case 'if': {
      unify(inferExpr(e.c, env, level), BOOL);
      const t = inferExpr(e.t, env, level);
      unify(t, inferExpr(e.e, env, level));
      return t;
    }
    case 'pair':
      return pair(inferExpr(e.a, env, level), inferExpr(e.b, env, level));
    case 'list': {
      const el = newVar(level);
      for (const it of e.items) unify(el, inferExpr(it, env, level));
      return list(el);
    }
    case 'bin': {
      const lt = inferExpr(e.l, env, level);
      const rt = inferExpr(e.r, env, level);
      switch (e.op) {
        case '+': case '-': case '*':
          unify(lt, INT); unify(rt, INT); return INT;
        case '<':
          unify(lt, INT); unify(rt, INT); return BOOL;
        case '==':
          unify(lt, rt); return BOOL;
        case '::':
          unify(list(lt), rt); return rt;
      }
    }
  }
  throw new Error('nó desconhecido');
}

// ---------- Impressão ----------
function varName(i) {
  let s = '';
  i++;
  while (i > 0) { i--; s = String.fromCharCode(97 + (i % 26)) + s; i = Math.floor(i / 26); }
  return s;
}

function show(t, names = new Map()) {
  t = prune(t);
  switch (t.tag) {
    case 'var':
      if (!names.has(t)) names.set(t, varName(names.size));
      return names.get(t);
    case 'con': return t.name;
    case 'list': return `[${show(t.e, names)}]`;
    case 'pair': return `(${show(t.a, names)}, ${show(t.b, names)})`;
    case 'fn': {
      const l = prune(t.a);
      const ls = show(l, names);
      const left = l.tag === 'fn' ? `(${ls})` : ls;
      return `${left} -> ${show(t.r, names)}`;
    }
  }
}

export function infer(source) {
  const ast = parse(String(source));
  const t = inferExpr(ast, builtins(), 1);
  return show(t);
}
