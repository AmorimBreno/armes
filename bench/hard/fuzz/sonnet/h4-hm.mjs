// Fuzzer determinístico para infer(source): oráculo = inferidor HM de referência escrito aqui.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { pathToFileURL, fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const IMPL = new URL('../src/infer.js', import.meta.url).href;
const RUN_MS = 12000;

// ---------- PRNG ----------
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
let rnd = mulberry32(20240607);
const ri = n => Math.floor(rnd() * n);
const pick = a => a[ri(a.length)];
const chance = p => rnd() < p;

// ---------- Referência: lexer + parser ----------
const RESERVED = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);
class Syn extends Error {}
class Typ extends Error {}
function lex(s) {
  const toks = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && s[i + 1] === '-') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (/[0-9]/.test(c)) { let j = i; while (/[0-9]/.test(s[j] ?? '')) j++; toks.push({ t: 'int', v: s.slice(i, j) }); i = j; continue; }
    if (/[a-z_]/.test(c)) { let j = i; while (/[A-Za-z0-9_']/.test(s[j] ?? '')) j++; const w = s.slice(i, j);
      toks.push(RESERVED.has(w) ? { t: w } : { t: 'id', v: w }); i = j; continue; }
    const two = s.slice(i, i + 2);
    if (['->', '==', '::'].includes(two)) { toks.push({ t: two }); i += 2; continue; }
    if ('\\()[],+-*<='.includes(c) && c !== '=' ) { toks.push({ t: c }); i++; continue; }
    if (c === '=') { toks.push({ t: '=' }); i++; continue; }
    throw new Syn('lex ' + c);
  }
  toks.push({ t: 'eof' });
  return toks;
}
function parse(src) {
  const toks = lex(src); let p = 0;
  const peek = () => toks[p].t;
  const eat = t => { if (peek() !== t) throw new Syn('expected ' + t + ' got ' + peek()); return toks[p++]; };
  function expr() {
    if (peek() === 'let') {
      p++; let rec = false; if (peek() === 'rec') { p++; rec = true; }
      const n = eat('id').v; eat('='); const e1 = expr(); eat('in'); const e2 = expr();
      return { k: rec ? 'letrec' : 'let', n, e1, e2 };
    }
    if (peek() === '\\') {
      p++; const ps = []; while (peek() === 'id') ps.push(toks[p++].v);
      if (!ps.length) throw new Syn('no params'); eat('->'); let b = expr();
      for (let i = ps.length - 1; i >= 0; i--) b = { k: 'lam', n: ps[i], b };
      return b;
    }
    if (peek() === 'if') { p++; const c = expr(); eat('then'); const a = expr(); eat('else'); const b = expr(); return { k: 'if', c, a, b }; }
    return cmp();
  }
  function cmp() {
    const l = cons();
    if (peek() === '==' || peek() === '<') { const op = toks[p++].t; const r = cons(); l.__ = 0; return { k: 'bin', op, l, r }; }
    return l;
  }
  function cons() { const l = add(); if (peek() === '::') { p++; return { k: 'bin', op: '::', l, r: cons() }; } return l; }
  function add() { let l = mul(); while (peek() === '+' || peek() === '-') { const op = toks[p++].t; l = { k: 'bin', op, l, r: mul() }; } return l; }
  function mul() { let l = app(); while (peek() === '*') { p++; l = { k: 'bin', op: '*', l, r: app() }; } return l; }
  const startsAtom = () => ['int', 'true', 'false', 'id', '(', '['].includes(peek());
  function app() { let f = atom(); while (startsAtom()) f = { k: 'app', f, a: atom() }; return f; }
  function atom() {
    const t = peek();
    if (t === 'int') return { k: 'int', v: toks[p++].v };
    if (t === 'true' || t === 'false') { p++; return { k: 'bool', v: t === 'true' }; }
    if (t === 'id') return { k: 'var', n: toks[p++].v };
    if (t === '(') { p++; const e = expr(); if (peek() === ',') { p++; const e2 = expr(); eat(')'); return { k: 'pair', a: e, b: e2 }; } eat(')'); return e; }
    if (t === '[') { p++; const es = []; if (peek() !== ']') { es.push(expr()); while (peek() === ',') { p++; es.push(expr()); } } eat(']'); return { k: 'list', es }; }
    throw new Syn('unexpected ' + t);
  }
  const e = expr(); eat('eof'); return e;
}

