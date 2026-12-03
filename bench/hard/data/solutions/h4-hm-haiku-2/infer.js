// Inferência de tipos Hindley-Milner para uma pequena linguagem funcional.
// Sem dependências. Uso: infer(source) -> string com o tipo principal.

// ---------------------------------------------------------------------------
// Léxico
// ---------------------------------------------------------------------------

const KEYWORDS = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);
const SYMBOLS2 = ['->', '==', '::'];
const SYMBOLS1 = '()[],\\=<+-*';

function lex(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (src.startsWith('--', i)) {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    const pos = i;
    const two = src.slice(i, i + 2);
    if (SYMBOLS2.includes(two)) { toks.push({ k: two, pos }); i += 2; continue; }
    if (SYMBOLS1.includes(ch)) { toks.push({ k: ch, pos }); i++; continue; }
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < src.length && /[0-9]/.test(src[j])) j++;
      toks.push({ k: 'int', v: src.slice(i, j), pos });
      i = j;
      continue;
    }
    if (/[a-z_]/.test(ch)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_']/.test(src[j])) j++;
      const w = src.slice(i, j);
      toks.push({ k: KEYWORDS.has(w) ? w : 'id', v: w, pos });
      i = j;
      continue;
    }
    throw new SyntaxError(`caractere inesperado '${ch}' na posição ${i}`);
  }
  toks.push({ k: 'EOF', pos: src.length });
  return toks;
}

// ---------------------------------------------------------------------------
// Sintaxe (descida recursiva, seguindo a gramática do enunciado)
// ---------------------------------------------------------------------------

function parse(src) {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p].k;
  const next = () => toks[p++];
  const describe = (t) => (t.v !== undefined ? t.v : t.k);
  const expect = (k) => {
    if (peek() !== k) {
      const t = toks[p];
      throw new SyntaxError(`esperado '${k}', encontrado '${describe(t)}' na posição ${t.pos}`);
    }
    return next();
  };
  const startsAtom = () => ['int', 'true', 'false', 'id', '(', '['].includes(peek());

  function expr() {
    switch (peek()) {
      case 'let': {
        next();
        const rec = peek() === 'rec';
        if (rec) next();
        const name = expect('id').v;
        expect('=');
        const value = expr();
        expect('in');
        const body = expr();
        return { k: 'let', rec, name, value, body };
      }
      case '\\': {
        next();
        const params = [];
        while (peek() === 'id') params.push(next().v);
        if (params.length === 0) expect('id');
        expect('->');
        let body = expr();
        for (let i = params.length - 1; i >= 0; i--) body = { k: 'lam', param: params[i], body };
        return body;
      }
      case 'if': {
        next();
        const c = expr();
        expect('then');
        const t = expr();
        expect('else');
        const e = expr();
        return { k: 'if', c, t, e };
      }
      default:
        return cmp();
    }
  }

  function cmp() {
    const l = cons();
    if (peek() === '==' || peek() === '<') {
      const op = next().k;
      const r = cons();
      return { k: 'bin', op, l, r };
    }
    return l;
  }

  function cons() {
    const l = add();
    if (peek() === '::') {
      next();
      const r = cons();
      return { k: 'bin', op: '::', l, r };
    }
    return l;
  }

  function add() {
    let l = mul();
    while (peek() === '+' || peek() === '-') {
      const op = next().k;
      const r = mul();
      l = { k: 'bin', op, l, r };
    }
    return l;
  }

  function mul() {
    let l = app();
    while (peek() === '*') {
      next();
      const r = app();
      l = { k: 'bin', op: '*', l, r };
    }
    return l;
  }

  function app() {
    let f = atom();
    while (startsAtom()) {
      f = { k: 'app', f, arg: atom() };
    }
    return f;
  }

  function atom() {
    const t = toks[p];
    switch (t.k) {
      case 'int': next(); return { k: 'int' };
      case 'true': next(); return { k: 'bool' };
      case 'false': next(); return { k: 'bool' };
      case 'id': next(); return { k: 'var', name: t.v };
      case '(': {
        next();
        const e = expr();
        if (peek() === ',') {
          next();
          const b = expr();
          expect(')');
          return { k: 'pair', a: e, b };
        }
        expect(')');
        return e;
      }
      case '[': {
        next();
        const items = [];
        if (peek() !== ']') {
          items.push(expr());
          while (peek() === ',') { next(); items.push(expr()); }
        }
        expect(']');
        return { k: 'list', items };
      }
      default:
        throw new SyntaxError(`expressão esperada, encontrado '${describe(t)}' na posição ${t.pos}`);
    }
  }

  const ast = expr();
  if (peek() !== 'EOF') {
    const t = toks[p];
    throw new SyntaxError(`token inesperado '${describe(t)}' na posição ${t.pos}`);
  }
  return ast;
}

