// Fuzzer da inferência Hindley-Milner (src/infer.js). Determinístico, sem dependências.
//
// Uso: node fuzz/fuzz.mjs   (≈ 20 s; sai 0 se tudo confere, 1 com o primeiro contraexemplo encolhido)
//
// Como o fuzzer sabe o que é o certo, sem oráculo externo:
//  - Programas são gerados como AST. Um modelo de Algoritmo W, escrito aqui, dá o tipo esperado.
//    A AST é renderizada em texto de formas equivalentes pela gramática (parênteses mínimos,
//    totalmente parentesizado, espaços e comentários aleatórios, binders renomeados). Todas
//    precisam dar o mesmo resultado que o modelo.
//  - Erros sintáticos são construídos de forma que sejam inválidos por gramática (tupla de 3,
//    comparação encadeada, parêntese sobrando, palavra reservada como nome, caractere ilegal).
//  - Lixo aleatório e mutações de programas válidos: só se exige robustez (string canônica,
//    SyntaxError ou TypeError, nada mais, sem travar, saída repetível).
//  - Casos fixos tirados da especificação.
// Exceção, travamento (2 s por chamada) ou erro de worker contam como falha.

import { Worker } from 'node:worker_threads';

const IMPL_URL = new URL('../src/infer.js', import.meta.url).href;
const SEMENTE = 20261204;
const N_PROGRAMAS = 6000;
const LIMITE_MS = 17000;        // após isso para de gerar casos (sai 0, avisando)
const TIMEOUT_CHAMADA_MS = 2000;
const T0 = Date.now();

// ---------------------------------------------------------------- PRNG (mulberry32)
function prng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (n) => Math.floor(next() * n),
    pick: (xs) => xs[Math.floor(next() * xs.length)],
    chance: (p) => next() < p,
  };
}

// ---------------------------------------------------------------- AST e geração
const RESERVADAS = ['let', 'rec', 'in', 'if', 'then', 'else', 'true', 'false'];
const NOMES = ['x', 'y', 'z', 'f', 'g', 'id', 'xs', "x'", '_u', 'x1', 'fst', 'snd', 'head', 'tail', 'isNil', 'not'];
const PREDEF = ['fst', 'snd', 'head', 'tail', 'isNil', 'not'];
const OPS = ['+', '-', '*', '<', '==', '::'];

function folha(r, esc) {
  const x = r.int(20);
  if (x < 3) return { k: 'int', v: r.int(10) };
  if (x < 4) return { k: 'bool', v: r.chance(0.5) };
  if (x < 17 && esc.length) return { k: 'var', n: r.pick(esc) };
  if (x < 19) return { k: 'var', n: r.pick(PREDEF) };
  return { k: 'var', n: 'nope' }; // não definida
}

function gera(r, d, esc) {
  if (d <= 0 || r.chance(0.2)) return folha(r, esc);
  switch (r.pick(['lam', 'let', 'let', 'bin', 'bin', 'bin', 'app', 'app', 'app', 'if', 'tup', 'list', 'cons', 'poli', 'poli'])) {
    case 'cons': {
      // cadeia x1 :: x2 :: ... :: cauda (associativa à direita; caudas bem tipadas são comuns)
      const xs = Array.from({ length: 1 + r.int(3) },
        () => (r.chance(0.6) ? { k: 'int', v: r.int(10) } : gera(r, d - 1, esc)));
      const cauda = r.chance(0.5) ? { k: 'list', xs: [] }
        : { k: 'list', xs: Array.from({ length: 1 + r.int(2) }, () => ({ k: 'int', v: r.int(10) })) };
      return xs.reduceRight((acc, x) => ({ k: 'bin', op: '::', l: x, r: acc }), cauda);
    }
    case 'poli': {
      // let (rec) de uma função usada duas vezes: testa generalização
      const n = r.pick(NOMES);
      const rec = r.chance(0.5);
      const p = r.pick(NOMES);
      const rhs = { k: 'lam', p, b: gera(r, d - 1, rec ? [...esc, n, p] : [...esc, p]) };
      const usa = () => ({ k: 'app', f: { k: 'var', n }, a: gera(r, d - 2, [...esc, n]) });
      return { k: 'let', rec, n, rhs, b: { k: 'tup', a: usa(), b: usa() } };
    }
    case 'lam': {
      const p = r.pick(NOMES);
      return { k: 'lam', p, b: gera(r, d - 1, [...esc, p]) };
    }
    case 'let': {
      const n = r.pick(NOMES);
      const rec = r.chance(0.3);
      const rhs = gera(r, d - 1, rec ? [...esc, n] : esc);
      return { k: 'let', rec, n, rhs, b: gera(r, d - 1, [...esc, n]) };
    }
    case 'bin':
      return { k: 'bin', op: r.pick(OPS), l: gera(r, d - 1, esc), r: gera(r, d - 1, esc) };
    case 'app':
      return { k: 'app', f: gera(r, d - 1, esc), a: gera(r, d - 1, esc) };
    case 'if':
      return { k: 'if', c: gera(r, d - 1, esc), t: gera(r, d - 1, esc), e: gera(r, d - 1, esc) };
    case 'tup':
      return { k: 'tup', a: gera(r, d - 1, esc), b: gera(r, d - 1, esc) };
    default: {
      const n = r.int(4);
      return { k: 'list', xs: Array.from({ length: n }, () => gera(r, d - 1, esc)) };
    }
  }
}

