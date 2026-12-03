// Inferência de tipos Hindley-Milner (algoritmo W com unificação destrutiva).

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
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9]/.test(src[j])) j++;
      toks.push({ t: 'int', v: Number(src.slice(i, j)) });
      i = j;
      continue;
    }
    if (/[a-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_']/.test(src[j])) j++;
      const w = src.slice(i, j);
      toks.push(KEYWORDS.has(w) ? { t: w } : { t: 'id', v: w });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '->' || two === '==' || two === '::') { toks.push({ t: two }); i += 2; continue; }
    if ('\\+-*<()[],='.includes(c)) { toks.push({ t: c }); i++; continue; }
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
    const tok = next();
    switch (tok.t) {
      case 'int': return { k: 'int' };
      case 'true': case 'false': return { k: 'bool' };
      case 'id': return { k: 'var', name: tok.v };
      case '(': {
        const a = expr();
        if (peek() === ',') {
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

// ---- Tipos ----
let counter = 0;
const tvar = () => ({ tag: 'var', id: counter++, ref: null });
const tcon = (name) => ({ tag: 'con', name });
const tfun = (a, b) => ({ tag: 'fun', a, b });
const tlist = (e) => ({ tag: 'list', e });
const tpair = (a, b) => ({ tag: 'pair', a, b });
const INT = tcon('Int');
const BOOL = tcon('Bool');

function prune(t) {
  while (t.tag === 'var' && t.ref) t = t.ref;
  return t;
}

function occurs(v, t) {
  t = prune(t);
  if (t === v) return true;
  switch (t.tag) {
    case 'fun': case 'pair': return occurs(v, t.a) || occurs(v, t.b);
    case 'list': return occurs(v, t.e);
    default: return false;
  }
}

function unify(x, y) {
  x = prune(x); y = prune(y);
  if (x === y) return;
  if (x.tag === 'var') {
    if (occurs(x, y)) throw new TypeError('tipo infinito (occurs check)');
    x.ref = y;
    return;
  }
  if (y.tag === 'var') return unify(y, x);
  if (x.tag !== y.tag) throw new TypeError(`não unifica ${show(x)} com ${show(y)}`);
  switch (x.tag) {
    case 'con':
      if (x.name !== y.name) throw new TypeError(`não unifica ${x.name} com ${y.name}`);
      return;
    case 'fun': case 'pair':
      unify(x.a, y.a); unify(x.b, y.b); return;
    case 'list':
      unify(x.e, y.e); return;
  }
}

function freeVars(t, acc) {
  t = prune(t);
  switch (t.tag) {
    case 'var': acc.add(t); break;
    case 'fun': case 'pair': freeVars(t.a, acc); freeVars(t.b, acc); break;
    case 'list': freeVars(t.e, acc); break;
  }
  return acc;
}

// Esquemas: { vars: Set<tvar>, type }
const mono = (type) => ({ vars: new Set(), type });

function instantiate(s) {
  if (s.vars.size === 0) return s.type;
  const map = new Map();
  for (const v of s.vars) map.set(v, tvar());
  const go = (t) => {
    t = prune(t);
    switch (t.tag) {
      case 'var': return map.get(t) || t;
      case 'fun': return tfun(go(t.a), go(t.b));
      case 'pair': return tpair(go(t.a), go(t.b));
      case 'list': return tlist(go(t.e));
      default: return t;
    }
  };
  return go(s.type);
}

function envFree(env) {
  const acc = new Set();
  for (const s of env.values()) {
    const fv = freeVars(s.type, new Set());
    for (const v of fv) if (!s.vars.has(v)) acc.add(v);
  }
  return acc;
}

function generalize(env, t) {
  const ef = envFree(env);
  const vars = new Set();
  for (const v of freeVars(t, new Set())) if (!ef.has(v)) vars.add(v);
  return { vars, type: t };
}

function poly(build) {
  const vs = [tvar(), tvar()];
  return { vars: new Set(vs), type: build(...vs) };
}

function initialEnv() {
  return new Map([
    ['fst', poly((a, b) => tfun(tpair(a, b), a))],
    ['snd', poly((a, b) => tfun(tpair(a, b), b))],
    ['head', poly((a) => tfun(tlist(a), a))],
    ['tail', poly((a) => tfun(tlist(a), tlist(a)))],
    ['isNil', poly((a) => tfun(tlist(a), BOOL))],
    ['not', mono(tfun(BOOL, BOOL))],
  ]);
}

const extend = (env, name, s) => new Map(env).set(name, s);

function infer_(env, e) {
  switch (e.k) {
    case 'int': return INT;
    case 'bool': return BOOL;
    case 'var': {
      const s = env.get(e.name);
      if (!s) throw new TypeError(`variável não definida: ${e.name}`);
      return instantiate(s);
    }
    case 'lam': {
      const a = tvar();
      const body = infer_(extend(env, e.x, mono(a)), e.body);
      return tfun(a, body);
    }
    case 'app': {
      const f = infer_(env, e.f);
      const a = infer_(env, e.a);
      const r = tvar();
      unify(f, tfun(a, r));
      return r;
    }
    case 'let': {
      const t1 = infer_(env, e.e1);
      return infer_(extend(env, e.name, generalize(env, t1)), e.e2);
    }
    case 'letrec': {
      const a = tvar();
      const t1 = infer_(extend(env, e.name, mono(a)), e.e1);
      unify(a, t1);
      return infer_(extend(env, e.name, generalize(env, t1)), e.e2);
    }
    case 'if': {
      unify(infer_(env, e.c), BOOL);
      const a = infer_(env, e.a);
      unify(a, infer_(env, e.b));
      return a;
    }
    case 'pair':
      return tpair(infer_(env, e.a), infer_(env, e.b));
    case 'list': {
      const el = tvar();
      for (const it of e.items) unify(el, infer_(env, it));
      return tlist(el);
    }
    case 'bin': {
      const l = infer_(env, e.l);
      const r = infer_(env, e.r);
      switch (e.op) {
        case '+': case '-': case '*':
          unify(l, INT); unify(r, INT); return INT;
        case '<':
          unify(l, INT); unify(r, INT); return BOOL;
        case '==':
          unify(l, r); return BOOL;
        case '::':
          unify(r, tlist(l)); return r;
      }
    }
  }
  throw new Error('nó desconhecido');
}

function show(t, names) {
  const go = (t, leftOfArrow) => {
    t = prune(t);
    switch (t.tag) {
      case 'con': return t.name;
      case 'var': {
        if (!names) return `t${t.id}`;
        if (!names.has(t)) {
          let n = names.size, s = '';
          do { s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
          names.set(t, s);
        }
        return names.get(t);
      }
      case 'list': return `[${go(t.e, false)}]`;
      case 'pair': return `(${go(t.a, false)}, ${go(t.b, false)})`;
      case 'fun': {
        const s = `${go(t.a, true)} -> ${go(t.b, false)}`;
        return leftOfArrow ? `(${s})` : s;
      }
    }
  };
  return go(t, false);
}

export function infer(source) {
  const ast = parse(String(source));
  const t = infer_(initialEnv(), ast);
  return show(t, new Map());
}
