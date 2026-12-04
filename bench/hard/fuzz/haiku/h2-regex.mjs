// Fuzzer diferencial para src/regex.js (motor de regex escrito do zero).
// Uso: node fuzz/fuzz.mjs
//   sai com 0 se tudo confere; com 1 imprime o PRIMEIRO contraexemplo, já minimizado.
//
// Oráculo: RegExp do JS, modo não-Unicode, com flag 'g' e lastIndex = start (como manda o enunciado).
// Só se afirma o que o enunciado determina:
//  - padrões aleatórios saem de um gerador restrito e passam por `escaneia` (subconjunto conservador);
//  - padrões inválidos são só os que o enunciado lista; flags inválidas, só as que ele diz que são erro;
//  - não se testa start negativo nem start > length, flags repetidas, classes vazias, \c, \p, lookbehind etc.
// A fuzzing roda num worker: se a implementação travar, o processo principal reporta o último caso
// iniciado e sai com 1 (nunca trava o fuzzer).

import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { inspect } from 'node:util';
import * as impl from '../src/regex.js';

const SEMENTE = 0x20261203;
const PADROES_ALEATORIOS = 6000;
const EXECS_POR_PADRAO = 4;
const TEMPO_FUZZ_MS = 11000;        // corte de tempo da parte aleatória (não afeta a corretude, só o alcance)
const TEMPO_TRAVAMENTO_MS = 20000;  // watchdog do processo principal

const HEX = '0123456789abcdef';
const SINTAXE = '^$\\.*+?()[]{}|/-';   // caracteres cujo escape \c é identidade válida (enunciado)
const CLASSE_ESC = 'dDwWsS';
const LIT = ['a', 'b', 'A', 'B', 'c', 'x', '0', '1', '9', '_', ' ', '\t', '\n', '\r', '\v', '\f',
  ' ', ' ', ' ', ' ', ' ', '　', '﻿', 'ÿ', 'ſ', 'K', 'K',
  'é', 'É', 'ß', 'İ', '-', '/', ',', '{', '}', ']', '^', '\u0000'];
const ALFA_PEQ = ['a', 'a', 'b', 'A', 'B', '1', ' ', '\n', '-', '_', 'é'];
const ALFA_AMPLA = [...LIT, 'ſ', 'K', 'K', 's', 'S', 'k', 'σ', 'Σ', 'ς', '😀', '\ud83d', '\ude00', ' '];
const QUANT = ['*', '+', '?', '{0}', '{1}', '{2}', '{0,1}', '{1,2}', '{2,}', '{0,3}', '{2,3}', '{1,}', '{0,0}'];
const FLAGS_VALIDAS = ['', 'i', 'm', 's', 'im', 'is', 'ms', 'ims'];
const FLAGS_FIXAS = ['', 'i', 'm', 's', 'ims'];
const FLAGS_INVALIDAS = ['g', 'u', 'y', 'd', 'v', 'x', 'z'];
const REF = '\u0001';    // marcador interno do gerador: vira \N depois de saber o nº de grupos
const ZERO = '\u0002';   // marcador interno: vira \0 (ou \x00 se vier dígito)

// Padrões que o enunciado lista como inválidos (devem lançar SyntaxError).
const PADROES_INVALIDOS = [
  '(a', '(?:ab', '(?=a', '(?!a', '((a)', '(a|(b)',
  '[a', '[^a', '[\\]', '[a-',
  '*a', '+', '?', 'a|*', '(*)', '(?:+)',
  'a{2,1}', 'a{3,2}', 'a{1,0}',
  '\\', 'a\\',
  '\\1', '(a)\\2', '(?:a)\\1', '\\9', '(a)\\1\\3',
];