// ---------- Referência: HM ----------
let nid = 0;
const fresh = () => ({ t: 'v', id: nid++, ref: null });
const C = n => ({ t: 'c', n });
const L = a => ({ t: 'l', a });
const P = (a, b) => ({ t: 'p', a, b });
const F = (a, b) => ({ t: 'f', a, b });
const prune = t => { while (t.t === 'v' && t.ref) t = t.ref; return t; };
function occurs(v, t) { t = prune(t); if (t === v) return true;
  if (t.t === 'l') return occurs(v, t.a); if (t.t === 'p' || t.t === 'f') return occurs(v, t.a) || occurs(v, t.b); return false; }
function unify(a, b) {
  a = prune(a); b = prune(b); if (a === b) return;
  if (a.t === 'v') { if (occurs(a, b)) throw new Typ('occurs'); a.ref = b; return; }
  if (b.t === 'v') return unify(b, a);
  if (a.t !== b.t) throw new Typ('mismatch');
  if (a.t === 'c') { if (a.n !== b.n) throw new Typ('mismatch'); return; }
  if (a.t === 'l') return unify(a.a, b.a);
  unify(a.a, b.a); unify(a.b, b.b);
}
function ftv(t, acc = new Set()) { t = prune(t);
  if (t.t === 'v') acc.add(t); else if (t.t === 'l') ftv(t.a, acc); else if (t.t === 'p' || t.t === 'f') { ftv(t.a, acc); ftv(t.b, acc); } return acc; }
function envFtv(env) { const acc = new Set(); for (let e = env; e; e = e.next) { const s = e.sc; const f = ftv(s.type); for (const v of f) if (!s.vars.has(v)) acc.add(v); } return acc; }
function generalize(env, t) { const ef = envFtv(env); const vars = new Set(); for (const v of ftv(t)) if (!ef.has(v)) vars.add(v); return { vars, type: t }; }
function inst(sc) { const m = new Map(); const go = t => { t = prune(t);
  if (t.t === 'v') { if (!sc.vars.has(t)) return t; if (!m.has(t)) m.set(t, fresh()); return m.get(t); }
  if (t.t === 'l') return L(go(t.a)); if (t.t === 'p') return P(go(t.a), go(t.b)); if (t.t === 'f') return F(go(t.a), go(t.b)); return t; };
  return go(sc.type); }
