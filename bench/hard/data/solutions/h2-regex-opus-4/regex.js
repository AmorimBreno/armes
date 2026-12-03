// Motor de expressões regulares por backtracking (semântica do RegExp do JS, modo não-Unicode).

const isLT = (c) => c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
const isDigit = (c) => c >= 48 && c <= 57;
const isWord = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isSpace = (c) =>
  (c >= 9 && c <= 13) || c === 32 || c === 0xa0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a) ||
  c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff;
const notF = (f) => (c) => !f(c);

let CANON = null;
let INV = null;
function canonTables() {
  if (CANON) return;
  CANON = new Uint16Array(65536);
  for (let c = 0; c < 65536; c++) {
    const u = String.fromCharCode(c).toUpperCase();
    let r = c;
    if (u.length === 1) {
      const cu = u.charCodeAt(0);
      r = c >= 128 && cu < 128 ? c : cu;
    }
    CANON[c] = r;
  }
  INV = new Map();
  for (let c = 0; c < 65536; c++) {
    const k = CANON[c];
    const l = INV.get(k);
    if (l) l.push(c); else INV.set(k, [c]);
  }
}

function syntax(msg) { return new SyntaxError('Invalid regular expression: ' + msg); }

function hexVal(ch) {
  const c = ch === undefined ? -1 : ch.charCodeAt(0);
  if (c >= 48 && c <= 57) return c - 48;
  if (c >= 65 && c <= 70) return c - 55;
  if (c >= 97 && c <= 102) return c - 87;
  return -1;
}

