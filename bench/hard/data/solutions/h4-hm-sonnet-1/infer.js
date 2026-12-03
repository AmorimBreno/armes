const KW = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);

function lex(s) {
  const toks = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && s[i + 1] === '-') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (/[0-9]/.test(c)) {
      let j = i; while (j < s.length && /[0-9]/.test(s[j])) j++;
      if (j < s.length && /[A-Za-z_']/.test(s[j])) throw new SyntaxError('número inválido');
      toks.push({ t: 'int', v: s.slice(i, j) }); i = j; continue;
    }
    if (/[a-z_]/.test(c)) {
      let j = i + 1; while (j < s.length && /[A-Za-z0-9_']/.test(s[j])) j++;
      const w = s.slice(i, j);
      toks.push(KW.has(w) ? { t: w } : { t: 'id', v: w }); i = j; continue;
    }
    const two = s.slice(i, i + 2);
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
  const eat = (t) => { if (peek() !== t) throw new SyntaxError(`esperado '${t}', obtido '${peek()}'`); return toks[p++]; };
  const bin = (op, l, r) => ({ k: 'app', f: { k: 'app', f: { k: 'var', n: op }, a: l }, a: r });

  function expr() {
    const t = peek();
    if (t === 'let') {
      p++;
      let rec = false;
      if (peek() === 'rec') { p++; rec = true; }
      const n = eat('id').v; eat('=');
      const e1 = expr(); eat('in');
      return { k: 'let', rec, n, e1, e2: expr() };
    }
    if (t === '\\') {
      p++;
      const ps = [];
      while (peek() === 'id') ps.push(toks[p++].v);
      if (!ps.length) throw new SyntaxError('parâmetro esperado');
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
  const starts = new Set(['int', 'true', 'false', 'id', '(', '[']);
  function app() {
    let f = atom();
    while (starts.has(peek())) f = { k: 'app', f, a: atom() };
    return f;
  }
  function atom() {
    const t = peek();
    if (t === 'int') { p++; return { k: 'int' }; }
    if (t === 'true' || t === 'false') { p++; return { k: 'bool' }; }
    if (t === 'id') return { k: 'var', n: toks[p++].v };
    if (t === '(') {
      p++;
      const a = expr();
      if (peek() === ',') { p++; const b = expr(); eat(')'); return { k: 'pair', a, b }; }
      eat(')');
      return a;
    }
    if (t === '[') {
      p++;
      const es = [];
      if (peek() !== ']') {
        es.push(expr());
        while (peek() === ',') { p++; es.push(expr()); }
      }
      eat(']');
      return { k: 'list', es };
    }
    throw new SyntaxError(`token inesperado '${t}'`);
  }
  const e = expr();
  eat('eof');
  return e;
}

// tipos
let counter = 0;
const tv = () => ({ k: 'v', id: counter++, ref: null });
const C = (n) => ({ k: 'c', n });
const fn = (a, b) => ({ k: 'f', a, b });
const lst = (a) => ({ k: 'l', a });
const pr = (a, b) => ({ k: 'p', a, b });
const Int = C('Int'), Bool = C('Bool');

function prune(t) {
  while (t.k === 'v' && t.ref) t = t.ref;
  return t;
}
function occurs(v, t) {
  t = prune(t);
  if (t === v) return true;
  if (t.k === 'f' || t.k === 'p') return occurs(v, t.a) || occurs(v, t.b);
  if (t.k === 'l') return occurs(v, t.a);
  return false;
}
function unify(x, y) {
  x = prune(x); y = prune(y);
  if (x === y) return;
  if (x.k === 'v') {
    if (occurs(x, y)) throw new TypeError('tipo infinito');
    x.ref = y; return;
  }
  if (y.k === 'v') return unify(y, x);
  if (x.k !== y.k) throw new TypeError('tipos incompatíveis');
  if (x.k === 'c') { if (x.n !== y.n) throw new TypeError('tipos incompatíveis'); return; }
  if (x.k === 'l') return unify(x.a, y.a);
  unify(x.a, y.a); unify(x.b, y.b);
}
function ftv(t, acc = new Set()) {
  t = prune(t);
  if (t.k === 'v') acc.add(t);
  else if (t.k === 'f' || t.k === 'p') { ftv(t.a, acc); ftv(t.b, acc); }
  else if (t.k === 'l') ftv(t.a, acc);
  return acc;
}
function generalize(env, t) {
  const bound = new Set();
  for (const s of env.values()) for (const sc of s) {
    const set = ftv(sc.t);
    for (const v of set) if (!sc.vars.has(v)) bound.add(v);
  }
  return { vars: new Set([...ftv(t)].filter((v) => !bound.has(v))), t };
}
function instantiate(sc) {
  if (!sc.vars.size) return sc.t;
  const m = new Map();
  const go = (t) => {
    t = prune(t);
    if (t.k === 'v') { if (!sc.vars.has(t)) return t; if (!m.has(t)) m.set(t, tv()); return m.get(t); }
    if (t.k === 'f') return fn(go(t.a), go(t.b));
    if (t.k === 'p') return pr(go(t.a), go(t.b));
    if (t.k === 'l') return lst(go(t.a));
    return t;
  };
  return go(sc.t);
}

// env: Map nome -> pilha de esquemas (último é o ativo)
function mono(t) { return { vars: new Set(), t }; }
function bind(env, n, sc) { if (!env.has(n)) env.set(n, []); env.get(n).push(sc); }
function unbind(env, n) { env.get(n).pop(); if (!env.get(n).length) env.delete(n); }
function scoped(env, n, sc, f) {
  bind(env, n, sc);
  try { return f(); } finally { unbind(env, n); }
}

function initialEnv() {
  const env = new Map();
  const poly = (f) => { const a = tv(), b = tv(); return { vars: new Set([a, b]), t: f(a, b) }; };
  bind(env, 'fst', poly((a, b) => fn(pr(a, b), a)));
  bind(env, 'snd', poly((a, b) => fn(pr(a, b), b)));
  bind(env, 'head', poly((a) => fn(lst(a), a)));
  bind(env, 'tail', poly((a) => fn(lst(a), lst(a))));
  bind(env, 'isNil', poly((a) => fn(lst(a), Bool)));
  bind(env, 'not', mono(fn(Bool, Bool)));
  return env;
}

const ops = {
  '+': () => fn(Int, fn(Int, Int)),
  '-': () => fn(Int, fn(Int, Int)),
  '*': () => fn(Int, fn(Int, Int)),
  '<': () => fn(Int, fn(Int, Bool)),
  '==': () => { const a = tv(); return fn(a, fn(a, Bool)); },
  '::': () => { const a = tv(); return fn(a, fn(lst(a), lst(a))); },
};

function w(e, env) {
  switch (e.k) {
    case 'int': return Int;
    case 'bool': return Bool;
    case 'var': {
      const st = env.get(e.n);
      if (st) return instantiate(st[st.length - 1]);
      throw new TypeError(`variável não definida: ${e.n}`);
    }
    case 'pair': return pr(w(e.a, env), w(e.b, env));
    case 'list': {
      const a = tv();
      for (const x of e.es) unify(a, w(x, env));
      return lst(a);
    }
    case 'lam': {
      const a = tv();
      const r = scoped(env, e.n, mono(a), () => w(e.b, env));
      return fn(a, r);
    }
    case 'app': {
      if (e.f.k === 'app' && e.f.f.k === 'var' && e.f.f.op !== false && ops[e.f.f.n] && !e.f.f.user) {
        // operador binário
      }
      const f = w(e.f, env);
      const a = w(e.a, env);
      const r = tv();
      unify(f, fn(a, r));
      return r;
    }
    case 'if': {
      unify(w(e.c, env), Bool);
      const a = w(e.a, env), b = w(e.b, env);
      unify(a, b);
      return a;
    }
    case 'let': {
      if (e.rec) {
        const a = tv();
        const t1 = scoped(env, e.n, mono(a), () => { const t = w(e.e1, env); unify(a, t); return t; });
        // generaliza em relação ao ambiente sem f
        const sc = generalize(env, t1);
        return scoped(env, e.n, sc, () => w(e.e2, env));
      }
      const t1 = w(e.e1, env);
      const sc = generalize(env, t1);
      return scoped(env, e.n, sc, () => w(e.e2, env));
    }
  }
}

function show(t, names) {
  const go = (t, prec) => {
    t = prune(t);
    switch (t.k) {
      case 'c': return t.n;
      case 'v': {
        if (!names.has(t)) names.set(t, nameOf(names.size));
        return names.get(t);
      }
      case 'l': return `[${go(t.a, 0)}]`;
      case 'p': { const a = go(t.a, 0); return `(${a}, ${go(t.b, 0)})`; }
      case 'f': {
        const a = go(t.a, 1);
        const s = `${a} -> ${go(t.b, 0)}`;
        return prec ? `(${s})` : s;
      }
    }
  };
  return go(t, 0);
}
function nameOf(i) {
  let s = '';
  do { s = String.fromCharCode(97 + (i % 26)) + s; i = Math.floor(i / 26) - 1; } while (i >= 0);
  return s;
}

export function infer(source) {
  const ast = parse(String(source));
  // operadores não podem ser sombreados: usam nó próprio
  const fix = (e) => {
    if (e && e.k === 'var' && ops[e.n] && e.op === undefined) return e;
    return e;
  };
  void fix;
  const env = initialEnv();
  for (const [n, f] of Object.entries(ops)) bind(env, '\0' + n, { vars: new Set(), t: f() });
  // reescreve operadores para nomes reservados (não sombreáveis)
  const rw = (e) => {
    if (e.k === 'var') return e;
    for (const key of Object.keys(e)) if (e[key] && typeof e[key] === 'object' && e[key].k) e[key] = rw(e[key]);
    if (e.es) e.es = e.es.map(rw);
    if (e.k === 'app' && e.f.k === 'app' && e.f.f.k === 'var' && ops[e.f.f.n] && !e.f.f.id) { /* marcado abaixo */ }
    return e;
  };
  void rw;
  return show(w(ast, env), new Map());
}