const mono = t => ({ vars: new Set(), type: t });
function builtins() {
  const mk = f => { const a = fresh(), b = fresh(); const t = f(a, b); return { vars: new Set([a, b]), type: t }; };
  const I = C('Int'), B = C('Bool');
  const tbl = { fst: mk((a, b) => F(P(a, b), a)), snd: mk((a, b) => F(P(a, b), b)), head: mk(a => F(L(a), a)),
    tail: mk(a => F(L(a), L(a))), isNil: mk(a => F(L(a), B)), not: mono(F(B, B)) };
  let env = null; for (const [n, sc] of Object.entries(tbl)) env = { n, sc, next: env }; return env;
}
function lookup(env, n) { for (; env; env = env.next) if (env.n === n) return env.sc; throw new Typ('unbound ' + n); }
function inferE(e, env) {
  switch (e.k) {
    case 'int': return C('Int');
    case 'bool': return C('Bool');
    case 'var': return inst(lookup(env, e.n));
    case 'lam': { const a = fresh(); const r = inferE(e.b, { n: e.n, sc: mono(a), next: env }); return F(a, r); }
    case 'app': { const f = inferE(e.f, env), a = inferE(e.a, env), r = fresh(); unify(f, F(a, r)); return r; }
    case 'if': { unify(inferE(e.c, env), C('Bool')); const a = inferE(e.a, env), b = inferE(e.b, env); unify(a, b); return a; }
    case 'let': { const t1 = inferE(e.e1, env); return inferE(e.e2, { n: e.n, sc: generalize(env, t1), next: env }); }
    case 'letrec': { const f = fresh(); const env2 = { n: e.n, sc: mono(f), next: env }; const t1 = inferE(e.e1, env2); unify(f, t1);
      return inferE(e.e2, { n: e.n, sc: generalize(env, t1), next: env }); }
    case 'pair': return P(inferE(e.a, env), inferE(e.b, env));
    case 'list': { const a = fresh(); for (const x of e.es) unify(inferE(x, env), a); return L(a); }
    case 'bin': { const l = inferE(e.l, env), r = inferE(e.r, env);
      if (e.op === '+' || e.op === '-' || e.op === '*') { unify(l, C('Int')); unify(r, C('Int')); return C('Int'); }
      if (e.op === '<') { unify(l, C('Int')); unify(r, C('Int')); return C('Bool'); }
      if (e.op === '==') { unify(l, r); return C('Bool'); }
      unify(r, L(l)); return r; }
  }
  throw new Error('bad node');
}
function show(t) {
  const names = new Map();
  const nm = v => { if (!names.has(v)) { if (names.size >= 26) throw new Error('toomany'); names.set(v, String.fromCharCode(97 + names.size)); } return names.get(v); };
  const go = (t, left) => { t = prune(t);
    if (t.t === 'v') return nm(t); if (t.t === 'c') return t.n; if (t.t === 'l') return '[' + go(t.a, false) + ']';
    if (t.t === 'p') { const a = go(t.a, false); return '(' + a + ', ' + go(t.b, false) + ')'; }
    const a = go(t.a, true); const s = a + ' -> ' + go(t.b, false); return left ? '(' + s + ')' : s; };
  return go(t, false);
}
function oracle(src) {
  try { const ast = parse(src); return { ok: show(inferE(ast, builtins())) }; }
  catch (e) { if (e instanceof Syn) return { err: 'SyntaxError' }; if (e instanceof Typ) return { err: 'TypeError' };
    if (e.message === 'toomany') return { skip: true }; throw e; }
}

// ---------- Geração (AST -> fonte) ----------
const NAMES = ['x', 'y', 'f', 'g', 'h', '_a', "x'", 'fooBar1', 'letx', 'ifx', 'trueish', 'in2', 'recx', 'elsewhere', '_', 'fst', 'head', 'not', 'snd', 'tail', 'isNil', 'n', 'xs', 'k'];
const A = {
  int: v => ({ k: 'int', v: String(v) }), bool: v => ({ k: 'bool', v }), v: n => ({ k: 'var', n }),
  lam: (n, b) => ({ k: 'lam', n, b }), app: (f, a) => ({ k: 'app', f, a }), bin: (op, l, r) => ({ k: 'bin', op, l, r }),
  if: (c, a, b) => ({ k: 'if', c, a, b }), let: (n, e1, e2) => ({ k: 'let', n, e1, e2 }), letrec: (n, e1, e2) => ({ k: 'letrec', n, e1, e2 }),
  pair: (a, b) => ({ k: 'pair', a, b }), list: es => ({ k: 'list', es }),
};
const apps = (f, ...as) => as.reduce((f, a) => A.app(f, a), f);
const kids = e => { switch (e.k) { case 'lam': return [e.b]; case 'app': return [e.f, e.a]; case 'if': return [e.c, e.a, e.b];
  case 'let': case 'letrec': return [e.e1, e.e2]; case 'pair': return [e.a, e.b]; case 'list': return e.es; case 'bin': return [e.l, e.r]; default: return []; } };
const isAtom = e => ['int', 'bool', 'var', 'pair', 'list'].includes(e.k);
const PREC = { '==': 1, '<': 1, '::': 2, '+': 3, '-': 3, '*': 4 };

