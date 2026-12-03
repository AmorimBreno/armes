// Inferência de tipos Hindley-Milner (Algoritmo W, com níveis para generalização).
// Sem dependências. ESM, Node 22.

const KEYWORDS = new Set(['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false']);
const RE_ID = /[a-z_][A-Za-z0-9_']*/y;
const RE_INT = /[0-9]+/y;
const SYMS2 = ['->', '==', '::'];
const SYMS1 = ['\\', '=', '<', '+', '-', '*', '(', ')', ',', '[', ']'];

// ---------------------------------------------------------------- léxico

function tokenize(src) {
  const toks = [];
  let i = 0;
  for (;;) {
    while (i < src.length) {
      if (/\s/.test(src[i])) i++;
      else if (src.startsWith('--', i)) {
        while (i < src.length && src[i] !== '\n') i++;
      } else break;
    }
    if (i >= src.length) {
      toks.push({ t: 'eof', pos: i });
      return toks;
    }
    const start = i;
    RE_ID.lastIndex = i;
    let m = RE_ID.exec(src);
    if (m) {
      const word = m[0];
      toks.push(KEYWORDS.has(word)
        ? { t: word, v: word, pos: start }
        : { t: 'id', v: word, pos: start });
      i += word.length;
      continue;
    }
    RE_INT.lastIndex = i;
    m = RE_INT.exec(src);
    if (m) {
      toks.push({ t: 'int', v: Number(m[0]), pos: start });
      i += m[0].length;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (SYMS2.includes(two)) {
      toks.push({ t: two, pos: start });
      i += 2;
      continue;
    }
    const one = src[i];
    if (SYMS1.includes(one)) {
      toks.push({ t: one, pos: start });
      i += 1;
      continue;
    }
    throw new SyntaxError(`caractere inesperado '${one}' na posição ${i}`);
  }
}

// ---------------------------------------------------------------- sintaxe

function parse(src) {
  const toks = tokenize(src);
  let p = 0;

  const fail = (msg) => {
    const tok = toks[p];
    const found = tok.t === 'eof' ? 'fim da entrada' : `'${tok.v ?? tok.t}'`;
    throw new SyntaxError(`${msg}, encontrado ${found} na posição ${tok.pos}`);
  };
  const at = (t) => toks[p].t === t;
  const next = () => toks[p++];
  const expect = (t) => {
    if (!at(t)) fail(`esperado '${t}'`);
    return next();
  };
  const ident = () => {
    if (!at('id')) fail('esperado identificador');
    return next().v;
  };

  function expr() {
    if (at('let')) {
      next();
      const rec = at('rec');
      if (rec) next();
      const name = ident();
      expect('=');
      const e1 = expr();
      expect('in');
      const e2 = expr();
      return { t: 'let', rec, name, e1, e2 };
    }
    if (at('\\')) {
      next();
      const params = [ident()];
      while (at('id')) params.push(ident());
      expect('->');
      let body = expr();
      for (let i = params.length - 1; i >= 0; i--) {
        body = { t: 'lam', name: params[i], body };
      }
      return body;
    }
    if (at('if')) {
      next();
      const c = expr();
      expect('then');
      const th = expr();
      expect('else');
      const el = expr();
      return { t: 'if', c, th, el };
    }
    return cmp();
  }

  function cmp() {
    const l = cons();
    if (at('==') || at('<')) {
      const op = next().t;
      const r = cons();
      return { t: 'bin', op, l, r };
    }
    return l;
  }

  function cons() {
    const h = add();
    if (at('::')) {
      next();
      return { t: 'cons', h, tl: cons() };
    }
    return h;
  }

  function add() {
    let l = mul();
    while (at('+') || at('-')) {
      const op = next().t;
      l = { t: 'bin', op, l, r: mul() };
    }
    return l;
  }

  function mul() {
    let l = app();
    while (at('*')) {
      next();
      l = { t: 'bin', op: '*', l, r: app() };
    }
    return l;
  }

  const startsAtom = () =>
    ['int', 'id', 'true', 'false', '(', '['].includes(toks[p].t);

  function app() {
    let f = atom();
    while (startsAtom()) f = { t: 'app', f, a: atom() };
    return f;
  }

  function atom() {
    if (at('int')) return { t: 'int', v: next().v };
    if (at('true')) { next(); return { t: 'bool', v: true }; }
    if (at('false')) { next(); return { t: 'bool', v: false }; }
    if (at('id')) return { t: 'var', name: next().v };
    if (at('(')) {
      next();
      const e = expr();
      if (at(',')) {
        next();
        const b = expr();
        expect(')');
        return { t: 'pair', a: e, b };
      }
      expect(')');
      return e;
    }
    if (at('[')) {
      next();
      const items = [];
      if (!at(']')) {
        items.push(expr());
        while (at(',')) {
          next();
          items.push(expr());
        }
      }
      expect(']');
      return { t: 'list', items };
    }
    return fail('esperada expressão');
  }

  const ast = expr();
  expect('eof');
  return ast;
}

// ---------------------------------------------------------------- tipos

// Tipos: { k: 'var', id, level, ref } ou { k: 'con', name, args }
// Construtores: 'Int', 'Bool', 'List' [t], 'Pair' [a, b], 'fun' [a, b].

const con = (name, args = []) => ({ k: 'con', name, args });
const INT = con('Int');
const BOOL = con('Bool');
const fun = (a, b) => con('fun', [a, b]);
const list = (a) => con('List', [a]);
const pair = (a, b) => con('Pair', [a, b]);

function prune(t) {
  while (t.k === 'var' && t.ref) t = t.ref;
  return t;
}

// Esquema: { vars: [variáveis quantificadas], type }
const mono = (type) => ({ vars: [], type });

function poly(n, build) {
  const vars = Array.from({ length: n }, () => ({ k: 'var', id: -1, level: Infinity, ref: null }));
  return { vars, type: build(...vars) };
}

function builtins() {
  const env = new Map();
  env.set('fst', poly(2, (a, b) => fun(pair(a, b), a)));
  env.set('snd', poly(2, (a, b) => fun(pair(a, b), b)));
  env.set('head', poly(1, (a) => fun(list(a), a)));
  env.set('tail', poly(1, (a) => fun(list(a), list(a))));
  env.set('isNil', poly(1, (a) => fun(list(a), BOOL)));
  env.set('not', mono(fun(BOOL, BOOL)));
  return env;
}

// Nomes: a..z, depois a1..z1, a2..z2, ...
function letterName(n) {
  const letter = 'abcdefghijklmnopqrstuvwxyz'[n % 26];
  return n >= 26 ? letter + Math.floor(n / 26) : letter;
}

// Imprime um tipo; as variáveis livres são nomeadas na ordem de aparição no texto.
function show(type) {
  const names = new Map();
  const nameOf = (v) => {
    if (!names.has(v)) names.set(v, letterName(names.size));
    return names.get(v);
  };
  const go = (t) => {
    t = prune(t);
    if (t.k === 'var') return nameOf(t);
    switch (t.name) {
      case 'Int':
      case 'Bool':
        return t.name === 'Int' ? 'Int' : 'Bool';
      case 'List':
        return `[${go(t.args[0])}]`;
      case 'Pair': {
        const a = go(t.args[0]);
        const b = go(t.args[1]);
        return `(${a}, ${b})`;
      }
      case 'fun': {
        const left = prune(t.args[0]);
        let ls = go(t.args[0]);
        if (left.k === 'con' && left.name === 'fun') ls = `(${ls})`;
        const rs = go(t.args[1]);
        return `${ls} -> ${rs}`;
      }
      default:
        throw new Error(`tipo desconhecido: ${t.name}`);
    }
  };
  return go(type);
}

// ---------------------------------------------------------------- inferência

export function infer(source) {
  const ast = parse(source);
  let counter = 0;
  const newVar = (level) => ({ k: 'var', id: counter++, level, ref: null });

  // Verificação de ocorrência + ajuste de níveis (para generalização correta).
  const occursAdjust = (v, t) => {
    t = prune(t);
    if (t.k === 'var') {
      if (t === v) return true;
      if (t.level > v.level) t.level = v.level;
      return false;
    }
    return t.args.some((x) => occursAdjust(v, x));
  };

  const bind = (v, t) => {
    if (occursAdjust(v, t)) {
      throw new TypeError(`tipo infinito: ${show(v)} ocorre em ${show(t)}`);
    }
    v.ref = t;
  };

  const unify = (a, b) => {
    a = prune(a);
    b = prune(b);
    if (a === b) return;
    if (a.k === 'var') return bind(a, b);
    if (b.k === 'var') return bind(b, a);
    if (a.name !== b.name || a.args.length !== b.args.length) {
      throw new TypeError(`erro de unificação: ${show(a)} não é compatível com ${show(b)}`);
    }
    for (let i = 0; i < a.args.length; i++) unify(a.args[i], b.args[i]);
  };

  const instantiate = (scheme, level) => {
    if (scheme.vars.length === 0) return scheme.type;
    const map = new Map(scheme.vars.map((v) => [v, newVar(level)]));
    const copy = (t) => {
      t = prune(t);
      if (t.k === 'var') return map.get(t) ?? t;
      return con(t.name, t.args.map(copy));
    };
    return copy(scheme.type);
  };

  const generalize = (type, level) => {
    const vars = [];
    const walk = (t) => {
      t = prune(t);
      if (t.k === 'var') {
        if (t.level > level && !vars.includes(t)) vars.push(t);
      } else {
        t.args.forEach(walk);
      }
    };
    walk(type);
    return { vars, type };
  };

  const lookup = (env, name) => {
    const sc = env.get(name);
    if (!sc) throw new TypeError(`variável não definida: ${name}`);
    return sc;
  };

  const w = (n, env, level) => {
    switch (n.t) {
      case 'int':
        return INT;
      case 'bool':
        return BOOL;
      case 'var':
        return instantiate(lookup(env, n.name), level);
      case 'lam': {
        const tv = newVar(level);
        const env2 = new Map(env).set(n.name, mono(tv));
        return fun(tv, w(n.body, env2, level));
      }
      case 'app': {
        const tf = w(n.f, env, level);
        const ta = w(n.a, env, level);
        const r = newVar(level);
        unify(tf, fun(ta, r));
        return r;
      }
      case 'let': {
        if (n.rec) {
          const tf = newVar(level + 1);
          const envR = new Map(env).set(n.name, mono(tf));
          unify(tf, w(n.e1, envR, level + 1));
          const sc = generalize(tf, level);
          return w(n.e2, new Map(env).set(n.name, sc), level);
        }
        const t1 = w(n.e1, env, level + 1);
        const sc = generalize(t1, level);
        return w(n.e2, new Map(env).set(n.name, sc), level);
      }
      case 'if': {
        unify(w(n.c, env, level), BOOL);
        const th = w(n.th, env, level);
        unify(th, w(n.el, env, level));
        return th;
      }
      case 'bin': {
        const l = w(n.l, env, level);
        const r = w(n.r, env, level);
        switch (n.op) {
          case '+':
          case '-':
          case '*':
            unify(l, INT);
            unify(r, INT);
            return INT;
          case '<':
            unify(l, INT);
            unify(r, INT);
            return BOOL;
          case '==':
            unify(l, r);
            return BOOL;
          default:
            throw new Error(`operador desconhecido: ${n.op}`);
        }
      }
      case 'cons': {
        const h = w(n.h, env, level);
        const tl = w(n.tl, env, level);
        unify(tl, list(h));
        return list(h);
      }
      case 'pair':
        return pair(w(n.a, env, level), w(n.b, env, level));
      case 'list': {
        const e = newVar(level);
        for (const item of n.items) unify(e, w(item, env, level));
        return list(e);
      }
      default:
        throw new Error(`nó desconhecido: ${n.t}`);
    }
  };

  return show(w(ast, builtins(), 0));
}