// filhos de um nó, na ordem da gramática
function kids(n) {
  switch (n.k) {
    case 'lam': return [n.b];
    case 'let': return [n.rhs, n.b];
    case 'if': return [n.c, n.t, n.e];
    case 'app': return [n.f, n.a];
    case 'bin': return [n.l, n.r];
    case 'tup': return [n.a, n.b];
    case 'list': return n.xs;
    default: return [];
  }
}
function comKids(n, ks) {
  switch (n.k) {
    case 'lam': return { ...n, b: ks[0] };
    case 'let': return { ...n, rhs: ks[0], b: ks[1] };
    case 'if': return { ...n, c: ks[0], t: ks[1], e: ks[2] };
    case 'app': return { ...n, f: ks[0], a: ks[1] };
    case 'bin': return { ...n, l: ks[0], r: ks[1] };
    case 'tup': return { ...n, a: ks[0], b: ks[1] };
    case 'list': return { ...n, xs: ks };
    default: return n;
  }
}
const tamanho = (n) => 1 + kids(n).reduce((s, k) => s + tamanho(k), 0);

// ---------------------------------------------------------------- renderização (gramática)
// Nível de precedência de cada forma: 6 átomo, 5 aplicação, 4 '*', 3 '+'/'-', 2 '::', 1 comparação, 0 let/\\/if.
const NIVEL = { int: 6, bool: 6, var: 6, tup: 6, list: 6, app: 5, lam: 0, let: 0, if: 0,
  '*': 4, '+': 3, '-': 3, '::': 2, '<': 1, '==': 1 };
const nivel = (n) => (n.k === 'bin' ? NIVEL[n.op] : NIVEL[n.k]);
// nível mínimo que a gramática exige do filho i (abaixo disso, parênteses são obrigatórios)
function minFilho(n, i) {
  switch (n.k) {
    case 'bin':
      if (n.op === '::') return i === 0 ? 3 : 2;
      if (n.op === '+' || n.op === '-') return i === 0 ? 3 : 4;
      if (n.op === '*') return i === 0 ? 4 : 5;
      return 2; // == e < : operandos são cons
    case 'app': return i === 0 ? 5 : 6;
    case 'if': case 'let': return i === 0 ? 1 : 0;
    default: return 0;
  }
}

// o = { rng (null = mínimo), extra, full, merge }
function emite(n, minL, o, out) {
  const lv = nivel(n);
  const parens = lv < minL || (o.full && lv < 6) || (o.extra && o.rng.chance(0.25));
  if (parens) out.push('(');
  switch (n.k) {
    case 'int': out.push(String(n.v)); break;
    case 'bool': out.push(n.v ? 'true' : 'false'); break;
    case 'var': out.push(n.n); break;
    case 'lam': {
      out.push('\\', n.p);
      let b = n.b;
      while (b.k === 'lam' && o.merge && o.rng.chance(0.5)) { out.push(b.p); b = b.b; }
      out.push('->');
      emite(b, 0, o, out);
      break;
    }
    case 'let':
      out.push('let');
      if (n.rec) out.push('rec');
      out.push(n.n, '=');
      emite(n.rhs, 1, o, out);
      out.push('in');
      emite(n.b, 0, o, out);
      break;
    case 'if':
      out.push('if');
      emite(n.c, minFilho(n, 0), o, out);
      out.push('then');
      emite(n.t, minFilho(n, 1), o, out);
      out.push('else');
      emite(n.e, minFilho(n, 2), o, out);
      break;
    case 'app':
      emite(n.f, minFilho(n, 0), o, out);
      emite(n.a, minFilho(n, 1), o, out);
      break;
    case 'bin':
      emite(n.l, minFilho(n, 0), o, out);
      out.push(n.op);
      emite(n.r, minFilho(n, 1), o, out);
      break;
    case 'tup':
      out.push('(');
      emite(n.a, 0, o, out);
      out.push(',');
      emite(n.b, 0, o, out);
      out.push(')');
      break;
    case 'list':
      out.push('[');
      n.xs.forEach((x, i) => { if (i) out.push(','); emite(x, 0, o, out); });
      out.push(']');
      break;
  }
  if (parens) out.push(')');
}