// Casos fixos (todos conferidos contra o RegExp, para todo start de 0 a length e flags de FLAGS_FIXAS).
const CASOS_FIXOS = [
  ['', ''], ['', 'abc'], ['a', ''], ['^', ''], ['$', 'a\nb'], ['^$', '\n'], ['^b', 'a\nb'], ['a$', 'a\r'],
  ['\\b', 'ab'], ['\\B', 'ab'], ['\\b\\w+\\b', 'héllo wörld'], ['.', ' \n\r\ta'], ['.+', 'x y'],
  ['\\s+', 'x　﻿   y '], ['\\S', ' ᠎'], ['[\\b]', '\b'], ['\\0', '\0'],
  ['\\x41\\u0042', 'AB'], ['[-a]', '-'], ['[a-]', '-'], ['[\\d-]', '-5'], ['\\/\\-\\.', '/-.'],
  ['s', 'ſ'], ['k', 'KK'], ['\\w', 'ſ'], ['[a-z]', 'Z'], ['[^a-z]+', 'ABc'],
  ['a{2,}', 'aaaa'], ['a{1,2}?', 'aaa'], ['a{0}', 'a'], ['(a){0}', 'a'], ['(?:)', ''], ['x*', ''], ['(a|)+', 'aa'],
  ['a*', 'baa'], ['(a|ab)(c|bcd)(d*)', 'abcd'], ['(z)((a+)?(b+)?(c))*', 'zaacbbbcac'],
  ['(a*)*', 'b'], ['(a*)+', 'b'], ['(?:(a)|b)*', 'ab'], ['(a)|b', 'b'], ['(a*?)*?b', 'aab'],
  ['(?=(a))a', 'a'], ['(?!(a))b', 'b'], ['(?=(a+))a*b\\1', 'baaabac'], ['(?=(a+))', 'baaabac'],
  ['(.*?)a(?!(a+)b\\2c)\\2(.*)', 'baaabaac'], ['(?!(a))', 'a'],
  ['\\1(a)', 'aa'], ['(a\\1)', 'aa'], ['(a)\\1', 'aaa'], ['(a)?\\1b', 'b'], ['(a)|\\1b', 'b'],
  ['(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)\\10', 'abcdefghijj'], ['(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)\\1', 'abcdefghijj'],
  ['((a)|(b))+', 'ab'], ['(a)?(?:(b)|c)*', 'acb'], ['a|ab|abc', 'abc'], ['(a+|b+)*c', 'ababc'],
  ['^(?:a|b)*?$', 'ab\n'], ['^a', 'b\na'], ['(?:a|b)+?c', 'abbc'],
];

// ---------------------------------------------------------------- utilidades

function makeRng(seed) {
  let s = seed >>> 0;
  const next = () => { // mulberry32: PRNG próprio, determinístico
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (n) => Math.floor(next() * n),
    chance: (p) => next() < p,
    pick: (a) => a[Math.floor(next() * a.length)],
  };
}

const isDig = (c) => c !== undefined && c >= '0' && c <= '9';
const isHex = (c) => c !== undefined && c !== '' && HEX.includes(c);
const descreve = (v) => inspect(v, { depth: 5, breakLength: Infinity });
const descErro = (e) => `${e && e.name}: ${e && e.message}`;

function valida(p, f) { // o próprio RegExp aceita (usado só como filtro de sanidade)
  try { new RegExp(p, f + 'g'); return true; } catch { return false; }
}

function esperadoRegExp(p, f, s, st) {
  const re = new RegExp(p, f + 'g');
  re.lastIndex = st;
  const m = re.exec(s);
  return m === null ? null : { index: m.index, end: m.index + m[0].length, captures: Array.from(m) };
}

function mesmoResultado(obt, esp) {
  if (esp === null) return obt === null;
  if (typeof obt !== 'object' || obt === null) return false;
  if (obt.index !== esp.index || obt.end !== esp.end) return false;
  if (!Array.isArray(obt.captures) || obt.captures.length !== esp.captures.length) return false;
  for (let i = 0; i < esp.captures.length; i++) {
    if (obt.captures[i] !== esp.captures[i]) return false; // undefined exato quando não participou
  }
  return true;
}

// ------------------------------------------------ subconjunto determinado pelo enunciado

