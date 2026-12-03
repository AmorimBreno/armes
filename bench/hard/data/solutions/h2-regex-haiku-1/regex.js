// Motor de expressões regulares escrito do zero.
// Semântica do RegExp do JavaScript (modo não-Unicode): backtracking com
// continuações, quantificadores gulosos/preguiçosos, capturas, lookahead.
// Não usa RegExp nem os métodos de String baseados em regex.

const INF = Infinity;

// ---------------------------------------------------------------------------
// Predicados de caracteres (sobre unidades de código)
// ---------------------------------------------------------------------------

function isLineTerm(c) {
  return c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
}

function isDigitCp(c) {
  return c >= 48 && c <= 57;
}

function isWordCp(c) {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
}

function isSpaceCp(c) {
  return (
    c === 9 || c === 10 || c === 11 || c === 12 || c === 13 || c === 32 ||
    c === 0xa0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a) ||
    c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f ||
    c === 0x3000 || c === 0xfeff
  );
}

function isOctalCp(c) {
  return c >= 48 && c <= 55;
}

function isLetterCp(c) {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

function hexVal(c) {
  if (c >= 48 && c <= 57) return c - 48;
  if (c >= 65 && c <= 70) return c - 55;
  if (c >= 97 && c <= 102) return c - 87;
  return -1;
}

const CLASS_ESCAPES = new Map([
  ['d', isDigitCp],
  ['D', (c) => !isDigitCp(c)],
  ['w', isWordCp],
  ['W', (c) => !isWordCp(c)],
  ['s', isSpaceCp],
  ['S', (c) => !isSpaceCp(c)],
]);

// ---------------------------------------------------------------------------
// Canonicalização para a flag i (regra do modo não-Unicode)
// ---------------------------------------------------------------------------

function canon(c) {
  const u = String.fromCharCode(c).toUpperCase();
  if (u.length !== 1) return c;
  const cu = u.charCodeAt(0);
  if (c >= 128 && cu < 128) return c;
  return cu;
}

// Tabela canônico -> lista de unidades de código que o produzem (preguiçosa).
let invCache = null;
function invTable() {
  if (invCache === null) {
    invCache = new Map();
    for (let c = 0; c < 0x10000; c++) {
      const k = canon(c);
      let arr = invCache.get(k);
      if (arr === undefined) {
        arr = [];
        invCache.set(k, arr);
      }
      arr.push(c);
    }
  }
  return invCache;
}

// ---------------------------------------------------------------------------
// Parser: padrão -> AST
// ---------------------------------------------------------------------------

function parsePattern(src, totalGroups, dotAll) {
  let pos = 0;
  let groups = 0;
  const len = src.length;
  const at = (o = 0) => src.charAt(pos + o);
  const fail = (msg) => {
    throw new SyntaxError(`Padrão inválido /${src}/: ${msg}`);
  };
  const lit = (code) => ({ type: 'set', test: (x) => x === code, invert: false });

  function parseDisjunction() {
    const alts = [parseAlternative()];
    while (at() === '|') {
      pos++;
      alts.push(parseAlternative());
    }
    return alts.length === 1 ? alts[0] : { type: 'alt', alts };
  }

  function parseAlternative() {
    const items = [];
    while (pos < len && at() !== '|' && at() !== ')') items.push(parseTerm());
    return { type: 'seq', items };
  }

  function parseTerm() {
    const before = groups;
    const c = at();
    let atom;
    let assertion = false;

    if (c === '^') {
      pos++;
      atom = { type: 'bol' };
      assertion = true;
    } else if (c === '$') {
      pos++;
      atom = { type: 'eol' };
      assertion = true;
    } else if (c === '\\' && (at(1) === 'b' || at(1) === 'B')) {
      atom = { type: 'wordb', neg: at(1) === 'B' };
      pos += 2;
      assertion = true;
    } else if (c === '(') {
      atom = parseGroup();
    } else if (c === '.') {
      pos++;
      atom = { type: 'set', test: dotAll ? () => true : (x) => !isLineTerm(x), invert: false };
    } else if (c === '[') {
      atom = parseClass();
    } else if (c === '\\') {
      atom = parseAtomEscape();
    } else if (c === '*' || c === '+' || c === '?') {
      fail('nada para quantificar');
    } else if (c === '{' && braceAhead()) {
      fail('nada para quantificar');
    } else {
      atom = lit(src.charCodeAt(pos));
      pos++;
    }

    const q = parseQuantifier();
    if (q === null) return atom;
    if (assertion) fail('nada para quantificar');
    return {
      type: 'quant',
      min: q.min,
      max: q.max,
      greedy: q.greedy,
      body: atom,
      pStart: before + 1,
      pCount: groups - before,
    };
  }

  // Lê {n}, {n,} ou {n,m} a partir de '{'. Não consome se não for quantificador.
  function braceQuant() {
    let p = pos + 1;
    const readNum = () => {
      const s0 = p;
      let v = 0;
      while (p < len && isDigitCp(src.charCodeAt(p))) {
        v = v * 10 + (src.charCodeAt(p) - 48);
        p++;
      }
      return p > s0 ? v : null;
    };
    const min = readNum();
    if (min === null) return null;
    let max = min;
    if (src.charAt(p) === ',') {
      p++;
      const m = readNum();
      max = m === null ? INF : m;
    }
    if (src.charAt(p) !== '}') return null;
    p++;
    if (max < min) fail('quantificador fora de ordem');
    pos = p;
    return { min, max };
  }

  function braceAhead() {
    const save = pos;
    const r = braceQuant();
    pos = save;
    return r !== null;
  }

  function parseQuantifier() {
    let min;
    let max;
    const c = at();
    if (c === '*') {
      min = 0; max = INF; pos++;
    } else if (c === '+') {
      min = 1; max = INF; pos++;
    } else if (c === '?') {
      min = 0; max = 1; pos++;
    } else if (c === '{') {
      const r = braceQuant();
      if (r === null) return null;
      min = r.min;
      max = r.max;
    } else {
      return null;
    }
    let greedy = true;
    if (at() === '?') {
      greedy = false;
      pos++;
    }
    return { min, max, greedy };
  }

  function expectClose() {
    if (at() !== ')') fail('parêntese não fechado');
    pos++;
  }

  function parseGroup() {
    pos++; // '('
    let node;
    if (at() === '?') {
      const c2 = at(1);
      if (c2 === ':') {
        pos += 2;
        node = parseDisjunction();
      } else if (c2 === '=' || c2 === '!') {
        pos += 2;
        node = { type: 'look', neg: c2 === '!', body: parseDisjunction() };
      } else if (c2 === '<') {
        fail('lookbehind e grupos nomeados não são suportados');
      } else {
        fail('grupo inválido');
      }
    } else {
      const index = ++groups;
      node = { type: 'group', index, body: parseDisjunction() };
    }
    expectClose();
    return node;
  }

  // Escape de caractere (pos aponta para a letra após a barra).
  // Devolve a unidade de código.
  function parseCharEscape(inClass) {
    const code = src.charCodeAt(pos);
    const c = at();
    pos++;
    switch (c) {
      case 'f': return 12;
      case 'n': return 10;
      case 'r': return 13;
      case 't': return 9;
      case 'v': return 11;
      case 'c': {
        const n = src.charCodeAt(pos);
        if (isLetterCp(n) || (inClass && (isDigitCp(n) || n === 95))) {
          pos++;
          return n % 32;
        }
        pos--; // '\' vira literal; o 'c' é lido depois
        return 92;
      }
      case 'x': {
        const h1 = hexVal(src.charCodeAt(pos));
        const h2 = hexVal(src.charCodeAt(pos + 1));
        if (h1 >= 0 && h2 >= 0) {
          pos += 2;
          return h1 * 16 + h2;
        }
        return code;
      }
      case 'u': {
        let v = 0;
        for (let x = 0; x < 4; x++) {
          const h = hexVal(src.charCodeAt(pos + x));
          if (h < 0) return code;
          v = v * 16 + h;
        }
        pos += 4;
        return v;
      }
      default:
        if (c >= '0' && c <= '7') {
          // escape octal legado
          let v = code - 48;
          let n = 1;
          while (n < 3 && isOctalCp(src.charCodeAt(pos)) && v * 8 + (src.charCodeAt(pos) - 48) <= 255) {
            v = v * 8 + (src.charCodeAt(pos) - 48);
            pos++;
            n++;
          }
          return v;
        }
        return code; // escape de identidade
    }
  }

  function parseAtomEscape() {
    pos++; // '\'
    if (pos >= len) fail('\\ no final do padrão');
    const c = at();
    if (c >= '1' && c <= '9') {
      let n = 0;
      while (pos < len && isDigitCp(src.charCodeAt(pos))) {
        n = n * 10 + (src.charCodeAt(pos) - 48);
        pos++;
      }
      if (n > totalGroups) fail('referência a grupo inexistente');
      return { type: 'backref', n };
    }
    const cls = CLASS_ESCAPES.get(c);
    if (cls !== undefined) {
      pos++;
      return { type: 'set', test: cls, invert: false };
    }
    return lit(parseCharEscape(false));
  }

  function classAtom() {
    if (at() === '\\') {
      pos++;
      if (pos >= len) fail('\\ no final do padrão');
      const e = at();
      const cls = CLASS_ESCAPES.get(e);
      if (cls !== undefined) {
        pos++;
        return { test: cls };
      }
      if (e === 'b') {
        pos++;
        return { cp: 8 };
      }
      return { cp: parseCharEscape(true) };
    }
    const cp = src.charCodeAt(pos);
    pos++;
    return { cp };
  }

  function parseClass() {
    pos++; // '['
    let invert = false;
    if (at() === '^') {
      invert = true;
      pos++;
    }
    const tests = [];
    const add = (a) => {
      if (a.cp !== undefined) {
        const v = a.cp;
        tests.push((x) => x === v);
      } else {
        tests.push(a.test);
      }
    };
    for (;;) {
      if (pos >= len) fail('[ sem fechamento');
      if (at() === ']') {
        pos++;
        break;
      }
      const a = classAtom();
      if (at() === '-' && pos + 1 < len && at(1) !== ']') {
        pos++; // '-'
        const b = classAtom();
        if (a.cp !== undefined && b.cp !== undefined) {
          if (a.cp > b.cp) fail('intervalo fora de ordem');
          const lo = a.cp;
          const hi = b.cp;
          tests.push((x) => x >= lo && x <= hi);
        } else {
          add(a);
          tests.push((x) => x === 45);
          add(b);
        }
      } else {
        add(a);
      }
    }
    return { type: 'set', test: (x) => tests.some((t) => t(x)), invert };
  }

  const root = parseDisjunction();
  if (pos < len) fail('parêntese sem abertura');
  return { ast: root, groups };
}

// Conta grupos de captura (para validar retrorreferências antes de parsear).
function countCaptureGroups(src) {
  let n = 0;
  let inClass = false;
  for (let i = 0; i < src.length; i++) {
    const c = src.charAt(i);
    if (c === '\\') {
      i++;
      continue;
    }
    if (inClass) {
      if (c === ']') inClass = false;
      continue;
    }
    if (c === '[') inClass = true;
    else if (c === '(' && src.charAt(i + 1) !== '?') n++;
  }
  return n;
}

// ---------------------------------------------------------------------------
// Compilação: AST -> funções de casamento em estilo de continuação.
// Cada matcher tem a forma (i, k) => boolean, onde k(j) é a continuação.
// ---------------------------------------------------------------------------

function setMatcher(test, invert, ic, ctx) {
  let found = test;
  if (ic) {
    const inv = invTable();
    found = (c) => {
      const arr = inv.get(canon(c));
      for (let t = 0; t < arr.length; t++) {
        if (test(arr[t])) return true;
      }
      return false;
    };
  }
  return (i, k) => {
    const s = ctx.s;
    if (i >= s.length) return false;
    return found(s.charCodeAt(i)) !== invert && k(i + 1);
  };
}

function seqMatcher(ms) {
  if (ms.length === 0) return (i, k) => k(i);
  let m = ms[ms.length - 1];
  for (let x = ms.length - 2; x >= 0; x--) {
    const a = ms[x];
    const b = m;
    m = (i, k) => a(i, (j) => b(j, k));
  }
  return m;
}

function restoreCaps(ctx, snap) {
  for (let x = 0; x < snap.length; x++) ctx.caps[x] = snap[x];
}

// Repetição (RepeatMatcher da especificação).
function repMatcher(body, min, max, greedy, pStart, pCount, ctx) {
  const clear = () => {
    const saved = [];
    for (let g = pStart; g < pStart + pCount; g++) {
      saved.push(ctx.caps[g]);
      ctx.caps[g] = undefined;
    }
    return saved;
  };
  const unclear = (saved) => {
    for (let x = 0; x < saved.length; x++) ctx.caps[pStart + x] = saved[x];
  };
  const go = (i, k, mn, mx) => {
    if (mx === 0) return k(i);
    const d = (j) => {
      if (mn === 0 && j === i) return false; // iteração vazia após o mínimo
      return go(j, k, mn === 0 ? 0 : mn - 1, mx === INF ? INF : mx - 1);
    };
    if (mn > 0) {
      const sv = clear();
      if (body(i, d)) return true;
      unclear(sv);
      return false;
    }
    if (greedy) {
      const sv = clear();
      if (body(i, d)) return true;
      unclear(sv);
      return k(i);
    }
    if (k(i)) return true;
    const sv = clear();
    if (body(i, d)) return true;
    unclear(sv);
    return false;
  };
  return (i, k) => go(i, k, min, max);
}

function gen(node, opts) {
  const { ctx, ic, ml } = opts;
  switch (node.type) {
    case 'seq':
      return seqMatcher(node.items.map((n) => gen(n, opts)));

    case 'alt': {
      const ms = node.alts.map((n) => gen(n, opts));
      return (i, k) => {
        for (let x = 0; x < ms.length; x++) {
          if (ms[x](i, k)) return true;
        }
        return false;
      };
    }

    case 'set':
      return setMatcher(node.test, node.invert, ic, ctx);

    case 'group': {
      const body = gen(node.body, opts);
      const n = node.index;
      return (i, k) =>
        body(i, (j) => {
          const old = ctx.caps[n];
          ctx.caps[n] = [i, j];
          if (k(j)) return true;
          ctx.caps[n] = old;
          return false;
        });
    }

    case 'look': {
      const body = gen(node.body, opts);
      const accept = () => true;
      if (!node.neg) {
        return (i, k) => {
          const snap = ctx.caps.slice();
          if (!body(i, accept)) return false;
          if (k(i)) return true;
          restoreCaps(ctx, snap);
          return false;
        };
      }
      return (i, k) => {
        const snap = ctx.caps.slice();
        if (body(i, accept)) {
          restoreCaps(ctx, snap);
          return false;
        }
        return k(i);
      };
    }

    case 'bol':
      return (i, k) => (i === 0 || (ml && isLineTerm(ctx.s.charCodeAt(i - 1)))) && k(i);

    case 'eol':
      return (i, k) => (i === ctx.s.length || (ml && isLineTerm(ctx.s.charCodeAt(i)))) && k(i);

    case 'wordb': {
      const neg = node.neg;
      return (i, k) => {
        const a = isWordCp(ctx.s.charCodeAt(i - 1));
        const b = isWordCp(ctx.s.charCodeAt(i));
        return (a !== b) !== neg && k(i);
      };
    }

    case 'backref': {
      const n = node.n;
      return (i, k) => {
        const cap = ctx.caps[n];
        if (cap === undefined) return k(i);
        const s = ctx.s;
        const len = cap[1] - cap[0];
        if (i + len > s.length) return false;
        for (let x = 0; x < len; x++) {
          const a = s.charCodeAt(cap[0] + x);
          const b = s.charCodeAt(i + x);
          if (a !== b && !(ic && canon(a) === canon(b))) return false;
        }
        return k(i + len);
      };
    }

    case 'quant':
      return repMatcher(
        gen(node.body, opts),
        node.min,
        node.max,
        node.greedy,
        node.pStart,
        node.pCount,
        ctx,
      );

    default:
      throw new Error(`nó desconhecido: ${node.type}`);
  }
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------

export function compile(pattern, flags = '') {
  const src = String(pattern);
  const flagStr = String(flags);
  const seen = new Set();
  for (const f of flagStr) {
    if (f !== 'i' && f !== 'm' && f !== 's') {
      throw new SyntaxError(`Flag não suportada: ${f}`);
    }
    if (seen.has(f)) throw new SyntaxError(`Flag repetida: ${f}`);
    seen.add(f);
  }
  const ic = seen.has('i');
  const ml = seen.has('m');
  const dotAll = seen.has('s');

  const total = countCaptureGroups(src);
  const { ast, groups } = parsePattern(src, total, dotAll);

  const ctx = { s: '', caps: [] };
  const root = gen(ast, { ctx, ic, ml });
  const N = groups;

  return {
    source: src,
    flags: flagStr,
    exec(str, start = 0) {
      const s = String(str);
      ctx.s = s;
      let i = Number(start);
      if (!(i >= 0)) i = 0;
      i = Math.floor(i);
      for (; i <= s.length; i++) {
        ctx.caps = new Array(N + 1).fill(undefined);
        let end = -1;
        if (root(i, (j) => {
          end = j;
          return true;
        })) {
          const captures = [s.slice(i, end)];
          for (let g = 1; g <= N; g++) {
            const c = ctx.caps[g];
            captures.push(c === undefined ? undefined : s.slice(c[0], c[1]));
          }
          return { index: i, end, captures };
        }
      }
      return null;
    },
  };
}