// separadores: sempre começam com espaço ou quebra de linha, então um '-' nunca gruda num '--'
const SEPS = [' ', ' ', '  ', '\n', ' \n ', ' -- nota\n', '\n  -- nota\n  '];
function render(ast, rng) {
  const out = [];
  if (!rng) {
    emite(ast, 0, { rng: null, extra: false, full: false, merge: false }, out);
    return out.join(' ');
  }
  emite(ast, 0, { rng, extra: true, full: rng.chance(0.3), merge: true }, out);
  let s = rng.chance(0.3) ? rng.pick(SEPS) : '';
  out.forEach((t, i) => { if (i) s += rng.pick(SEPS); s += t; });
  return s + (rng.chance(0.3) ? rng.pick(SEPS) : '');
}

// renomeia binders para nomes frescos (w1, w2, ...); nomes livres ficam como estão
function renomeia(n, env, novo) {
  switch (n.k) {
    case 'var': return env.has(n.n) ? { k: 'var', n: env.get(n.n) } : n;
    case 'lam': {
      const p = novo();
      return { k: 'lam', p, b: renomeia(n.b, new Map(env).set(n.p, p), novo) };
    }
    case 'let': {
      const x = novo();
      const e2 = new Map(env).set(n.n, x);
      return { k: 'let', rec: n.rec, n: x,
        rhs: renomeia(n.rhs, n.rec ? e2 : env, novo), b: renomeia(n.b, e2, novo) };
    }
    default: return comKids(n, kids(n).map((k) => renomeia(k, env, novo)));
  }
}
const renomeiaTudo = (a) => { let c = 0; return renomeia(a, new Map(), () => `w${++c}`); };

// ---------------------------------------------------------------- modelo de Algoritmo W (oráculo)
class ErroModelo extends Error {}
let contadorVar = 0;
const tVar = () => ({ t: 'v', ref: null, id: contadorVar++ });
const tCon = (n) => ({ t: 'c', n });
const tLis = (e) => ({ t: 'l', e });
const tPar = (a, b) => ({ t: 'p', a, b });
const tFun = (a, b) => ({ t: 'f', a, b });
const pru = (t) => { while (t.t === 'v' && t.ref) t = t.ref; return t; };

