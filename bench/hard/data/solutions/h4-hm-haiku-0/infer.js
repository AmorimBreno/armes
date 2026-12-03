// Inferência de tipos Hindley-Milner (algoritmo W com níveis) para uma
// pequena linguagem funcional. Sem dependências.

const KEYWORDS = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);

// ---------------------------------------------------------------------------
// Léxico
// ---------------------------------------------------------------------------

const RE_INT = /[0-9]+/y;
const RE_ID = /[a-z_][A-Za-z0-9_']*/y;

function lex(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && src[i + 1] === '-') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '->' || two === '==' || two === '::') {
      toks.push({ k: two });
      i += 2;
      continue;
    }
    if ('+-*<=\\()[],'.includes(c)) {
      toks.push({ k: c });
      i++;
      continue;
    }
    RE_INT.lastIndex = i;
    let m = RE_INT.exec(src);
    if (m) {
      toks.push({ k: 'int', v: m[0] });
      i += m[0].length;
      continue;
    }
    RE_ID.lastIndex = i;
    m = RE_ID.exec(src);
    if (m) {
      const w = m[0];
      toks.push(KEYWORDS.has(w) ? { k: w } : { k: 'id', v: w });
      i += w.length;
      continue;
    }
    throw new SyntaxError(`caractere inesperado '${c}' na posição ${i}`);
  }
  toks.push({ k: 'eof' });
  return toks;
}

// ---------------------------------------------------------------------------
// Sintaxe (descida recursiva, espelhando a gramática)
// ---------------------------------------------------------------------------

const ATOM_START = new Set(['int', 'true', 'false', 'id', '(', '[']);

class Parser {
  constructor(toks) {
    this.toks = toks;
    this.pos = 0;
  }

  peek() { return this.toks[this.pos]; }
  next() { return this.toks[this.pos++]; }
  at(k) { return this.peek().k === k; }

  fail(esperado) {
    const t = this.peek();
    const achado = t.k === 'eof' ? 'fim da entrada' : `'${t.v ?? t.k}'`;
    throw new SyntaxError(`esperado ${esperado}, encontrado ${achado}`);
  }

  eat(k) {
    if (!this.at(k)) this.fail(`'${k}'`);
    return this.next();
  }

  program() {
    const e = this.expr();
    if (!this.at('eof')) this.fail('fim da entrada');
    return e;
  }

  expr() {
    switch (this.peek().k) {
      case 'let': {
        this.next();
        let rec = false;
        if (this.at('rec')) { this.next(); rec = true; }
        const name = this.eat('id').v;
        this.eat('=');
        const e1 = this.expr();
        this.eat('in');
        const body = this.expr();
        return { tag: 'let', rec, name, e1, body };
      }
      case '\\': {
        this.next();
        const params = [];
        while (this.at('id')) params.push(this.next().v);
        if (params.length === 0) this.fail('parâmetro');
        this.eat('->');
        const body = this.expr();
        return params.reduceRight((b, p) => ({ tag: 'lam', name: p, body: b }), body);
      }
      case 'if': {
        this.next();
        const c = this.expr();
        this.eat('then');
        const t = this.expr();
        this.eat('else');
        const e = this.expr();
        return { tag: 'if', c, t, e };
      }
      default:
        return this.cmp();
    }
  }

  cmp() {
    const l = this.cons();
    if (this.at('==') || this.at('<')) {
      const op = this.next().k;
      const r = this.cons();
      return { tag: 'bin', op, l, r };
    }
    return l;
  }

  cons() {
    const l = this.add();
    if (this.at('::')) {
      this.next();
      const r = this.cons();
      return { tag: 'bin', op: '::', l, r };
    }
    return l;
  }

  add() {
    let l = this.mul();
    while (this.at('+') || this.at('-')) {
      const op = this.next().k;
      const r = this.mul();
      l = { tag: 'bin', op, l, r };
    }
    return l;
  }

  mul() {
    let l = this.app();
    while (this.at('*')) {
      this.next();
      const r = this.app();
      l = { tag: 'bin', op: '*', l, r };
    }
    return l;
  }

  app() {
    let f = this.atom();
    while (ATOM_START.has(this.peek().k)) {
      const a = this.atom();
      f = { tag: 'app', f, a };
    }
    return f;
  }

