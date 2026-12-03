const KW = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);

function lex(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && src[i + 1] === '-') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (/[0-9]/.test(c)) {
      let j = i; while (j < src.length && /[0-9]/.test(src[j])) j++;
      if (j < src.length && /[A-Za-z_']/.test(src[j])) throw new SyntaxError('número inválido');
      toks.push({ t: 'int', v: src.slice(i, j) }); i = j; continue;
    }
    if (/[a-z_]/.test(c)) {
      let j = i; while (j < src.length && /[A-Za-z0-9_']/.test(src[j])) j++;
      const w = src.slice(i, j);
      toks.push(KW.has(w) ? { t: w } : { t: 'id', v: w }); i = j; continue;
    }
    const two = src.slice(i, i + 2);
    if (['->', '==', '::'].includes(two)) { toks.push({ t: two }); i += 2; continue; }
    if ('\\=<+-*(),[]'.includes(c)) { toks.push({ t: c }); i++; continue; }
    throw new SyntaxError(`caractere inesperado '${c}'`);
  }
  toks.push({ t: 'eof' });
  return toks;
}

function parse(src) {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p].t;
  const eat = (t) => {
    if (toks[p].t !== t) throw new SyntaxError(`esperado '${t}', obtido '${toks[p].t}'`);
    return toks[p++];
  };
  const bin = (op, l, r) => ({ k: 'app', f: { k: 'app', f: { k: 'var', n: op }, a: l }, a: r });
  function expr() {
    const t = peek();
    if (t === 'let') {
      p++;
      let rec = false;
      if (peek() === 'rec') { p++; rec = true; }
      const n = eat('id').v; eat('=');
      const e1 = expr(); eat('in');
      return { k: rec ? 'letrec' : 'let', n, e1, e2: expr() };
    }
    if (t === '\\') {
      p++;
      const ps = [];
      while (peek() === 'id') ps.push(toks[p++].v);
      if (!ps.length) throw new SyntaxError('lambda sem parâmetros');
      eat('->');
      let b = expr();
      for (let i = ps.length - 1; i >= 0; i--) b = { k: 'lam', n: ps[i], b };
      return b;
    }
    if (t === 'if') {
      p++;
      const c = expr(); eat('then'); const a = expr(); eat('else');
      return { k: 'if', c, a, b: expr() };
    }
    return cmp();
  }
  function cmp() {
    const l = cons();
    if (peek() === '==' || peek() === '<') {
      const op = toks[p++].t;
      return bin(op, l, cons());
    }
    return l;
  }
  function cons() {
    const l = add();
    if (peek() === '::') { p++; return bin('::', l, cons()); }
    return l;
  }
  function add() {
    let l = mul();
    while (peek() === '+' || peek() === '-') { const op = toks[p++].t; l = bin(op, l, mul()); }
    return l;
  }
  function mul() {
    let l = app();
    while (peek() === '*') { p++; l = bin('*', l, app()); }
    return l;
  }
  const startsAtom = () => ['int', 'true', 'false', 'id', '(', '['].includes(peek());
  function app() {
    let f = atom();
    while (startsAtom()) f = { k: 'app', f, a: atom() };
    return f;
  }
  function atom() {
    const t = peek();
    if (t === 'int') { p++; return { k: 'lit', ty: 'Int' }; }
    if (t === 'true' || t === 'false') { p++; return { k: 'lit', ty: 'Bool' }; }
    if (t === 'id') return { k: 'var', n: toks[p++].v };
    if (t === '(') {
      p++;
      const e = expr();
      if (peek() === ',') { p++; const e2 = expr(); eat(')'); return { k: 'pair', a: e, b: e2 }; }
      eat(')');
      return e;
    }
    if (t === '[') {
      p++;
      const items = [];
      if (peek() !== ']') {
        items.push(expr());
        while (peek() === ',') { p++; items.push(expr()); }
      }
      eat(']');
      return { k: 'list', items };
    }
    throw new SyntaxError(`token inesperado '${t}'`);
  }
  const e = expr();
  eat('eof');
  return e;
}

// tipos: {k:'var',ref:null|type,id,level} | {k:'con',n,args}
let counter = 0;
const tv = (level) => ({ k: 'var', ref: null, id: counter++, level });
const con = (n, ...args) => ({ k: 'con', n, args });
const Int = con('Int'), Bool = con('Bool');
const fn = (a, b) => con('->', a, b);
const list = (a) => con('[]', a);
const pair = (a, b) => con(',', a, b);

function prune(t) {
  while (t.k === 'var' && t.ref) t = t.ref;
  return t;
}
function occursAdjust(v, t) {
  t = prune(t);
  if (t === v) throw new TypeError('tipo infinito');
  if (t.k === 'var') { if (t.level > v.level) t.level = v.level; }
  else t.args.forEach((a) => occursAdjust(v, a));
}
function unify(a, b) {
  a = prune(a); b = prune(b);
  if (a === b) return;
  if (a.k === 'var') { occursAdjust(a, b); a.ref = b; return; }
  if (b.k === 'var') { unify(b, a); return; }
  if (a.n !== b.n || a.args.length !== b.args.length) throw new TypeError(`tipos incompatíveis: ${show(a)} e ${show(b)}`);
  for (let i = 0; i < a.args.length; i++) unify(a.args[i], b.args[i]);
}
function generalize(t, level) {
  return { scheme: true, t, level };
}
function instantiate(s, level) {
  if (!s.scheme) return s;
  const map = new Map();
  const go = (t) => {
    t = prune(t);
    if (t.k === 'var') {
      if (t.level > s.level) {
        if (!map.has(t)) map.set(t, tv(level));
        return map.get(t);
      }
      return t;
    }
    return { k: 'con', n: t.n, args: t.args.map(go) };
  };
  return go(s.t);
}

function show(t) {
  const names = new Map();
  const nm = (v) => {
    if (!names.has(v)) {
      const i = names.size;
      names.set(v, i < 26 ? String.fromCharCode(97 + i) : 't' + i);
    }
    return names.get(v);
  };
  const go = (t) => {
    t = prune(t);
    if (t.k === 'var') return nm(t);
    switch (t.n) {
      case '->': {
        const l = prune(t.args[0]);
        const ls = go(l);
        const left = l.k === 'con' && l.n === '->' ? `(${ls})` : ls;
        return `${left} -> ${go(t.args[1])}`;
      }
      case '[]': return `[${go(t.args[0])}]`;
      case ',': { const x = go(t.args[0]); return `(${x}, ${go(t.args[1])})`; }
      default: return t.n;
    }
  };
  return go(t);
}

function initialEnv() {
  const L = -1; // nível menor que qualquer uso: variáveis geradas aqui são quantificadas
  const mk = (f) => { const a = tv(1), b = tv(1); return { scheme: true, t: f(a, b), level: 0 }; };
  return new Map([
    ['fst', mk((a, b) => fn(pair(a, b), a))],
    ['snd', mk((a, b) => fn(pair(a, b), b))],
    ['head', mk((a) => fn(list(a), a))],
    ['tail', mk((a) => fn(list(a), list(a)))],
    ['isNil', mk((a) => fn(list(a), Bool))],
    ['not', fn(Bool, Bool)],
    ['+', fn(Int, fn(Int, Int))], ['-', fn(Int, fn(Int, Int))], ['*', fn(Int, fn(Int, Int))],
    ['<', fn(Int, fn(Int, Bool))],
    ['==', mk((a) => fn(a, fn(a, Bool)))],
    ['::', mk((a) => fn(a, fn(list(a), list(a))))],
  ]);
}

function w(e, env, level) {
  switch (e.k) {
    case 'lit': return e.ty === 'Int' ? Int : Bool;
    case 'var': {
      if (!env.has(e.n)) throw new TypeError(`variável não definida: ${e.n}`);
      return instantiate(env.get(e.n), level);
    }
    case 'pair': return pair(w(e.a, env, level), w(e.b, env, level));
    case 'list': {
      const a = tv(level);
      for (const it of e.items) unify(a, w(it, env, level));
      return list(a);
    }
    case 'lam': {
      const a = tv(level);
      const env2 = new Map(env); env2.set(e.n, a);
      return fn(a, w(e.b, env2, level));
    }
    case 'app': {
      const f = w(e.f, env, level);
      const a = w(e.a, env, level);
      const r = tv(level);
      unify(f, fn(a, r));
      return r;
    }
    case 'if': {
      unify(w(e.c, env, level), Bool);
      const a = w(e.a, env, level);
      unify(a, w(e.b, env, level));
      return a;
    }
    case 'let': {
      const t1 = w(e.e1, env, level + 1);
      const env2 = new Map(env); env2.set(e.n, generalize(t1, level));
      return w(e.e2, env2, level);
    }
    case 'letrec': {
      const a = tv(level + 1);
      const env1 = new Map(env); env1.set(e.n, a);
      unify(a, w(e.e1, env1, level + 1));
      const env2 = new Map(env); env2.set(e.n, generalize(a, level));
      return w(e.e2, env2, level);
    }
  }
}

export function infer(source) {
  const ast = parse(String(source));
  const env = initialEnv();
  return show(w(ast, env, 0));
}
