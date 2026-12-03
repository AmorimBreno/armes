import { Worker } from 'node:worker_threads';

// Motor de expressões regulares por backtracking, semântica de RegExp do JS (modo não-Unicode).

const isDigit = (c) => c >= 48 && c <= 57;
const isWordCode = (c) =>
  (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isSpaceCode = (c) =>
  c === 9 || c === 10 || c === 11 || c === 12 || c === 13 || c === 32 || c === 0xa0 ||
  c === 0x1680 || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 ||
  c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff;
const isLineTerm = (c) => c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
const hexVal = (c) => {
  if (c >= 48 && c <= 57) return c - 48;
  if (c >= 65 && c <= 70) return c - 55;
  if (c >= 97 && c <= 102) return c - 87;
  return -1;
};

const canonCache = new Map();
function canon(c) {
  let r = canonCache.get(c);
  if (r !== undefined) return r;
  const s = String.fromCharCode(c).toUpperCase();
  r = c;
  if (s.length === 1) {
    const cu = s.charCodeAt(0);
    if (!(c >= 128 && cu < 128)) r = cu;
  }
  canonCache.set(c, r);
  return r;
}

let inverse = null;
function inverseOf(c) {
  if (!inverse) {
    inverse = new Map();
    for (let x = 0; x <= 0xffff; x++) {
      const k = canon(x);
      if (k === x) continue;
      let l = inverse.get(k);
      if (!l) inverse.set(k, (l = [k]));
      l.push(x);
    }
  }
  return inverse.get(canon(c)) || [canon(c)];
}

const PRED = {
  d: isDigit,
  D: (c) => !isDigit(c),
  w: isWordCode,
  W: (c) => !isWordCode(c),
  s: isSpaceCode,
  S: (c) => !isSpaceCode(c),
};

function syntaxError(msg, pattern) {
  return new SyntaxError(`Invalid regular expression: /${pattern}/: ${msg}`);
}

// ---------------------------------------------------------------- parser
function parse(pattern) {
  const src = pattern;
  const n = src.length;
  let pos = 0;
  let groupCount = 0;
  const err = (m) => { throw syntaxError(m, pattern); };

  // pré-contagem de grupos de captura (para retrorreferências adiante)
  let totalGroups = 0;
  {
    let inClass = false;
    for (let i = 0; i < n; i++) {
      const ch = src[i];
      if (ch === '\\') { i++; continue; }
      if (inClass) { if (ch === ']') inClass = false; continue; }
      if (ch === '[') inClass = true;
      else if (ch === '(' && src[i + 1] !== '?') totalGroups++;
    }
  }

  const peek = () => src.charCodeAt(pos);

  // tenta ler quantificador {n}, {n,}, {n,m} em pos; retorna null se não for válido
  function tryBraces(p) {
    if (src[p] !== '{') return null;
    let i = p + 1;
    const s = i;
    while (i < n && isDigit(src.charCodeAt(i))) i++;
    if (i === s) return null;
    const min = Number(src.slice(s, i));
    let max = min;
    if (src[i] === ',') {
      i++;
      const s2 = i;
      while (i < n && isDigit(src.charCodeAt(i))) i++;
      max = i === s2 ? Infinity : Number(src.slice(s2, i));
    }
    if (src[i] !== '}') return null;
    return { min, max, next: i + 1 };
  }

  function parseDisjunction() {
    const alts = [parseAlternative()];
    while (pos < n && src[pos] === '|') {
      pos++;
      alts.push(parseAlternative());
    }
    return alts.length === 1 ? alts[0] : { type: 'alt', alts };
  }

  function parseAlternative() {
    const terms = [];
    while (pos < n && src[pos] !== '|' && src[pos] !== ')') terms.push(parseTerm());
    return { type: 'seq', terms };
  }

  function parseTerm() {
    const ch = src[pos];
    if (ch === '^') { pos++; return { type: 'bol' }; }
    if (ch === '$') { pos++; return { type: 'eol' }; }
    if (ch === '\\' && (src[pos + 1] === 'b' || src[pos + 1] === 'B')) {
      pos += 2;
      return { type: 'wordb', neg: src[pos - 1] === 'B' };
    }
    const capStart = groupCount + 1;
    const atom = parseAtom();
    const capEnd = groupCount + 1;
    // quantificador
    let min, max;
    const c = src[pos];
    if (c === '*') { min = 0; max = Infinity; pos++; }
    else if (c === '+') { min = 1; max = Infinity; pos++; }
    else if (c === '?') { min = 0; max = 1; pos++; }
    else if (c === '{') {
      const q = tryBraces(pos);
      if (!q) return atom;
      min = q.min; max = q.max; pos = q.next;
      if (max < min) err('numbers out of order in {} quantifier');
    } else return atom;
    let greedy = true;
    if (src[pos] === '?') { greedy = false; pos++; }
    return { type: 'rep', atom, min, max, greedy, capStart, capEnd };
  }

  function parseAtom() {
    const ch = src[pos];
    switch (ch) {
      case '(': {
        pos++;
        let node;
        if (src[pos] === '?') {
          const k = src[pos + 1];
          if (k === ':') { pos += 2; node = { type: 'group', body: parseDisjunction() }; }
          else if (k === '=' || k === '!') {
            pos += 2;
            node = { type: 'look', neg: k === '!', body: parseDisjunction() };
          } else err('invalid group');
        } else {
          const idx = ++groupCount;
          node = { type: 'cap', idx, body: parseDisjunction() };
        }
        if (src[pos] !== ')') err('unterminated group');
        pos++;
        return node;
      }
      case ')': err('unmatched )'); break;
      case '*': case '+': case '?': err('nothing to repeat'); break;
      case '{':
        if (tryBraces(pos)) err('nothing to repeat');
        pos++;
        return { type: 'char', code: 123 };
      case '.': pos++; return { type: 'dot' };
      case '[': return parseClass();
      case '\\': return parseAtomEscape();
      default:
        pos++;
        return { type: 'char', code: ch.charCodeAt(0) };
    }
  }

  // escapes de caractere comuns; retorna código ou -1
  function charEscape(inClass) {
    const c = src[pos];
    switch (c) {
      case 'n': pos++; return 10;
      case 't': pos++; return 9;
      case 'r': pos++; return 13;
      case 'f': pos++; return 12;
      case 'v': pos++; return 11;
      case 'x': {
        const a = hexVal(src.charCodeAt(pos + 1)), b = hexVal(src.charCodeAt(pos + 2));
        if (pos + 2 < n && a >= 0 && b >= 0) { pos += 3; return a * 16 + b; }
        pos++; return 120;
      }
      case 'u': {
        let v = 0, ok = pos + 4 < n;
        for (let i = 1; ok && i <= 4; i++) {
          const h = hexVal(src.charCodeAt(pos + i));
          if (h < 0) ok = false; else v = v * 16 + h;
        }
        if (ok) { pos += 5; return v; }
        pos++; return 117;
      }
      case 'c': {
        const d = src.charCodeAt(pos + 1);
        const letter = (d >= 65 && d <= 90) || (d >= 97 && d <= 122);
        if (pos + 1 < n && (letter || (inClass && (isDigit(d) || d === 95)))) {
          pos += 2; return d % 32;
        }
        return 92; // '\' literal; 'c' será lido depois
      }
    }
    return -1;
  }

  function octal() {
    // lê até 3 dígitos octais (valor <= 0o377)
    let v = 0, cnt = 0;
    while (pos < n && cnt < 3) {
      const d = src.charCodeAt(pos) - 48;
      if (d < 0 || d > 7) break;
      if (v * 8 + d > 255) break;
      v = v * 8 + d; pos++; cnt++;
    }
    return v;
  }

  function parseAtomEscape() {
    pos++; // '\'
    if (pos >= n) err('\\ at end of pattern');
    const c = src[pos];
    if (PRED[c]) { pos++; return { type: 'set', pred: PRED[c] }; }
    const code = src.charCodeAt(pos);
    if (code >= 49 && code <= 57) {
      let s = pos;
      while (pos < n && isDigit(src.charCodeAt(pos))) pos++;
      const num = Number(src.slice(s, pos));
      if (num > totalGroups) err('invalid back reference');
      return { type: 'backref', idx: num };
    }
    if (c === '0') {
      pos++;
      if (pos < n && isDigit(src.charCodeAt(pos))) {
        pos--;
        return { type: 'char', code: octal() };
      }
      return { type: 'char', code: 0 };
    }
    const e = charEscape(false);
    if (e >= 0) return { type: 'char', code: e };
    pos++;
    return { type: 'char', code };
  }

  // retorna número (código) ou função predicado
  function classAtom() {
    if (src[pos] !== '\\') { const c = src.charCodeAt(pos); pos++; return c; }
    pos++;
    if (pos >= n) err('\\ at end of pattern');
    const c = src[pos];
    if (PRED[c]) { pos++; return PRED[c]; }
    if (c === 'b') { pos++; return 8; }
    const code = src.charCodeAt(pos);
    if (code >= 48 && code <= 55) return octal();
    const e = charEscape(true);
    if (e >= 0) return e;
    pos++;
    return code;
  }

  function parseClass() {
    pos++; // '['
    let neg = false;
    if (src[pos] === '^') { neg = true; pos++; }
    const ranges = [];
    const preds = [];
    for (;;) {
      if (pos >= n) err('unterminated character class');
      if (src[pos] === ']') { pos++; break; }
      const a = classAtom();
      if (src[pos] === '-' && pos + 1 < n && src[pos + 1] !== ']') {
        pos++;
        if (pos >= n) err('unterminated character class');
        const b = classAtom();
        if (typeof a === 'function' || typeof b === 'function') {
          for (const x of [a, b]) {
            if (typeof x === 'function') preds.push(x); else ranges.push([x, x]);
          }
          ranges.push([45, 45]);
        } else {
          if (a > b) err('range out of order in character class');
          ranges.push([a, b]);
        }
      } else if (typeof a === 'function') preds.push(a);
      else ranges.push([a, a]);
    }
    const test = (c) => {
      for (let i = 0; i < ranges.length; i++) if (c >= ranges[i][0] && c <= ranges[i][1]) return true;
      for (let i = 0; i < preds.length; i++) if (preds[i](c)) return true;
      return false;
    };
    return { type: 'class', neg, test };
  }

  const ast = parseDisjunction();
  if (pos < n) err(src[pos] === ')' ? 'unmatched )' : 'unexpected character');
  return { ast, groups: groupCount };
}

// ---------------------------------------------------------------- compilador
export function compile(pattern, flags = '') {
  pattern = String(pattern);
  flags = String(flags);
  let icase = false, multiline = false, dotAll = false;
  const seen = new Set();
  for (const f of flags) {
    if (seen.has(f) || !'ims'.includes(f)) throw new SyntaxError(`Invalid flags: '${flags}'`);
    seen.add(f);
    if (f === 'i') icase = true;
    else if (f === 'm') multiline = true;
    else dotAll = true;
  }
  const { ast, groups } = parse(pattern);

  let str = '';
  let len = 0;
  const capS = new Array(groups + 1).fill(-1);
  const capE = new Array(groups + 1).fill(-1);

  // transforma um nó simples (um caractere) em predicado sobre código
  function charPred(node) {
    switch (node.type) {
      case 'char': {
        const code = node.code;
        if (icase) { const k = canon(code); return (c) => canon(c) === k; }
        return (c) => c === code;
      }
      case 'dot':
        return dotAll ? () => true : (c) => !isLineTerm(c);
      case 'set':
        return node.pred;
      case 'class': {
        const { test, neg } = node;
        let t = test;
        if (icase) {
          const cache = new Map();
          t = (c) => {
            let r = cache.get(c);
            if (r === undefined) {
              r = test(c);
              if (!r) for (const x of inverseOf(c)) if (test(x)) { r = true; break; }
              cache.set(c, r);
            }
            return r;
          };
        }
        return neg ? (c) => !t(c) : t;
      }
    }
    return null;
  }

  const isWordAt = (i) => i >= 0 && i < len && isWordCode(str.charCodeAt(i));

  // matcher: (i, k) => boolean, com k: (j) => boolean
  function gen(node) {
    switch (node.type) {
      case 'char': case 'dot': case 'set': case 'class': {
        const p = charPred(node);
        return (i, k) => i < len && p(str.charCodeAt(i)) && k(i + 1);
      }
      case 'seq': {
        const ms = node.terms.map(gen);
        if (ms.length === 0) return (i, k) => k(i);
        if (ms.length === 1) return ms[0];
        let m = ms[ms.length - 1];
        for (let x = ms.length - 2; x >= 0; x--) {
          const a = ms[x], b = m;
          m = (i, k) => a(i, (j) => b(j, k));
        }
        return m;
      }
      case 'alt': {
        const ms = node.alts.map(gen);
        return (i, k) => {
          for (let x = 0; x < ms.length; x++) if (ms[x](i, k)) return true;
          return false;
        };
      }
      case 'group':
        return gen(node.body);
      case 'cap': {
        const m = gen(node.body);
        const idx = node.idx;
        return (i, k) => m(i, (j) => {
          const os = capS[idx], oe = capE[idx];
          capS[idx] = i; capE[idx] = j;
          if (k(j)) return true;
          capS[idx] = os; capE[idx] = oe;
          return false;
        });
      }
      case 'look': {
        const m = gen(node.body);
        const neg = node.neg;
        return (i, k) => {
          const ss = capS.slice(), se = capE.slice();
          const ok = m(i, () => true);
          if (neg) {
            if (ok) { restore(ss, se); return false; }
            return k(i);
          }
          if (!ok) return false;
          if (k(i)) return true;
          restore(ss, se);
          return false;
        };
      }
      case 'backref': {
        const idx = node.idx;
        return (i, k) => {
          const s = capS[idx], e = capE[idx];
          if (s < 0) return k(i);
          const l = e - s;
          if (i + l > len) return false;
          for (let x = 0; x < l; x++) {
            const a = str.charCodeAt(s + x), b = str.charCodeAt(i + x);
            if (a !== b && !(icase && canon(a) === canon(b))) return false;
          }
          return k(i + l);
        };
      }
      case 'bol':
        return (i, k) =>
          (i === 0 || (multiline && isLineTerm(str.charCodeAt(i - 1)))) && k(i);
      case 'eol':
        return (i, k) =>
          (i === len || (multiline && isLineTerm(str.charCodeAt(i)))) && k(i);
      case 'wordb': {
        const neg = node.neg;
        return (i, k) => ((isWordAt(i - 1) !== isWordAt(i)) !== neg) && k(i);
      }
      case 'rep':
        return genRep(node);
    }
    throw new Error('nó desconhecido: ' + node.type);
  }

  function restore(ss, se) {
    for (let x = 0; x < ss.length; x++) { capS[x] = ss[x]; capE[x] = se[x]; }
  }

  function genRep(node) {
    const { min, max, greedy, capStart, capEnd } = node;
    const p = charPred(node.atom);
    if (p) {
      // repetição de um único caractere: iterativa
      return (i, k) => {
        let cnt = 0;
        while (cnt < min) {
          if (i + cnt >= len || !p(str.charCodeAt(i + cnt))) return false;
          cnt++;
        }
        if (greedy) {
          while (cnt < max && i + cnt < len && p(str.charCodeAt(i + cnt))) cnt++;
          for (; cnt >= min; cnt--) if (k(i + cnt)) return true;
          return false;
        }
        for (;;) {
          if (k(i + cnt)) return true;
          if (cnt >= max || i + cnt >= len || !p(str.charCodeAt(i + cnt))) return false;
          cnt++;
        }
      };
    }
    const m = gen(node.atom);
    const hasCaps = capEnd > capStart;
    const R = (i, k, mn, mx) => {
      if (mx === 0) return k(i);
      const d = (j) => {
        if (mn === 0 && j === i) return false;
        return R(j, k, mn === 0 ? 0 : mn - 1, mx === Infinity ? Infinity : mx - 1);
      };
      if (mn === 0 && !greedy && k(i)) return true;
      let ss, se;
      if (hasCaps) {
        ss = capS.slice(capStart, capEnd); se = capE.slice(capStart, capEnd);
        for (let x = capStart; x < capEnd; x++) { capS[x] = -1; capE[x] = -1; }
      }
      if (m(i, d)) return true;
      if (hasCaps) {
        for (let x = capStart; x < capEnd; x++) { capS[x] = ss[x - capStart]; capE[x] = se[x - capStart]; }
      }
      if (mn === 0 && greedy) return k(i);
      return false;
    };
    return (i, k) => R(i, k, min, max);
  }

  const matcher = gen(ast);

  // devolve [index, end, s1, e1, ...] ou null
  function rawExec(input, start) {
    str = input;
    len = str.length;
    for (let i = start; i <= len; i++) {
      capS.fill(-1); capE.fill(-1);
      let endPos = -1;
      if (matcher(i, (j) => { endPos = j; return true; })) {
        const out = [i, endPos];
        for (let g = 1; g <= groups; g++) out.push(capS[g], capE[g]);
        return out;
      }
    }
    return null;
  }

  return {
    source: pattern,
    flags,
    groups,
    rawExec,
    exec(input, start = 0) {
      input = String(input);
      start = Math.max(0, Math.trunc(Number(start)) || 0);
      let raw;
      try {
        raw = rawExec(input, start);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        // recursão profunda demais: repete numa thread com pilha grande
        raw = execWithBigStack(pattern, flags, input, start, groups);
      }
      if (!raw) return null;
      const captures = [input.slice(raw[0], raw[1])];
      for (let g = 1; g <= groups; g++) {
        const s = raw[2 * g], e = raw[2 * g + 1];
        captures.push(s < 0 ? undefined : input.slice(s, e));
      }
      return { index: raw[0], end: raw[1], captures };
    },
  };
}

const WORKER_SRC = `
const { workerData } = require('node:worker_threads');
const { url, pattern, flags, input, start, sab } = workerData;
const arr = new Int32Array(sab);
import(url).then((mod) => {
  let status = 3;
  try {
    const raw = mod.compile(pattern, flags).rawExec(input, start);
    if (raw) { for (let x = 0; x < raw.length; x++) arr[1 + x] = raw[x]; status = 1; }
    else status = 2;
  } catch (e) { status = e instanceof RangeError ? 4 : 3; }
  Atomics.store(arr, 0, status);
  Atomics.notify(arr, 0);
}, () => { Atomics.store(arr, 0, 3); Atomics.notify(arr, 0); });
`;

function execWithBigStack(pattern, flags, input, start, groups) {
  const sab = new SharedArrayBuffer(4 * (1 + 2 * (groups + 1)));
  const arr = new Int32Array(sab);
  const w = new Worker(WORKER_SRC, {
    eval: true,
    workerData: { url: import.meta.url, pattern, flags, input, start, sab },
    resourceLimits: { stackSizeMb: 1024 },
  });
  w.unref();
  Atomics.wait(arr, 0, 0);
  w.terminate();
  const status = arr[0];
  if (status === 2) return null;
  if (status === 1) return Array.from(arr.subarray(1));
  throw new RangeError('Maximum call stack size exceeded');
}