  atom() {
    const t = this.peek();
    switch (t.k) {
      case 'int':
        this.next();
        return { tag: 'int' };
      case 'true':
      case 'false':
        this.next();
        return { tag: 'bool' };
      case 'id':
        this.next();
        return { tag: 'var', name: t.v };
      case '(': {
        this.next();
        const e = this.expr();
        if (this.at(',')) {
          this.next();
          const b = this.expr();
          this.eat(')');
          return { tag: 'pair', a: e, b };
        }
        this.eat(')');
        return e;
      }
      case '[': {
        this.next();
        const items = [];
        if (!this.at(']')) {
          items.push(this.expr());
          while (this.at(',')) {
            this.next();
            items.push(this.expr());
          }
        }
        this.eat(']');
        return { tag: 'list', items };
      }
      default:
        this.fail('expressão');
    }
  }
}

// ---------------------------------------------------------------------------
// Tipos
//   variável: { k: 'var', ref, level }   (ref === null enquanto livre)
//   construtor: { k: 'con', name, args }
//     'Int', 'Bool', '[]' (lista), '(,)' (par), '->' (função)
// ---------------------------------------------------------------------------

const con = (name, args = []) => ({ k: 'con', name, args });
const INT = con('Int');
const BOOL = con('Bool');
const fn = (a, b) => con('->', [a, b]);
const list = (a) => con('[]', [a]);
const pair = (a, b) => con('(,)', [a, b]);
const newVar = (level) => ({ k: 'var', ref: null, level });

function prune(t) {
  while (t.k === 'var' && t.ref !== null) {
    if (t.ref.k === 'var' && t.ref.ref !== null) t.ref = t.ref.ref; // compressão de caminho
    t = t.ref;
  }
  return t;
}

// Verificação de ocorrência + ajuste de níveis (para generalização correta).
function occursAndAdjust(v, t) {
  t = prune(t);
  if (t.k === 'var') {
    if (t === v) return true;
    if (t.level > v.level) t.level = v.level;
    return false;
  }
  return t.args.some((a) => occursAndAdjust(v, a));
}

function unify(a, b) {
  a = prune(a);
  b = prune(b);
  if (a === b) return;
  if (a.k === 'var') return bind(a, b);
  if (b.k === 'var') return bind(b, a);
  if (a.name !== b.name || a.args.length !== b.args.length) {
    throw new TypeError(`erro de unificação: ${render(a)} não é compatível com ${render(b)}`);
  }
  for (let i = 0; i < a.args.length; i++) unify(a.args[i], b.args[i]);
}

function bind(v, t) {
  if (occursAndAdjust(v, t)) {
    throw new TypeError(`tipo infinito: não é possível construir ${render(v)} = ${render(t)}`);
  }
  v.ref = t;
}

// Esquema: { vars: Set<variável quantificada>, type }. Monotipo: vars vazio.
const mono = (type) => ({ vars: new Set(), type });

function generalize(type, level) {
  const vars = new Set();
  const walk = (t) => {
    t = prune(t);
    if (t.k === 'var') {
      if (t.level > level) vars.add(t);
    } else {
      t.args.forEach(walk);
    }
  };
  walk(type);
  return { vars, type };
}

function instantiate(scheme, ctx) {
  if (scheme.vars.size === 0) return scheme.type;
  const map = new Map();
  const copy = (t) => {
    t = prune(t);
    if (t.k === 'var') {
      if (!scheme.vars.has(t)) return t;
      if (!map.has(t)) map.set(t, newVar(ctx.level));
      return map.get(t);
    }
    return con(t.name, t.args.map(copy));
  };
  return copy(scheme.type);
}

// Renomeia variáveis livres a, b, c, ... na ordem da primeira aparição na impressão.
function letterFor(i) {
  const letra = String.fromCharCode(97 + (i % 26));
  return i >= 26 ? letra + Math.floor(i / 26) : letra;
}

function render(t) {
  const names = new Map();
  const nameOf = (v) => {
    if (!names.has(v)) names.set(v, letterFor(names.size));
    return names.get(v);
  };
  const go = (t) => {
    t = prune(t);
    if (t.k === 'var') return nameOf(t);
    switch (t.name) {
      case 'Int':
      case 'Bool':
        return t.name;
      case '[]':
        return `[${go(t.args[0])}]`;
      case '(,)': {
        const a = go(t.args[0]);
        const b = go(t.args[1]);
        return `(${a}, ${b})`;
      }
      case '->': {
        const left = prune(t.args[0]);
        const l = go(t.args[0]);
        const r = go(t.args[1]);
        const lp = left.k === 'con' && left.name === '->' ? `(${l})` : l;
        return `${lp} -> ${r}`;
      }
    }
    throw new Error(`construtor desconhecido: ${t.name}`);
  };
  return go(t);
}