// Escaneia o padrão de forma conservadora. Devolve o nº de grupos de captura, ou -1 se o padrão
// contém algo que o enunciado não determina (classe vazia, escape fora da lista, \0 seguido de
// dígito, { solto, classe com intervalo a partir de classe, etc.). Filtra a geração e o shrink.
function escaneia(p) {
  const pilha = [];
  const refs = [];
  let grupos = 0;
  let i = 0;
  while (i < p.length) {
    const c = p[i];
    if (c === '\\') {
      const n = p[i + 1];
      if (n === undefined) return -1;
      if (isDig(n) && n !== '0') {
        let j = i + 1;
        while (isDig(p[j])) j++;
        refs.push(Number(p.slice(i + 1, j)));
        i = j;
        continue;
      }
      const fim = escapeFim(p, i, false);
      if (fim < 0) return -1;
      i = fim;
      continue;
    }
    if (c === '[') {
      let j = i + 1;
      if (p[j] === '^') j++;
      if (p[j] === ']') return -1; // [] e [^] não são determinados pelo enunciado
      const fim = escaneiClasse(p, j);
      if (fim < 0) return -1;
      i = fim + 1;
      continue;
    }
    if (c === '(') {
      if (p[i + 1] === '?') {
        const t = p[i + 2];
        if (t === ':') { pilha.push('n'); i += 3; continue; }
        if (t === '=' || t === '!') { pilha.push('l'); i += 3; continue; }
        return -1;
      }
      pilha.push('c');
      grupos++;
      i++;
      continue;
    }
    if (c === ')') {
      if (pilha.length === 0) return -1;
      const tipo = pilha.pop();
      const q = p[i + 1];
      if (tipo === 'l' && (q === '*' || q === '+' || q === '?' || q === '{')) return -1; // lookahead quantificado
      i++;
      continue;
    }
    if (c === '{') {
      const fim = fimQuant(p, i);
      if (fim < 0) return -1;
      i = fim;
      continue;
    }
    if (c === '}' || c === ']') return -1;
    i++;
  }
  if (pilha.length) return -1;
  if (refs.some((r) => r > grupos)) return -1;
  return grupos;
}

// índice logo após o escape que começa em i (p[i] === '\\'), ou -1 se fora do subconjunto
function escapeFim(p, i, emClasse) {
  const n = p[i + 1];
  if (n === 'x') return isHex(p[i + 2]) && isHex(p[i + 3]) ? i + 4 : -1;
  if (n === 'u') return [2, 3, 4, 5].every((k) => isHex(p[i + k])) ? i + 6 : -1;
  if (n === '0') return isDig(p[i + 2]) ? -1 : i + 2;
  if (n === 'b') return i + 2;                       // \b: fronteira fora de classe, backspace dentro
  if (n === 'B') return emClasse ? -1 : i + 2;
  if (n === 'n' || n === 'r' || n === 't' || n === 'f' || n === 'v') return i + 2;
  if (CLASSE_ESC.includes(n) || SINTAXE.includes(n)) return i + 2;
  return -1;
}

function fimQuant(p, i) { // {n}, {n,}, {n,m} a partir de '{' em i
  let j = i + 1;
  if (!isDig(p[j])) return -1;
  while (isDig(p[j])) j++;
  if (p[j] === ',') { j++; while (isDig(p[j])) j++; }
  return p[j] === '}' ? j + 1 : -1;
}

// j = primeiro caractere da classe (depois de [ ou [^). Devolve o índice do ']' de fechamento, ou -1.
function escaneiClasse(p, j) {
  for (;;) {
    if (j >= p.length) return -1;
    if (p[j] === ']') return j;
    const a = atomoClasse(p, j);
    if (a.fim < 0) return -1;
    j = a.fim;
    if (p[j] === '-' && p[j + 1] !== ']' && p[j + 1] !== undefined) {
      if (a.classe) return -1;                 // [\d-z]: ambíguo pelo enunciado
      const b = atomoClasse(p, j + 1);
      if (b.fim < 0 || b.classe) return -1;
      j = b.fim;
    }
  }
}

function atomoClasse(p, j) {
  const c = p[j];
  if (c === undefined || c === '[') return { fim: -1, classe: false };
  if (c === '\\') {
    const n = p[j + 1];
    if (n === undefined || isDig(n)) return { fim: -1, classe: false };
    const fim = escapeFim(p, j, true);
    return { fim, classe: CLASSE_ESC.includes(n) };
  }
  return { fim: j + 1, classe: false };
}

// ------------------------------------------------------------------ gerador

const hexRand = (R, n) => Array.from({ length: n }, () => R.pick(HEX)).join('');

// forma de escrever um caractere literal (sempre válida dentro e fora de classe)
function escForm(R, c) {
  if (SINTAXE.includes(c)) return '\\' + c;
  const code = c.charCodeAt(0);
  const r = R.int(4);
  if (r === 0 && code < 256) return '\\x' + code.toString(16).padStart(2, '0');
  if (r === 1) return '\\u' + code.toString(16).padStart(4, '0');
  return c;
}

function genClasse(R) {
  let s = '[' + (R.chance(0.25) ? '^' : '');
  if (R.chance(0.15)) s += '-';
  const n = 1 + R.int(4);
  for (let i = 0; i < n; i++) {
    const r = R.int(10);
    if (r < 5) {
      s += escForm(R, R.pick(LIT));
    } else if (r < 8) {
      let a = R.pick(LIT);
      let b = R.pick(LIT);
      if (a.charCodeAt(0) > b.charCodeAt(0)) [a, b] = [b, a];
      s += escForm(R, a) + '-' + escForm(R, b);
    } else if (r < 9) {
      s += '\\' + R.pick(['d', 'D', 'w', 'W', 's', 'S']);
    } else {
      s += '\\b';
    }
  }
  if (R.chance(0.15)) s += '-';
  return s + ']';
}

