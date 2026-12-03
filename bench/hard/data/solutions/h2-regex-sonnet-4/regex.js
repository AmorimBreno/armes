const LT = '\n\r\u2028\u2029';
const WS = ' \t\n\v\f\r\u00a0\u1680\u2028\u2029\u202f\u205f\u3000\ufeff';
const isWs = (c) => WS.includes(c) || (c >= '\u2000' && c <= '\u200a');
const isDigit = (c) => c >= '0' && c <= '9';
const isWord = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || isDigit(c) || c === '_';
const isHex = (c) => c !== undefined && c.length === 1 && ((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F'));
const canon = (c) => {
  const u = c.toUpperCase();
  if (u.length !== 1) return c;
  if (c.charCodeAt(0) >= 128 && u.charCodeAt(0) < 128) return c;
  return u;
};
const fail = (m) => { throw new SyntaxError('Invalid regular expression: ' + m); };

export function compile(pattern, flags = '') {
  pattern = String(pattern);
  const seen = new Set();
  for (const f of flags) {
    if (!'ims'.includes(f) || seen.has(f)) fail('flags ' + flags);
    seen.add(f);
  }
  const ic = seen.has('i'), ml = seen.has('m'), dotAll = seen.has('s');
  const P = pattern;
  let pos = 0;

  // pre-scan group count
  let total = 0;
  for (let i = 0, inCls = false; i < P.length; i++) {
    const c = P[i];
    if (c === '\\') i++;
    else if (inCls) { if (c === ']') inCls = false; }
    else if (c === '[') inCls = true;
    else if (c === '(' && !(P[i + 1] === '?')) total++;
  }

  let S = '', caps = [];
  let ngroups = 0;

  const eq = ic ? (a, b) => a === b || canon(a) === canon(b) : (a, b) => a === b;

  function parseDisjunction() {
    const alts = [parseAlternative()];
    while (P[pos] === '|') { pos++; alts.push(parseAlternative()); }
    if (alts.length === 1) return alts[0];
    return (i, k) => { for (const a of alts) if (a(i, k)) return true; return false; };
  }
  function parseAlternative() {
    const terms = [];
    while (pos < P.length && P[pos] !== '|' && P[pos] !== ')') terms.push(parseTerm());
    return terms.reduceRight((next, t) => (i, k) => t(i, (j) => next(j, k)), (i, k) => k(i));
  }
  function readInt() {
    let s = pos;
    while (pos < P.length && isDigit(P[pos])) pos++;
    return s === pos ? null : Number(P.slice(s, pos));
  }
  function tryBraces() {
    // at '{'; returns [min,max] and advances, or null
    const save = pos;
    pos++;
    const a = readInt();
    if (a !== null) {
      let b = a;
      if (P[pos] === ',') { pos++; b = readInt(); if (b === null) b = Infinity; }
      if (P[pos] === '}') {
        pos++;
        if (b < a) fail('numbers out of order in {} quantifier');
        return [a, b];
      }
    }
    pos = save;
    return null;
  }
  function parseTerm() {
    const c = P[pos];
    const g0 = ngroups;
    let atom, quantifiable = true;
    if (c === '^') {
      pos++; quantifiable = false;
      atom = (i, k) => (i === 0 || (ml && LT.includes(S[i - 1]))) && k(i);
    } else if (c === '$') {
      pos++; quantifiable = false;
      atom = (i, k) => (i === S.length || (ml && LT.includes(S[i]))) && k(i);
    } else if (c === '(') {
      pos++;
      if (P[pos] === '?') {
        const t = P[pos + 1];
        if (t === ':') { pos += 2; const d = parseDisjunction(); close(); atom = d; }
        else if (t === '=' || t === '!') {
          pos += 2;
          const d = parseDisjunction(); close();
          if (t === '=') {
            atom = (i, k) => {
              const saved = caps.slice();
              if (d(i, () => true)) { if (k(i)) return true; }
              caps = restore(saved);
              return false;
            };
          } else {
            atom = (i, k) => {
              const saved = caps.slice();
              const r = d(i, () => true);
              caps = restore(saved);
              return !r && k(i);
            };
          }
        } else fail('invalid group');
      } else {
        const n = ++ngroups;
        const d = parseDisjunction(); close();
        atom = (i, k) => d(i, (j) => {
          const old = caps[n];
          caps[n] = [i, j];
          if (k(j)) return true;
          caps[n] = old;
          return false;
        });
      }
    } else if (c === '[') {
      atom = parseClass();
    } else if (c === '.') {
      pos++;
      atom = (i, k) => i < S.length && (dotAll || !LT.includes(S[i])) && k(i + 1);
    } else if (c === '\\') {
      atom = parseAtomEscape();
      if (atom.anchor) quantifiable = false;
    } else if (c === '*' || c === '+' || c === '?') {
      fail('nothing to repeat');
    } else if (c === '{') {
      const save = pos;
      if (tryBraces()) fail('nothing to repeat');
      pos = save + 1;
      atom = charMatcher('{');
    } else {
      pos++;
      atom = charMatcher(c);
    }
    // quantifier
    let min, max, q = P[pos];
    if (q === '*') { min = 0; max = Infinity; pos++; }
    else if (q === '+') { min = 1; max = Infinity; pos++; }
    else if (q === '?') { min = 0; max = 1; pos++; }
    else if (q === '{') {
      const r = tryBraces();
      if (!r) return atom;
      [min, max] = r;
    } else return atom;
    if (!quantifiable) fail('nothing to repeat');
    let greedy = true;
    if (P[pos] === '?') { greedy = false; pos++; }
    return makeRepeat(atom, min, max, greedy, g0 + 1, ngroups);
  }
  function restore(saved) { return saved; }
  function close() { if (P[pos] !== ')') fail('unterminated group'); pos++; }

  function makeRepeat(m, min0, max0, greedy, gLo, gHi) {
    const rep = (i, k, min, max) => {
      if (max === 0) return k(i);
      const iter = () => {
        const saved = [];
        for (let g = gLo; g <= gHi; g++) { saved[g] = caps[g]; caps[g] = undefined; }
        const r = m(i, (j) => {
          if (min === 0 && j === i) return false;
          return rep(j, k, min > 0 ? min - 1 : 0, max - 1);
        });
        if (!r) for (let g = gLo; g <= gHi; g++) caps[g] = saved[g];
        return r;
      };
      if (min > 0) return iter();
      return greedy ? (iter() || k(i)) : (k(i) || iter());
    };
    return (i, k) => rep(i, k, min0, max0);
  }

  function charMatcher(ch) {
    return (i, k) => i < S.length && eq(S[i], ch) && k(i + 1);
  }
  function predMatcher(p) {
    return (i, k) => i < S.length && p(S[i]) && k(i + 1);
  }
  const clsPred = {
    d: isDigit, D: (c) => !isDigit(c), w: isWord, W: (c) => !isWord(c),
    s: isWs, S: (c) => !isWs(c),
  };

  // returns a char string for simple char escapes (after the backslash consumed char e)
  function charEscape(inClass) {
    const e = P[pos++];
    switch (e) {
      case 'n': return '\n';
      case 't': return '\t';
      case 'r': return '\r';
      case 'f': return '\f';
      case 'v': return '\v';
      case '0':
        if (!isDigit(P[pos])) return '\0';
        // legacy octal
        { let v = 0, n = 0; pos--; while (n < 3 && P[pos] >= '0' && P[pos] <= '7' && v * 8 + Number(P[pos]) <= 255) { v = v * 8 + Number(P[pos]); pos++; n++; } return String.fromCharCode(v); }
      case 'x':
        if (isHex(P[pos]) && isHex(P[pos + 1])) { const v = parseInt(P.slice(pos, pos + 2), 16); pos += 2; return String.fromCharCode(v); }
        return 'x';
      case 'u':
        if (isHex(P[pos]) && isHex(P[pos + 1]) && isHex(P[pos + 2]) && isHex(P[pos + 3])) { const v = parseInt(P.slice(pos, pos + 4), 16); pos += 4; return String.fromCharCode(v); }
        return 'u';
      case 'c':
        if (P[pos] !== undefined && /* letter */ ((P[pos] >= 'a' && P[pos] <= 'z') || (P[pos] >= 'A' && P[pos] <= 'Z'))) { const v = P.charCodeAt(pos) % 32; pos++; return String.fromCharCode(v); }
        pos--; return '\\';
      case undefined: fail('\\ at end of pattern'); break;
      default:
        if (inClass && e >= '1' && e <= '7') {
          pos--; let v = 0, n = 0;
          while (n < 3 && P[pos] >= '0' && P[pos] <= '7' && v * 8 + Number(P[pos]) <= 255) { v = v * 8 + Number(P[pos]); pos++; n++; }
          return String.fromCharCode(v);
        }
        return e;
    }
  }

  function parseAtomEscape() {
    pos++; // backslash
    const e = P[pos];
    if (e === undefined) fail('\\ at end of pattern');
    if (e === 'b' || e === 'B') {
      pos++;
      const want = e === 'b';
      const f = (i, k) => {
        const a = i > 0 && isWord(S[i - 1]), b = i < S.length && isWord(S[i]);
        return ((a !== b) === want) && k(i);
      };
      f.anchor = true;
      return f;
    }
    if (clsPred[e]) { pos++; return predMatcher(clsPred[e]); }
    if (e >= '1' && e <= '9') {
      const save = pos;
      const n = readInt();
      if (n <= total) {
        return (i, k) => {
          const c = caps[n];
          if (!c) return k(i);
          const len = c[1] - c[0];
          if (i + len > S.length) return false;
          for (let x = 0; x < len; x++) if (!eq(S[c[0] + x], S[i + x])) return false;
          return k(i + len);
        };
      }
      if (n < 10) fail('invalid backreference');
      pos = save;
      if (e >= '8') { pos++; return charMatcher(e); }
      return charMatcher(charEscape(true));
    }
    return charMatcher(charEscape(false));
  }

  function parseClass() {
    pos++; // [
    let neg = false;
    if (P[pos] === '^') { neg = true; pos++; }
    const items = []; // predicates
    const classAtom = () => {
      // returns {ch} or {pred}
      const c = P[pos++];
      if (c === '\\') {
        const e = P[pos];
        if (e === undefined) fail('\\ at end of pattern');
        if (clsPred[e]) { pos++; return { pred: clsPred[e] }; }
        if (e === 'b') { pos++; return { ch: '\b' }; }
        if (e === '-') { pos++; return { ch: '-' }; }
        return { ch: charEscape(true) };
      }
      return { ch: c };
    };
    for (;;) {
      if (pos >= P.length) fail('unterminated character class');
      if (P[pos] === ']') { pos++; break; }
      const a = classAtom();
      if (P[pos] === '-' && pos + 1 < P.length && P[pos + 1] !== ']') {
        pos++;
        const b = classAtom();
        if (a.pred || b.pred) {
          items.push(a.pred || ((c) => c === a.ch));
          items.push((c) => c === '-');
          items.push(b.pred || ((c) => c === b.ch));
        } else {
          if (a.ch > b.ch) fail('range out of order in character class');
          const lo = a.ch, hi = b.ch;
          items.push((c) => c >= lo && c <= hi);
        }
      } else if (a.pred) items.push(a.pred);
      else { const ch = a.ch; items.push((c) => c === ch); }
    }
    const test = (c) => items.some((p) => p(c));
    const has = ic
      ? (c) => test(c) || test(c.toUpperCase().length === 1 ? c.toUpperCase() : c) || test(c.toLowerCase().length === 1 ? c.toLowerCase() : c)
      : test;
    return predMatcher(neg ? (c) => !has(c) : has);
  }

  const root = parseDisjunction();
  if (pos < P.length) fail(P[pos] === ')' ? 'unmatched )' : 'unexpected');
  if (ngroups !== total) fail('group count');

  return {
    exec(str, start = 0) {
      S = String(str);
      for (let s = start; s <= S.length; s++) {
        caps = [];
        let end = -1;
        if (root(s, (j) => { end = j; return true; })) {
          const out = [S.slice(s, end)];
          for (let g = 1; g <= ngroups; g++) out.push(caps[g] ? S.slice(caps[g][0], caps[g][1]) : undefined);
          return { index: s, end, captures: out };
        }
      }
      return null;
    },
  };
}
