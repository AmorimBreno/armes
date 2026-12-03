// Inferência de tipos Hindley-Milner (com let-polimorfismo, let rec e níveis
// de generalização). Sem dependências. ESM.

// ---------------------------------------------------------------------------
// Léxico
// ---------------------------------------------------------------------------

const KEYWORDS = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);
const SYMBOLS = ['->', '==', '::', '<', '+', '-', '*', '\\', '=', '(', ')', ',', '[', ']'];

function lex(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (c === '-' && src[i + 1] === '-') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (/[a-z_]/.test(c)) {
      const start = i;
      i++;
      while (i < src.length && /[A-Za-z0-9_']/.test(src[i])) i++;
      const word = src.slice(start, i);
      tokens.push({ t: KEYWORDS.has(word) ? 'kw' : 'id', v: word, pos: start });
      continue;
    }
    if (/[0-9]/.test(c)) {
      const start = i;
      while (i < src.length && /[0-9]/.test(src[i])) i++;
      tokens.push({ t: 'int', v: src.slice(start, i), pos: start });
      continue;
    }
    const sym = SYMBOLS.find((s) => src.startsWith(s, i));
    if (sym !== undefined) {
      tokens.push({ t: 'sym', v: sym, pos: i });
      i += sym.length;
      continue;
    }
    throw new SyntaxError(`caractere inesperado '${c}' na posição ${i}`);
  }
  tokens.push({ t: 'eof', v: '<fim>', pos: src.length });
  return tokens;
}

// ---------------------------------------------------------------------------
// Sintaxe (descida recursiva). Operadores binários viram aplicações de
// variáveis pré-definidas ('+', '==', '::', ...), que não podem ser sombreadas.
// ---------------------------------------------------------------------------

function parse(tokens) {
  let p = 0;
  const peek = () => tokens[p];
  const isSym = (v) => peek().t === 'sym' && peek().v === v;
  const isKw = (v) => peek().t === 'kw' && peek().v === v;
  const next = () => tokens[p++];
  const fail = (what) => {
    const tk = peek();
    const found = tk.t === 'eof' ? 'fim da entrada' : `'${tk.v}'`;
    throw new SyntaxError(`esperado ${what}, encontrado ${found} na posição ${tk.pos}`);
  };
  const expectSym = (v) => { if (!isSym(v)) fail(`'${v}'`); return next(); };
  const expectKw = (v) => { if (!isKw(v)) fail(`'${v}'`); return next(); };
  const expectId = () => {
    if (peek().t !== 'id') fail('identificador');
    return next().v;
  };

  const app = (f, a) => ({ k: 'app', f, a });
  const v = (name) => ({ k: 'var', name });
  const bin = (op, l, r) => app(app(v(op), l), r);

  function parseExpr() {
    if (isKw('let')) {
      next();
      const rec = isKw('rec');
      if (rec) next();
      const name = expectId();
      expectSym('=');
      const e1 = parseExpr();
      expectKw('in');
      const e2 = parseExpr();
      return { k: 'let', rec, name, e1, e2 };
    }
    if (isSym('\\')) {
      next();
      const params = [];
      while (peek().t === 'id') params.push(next().v);
      if (params.length === 0) fail('parâmetro de lambda');
      expectSym('->');
      let body = parseExpr();
      for (let i = params.length - 1; i >= 0; i--) body = { k: 'lam', param: params[i], body };
      return body;
    }
    if (isKw('if')) {
      next();
      const c = parseExpr();
      expectKw('then');
      const t = parseExpr();
      expectKw('else');
      const e = parseExpr();
      return { k: 'if', c, t, e };
    }
    return parseCmp();
  }

  function parseCmp() {
    const l = parseCons();
    if (isSym('==') || isSym('<')) {
      const op = next().v;
      const r = parseCons();
      return bin(op, l, r);
    }
    return l;
  }

  function parseCons() {
    const l = parseAdd();
    if (isSym('::')) {
      next();
      const r = parseCons();
      return bin('::', l, r);
    }
    return l;
  }

  function parseAdd() {
    let l = parseMul();
    while (isSym('+') || isSym('-')) {
      const op = next().v;
      l = bin(op, l, parseMul());
    }
    return l;
  }

  function parseMul() {
    let l = parseApp();
    while (isSym('*')) {
      next();
      l = bin('*', l, parseApp());
    }
    return l;
  }

  function atomStart() {
    const tk = peek();
    return tk.t === 'int' || tk.t === 'id' ||
      (tk.t === 'kw' && (tk.v === 'true' || tk.v === 'false')) ||
      (tk.t === 'sym' && (tk.v === '(' || tk.v === '['));
  }

  function parseApp() {
    let f = parseAtom();
    while (atomStart()) f = app(f, parseAtom());
    return f;
  }

  function parseAtom() {
    const tk = peek();
    if (tk.t === 'int') { next(); return { k: 'int' }; }
    if (tk.t === 'id') { next(); return v(tk.v); }
    if (tk.t === 'kw' && (tk.v === 'true' || tk.v === 'false')) { next(); return { k: 'bool' }; }
    if (isSym('(')) {
      next();
      const e = parseExpr();
      if (isSym(',')) {
        next();
        const e2 = parseExpr();
        expectSym(')');
        return { k: 'pair', a: e, b: e2 };
      }
      expectSym(')');
      return e;
    }
    if (isSym('[')) {
      next();
      const items = [];
      if (!isSym(']')) {
        items.push(parseExpr());
        while (isSym(',')) { next(); items.push(parseExpr()); }
      }
      expectSym(']');
      return { k: 'list', items };
    }
    fail('expressão');
  }

  const ast = parseExpr();
  if (peek().t !== 'eof') fail('fim da entrada');
  return ast;
}

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

// Variável de tipo (metavariável) com nível para generalização (Rémy).
class TVar {
  constructor(level) {
    this.ref = null;
    this.level = level;
  }
}

// Construtores: 'Int', 'Bool', '->' (2 args), '[]' (1 arg), '(,)' (2 args).
const con = (name, args = []) => ({ k: 'con', name, args });
const INT = con('Int');
const BOOL = con('Bool');
const fun = (a, b) => con('->', [a, b]);
const listOf = (a) => con('[]', [a]);
const pairOf = (a, b) => con('(,)', [a, b]);

function prune(t) {
  while (t instanceof TVar && t.ref !== null) t = t.ref;
  return t;
}

function bindVar(v, t) {
  // Verificação de ocorrência + ajuste de níveis.
  const walk = (u) => {
    u = prune(u);
    if (u instanceof TVar) {
      if (u === v) throw new TypeError(`tipo infinito: ${show(v)} ocorre em ${show(t)}`);
      if (u.level > v.level) u.level = v.level;
    } else {
      for (const a of u.args) walk(a);
    }
  };
  walk(t);
  v.ref = t;
}

function unify(a, b) {
  a = prune(a);
  b = prune(b);
  if (a === b) return;
  if (a instanceof TVar) return bindVar(a, b);
  if (b instanceof TVar) return bindVar(b, a);
  if (a.name !== b.name || a.args.length !== b.args.length) {
    throw new TypeError(`erro de unificação: ${show(a)} não é compatível com ${show(b)}`);
  }
  for (let i = 0; i < a.args.length; i++) unify(a.args[i], b.args[i]);
}

function freeVars(t, out = new Set()) {
  t = prune(t);
  if (t instanceof TVar) out.add(t);
  else for (const a of t.args) freeVars(a, out);
  return out;
}

// Esquema: { generics: TVar[], type }.
function generalize(t, lvl) {
  const generics = [...freeVars(t)].filter((v) => v.level > lvl);
  return { generics, type: t };
}

function instantiate(scheme, lvl) {
  if (scheme.generics.length === 0) return scheme.type;
  const map = new Map();
  for (const g of scheme.generics) map.set(g, new TVar(lvl));
  const copy = (t) => {
    t = prune(t);
    if (t instanceof TVar) return map.get(t) ?? t;
    return con(t.name, t.args.map(copy));
  };
  return copy(scheme.type);
}

function letterName(i) {
  return String.fromCharCode(97 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26)) : '');
}