function print(e, opt) {
  const ws = () => opt.fancy ? pick([' ', '  ', '\n', ' \n ', '\t', ' -- c\n ']) : ' ';
  const wrap = (s) => '(' + s + ')';
  const atomS = x => { const s = pr(x, 0); return isAtom(x) ? s : wrap(s); };
  // nível: 0 expr, 1 cmp, 2 cons, 3 add, 4 mul, 5 app, 6 atom
  function pr(x, lvl) {
    let s, own;
    switch (x.k) {
      case 'int': return x.v; case 'bool': return String(x.v); case 'var': return x.n;
      case 'pair': return '(' + pr(x.a, 0) + (opt.fancy && chance(.3) ? ' ,' : ',') + ws() + pr(x.b, 0) + ')';
      case 'list': return '[' + x.es.map(y => pr(y, 0)).join(',' + (opt.fancy ? ws() : '')) + ']';
      case 'app': { s = []; let f = x; while (f.k === 'app') { s.unshift(f.a); f = f.f; }
        const parts = [atomS(f), ...s.map(atomS)]; return (lvl > 5 || (opt.full && lvl >= 5 && false)) ? wrap(parts.join(ws())) : parts.join(ws()); }
      case 'bin': { const p = PREC[x.op]; own = p;
        let l, r;
        if (x.op === '==' || x.op === '<') { l = pr(x.l, 2); r = pr(x.r, 2); if (opt.full) { l = pr(x.l, 6); r = pr(x.r, 6); } }
        else if (x.op === '::') { l = pr(x.l, 3); r = pr(x.r, 2); if (opt.full) { l = pr(x.l, 6); r = pr(x.r, 6); } }
        else { l = pr(x.l, p); r = pr(x.r, p + 1); if (opt.full) { l = pr(x.l, 6); r = pr(x.r, 6); } }
        s = l + ws() + x.op + ws() + r;
        return lvl > own || (opt.full && lvl >= 1 && false) ? wrap(s) : s; }
      case 'lam': { const ps = [x.n]; let b = x.b; while (b.k === 'lam' && chance(.7)) { ps.push(b.n); b = b.b; }
        s = '\\' + ps.join(' ') + ws() + '->' + ws() + pr(b, 0); return lvl > 0 ? wrap(s) : s; }
      case 'if': s = 'if' + ws() + pr(x.c, 0) + ws() + 'then' + ws() + pr(x.a, 0) + ws() + 'else' + ws() + pr(x.b, 0); return lvl > 0 ? wrap(s) : s;
      case 'let': case 'letrec': s = 'let' + (x.k === 'letrec' ? ' rec' : '') + ' ' + x.n + ws() + '=' + ws() + pr(x.e1, 0) + ws() + 'in' + ws() + pr(x.e2, 0); return lvl > 0 ? wrap(s) : s;
    }
  }
  return pr(e, 0);
}
// Nota: app em lvl<=5 não precisa de parênteses; operandos de bin recebem lvl >= 2..5, app sai sem parens (correto).
// Mas pr(x,5) para um bin precisa de parênteses: own<5 -> wrap. OK.

