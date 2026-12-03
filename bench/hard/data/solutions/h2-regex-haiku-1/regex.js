// Motor de expressões regulares escrito do zero.
// Semântica de regex do JavaScript (modo não-Unicode): backtracking em
// continuation-passing style, quantificadores gulosos/preguiçosos, capturas
// com reinício por iteração, lookahead atômico e flags i, m, s.

// Estado da execução corrente (o motor não é reentrante, e não precisa ser).
let S = '';
let L = 0;

const isLT = (c) => c === 0x0a || c === 0x0d || c === 0x2028 || c === 0x2029;
const isDigit = (c) => c >= 0x30 && c <= 0x39;
const isWordCode = (c) =>
  (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || c === 0x5f;
const isNotDigit = (c) => !isDigit(c);
const isNotWord = (c) => !isWordCode(c);
const isNotSpace = (c) => !isSpace(c);

function isSpace(c) {
  if (c < 0x80) return c === 0x20 || (c >= 0x09 && c <= 0x0d);
  return (
    c === 0xa0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a) ||
    c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f ||
    c === 0x3000 || c === 0xfeff
  );
}

function hexVal(c) {
  if (c >= 48 && c <= 57) return c - 48;
  if (c >= 65 && c <= 70) return c - 55;
  if (c >= 97 && c <= 102) return c - 87;
  return -1;
}

// Canonicalize (ECMA-262, modo não-Unicode), com tabela preenchida sob demanda.
function canonSlow(c) {
  const u = String.fromCharCode(c).toUpperCase();
  if (u.length !== 1) return c;
  const cu = u.charCodeAt(0);
  if (c >= 128 && cu < 128) return c;
  return cu;
}

let canonT = null;
let inverse = null;

function getCanon() {
  if (canonT === null) {
    canonT = new Uint16Array(65536);
    for (let c = 0; c < 65536; c++) canonT[c] = canonSlow(c);
  }
  return canonT;
}

// canon -> lista de todos os códigos cujo canon é esse valor.
function getInverse() {
  if (inverse === null) {
    const t = getCanon();
    inverse = new Map();
    for (let c = 0; c < 65536; c++) {
      const k = t[c];
      let list = inverse.get(k);
      if (list === undefined) {
        list = [];
        inverse.set(k, list);
      }
      list.push(c);
    }
  }
  return inverse;
}

// Conta grupos de captura (para validar retrorreferências antes do parse).
function countGroups(pattern) {
  let n = 0;
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') { i++; continue; }
    if (inClass) { if (c === ']') inClass = false; continue; }
    if (c === '[') inClass = true;
    else if (c === '(' && pattern[i + 1] !== '?') n++;
  }
  return n;
}

function classEscapePred(e) {
  switch (e) {
    case 'd': return isDigit;
    case 'D': return isNotDigit;
    case 'w': return isWordCode;
    case 'W': return isNotWord;
    case 's': return isSpace;
    case 'S': return isNotSpace;
    default: return null;
  }
}

// ---------------------------------------------------------------- parser

