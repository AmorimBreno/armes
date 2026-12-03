const KW = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);

function lex(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (src.startsWith('--', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (/[0-9]/.test(c)) {
      let j = i; while (j < src.length && /[0-9]/.test(src[j])) j++;
      toks.push({ t: 'int', v: Number(src.slice(i, j)) }); i = j; continue;
    }
    if (/[a-z_]/.test(c)) {
      let j = i + 1; while (j < src.length && /[A-Za-z0-9_']/.test(src[j])) j++;
      const w = src.slice(i, j);
      toks.push(KW.has(w) ? { t: w } : { t: 'id', v: w }); i = j; continue;
    }
    const two = src.substr(i, 2);
    if (['->', '==', '::'].includes(two)) { toks.push({ t: two }); i += 2; continue; }
    if ('\\+-*<(),[]='.includes(c)) { toks.push({ t: c }); i++; continue; }
    throw new SyntaxError(`caractere inesperado '${c}'`);
  }
  toks.push({ t: 'eof' });
  return toks;
}

function parse(src) {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p].t;
  const next = () => toks[p++];
  const expect = (t) => {
    if (peek() !== t) throw new SyntaxError(`esperado '${t}', encontrado '${peek()}'`);
    return next();
  };
  function expr() {
    const t = peek();
    if (t === 'let') {
      next();
      const rec = peek() === 'rec'; if (rec) next();
      const name = expect('id').v;
      expect('=');
      const e1 = expr();
      expect('in');
      const e2 = expr();
      return { k: 'let', rec, name, e1, e2 };
    }
    if (t === '\\') {
      next();
      const ps = [];
      while (peek() === 'id') ps.push(next().v);
      if (!ps.length) throw new SyntaxError('lambda sem parâmetros');
      expect('->');
      let body = expr();
      for (let i = ps.length - 1; i >= 0; i--) body = { k: 'lam', x: ps[i], body };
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
  const bin = (op, l, r) => ({ k: 'app', f: { k: 'app', f: { k: 'var', n: op }, a: l }, a: r });
  function cmp() {
    const l = cons();
    if (peek() === '==' || peek() === '<') { const op = next().t; return bin(op, l, cons()); }
    return l;
  }
  function cons() {
    const l = add();
    if (peek() === '::') { next(); return bin('::', l, cons()); }
    return l;
  }
  function add() {
    let l = mul();
    while (peek() === '+' || peek() === '-') { const op = next().t; l = bin(op, l, mul()); }
    return l;
  }
  function mul() {
    let l = app();
    while (peek() === '*') { next(); l = bin('*', l, app()); }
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
    if (t === 'int') return { k: 'int', v: next().v };
    if (t === 'true' || t === 'false') { next(); return { k: 'bool' }; }
    if (t === 'id') return { k: 'var', n: next().v };
    if (t === '(') {
      next();
      const e = expr();
      if (peek() === ',') { next(); const e2 = expr(); expect(')'); return { k: 'pair', a: e, b: e2 }; }
      expect(')');
      return e;
    }
    if (t === '[') {
      next();
      const es = [];
      if (peek() !== ']') {
        es.push(expr());
        while (peek() === ',') { next(); es.push(expr()); }
      }
      expect(']');
      return { k: 'list', es };
    }
    throw new SyntaxError(`token inesperado '${t}'`);
  }
  const e = expr();
  expect('eof');
  return e;
}

// tipos: {c:'var',id,ref} | {c:'con',n,args}
let counter = 0;
const fresh = () => ({ c: 'var', id: counter++, ref: null });
const con = (n, ...args) => ({ c: 'con', n, args });
const Int = con('Int'), Bool = con('Bool');
const fn = (a, b) => con('->', a, b);
const list = (a) => con('[]', a);
const pair = (a, b) => con(',', a, b);

function prune(t) {
  while (t.c === 'var' && t.ref) t = t.ref;
  return t;
}
function occurs(v, t) {
  t = prune(t);
  if (t === v) return true;
  return t.c === 'con' && t.args.some((a) => occurs(v, a));
}
function unify(a, b) {
  a = prune(a); b = prune(b);
  if (a === b) return;
  if (a.c === 'var') {
    if (occurs(a, b)) throw new TypeError('tipo infinito');
    a.ref = b; return;
  }
  if (b.c === 'var') return unify(b, a);
  if (a.n !== b.n || a.args.length !== b.args.length) throw new TypeError(`incompatíveis: ${show(a)} e ${show(b)}`);
  a.args.forEach((x, i) => unify(x, b.args[i]));
}
function ftv(t, acc = new Set()) {
  t = prune(t);
  if (t.c === 'var') acc.add(t); else t.args.forEach((a) => ftv(a, acc));
  return acc;
}
// ambiente: lista encadeada de {name, scheme:{vars,type}}
function envFtv(env) {
  const acc = new Set();
  for (let e = env; e; e = e.up) {
    const bound = new Set(e.scheme.vars);
    for (const v of ftv(e.scheme.type)) if (!bound.has(v)) acc.add(v);
  }
  return acc;
}
function generalize(env, t) {
  const ef = envFtv(env);
  return { vars: [...ftv(t)].filter((v) => !ef.has(v)), type: t };
}
function instantiate(s) {
  if (!s.vars.length) return s.type;
  const m = new Map(s.vars.map((v) => [v, fresh()]));
  const go = (t) => {
    t = prune(t);
    if (t.c === 'var') return m.get(t) ?? t;
    return { c: 'con', n: t.n, args: t.args.map(go) };
  };
  return go(s.type);
}
function show(t, names = new Map()) {
  const go = (t, lvl) => {
    t = prune(t);
    if (t.c === 'var') {
      if (!names.has(t)) {
        const i = names.size;
        names.set(t, i < 26 ? String.fromCharCode(97 + i) : 't' + i);
      }
      return names.get(t);
    }
    switch (t.n) {
      case '[]': return `[${go(t.args[0], 0)}]`;
      case ',': return `(${go(t.args[0], 0)}, ${go(t.args[1], 0)})`;
      case '->': { const s = `${go(t.args[0], 1)} -> ${go(t.args[1], 0)}`; return lvl ? `(${s})` : s; }
      default: return t.n;
    }
  };
  return go(t, 0);
}

function prelude() {
  const sc = (f) => { const vs = [fresh(), fresh()]; return { vars: vs, type: f(...vs) }; };
  const defs = {
    fst: sc((a, b) => fn(pair(a, b), a)),
    snd: sc((a, b) => fn(pair(a, b), b)),
    head: sc((a) => fn(list(a), a)),
    tail: sc((a) => fn(list(a), list(a))),
    isNil: sc((a) => fn(list(a), Bool)),
    not: { vars: [], type: fn(Bool, Bool) },
  };
  const ops = {
    '+': fn(Int, fn(Int, Int)), '-': fn(Int, fn(Int, Int)), '*': fn(Int, fn(Int, Int)),
    '<': fn(Int, fn(Int, Bool)),
  };
  const a = fresh(); defs['=='] = { vars: [a], type: fn(a, fn(a, Bool)) };
  const b = fresh(); defs['::'] = { vars: [b], type: fn(b, fn(list(b), list(b))) };
  for (const k in ops) defs[k] = { vars: [], type: ops[k] };
  return defs;
}

export function infer(source) {
  const ast = parse(source);
  const defs = prelude();
  let env = null;
  for (const name of Object.keys(defs)) env = { name, scheme: defs[name], up: env };
  const lookup = (env, n) => {
    for (let e = env; e; e = e.up) if (e.name === n) return e.scheme;
    throw new TypeError(`variável não definida: ${n}`);
  };
  const w = (e, env) => {
    switch (e.k) {
      case 'int': return Int;
      case 'bool': return Bool;
      case 'var': return instantiate(lookup(env, e.n));
      case 'pair': return pair(w(e.a, env), w(e.b, env));
      case 'list': {
        const t = fresh();
        for (const x of e.es) unify(t, w(x, env));
        return list(t);
      }
      case 'lam': {
        const tv = fresh();
        return fn(tv, w(e.body, { name: e.x, scheme: { vars: [], type: tv }, up: env }));
      }
      case 'app': {
        const tf = w(e.f, env), ta = w(e.a, env), r = fresh();
        unify(tf, fn(ta, r));
        return r;
      }
      case 'if': {
        unify(w(e.c, env), Bool);
        const a = w(e.a, env), b = w(e.b, env);
        unify(a, b);
        return a;
      }
      case 'let': {
        let t1;
        if (e.rec) {
          const tv = fresh();
          t1 = w(e.e1, { name: e.name, scheme: { vars: [], type: tv }, up: env });
          unify(tv, t1);
        } else t1 = w(e.e1, env);
        return w(e.e2, { name: e.name, scheme: generalize(env, t1), up: env });
      }
    }
  };
  return show(w(ast, env));
}
