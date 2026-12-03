const LT = new Set([0x0a, 0x0d, 0x2028, 0x2029]);
const isDigit = (c) => c >= 48 && c <= 57;
const isWord = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const WS = new Set([9, 10, 11, 12, 13, 32, 0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff]);
const isSpace = (c) => WS.has(c) || (c >= 0x2000 && c <= 0x200a);
const SETS = {
  d: isDigit, D: (c) => !isDigit(c), w: isWord, W: (c) => !isWord(c),
  s: isSpace, S: (c) => !isSpace(c),
};
const err = (m) => { throw new SyntaxError('Invalid regular expression: ' + m); };

function canon(ch) {
  const u = ch.toUpperCase();
  if (u.length !== 1) return ch;
  if (ch.charCodeAt(0) >= 128 && u.charCodeAt(0) < 128) return ch;
  return u;
}

function parse(src) {
  let pos = 0;
  let groups = 0;
  const maxRef = { n: 0 };
  // total groups pre-count
  let total = 0;
  {
    let inC = false;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (c === '\\') i++;
      else if (inC) { if (c === ']') inC = false; }
      else if (c === '[') inC = true;
      else if (c === '(' && src[i + 1] !== '?') total++;
    }
  }
  const peek = () => src[pos];

  function parseDisj() {
    const alts = [parseAlt()];
    while (peek() === '|') { pos++; alts.push(parseAlt()); }
    return alts.length === 1 ? alts[0] : { t: 'alt', alts };
  }
  function parseAlt() {
    const items = [];
    while (pos < src.length && peek() !== '|' && peek() !== ')') {
      const g0 = groups;
      let atom = parseTerm();
      // quantifier
      const q = parseQuant();
      if (q) {
        if (atom.t === 'bol' || atom.t === 'eol' || atom.t === 'wb' || atom.t === 'nwb' || (atom.t === 'look' && false)) err('nothing to repeat');
        atom = { t: 'rep', node: atom, min: q.min, max: q.max, greedy: q.greedy, g0: g0 + 1, g1: groups };
      }
      items.push(atom);
    }
    return { t: 'seq', items };
  }
  function parseQuant() {
    const c = peek();
    let min, max;
    if (c === '*') { min = 0; max = Infinity; pos++; }
    else if (c === '+') { min = 1; max = Infinity; pos++; }
    else if (c === '?') { min = 0; max = 1; pos++; }
    else if (c === '{') {
      let p = pos + 1, a = '';
      while (isDigit(src.charCodeAt(p))) a += src[p++];
      if (!a) return null;
      let b = a;
      if (src[p] === ',') {
        p++; b = '';
        while (isDigit(src.charCodeAt(p))) b += src[p++];
        if (src[p] !== '}') return null;
        max = b === '' ? Infinity : Number(b);
      } else { if (src[p] !== '}') return null; max = Number(a); }
      min = Number(a);
      pos = p + 1;
      if (min > max) err('numbers out of order in {} quantifier');
    } else return null;
    let greedy = true;
    if (peek() === '?') { greedy = false; pos++; }
    return { min, max, greedy };
  }
  function parseTerm() {
    const c = src[pos];
    if (c === '*' || c === '+' || c === '?') err('nothing to repeat');
    if (c === '{') {
      const save = pos;
      if (parseQuant()) err('nothing to repeat');
      pos = save + 1;
      return { t: 'char', c: '{' };
    }
    pos++;
    switch (c) {
      case '^': return { t: 'bol' };
      case '$': return { t: 'eol' };
      case '.': return { t: 'any' };
      case '(': {
        if (src[pos] === '?') {
          const k = src[pos + 1];
          if (k === ':') { pos += 2; const n = parseDisj(); close(); return n; }
          if (k === '=' || k === '!') {
            pos += 2; const n = parseDisj(); close();
            return { t: 'look', node: n, neg: k === '!' };
          }
          err('invalid group');
        }
        const idx = ++groups;
        const n = parseDisj(); close();
        return { t: 'group', n: idx, node: n };
      }
      case ')': err('unmatched )'); break;
      case '[': return parseClass();
      case '\\': return parseAtomEscape();
    }
    return { t: 'char', c };
  }
  function close() { if (src[pos] !== ')') err('unterminated group'); pos++; }

  function parseAtomEscape() {
    if (pos >= src.length) err('\\ at end of pattern');
    const c = src[pos];
    if (c === 'b') { pos++; return { t: 'wb' }; }
    if (c === 'B') { pos++; return { t: 'nwb' }; }
    if (c >= '1' && c <= '9') {
      let p = pos, d = '';
      while (isDigit(src.charCodeAt(p))) d += src[p++];
      const n = Number(d);
      if (n <= total) { pos = p; return { t: 'backref', n }; }
      err('invalid escape / reference');
    }
    const r = parseEscapeCommon(false);
    return r.set ? { t: 'class', test: r.set, neg: false, set: true } : { t: 'char', c: r.c };
  }
  // returns {c} or {set}
  function parseEscapeCommon(inClass) {
    const c = src[pos++];
    if (SETS[c]) return { set: SETS[c] };
    switch (c) {
      case 'n': return { c: '\n' };
      case 't': return { c: '\t' };
      case 'r': return { c: '\r' };
      case 'f': return { c: '\f' };
      case 'v': return { c: '\v' };
      case 'b': if (inClass) return { c: '\b' }; break;
      case 'x': {
        const h = src.slice(pos, pos + 2);
        if (h.length === 2 && isHex(h)) { pos += 2; return { c: String.fromCharCode(parseInt(h, 16)) }; }
        return { c: 'x' };
      }
      case 'u': {
        const h = src.slice(pos, pos + 4);
        if (h.length === 4 && isHex(h)) { pos += 4; return { c: String.fromCharCode(parseInt(h, 16)) }; }
        return { c: 'u' };
      }
      case 'c': {
        const l = src[pos];
        if (l !== undefined && ((l >= 'a' && l <= 'z') || (l >= 'A' && l <= 'Z'))) {
          pos++; return { c: String.fromCharCode(l.charCodeAt(0) % 32) };
        }
        pos--; return { c: '\\' };
      }
    }
    if (c >= '0' && c <= '7') {
      // legacy octal
      let v = c.charCodeAt(0) - 48;
      let n = 1;
      while (n < 3 && src[pos] >= '0' && src[pos] <= '7' && v * 8 + (src.charCodeAt(pos) - 48) <= 255) {
        v = v * 8 + (src.charCodeAt(pos) - 48); pos++; n++;
      }
      return { c: String.fromCharCode(v) };
    }
    return { c };
  }
  function isHex(h) { for (const ch of h) if (!((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F'))) return false; return true; }

  function parseClass() {
    let neg = false;
    if (peek() === '^') { neg = true; pos++; }
    const ranges = []; // [lo,hi] code units
    const sets = [];
    const classAtom = () => {
      if (pos >= src.length) err('unterminated character class');
      const c = src[pos++];
      if (c === '\\') {
        if (pos >= src.length) err('\\ at end of pattern');
        return parseEscapeCommon(true);
      }
      return { c };
    };
    for (;;) {
      if (pos >= src.length) err('unterminated character class');
      if (peek() === ']') { pos++; break; }
      const a = classAtom();
      if (peek() === '-' && src[pos + 1] !== ']' && pos + 1 < src.length) {
        pos++;
        const b = classAtom();
        if (a.set || b.set) {
          if (a.set) sets.push(a.set); else ranges.push([a.c.charCodeAt(0), a.c.charCodeAt(0)]);
          ranges.push([45, 45]);
          if (b.set) sets.push(b.set); else ranges.push([b.c.charCodeAt(0), b.c.charCodeAt(0)]);
        } else {
          const lo = a.c.charCodeAt(0), hi = b.c.charCodeAt(0);
          if (lo > hi) err('range out of order in character class');
          ranges.push([lo, hi]);
        }
      } else if (a.set) sets.push(a.set);
      else ranges.push([a.c.charCodeAt(0), a.c.charCodeAt(0)]);
    }
    const test = (code) => {
      for (const [lo, hi] of ranges) if (code >= lo && code <= hi) return true;
      for (const s of sets) if (s(code)) return true;
      return false;
    };
    return { t: 'class', test, neg };
  }

  const ast = parseDisj();
  if (pos < src.length) err('unmatched )');
  return { ast, groups };
}

export function compile(pattern, flags = '') {
  pattern = String(pattern);
  flags = String(flags);
  const seen = new Set();
  for (const f of flags) {
    if (!'ims'.includes(f) || seen.has(f)) throw new SyntaxError('Invalid flags: ' + flags);
    seen.add(f);
  }
  const ic = seen.has('i'), ml = seen.has('m'), dotAll = seen.has('s');
  const { ast, groups } = parse(pattern);

  let S = '';
  let caps = [];

  const isWordAt = (i) => i >= 0 && i < S.length && isWord(S.charCodeAt(i));

  // single-char matcher: returns fn(code)->bool or null
  function single(n) {
    switch (n.t) {
      case 'char': {
        if (ic) { const cc = canon(n.c); return (code) => canon(String.fromCharCode(code)) === cc; }
        const cd = n.c.charCodeAt(0); return (code) => code === cd;
      }
      case 'any': return dotAll ? () => true : (code) => !LT.has(code);
      case 'class': {
        const { test, neg } = n;
        if (!ic) return neg ? (code) => !test(code) : test;
        const t = (code) => {
          if (test(code)) return true;
          const ch = String.fromCharCode(code);
          const l = ch.toLowerCase(), u = ch.toUpperCase();
          const cc = canon(ch);
          if (l.length === 1 && canon(l) === cc && test(l.charCodeAt(0))) return true;
          if (u.length === 1 && canon(u) === cc && test(u.charCodeAt(0))) return true;
          return false;
        };
        return neg ? (code) => !t(code) : t;
      }
    }
    return null;
  }

  function build(n) {
    const sg = single(n);
    if (sg) return (i, k) => i < S.length && sg(S.charCodeAt(i)) && k(i + 1);
    switch (n.t) {
      case 'seq': {
        const ms = n.items.map(build);
        if (ms.length === 0) return (i, k) => k(i);
        return ms.reduceRight((next, m) => (i, k) => m(i, (j) => next(j, k)));
      }
      case 'alt': {
        const ms = n.alts.map(build);
        return (i, k) => { for (const m of ms) if (m(i, k)) return true; return false; };
      }
      case 'group': {
        const m = build(n.node), a = 2 * n.n, b = a + 1;
        return (i, k) => m(i, (j) => {
          const os = caps[a], oe = caps[b];
          caps[a] = i; caps[b] = j;
          if (k(j)) return true;
          caps[a] = os; caps[b] = oe;
          return false;
        });
      }
      case 'bol': return (i, k) => (i === 0 || (ml && LT.has(S.charCodeAt(i - 1)))) && k(i);
      case 'eol': return (i, k) => (i === S.length || (ml && LT.has(S.charCodeAt(i)))) && k(i);
      case 'wb': return (i, k) => isWordAt(i - 1) !== isWordAt(i) && k(i);
      case 'nwb': return (i, k) => isWordAt(i - 1) === isWordAt(i) && k(i);
      case 'backref': {
        const a = 2 * n.n;
        return (i, k) => {
          const s = caps[a], e = caps[a + 1];
          if (s === undefined || e === undefined) return k(i);
          const len = e - s;
          if (i + len > S.length) return false;
          for (let x = 0; x < len; x++) {
            const p = S[s + x], q = S[i + x];
            if (p !== q && !(ic && canon(p) === canon(q))) return false;
          }
          return k(i + len);
        };
      }
      case 'look': {
        const m = build(n.node);
        if (n.neg) return (i, k) => {
          const snap = caps.slice();
          const r = m(i, () => true);
          caps = snap;
          return !r && k(i);
        };
        return (i, k) => {
          const snap = caps.slice();
          if (!m(i, () => true)) { caps = snap; return false; }
          if (k(i)) return true;
          caps = snap;
          return false;
        };
      }
      case 'rep': {
        const { min, max, greedy } = n;
        const sg1 = single(n.node);
        if (sg1) {
          return (i, k) => {
            if (greedy) {
              let c = 0;
              while (c < max && i + c < S.length && sg1(S.charCodeAt(i + c))) c++;
              if (c < min) return false;
              for (; c >= min; c--) if (k(i + c)) return true;
              return false;
            }
            let c = 0;
            while (c < min) { if (!(i + c < S.length && sg1(S.charCodeAt(i + c)))) return false; c++; }
            for (;;) {
              if (k(i + c)) return true;
              if (c < max && i + c < S.length && sg1(S.charCodeAt(i + c))) c++; else return false;
            }
          };
        }
        const m = build(n.node);
        const g0 = n.g0, g1 = n.g1;
        const iter = (i, count, k) => {
          const tryIter = () => {
            if (count >= max) return false;
            const saved = g1 >= g0 ? caps.slice(2 * g0, 2 * g1 + 2) : null;
            if (saved) for (let x = 2 * g0; x < 2 * g1 + 2; x++) caps[x] = undefined;
            const r = m(i, (j) => {
              if (j === i && count >= min) return false;
              return iter(j, count + 1, k);
            });
            if (!r && saved) for (let x = 0; x < saved.length; x++) caps[2 * g0 + x] = saved[x];
            return r;
          };
          if (greedy) {
            if (tryIter()) return true;
            return count >= min && k(i);
          }
          if (count >= min && k(i)) return true;
          return tryIter();
        };
        return (i, k) => iter(i, 0, k);
      }
    }
    throw new Error('nó desconhecido ' + n.t);
  }

  const matcher = build(ast);
  return {
    exec(str, start = 0) {
      S = String(str);
      for (let s = start; s <= S.length; s++) {
        caps = new Array(2 * (groups + 1)).fill(undefined);
        let e = -1;
        if (matcher(s, (j) => { e = j; return true; })) {
          const captures = [S.slice(s, e)];
          for (let g = 1; g <= groups; g++) {
            captures.push(caps[2 * g] === undefined ? undefined : S.slice(caps[2 * g], caps[2 * g + 1]));
          }
          return { index: s, end: e, captures };
        }
      }
      return null;
    },
  };
}
