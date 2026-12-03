const LT = new Set([0x0a, 0x0d, 0x2028, 0x2029]);
const WS = new Set([9, 10, 11, 12, 13, 32, 0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff]);
const isWs = (c) => WS.has(c) || (c >= 0x2000 && c <= 0x200a);
const isDigit = (c) => c >= 48 && c <= 57;
const isWord = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const CLS = {
  d: isDigit, D: (c) => !isDigit(c), w: isWord, W: (c) => !isWord(c),
  s: isWs, S: (c) => !isWs(c),
};

function canon(c) {
  const ch = String.fromCharCode(c);
  const u = ch.toUpperCase();
  if (u.length !== 1) return c;
  const uc = u.charCodeAt(0);
  if (c >= 128 && uc < 128) return c;
  return uc;
}

function parse(src, nGroupsTotal) {
  let p = 0;
  let groups = 0;
  const err = (m) => { throw new SyntaxError('Invalid regex: ' + m); };
  const hex = (n) => {
    const h = src.slice(p, p + n);
    if (h.length === n && [...h].every((x) => '0123456789abcdefABCDEF'.includes(x))) { p += n; return parseInt(h, 16); }
    return null;
  };
  function parseDisj() {
    const alts = [parseAlt()];
    while (src[p] === '|') { p++; alts.push(parseAlt()); }
    return alts.length === 1 ? alts[0] : { t: 'alt', alts };
  }
  function parseAlt() {
    const items = [];
    while (p < src.length && src[p] !== '|' && src[p] !== ')') {
      const gStart = groups;
      let atom = parseTerm();
      const q = parseQuant();
      if (q) {
        if (atom.t === 'bol' || atom.t === 'eol' || atom.t === 'wb' || atom.t === 'nwb' || atom.t === 'lookbehind') err('nothing to repeat');
        atom = { t: 'rep', node: atom, min: q.min, max: q.max, greedy: q.greedy, glo: gStart + 1, ghi: groups };
      }
      items.push(atom);
    }
    return { t: 'seq', items };
  }
  function parseQuant() {
    const c = src[p];
    let min, max;
    if (c === '*') { min = 0; max = Infinity; p++; }
    else if (c === '+') { min = 1; max = Infinity; p++; }
    else if (c === '?') { min = 0; max = 1; p++; }
    else if (c === '{') {
      const m = /^\{(\d+)(,(\d*))?\}/.exec ? null : null;
      let q = p + 1, a = '';
      while (isDigit(src.charCodeAt(q))) a += src[q++];
      if (!a) return null;
      min = Number(a); max = min;
      if (src[q] === ',') {
        q++;
        let b = '';
        while (isDigit(src.charCodeAt(q))) b += src[q++];
        max = b ? Number(b) : Infinity;
      }
      if (src[q] !== '}') return null;
      p = q + 1;
      if (max < min) err('numbers out of order');
    } else return null;
    let greedy = true;
    if (src[p] === '?') { greedy = false; p++; }
    return { min, max, greedy };
  }
  function parseTerm() {
    const c = src[p];
    if (c === '^') { p++; return { t: 'bol' }; }
    if (c === '$') { p++; return { t: 'eol' }; }
    if (c === '(') {
      p++;
      if (src[p] === '?') {
        const k = src[p + 1];
        if (k === ':') { p += 2; const n = parseDisj(); close(); return { t: 'ncg', node: n }; }
        if (k === '=' || k === '!') { p += 2; const n = parseDisj(); close(); return { t: 'look', neg: k === '!', node: n }; }
        err('unsupported group');
      }
      const idx = ++groups;
      const n = parseDisj(); close();
      return { t: 'group', idx, node: n };
    }
    if (c === '*' || c === '+' || c === '?') err('nothing to repeat');
    if (c === '{') {
      const save = p;
      if (parseQuant()) err('nothing to repeat');
      p = save + 1; return { t: 'char', c: 123 };
    }
    if (c === '.') { p++; return { t: 'any' }; }
    if (c === '[') return parseClass();
    if (c === '\\') return parseEscape();
    p++;
    return { t: 'char', c: c.charCodeAt(0) };
  }
  function close() { if (src[p] !== ')') err('unclosed group'); p++; }
  function parseEscape() {
    p++;
    if (p >= src.length) err('\\ at end');
    const c = src[p];
    if (c === 'b') { p++; return { t: 'wb' }; }
    if (c === 'B') { p++; return { t: 'nwb' }; }
    if (c in CLS) { p++; return { t: 'set', fn: CLS[c] }; }
    if (c >= '1' && c <= '9') {
      let q = p; let num = '';
      while (isDigit(src.charCodeAt(q))) num += src[q++];
      const n = Number(num);
      if (n <= nGroupsTotal) { p = q; return { t: 'backref', n }; }
      if (num.length === 1) err('invalid backreference');
      if (c >= '8') { p++; return { t: 'char', c: c.charCodeAt(0) }; }
      return { t: 'char', c: octal() };
    }
    return { t: 'char', c: charEscape(false) };
  }
  function octal() {
    let v = 0, n = 0;
    while (n < 3 && src[p] >= '0' && src[p] <= '7' && v * 8 + Number(src[p]) <= 255) { v = v * 8 + Number(src[p]); p++; n++; }
    return v;
  }
  // p aponta para o caractere após a barra
  function charEscape(inClass) {
    const c = src[p++];
    switch (c) {
      case 'n': return 10; case 't': return 9; case 'r': return 13; case 'f': return 12; case 'v': return 11;
      case '0':
        if (isDigit(src.charCodeAt(p))) { p--; return octal(); }
        return 0;
      case 'x': { const v = hex(2); return v === null ? 120 : v; }
      case 'u': { const v = hex(4); return v === null ? 117 : v; }
      case 'c': {
        const l = src[p];
        if (l && /[A-Za-z]/.test ? (l >= 'a' && l <= 'z') || (l >= 'A' && l <= 'Z') : false) { p++; return l.charCodeAt(0) % 32; }
        p--; return 92;
      }
      case 'b': if (inClass) return 8; return 98;
      default: return c.charCodeAt(0);
    }
  }
  function parseClass() {
    p++;
    let neg = false;
    if (src[p] === '^') { neg = true; p++; }
    const ranges = []; const fns = [];
    const atom = () => {
      if (p >= src.length) err('unclosed class');
      if (src[p] === '\\') {
        p++;
        if (p >= src.length) err('\\ at end');
        const e = src[p];
        if (e in CLS) { p++; return { fn: CLS[e] }; }
        if (e >= '1' && e <= '7') return { c: octal() };
        if (e === '8' || e === '9') { p++; return { c: e.charCodeAt(0) }; }
        return { c: charEscape(true) };
      }
      return { c: src.charCodeAt(p++) };
    };
    for (;;) {
      if (p >= src.length) err('unclosed class');
      if (src[p] === ']') { p++; break; }
      const a = atom();
      if (src[p] === '-' && p + 1 < src.length && src[p + 1] !== ']') {
        p++;
        const b = atom();
        if (a.fn || b.fn) {
          if (a.fn) fns.push(a.fn); else ranges.push([a.c, a.c]);
          ranges.push([45, 45]);
          if (b.fn) fns.push(b.fn); else ranges.push([b.c, b.c]);
        } else {
          if (a.c > b.c) err('range out of order');
          ranges.push([a.c, b.c]);
        }
      } else if (a.fn) fns.push(a.fn); else ranges.push([a.c, a.c]);
    }
    return { t: 'class', neg, ranges, fns };
  }
  const ast = parseDisj();
  if (p < src.length) err('unmatched )');
  return { ast, groups };
}