function ocorre(v, t) {
  t = pru(t);
  if (t === v) return true;
  if (t.t === 'v' || t.t === 'c') return false;
  if (t.t === 'l') return ocorre(v, t.e);
  return ocorre(v, t.a) || ocorre(v, t.b);
}
function unifica(a, b) {
  a = pru(a); b = pru(b);
  if (a === b) return;
  if (a.t === 'v') {
    if (ocorre(a, b)) throw new ErroModelo('ocorrência');
    a.ref = b;
    return;
  }
  if (b.t === 'v') return unifica(b, a);
  if (a.t !== b.t) throw new ErroModelo('incompatível');
  if (a.t === 'c') { if (a.n !== b.n) throw new ErroModelo('incompatível'); return; }
  if (a.t === 'l') return unifica(a.e, b.e);
  unifica(a.a, b.a);
  unifica(a.b, b.b);
}
function ftv(t, acc = new Set()) {
  t = pru(t);
  if (t.t === 'v') acc.add(t);
  else if (t.t === 'l') ftv(t.e, acc);
  else if (t.t === 'p' || t.t === 'f') { ftv(t.a, acc); ftv(t.b, acc); }
  return acc;
}
// ambiente: lista de { n, qs (Set de variáveis quantificadas), t }
function ftvAmbiente(env) {
  const acc = new Set();
  for (const e of env) for (const v of ftv(e.t)) if (!e.qs.has(v)) acc.add(v);
  return acc;
}
function generaliza(t, env) {
  const amb = ftvAmbiente(env);
  return { qs: new Set([...ftv(t)].filter((v) => !amb.has(v))), t };
}
function instancia(s) {
  const m = new Map();
  for (const v of s.qs) m.set(v, tVar());
  const cp = (t) => {
    t = pru(t);
    if (t.t === 'v') return m.get(t) ?? t;
    if (t.t === 'c') return t;
    if (t.t === 'l') return tLis(cp(t.e));
    return { t: t.t, a: cp(t.a), b: cp(t.b) };
  };
  return cp(s.t);
}
function predef(n) {
  const a = tVar(), b = tVar();
  const s = (qs, t) => ({ qs: new Set(qs), t });
  const B = tCon('Bool');
  switch (n) {
    case 'fst': return s([a, b], tFun(tPar(a, b), a));
    case 'snd': return s([a, b], tFun(tPar(a, b), b));
    case 'head': return s([a], tFun(tLis(a), a));
    case 'tail': return s([a], tFun(tLis(a), tLis(a)));
    case 'isNil': return s([a], tFun(tLis(a), B));
    case 'not': return s([], tFun(B, B));
    default: return null;
  }
}
function infere(n, env) {
  switch (n.k) {
    case 'int': return tCon('Int');
    case 'bool': return tCon('Bool');
    case 'var': {
      for (let i = env.length - 1; i >= 0; i--) if (env[i].n === n.n) return instancia(env[i]);
      const p = predef(n.n);
      if (p) return instancia(p);
      throw new ErroModelo(`não definida: ${n.n}`);
    }
    case 'lam': {
      const tv = tVar();
      return tFun(tv, infere(n.b, [...env, { n: n.p, qs: new Set(), t: tv }]));
    }
    case 'app': {
      const ft = infere(n.f, env);
      const at = infere(n.a, env);
      const rt = tVar();
      unifica(ft, tFun(at, rt));
      return rt;
    }
    case 'let': {
      if (!n.rec) {
        const s = generaliza(infere(n.rhs, env), env);
        return infere(n.b, [...env, { n: n.n, qs: s.qs, t: s.t }]);
      }
      const tv = tVar();
      const t1 = infere(n.rhs, [...env, { n: n.n, qs: new Set(), t: tv }]);
      unifica(tv, t1);
      const s = generaliza(tv, env);
      return infere(n.b, [...env, { n: n.n, qs: s.qs, t: s.t }]);
    }
    case 'if': {
      unifica(infere(n.c, env), tCon('Bool'));
      const tt = infere(n.t, env);
      unifica(tt, infere(n.e, env));
      return tt;
    }
    case 'tup': return tPar(infere(n.a, env), infere(n.b, env));
    case 'list': {
      const e = tVar();
      for (const x of n.xs) unifica(e, infere(x, env));
      return tLis(e);
    }
    case 'bin': {
      const l = infere(n.l, env);
      const rr = infere(n.r, env);
      const I = tCon('Int');
      switch (n.op) {
        case '+': case '-': case '*': unifica(l, I); unifica(rr, I); return I;
        case '<': unifica(l, I); unifica(rr, I); return tCon('Bool');
        case '==': unifica(l, rr); return tCon('Bool');
        case '::': unifica(rr, tLis(l)); return rr;
      }
    }
  }
  throw new Error(`nó desconhecido: ${n.k}`);
}
// nomeia variáveis livres a, b, c... na ordem da primeira aparição no texto impresso
function mostra(t) {
  const nomes = new Map();
  const go = (t) => {
    t = pru(t);
    switch (t.t) {
      case 'v':
        if (!nomes.has(t)) nomes.set(t, String.fromCharCode(97 + nomes.size));
        return nomes.get(t);
      case 'c': return t.n;
      case 'l': return `[${go(t.e)}]`;
      case 'p': { const a = go(t.a); return `(${a}, ${go(t.b)})`; }
      default: {
        const a = go(t.a);
        const esq = pru(t.a).t === 'f' ? `(${a})` : a;
        return `${esq} -> ${go(t.b)}`;
      }
    }
  };
  const s = go(t);
  return { s, nv: nomes.size };
}
// resultado esperado segundo o modelo
function modelo(ast) {
  try {
    const r = mostra(infere(ast, []));
    if (r.nv > 26) return { skip: true };
    return { kind: 'str', v: r.s };
  } catch (e) {
    if (e instanceof ErroModelo) return { kind: 'err', name: 'TypeError' };
    throw e;
  }
}

