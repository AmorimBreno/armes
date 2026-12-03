// Motor de expressões regulares escrito do zero (semântica do JS, modo não-Unicode).

const isLT = (c) => c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
const isDigit = (c) => c >= 48 && c <= 57;
const isWord = (c) =>
  (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95;
const isSpace = (c) =>
  c === 9 || c === 10 || c === 11 || c === 12 || c === 13 || c === 32 ||
  c === 0xa0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a) ||
  c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f ||
  c === 0x3000 || c === 0xfeff;

function canonicalize(ch) {
  const s = String.fromCharCode(ch).toUpperCase();
  if (s.length !== 1) return ch;
  const cu = s.charCodeAt(0);
  if (ch >= 128 && cu < 128) return ch;
  return cu;
}

let CANON = null;
let EQUIV = null;
function buildCanon() {
  if (CANON) return;
  CANON = new Uint16Array(65536);
  const groups = new Map();
  for (let c = 0; c < 65536; c++) {
    const k = canonicalize(c);
    CANON[c] = k;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = []));
    g.push(c);
  }
  EQUIV = groups;
}
const canon = (c) => CANON[c];
const equivalents = (c) => EQUIV.get(CANON[c]) || [c];

const syntaxError = (msg, pattern) =>
  new SyntaxError(`Invalid regular expression: /${pattern}/: ${msg}`);

function hexVal(c) {
  if (c >= 48 && c <= 57) return c - 48;
  if (c >= 97 && c <= 102) return c - 87;
  if (c >= 65 && c <= 70) return c - 55;
  return -1;
}

function countGroups(p) {
  let n = 0;
  let inClass = false;
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === '\\') { i++; continue; }
    if (inClass) { if (ch === ']') inClass = false; continue; }
    if (ch === '[') inClass = true;
    else if (ch === '(' && p[i + 1] !== '?') n++;
  }
  return n;
}

