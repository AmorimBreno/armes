const KW = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);
function lex(src) {
  const toks = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (src.startsWith('--', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (/[0-9]/.test(c)) { let j = i; while (/[0-9]/.test(src[j] ?? '')) j++; toks.push({ k: 'int', v: src.slice(i, j) }); i = j; continue; }
    if (/[a-z_]/.test(c)) { let j = i; while (/[A-Za-z0-9_']/.test(src[j] ?? '')) j++; const w = src.slice(i, j); toks.push(KW.has(w) ? { k: w } : { k: 'id', v: w }); i = j; continue; }
    const two = src.slice(i, i + 2);
    if (['->', '==', '::'].includes(two)) { toks.push({ k: two }); i += 2; continue; }
    if ('\\()[],+-*<='.includes(c)) { toks.push({ k: c }); i++; continue; }
    throw new SyntaxError('caractere inesperado ' + c);
  }
  toks.push({ k: 'eof' });
  return toks;
}
function parse(src) {
  const t = lex(src); let p = 0;
  const peek = () => t[p].k;
  const eat = k => { if (t[p].k !== k) throw new SyntaxError(`esperava ${k}, veio ${t[p].k}`); return t[p++]; };
  function expr() {
    if (peek() === 'let') {
      p++; const rec = peek() === 'rec'; if (rec) p++;
      const name = eat('id').v; eat('='); const e1 = expr(); eat('in'); const e2 = expr();
      return { t: 'let', rec, name, e1, e2 };
    }
    if (peek() === '\\') {
      p++; const ps = []; while (peek() === 'id') ps.push(t[p++].v);
      if (!ps.length) throw new SyntaxError('lambda sem parâmetros'); eat('->');
      let body = expr(); for (let i = ps.length - 1; i >= 0; i--) body = { t: 'lam', x: ps[i], body }; return body;
    }
    if (peek() === 'if') { p++; const c = expr(); eat('then'); const a = expr(); eat('else'); const b = expr(); return { t: 'if', c, a, b }; }
    return cmp();
  }
  const bin = (op, a, b) => ({ t: 'app', f: { t: 'app', f: { t: 'var', x: op }, a }, a: b });
  function cmp() { const a = cons(); if (peek() === '==' || peek() === '<') { const op = t[p++].k; const b = cons(); return bin(op, a, b); } return a; }
  function cons() { const a = add(); if (peek() === '::') { p++; return bin('::', a, cons()); } return a; }
  function add() { let a = mul(); while (peek() === '+' || peek() === '-') { const op = t[p++].k; a = bin(op, a, mul()); } return a; }
  function mul() { let a = app(); while (peek() === '*') { p++; a = bin('*', a, app()); } return a; }
  const atomStart = () => ['int', 'true', 'false', 'id', '(', '['].includes(peek());
  function app() {
    if (!atomStart()) throw new SyntaxError('expressão esperada, veio ' + peek());
    let f = atom(); while (atomStart()) f = { t: 'app', f, a: atom() }; return f;
  }
  function atom() {
    const k = peek();
    if (k === 'int') return { t: 'int', v: t[p++].v };
    if (k === 'true' || k === 'false') { p++; return { t: 'bool' }; }
    if (k === 'id') return { t: 'var', x: t[p++].v };
    if (k === '(') {
      p++; const a = expr();
      if (peek() === ',') { p++; const b = expr(); eat(')'); return { t: 'pair', a, b }; }
      eat(')'); return a;
    }
    p++; // [
    const xs = [];
    if (peek() !== ']') { xs.push(expr()); while (peek() === ',') { p++; xs.push(expr()); } }
    eat(']');
    let r = { t: 'nil' }; for (let i = xs.length - 1; i >= 0; i--) r = bin('::', xs[i], r); return r;
  }
  const e = expr(); eat('eof'); return e;
}
let counter;
const fresh = level => ({ k: 'v', id: counter++, level, ref: null });
const C = (n, args = []) => ({ k: 'c', n, args });
const arrow = (a, b) => C('->', [a, b]);
const prune = t => { while (t.k === 'v' && t.ref) t = t.ref; return t; };
function occursAdjust(v, t) {
  t = prune(t);
  if (t.k === 'v') { if (t === v) throw new TypeError('tipo infinito'); if (t.level > v.level) t.level = v.level; }
  else t.args.forEach(a => occursAdjust(v, a));
}
function unify(a, b) {
  a = prune(a); b = prune(b);
  if (a === b) return;
  if (a.k === 'v') { occursAdjust(a, b); a.ref = b; return; }
  if (b.k === 'v') { unify(b, a); return; }
  if (a.n !== b.n || a.args.length !== b.args.length) throw new TypeError(`não unifica ${a.n} com ${b.n}`);
  a.args.forEach((x, i) => unify(x, b.args[i]));
}
function gen(t, level) { return { gen: t, level }; }
function inst(s, level) {
  if (!s.gen) return s;
  const m = new Map();
  const go = t => {
    t = prune(t);
    if (t.k === 'v') { if (t.level > s.level) { if (!m.has(t)) m.set(t, fresh(level)); return m.get(t); } return t; }
    return C(t.n, t.args.map(go));
  };
  return go(s.gen);
}
export function infer(source) {
  const ast = parse(source); counter = 0;
  const Int = C('Int'), Bool = C('Bool');
  const mono = t => t;
  const list = a => C('[]', [a]), pair = (a, b) => C('()', [a, b]);
  const env0 = new Map();
  const poly = f => { const a = fresh(0), b = fresh(0); return gen(f(a, b), -1); };
  env0.set('fst', poly((a, b) => arrow(pair(a, b), a))); env0.set('snd', poly((a, b) => arrow(pair(a, b), b)));
  env0.set('head', poly(a => arrow(list(a), a))); env0.set('tail', poly(a => arrow(list(a), list(a))));
  env0.set('isNil', poly(a => arrow(list(a), Bool))); env0.set('not', gen(arrow(Bool, Bool), -1));
  env0.set('+', gen(arrow(Int, arrow(Int, Int)), -1)); env0.set('-', env0.get('+')); env0.set('*', env0.get('+'));
  env0.set('<', gen(arrow(Int, arrow(Int, Bool)), -1));
  env0.set('==', poly(a => arrow(a, arrow(a, Bool)))); env0.set('::', poly(a => arrow(a, arrow(list(a), list(a)))));
  function go(e, env, level) {
    switch (e.t) {
      case 'int': return Int; case 'bool': return Bool; case 'nil': return list(fresh(level));
      case 'var': { const s = env.get(e.x); if (!s) throw new TypeError('não definido: ' + e.x); return s.gen ? inst(s, level) : s; }
      case 'lam': { const a = fresh(level); const env2 = new Map(env); env2.set(e.x, a); return arrow(a, go(e.body, env2, level)); }
      case 'app': { const f = go(e.f, env, level), a = go(e.a, env, level), r = fresh(level); unify(f, arrow(a, r)); return r; }
      case 'pair': return pair(go(e.a, env, level), go(e.b, env, level));
      case 'if': { unify(go(e.c, env, level), Bool); const a = go(e.a, env, level), b = go(e.b, env, level); unify(a, b); return a; }
      case 'let': {
        let t1;
        const env2 = new Map(env);
        if (e.rec) { const f = fresh(level + 1); env2.set(e.name, f); t1 = go(e.e1, env2, level + 1); unify(f, t1); }
        else t1 = go(e.e1, env, level + 1);
        const env3 = new Map(env); env3.set(e.name, gen(t1, level));
        return go(e.e2, env3, level);
      }
    }
  }
  // variáveis livres do ambiente inicial: nada além de gen; o top-level usa nível 0 e let sobe para 1
  const t = go(ast, env0, 0);
  const names = new Map();
  const nm = v => { if (!names.has(v)) { const i = names.size; names.set(v, i < 26 ? String.fromCharCode(97 + i) : 't' + i); } return names.get(v); };
  const show = (t, ctx = 0) => {
    t = prune(t);
    if (t.k === 'v') return nm(t);
    if (t.n === 'Int' || t.n === 'Bool') return t.n;
    if (t.n === '[]') return '[' + show(t.args[0]) + ']';
    if (t.n === '()') return '(' + show(t.args[0]) + ', ' + show(t.args[1]) + ')';
    const s = show(t.args[0], 1) + ' -> ' + show(t.args[1], 0);
    return ctx === 1 ? '(' + s + ')' : s;
  };
  return show(t);
}