// ---------------------------------------------------------------- validador de formato canônico
function tokeniza(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    if (s[i] === ' ') { i++; continue; }
    if (s.startsWith('->', i)) { out.push('->'); i += 2; continue; }
    if ('[](),'.includes(s[i])) { out.push(s[i]); i++; continue; }
    const m = /^(Int|Bool|[a-z])/.exec(s.slice(i));
    if (!m) return null;
    out.push(m[1]);
    i += m[1].length;
  }
  return out;
}
// lê um tipo; devolve árvore ou lança. Parênteses de agrupamento não viram nó.
function lePrincipal(toks) {
  let p = 0;
  const espera = (x) => { if (toks[p++] !== x) throw new Error('sintaxe de tipo'); };
  const tipo = () => {
    const a = atomo();
    if (toks[p] === '->') { p++; return { t: 'f', a, b: tipo() }; }
    return a;
  };
  const atomo = () => {
    const t = toks[p++];
    if (t === 'Int' || t === 'Bool') return { t: 'c', n: t };
    if (t && /^[a-z]$/.test(t)) return { t: 'v', n: t };
    if (t === '[') { const e = tipo(); espera(']'); return { t: 'l', e }; }
    if (t === '(') {
      const a = tipo();
      if (toks[p] === ',') { p++; const b = tipo(); espera(')'); return { t: 'p', a, b }; }
      espera(')');
      return a;
    }
    throw new Error('sintaxe de tipo');
  };
  const t = tipo();
  if (p !== toks.length) throw new Error('sobra');
  return t;
}
function reimprime(t, nomes = new Map()) {
  switch (t.t) {
    case 'v':
      if (!nomes.has(t.n)) nomes.set(t.n, String.fromCharCode(97 + nomes.size));
      return nomes.get(t.n);
    case 'c': return t.n;
    case 'l': return `[${reimprime(t.e, nomes)}]`;
    case 'p': { const a = reimprime(t.a, nomes); return `(${a}, ${reimprime(t.b, nomes)})`; }
    default: {
      const a = reimprime(t.a, nomes);
      const esq = t.a.t === 'f' ? `(${a})` : a;
      return `${esq} -> ${reimprime(t.b, nomes)}`;
    }
  }
}
function canonico(s) {
  const toks = tokeniza(s);
  if (!toks) return false;
  try { return reimprime(lePrincipal(toks)) === s; } catch { return false; }
}

// ---------------------------------------------------------------- implementação sob teste (worker)
const CODIGO_WORKER = `
import { parentPort, workerData } from 'node:worker_threads';
const { infer } = await import(workerData.url);
parentPort.on('message', ({ src }) => {
  let msg;
  try { msg = { ok: true, v: infer(src) }; }
  catch (e) { msg = { ok: false, name: e && e.name, msg: String(e && e.message) }; }
  parentPort.postMessage(msg);
});
`;
function abreImpl() {
  const w = new Worker(new URL(`data:text/javascript,${encodeURIComponent(CODIGO_WORKER)}`), {
    workerData: { url: IMPL_URL },
  });
  let pend = null;
  const resolve = (m) => { if (pend) { const p = pend; pend = null; clearTimeout(p.t); p.res(m); } };
  w.on('message', (m) => resolve(m));
  w.on('error', (e) => resolve({ crash: String(e && (e.stack || e)) }));
  return {
    chama(src) {
      return new Promise((res) => {
        const t = setTimeout(() => { pend = null; res({ hang: true }); }, TIMEOUT_CHAMADA_MS);
        pend = { res, t };
        w.postMessage({ src });
      });
    },
    fecha: () => w.terminate(),
  };
}
let impl;

// ---------------------------------------------------------------- veredito e relatório
const S = (v) => ({ kind: 'str', v });
const E = (name) => ({ kind: 'err', name });
const SE = E('SyntaxError');
const TE = E('TypeError');

function obtido(out) {
  if (out.hang) return `travamento (sem resposta em ${TIMEOUT_CHAMADA_MS} ms)`;
  if (out.crash) return `falha do worker: ${out.crash}`;
  if (out.ok) return typeof out.v === 'string' ? JSON.stringify(out.v) : `valor não-string: ${String(out.v)}`;
  return `lançou ${out.name}: ${out.msg}`;
}
const descreve = (esp) => (esp.kind === 'str' ? JSON.stringify(esp.v) : `lança ${esp.name}`);
function bateu(out, esp) {
  if (out.hang || out.crash) return false;
  if (esp.kind === 'str') return out.ok === true && typeof out.v === 'string' && out.v === esp.v;
  return out.ok === false && out.name === esp.name;
}
function falha(rot, entrada, obt, esp) {
  console.log(`FALHA (${rot})`);
  console.log(`entrada:  ${JSON.stringify(entrada)}`);
  console.log(`obtido:   ${obt}`);
  console.log(`esperado: ${esp}`);
  impl.fecha();
  process.exit(1);
}