// ---------------------------------------------------------------------------
// Tipos: variáveis (mutáveis, com ref) e construtores (nome + argumentos)
//   Int, Bool           -> c('Int', []), c('Bool', [])
//   [t]                 -> c('[]', [t])
//   (t1, t2)            -> c('(,)', [t1, t2])
//   t1 -> t2            -> c('->', [t1, t2])
// ---------------------------------------------------------------------------

let varCounter = 0;
const tv = () => ({ t: 'v', ref: null, id: ++varCounter });
const con = (name, args = []) => ({ t: 'c', name, args });
const tInt = () => con('Int');
const tBool = () => con('Bool');
const tList = (a) => con('[]', [a]);
const tPair = (a, b) => con('(,)', [a, b]);
const tFn = (a, b) => con('->', [a, b]);

function prune(t) {
  while (t.t === 'v' && t.ref !== null) t = t.ref;
  return t;
}

function occurs(v, t) {
  t = prune(t);
  if (t === v) return true;
  return t.t === 'c' && t.args.some((a) => occurs(v, a));
}

function unify(a, b) {
  a = prune(a);
  b = prune(b);
  if (a === b) return;
  if (a.t === 'v') return bindVar(a, b);
  if (b.t === 'v') return bindVar(b, a);
  if (a.name !== b.name || a.args.length !== b.args.length) {
    throw new TypeError(`tipos incompatíveis: ${showType(a)} e ${showType(b)}`);
  }
  for (let i = 0; i < a.args.length; i++) unify(a.args[i], b.args[i]);
}

function bindVar(v, t) {
  if (occurs(v, t)) {
    throw new TypeError(`tipo infinito: ${showType(v)} ocorre em ${showType(t)}`);
  }
  v.ref = t;
}

function ftv(t, acc = new Set()) {
  t = prune(t);
  if (t.t === 'v') acc.add(t);
  else for (const a of t.args) ftv(a, acc);
  return acc;
}

// Esquema: { vars: Set de variáveis quantificadas, type }. Monotipo: vars vazio.
function mono(type) {
  return { vars: new Set(), type };
}

function envFtv(env) {
  const acc = new Set();
  for (const sch of env.values()) {
    for (const v of ftv(sch.type)) if (!sch.vars.has(v)) acc.add(v);
  }
  return acc;
}

function generalize(type, env) {
  const inEnv = envFtv(env);
  const quantified = [...ftv(type)].filter((v) => !inEnv.has(v));
  return { vars: new Set(quantified), type };
}

function instantiate(sch) {
  if (sch.vars.size === 0) return sch.type;
  const map = new Map();
  for (const v of sch.vars) map.set(v, tv());
  const copy = (t) => {
    t = prune(t);
    if (t.t === 'v') return map.get(t) ?? t;
    return con(t.name, t.args.map(copy));
  };
  return copy(sch.type);
}

// ---------------------------------------------------------------------------
// Impressão: letras atribuídas na ordem da primeira aparição no texto final
// ---------------------------------------------------------------------------

function letter(i) {
  return String.fromCharCode(97 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26)) : '');
}