// Impressão com renomeação na ordem da primeira aparição no texto.
function show(t) {
  const names = new Map();
  const nameOf = (v) => {
    if (!names.has(v)) names.set(v, letterName(names.size));
    return names.get(v);
  };
  const go = (t, ctx) => {
    t = prune(t);
    if (t instanceof TVar) return nameOf(t);
    switch (t.name) {
      case '->': {
        const s = `${go(t.args[0], 'left')} -> ${go(t.args[1], 'top')}`;
        return ctx === 'left' ? `(${s})` : s;
      }
      case '[]':
        return `[${go(t.args[0], 'top')}]`;
      case '(,)': {
        const x = go(t.args[0], 'top');
        const y = go(t.args[1], 'top');
        return `(${x}, ${y})`;
      }
      default:
        return t.name;
    }
  };
  return go(t, 'top');
}

// ---------------------------------------------------------------------------
// Ambiente e pré-definidos
// ---------------------------------------------------------------------------

// Ambiente como lista encadeada: { name, scheme, next }.
const bindEnv = (env, name, scheme) => ({ name, scheme, next: env });
function lookupEnv(env, name) {
  for (let e = env; e; e = e.next) if (e.name === name) return e.scheme;
  return null;
}

function buildBaseEnv() {
  const poly = (fn) => {
    const gens = [];
    const a = new TVar(0); const b = new TVar(0);
    gens.push(a, b);
    return { generics: gens, type: fn(a, b) };
  };
  const sch = (fn) => {
    // fn recebe as variáveis genéricas e devolve o tipo
    const a = new TVar(0); const b = new TVar(0);
    return { generics: [a, b], type: fn(a, b) };
  };
  const defs = {
    fst: sch((a, b) => fun(pairOf(a, b), a)),
    snd: sch((a, b) => fun(pairOf(a, b), b)),
    head: sch((a) => fun(listOf(a), a)),
    tail: sch((a) => fun(listOf(a), listOf(a))),
    isNil: sch((a) => fun(listOf(a), BOOL)),
    not: { generics: [], type: fun(BOOL, BOOL) },
    '+': { generics: [], type: fun(INT, fun(INT, INT)) },
    '-': { generics: [], type: fun(INT, fun(INT, INT)) },
    '*': { generics: [], type: fun(INT, fun(INT, INT)) },
    '<': { generics: [], type: fun(INT, fun(INT, BOOL)) },
    '==': sch((a) => fun(a, fun(a, BOOL))),
    '::': sch((a) => fun(a, fun(listOf(a), listOf(a)))),
  };
  void poly;
  let env = null;
  for (const [name, scheme] of Object.entries(defs)) env = bindEnv(env, name, scheme);
  return env;
}

