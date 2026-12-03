const LT = '\n\r  ';
const SP = ' \t\n\v\f\r      　﻿';
const isSpace = c => SP.includes(c) || (c >= ' ' && c <= ' ');
const isDigit = c => c >= '0' && c <= '9';
const isWord = c => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || isDigit(c) || c === '_';
const canon = c => { const u = c.toUpperCase(); if (u.length !== 1) return c; if (c.charCodeAt(0) >= 128 && u.charCodeAt(0) < 128) return c; return u; };
const SYN = '^$\\.*+?()[]{}|/-';

function parse(src, ngroups) {
  let p = 0, gcount = 0;
  const err = m => { throw new SyntaxError('regex: ' + m); };
  const peek = () => src[p];
  function disj() {
    const alts = [seq()];
    while (peek() === '|') { p++; alts.push(seq()); }
    return alts.length === 1 ? alts[0] : { t: 'alt', alts };
  }
  function seq() {
    const items = [];
    while (p < src.length && peek() !== '|' && peek() !== ')') items.push(term());
    return { t: 'seq', items };
  }
  function parseInt_() { let s = ''; while (p < src.length && isDigit(peek())) s += src[p++]; return s === '' ? null : parseInt(s, 10); }
  function quant() {
    const c = peek(); let min, max;
    if (c === '*') { min = 0; max = Infinity; p++; }
    else if (c === '+') { min = 1; max = Infinity; p++; }
    else if (c === '?') { min = 0; max = 1; p++; }
    else if (c === '{') {
      const save = p; p++;
      const a = parseInt_();
      if (a === null) err('{ inválido');
      min = a; max = a;
      if (peek() === ',') { p++; const b = parseInt_(); max = b === null ? Infinity : b; }
      if (peek() !== '}') err('{ não fechado');
      p++;
      if (max < min) err('intervalo fora de ordem');
    } else return null;
    let greedy = true;
    if (peek() === '?') { greedy = false; p++; }
    return { min, max, greedy };
  }
  function term() {
    const c = peek();
    if (c === '^') { p++; return { t: 'bol' }; }
    if (c === '$') { p++; return { t: 'eol' }; }
    if (c === '\\' && (src[p + 1] === 'b' || src[p + 1] === 'B')) { const n = src[p + 1] === 'b' ? 'wb' : 'nwb'; p += 2; return { t: n }; }
    if (c === '(' && src[p + 1] === '?' && (src[p + 2] === '=' || src[p + 2] === '!')) {
      const neg = src[p + 2] === '!'; p += 3;
      const d = disj(); if (peek() !== ')') err('( não fechado'); p++;
      return { t: 'look', neg, d };
    }
    const g0 = gcount;
    const atom = atom_();
    const q = quant();
    if (!q) return atom;
    return { t: 'rep', atom, ...q, g1: g0 + 1, g2: gcount + 1 };
  }
  function esc(inClass) {
    p++; // barra
    if (p >= src.length) err('\\ no final');
    const c = src[p++];
    switch (c) {
      case 'd': return { t: 'set', neg: false, f: isDigit };
      case 'D': return { t: 'set', neg: true, f: isDigit };
      case 'w': return { t: 'set', neg: false, f: isWord };
      case 'W': return { t: 'set', neg: true, f: isWord };
      case 's': return { t: 'set', neg: false, f: isSpace };
      case 'S': return { t: 'set', neg: true, f: isSpace };
      case 'n': return { t: 'ch', c: '\n' }; case 't': return { t: 'ch', c: '\t' };
      case 'r': return { t: 'ch', c: '\r' }; case 'f': return { t: 'ch', c: '\f' };
      case 'v': return { t: 'ch', c: '\v' };
      case 'b': if (inClass) return { t: 'ch', c: '\b' }; break;
      case '0': if (!isDigit(peek() ?? 'x')) return { t: 'ch', c: '\0' }; err('escape octal'); break;
      case 'x': { const h = src.slice(p, p + 2); if (!/^[0-9a-fA-F]{2}$/.test(h)) err('\\x'); p += 2; return { t: 'ch', c: String.fromCharCode(parseInt(h, 16)) }; }
      case 'u': { const h = src.slice(p, p + 4); if (!/^[0-9a-fA-F]{4}$/.test(h)) err('\\u'); p += 4; return { t: 'ch', c: String.fromCharCode(parseInt(h, 16)) }; }
    }
    if (c >= '1' && c <= '9' && !inClass) {
      let s = c; while (isDigit(peek() ?? 'x')) s += src[p++];
      const n = parseInt(s, 10); if (n > ngroups) err('retrorreferência inexistente');
      return { t: 'ref', n };
    }
    if (isDigit(c)) err('escape inválido');
    if (/[a-zA-Z]/.test(c)) err('escape desconhecido \\' + c);
    return { t: 'ch', c };
  }
  function cls() {
    p++; let neg = false;
    if (peek() === '^') { neg = true; p++; }
    const items = [];
    const one = () => { if (p >= src.length) err('[ não fechado'); return peek() === '\\' ? esc(true) : { t: 'ch', c: src[p++] }; };
    while (peek() !== ']') {
      if (p >= src.length) err('[ não fechado');
      const a = one();
      if (peek() === '-' && src[p + 1] !== ']' && p + 1 < src.length) {
        p++; const b = one();
        if (a.t !== 'ch' || b.t !== 'ch') err('intervalo com classe');
        if (a.c > b.c) err('intervalo fora de ordem');
        items.push({ lo: a.c, hi: b.c });
      } else if (a.t === 'ch') items.push({ lo: a.c, hi: a.c });
      else items.push({ set: a });
    }
    p++;
    return { t: 'cls', neg, items };
  }
  function atom_() {
    const c = peek();
    if (c === '(') {
      p++;
      let cap = true, n = 0;
      if (peek() === '?') { if (src[p + 1] !== ':') err('grupo especial'); p += 2; cap = false; }
      else n = ++gcount;
      const d = disj(); if (peek() !== ')') err('( não fechado'); p++;
      return cap ? { t: 'grp', n, d } : { t: 'ncg', d };
    }
    if (c === '[') return cls();
    if (c === '.') { p++; return { t: 'dot' }; }
    if (c === '\\') return esc(false);
    if ('*+?'.includes(c)) err('nada para repetir');
    if (c === '{' || c === '}' || c === ']' || c === ')') err('caractere inesperado ' + c);
    p++; return { t: 'ch', c };
  }
  const ast = disj();
  if (p < src.length) err(') inesperado');
  return { ast, ngroups: gcount };
}