// ---------- Parser: produz AST ----------
function parse(pattern) {
  const totalGroups = countGroups(pattern);
  let pos = 0;
  let groupCount = 0;
  const err = (m) => syntaxError(m, pattern);
  const peek = () => pattern[pos];
  const eof = () => pos >= pattern.length;

  function parseDisjunction() {
    const alts = [parseAlternative()];
    while (peek() === '|') { pos++; alts.push(parseAlternative()); }
    return alts.length === 1 ? alts[0] : { type: 'alt', alts };
  }

  function parseAlternative() {
    const terms = [];
    while (!eof() && peek() !== '|' && peek() !== ')') terms.push(parseTerm());
    return { type: 'seq', terms };
  }

  function tryQuantifier() {
    // retorna {min,max,len} ou null, sem consumir
    const ch = peek();
    if (ch === '*') return { min: 0, max: Infinity, len: 1 };
    if (ch === '+') return { min: 1, max: Infinity, len: 1 };
    if (ch === '?') return { min: 0, max: 1, len: 1 };
    if (ch !== '{') return null;
    let i = pos + 1;
    const s1 = i;
    while (i < pattern.length && isDigit(pattern.charCodeAt(i))) i++;
    if (i === s1) return null;
    const min = Number(pattern.slice(s1, i));
    let max = min;
    if (pattern[i] === ',') {
      i++;
      const s2 = i;
      while (i < pattern.length && isDigit(pattern.charCodeAt(i))) i++;
      max = i === s2 ? Infinity : Number(pattern.slice(s2, i));
    }
    if (pattern[i] !== '}') return null;
    i++;
    return { min, max, len: i - pos };
  }

  function parseTerm() {
    const ch = peek();
    // asserções
    if (ch === '^') { pos++; noQuant(); return { type: 'bol' }; }
    if (ch === '$') { pos++; noQuant(); return { type: 'eol' }; }
    if (ch === '\\' && (pattern[pos + 1] === 'b' || pattern[pos + 1] === 'B')) {
      pos += 2; noQuant();
      return { type: pattern[pos - 1] === 'b' ? 'wordb' : 'nwordb' };
    }
    const gStart = groupCount;
    const atom = parseAtom();
    const gEnd = groupCount;
    const q = tryQuantifier();
    if (!q) return atom;
    pos += q.len;
    if (q.min > q.max) throw err('numbers out of order in {} quantifier');
    let greedy = true;
    if (peek() === '?') { pos++; greedy = false; }
    return { type: 'rep', atom, min: q.min, max: q.max, greedy, gStart: gStart + 1, gCount: gEnd - gStart };
  }

  function noQuant() {
    if (tryQuantifier()) throw err('Nothing to repeat');
  }

  function parseAtom() {
    const ch = peek();
    if (ch === '.') { pos++; return { type: 'dot' }; }
    if (ch === '(') {
      pos++;
      let node;
      if (peek() === '?') {
        const t = pattern[pos + 1];
        if (t === ':') { pos += 2; node = { type: 'ncg', body: parseDisjunction() }; }
        else if (t === '=' || t === '!') {
          pos += 2;
          node = { type: 'look', neg: t === '!', body: parseDisjunction() };
        } else throw err('Invalid group');
      } else {
        const idx = ++groupCount;
        node = { type: 'group', idx, body: parseDisjunction() };
      }
      if (peek() !== ')') throw err('Unterminated group');
      pos++;
      return node;
    }
    if (ch === ')') throw err("Unmatched ')'");
    if (ch === '[') return parseClass();
    if (ch === '*' || ch === '+' || ch === '?') throw err('Nothing to repeat');
    if (ch === '{') {
      if (tryQuantifier()) throw err('Nothing to repeat');
      pos++;
      return { type: 'char', c: 123 };
    }
    if (ch === '|') throw err('internal');
    if (ch === '\\') return parseAtomEscape();
    pos++;
    return { type: 'char', c: ch.charCodeAt(0) };
  }

  function parseAtomEscape() {
    pos++; // '\'
    if (eof()) throw err('\\ at end of pattern');
    const c = pattern.charCodeAt(pos);
    if (c >= 49 && c <= 57) {
      const s = pos;
      while (!eof() && isDigit(pattern.charCodeAt(pos))) pos++;
      const n = Number(pattern.slice(s, pos));
      if (n > totalGroups) throw err('Invalid back reference');
      return { type: 'backref', n };
    }
    if (c === 48) { // \0
      pos++;
      return { type: 'char', c: parseOctalRest(0) };
    }
    const set = classEscape(c);
    if (set) { pos++; return { type: 'set', items: [set], neg: false }; }
    if (pattern[pos] === 'c') {
      const n = pattern.charCodeAt(pos + 1);
      if ((n >= 65 && n <= 90) || (n >= 97 && n <= 122)) {
        pos += 2;
        return { type: 'char', c: n % 32 };
      }
      return { type: 'char', c: 92 }; // '\' literal; 'c' será lido depois
    }
    return { type: 'char', c: charEscape() };
  }

  function parseOctalRest(v) {
    // já consumiu primeiro dígito (valor v). Legado: até 3 dígitos se v<=3, senão 2.
    const maxLen = v <= 3 ? 2 : 1;
    for (let k = 0; k < maxLen; k++) {
      const d = pattern.charCodeAt(pos);
      if (d >= 48 && d <= 55) { v = v * 8 + (d - 48); pos++; } else break;
    }
    return v;
  }

  function classEscape(c) {
    switch (c) {
      case 100: return { pred: isDigit, neg: false }; // d
      case 68: return { pred: isDigit, neg: true };
      case 119: return { pred: isWord, neg: false };
      case 87: return { pred: isWord, neg: true };
      case 115: return { pred: isSpace, neg: false };
      case 83: return { pred: isSpace, neg: true };
    }
    return null;
  }

  // escapes de caractere comuns; pos aponta para o char após '\'
  function charEscape() {
    const ch = pattern[pos];
    pos++;
    switch (ch) {
      case 'n': return 10;
      case 't': return 9;
      case 'r': return 13;
      case 'f': return 12;
      case 'v': return 11;
      case 'x': {
        const a = hexVal(pattern.charCodeAt(pos)), b = hexVal(pattern.charCodeAt(pos + 1));
        if (a >= 0 && b >= 0) { pos += 2; return a * 16 + b; }
        return 120;
      }
      case 'u': {
        let v = 0;
        for (let k = 0; k < 4; k++) {
          const h = hexVal(pattern.charCodeAt(pos + k));
          if (h < 0) return 117;
          v = v * 16 + h;
        }
        pos += 4;
        return v;
      }
    }
    return ch.charCodeAt(0);
  }

  function parseClass() {
    pos++; // '['
    let neg = false;
    if (peek() === '^') { neg = true; pos++; }
    const items = [];
    for (;;) {
      if (eof()) throw err('Unterminated character class');
      if (peek() === ']') { pos++; break; }
      const a = parseClassAtom();
      if (peek() === '-' && pattern[pos + 1] !== ']' && pos + 1 < pattern.length) {
        pos++;
        const b = parseClassAtom();
        if (typeof a !== 'number' || typeof b !== 'number') {
          items.push(typeof a === 'number' ? [a, a] : a);
          items.push([45, 45]);
          items.push(typeof b === 'number' ? [b, b] : b);
          continue;
        }
        if (a > b) throw err('Range out of order in character class');
        items.push([a, b]);
      } else {
        items.push(typeof a === 'number' ? [a, a] : a);
      }
    }
    return { type: 'set', items, neg };
  }

  function parseClassAtom() {
    const ch = pattern[pos];
    if (ch !== '\\') { pos++; return ch.charCodeAt(0); }
    pos++;
    if (eof()) throw err('\\ at end of pattern');
    const c = pattern.charCodeAt(pos);
    const set = classEscape(c);
    if (set) { pos++; return set; }
    if (c === 98) { pos++; return 8; } // \b
    if (c === 45) { pos++; return 45; }
    if (c >= 48 && c <= 55) { pos++; return parseOctalRest(c - 48); }
    if (c === 56 || c === 57) { pos++; return c; }
    if (c === 99) { // c
      const n = pattern.charCodeAt(pos + 1);
      if ((n >= 65 && n <= 90) || (n >= 97 && n <= 122) || isDigit(n) || n === 95) {
        pos += 2;
        return n % 32;
      }
      return 92;
    }
    return charEscape();
  }

  const ast = parseDisjunction();
  if (!eof()) {
    throw err(peek() === ')' ? "Unmatched ')'" : 'Unexpected character');
  }
  return { ast, groups: groupCount };
}