// encolhimento: troca um nó por um filho, por 0, ou remove elemento de lista; mantém a falha
function candidatos(n) {
  const out = [];
  const ks = kids(n);
  ks.forEach((k) => out.push(k));
  if (n.k !== 'int') out.push({ k: 'int', v: 0 });
  if (n.k === 'list') ks.forEach((_, i) => out.push({ ...n, xs: n.xs.filter((__, j) => j !== i) }));
  ks.forEach((k, i) => {
    for (const c of candidatos(k)) out.push(comKids(n, ks.map((x, j) => (j === i ? c : x))));
  });
  return out;
}
async function encolheAst(ast, aindaFalha) {
  let cur = ast;
  let passos = 0;
  let melhorou = true;
  while (melhorou && passos < 400) {
    melhorou = false;
    const tam = tamanho(cur);
    for (const c of candidatos(cur)) {
      if (tamanho(c) >= tam) continue;
      if (++passos > 400) break;
      if (await aindaFalha(c)) { cur = c; melhorou = true; break; }
    }
  }
  return cur;
}
async function encolheTokens(toks, aindaFalha) {
  let cur = toks;
  let passos = 0;
  let melhorou = true;
  while (melhorou && passos < 300) {
    melhorou = false;
    for (let i = 0; i < cur.length && passos < 300; i++) {
      const c = cur.slice(0, i).concat(cur.slice(i + 1));
      passos++;
      if (await aindaFalha(c)) { cur = c; melhorou = true; break; }
    }
  }
  return cur;
}

// confere: texto(a) deve dar o resultado esperado por espDe(a); se não der, encolhe e reporta
async function confere(rot, ast, texto, espDe) {
  const e0 = espDe(ast);
  if (e0.skip) return;
  const out = await impl.chama(texto(ast));
  if (bateu(out, e0)) return;
  const aindaFalha = async (a) => {
    const e = espDe(a);
    if (e.skip) return false;
    return !bateu(await impl.chama(texto(a)), e);
  };
  const min = await encolheAst(ast, aindaFalha);
  const om = await impl.chama(texto(min));
  falha(rot, texto(min), obtido(om), descreve(espDe(min)));
}