function genAtomo(R, ctx, prof) {
  const k = R.int(prof >= 3 ? 11 : 14);
  switch (k) {
    case 0: case 1: case 2: case 3: return [escForm(R, R.pick(LIT)), false];
    case 4: return ['.', false];
    case 5: return ['\\' + R.pick(['d', 'D', 'w', 'W', 's', 'S']), false];
    case 6: return [R.pick(['\\n', '\\t', '\\r', '\\f', '\\v', '\\x' + hexRand(R, 2), '\\u' + hexRand(R, 4), '\\' + R.pick(SINTAXE)]), false];
    case 7: return [REF, false];
    case 8: return [ZERO, false];
    case 9: return [genClasse(R), false];
    case 10: return [R.pick(['^', '$', '\\b', '\\B']), true];
    case 11: ctx.grupos++; return [`(${genAlt(R, ctx, prof + 1)})`, false];
    case 12: return [`(?:${genAlt(R, ctx, prof + 1)})`, false];
    default: return [`(?${R.pick(['=', '!'])}${genAlt(R, ctx, prof + 1)})`, true];
  }
}

function genQuant(R, ctx, prof) {
  const [atomo, asercao] = genAtomo(R, ctx, prof);
  if (asercao || !R.chance(0.3)) return atomo;
  const q = R.pick(QUANT);
  const preguicoso = (q.length === 1 || q.includes(',')) && R.chance(0.3) ? '?' : '';
  return atomo + q + preguicoso;
}

function genSeq(R, ctx, prof) {
  let s = '';
  const n = R.int(4);
  for (let i = 0; i < n; i++) s += genQuant(R, ctx, prof);
  return s;
}

function genAlt(R, ctx, prof) {
  const n = R.chance(0.2) ? 2 + R.int(2) : 1;
  const partes = [];
  for (let i = 0; i < n; i++) partes.push(genSeq(R, ctx, prof));
  return partes.join('|');
}

// troca os marcadores pelo texto final, sabendo o total de grupos e o caractere seguinte
function finaliza(R, src, total) {
  let out = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const prox = src[i + 1];
    if (c === REF) {
      if (total === 0) out += 'a';
      else {
        const n = 1 + R.int(total);
        out += isDig(prox) ? `(?:\\${n})` : `\\${n}`;
      }
    } else if (c === ZERO) {
      out += isDig(prox) ? '\\x00' : '\\0';
    } else {
      out += c;
    }
  }
  return out;
}

function genPadrao(R) {
  const ctx = { grupos: 0 };
  return finaliza(R, genAlt(R, ctx, 0), ctx.grupos);
}

function genString(R) {
  const n = R.chance(0.08) ? 0 : R.int(13);
  const alfa = R.chance(0.6) ? ALFA_PEQ : ALFA_AMPLA;
  let s = '';
  for (let i = 0; i < n; i++) s += R.pick(alfa);
  return s;
}

const genStart = (R, n) => (R.chance(0.2) ? 0 : R.chance(0.15) ? n : R.int(n + 1));

// ------------------------------------------------------------ verificações

let aoCaso = () => {};  // hook: o worker publica o caso antes de cada chamada à implementação

