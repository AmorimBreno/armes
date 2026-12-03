// Motor de expressões regulares escrito do zero.
// Semântica: RegExp do JavaScript, modo não-Unicode, com backtracking por
// continuações. Não usa RegExp nem métodos de String que aceitem regex.

const LINE_TERMINATORS = new Set([0x0a, 0x0d, 0x2028, 0x2029]);

const isDigitCh = (ch) => ch !== undefined && ch >= '0' && ch <= '9';
const isOctCh = (ch) => ch !== undefined && ch >= '0' && ch <= '7';
const isAlphaCh = (ch) => ch !== undefined && ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z'));
const isHexCh = (ch) => ch !== undefined && ((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F'));

const isDigitCode = (c) => c >= 48 && c <= 57;
const isWordCode = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isSpaceCode = (c) =>
  c === 9 || c === 10 || c === 11 || c === 12 || c === 13 || c === 32 || c === 0xa0 ||
  c === 0x1680 || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 ||
  c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff;

const eqPred = (code) => (c) => c === code;

function escapePred(ch) {
  switch (ch) {
    case 'd': return isDigitCode;
    case 'D': return (c) => !isDigitCode(c);
    case 'w': return isWordCode;
    case 'W': return (c) => !isWordCode(c);
    case 's': return isSpaceCode;
    case 'S': return (c) => !isSpaceCode(c);
    default: return null;
  }
}

// Canonicalize (modo não-Unicode) da especificação.
function canon(c) {
  const up = String.fromCharCode(c).toUpperCase();
  if (up.length !== 1) return c;
  const u = up.charCodeAt(0);
  return c >= 128 && u < 128 ? c : u;
}

// Classes de equivalência de Canonicalize, construídas sob demanda.
let eqMap = null;
function eqClass(cc) {
  if (eqMap === null) {
    eqMap = new Map();
    for (let c = 0; c < 0x10000; c++) {
      const k = canon(c);
      let arr = eqMap.get(k);
      if (arr === undefined) { arr = []; eqMap.set(k, arr); }
      arr.push(c);
    }
  }
  return eqMap.get(cc) || [cc];
}

function countCaptureGroups(src) {
  let n = 0;
  let inClass = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') { i++; continue; }
    if (inClass) { if (c === ']') inClass = false; continue; }
    if (c === '[') inClass = true;
    else if (c === '(' && src[i + 1] !== '?') n++;
  }
  return n;
}

function parse(src, total) {
  let pos = 0;
  let groups = 0;
  const fail = (msg) => {
    throw new SyntaxError(`Invalid regular expression: /${src}/: ${msg}`);
  };
  const eof = () => pos >= src.length;
  const lit = (code) => ({ type: 'char', code });

  function expectClose() {
    if (src[pos] !== ')') fail('Unterminated group');
    pos++;
  }

  function disjunction() {
    const alts = [alternative()];
    while (src[pos] === '|') {
      pos++;
      alts.push(alternative());
    }
    return alts.length === 1 ? alts[0] : { type: 'alt', alts };
  }

  function alternative() {
    const items = [];
    while (!eof() && src[pos] !== '|' && src[pos] !== ')') items.push(term());
    return { type: 'seq', items };
  }

  function term() {
    const before = groups;
    const c = src[pos];
    const c2 = src[pos + 1];
    if (c === '^') { pos++; return { type: 'bol' }; }
    if (c === '$') { pos++; return { type: 'eol' }; }
    if (c === '\\' && (c2 === 'b' || c2 === 'B')) {
      pos += 2;
      return { type: 'wordb', neg: c2 === 'B' };
    }
    let atom;
    if (c === '(' && c2 === '?' && (src[pos + 2] === '=' || src[pos + 2] === '!')) {
      const neg = src[pos + 2] === '!';
      pos += 3;
      const body = disjunction();
      expectClose();
      atom = { type: 'look', neg, body };
    } else {
      atom = atomNode();
    }
    const q = quantifier();
    if (q === null) return atom;
    return {
      type: 'rep', min: q.min, max: q.max, greedy: q.greedy,
      body: atom, pStart: before, pCount: groups - before,
    };
  }

  function atomNode() {
    const c = src[pos];
    switch (c) {
      case '*':
      case '+':
      case '?':
        fail('Nothing to repeat');
        break;
      case '{':
        if (bracedAt(pos) !== null) fail('Nothing to repeat');
        pos++;
        return lit(0x7b);
      case '.':
        pos++;
        return { type: 'any' };
      case '(': {
        if (src[pos + 1] === '?') {
          if (src[pos + 2] === ':') {
            pos += 3;
            const body = disjunction();
            expectClose();
            return body;
          }
          fail('Invalid group');
        }
        pos++;
        const index = ++groups;
        const body = disjunction();
        expectClose();
        return { type: 'group', index, body };
      }
      case '[':
        return charClass();
      case '\\':
        return atomEscape();
      default:
        pos++;
        return lit(c.charCodeAt(0));
    }
    return null;
  }

  function atomEscape() {
    pos++; // barra invertida
    if (eof()) fail('\\ at end of pattern');
    const c = src[pos];
    const p = escapePred(c);
    if (p !== null) {
      pos++;
      return { type: 'set', pred: p, negate: false };
    }
    if (c >= '1' && c <= '9') {
      let j = pos;
      while (isDigitCh(src[j])) j++;
      const n = Number(src.slice(pos, j));
      if (n > total) fail('Invalid escape: reference to a nonexistent group');
      pos = j;
      return { type: 'backref', n };
    }
    return lit(charEscape(false));
  }

  // pos aponta para o caractere depois da barra invertida. Devolve o código.
  function charEscape(inClass) {
    const c = src[pos];
    switch (c) {
      case 'f': pos++; return 0x0c;
      case 'n': pos++; return 0x0a;
      case 'r': pos++; return 0x0d;
      case 't': pos++; return 0x09;
      case 'v': pos++; return 0x0b;
      case 'c': {
        const l = src[pos + 1];
        if (isAlphaCh(l) || (inClass && (isDigitCh(l) || l === '_'))) {
          pos += 2;
          return l.charCodeAt(0) % 32;
        }
        return 0x5c; // '\' literal; o 'c' é lido depois
      }
      case 'x':
        if (isHexCh(src[pos + 1]) && isHexCh(src[pos + 2])) {
          const v = parseInt(src.slice(pos + 1, pos + 3), 16);
          pos += 3;
          return v;
        }
        pos++;
        return 0x78;
      case 'u':
        if (isHexCh(src[pos + 1]) && isHexCh(src[pos + 2]) && isHexCh(src[pos + 3]) && isHexCh(src[pos + 4])) {
          const v = parseInt(src.slice(pos + 1, pos + 5), 16);
          pos += 5;
          return v;
        }
        pos++;
        return 0x75;
      case '0':
        if (!isOctCh(src[pos + 1])) { pos++; return 0; }
        return legacyOctal();
      default:
        pos++;
        return c.charCodeAt(0); // escape de identidade
    }
  }

  function legacyOctal() {
    const maxLen = src[pos] <= '3' ? 3 : 2;
    let v = 0;
    let n = 0;
    while (n < maxLen && isOctCh(src[pos])) {
      v = v * 8 + (src.charCodeAt(pos) - 48);
      pos++;
      n++;
    }
    return v;
  }

  function classAtom() {
    if (src[pos] !== '\\') {
      const code = src.charCodeAt(pos);
      pos++;
      return { code };
    }
    pos++;
    if (eof()) fail('\\ at end of pattern');
    const c = src[pos];
    const p = escapePred(c);
    if (p !== null) { pos++; return { pred: p }; }
    if (c === 'b') { pos++; return { code: 8 }; }
    if (c === '-') { pos++; return { code: 45 }; }
    if (isDigitCh(c)) {
      if (c >= '8') { pos++; return { code: c.charCodeAt(0) }; }
      return { code: legacyOctal() };
    }
    return { code: charEscape(true) };
  }

  function addAtom(preds, a) {
    preds.push(a.pred !== undefined ? a.pred : eqPred(a.code));
  }

  function charClass() {
    pos++; // '['
    let negate = false;
    if (src[pos] === '^') { negate = true; pos++; }
    const preds = [];
    for (;;) {
      if (eof()) fail('Unterminated character class');
      if (src[pos] === ']') { pos++; break; }
      const a = classAtom();
      if (src[pos] === '-' && pos + 1 < src.length && src[pos + 1] !== ']') {
        pos++;
        const b = classAtom();
        if (a.code !== undefined && b.code !== undefined) {
          if (a.code > b.code) fail('Range out of order in character class');
          const lo = a.code;
          const hi = b.code;
          preds.push((c) => c >= lo && c <= hi);
        } else {
          addAtom(preds, a);
          preds.push(eqPred(45));
          addAtom(preds, b);
        }
      } else {
        addAtom(preds, a);
      }
    }
    return { type: 'set', pred: (c) => preds.some((p) => p(c)), negate };
  }

  // Devolve {min, max, end} se houver um quantificador {n}, {n,}, {n,m} em p; senão null.
  function bracedAt(p) {
    if (src[p] !== '{') return null;
    let j = p + 1;
    const ds = j;
    while (isDigitCh(src[j])) j++;
    if (j === ds) return null;
    const min = Number(src.slice(ds, j));
    let max = min;
    if (src[j] === ',') {
      j++;
      const ms = j;
      while (isDigitCh(src[j])) j++;
      max = j === ms ? Infinity : Number(src.slice(ms, j));
    }
    if (src[j] !== '}') return null;
    return { min, max, end: j + 1 };
  }

  function quantifier() {
    const c = src[pos];
    let q;
    if (c === '*') { pos++; q = { min: 0, max: Infinity }; }
    else if (c === '+') { pos++; q = { min: 1, max: Infinity }; }
    else if (c === '?') { pos++; q = { min: 0, max: 1 }; }
    else if (c === '{') {
      const b = bracedAt(pos);
      if (b === null) return null;
      pos = b.end;
      q = { min: b.min, max: b.max };
    } else {
      return null;
    }
    q.greedy = true;
    if (src[pos] === '?') { pos++; q.greedy = false; }
    if (q.min > q.max) fail('numbers out of order in {} quantifier');
    return q;
  }

  const ast = disjunction();
  if (!eof()) fail("Unmatched ')'");
  return { ast, groups };
}

function validateFlags(flags) {
  for (let i = 0; i < flags.length; i++) {
    const f = flags[i];
    if (!'ims'.includes(f) || flags.indexOf(f) !== i) {
      throw new SyntaxError(`Invalid flags: '${flags}'`);
    }
  }
}

export function compile(pattern, flags = '') {
  pattern = String(pattern);
  flags = String(flags);
  validateFlags(flags);
  const ic = flags.includes('i');
  const multiline = flags.includes('m');
  const dotAll = flags.includes('s');

  const total = countCaptureGroups(pattern);
  const { ast, groups: nGroups } = parse(pattern, total);

  // Estado da execução corrente. Capturas são mutadas e desfeitas ao
  // retroceder (cada nó restaura o que alterou quando a continuação falha).
  const S = { str: '', len: 0, caps: [] };

  const restoreCaps = (snap) => {
    for (let i = 0; i < snap.length; i++) S.caps[i] = snap[i];
  };

  const testSet = (pred, negate) => (code) => {
    const found = ic ? eqClass(canon(code)).some((x) => pred(x)) : pred(code);
    return found !== negate;
  };

  const build = (node) => {
    switch (node.type) {
      case 'seq': {
        const ms = node.items.map(build);
        if (ms.length === 0) return (pos, k) => k(pos);
        const run = (i, pos, k) => (i === ms.length ? k(pos) : ms[i](pos, (p) => run(i + 1, p, k)));
        return (pos, k) => run(0, pos, k);
      }
      case 'alt': {
        const ms = node.alts.map(build);
        return (pos, k) => {
          for (const m of ms) {
            const r = m(pos, k);
            if (r !== null) return r;
          }
          return null;
        };
      }
      case 'char': {
        const code = node.code;
        if (ic) {
          const cc = canon(code);
          return (pos, k) => (pos < S.len && canon(S.str.charCodeAt(pos)) === cc ? k(pos + 1) : null);
        }
        return (pos, k) => (pos < S.len && S.str.charCodeAt(pos) === code ? k(pos + 1) : null);
      }
      case 'any':
        return (pos, k) =>
          pos < S.len && (dotAll || !LINE_TERMINATORS.has(S.str.charCodeAt(pos))) ? k(pos + 1) : null;
      case 'set': {
        const test = testSet(node.pred, node.negate);
        return (pos, k) => (pos < S.len && test(S.str.charCodeAt(pos)) ? k(pos + 1) : null);
      }
      case 'bol':
        return (pos, k) =>
          pos === 0 || (multiline && LINE_TERMINATORS.has(S.str.charCodeAt(pos - 1))) ? k(pos) : null;
      case 'eol':
        return (pos, k) =>
          pos === S.len || (multiline && LINE_TERMINATORS.has(S.str.charCodeAt(pos))) ? k(pos) : null;
      case 'wordb': {
        const neg = node.neg;
        return (pos, k) => {
          const a = pos > 0 && isWordCode(S.str.charCodeAt(pos - 1));
          const b = pos < S.len && isWordCode(S.str.charCodeAt(pos));
          return (a !== b) !== neg ? k(pos) : null;
        };
      }
      case 'group': {
        const m = build(node.body);
        const i2 = 2 * node.index;
        const i3 = i2 + 1;
        return (pos, k) =>
          m(pos, (y) => {
            const caps = S.caps;
            const os = caps[i2];
            const oe = caps[i3];
            caps[i2] = pos;
            caps[i3] = y;
            const r = k(y);
            if (r === null) { caps[i2] = os; caps[i3] = oe; }
            return r;
          });
      }
      case 'backref': {
        const i2 = 2 * node.n;
        const i3 = i2 + 1;
        return (pos, k) => {
          const s = S.caps[i2];
          const e = S.caps[i3];
          if (s < 0 || e < 0) return k(pos);
          const L = e - s;
          if (pos + L > S.len) return null;
          for (let j = 0; j < L; j++) {
            const x = S.str.charCodeAt(s + j);
            const y = S.str.charCodeAt(pos + j);
            if (x !== y && !(ic && canon(x) === canon(y))) return null;
          }
          return k(pos + L);
        };
      }
      case 'look': {
        const m = build(node.body);
        const neg = node.neg;
        const accept = () => true;
        return (pos, k) => {
          const snap = S.caps.slice();
          if (neg) {
            const ok = m(pos, accept) !== null;
            restoreCaps(snap);
            return ok ? null : k(pos);
          }
          if (m(pos, accept) === null) return null;
          const r = k(pos);
          if (r === null) restoreCaps(snap);
          return r;
        };
      }
      case 'rep': {
        const m = build(node.body);
        const { min, max, greedy } = node;
        // Capturas dos grupos internos ao quantificador (zeradas a cada iteração).
        const lo = 2 * (node.pStart + 1);
        const hi = 2 * (node.pStart + node.pCount + 1);
        const step = (mn, mx, pos, k) => {
          if (mx === 0) return k(pos);
          const d = (y) => (mn === 0 && y === pos ? null : step(mn === 0 ? 0 : mn - 1, mx - 1, y, k));
          const tryBody = () => {
            const sv = S.caps.slice(lo, hi);
            for (let i = lo; i < hi; i++) S.caps[i] = -1;
            const r = m(pos, d);
            if (r === null) for (let i = lo; i < hi; i++) S.caps[i] = sv[i - lo];
            return r;
          };
          if (mn !== 0) return tryBody();
          if (!greedy) {
            const r = k(pos);
            return r !== null ? r : tryBody();
          }
          const r = tryBody();
          return r !== null ? r : k(pos);
        };
        return (pos, k) => step(min, max, pos, k);
      }
      default:
        throw new Error(`nó desconhecido: ${node.type}`);
    }
  };

  const top = build(ast);

  return {
    source: pattern,
    flags,
    exec(str, start = 0) {
      const s = String(str);
      S.str = s;
      S.len = s.length;
      let from = Math.trunc(Number(start)) || 0;
      if (from < 0) from = 0;
      for (let i = from; i <= S.len; i++) {
        S.caps = new Array(2 * (nGroups + 1)).fill(-1);
        let end = -1;
        const r = top(i, (y) => { end = y; return true; });
        if (r !== null) {
          const captures = [s.slice(i, end)];
          for (let g = 1; g <= nGroups; g++) {
            const a = S.caps[2 * g];
            const b = S.caps[2 * g + 1];
            captures.push(a < 0 ? undefined : s.slice(a, b));
          }
          return { index: i, end, captures };
        }
      }
      return null;
    },
  };
}