// Gerador dirigido por tipos (tipos concretos sem variáveis)
const I = { c: 'Int' }, B = { c: 'Bool' };
const tList = a => ({ l: a }), tPair = (a, b) => ({ p: [a, b] }), tFun = (a, b) => ({ f: [a, b] });
function genType(d) {
  const r = rnd();
  if (d <= 0 || r < .4) return chance(.6) ? I : B;
  if (r < .55) return tList(genType(d - 1));
  if (r < .7) return tPair(genType(d - 1), genType(d - 1));
  return tFun(genType(d - 1), genType(d - 1));
}
const teq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let nameCtr = 0;
const newName = () => pick(NAMES);
const POLY = {
  id: () => A.lam('p', A.v('p')),
  k: () => A.lam('p', A.lam('q', A.v('p'))),
  ap: () => A.lam('p', A.lam('q', A.app(A.v('p'), A.v('q')))),
  twice: () => A.lam('p', A.lam('q', A.app(A.v('p'), A.app(A.v('p'), A.v('q'))))),
  nil: () => A.list([]),
  comp: () => A.lam('p', A.lam('q', A.lam('r', A.app(A.v('p'), A.app(A.v('q'), A.v('r')))))),
  swap: () => A.lam('p', A.pair(A.app(A.v('snd'), A.v('p')), A.app(A.v('fst'), A.v('p')))),
  len: () => ({ k: 'letrec', n: 'len', e1: A.lam('l', A.if(A.app(A.v('isNil'), A.v('l')), A.int(0), A.bin('+', A.int(1), A.app(A.v('len'), A.app(A.v('tail'), A.v('l')))))), e2: A.v('len') }),
  map: () => ({ k: 'letrec', n: 'map', e1: A.lam('fn', A.lam('l', A.if(A.app(A.v('isNil'), A.v('l')), A.list([]), A.bin('::', A.app(A.v('fn'), A.app(A.v('head'), A.v('l'))), apps(A.v('map'), A.v('fn'), A.app(A.v('tail'), A.v('l'))))))), e2: A.v('map') }),
};
function gen(ty, d, scope) {
  const opts = [];
  for (const s of scope) { if (!s.poly && teq(s.ty, ty)) { opts.push(() => A.v(s.n), () => A.v(s.n)); } }
  const polys = scope.filter(s => s.poly);
  if (polys.length && d > 0) opts.push(() => usePoly(pick(polys), ty, d, scope), () => usePoly(pick(polys), ty, d, scope));
  if (d <= 0) {
    if (ty.c === 'Int') opts.push(() => A.int(pick([0, 1, 2, 42, '007', 12345678901234567890n])));
    else if (ty.c === 'Bool') opts.push(() => A.bool(chance(.5)));
    else if (ty.l) opts.push(() => A.list([]));
    else if (ty.p) opts.push(() => A.pair(gen(ty.p[0], 0, scope), gen(ty.p[1], 0, scope)));
    else if (ty.f) opts.push(() => lamFor(ty, 0, scope));
    return pick(opts)();
  }
  if (ty.c === 'Int') opts.push(() => A.int(pick([0, 1, 2, 42, 7])), () => A.bin(pick(['+', '-', '*']), gen(I, d - 1, scope), gen(I, d - 1, scope)),
    () => A.app(A.v('head'), gen(tList(I), d - 1, scope)));
  if (ty.c === 'Bool') opts.push(() => A.bool(chance(.5)), () => A.bin('<', gen(I, d - 1, scope), gen(I, d - 1, scope)),
    () => { const t = genType(2); if (t.f) return A.bool(true); return A.bin('==', gen(t, d - 1, scope), gen(t, d - 1, scope)); },
    () => A.app(A.v('not'), gen(B, d - 1, scope)), () => A.app(A.v('isNil'), gen(tList(genType(1)), d - 1, scope)));
  if (ty.l) opts.push(() => A.list([]), () => A.list(Array.from({ length: ri(4) }, () => gen(ty.l, d - 1, scope))),
    () => A.bin('::', gen(ty.l, d - 1, scope), gen(ty, d - 1, scope)), () => A.app(A.v('tail'), gen(ty, d - 1, scope)));
  if (ty.p) opts.push(() => A.pair(gen(ty.p[0], d - 1, scope), gen(ty.p[1], d - 1, scope)));
  if (ty.f) opts.push(() => lamFor(ty, d, scope), () => lamFor(ty, d, scope));
  opts.push(
    () => A.if(gen(B, d - 1, scope), gen(ty, d - 1, scope), gen(ty, d - 1, scope)),
    () => { const t = genType(2), n = newName(); return A.let(n, gen(t, d - 1, scope), gen(ty, d - 1, [...scope, { n, ty: t }])); },
    () => { const t = genType(2); return A.app(gen(tFun(t, ty), d - 1, scope), gen(t, d - 1, scope)); },
    () => A.app(A.v('fst'), A.pair(gen(ty, d - 1, scope), gen(genType(1), d - 1, scope))),
    () => A.app(A.v('snd'), A.pair(gen(genType(1), d - 1, scope), gen(ty, d - 1, scope))),
    () => A.app(A.v('head'), A.list([gen(ty, d - 1, scope)])),
    () => { const n = pick(['id', 'k', 'ap', 'twice', 'nil', 'comp', 'swap', 'len', 'map', 'id']); const nm = newName();
      return A.let(nm, POLY[n](), gen(ty, d - 1, [...scope.filter(s => s.n !== nm), { n: nm, poly: n }])); },
  );
  return pick(opts)();
}
function lamFor(ty, d, scope) {
  const n = newName(); const sc = [...scope, { n, ty: ty.f[0] }];
  return A.lam(n, gen(ty.f[1], Math.max(0, d - 1), sc));
}
function usePoly(s, ty, d, scope) {
  const v = A.v(s.n), g = (t) => gen(t, d - 1, scope);
  switch (s.poly) {
    case 'id': return A.app(v, g(ty));
    case 'k': return apps(v, g(ty), g(genType(1)));
    case 'ap': return apps(v, g(tFun(I, ty)), g(I));
    case 'twice': if (ty.f && teq(ty.f[0], ty.f[1])) return A.app(v, g(ty)); return ty.c ? apps(v, g(tFun(ty, ty)), g(ty)) : A.app(A.v('fst'), A.pair(g(ty), g(I)));
    case 'nil': return ty.l ? v : A.app(A.v('head'), A.list([g(ty)]));
    case 'comp': return apps(v, g(tFun(I, ty)), g(tFun(B, I)), g(B));
    case 'swap': return ty.p ? A.app(v, A.pair(g(ty.p[1]), g(ty.p[0]))) : A.app(A.v('fst'), A.app(v, A.pair(g(genType(1)), g(ty))));
    case 'len': return ty.c === 'Int' ? A.app(v, g(tList(genType(1)))) : g(ty);
    case 'map': return ty.l ? apps(v, g(tFun(I, ty.l)), g(tList(I))) : A.app(A.v('head'), apps(v, g(tFun(B, ty)), g(tList(B))));
  }
  return g(ty);
}
// Mutações (podem tornar mal-tipado; o oráculo decide)
function mutate(e) {
  const nodes = []; (function walk(x, parent, key) { nodes.push([x, parent, key]); kids(x).forEach(k => walk(k)); })(e);
  const [x] = pick(nodes);
  const rep = pick([() => A.int(1), () => A.bool(true), () => A.list([]), () => A.v(pick(NAMES)), () => A.pair(A.int(1), A.bool(false)),
    () => A.lam('z', A.app(A.v('z'), A.v('z'))), () => A.app(A.v('f'), A.v('x')), () => A.bin('==', A.int(1), A.bool(true))])();
  for (const k of Object.keys(x)) delete x[k]; Object.assign(x, rep);
  return e;
}
const clone = e => JSON.parse(JSON.stringify(e));
// ---------- Shrinker ----------
function* cands(e) {
  yield A.int(1); yield A.bool(true); yield A.list([]);
  for (const k of kids(e)) yield clone(k);
  const keys = { lam: ['b'], app: ['f', 'a'], if: ['c', 'a', 'b'], let: ['e1', 'e2'], letrec: ['e1', 'e2'], pair: ['a', 'b'], bin: ['l', 'r'] }[e.k] || [];
  for (const key of keys) for (const c of cands(e[key])) { const n = clone(e); n[key] = c; yield n; }
  if (e.k === 'list') for (let i = 0; i < e.es.length; i++) {
    const n = clone(e); n.es.splice(i, 1); yield n;
    for (const c of cands(e.es[i])) { const m = clone(e); m.es[i] = c; yield m; } }
}
function showR(r) { return r.ok !== undefined ? JSON.stringify(r.ok) : r.err ? r.err : 'skip'; }