function parse(pattern, total) {
  const len = pattern.length;
  let p = 0;
  let groupCount = 0;

  const fail = (msg) => {
    throw new SyntaxError(`Invalid regular expression: /${pattern}/: ${msg}`);
  };
  const at = (i) => pattern.charCodeAt(i); // NaN fora do intervalo
  const isOctAt = (i) => { const c = at(i); return c >= 48 && c <= 55; };
  const hexAt = (pos, count) => {
    if (pos + count > len) return -1;
    let v = 0;
    for (let k = 0; k < count; k++) {
      const h = hexVal(at(pos + k));
      if (h < 0) return -1;
      v = v * 16 + h;
    }
    return v;
  };

  // Lê {n}, {n,}, {n,m} a partir de p (sem consumir). Retorna null se não for quantificador.
  function readBraces() {
    let q = p + 1;
    const s = q;
    while (q < len && isDigit(at(q))) q++;
    if (q === s) return null;
    const min = Number(pattern.slice(s, q));
    let max = min;
    if (pattern[q] === ',') {
      q++;
      const s2 = q;
      while (q < len && isDigit(at(q))) q++;
      max = q === s2 ? Infinity : Number(pattern.slice(s2, q));
    }
    if (pattern[q] !== '}') return null;
    return { min, max, end: q + 1 };
  }

  function quantStart() {
    const c = pattern[p];
    return c === '*' || c === '+' || c === '?' || (c === '{' && readBraces() !== null);
  }

  function readQuant() {
    const c = pattern[p];
    let min, max;
    if (c === '*') { min = 0; max = Infinity; p++; }
    else if (c === '+') { min = 1; max = Infinity; p++; }
    else if (c === '?') { min = 0; max = 1; p++; }
    else if (c === '{') {
      const b = readBraces();
      if (b === null) return null;
      if (b.max < b.min) fail('numbers out of order in {} quantifier');
      min = b.min; max = b.max; p = b.end;
    } else return null;
    let greedy = true;
    if (pattern[p] === '?') { greedy = false; p++; }
    return { min, max, greedy };
  }

  function parseDisjunction() {
    const alts = [parseAlternative()];
    while (p < len && pattern[p] === '|') {
      p++;
      alts.push(parseAlternative());
    }
    return alts.length === 1 ? alts[0] : { type: 'alt', alts };
  }

  function parseAlternative() {
    const items = [];
    while (p < len && pattern[p] !== '|' && pattern[p] !== ')') items.push(parseTerm());
    return { type: 'seq', items };
  }

  function parseTerm() {
    const g0 = groupCount;
    const c = pattern[p];
    let atom;
    let quantifiable = true;
    if (c === '^') { p++; atom = { type: 'bol' }; quantifiable = false; }
    else if (c === '$') { p++; atom = { type: 'eol' }; quantifiable = false; }
    else if (c === '\\' && (pattern[p + 1] === 'b' || pattern[p + 1] === 'B')) {
      atom = { type: 'wordb', neg: pattern[p + 1] === 'B' };
      p += 2;
      quantifiable = false;
    }
    else if (c === '(') atom = parseGroup();
    else if (c === '.') { p++; atom = { type: 'dot' }; }
    else if (c === '[') atom = parseClass();
    else if (c === '\\') atom = parseAtomEscape();
    else if (c === '*' || c === '+' || c === '?') fail('Nothing to repeat');
    else if (c === '{') {
      if (readBraces() !== null) fail('Nothing to repeat');
      p++;
      atom = { type: 'char', code: 0x7b };
    }
    else { p++; atom = { type: 'char', code: c.charCodeAt(0) }; }

    if (!quantifiable) {
      if (quantStart()) fail('Nothing to repeat');
      return atom;
    }
    const q = readQuant();
    if (q === null) return atom;
    return {
      type: 'rep', min: q.min, max: q.max, greedy: q.greedy, body: atom,
      first: g0 + 1, last: groupCount,
    };
  }

  function parseGroup() {
    p++; // '('
    if (pattern[p] === '?') {
      const k = pattern[p + 1];
      if (k === ':') {
        p += 2;
        const body = parseDisjunction();
        expectClose();
        return { type: 'group', index: null, body };
      }
      if (k === '=' || k === '!') {
        p += 2;
        const body = parseDisjunction();
        expectClose();
        return { type: 'look', neg: k === '!', body };
      }
      fail('Invalid group');
    }
    const index = ++groupCount;
    const body = parseDisjunction();
    expectClose();
    return { type: 'group', index, body };
  }

  function expectClose() {
    if (pattern[p] !== ')') fail('Unterminated group');
    p++;
  }

  // Escape fora de classe, com \b/\B já tratados em parseTerm.
  function parseAtomEscape() {
    const e = pattern[p + 1];
    if (e === undefined) fail('\\ at end of pattern');
    const pred = classEscapePred(e);
    if (pred !== null) {
      p += 2;
      return { type: 'class', negate: false, items: [{ pred }] };
    }
    if (e >= '1' && e <= '9') {
      let q = p + 1;
      const s = q;
      while (q < len && isDigit(at(q))) q++;
      const n = Number(pattern.slice(s, q));
      if (n > total) fail('Invalid backreference');
      p = q;
      return { type: 'backref', n };
    }
    return { type: 'char', code: parseCharEscape(false) };
  }

  // Lê um escape de caractere a partir de p ('\\'), avança p e devolve o código.
  function parseCharEscape(inClass) {
    const e = pattern[p + 1];
    if (e === undefined) fail('\\ at end of pattern');
    p += 2;
    switch (e) {
      case 'f': return 0x0c;
      case 'n': return 0x0a;
      case 'r': return 0x0d;
      case 't': return 0x09;
      case 'v': return 0x0b;
      case 'b': return 0x08; // só chega aqui dentro de classe
      case 'c': {
        const l = at(p);
        if ((l >= 65 && l <= 90) || (l >= 97 && l <= 122)) { p++; return l % 32; }
        p -= 1; // Annex B: '\' vira literal e o 'c' é lido depois
        return 0x5c;
      }
      case 'x': {
        const v = hexAt(p, 2);
        if (v >= 0) { p += 2; return v; }
        return 0x78;
      }
      case 'u': {
        const v = hexAt(p, 4);
        if (v >= 0) { p += 4; return v; }
        return 0x75;
      }
      default:
        if (e >= '0' && e <= '7') {
          // octal legado (Annex B)
          let v = e.charCodeAt(0) - 48;
          const maxd = v <= 3 ? 3 : 2;
          let cnt = 1;
          while (cnt < maxd && isOctAt(p)) { v = v * 8 + at(p) - 48; p++; cnt++; }
          return v;
        }
        return e.charCodeAt(0); // escape de identidade
    }
  }

  function parseClassAtom() {
    if (pattern[p] === '\\') {
      const e = pattern[p + 1];
      if (e === undefined) fail('\\ at end of pattern');
      const pred = classEscapePred(e);
      if (pred !== null) { p += 2; return { pred }; }
      return { code: parseCharEscape(true) };
    }
    const code = at(p);
    p++;
    return { code };
  }

  function toItem(a) {
    return a.pred !== undefined ? a : { lo: a.code, hi: a.code };
  }

  function parseClass() {
    p++; // '['
    let negate = false;
    if (pattern[p] === '^') { negate = true; p++; }
    const items = [];
    for (;;) {
      if (p >= len) fail('Unterminated character class');
      if (pattern[p] === ']') { p++; break; }
      const a = parseClassAtom();
      if (pattern[p] === '-' && p + 1 < len && pattern[p + 1] !== ']') {
        p++; // '-'
        const b = parseClassAtom();
        if (a.pred !== undefined || b.pred !== undefined) {
          // Annex B: intervalo com classe é tratado como três itens, '-' literal
          items.push(toItem(a), { lo: 0x2d, hi: 0x2d }, toItem(b));
        } else {
          if (a.code > b.code) fail('Range out of order in character class');
          items.push({ lo: a.code, hi: b.code });
        }
      } else {
        items.push(toItem(a));
      }
    }
    return { type: 'class', negate, items };
  }

  const ast = parseDisjunction();
  if (p < len) fail("Unmatched ')'");
  return { ast, groupCount };
}