function countGroups(src) {
  let n = 0, inCls = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') { i++; continue; }
    if (inCls) { if (c === ']') inCls = false; continue; }
    if (c === '[') inCls = true;
    else if (c === '(' && src[i + 1] !== '?') n++;
  }
  return n;
}

export function compile(pattern, flags = '') {
  for (const f of flags) if (!'ims'.includes(f) || flags.indexOf(f) !== flags.lastIndexOf(f)) throw new SyntaxError('flag ' + f);
  const I = flags.includes('i'), M = flags.includes('m'), S = flags.includes('s');
  const { ast, ngroups } = parse(pattern, countGroups(pattern));
  const eq = (a, b) => a === b || (I && canon(a) === canon(b));
  const inCls = (n, ch) => {
    let hit = false;
    for (const it of n.items) {
      if (it.set) { if (it.set.f(ch) !== it.set.neg) { hit = true; break; } }
      else if (ch >= it.lo && ch <= it.hi) { hit = true; break; }
      else if (I) { const u = ch.toUpperCase(), l = ch.toLowerCase(); if ((u.length === 1 && u >= it.lo && u <= it.hi) || (l.length === 1 && l >= it.lo && l <= it.hi)) { hit = true; break; } }
    }
    return hit !== n.neg;
  };
  function comp(n) {
    switch (n.t) {
      case 'ch': return (st, i, k) => i < st.s.length && eq(st.s[i], n.c) && k(i + 1);
      case 'dot': return (st, i, k) => i < st.s.length && (S || !LT.includes(st.s[i])) && k(i + 1);
      case 'set': return (st, i, k) => i < st.s.length && n.f(st.s[i]) !== n.neg && k(i + 1);
      case 'cls': return (st, i, k) => i < st.s.length && inCls(n, st.s[i]) && k(i + 1);
      case 'bol': return (st, i, k) => (i === 0 || (M && LT.includes(st.s[i - 1]))) && k(i);
      case 'eol': return (st, i, k) => (i === st.s.length || (M && LT.includes(st.s[i]))) && k(i);
      case 'wb': case 'nwb': return (st, i, k) => {
        const a = i > 0 && isWord(st.s[i - 1]), b = i < st.s.length && isWord(st.s[i]);
        return ((a !== b) === (n.t === 'wb')) && k(i);
      };
      case 'seq': {
        const fs = n.items.map(comp);
        return (st, i, k) => { const go = (x, j) => x === fs.length ? k(j) : fs[x](st, j, y => go(x + 1, y)); return go(0, i); };
      }
      case 'alt': { const fs = n.alts.map(comp); return (st, i, k) => { for (const f of fs) if (f(st, i, k)) return true; return false; }; }
      case 'ncg': return comp(n.d);
      case 'grp': {
        const d = comp(n.d);
        return (st, i, k) => d(st, i, j => {
          const os = st.caps[2 * n.n], oe = st.caps[2 * n.n + 1];
          st.caps[2 * n.n] = i; st.caps[2 * n.n + 1] = j;
          if (k(j)) return true;
          st.caps[2 * n.n] = os; st.caps[2 * n.n + 1] = oe; return false;
        });
      }
      case 'ref': return (st, i, k) => {
        const s = st.caps[2 * n.n], e = st.caps[2 * n.n + 1];
        if (s === undefined) return k(i);
        const len = e - s;
        if (i + len > st.s.length) return false;
        for (let x = 0; x < len; x++) if (!eq(st.s[s + x], st.s[i + x])) return false;
        return k(i + len);
      };
      case 'look': {
        const d = comp(n.d);
        return (st, i, k) => {
          const saved = st.caps.slice();
          const r = d(st, i, () => true);
          if (n.neg) { st.caps = saved; return r ? false : k(i); }
          if (!r) { st.caps = saved; return false; }
          if (k(i)) return true;
          st.caps = saved; return false;
        };
      }
      case 'rep': {
        const a = comp(n.atom);
        const rep = (st, i, k, count) => {
          const more = () => {
            if (count >= n.max) return false;
            const saved = st.caps.slice(2 * n.g1, 2 * n.g2);
            for (let x = 2 * n.g1; x < 2 * n.g2; x++) st.caps[x] = undefined;
            const r = a(st, i, j => (j === i && count >= n.min) ? false : rep(st, j, k, count + 1));
            if (!r) for (let x = 0; x < saved.length; x++) st.caps[2 * n.g1 + x] = saved[x];
            return r;
          };
          if (count < n.min) return more();
          return n.greedy ? (more() || k(i)) : (k(i) || more());
        };
        return (st, i, k) => rep(st, i, k, 0);
      }
    }
    throw new Error('nó ' + n.t);
  }
  const m = comp(ast);
  return {
    exec(str, start = 0) {
      for (let i = start; i <= str.length; i++) {
        const st = { s: str, caps: new Array(2 * (ngroups + 1)).fill(undefined) };
        let end = -1;
        if (m(st, i, j => { end = j; return true; })) {
          const captures = [str.slice(i, end)];
          for (let g = 1; g <= ngroups; g++) captures.push(st.caps[2 * g] === undefined ? undefined : str.slice(st.caps[2 * g], st.caps[2 * g + 1]));
          return { index: i, end, captures };
        }
      }
      return null;
    },
  };
}