// ---------------------------------------------------------------------------
// Ambiente inicial
// ---------------------------------------------------------------------------

function builtins() {
  const a = newVar(0);
  const b = newVar(0);
  const s = (vars, type) => ({ vars: new Set(vars), type });
  return new Map([
    ['fst', s([a, b], fn(pair(a, b), a))],
    ['snd', s([a, b], fn(pair(a, b), b))],
    ['head', s([a], fn(list(a), a))],
    ['tail', s([a], fn(list(a), list(a)))],
    ['isNil', s([a], fn(list(a), BOOL))],
    ['not', mono(fn(BOOL, BOOL))],
  ]);
}

// ---------------------------------------------------------------------------
// Inferência (algoritmo W)
// ---------------------------------------------------------------------------

function inferNode(node, env, ctx) {
  switch (node.tag) {
    case 'int':
      return INT;

    case 'bool':
      return BOOL;

    case 'var': {
      const scheme = env.get(node.name);
      if (!scheme) throw new TypeError(`variável não definida: ${node.name}`);
      return instantiate(scheme, ctx);
    }

    case 'lam': {
      const pt = newVar(ctx.level);
      const env2 = new Map(env).set(node.name, mono(pt));
      const bt = inferNode(node.body, env2, ctx);
      return fn(pt, bt);
    }

    case 'app': {
      const tf = inferNode(node.f, env, ctx);
      const ta = inferNode(node.a, env, ctx);
      const r = newVar(ctx.level);
      unify(tf, fn(ta, r));
      return r;
    }

    case 'if': {
      unify(inferNode(node.c, env, ctx), BOOL);
      const tt = inferNode(node.t, env, ctx);
      const te = inferNode(node.e, env, ctx);
      unify(tt, te);
      return tt;
    }

    case 'let': {
      if (!node.rec) {
        ctx.level++;
        const t1 = inferNode(node.e1, env, ctx);
        ctx.level--;
        const env2 = new Map(env).set(node.name, generalize(t1, ctx.level));
        return inferNode(node.body, env2, ctx);
      }
      ctx.level++;
      const tv = newVar(ctx.level);
      const env1 = new Map(env).set(node.name, mono(tv));
      const t1 = inferNode(node.e1, env1, ctx);
      unify(tv, t1);
      ctx.level--;
      const env2 = new Map(env).set(node.name, generalize(tv, ctx.level));
      return inferNode(node.body, env2, ctx);
    }

    case 'bin': {
      switch (node.op) {
        case '+':
        case '-':
        case '*': {
          unify(inferNode(node.l, env, ctx), INT);
          unify(inferNode(node.r, env, ctx), INT);
          return INT;
        }
        case '<': {
          unify(inferNode(node.l, env, ctx), INT);
          unify(inferNode(node.r, env, ctx), INT);
          return BOOL;
        }
        case '==': {
          const tl = inferNode(node.l, env, ctx);
          const tr = inferNode(node.r, env, ctx);
          unify(tl, tr);
          return BOOL;
        }
        case '::': {
          const tl = inferNode(node.l, env, ctx);
          const tr = inferNode(node.r, env, ctx);
          unify(tr, list(tl));
          return list(tl);
        }
      }
      throw new Error(`operador desconhecido: ${node.op}`);
    }

    case 'pair':
      return pair(inferNode(node.a, env, ctx), inferNode(node.b, env, ctx));

    case 'list': {
      const elem = newVar(ctx.level);
      for (const item of node.items) unify(elem, inferNode(item, env, ctx));
      return list(elem);
    }
  }
  throw new Error(`nó desconhecido: ${node.tag}`);
}

/**
 * Infere o tipo principal de uma expressão e o devolve como string.
 * @param {string} source
 * @returns {string}
 * @throws {SyntaxError} erro léxico ou sintático
 * @throws {TypeError} variável não definida, erro de unificação ou ocorrência
 */
export function infer(source) {
  const ast = new Parser(lex(String(source))).program();
  const t = inferNode(ast, builtins(), { level: 0 });
  return render(t);
}
