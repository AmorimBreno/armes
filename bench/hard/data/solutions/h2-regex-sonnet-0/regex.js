const LT = new Set(['\n', '\r', '\u2028', '\u2029']);
const isWord = (c) => c !== undefined && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_');
const isDigit = (c) => c >= '0' && c <= '9';
const SPACES = new Set([' ', '\t', '\n', '\v', '\f', '\r', '\u00a0', '\u1680', '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff']);
const isSpace = (c) => SPACES.has(c) || (c >= '\u2000' && c <= '\u200a');
const isHex = (c) => c !== undefined && ((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F'));

function canon(c) {
  const u = c.toUpperCase();
  if (u.length !== 1) return c;
  if (c.charCodeAt(0) >= 128 && u.charCodeAt(0) < 128) return c;
  return u;
}

export function compile(pattern, flags = '') {
  pattern = String(pattern);
  const seen = new Set();
  for (const f of flags) {
    if (!'ims'.includes(f) || seen.has(f)) throw new SyntaxError('flag inválida: ' + f);
    seen.add(f);
  }
  const ic = seen.has('i'), ml = seen.has('m'), dotAll = seen.has('s');
  const err = (m) => { throw new SyntaxError(m + ' em /' + pattern + '/'); };

  // pré-contagem de grupos
  let totalGroups = 0;
  {
    let inCls = false;
    for (let i = 0; i < pattern.length; i++) {
      const c = pattern[i];
      if (c === '\\') i++;
      else if (inCls) { if (c === ']') inCls = false; }
      else if (c === '[') inCls = true;
      else if (c === '(' && pattern[i + 1] !== '?') totalGroups++;
    }
  }

  let pos = 0, groupCount = 0;
  const peek = () => pattern[pos];

  // ---- parser: produz matchers m(st,i,k) ----
  function parseDisj() {
    const alts = [parseAlt()];
    while (peek() === '|') { pos++; alts.push(parseAlt()); }
    if (alts.length === 1) return alts[0];
    return (st, i, k) => { for (const a of alts) if (a(st, i, k)) return true; return false; };
  }
  function parseAlt() {
    const items = [];
    while (pos < pattern.length && peek() !== '|' && peek() !== ')') items.push(parseTerm());
    return seq(items.map((x) => x.m));
  }
  function seq(ms) {
    if (ms.length === 0) return (st, i, k) => k(i);
    if (ms.length === 1) return ms[0];
    return ms.reduceRight((next, m) => (st, i, k) => m(st, i, (j) => next(st, j, k)));
  }
  function charNode(test) {
    const m = (st, i, k) => i < st.s.length && test(st.s[i]) && k(i + 1);
    return { m, single: test };
  }
  function litTest(ch) {
    if (ic) { const cc = canon(ch); return (c) => c === ch || canon(c) === cc; }
    return (c) => c === ch;
  }

  function parseTerm() {
    const c = peek();
    const g0 = groupCount;
    let node;
    if (c === '^') { pos++; return { m: (st, i, k) => (i === 0 || (ml && LT.has(st.s[i - 1]))) && k(i), assertion: true }; }
    if (c === '$') { pos++; return { m: (st, i, k) => (i === st.s.length || (ml && LT.has(st.s[i]))) && k(i), assertion: true }; }
    if (c === '(') {
      pos++;
      if (pattern.startsWith('?=', pos) || pattern.startsWith('?!', pos)) {
        const neg = pattern[pos + 1] === '!';
        pos += 2;
        const inner = parseDisj();
        if (peek() !== ')') err('parêntese não fechado');
        pos++;
        const m = neg
          ? (st, i, k) => { const snap = st.caps.slice(); if (inner(st, i, () => true)) { st.caps = restore(st.caps, snap); return false; } return k(i); }
          : (st, i, k) => { const snap = st.caps.slice(); if (!inner(st, i, () => true)) return false; if (k(i)) return true; restore(st.caps, snap); return false; };
        node = { m, look: true };
      } else if (pattern.startsWith('?:', pos)) {
        pos += 2;
        const inner = parseDisj();
        if (peek() !== ')') err('parêntese não fechado');
        pos++;
        node = { m: inner };
      } else if (peek() === '?') err('grupo inválido');
      else {
        const n = ++groupCount;
        const inner = parseDisj();
        if (peek() !== ')') err('parêntese não fechado');
        pos++;
        node = {
          m: (st, i, k) => inner(st, i, (j) => {
            const prev = st.caps[n];
            st.caps[n] = [i, j];
            if (k(j)) return true;
            st.caps[n] = prev;
            return false;
          }),
        };
      }
    } else if (c === '[') node = charNode(parseClass());
    else if (c === '.') { pos++; node = charNode(dotAll ? () => true : (ch) => !LT.has(ch)); }
    else if (c === '\\') node = parseEscape();
    else if (c === '*' || c === '+' || c === '?') err('quantificador sem alvo');
    else if (c === '{') {
      if (tryBraces()) err('quantificador sem alvo');
      pos++; node = charNode(litTest('{'));
    } else { pos++; node = charNode(litTest(c)); }
    return parseQuant(node, g0 + 1, groupCount);
  }
  function restore(caps, snap) { for (let i = 0; i < snap.length; i++) caps[i] = snap[i]; return caps; }

  function tryBraces(consume) {
    let p = pos;
    if (pattern[p] !== '{') return null;
    p++;
    let a = '';
    while (isDigit(pattern[p] ?? '')) a += pattern[p++];
    if (!a) return null;
    let b = a;
    if (pattern[p] === ',') {
      p++; b = '';
      while (isDigit(pattern[p] ?? '')) b += pattern[p++];
    }
    if (pattern[p] !== '}') return null;
    p++;
    const r = { min: Number(a), max: b === '' ? Infinity : Number(b), end: p };
    if (consume) pos = p;
    return r;
  }

  function parseQuant(node, g1, g2) {
    let min, max;
    const c = peek();
    if (c === '*') { min = 0; max = Infinity; pos++; }
    else if (c === '+') { min = 1; max = Infinity; pos++; }
    else if (c === '?') { min = 0; max = 1; pos++; }
    else if (c === '{') {
      const r = tryBraces(true);
      if (!r) return node;
      min = r.min; max = r.max;
      if (max < min) err('intervalo inválido');
    } else return node;
    if (node.assertion) err('quantificador sem alvo');
    let greedy = true;
    if (peek() === '?') { greedy = false; pos++; }
    const m = node.single ? singleRep(node.single, min, max, greedy) : genRep(node.m, min, max, greedy, g1, g2);
    return { m };
  }
  function singleRep(test, min, max, greedy) {
    return (st, i, k) => {
      const s = st.s;
      if (greedy) {
        let n = 0;
        while (n < max && i + n < s.length && test(s[i + n])) n++;
        for (; n >= min; n--) if (k(i + n)) return true;
        return false;
      }
      let n = 0;
      while (n < min) { if (i + n < s.length && test(s[i + n])) n++; else return false; }
      for (;;) {
        if (k(i + n)) return true;
        if (n < max && i + n < s.length && test(s[i + n])) n++; else return false;
      }
    };
  }
  function genRep(m, min, max, greedy, g1, g2) {
    return (st, i, k) => {
      const rep = (i, min, max) => {
        if (max === 0) return k(i);
        const iter = () => {
          const saved = [];
          for (let g = g1; g <= g2; g++) { saved.push(st.caps[g]); st.caps[g] = undefined; }
          const ok = m(st, i, (j) => {
            if (min === 0 && j === i) return false;
            return rep(j, min === 0 ? 0 : min - 1, max === Infinity ? Infinity : max - 1);
          });
          if (!ok) for (let g = g1; g <= g2; g++) st.caps[g] = saved[g - g1];
          return ok;
        };
        if (min > 0) return iter();
        if (greedy) return iter() || k(i);
        return k(i) || iter();
      };
      return rep(i, min, max);
    };
  }

  function parseEscape() {
    pos++; // '\'
    if (pos >= pattern.length) err('\\ no final');
    const c = pattern[pos];
    if (c >= '1' && c <= '9') {
      let p = pos, d = '';
      while (isDigit(pattern[p] ?? '')) d += pattern[p++];
      const n = Number(d);
      if (n > totalGroups) err('retrorreferência inválida');
      pos = p;
      return {
        m: (st, i, k) => {
          const cap = st.caps[n];
          if (!cap) return k(i);
          const len = cap[1] - cap[0];
          if (i + len > st.s.length) return false;
          for (let x = 0; x < len; x++) {
            const a = st.s[cap[0] + x], b = st.s[i + x];
            if (a !== b && !(ic && canon(a) === canon(b))) return false;
          }
          return k(i + len);
        },
      };
    }
    if (c === 'b' || c === 'B') {
      pos++;
      const want = c === 'b';
      return { assertion: true, m: (st, i, k) => ((isWord(st.s[i - 1]) !== isWord(st.s[i])) === want) && k(i) };
    }
    const t = classEscape(false);
    return charNode(t);
  }

  // retorna função de teste; pos aponta para o char após '\'
  function classEscape(inClass) {
    const c = pattern[pos++];
    switch (c) {
      case 'd': return isDigit;
      case 'D': return (x) => !isDigit(x);
      case 'w': return isWord;
      case 'W': return (x) => !isWord(x);
      case 's': return isSpace;
      case 'S': return (x) => !isSpace(x);
    }
    return litTest(escapeChar(c, inClass));
  }
  function escapeChar(c, inClass) {
    switch (c) {
      case 'n': return '\n';
      case 't': return '\t';
      case 'r': return '\r';
      case 'f': return '\f';
      case 'v': return '\v';
      case '0': return '\0';
      case 'b': if (inClass) return '\b'; return 'b';
      case 'x':
        if (isHex(pattern[pos]) && isHex(pattern[pos + 1])) {
          const r = String.fromCharCode(parseInt(pattern.slice(pos, pos + 2), 16)); pos += 2; return r;
        }
        return 'x';
      case 'u':
        if ([0, 1, 2, 3].every((d) => isHex(pattern[pos + d]))) {
          const r = String.fromCharCode(parseInt(pattern.slice(pos, pos + 4), 16)); pos += 4; return r;
        }
        return 'u';
      case 'c': {
        const l = pattern[pos];
        if (l !== undefined && ((l >= 'a' && l <= 'z') || (l >= 'A' && l <= 'Z'))) { pos++; return String.fromCharCode(l.charCodeAt(0) % 32); }
        pos--; return '\\';
      }
      default: return c;
    }
  }

  function parseClass() {
    pos++; // '['
    let neg = false;
    if (peek() === '^') { neg = true; pos++; }
    const items = []; // {lo,hi} ou {test}
    const atom = () => {
      if (pos >= pattern.length) err('[ sem fechar');
      const c = pattern[pos++];
      if (c === '\\') {
        if (pos >= pattern.length) err('\\ no final');
        const e = pattern[pos];
        if ('dDwWsS'.includes(e)) return { test: classEscape(true) };
        pos++;
        if (e >= '1' && e <= '9') return { ch: e };
        return { ch: escapeChar(e, true) };
      }
      return { ch: c };
    };
    for (;;) {
      if (pos >= pattern.length) err('[ sem fechar');
      if (peek() === ']') { pos++; break; }
      const a = atom();
      if (peek() === '-' && pattern[pos + 1] !== ']' && pos + 1 < pattern.length) {
        const save = pos;
        pos++;
        const b = atom();
        if (a.test || b.test) {
          items.push(a.test ? a : { lo: a.ch, hi: a.ch }); items.push(b.test ? b : { lo: b.ch, hi: b.ch });
          items.push({ lo: '-', hi: '-' });
        } else {
          if (a.ch > b.ch) err('intervalo de classe inválido');
          items.push({ lo: a.ch, hi: b.ch });
        }
        void save;
      } else items.push(a.test ? a : { lo: a.ch, hi: a.ch });
    }
    const inSet = (c) => items.some((it) => (it.test ? it.test(c) : c >= it.lo && c <= it.hi));
    const test = ic
      ? (c) => inSet(c) || inSet(canon(c)) || inSet(c.toLowerCase()) || inSet(c.toUpperCase())
      : inSet;
    return neg ? (c) => !test(c) : test;
  }

  const prog = parseDisj();
  if (pos < pattern.length) err(peek() === ')' ? 'parêntese sem abrir' : 'padrão inválido');

  return {
    exec(str, start = 0) {
      str = String(str);
      for (let s = start; s <= str.length; s++) {
        const st = { s: str, caps: new Array(groupCount + 1) };
        let end = -1;
        if (prog(st, s, (j) => { end = j; return true; })) {
          const captures = [str.slice(s, end)];
          for (let g = 1; g <= groupCount; g++) {
            const c = st.caps[g];
            captures.push(c ? str.slice(c[0], c[1]) : undefined);
          }
          return { index: s, end, captures };
        }
      }
      return null;
    },
  };
}