// ---------------------------------------------------------------------------
// Inferência
// ---------------------------------------------------------------------------

function inferExpr(e, env, lvl) {
  switch (e.k) {
    case 'int': return INT;
    case 'bool': return BOOL;
    case 'var': {
      const sch = lookupEnv(env, e.name);
      if (!sch) throw new TypeError(`variável não definida: ${e.name}`);
      return instantiate(sch, lvl);
    }
    case 'app': {
      const tf = inferExpr(e.f, env, lvl);
      const ta = inferExpr(e.a, env, lvl);
      const r = new TVar(lvl);
      unify(tf, fun(ta, r));
      return r;
    }
    case 'lam': {
      const p = new TVar(lvl);
      const tb = inferExpr(e.body, bindEnv(env, e.param, { generics: [], type: p }), lvl);
      return fun(p, tb);
    }
    case 'let': {
      if (!e.rec) {
        const t1 = inferExpr(e.e1, env, lvl + 1);
        const sch = generalize(t1, lvl);
        return inferExpr(e.e2, bindEnv(env, e.name, sch), lvl);
      }
      const v = new TVar(lvl + 1);
      const env1 = bindEnv(env, e.name, { generics: [], type: v });
      const t1 = inferExpr(e.e1, env1, lvl + 1);
      unify(v, t1);
      const sch = generalize(v, lvl);
      return inferExpr(e.e2, bindEnv(env, e.name, sch), lvl);
    }
    case 'if': {
      unify(inferExpr(e.c, env, lvl), BOOL);
      const tt = inferExpr(e.t, env, lvl);
      const te = inferExpr(e.e, env, lvl);
      unify(tt, te);
      return tt;
    }
    case 'pair':
      return pairOf(inferExpr(e.a, env, lvl), inferExpr(e.b, env, lvl));
    case 'list': {
      const elem = new TVar(lvl);
      for (const item of e.items) unify(elem, inferExpr(item, env, lvl));
      return listOf(elem);
    }
    default:
      throw new Error(`nó desconhecido: ${e.k}`);
  }
}

export function infer(source) {
  const ast = parse(lex(source));
  const t = inferExpr(ast, buildBaseEnv(), 0);
  return show(t);
}