// ---------------------------------------------------------------- casos fixos (da especificação)
const CASOS_FIXOS = [
  ['\\x -> x', S('a -> a')],
  ['\\f g x -> f (g x)', S('(a -> b) -> (c -> a) -> c -> b')],
  ['let id = \\x -> x in (id 1, id true)', S('(Int, Bool)')],
  ['[]', S('[a]')],
  ['\\f -> \\x -> f (f x)', S('(a -> a) -> a -> a')],
  ['\\x -> x x', TE],
  ['\\x y -> x', S('a -> b -> a')],
  ['\\x y -> y', S('a -> b -> b')],
  ['\\x -> \\x -> x', S('a -> b -> b')],
  ['\\x->x', S('a -> a')],
  ["\\x' -> x'", S('a -> a')],
  ['\\_u -> _u', S('a -> a')],
  ['\\inx -> inx', S('a -> a')],
  ['fst', S('(a, b) -> a')],
  ['snd', S('(a, b) -> b')],
  ['head', S('[a] -> a')],
  ['tail', S('[a] -> [a]')],
  ['isNil', S('[a] -> Bool')],
  ['not', S('Bool -> Bool')],
  ['fst 1 + 1', TE],
  ['1 :: 2 :: []', S('[Int]')],
  ['let rec f = \\x -> x in (f 1, f true)', S('(Int, Bool)')],
  ['1 + 2 * 3', S('Int')],
  ['1 < 2', S('Bool')],
  ['1 == 2', S('Bool')],
  ['1 == true', TE],
  ['(\\x -> x) == (\\x -> x)', S('Bool')],
  ['1 :: []', S('[Int]')],
  ['\\x -> x :: []', S('a -> [a]')],
  ['\\x -> \\y -> x :: y', S('a -> [a] -> [a]')],
  ['\\x -> x :: x', TE],
  ['\\f -> (f 1, f true)', TE],
  ['let f = \\x -> x in let g = \\y -> f y in (g 1, g true)', S('(Int, Bool)')],
  ['let rec f = \\n -> if n < 1 then 0 else f (n - 1) in f', S('Int -> Int')],
  ['let rec f = \\x -> f in f', TE],
  ['let rec xs = 1 :: xs in xs', S('[Int]')],
  ['let rec f = \\x -> \\y -> if x == 0 then y else f (x - 1) (y + 1) in f', S('Int -> Int -> Int')],
  ['\\f -> let g = \\x -> f x in g', S('(a -> b) -> a -> b')],
  ['\\x -> let y = x in (y 1, y true)', TE],
  ['\\x -> let y = 1 in x', S('a -> a')],
  ['let fst = 1 in fst + 1', S('Int')],
  ['let not = \\x -> x in (not 1, not true)', S('(Int, Bool)')],
  ['let x = 1 in let x = true in x', S('Bool')],
  ['let id = \\x -> x in let twice = \\f -> \\x -> f (f x) in (twice id 1, twice id true)', S('(Int, Bool)')],
  ['\\x -> if x then x else x', S('Bool -> Bool')],
  ['if true then 1 else 2', S('Int')],
  ['if 1 then 1 else 2', TE],
  ['if true then 1 else false', TE],
  ['[1, 2, 3]', S('[Int]')],
  ['[[], [1]]', S('[[Int]]')],
  ['[1, true]', TE],
  ['(1, [])', S('(Int, [a])')],
  ['\\p -> (snd p, fst p)', S('(a, b) -> (b, a)')],
  ['\\x -> x == x', S('a -> Bool')],
  ['\\x -> \\y -> (x, y)', S('a -> b -> (a, b)')],
  ['\\f -> \\x -> f (x, x)', S('((a, a) -> b) -> a -> b')],
  ['isNil []', S('Bool')],
  ['not (isNil [true])', S('Bool')],
  ['head (tail [1, 2])', S('Int')],
  ['\\x -> 0 - x', S('Int -> Int')],
  ['(\\x -> 1) true', S('Int')],
  ['let recx = 1 in recx', S('Int')],
  ['let trueish = 1 in trueish', S('Int')],
  ['1 -- comentário\n', S('Int')],
  ['1--2', S('Int')],
  ['123456789012345678901234567890', S('Int')],
  ['(' .repeat(300) + '1' + ')'.repeat(300), S('Int')],
  ['[' + Array(300).fill('1').join(',') + ']', S('[Int]')],
  ['nope', TE],
  ['let x = nope in 1', TE],
  ['(1, 2, 3)', SE],
  ['(nope, 1, 2)', SE],
  ['1 == 2 == 3', SE],
  ['1 == 2 == nope', SE],
  ['1 < 2 == 3', SE],
  ['', SE],
  ['   -- só comentário\n', SE],
  ['let x = 1', SE],
  ['\\ -> 1', SE],
  ['\\x ->', SE],
  ['\\x y', SE],
  ['if 1 then 2', SE],
  ['1 #', SE],
  ['let if = 1 in 1', SE],
  ['\\then -> 1', SE],
  ['rec', SE],
  ['let rec = 1 in 2', SE],
  ['let true = 1 in 1', SE],
  ['(1', SE],
  ['1)', SE],
  ['[1,]', SE],
  ['[,]', SE],
  ['1 +', SE],
  ["'x", SE],
  ['Int', SE],
  ['-1', SE],
  ['1 2 3)', SE],
];

// ---------------------------------------------------------------- famílias de erro sintático (inválidas por gramática)
function familias(s) {
  const R = (a) => `(${render(a, null)})`;
  const ops = [s & 1 ? '==' : '<', (s >> 1) & 1 ? '==' : '<'];
  const INVALIDOS = ['#', '@', '!', '"', ';', '{', '}', '|', '.', "'", '^', '?', ':', '%'];
  const reservadas = RESERVADAS;
  return [
    ['sintaxe · tupla de três', (a) => `(${R(a)}, ${R(a)}, ${R(a)})`],
    ['sintaxe · comparação encadeada', (a) => `${R(a)} ${ops[0]} ${R(a)} ${ops[1]} ${R(a)}`],
    ['sintaxe · parêntese sobrando', (a) => `${render(a, null)} )`],
    ['sintaxe · sinal unário', (a) => `- ${render(a, null)}`],
    ['sintaxe · palavra reservada como nome', (a) => `let ${reservadas[s % reservadas.length]} = ${R(a)} in 0`],
    ['sintaxe · lambda com palavra reservada', (a) => `\\${reservadas[(s >> 4) % reservadas.length]} -> ${R(a)}`],
    ['sintaxe · caractere ilegal', (a) => {
      const toks = render(a, null).split(' ');
      toks.splice(s % (toks.length + 1), 0, INVALIDOS[(s >> 6) % INVALIDOS.length]);
      return toks.join(' ');
    }],
  ];
}