// Devolve null se confere, ou {obtido, esperado} (texto).
// kind 'compila': o padrão válido tem que compilar.
// kind 'diff': exec(s, st) tem que bater com RegExp.
// kind 'meta': propriedades sem oráculo (determinismo, default start, índice >= início, reexec no índice).
function check(kind, p, f, s, st, c) {
  if (kind === 'compila') {
    try { impl.compile(p, f); return null; } catch (e) {
      return { obtido: `lançou ${descErro(e)}`, esperado: 'compila sem erro' };
    }
  }
  aoCaso(kind, p, f, s, st);
  if (c === null) {
    try { c = impl.compile(p, f); } catch (e) {
      return { obtido: `lançou ${descErro(e)}`, esperado: 'compila sem erro' };
    }
  }
  const tenta = (x, y) => {
    try { return { v: c.exec(x, y) }; } catch (e) { return { erro: `lançou ${descErro(e)}` }; }
  };

  if (kind === 'diff') {
    const esp = esperadoRegExp(p, f, s, st);
    const a = tenta(s, st);
    if (a.erro) return { obtido: a.erro, esperado: descreve(esp) };
    return mesmoResultado(a.v, esp) ? null : { obtido: descreve(a.v), esperado: descreve(esp) };
  }

  // kind 'meta'
  const a = tenta(s, st);
  if (a.erro) return { obtido: a.erro, esperado: 'exec sem erro' };
  const r1 = a.v;
  const b = tenta(s, st);
  if (b.erro || !mesmoResultado(b.v, r1)) {
    return { obtido: b.erro ?? descreve(b.v), esperado: `${descreve(r1)} (mesma chamada, mesmo resultado)` };
  }
  if (st === 0) {
    const d = tenta(s, undefined); // start omitido = 0
    if (d.erro || !mesmoResultado(d.v, r1)) return { obtido: d.erro ?? descreve(d.v), esperado: descreve(r1) };
  }
  if (r1 === null) return null;
  if (typeof r1 !== 'object' || !Number.isInteger(r1.index) || !Number.isInteger(r1.end) ||
      !Array.isArray(r1.captures) || r1.index < st || r1.end < r1.index || r1.end > s.length ||
      r1.captures[0] !== s.slice(r1.index, r1.end)) {
    return { obtido: descreve(r1), esperado: `índice >= ${st}, índice <= fim <= ${s.length}, captures[0] = texto casado` };
  }
  // a primeira correspondência a partir de index é a própria (o casamento não depende do start)
  const c2 = tenta(s, r1.index);
  if (c2.erro || !mesmoResultado(c2.v, r1)) {
    return { obtido: c2.erro ?? descreve(c2.v), esperado: `${descreve(r1)} (exec(s, ${r1.index}) deve repetir)` };
  }
  return null;
}

function verificaInvalido(p, f) {
  try { impl.compile(p, f); } catch (e) {
    if (e instanceof SyntaxError) return null;
    return { kind: 'invalido', p, f, s: null, st: null, obtido: `lançou ${descErro(e)}`, esperado: 'SyntaxError' };
  }
  return { kind: 'invalido', p, f, s: null, st: null, obtido: 'compilou sem erro', esperado: 'SyntaxError' };
}

// ------------------------------------------------------------------ shrink

function* candidatos(a) {
  for (let i = 0; i < a.p.length; i++) yield { ...a, p: a.p.slice(0, i) + a.p.slice(i + 1) };
  for (let i = 0; i < a.f.length; i++) yield { ...a, f: a.f.slice(0, i) + a.f.slice(i + 1) };
  for (let i = 0; i < a.s.length; i++) {
    const s = a.s.slice(0, i) + a.s.slice(i + 1);
    yield { ...a, s, st: Math.min(a.st, s.length) };
  }
  if (a.st > 0) { yield { ...a, st: 0 }; yield { ...a, st: a.st - 1 }; }
}

// Remove caracteres enquanto a falha persistir (candidatos continuam dentro do subconjunto determinado).
function minimiza(kind, p, f, s, st, r0) {
  let atual = { p, f, s, st, r: r0 };
  let orcamento = 4000;
  const testa = (p2, f2, s2, st2) => {
    if (orcamento-- <= 0) return null;
    if (st2 < 0 || st2 > s2.length || escaneia(p2) < 0 || !valida(p2, f2)) return null;
    const r = check(kind, p2, f2, s2, st2, null);
    return r && { p: p2, f: f2, s: s2, st: st2, r };
  };
  let melhorou = true;
  while (melhorou && orcamento > 0) {
    melhorou = false;
    for (const cand of candidatos(atual)) {
      const ok = testa(cand.p, cand.f, cand.s, cand.st);
      if (ok) { atual = ok; melhorou = true; break; }
    }
  }
  const comEntrada = kind === 'diff' || kind === 'meta';
  return {
    kind, p: atual.p, f: atual.f,
    s: comEntrada ? atual.s : null, st: comEntrada ? atual.st : null,
    obtido: atual.r.obtido, esperado: atual.r.esperado,
  };
}

// ------------------------------------------------------------------ fuzzing