// ---------- Compilação para matchers em estilo de continuação ----------
export function compile(pattern, flags = '') {
  pattern = String(pattern);
  flags = String(flags);
  let ignoreCase = false, multiline = false, dotAll = false;
  for (const f of flags) {
    if (f === 'i' && !ignoreCase) ignoreCase = true;
    else if (f === 'm' && !multiline) multiline = true;
    else if (f === 's' && !dotAll) dotAll = true;
    else throw new SyntaxError(`Invalid flags supplied to constructor '${flags}'`);
  }
  const { ast, groups } = parse(pattern);
  if (ignoreCase) buildCanon();

  let S = '';
  let L = 0;

  // predicado de caractere único (ou null se o nó não é de um caractere)
  function charPred(node) {
    if (node.type === 'char') {
      const c = node.c;
      if (ignoreCase) { const k = canon(c); return (x) => canon(x) === k; }
      return (x) => x === c;
    }
    if (node.type === 'dot') return dotAll ? () => true : (x) => !isLT(x);
    if (node.type === 'set') {
      const { items, neg } = node;
      const raw = (x) => {
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (Array.isArray(it)) { if (x >= it[0] && x <= it[1]) return true; }
          else if (it.pred(x) !== it.neg) return true;
        }
        return false;
      };
      if (ignoreCase) {
        return (x) => {
          let found = raw(x);
          if (!found) {
            const eq = equivalents(x);
            for (let i = 0; i < eq.length && !found; i++) found = raw(eq[i]);
          }
          return found !== neg;
        };
      }
      return (x) => raw(x) !== neg;
    }
    return null;
  }

  function comp(node) {
    switch (node.type) {
      case 'char': case 'dot': case 'set': {
        const pred = charPred(node);
        return (p, caps, k) => (p < L && pred(S.charCodeAt(p)) ? k(p + 1, caps) : null);
      }
      case 'seq': {
        const ms = node.terms.map(comp);
        if (ms.length === 0) return (p, caps, k) => k(p, caps);
        if (ms.length === 1) return ms[0];
        return ms.reduceRight((next, m) => (p, caps, k) => m(p, caps, (p2, c2) => next(p2, c2, k)));
      }
      case 'alt': {
        const ms = node.alts.map(comp);
        return (p, caps, k) => {
          for (let i = 0; i < ms.length; i++) {
            const r = ms[i](p, caps, k);
            if (r) return r;
          }
          return null;
        };
      }
      case 'bol':
        return (p, caps, k) =>
          p === 0 || (multiline && isLT(S.charCodeAt(p - 1))) ? k(p, caps) : null;
      case 'eol':
        return (p, caps, k) =>
          p === L || (multiline && isLT(S.charCodeAt(p))) ? k(p, caps) : null;
      case 'wordb': case 'nwordb': {
        const want = node.type === 'wordb';
        return (p, caps, k) => {
          const a = p > 0 && isWord(S.charCodeAt(p - 1));
          const b = p < L && isWord(S.charCodeAt(p));
          return (a !== b) === want ? k(p, caps) : null;
        };
      }
      case 'ncg': return comp(node.body);
      case 'group': {
        const m = comp(node.body);
        const i0 = 2 * node.idx, i1 = i0 + 1;
        return (p, caps, k) =>
          m(p, caps, (p2, c2) => {
            const c3 = c2.slice();
            c3[i0] = p; c3[i1] = p2;
            return k(p2, c3);
          });
      }
      case 'look': {
        const m = comp(node.body);
        const fin = (p2, c2) => ({ p: p2, caps: c2 });
        if (node.neg) return (p, caps, k) => (m(p, caps, fin) ? null : k(p, caps));
        return (p, caps, k) => {
          const r = m(p, caps, fin);
          return r ? k(p, r.caps) : null;
        };
      }
      case 'backref': {
        const i0 = 2 * node.n, i1 = i0 + 1;
        return (p, caps, k) => {
          const s = caps[i0];
          if (s < 0) return k(p, caps);
          const len = caps[i1] - s;
          if (p + len > L) return null;
          for (let j = 0; j < len; j++) {
            const a = S.charCodeAt(s + j), b = S.charCodeAt(p + j);
            if (a !== b && !(ignoreCase && canon(a) === canon(b))) return null;
          }
          return k(p + len, caps);
        };
      }
      case 'rep': return compRep(node);
    }
    throw new Error('nó desconhecido ' + node.type);
  }

  function fixedWidth(node) {
    switch (node.type) {
      case 'char': case 'dot': case 'set': return 1;
      case 'bol': case 'eol': case 'wordb': case 'nwordb': case 'look': return 0;
      case 'ncg': return fixedWidth(node.body);
      case 'seq': {
        let t = 0;
        for (const x of node.terms) { const v = fixedWidth(x); if (v < 0) return -1; t += v; }
        return t;
      }
      case 'alt': {
        let w = -2;
        for (const a of node.alts) {
          const v = fixedWidth(a);
          if (v < 0 || (w !== -2 && v !== w)) return -1;
          w = v;
        }
        return w;
      }
      case 'rep': {
        if (node.min !== node.max || node.min === Infinity) return -1;
        const v = fixedWidth(node.atom);
        return v < 0 ? -1 : v * node.min;
      }
    }
    return -1;
  }

  function compRep(node) {
    const { min, max, greedy, gStart, gCount } = node;
    const pred = charPred(node.atom);
    if (pred) {
      // caminho rápido iterativo para átomos de um caractere
      if (greedy) {
        return (p, caps, k) => {
          let n = 0;
          while (n < max && p + n < L && pred(S.charCodeAt(p + n))) n++;
          for (; n >= min; n--) {
            const r = k(p + n, caps);
            if (r) return r;
          }
          return null;
        };
      }
      return (p, caps, k) => {
        let n = 0;
        while (n < min) {
          if (p + n < L && pred(S.charCodeAt(p + n))) n++;
          else return null;
        }
        for (;;) {
          const r = k(p + n, caps);
          if (r) return r;
          if (n >= max || p + n >= L || !pred(S.charCodeAt(p + n))) return null;
          n++;
        }
      };
    }
    const m = comp(node.atom);
    const w = gCount === 0 ? fixedWidth(node.atom) : -1;
    if (w > 0) {
      // átomo de largura fixa sem capturas: todas as formas de casar terminam no mesmo ponto
      const fin1 = (p2, c2) => ({ p: p2, caps: c2 });
      const step = (q, caps) => (m(q, caps, fin1) ? q + w : -1);
      if (greedy) {
        return (p, caps, k) => {
          const ends = [p];
          let q = p;
          while (ends.length - 1 < max) {
            q = step(q, caps);
            if (q < 0) break;
            ends.push(q);
          }
          for (let n = ends.length - 1; n >= min; n--) {
            const r = k(ends[n], caps);
            if (r) return r;
          }
          return null;
        };
      }
      return (p, caps, k) => {
        let n = 0, q = p;
        while (n < min) { q = step(q, caps); if (q < 0) return null; n++; }
        for (;;) {
          const r = k(q, caps);
          if (r) return r;
          if (n >= max) return null;
          q = step(q, caps);
          if (q < 0) return null;
          n++;
        }
      };
    }
    const rec = (p, caps, k, mn, mx) => {
      if (mx === 0) return k(p, caps);
      const d = (p2, c2) => {
        if (mn === 0 && p2 === p) return null;
        return rec(p2, c2, k, mn === 0 ? 0 : mn - 1, mx - 1);
      };
      let xr = caps;
      if (gCount > 0) {
        xr = caps.slice();
        for (let i = gStart; i < gStart + gCount; i++) { xr[2 * i] = -1; xr[2 * i + 1] = -1; }
      }
      if (mn !== 0) return m(p, xr, d);
      if (!greedy) {
        const z = k(p, caps);
        if (z) return z;
        return m(p, xr, d);
      }
      const z = m(p, xr, d);
      if (z) return z;
      return k(p, caps);
    };
    return (p, caps, k) => rec(p, caps, k, min, max);
  }

  const matcher = comp(ast);
  const ncap = 2 * (groups + 1);
  const fin = (p, caps) => ({ p, caps });

  return {
    source: pattern,
    flags,
    exec(str, start = 0) {
      S = String(str);
      L = S.length;
      start = Math.max(0, Math.floor(Number(start) || 0));
      const init = new Array(ncap).fill(-1);
      for (let i = start; i <= L; i++) {
        const r = matcher(i, init, fin);
        if (r) {
          const captures = [S.slice(i, r.p)];
          for (let g = 1; g <= groups; g++) {
            const s = r.caps[2 * g];
            captures.push(s < 0 ? undefined : S.slice(s, r.caps[2 * g + 1]));
          }
          return { index: i, end: r.p, captures };
        }
      }
      return null;
    },
  };
}