// ---------------------------------------------------------------- lixo aleatório
const LIXO = ['let', 'rec', 'in', '\\', '->', 'x', 'y', 'f', '1', '0', 'true', 'false', '(', ')', ',', '[', ']',
  '==', '<', '::', '+', '-', '*', 'if', 'then', 'else', 'fst', 'head', 'nil', '#', "x'", '--c', '_u', 'rec'];
function robusto(out) {
  if (out.hang || out.crash) return false;
  if (out.ok) return typeof out.v === 'string' && canonico(out.v);
  return out.name === 'SyntaxError' || out.name === 'TypeError';
}
// duas execuções do mesmo texto devem dar o mesmo resultado (a função é pura)
function mesmoResultado(a, b) {
  if (a.hang || a.crash || b.hang || b.crash) return false;
  if (a.ok !== b.ok) return false;
  return a.ok ? a.v === b.v : a.name === b.name;
}

// ---------------------------------------------------------------- execução
async function main() {
  impl = abreImpl();
  let nVariantes = 0;
  let nFixos = 0;
  let nLixo = 0;

  for (const [src, esp] of CASOS_FIXOS) {
    const out = await impl.chama(src);
    nFixos++;
    if (!bateu(out, esp)) falha('caso fixo da especificação', src, obtido(out), descreve(esp));
  }

  let i = 0;
  for (; i < N_PROGRAMAS; i++) {
    if (Date.now() - T0 > LIMITE_MS) break;
    const r = prng(SEMENTE + 1000003 * (i + 1));
    const ast = gera(r, 2 + r.int(4), []);
    const s = r.int(1e9);

    // 1) mesmo programa, formas equivalentes da gramática: todas devem bater com o modelo
    await confere('programa · parênteses mínimos', ast, (a) => render(a, null), modelo);
    await confere('programa · espaços/comentários/parênteses extras', ast,
      (a) => render(a, prng(s)), modelo);
    await confere('programa · binders renomeados', ast,
      (a) => render(renomeiaTudo(a), prng(s + 1)), modelo);
    nVariantes += 3;

    // 2) erros sintáticos, inválidos por construção: devem dar SyntaxError
    for (const [rot, texto] of familias(s)) {
      await confere(rot, ast, texto, () => SE);
      nVariantes++;
    }
  }

  // 3) lixo e mutações de programas válidos: só robustez e repetibilidade
  const NLIXO = 2000;
  for (let j = 0; j < NLIXO; j++) {
    if (Date.now() - T0 > LIMITE_MS) break;
    const r = prng(SEMENTE + 7 + 31 * j);
    let toks;
    if (r.chance(0.5)) {
      toks = Array.from({ length: 1 + r.int(14) }, () => r.pick(LIXO));
    } else {
      toks = render(gera(r, 3, ['x', 'y']), null).split(' ');
      for (let m = 1 + r.int(2); m > 0 && toks.length; m--) {
        const k = r.int(toks.length);
        const op = r.int(3);
        if (op === 0) toks.splice(k, 1);
        else if (op === 1) toks.splice(k, 0, toks[k]);
        else toks.splice(k, 0, r.pick(LIXO));
      }
    }
    const src = toks.join(' ');
    const out = await impl.chama(src);
    const again = await impl.chama(src);
    nLixo++;
    if (!robusto(out) || !mesmoResultado(out, again)) {
      const ruim = async (t) => {
        const o = await impl.chama(t.join(' '));
        const o2 = await impl.chama(t.join(' '));
        return !robusto(o) || !mesmoResultado(o, o2);
      };
      const min = await encolheTokens(toks, ruim);
      const om = await impl.chama(min.join(' '));
      falha(robusto(out) ? 'robustez · saída não repetível' : 'robustez · lixo aleatório',
        min.join(' '), obtido(om), 'SyntaxError, TypeError ou tipo canônico (sempre o mesmo)');
    }
  }

  impl.fecha();
  const tempo = ((Date.now() - T0) / 1000).toFixed(1);
  const cortou = i < N_PROGRAMAS ? ` (tempo limite atingido em ${i} de ${N_PROGRAMAS} programas)` : '';
  console.log(`OK: ${CASOS_FIXOS.length} casos fixos, ${i} programas, ${nVariantes} verificações de ` +
    `renderização/erro sintático, ${nLixo} entradas de lixo, em ${tempo} s${cortou}`);
  process.exit(0);
}

main().catch((e) => {
  console.log(`ERRO INTERNO DO FUZZER (não é falha da implementação): ${e && e.stack}`);
  if (impl) impl.fecha();
  process.exit(2);
});