export function compile(pattern, flags = '') {
  pattern = String(pattern);
  flags = String(flags);
  let fI = false, fM = false, fS = false;
  for (const f of flags) {
    if (f === 'i' && !fI) fI = true;
    else if (f === 'm' && !fM) fM = true;
    else if (f === 's' && !fS) fS = true;
    else throw syntax(`invalid flags '${flags}'`);
  }
  if (fI) canonTables();

  const P = pattern;
  const L = P.length;

  // pré-contagem de grupos de captura
  let totalGroups = 0;
  {
    let inCls = false;
    for (let q = 0; q < L; q++) {
      const ch = P[q];
      if (ch === '\\') { q++; continue; }
      if (inCls) { if (ch === ']') inCls = false; continue; }
      if (ch === '[') inCls = true;
      else if (ch === '(' && P[q + 1] !== '?') totalGroups++;
    }
  }

  let p = 0;
  let groupCounter = 0;

  const charNode = (code) => {
    if (fI) { const cc = CANON[code]; return { t: 'char', f: (c) => CANON[c] === cc }; }
    return { t: 'char', f: (c) => c === code };
  };
  const predNode = (f) => ({ t: 'char', f });

  function parseBraces(q) {
    // q aponta para '{'; retorna {min,max,end} ou null
    let r = q + 1;
    let s = r;
    while (r < L && isDigit(P.charCodeAt(r))) r++;
    if (r === s) return null;
    const min = Number(P.slice(s, r));
    let max = min;
    if (P[r] === ',') {
      r++;
      s = r;
      while (r < L && isDigit(P.charCodeAt(r))) r++;
      max = r === s ? Infinity : Number(P.slice(s, r));
    }
    if (P[r] !== '}') return null;
    return { min, max, end: r + 1 };
  }

  function legacyOctal() {
    // p aponta para o primeiro dígito octal
    const d0 = P.charCodeAt(p) - 48;
    p++;
    let v = d0;
    const maxMore = d0 <= 3 ? 2 : 1;
    for (let n = 0; n < maxMore; n++) {
      const c = P.charCodeAt(p);
      if (c >= 48 && c <= 55) { v = v * 8 + (c - 48); p++; } else break;
    }
    return v;
  }

  // escapes comuns de caractere; p aponta para o caractere após '\'. Retorna código.
  function charEscape(inClass) {
    const ch = P[p];
    switch (ch) {
      case 'n': p++; return 10;
      case 't': p++; return 9;
      case 'r': p++; return 13;
      case 'f': p++; return 12;
      case 'v': p++; return 11;
      case 'c': {
        const c = P.charCodeAt(p + 1);
        if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (inClass && (isDigit(c) || c === 95))) {
          p += 2;
          return c % 32;
        }
        return 92; // '\' literal; 'c' será lido em seguida
      }
      case 'x': {
        const a = hexVal(P[p + 1]), b = hexVal(P[p + 2]);
        if (a >= 0 && b >= 0) { p += 3; return a * 16 + b; }
        p++; return 120;
      }
      case 'u': {
        const a = hexVal(P[p + 1]), b = hexVal(P[p + 2]), c = hexVal(P[p + 3]), d = hexVal(P[p + 4]);
        if (a >= 0 && b >= 0 && c >= 0 && d >= 0) { p += 5; return ((a * 16 + b) * 16 + c) * 16 + d; }
        p++; return 117;
      }
      default: {
        const code = P.charCodeAt(p);
        p++;
        return code;
      }
    }
  }

  function classPredEscape(ch) {
    switch (ch) {
      case 'd': return isDigit;
      case 'D': return notF(isDigit);
      case 'w': return isWord;
      case 'W': return notF(isWord);
      case 's': return isSpace;
      case 'S': return notF(isSpace);
    }
    return null;
  }

  function parseClass() {
    // p aponta após '['
    let neg = false;
    if (P[p] === '^') { neg = true; p++; }
    const ranges = [];
    const preds = [];
    const atom = () => {
      if (p >= L) throw syntax('missing /');
      const ch = P[p];
      if (ch !== '\\') { p++; return { code: ch.charCodeAt(0) }; }
      p++;
      if (p >= L) throw syntax('\\ at end of pattern');
      const e = P[p];
      const pr = classPredEscape(e);
      if (pr) { p++; return { pred: pr }; }
      if (e === 'b') { p++; return { code: 8 }; }
      if (e === '-') { p++; return { code: 45 }; }
      const ec = P.charCodeAt(p);
      if (ec >= 48 && ec <= 55) return { code: legacyOctal() };
      return { code: charEscape(true) };
    };
    for (;;) {
      if (p >= L) throw syntax('unterminated character class');
      if (P[p] === ']') { p++; break; }
      const a = atom();
      if (P[p] === '-' && p + 1 < L && P[p + 1] !== ']') {
        p++;
        const b = atom();
        if (a.pred || b.pred) {
          for (const x of [a, { code: 45 }, b]) {
            if (x.pred) preds.push(x.pred); else ranges.push(x.code, x.code);
          }
        } else {
          if (a.code > b.code) throw syntax('range out of order in character class');
          ranges.push(a.code, b.code);
        }
      } else if (a.pred) preds.push(a.pred);
      else ranges.push(a.code, a.code);
    }
    const raw = (c) => {
      for (let k = 0; k < ranges.length; k += 2) if (c >= ranges[k] && c <= ranges[k + 1]) return true;
      for (let k = 0; k < preds.length; k++) if (preds[k](c)) return true;
      return false;
    };
    let f = raw;
    if (fI) {
      f = (c) => {
        const l = INV.get(CANON[c]);
        for (let k = 0; k < l.length; k++) if (raw(l[k])) return true;
        return false;
      };
    }
    return predNode(neg ? notF(f) : f);
  }

  function parseDisjunction() {
    const alts = [parseAlternative()];
    while (P[p] === '|') { p++; alts.push(parseAlternative()); }
    return alts.length === 1 ? alts[0] : { t: 'alt', alts };
  }

  function parseAlternative() {
    const items = [];
    while (p < L && P[p] !== '|' && P[p] !== ')') items.push(parseTerm());
    return items.length === 1 ? items[0] : { t: 'seq', items };
  }

  function isQuantAt(q) {
    const c = P[q];
    return c === '*' || c === '+' || c === '?' || (c === '{' && parseBraces(q) !== null);
  }

  function parseTerm() {
    const ch = P[p];
    if (ch === '^' || ch === '$' || (ch === '\\' && (P[p + 1] === 'b' || P[p + 1] === 'B'))) {
      let node;
      if (ch === '^') { p++; node = { t: 'bol' }; }
      else if (ch === '$') { p++; node = { t: 'eol' }; }
      else { node = { t: 'wb', neg: P[p + 1] === 'B' }; p += 2; }
      if (isQuantAt(p)) throw syntax('nothing to repeat');
      return node;
    }
    const capStart = groupCounter + 1;
    const atom = parseAtom();
    const capEnd = groupCounter + 1;
    let min, max;
    const q = P[p];
    if (q === '*') { min = 0; max = Infinity; p++; }
    else if (q === '+') { min = 1; max = Infinity; p++; }
    else if (q === '?') { min = 0; max = 1; p++; }
    else if (q === '{') {
      const b = parseBraces(p);
      if (!b) return atom;
      if (b.min > b.max) throw syntax('numbers out of order in {} quantifier');
      min = b.min; max = b.max; p = b.end;
    } else return atom;
    let greedy = true;
    if (P[p] === '?') { greedy = false; p++; }
    return { t: 'quant', node: atom, min, max, greedy, capStart, capEnd };
  }

  function parseAtom() {
    const ch = P[p];
    switch (ch) {
      case '.':
        p++;
        return predNode(fS ? () => true : (c) => !isLT(c));
      case '(': {
        p++;
        if (P[p] === '?') {
          const k = P[p + 1];
          if (k === '=' || k === '!') {
            p += 2;
            const node = parseDisjunction();
            if (P[p] !== ')') throw syntax('unterminated group');
            p++;
            return { t: 'look', neg: k === '!', node };
          }
          if (k === ':') {
            p += 2;
            const node = parseDisjunction();
            if (P[p] !== ')') throw syntax('unterminated group');
            p++;
            return node;
          }
          throw syntax('invalid group');
        }
        const idx = ++groupCounter;
        const node = parseDisjunction();
        if (P[p] !== ')') throw syntax('unterminated group');
        p++;
        return { t: 'group', idx, node };
      }
      case '[':
        p++;
        return parseClass();
      case '\\': {
        p++;
        if (p >= L) throw syntax('\\ at end of pattern');
        const e = P[p];
        const pr = classPredEscape(e);
        if (pr) { p++; return predNode(pr); }
        const ec = P.charCodeAt(p);
        if (ec >= 49 && ec <= 57) {
          let r = p;
          while (r < L && isDigit(P.charCodeAt(r))) r++;
          const n = Number(P.slice(p, r));
          if (n > totalGroups) throw syntax('invalid back reference');
          p = r;
          return { t: 'backref', n };
        }
        if (ec === 48) {
          const nx = P.charCodeAt(p + 1);
          if (nx >= 48 && nx <= 55) return charNode(legacyOctal());
          p++;
          return charNode(0);
        }
        return charNode(charEscape(false));
      }
      case '*': case '+': case '?':
        throw syntax('nothing to repeat');
      case '{':
        if (parseBraces(p)) throw syntax('nothing to repeat');
        p++;
        return charNode(123);
      case ')':
        throw syntax('unmatched )');
      default:
        p++;
        return charNode(ch.charCodeAt(0));
    }
  }

  const ast = parseDisjunction();
  if (p < L) throw syntax(P[p] === ')' ? 'unmatched )' : 'unexpected character');
  const nGroups = groupCounter;

  // ---------- compilação para matchers com continuação ----------
  let S = '';
  let N = 0;
  let caps = [];

  const isWordAt = (i) => i >= 0 && i < N && isWord(S.charCodeAt(i));

  function comp(node) {
    switch (node.t) {
      case 'char': {
        const f = node.f;
        return (i, k) => i < N && f(S.charCodeAt(i)) ? k(i + 1) : false;
      }
      case 'seq': {
        const ms = node.items.map(comp);
        if (ms.length === 0) return (i, k) => k(i);
        let m = ms[ms.length - 1];
        for (let j = ms.length - 2; j >= 0; j--) {
          const a = ms[j], b = m;
          m = (i, k) => a(i, (x) => b(x, k));
        }
        return m;
      }
      case 'alt': {
        const ms = node.alts.map(comp);
        return (i, k) => {
          for (let j = 0; j < ms.length; j++) if (ms[j](i, k)) return true;
          return false;
        };
      }
      case 'bol':
        return (i, k) => (i === 0 || (fM && isLT(S.charCodeAt(i - 1)))) ? k(i) : false;
      case 'eol':
        return (i, k) => (i === N || (fM && isLT(S.charCodeAt(i)))) ? k(i) : false;
      case 'wb': {
        const neg = node.neg;
        return (i, k) => ((isWordAt(i - 1) !== isWordAt(i)) !== neg) ? k(i) : false;
      }
      case 'group': {
        const m = comp(node.node);
        const a = 2 * node.idx, b = a + 1;
        return (i, k) => m(i, (j) => {
          const os = caps[a], oe = caps[b];
          caps[a] = i; caps[b] = j;
          if (k(j)) return true;
          caps[a] = os; caps[b] = oe;
          return false;
        });
      }
      case 'backref': {
        const a = 2 * node.n, b = a + 1;
        return (i, k) => {
          const s = caps[a], e = caps[b];
          if (s === undefined || e === undefined) return k(i);
          const len = e - s;
          if (i + len > N) return false;
          for (let j = 0; j < len; j++) {
            const x = S.charCodeAt(s + j), y = S.charCodeAt(i + j);
            if (x !== y && !(fI && CANON[x] === CANON[y])) return false;
          }
          return k(i + len);
        };
      }
      case 'look': {
        const m = comp(node.node);
        const yes = () => true;
        if (node.neg) {
          return (i, k) => {
            const snap = caps.slice();
            const r = m(i, yes);
            caps = snap;
            return r ? false : k(i);
          };
        }
        return (i, k) => {
          const snap = caps.slice();
          if (!m(i, yes)) { caps = snap; return false; }
          if (k(i)) return true;
          caps = snap;
          return false;
        };
      }
      case 'quant': {
        const { min, max, greedy, capStart, capEnd } = node;
        if (max === 0) return (i, k) => k(i);
        if (node.node.t === 'char') {
          const f = node.node.f;
          if (greedy) {
            return (i, k) => {
              let c = 0;
              while (c < max && i + c < N && f(S.charCodeAt(i + c))) c++;
              for (let j = c; j >= min; j--) if (k(i + j)) return true;
              return false;
            };
          }
          return (i, k) => {
            for (let c = 0; ; c++) {
              if (c >= min && k(i + c)) return true;
              if (c >= max || i + c >= N || !f(S.charCodeAt(i + c))) return false;
            }
          };
        }
        const m = comp(node.node);
        const a = 2 * capStart, b = 2 * capEnd;
        const rep = (i, count, k) => {
          if (count >= max) return k(i);
          const tryIter = () => {
            let saved = null;
            if (b > a) {
              saved = caps.slice(a, b);
              for (let j = a; j < b; j++) caps[j] = undefined;
            }
            const r = m(i, (j) => {
              if (count >= min && j === i) return false;
              return rep(j, count + 1, k);
            });
            if (!r && saved) for (let j = a; j < b; j++) caps[j] = saved[j - a];
            return r;
          };
          if (count < min) return tryIter();
          if (greedy) return tryIter() || k(i);
          return k(i) || tryIter();
        };
        return (i, k) => rep(i, 0, k);
      }
    }
    throw new Error('nó desconhecido');
  }

  const matcher = comp(ast);

  return {
    source: pattern,
    flags,
    exec(str, start = 0) {
      try {
        return execLocal(str, start);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        S = '';
        return execInBigStack(pattern, flags, String(str), start);
      }
    },
  };

  function execLocal(str, start) {
      S = String(str);
      N = S.length;
      start = Math.max(0, Math.trunc(Number(start)) || 0);
      let endPos = -1;
      const done = (j) => { endPos = j; return true; };
      for (let i = start; i <= N; i++) {
        caps = new Array(2 * (nGroups + 1)).fill(undefined);
        if (matcher(i, done)) {
          const captures = [S.slice(i, endPos)];
          for (let g = 1; g <= nGroups; g++) {
            const s = caps[2 * g], e = caps[2 * g + 1];
            captures.push(s === undefined ? undefined : S.slice(s, e));
          }
          S = '';
          return { index: i, end: endPos, captures };
        }
      }
      S = '';
      return null;
  }
}