function countGroups(src) {
  let n = 0, inC = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') i++;
    else if (inC) { if (c === ']') inC = false; }
    else if (c === '[') inC = true;
    else if (c === '(' && src[i + 1] !== '?') n++;
  }
  return n;
}

export function compile(pattern, flags = '') {
  pattern = String(pattern);
  const seen = new Set();
  for (const f of flags) {
    if (!'ims'.includes(f) || seen.has(f)) throw new SyntaxError('Invalid flags: ' + flags);
    seen.add(f);
  }
  const ic = seen.has('i'), ml = seen.has('m'), dotAll = seen.has('s');
  const { ast, groups } = parse(pattern, countGroups(pattern));
  let s = '';
  let caps = [];

  const eqc = (a, b) => a === b || (ic && canon(a) === canon(b));
  function classTest(node) {
    const { neg, ranges, fns } = node;
    const raw = (c) => {
      for (const [lo, hi] of ranges) if (c >= lo && c <= hi) return true;
      for (const f of fns) if (f(c)) return true;
      return false;
    };
    return (c) => {
      let r = raw(c);
      if (!r && ic) {
        const cc = canon(c);
        r = raw(cc);
        if (!r) {
          const lo = String.fromCharCode(c).toLowerCase();
          if (lo.length === 1) r = raw(lo.charCodeAt(0)) && canon(lo.charCodeAt(0)) === cc;
          if (!r) {
            // varre intervalos pequenos comparando canonicalização
            for (const [a, b] of ranges) {
              if (b - a > 2000) continue;
              for (let x = a; x <= b; x++) if (canon(x) === cc) { r = true; break; }
              if (r) break;
            }
          }
        }
      }
      return neg ? !r : r;
    };
  }

  // gera matcher: (i, k) => boolean
  function gen(n) {
    switch (n.t) {
      case 'char': {
        const c = n.c;
        return (i, k) => i < s.length && eqc(s.charCodeAt(i), c) && k(i + 1);
      }
      case 'any':
        return (i, k) => i < s.length && (dotAll || !LT.has(s.charCodeAt(i))) && k(i + 1);
      case 'set': {
        const f = n.fn;
        return (i, k) => i < s.length && f(s.charCodeAt(i)) && k(i + 1);
      }
      case 'class': {
        const f = classTest(n);
        return (i, k) => i < s.length && f(s.charCodeAt(i)) && k(i + 1);
      }
      case 'bol':
        return (i, k) => (i === 0 || (ml && LT.has(s.charCodeAt(i - 1)))) && k(i);
      case 'eol':
        return (i, k) => (i === s.length || (ml && LT.has(s.charCodeAt(i)))) && k(i);
      case 'wb': case 'nwb': {
        const want = n.t === 'wb';
        return (i, k) => {
          const a = i > 0 && isWord(s.charCodeAt(i - 1));
          const b = i < s.length && isWord(s.charCodeAt(i));
          return ((a !== b) === want) && k(i);
        };
      }
      case 'seq': {
        const ms = n.items.map(gen);
        if (ms.length === 0) return (i, k) => k(i);
        if (ms.length === 1) return ms[0];
        return (i, k) => {
          const step = (idx, pos) => idx === ms.length ? k(pos) : ms[idx](pos, (j) => step(idx + 1, j));
          return step(0, i);
        };
      }
      case 'alt': {
        const ms = n.alts.map(gen);
        return (i, k) => { for (const m of ms) if (m(i, k)) return true; return false; };
      }
      case 'ncg': return gen(n.node);
      case 'group': {
        const m = gen(n.node); const a = 2 * n.idx;
        return (i, k) => m(i, (j) => {
          const o1 = caps[a], o2 = caps[a + 1];
          caps[a] = i; caps[a + 1] = j;
          if (k(j)) return true;
          caps[a] = o1; caps[a + 1] = o2;
          return false;
        });
      }
      case 'backref': {
        const a = 2 * n.n;
        return (i, k) => {
          const st = caps[a], en = caps[a + 1];
          if (st === undefined) return k(i);
          const len = en - st;
          if (i + len > s.length) return false;
          for (let x = 0; x < len; x++) if (!eqc(s.charCodeAt(st + x), s.charCodeAt(i + x))) return false;
          return k(i + len);
        };
      }
      case 'look': {
        const m = gen(n.node);
        if (n.neg) return (i, k) => {
          const saved = caps.slice();
          const r = m(i, () => true);
          caps = saved;
          return !r && k(i);
        };
        return (i, k) => {
          const saved = caps.slice();
          if (!m(i, () => true)) { caps = saved; return false; }
          if (k(i)) return true;
          caps = saved;
          return false;
        };
      }
      case 'rep': {
        const m = gen(n.node);
        const { min, max, greedy } = n;
        const lo = 2 * n.glo, hi = 2 * n.ghi + 2;
        return (i0, k) => {
          const loop = (i, count) => {
            const iter = () => {
              if (count >= max) return false;
              let saved = null;
              if (hi > lo) { saved = caps.slice(lo, hi); for (let x = lo; x < hi; x++) caps[x] = undefined; }
              const r = m(i, (j) => (j === i && count >= min) ? false : loop(j, count + 1));
              if (!r && saved) for (let x = lo; x < hi; x++) caps[x] = saved[x - lo];
              return r;
            };
            if (greedy) return iter() || (count >= min && k(i));
            return (count >= min && k(i)) || iter();
          };
          return loop(i0, 0);
        };
      }
    }
    throw new Error('nó desconhecido ' + n.t);
  }
  const matcher = gen(ast);

  return {
    exec(str, start = 0) {
      s = String(str);
      for (let st = start; st <= s.length; st++) {
        caps = new Array(2 * (groups + 1)).fill(undefined);
        let end = -1;
        if (matcher(st, (j) => { end = j; return true; })) {
          const captures = [s.slice(st, end)];
          for (let g = 1; g <= groups; g++) {
            captures.push(caps[2 * g] === undefined ? undefined : s.slice(caps[2 * g], caps[2 * g + 1]));
          }
          return { index: st, end, captures };
        }
      }
      return null;
    },
  };
}