function showType(type) {
  const names = new Map();
  const name = (v) => {
    if (!names.has(v)) names.set(v, letter(names.size));
    return names.get(v);
  };
  const go = (t) => {
    t = prune(t);
    if (t.t === 'v') return name(t);
    switch (t.name) {
      case '->': {
        const [a, b] = t.args;
        const pa = prune(a);
        const left = pa.t === 'c' && pa.name === '->' ? `(${go(a)})` : go(a);
        return `${left} -> ${go(b)}`;
      }
      case '[]':
        return `[${go(t.args[0])}]`;
      case '(,)': {
        const x = go(t.args[0]);
        return `(${x}, ${go(t.args[1])})`;
      }
      default:
        return t.name;
    }
  };
  return go(type);
}

// ---------------------------------------------------------------------------
// Ambiente inicial e inferência
// ---------------------------------------------------------------------------

function baseEnv() {
  const env = new Map();
  const def = (name, build) => {
    const vars = [];
    const fresh = () => { const v = tv(); vars.push(v); return v; };
    const type = build(fresh);
    env.set(name, { vars: new Set(vars), type });
  };
  def('fst', (v) => { const a = v(), b = v(); return tFn(tPair(a, b), a); });
  def('snd', (v) => { const a = v(), b = v(); return tFn(tPair(a, b), b); });
  def('head', (v) => { const a = v(); return tFn(tList(a), a); });
  def('tail', (v) => { const a = v(); return tFn(tList(a), tList(a)); });
  def('isNil', (v) => { const a = v(); return tFn(tList(a), tBool()); });
  def('not', () => tFn(tBool(), tBool()));
  return env;
}

function infer_(node, env) {
  switch (node.k) {
    case 'int':
      return tInt();
    case 'bool':
      return tBool();
    case 'var': {
      const sch = env.get(node.name);
      if (!sch) throw new TypeError(`variável não definida: ${node.name}`);
      return instantiate(sch);
    }
    case 'lam': {
      const pt = tv();
      const inner = new Map(env).set(node.param, mono(pt));
      return tFn(pt, infer_(node.body, inner));
    }
    case 'app': {
      const tf = infer_(node.f, env);
      const ta = infer_(node.arg, env);
      const r = tv();
      unify(tf, tFn(ta, r));
      return r;
    }
    case 'let': {
      if (!node.rec) {
        const t1 = infer_(node.value, env);
        const sch = generalize(t1, env);
        return infer_(node.body, new Map(env).set(node.name, sch));
      }
      const tf = tv();
      const env1 = new Map(env).set(node.name, mono(tf));
      unify(tf, infer_(node.value, env1));
      const sch = generalize(tf, env);
      return infer_(node.body, new Map(env).set(node.name, sch));
    }
    case 'if': {
      unify(infer_(node.c, env), tBool());
      const tt = infer_(node.t, env);
      const te = infer_(node.e, env);
      unify(tt, te);
      return tt;
    }
    case 'pair':
      return tPair(infer_(node.a, env), infer_(node.b, env));
    case 'list': {
      if (node.items.length === 0) return tList(tv());
      const elem = infer_(node.items[0], env);
      for (const it of node.items.slice(1)) unify(elem, infer_(it, env));
      return tList(elem);
    }
    case 'bin': {
      switch (node.op) {
        case '+':
        case '-':
        case '*':
          unify(infer_(node.l, env), tInt());
          unify(infer_(node.r, env), tInt());
          return tInt();
        case '<':
          unify(infer_(node.l, env), tInt());
          unify(infer_(node.r, env), tInt());
          return tBool();
        case '==': {
          const lt = infer_(node.l, env);
          unify(lt, infer_(node.r, env));
          return tBool();
        }
        case '::': {
          const lt = infer_(node.l, env);
          const rt = infer_(node.r, env);
          unify(rt, tList(lt));
          return tList(lt);
        }
        default:
          throw new Error(`operador desconhecido: ${node.op}`);
      }
    }
    default:
      throw new Error(`nó desconhecido: ${node.k}`);
  }
}

export function infer(source) {
  const ast = parse(source);
  const type = infer_(ast, baseEnv());
  return showType(type);
}