// ---------- fallback para pilha profunda: executa num Worker com pilha grande ----------
import { Worker, isMainThread, workerData } from 'node:worker_threads';

function execInBigStack(pattern, flags, str, start) {
  const ctrl = new Int32Array(new SharedArrayBuffer(8));
  let cap = 1 << 16;
  for (;;) {
    const data = new Uint8Array(new SharedArrayBuffer(cap));
    const w = new Worker(new URL(import.meta.url), {
      workerData: { regexWorker: true, pattern, flags, str, start, ctrl, data },
      resourceLimits: { stackSizeMb: 1024 },
    });
    Atomics.wait(ctrl, 0, 0);
    w.terminate();
    const status = ctrl[0];
    const len = ctrl[1];
    if (status === 3) { cap = len + 16; ctrl[0] = 0; continue; }
    const text = new TextDecoder().decode(data.slice(0, len));
    if (status === 2) throw new RangeError(text);
    const r = JSON.parse(text);
    if (r) r.captures = r.captures.map((v) => (v === null ? undefined : v));
    return r;
  }
}

if (!isMainThread && workerData && workerData.regexWorker) {
  const { pattern, flags, str, start, ctrl, data } = workerData;
  let status = 1, text;
  try {
    const r = compile(pattern, flags).exec(str, start);
    text = JSON.stringify(r);
  } catch (e) {
    status = 2; text = String(e && e.message);
  }
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > data.length) { status = 3; ctrl[1] = bytes.length; }
  else { data.set(bytes); ctrl[1] = bytes.length; }
  Atomics.store(ctrl, 0, status);
  Atomics.notify(ctrl, 0);
}
