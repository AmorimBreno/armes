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
      if (j < src.length && /[A-Za-z_']/.test(src[j])) throw new SyntaxError('número malformado');
      toks.push({ t: 'int', v: src.slice(i, j) }); i = j; continue;
    }
    if (/[a-z_]/.test(c)) {
      let j = i; while (j < src.length && /[A-Za-z0-9_']/.test(src[j])) j++;
      const w = src.slice(i, j);
      toks.push(KW.has(w) ? { t: w } : { t: 'id', v: w }); i = j; continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '==' || two === '::' || two === '->') { toks.push({ t: two }); i += 2; continue; }
    if ('()[],\\+-*<='.includes(c)) { toks.push({ t: c }); i++; continue; }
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
    if (toks[p].t !== t) throw new SyntaxError(`esperado '${t}', encontrado '${toks[p].t}'`);
    return toks[p++];
  };
  function expr() {
    switch (peek()) {
      case 'let': {
        p++;
        const rec = peek() === 'rec'; if (rec) p++;
        const name = eat('id').v; eat('=');
        const e1 = expr(); eat('in');
        return { k: 'let', rec, name, e1, e2: expr() };
      }
      case '\\': {
        p++;
        const ps = [eat('id').v];
        while (peek() === 'id') ps.push(toks[p++].v);
        eat('->');
        let body = expr();
        for (let i = ps.length - 1; i >= 0; i--) body = { k: 'lam', x: ps[i], body };
        return body;
      }
      case 'if': {
        p++;
        const c = expr(); eat('then'); const a = expr(); eat('else');
        return { k: 'if', c, a, b: expr() };
      }
      default: return cmp();
    }
  }
  const bin = (op, l, r) => ({ k: 'app', f: { k: 'app', f: { k: 'var', n: op }, a: l }, a: r });
  function cmp() {
    const l = cons();
    if (peek() === '==' || peek() === '<') { const op = toks[p++].t; return bin(op, l, cons()); }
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
    const t = toks[p];
    switch (t.t) {
      case 'int': p++; return { k: 'int' };
      case 'true': case 'false': p++; return { k: 'bool' };
      case 'id': p++; return { k: 'var', n: t.v };
      case '(': {
        p++;
        const e = expr();
        if (peek() === ',') { p++; const b = expr(); eat(')'); return { k: 'pair', a: e, b }; }
        eat(')'); return e;
      }
      case '[': {
        p++;
        const es = [];
        if (peek() !== ']') { es.push(expr()); while (peek() === ',') { p++; es.push(expr()); } }
        eat(']');
        return { k: 'list', es };
      }
      default: throw new SyntaxError(`token inesperado '${t.t}'`);
    }
  }
  const e = expr();
  eat('eof');
  return e;
}

// Tipos: {c:'var',ref:null|type,level,id} | {c:'con',n,args}
let counter = 0;
let level = 0;
const fresh = () => ({ c: 'var', ref: null, level, id: counter++ });
const con = (n, ...args) => ({ c: 'con', n, args });
const Int = con('Int'), Bool = con('Bool');
const fn = (a, b) => con('->', a, b);
const list = (a) => con('[]', a);
const pair = (a, b) => con('(,)', a, b);

function prune(t) {
  while (t.c === 'var' && t.ref) t = t.ref;
  return t;
}
function occurs(v, t) {
  t = prune(t);
  if (t === v) return true;
  if (t.c === 'var') { if (t.level > v.level) t.level = v.level; return false; }
  return t.args.some((a) => occurs(v, a));
}
function unify(a, b) {
  a = prune(a); b = prune(b);
  if (a === b) return;
  if (a.c === 'var') {
    if (occurs(a, b)) throw new TypeError('tipo infinito');
    a.ref = b; return;
  }
  if (b.c === 'var') return unify(b, a);
  if (a.n !== b.n) throw new TypeError(`tipos incompatíveis: ${a.n} e ${b.n}`);
  for (let i = 0; i < a.args.length; i++) unify(a.args[i], b.args[i]);
}
function generalize(t) { return { gen: true, t, lvl: level }; }
function instantiate(s) {
  if (!s.gen) return s;
  const m = new Map();
  const go = (t) => {
    t = prune(t);
    if (t.c === 'var') {
      if (t.level > s.lvl) {
        if (!m.has(t)) m.set(t, fresh());
        return m.get(t);
      }
      return t;
    }
    return t.args.length ? { c: 'con', n: t.n, args: t.args.map(go) } : t;
  };
  return go(s.t);
}

function show(t, names) {
  const go = (t, paren) => {
    t = prune(t);
    if (t.c === 'var') {
      if (!names.has(t)) names.set(t, names.size);
      const i = names.get(t);
      return String.fromCharCode(97 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : '');
    }
    switch (t.n) {
      case '[]': return `[${go(t.args[0])}]`;
      case '(,)': { const a = go(t.args[0]); return `(${a}, ${go(t.args[1])})`; }
      case '->': {
        const a = go(t.args[0], true);
        const s = `${a} -> ${go(t.args[1])}`;
        return paren ? `(${s})` : s;
      }
      default: return t.n;
    }
  };
  return go(t);
}

function builtins() {
  const env = new Map();
  const poly = (mk) => { level++; const t = mk(); level--; return generalize(t); };
  const sch = (mk) => { const saved = level; level = 1; const t = mk(); level = 0; const s = { gen: true, t, lvl: 0 }; level = saved; return s; };
  const a = () => fresh(), b = () => fresh();
  env.set('fst', sch(() => { const x = a(), y = b(); return fn(pair(x, y), x); }));
  env.set('snd', sch(() => { const x = a(), y = b(); return fn(pair(x, y), y); }));
  env.set('head', sch(() => { const x = a(); return fn(list(x), x); }));
  env.set('tail', sch(() => { const x = a(); return fn(list(x), list(x)); }));
  env.set('isNil', sch(() => { const x = a(); return fn(list(x), Bool); }));
  env.set('not', fn(Bool, Bool));
  const ii = fn(Int, fn(Int, Int));
  env.set('+', ii); env.set('-', ii); env.set('*', ii);
  env.set('<', fn(Int, fn(Int, Bool)));
  env.set('==', sch(() => { const x = a(); return fn(x, fn(x, Bool)); }));
  env.set('::', sch(() => { const x = a(); return fn(x, fn(list(x), list(x))); }));
  return env;
}

function lookup(env, n) {
  for (let e = env; e; e = e.up) if (e.m.has(n)) return e.m.get(n);
  throw new TypeError(`variável não definida: ${n}`);
}

function w(e, env) {
  switch (e.k) {
    case 'int': return Int;
    case 'bool': return Bool;
    case 'var': return instantiate(lookup(env, e.n));
    case 'lam': {
      const x = fresh();
      const t = w(e.body, { m: new Map([[e.x, x]]), up: env });
      return fn(x, t);
    }
    case 'app': {
      const f = w(e.f, env), a = w(e.a, env), r = fresh();
      unify(f, fn(a, r));
      return r;
    }
    case 'if': {
      unify(w(e.c, env), Bool);
      const a = w(e.a, env);
      unify(a, w(e.b, env));
      return a;
    }
    case 'pair': return pair(w(e.a, env), w(e.b, env));
    case 'list': {
      const x = fresh();
      for (const el of e.es) unify(x, w(el, env));
      return list(x);
    }
    case 'let': {
      level++;
      let t;
      if (e.rec) {
        const f = fresh();
        t = w(e.e1, { m: new Map([[e.name, f]]), up: env });
        unify(f, t);
      } else t = w(e.e1, env);
      level--;
      return w(e.e2, { m: new Map([[e.name, generalize(t)]]), up: env });
    }
  }
}

export function infer(source) {
  const ast = parse(source);
  counter = 0; level = 0;
  const env = { m: builtins(), up: null };
  level = 0;
  const t = w(ast, env);
  return show(t, new Map());
}