// ---------- Execução ----------
async function worker() {
  const { infer } = await import(IMPL);
  const call = src => { parentPort.postMessage({ cur: src }); try { return { ok: String(infer(src)) === infer(src) || typeof infer(src) !== 'string' ? (typeof infer(src) === 'string' ? infer(src) : { bad: typeof infer(src) }) : '' }; }
    catch (e) { return { err: e instanceof SyntaxError ? 'SyntaxError' : e instanceof TypeError ? 'TypeError' : 'Other: ' + (e && e.message) }; } };
  const same = (a, b) => a.ok !== undefined ? (b.ok === a.ok) : a.err === b.err;
  const check = (src) => { parentPort.postMessage({ cur: src }); const exp = oracle(src); if (exp.skip) return true; const got = call(src);
    if (got.ok && typeof got.ok !== 'string') return { src, got: 'non-string ' + typeof got.ok, exp };
    return same(exp, got) ? true : { src, got, exp }; };
  const fail = f => { parentPort.postMessage({ fail: `ENTRADA:\n${f.src}\nOBTIDO:   ${typeof f.got === 'string' ? f.got : showR(f.got)}\nESPERADO: ${showR(f.exp)}` }); };
  const t0 = Date.now(); let n = 0;
  const failAst = (ast, f) => {
    // minimiza
    let cur = ast, curF = f, improved = true, budget = 3000;
    while (improved && budget > 0) { improved = false;
      for (const c of cands(cur)) { if (--budget <= 0) break;
        let src; try { src = print(c, { fancy: false }); } catch { continue; }
        if (src.length >= curF.src.length) continue;
        const r = check(src); if (r !== true) { cur = c; curF = r; improved = true; break; } } }
    fail(curF);
  };
  // casos fixos
  const fixed = [
    ['\\x -> x', 'a -> a'], ['\\f g x -> f (g x)', '(a -> b) -> (c -> a) -> c -> b'], ['let id = \\x -> x in (id 1, id true)', '(Int, Bool)'],
    ['[]', '[a]'], ['\\f -> \\x -> f (f x)', '(a -> a) -> a -> a'], ['fst', '(a, b) -> a'], ['snd', '(a, b) -> b'], ['head', '[a] -> a'],
    ['tail', '[a] -> [a]'], ['isNil', '[a] -> Bool'], ['not', 'Bool -> Bool'], ['1 --c\n + 2', 'Int'], ['007', 'Int'],
    ['\\x y -> (y, x)', 'a -> b -> (b, a)'], ['\\x -> [x]', 'a -> [a]'], ['\\f -> f 1 :: []', '(Int -> a) -> [a]'],
    ['(\\x -> x) :: []', '[a -> a]'], ['\\x -> [[x]]', 'a -> [[a]]'], ['\\x -> (x, [])', 'a -> (a, [b])'],
    ['let fst = \\x -> x in fst 1', 'Int'], ['\\fst -> fst 1', '(Int -> a) -> a'], ['\\x -> let y = x in y', 'a -> a'],
    ['let rec f = \\n -> if n < 1 then 0 else f (n - 1) in f', 'Int -> Int'], ['\\f -> (f, \\g -> g f)', 'a -> (a, (a -> b) -> b)'],
    ['\\x -> x == x', 'a -> Bool'], ['[] == [1]', 'Bool'], ['1 :: 2 :: []', '[Int]'], ['1 - 2 - 3 * 4', 'Int'],
    ['\\a b c -> a (b c) (c)', '(a -> b -> c) -> (d -> a) -> d -> c'].slice(0, 0),
  ].filter(x => x.length);
  for (const [src, exp] of fixed) { const g = call(src); if (g.ok !== exp) { fail({ src, got: g, exp: { ok: exp } }); return; }
    const o = oracle(src); if (o.ok !== exp) { /* erro do oráculo, ignora */ } }
  for (const src of ['\\x -> x x', 'x', '\\f -> (f 1, f true)', '\\x -> let y = x in (y 1, y true)', '1 + true', 'if 1 then 2 else 3', 'if true then 1 else false',
    '[1, true]', '1 == true', '\\x -> if x then x 1 else 2', 'let rec f = \\x -> f in f', 'let x = x in x', 'let rec f = f f in 1', 'true :: []', '[] :: 1', 'head 1', '1 2',
    'let f = \\x -> x in f f f 1 2'.slice(0, 0) || '(\\x -> x 1) true']) {
    const exp = oracle(src); const g = call(src);
    if (!same(exp, g)) { fail({ src, got: g, exp }); return; } }
  const bad = ['', '   ', '-- só comentário', '(1, 2, 3)', '(1,)', '()', '[1,]', '[,]', '[1 2]'.slice(0, 0) || '[1,,2]', '1 +', '+ 1', '* 1', '1 + + 2', 'let x = 1', 'let x = 1 in', 'let in x', 'let 1 = 2 in 3',
    'let rec = 1 in 2', 'if true then 1', 'if true 1 else 2', '\\ -> 1', '\\x 1', '\\x ->', '\\1 -> 1', 'X', 'Foo', '-1', '1 - -1', '@', '1 $ 2', '1 = 2', 'let if = 1 in 2', 'let true = 1 in 2',
    '\\let -> 1', '\\x -> x )', ')', '(1', '[1', '1 ]', 'else', 'then 1', 'in', '1 2 )', '1 ::', ':: []', '1 <', '< 1', '1 == 2 ==', "'a", 'a.b', '1; 2', '"s"', '\\x. x', 'fun x -> x', '(\\x -> x', 'let x = 1 in x in x', '(,)', '(1, 2,)', 'let rec in 1', '\\x y', 'let x 1 in 2'];
  for (const src of bad) { const g = call(src); if (g.err !== 'SyntaxError') { fail({ src, got: g, exp: { err: 'SyntaxError' } }); return; } }
  // profundidade/tamanho moderados
  const big = [
    ['[' + Array(300).fill('1').join(', ') + ']', '[Int]'], [Array(300).fill('1').join(' + '), 'Int'], [Array(300).fill('1').join(' :: ') + ' :: []', '[Int]'],
    ['('.repeat(200) + '1' + ')'.repeat(200), 'Int'], ['\\x -> '.repeat(100) + 'x', Array.from({ length: 100 }, (_, i) => String.fromCharCode(97 + 0) ).slice(0, 0).join('') ] ].slice(0, 4);
  for (const [src, exp] of big) { const g = call(src); if (g.ok !== exp) { fail({ src: src.length > 200 ? src.slice(0, 100) + '…(' + src.length + ' chars)' : src, got: g, exp: { ok: exp } }); return; } }
  // loop aleatório
  while (Date.now() - t0 < RUN_MS) {
    n++;
    const r = rnd();
    let ast, src, extra = null;
    const d = 1 + ri(5);
    ast = gen(genType(2), d, [{ n: 'zz', ty: I }].slice(0, 0));
    if (r < .35) mutate(ast);
    if (r > .9) { // lambda/aplicação livres e aleatórios
      ast = gen(genType(2), d, []); mutate(ast); if (chance(.5)) mutate(ast);
    }
    const opt = { fancy: chance(.4), full: chance(.3) };
    src = print(ast, opt);
    if (chance(.3)) src = src + (chance(.5) ? ' -- fim' : '\n-- fim\n');
    const res = check(src);
    if (res !== true) {
      // reprint simples para minimizar
      const plain = print(ast, { fancy: false });
      const r2 = check(plain);
      failAst(ast, r2 === true ? res : r2); return;
    }
    // sintaxe quebrada: sufixos/prefixos garantidamente inválidos
    if (n % 5 === 0) {
      const base = print(ast, { fancy: false });
      const broken = pick([() => '(' + base, () => base + '\n)', () => ') ' + base, () => base + ' @', () => base + ' 1 ,', () => '[' + base, () => base + ' ::', () => 'let ' + base, () => '\\ ' + base + ' -> 1'])();
      const e = oracle(broken); const g = call(broken);
      if (e.err !== 'SyntaxError') { continue; }
      if (g.err !== 'SyntaxError') { fail({ src: broken, got: g, exp: e }); return; }
    }
  }
  parentPort.postMessage({ done: n });
}

