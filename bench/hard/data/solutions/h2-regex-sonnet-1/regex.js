const isLT = (c) => c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
const isDigit = (c) => c >= 48 && c <= 57;
const isWord = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isSpace = (c) =>
  (c >= 9 && c <= 13) || c === 32 || c === 160 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a) ||
  c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff;
const err = (m) => new SyntaxError('Invalid regular expression: ' + m);

function canon(c) {
  if (c < 128) return c >= 97 && c <= 122 ? c - 32 : c;
  const u = String.fromCharCode(c).toUpperCase();
  if (u.length !== 1) return c;
  const r = u.charCodeAt(0);
  return r < 128 ? c : r;
}

function countGroups(p) {
  let n = 0, inC = false;
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === '\\') i++;
    else if (inC) { if (ch === ']') inC = false; }
    else if (ch === '[') inC = true;
    else if (ch === '(' && p[i + 1] !== '?') n++;
  }
  return n;
}

function parse(p, flags) {
  const total = countGroups(p);
  let pos = 0, ngroups = 0;
  const peek = () => p[pos];

  function isHex(s) { if (!s.length) return false; for (const ch of s) if (!((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F'))) return false; return true; }

  function parseDisj() {
    const alts = [parseAlt()];
    while (peek() === '|') { pos++; alts.push(parseAlt()); }
    return alts.length === 1 ? alts[0] : { t: 'alt', alts };
  }
  function parseAlt() {
    const items = [];
    while (pos < p.length && peek() !== '|' && peek() !== ')') items.push(parseTerm());
    return { t: 'seq', items };
  }
  // try parse {n}, {n,}, {n,m} at pos; returns null if not a quantifier
  function tryBrace() {
    let q = pos + 1;
    let a = '';
    while (q < p.length && isDigit(p.charCodeAt(q))) a += p[q++];
    if (!a) return null;
    let min = Number(a), max = min;
    if (p[q] === ',') {
      q++;
      let b = '';
      while (q < p.length && isDigit(p.charCodeAt(q))) b += p[q++];
      max = b ? Number(b) : Infinity;
    }
    if (p[q] !== '}') return null;
    return { min, max, next: q + 1 };
  }
  function parseTerm() {
    const ch = peek();
    let node, quantifiable = true;
    const gStart = ngroups;
    if (ch === '^') { pos++; node = { t: 'bol' }; quantifiable = false; }
    else if (ch === '$') { pos++; node = { t: 'eol' }; quantifiable = false; }
    else if (ch === '(') {
      pos++;
      if (p[pos] === '?') {
        const k = p[pos + 1];
        if (k === ':') { pos += 2; node = { t: 'ncg', body: parseDisj() }; }
        else if (k === '=' || k === '!') { pos += 2; node = { t: 'look', neg: k === '!', body: parseDisj() }; }
        else throw err('Invalid group');
      } else {
        const idx = ++ngroups;
        node = { t: 'group', idx, body: parseDisj() };
      }
      if (peek() !== ')') throw err('Unterminated group');
      pos++;
    } else if (ch === ')') throw err('Unmatched )');
    else if (ch === '*' || ch === '+' || ch === '?') throw err('Nothing to repeat');
    else if (ch === '{') {
      if (tryBrace()) throw err('Nothing to repeat');
      pos++; node = { t: 'char', c: 123 };
    } else if (ch === '.') { pos++; node = { t: 'dot' }; }
    else if (ch === '[') node = parseClass();
    else if (ch === '\\') {
      const r = parseEscape(false);
      node = r;
      if (r.t === 'wordb') quantifiable = false;
    } else { pos++; node = { t: 'char', c: ch.charCodeAt(0) }; }

    // quantifier
    let min, max;
    const q = peek();
    if (q === '*') { min = 0; max = Infinity; pos++; }
    else if (q === '+') { min = 1; max = Infinity; pos++; }
    else if (q === '?') { min = 0; max = 1; pos++; }
    else if (q === '{') {
      const b = tryBrace();
      if (!b) return node;
      min = b.min; max = b.max; pos = b.next;
      if (max < min) throw err('numbers out of order in {} quantifier');
    } else return node;
    if (!quantifiable) throw err('Nothing to repeat');
    let greedy = true;
    if (peek() === '?') { greedy = false; pos++; }
    return { t: 'rep', min, max, greedy, body: node, lo: gStart + 1, hi: ngroups + 1 };
  }
  function parseEscape(inClass) {
    pos++; // backslash
    if (pos >= p.length) throw err('\\ at end of pattern');
    const ch = p[pos++];
    const c = ch.charCodeAt(0);
    switch (ch) {
      case 'd': return { t: 'cls', f: isDigit };
      case 'D': return { t: 'cls', f: (x) => !isDigit(x) };
      case 'w': return { t: 'cls', f: isWord };
      case 'W': return { t: 'cls', f: (x) => !isWord(x) };
      case 's': return { t: 'cls', f: isSpace };
      case 'S': return { t: 'cls', f: (x) => !isSpace(x) };
      case 'n': return { t: 'char', c: 10 };
      case 't': return { t: 'char', c: 9 };
      case 'r': return { t: 'char', c: 13 };
      case 'f': return { t: 'char', c: 12 };
      case 'v': return { t: 'char', c: 11 };
      case 'x': {
        const h = p.slice(pos, pos + 2);
        if (h.length === 2 && isHex(h)) { pos += 2; return { t: 'char', c: parseInt(h, 16) }; }
        return { t: 'char', c: 120 };
      }
      case 'u': {
        const h = p.slice(pos, pos + 4);
        if (h.length === 4 && isHex(h)) { pos += 4; return { t: 'char', c: parseInt(h, 16) }; }
        return { t: 'char', c: 117 };
      }
      case 'c': {
        const l = p[pos];
        if (l !== undefined && ((l >= 'a' && l <= 'z') || (l >= 'A' && l <= 'Z'))) { pos++; return { t: 'char', c: l.charCodeAt(0) % 32 }; }
        pos--; return { t: 'char', c: 92 };
      }
      case 'b': return inClass ? { t: 'char', c: 8 } : { t: 'wordb', neg: false };
      case 'B': if (!inClass) return { t: 'wordb', neg: true }; return { t: 'char', c: 66 };
    }
    if (ch === '0' || (inClass && c >= 49 && c <= 55) ) {
      // legacy octal
      if (ch === '0' && !(isDigit(p.charCodeAt(pos)))) return { t: 'char', c: 0 };
      pos--;
      return { t: 'char', c: octal() };
    }
    if (c >= 49 && c <= 57 && !inClass) {
      let s = ch;
      let q = pos;
      while (q < p.length && isDigit(p.charCodeAt(q))) s += p[q++];
      const n = Number(s);
      if (n <= total) { pos = q; return { t: 'backref', n }; }
      if (s.length === 1 || c >= 56) throw err('Invalid escape / backreference');
      pos--;
      return { t: 'char', c: octal() };
    }
    if (c >= 49 && c <= 57) { // in class, 8/9
      return { t: 'char', c };
    }
    return { t: 'char', c };
  }
  function octal() {
    let v = 0, n = 0;
    const max = p.charCodeAt(pos) <= 51 ? 3 : 2;
    while (n < max && p[pos] >= '0' && p[pos] <= '7') { v = v * 8 + (p.charCodeAt(pos) - 48); pos++; n++; }
    return v;
  }
  function parseClass() {
    pos++;
    let neg = false;
    if (peek() === '^') { neg = true; pos++; }
    const ranges = [], fns = [];
    function atom() {
      if (pos >= p.length) throw err('Unterminated character class');
      if (peek() === '\\') {
        const r = parseEscape(true);
        return r;
      }
      return { t: 'char', c: p.charCodeAt(pos++) };
    }
    while (true) {
      if (pos >= p.length) throw err('Unterminated character class');
      if (peek() === ']') { pos++; break; }
      const a = atom();
      if (peek() === '-' && p[pos + 1] !== ']' && pos + 1 < p.length) {
        pos++;
        const b = atom();
        if (a.t === 'cls' || b.t === 'cls') {
          for (const x of [a, b]) { if (x.t === 'cls') fns.push(x.f); else ranges.push([x.c, x.c]); }
          ranges.push([45, 45]);
        } else {
          if (a.c > b.c) throw err('Range out of order in character class');
          ranges.push([a.c, b.c]);
        }
      } else if (a.t === 'cls') fns.push(a.f);
      else ranges.push([a.c, a.c]);
    }
    const base = (x) => {
      for (const [lo, hi] of ranges) if (x >= lo && x <= hi) return true;
      for (const f of fns) if (f(x)) return true;
      return false;
    };
    let f = base;
    if (flags.i) {
      f = (x) => {
        if (base(x)) return true;
        const s = String.fromCharCode(x);
        const l = s.toLowerCase(), u = s.toUpperCase();
        const cx = canon(x);
        if (l.length === 1 && canon(l.charCodeAt(0)) === cx && base(l.charCodeAt(0))) return true;
        if (u.length === 1 && canon(u.charCodeAt(0)) === cx && base(u.charCodeAt(0))) return true;
        return false;
      };
    }
    return { t: 'cls', f: neg ? (x) => !f(x) : f };
  }

  const ast = parseDisj();
  if (pos < p.length) throw err('Unmatched )');
  return { ast, ngroups };
}

export function compile(pattern, flags = '') {
  pattern = String(pattern);
  const fl = {};
  for (const ch of flags) {
    if (!'ims'.includes(ch) || fl[ch]) throw new SyntaxError('Invalid flags: ' + flags);
    fl[ch] = true;
  }
  const { ast, ngroups } = parse(pattern, fl);
  const st = { s: '', caps: [] };
  const ic = !!fl.i;

  const single = (n) => {
    if (n.t === 'char') {
      if (ic) { const cc = canon(n.c); return (x) => canon(x) === cc; }
      return (x) => x === n.c;
    }
    if (n.t === 'cls') return n.f;
    if (n.t === 'dot') return fl.s ? () => true : (x) => !isLT(x);
    return null;
  };
  const wordAt = (i) => i >= 0 && i < st.s.length && isWord(st.s.charCodeAt(i));

  function comp(n) {
    const t = single(n);
    if (t) return (i, k) => i < st.s.length && t(st.s.charCodeAt(i)) && k(i + 1);
    switch (n.t) {
      case 'seq': {
        const ms = n.items.map(comp);
        return ms.reduceRight((next, m) => (i, k) => m(i, (j) => next(j, k)), (i, k) => k(i));
      }
      case 'alt': {
        const ms = n.alts.map(comp);
        return (i, k) => { for (const m of ms) if (m(i, k)) return true; return false; };
      }
      case 'ncg': return comp(n.body);
      case 'group': {
        const m = comp(n.body), a = 2 * n.idx, b = a + 1;
        return (i, k) => m(i, (j) => {
          const c = st.caps, o1 = c[a], o2 = c[b];
          c[a] = i; c[b] = j;
          if (k(j)) return true;
          c[a] = o1; c[b] = o2;
          return false;
        });
      }
      case 'bol': return (i, k) => (i === 0 || (fl.m && isLT(st.s.charCodeAt(i - 1)))) && k(i);
      case 'eol': return (i, k) => (i === st.s.length || (fl.m && isLT(st.s.charCodeAt(i)))) && k(i);
      case 'wordb': return (i, k) => ((wordAt(i - 1) !== wordAt(i)) !== n.neg) && k(i);
      case 'backref': {
        const a = 2 * n.n;
        return (i, k) => {
          const s0 = st.caps[a], e0 = st.caps[a + 1];
          if (s0 === undefined) return k(i);
          const len = e0 - s0;
          if (i + len > st.s.length) return false;
          for (let x = 0; x < len; x++) {
            const c1 = st.s.charCodeAt(s0 + x), c2 = st.s.charCodeAt(i + x);
            if (c1 !== c2 && !(ic && canon(c1) === canon(c2))) return false;
          }
          return k(i + len);
        };
      }
      case 'look': {
        const m = comp(n.body);
        if (n.neg) return (i, k) => {
          const snap = st.caps.slice();
          const r = m(i, () => true);
          st.caps = snap;
          return !r && k(i);
        };
        return (i, k) => {
          const snap = st.caps.slice();
          if (!m(i, () => true)) { st.caps = snap; return false; }
          if (k(i)) return true;
          st.caps = snap;
          return false;
        };
      }
      case 'rep': {
        const { min, max, greedy } = n;
        const t2 = single(n.body);
        if (t2) {
          return (i, k) => {
            const s = st.s;
            if (greedy) {
              let c = 0;
              while (c < max && i + c < s.length && t2(s.charCodeAt(i + c))) c++;
              for (; c >= min; c--) if (k(i + c)) return true;
              return false;
            }
            let c = 0;
            while (c < min) { if (!(i + c < s.length && t2(s.charCodeAt(i + c)))) return false; c++; }
            for (;;) {
              if (k(i + c)) return true;
              if (c < max && i + c < s.length && t2(s.charCodeAt(i + c))) c++; else return false;
            }
          };
        }
        const m = comp(n.body);
        const lo = 2 * n.lo, hi = 2 * n.hi;
        const loop = (count, i, k) => {
          const tryIter = () => {
            if (count >= max) return false;
            const c = st.caps;
            const saved = c.slice(lo, hi);
            for (let x = lo; x < hi; x++) c[x] = undefined;
            const r = m(i, (j) => {
              if (j === i && count >= min) return false;
              return loop(count + 1, j, k);
            });
            if (!r) { const c2 = st.caps; for (let x = lo; x < hi; x++) c2[x] = saved[x - lo]; }
            return r;
          };
          if (greedy) {
            if (tryIter()) return true;
            return count >= min && k(i);
          }
          if (count >= min && k(i)) return true;
          return tryIter();
        };
        return (i, k) => loop(0, i, k);
      }
    }
    throw new Error('nó desconhecido ' + n.t);
  }
  const m = comp(ast);
  return {
    exec(str, start = 0) {
      str = String(str);
      st.s = str;
      if (start < 0) start = 0;
      for (let s = start; s <= str.length; s++) {
        st.caps = new Array(2 * (ngroups + 1)).fill(undefined);
        let e = -1;
        if (m(s, (j) => { e = j; return true; })) {
          const captures = [str.slice(s, e)];
          for (let g = 1; g <= ngroups; g++) {
            const a = st.caps[2 * g];
            captures.push(a === undefined ? undefined : str.slice(a, st.caps[2 * g + 1]));
          }
          return { index: s, end: e, captures };
        }
      }
      return null;
    },
  };
}