// --------------------------------------------------------------- compiler

function clearGroups(caps, first, last) {
  if (first > last) return caps;
  const c = caps.slice();
  for (let n = first; n <= last; n++) c[n] = undefined;
  return c;
}

function classPred(node, ctx) {
  const items = node.items;
  const rawIn = (c) => {
    for (const it of items) {
      if (it.pred !== undefined) { if (it.pred(c)) return true; }
      else if (c >= it.lo && c <= it.hi) return true;
    }
    return false;
  };
  if (!ctx.icase) return node.negate ? (c) => !rawIn(c) : rawIn;
  const t = getCanon();
  const inv = getInverse();
  return (c) => {
    let found = false;
    for (const m of inv.get(t[c])) {
      if (rawIn(m)) { found = true; break; }
    }
    return node.negate ? !found : found;
  };
}

// Predicado sobre um único code unit, para nós que casam exatamente 1 caractere.
function singlePred(node, ctx) {
  if (node.type === 'dot') return ctx.dotAll ? () => true : (c) => !isLT(c);
  if (node.type === 'char') {
    if (!ctx.icase) { const code = node.code; return (c) => c === code; }
    const t = getCanon();
    const cc = t[node.code];
    return (c) => t[c] === cc;
  }
  return classPred(node, ctx);
}

const SINGLE = new Set(['char', 'dot', 'class']);

function compileSeq(items, idx, ctx) {
  if (idx === items.length) return (i, caps, k) => k(i, caps);
  const m = compileNode(items[idx], ctx);
  if (idx === items.length - 1) return m;
  const rest = compileSeq(items, idx + 1, ctx);
  return (i, caps, k) => m(i, caps, (j, c) => rest(j, c, k));
}