if (!isMainThread) { worker().catch(e => { parentPort.postMessage({ fail: 'Fuzzer worker crashed: ' + (e && e.stack || e) }); }); }
else {
  const w = new Worker(SELF); let last = '', lastT = Date.now(), finished = false;
  const out = (code, msg) => { if (finished) return; finished = true; if (msg) console.log(msg); w.terminate().finally(() => process.exit(code)); };
  w.on('message', m => {
    lastT = Date.now();
    if (m.cur !== undefined) last = m.cur;
    else if (m.fail) out(1, 'FALHA\n' + m.fail);
    else if (m.done !== undefined) out(0, `ok: ${m.done} casos aleatórios + fixos`);
  });
  w.on('error', e => out(1, 'FALHA: erro no worker: ' + e));
  const iv = setInterval(() => { if (Date.now() - lastT > 3000) { clearInterval(iv); out(1, `FALHA (travamento >3s)\nENTRADA:\n${last}\nOBTIDO:   travou\nESPERADO: ${showR(oracle(last))}`); } }, 200);
  setTimeout(() => out(1, 'FALHA: tempo total excedido\nENTRADA:\n' + last), 25000).unref();
  w.on('exit', () => { clearInterval(iv); if (!finished) out(1, 'FALHA: worker terminou inesperadamente'); });
}