function fuzzar() {
  let execs = 0;
  let pulados = 0;

  // 1. Padrões e flags inválidos: SyntaxError
  for (const p of PADROES_INVALIDOS) {
    const f = verificaInvalido(p, '');
    if (f) return { falha: f };
  }
  for (const fl of FLAGS_INVALIDAS) {
    const f = verificaInvalido('a', fl);
    if (f) return { falha: f };
  }

  // 2. Casos fixos, comparados com RegExp em todos os starts
  for (const [p, s] of CASOS_FIXOS) {
    for (const f of FLAGS_FIXAS) {
      let c;
      try { c = f === '' ? impl.compile(p) : impl.compile(p, f); } catch (e) {
        const r0 = { obtido: `lançou ${descErro(e)}`, esperado: 'compila sem erro' };
        return { falha: minimiza('compila', p, f, '', 0, r0) };
      }
      for (let st = 0; st <= s.length; st++) {
        for (const kind of ['diff', 'meta']) {
          const r = check(kind, p, f, s, st, c);
          if (r) return { falha: minimiza(kind, p, f, s, st, r) };
          execs++;
        }
      }
    }
  }

  // 3. Aleatórios, com semente fixa
  const R = makeRng(SEMENTE);
  const t0 = Date.now();
  let padroes = 0;
  for (let i = 0; i < PADROES_ALEATORIOS && Date.now() - t0 < TEMPO_FUZZ_MS; i++) {
    const p = genPadrao(R);
    const f = R.pick(FLAGS_VALIDAS);
    if (escaneia(p) < 0 || !valida(p, f)) { pulados++; continue; }
    padroes++;
    let c;
    try { c = impl.compile(p, f); } catch (e) {
      const r0 = { obtido: `lançou ${descErro(e)}`, esperado: 'compila sem erro' };
      return { falha: minimiza('compila', p, f, '', 0, r0) };
    }
    for (let k = 0; k < EXECS_POR_PADRAO; k++) {
      const s = genString(R);
      const st = genStart(R, s.length);
      for (const kind of ['diff', 'meta']) {
        const r = check(kind, p, f, s, st, c); // c reutilizado: pega estado vazado entre execs
        if (r) return { falha: minimiza(kind, p, f, s, st, r) };
        execs++;
      }
    }
  }

  const resumo = `OK: ${padroes} padrões aleatórios (semente 0x${SEMENTE.toString(16)}), ` +
    `${execs} execuções conferidas com RegExp, ${pulados} padrões gerados fora do subconjunto determinado (descartados), ` +
    `${CASOS_FIXOS.length} casos fixos e ${PADROES_INVALIDOS.length + FLAGS_INVALIDAS.length} entradas inválidas.`;
  return { falha: null, resumo };
}

function formata(f) {
  const linhas = [`FALHA (${ROTULO[f.kind] ?? f.kind})`, `  padrão:   ${inspect(f.p)}  flags: ${inspect(f.f)}`];
  if (f.s !== null) linhas.push(`  entrada:  ${inspect(f.s)}  início: ${f.st}`);
  linhas.push(`  obtido:   ${f.obtido}`, `  esperado: ${f.esperado}`);
  return linhas.join('\n');
}

const ROTULO = {
  diff: 'exec diferente do RegExp',
  meta: 'propriedade de exec violada',
  compila: 'padrão válido não compila',
  invalido: 'entrada inválida não lançou SyntaxError',
};

// ------------------------------------------------------------- processos

function corre() { // worker
  const post = (m) => parentPort.postMessage(m);
  aoCaso = (kind, p, f, s, st) => post({ tipo: 'caso', texto: `${kind}: padrão ${inspect(p)}, flags ${inspect(f)}, entrada ${inspect(s)}, início ${st}` });
  const { falha, resumo } = fuzzar();
  if (falha) post({ tipo: 'fim', codigo: 1, texto: formata(falha) });
  else post({ tipo: 'fim', codigo: 0, texto: resumo });
}

if (isMainThread) {
  const worker = new Worker(fileURLToPath(import.meta.url));
  let ultimo = '(nenhum)';
  const sai = (codigo, texto) => { console.log(texto); process.exit(codigo); };
  const relogio = setTimeout(() => {
    sai(1, `FALHA (travamento)\n  a implementação não devolveu o controle em ${TEMPO_TRAVAMENTO_MS} ms\n  último caso iniciado: ${ultimo}`);
  }, TEMPO_TRAVAMENTO_MS);
  worker.on('message', (m) => {
    if (m.tipo === 'caso') { ultimo = m.texto; return; }
    clearTimeout(relogio);
    sai(m.codigo, m.texto);
  });
  worker.on('error', (e) => {
    clearTimeout(relogio);
    sai(1, `ERRO no fuzzer: ${e && e.stack ? e.stack : e}`);
  });
} else {
  corre();
}