// Cada matcher tem a forma (i, caps, k) -> resultado | null.
// k(j, caps) é a continuação; null significa falha (e dispara backtracking).
function compileNode(node, ctx) {
  switch (node.type) {
    case 'char':
    case 'dot':
    case 'class': {
      const pred = singlePred(node, ctx);
      return (i, caps, k) => (i < L && pred(S.charCodeAt(i))) ? k(i + 1, caps) : null;
    }

    case 'seq':
      return compileSeq(node.items, 0, ctx);

    case 'alt': {
      const alts = node.alts.map((a) => compileNode(a, ctx));
      return (i, caps, k) => {
        for (const a of alts) {
          const r = a(i, caps, k);
          if (r !== null) return r;
        }
        return null;
      };
    }

    case 'group': {
      const body = compileNode(node.body, ctx);
      if (node.index === null) return body;
      const n = node.index;
      return (i, caps, k) => body(i, caps, (j, c) => {
        const c2 = c.slice();
        c2[n] = [i, j];
        return k(j, c2);
      });
    }

    case 'look': {
      const body = compileNode(node.body, ctx);
      if (!node.neg) {
        // positivo: atômico, mantém as capturas feitas dentro
        return (i, caps, k) => {
          const r = body(i, caps, (j, c) => ({ caps: c }));
          return r === null ? null : k(i, r.caps);
        };
      }
      // negativo: sucesso se o corpo falha; capturas descartadas
      return (i, caps, k) =>
        body(i, caps, (j, c) => ({ caps: c })) !== null ? null : k(i, caps);
    }

    case 'bol':
      return (i, caps, k) =>
        (i === 0 || (ctx.multiline && isLT(S.charCodeAt(i - 1)))) ? k(i, caps) : null;

    case 'eol':
      return (i, caps, k) =>
        (i === L || (ctx.multiline && isLT(S.charCodeAt(i)))) ? k(i, caps) : null;

    case 'wordb': {
      const neg = node.neg;
      return (i, caps, k) => {
        const a = i > 0 && isWordCode(S.charCodeAt(i - 1));
        const b = i < L && isWordCode(S.charCodeAt(i));
        return ((a !== b) !== neg) ? k(i, caps) : null;
      };
    }

    case 'backref': {
      const n = node.n;
      const icase = ctx.icase;
      const t = icase ? getCanon() : null;
      return (i, caps, k) => {
        const cap = caps[n];
        if (cap === undefined) return k(i, caps);
        const s = cap[0];
        const len = cap[1] - s;
        if (i + len > L) return null;
        for (let x = 0; x < len; x++) {
          const a = S.charCodeAt(s + x);
          const b = S.charCodeAt(i + x);
          if (a !== b && !(icase && t[a] === t[b])) return null;
        }
        return k(i + len, caps);
      };
    }

    case 'rep': {
      const { min, max, greedy, first, last } = node;

      // Caso rápido: átomo de um caractere, sem capturas. Equivale ao RepeatMatcher,
      // pois cada iteração consome exatamente 1 caractere (nunca vazia).
      if (SINGLE.has(node.body.type)) {
        const pred = singlePred(node.body, ctx);
        if (greedy) {
          return (i, caps, k) => {
            let n = 0;
            while (n < max && i + n < L && pred(S.charCodeAt(i + n))) n++;
            for (let c = n; c >= min; c--) {
              const r = k(i + c, caps);
              if (r !== null) return r;
            }
            return null;
          };
        }
        return (i, caps, k) => {
          let c = 0;
          for (;;) {
            if (c >= min) {
              const r = k(i + c, caps);
              if (r !== null) return r;
            }
            if (c >= max || i + c >= L || !pred(S.charCodeAt(i + c))) return null;
            c++;
          }
        };
      }

      const body = compileNode(node.body, ctx);
      // Espelha RepeatMatcher da especificação.
      const tryRep = (i, caps, k, mn, mx) => {
        if (mx === 0) return k(i, caps);
        const cleared = clearGroups(caps, first, last);
        const d = (j, c) => {
          if (mn === 0 && j === i) return null; // iteração vazia após o mínimo
          return tryRep(j, c, k, mn === 0 ? 0 : mn - 1, mx - 1);
        };
        if (mn !== 0) return body(i, cleared, d);
        if (!greedy) {
          const z = k(i, caps);
          if (z !== null) return z;
          return body(i, cleared, d);
        }
        const z = body(i, cleared, d);
        if (z !== null) return z;
        return k(i, caps);
      };
      return (i, caps, k) => tryRep(i, caps, k, min, max);
    }

    default:
      throw new Error(`nó desconhecido: ${node.type}`);
  }
}

// ------------------------------------------------------------------ API

export function compile(pattern, flags = '') {
  pattern = String(pattern);
  flags = String(flags);

  const ctx = { icase: false, multiline: false, dotAll: false };
  const seen = new Set();
  for (const f of flags) {
    if (seen.has(f) || (f !== 'i' && f !== 'm' && f !== 's')) {
      throw new SyntaxError(`Invalid regular expression flags '${flags}'`);
    }
    seen.add(f);
  }
  ctx.icase = seen.has('i');
  ctx.multiline = seen.has('m');
  ctx.dotAll = seen.has('s');

  const total = countGroups(pattern);
  const { ast, groupCount } = parse(pattern, total);
  const matcher = compileNode(ast, ctx);
  const emptyCaps = new Array(groupCount + 1).fill(undefined);
  const done = (j, c) => ({ end: j, caps: c });

  return {
    source: pattern,
    flags,
    exec(str, start = 0) {
      str = String(str);
      S = str;
      L = str.length;
      let from = Number(start);
      if (!(from > 0)) from = 0;
      for (let s = from; s <= L; s++) {
        const r = matcher(s, emptyCaps, done);
        if (r !== null) {
          const captures = [str.slice(s, r.end)];
          for (let n = 1; n <= groupCount; n++) {
            const cap = r.caps[n];
            captures.push(cap === undefined ? undefined : str.slice(cap[0], cap[1]));
          }
          return { index: s, end: r.end, captures };
        }
      }
      return null;
    },
  };
}
