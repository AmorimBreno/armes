// Motor de expressões regulares escrito do zero, com a semântica do RegExp do JS
// (modo não-Unicode): backtracking, primeira alternativa que casa, quantificadores
// gulosos/preguiçosos, capturas com as mesmas regras de reset e de lookahead.
// Não usa RegExp nem métodos de String que recebam regex em nenhum ponto.

// ---------- utilidades de caracteres ----------

const isDigit = c => c >= 0x30 && c <= 0x39;
const isOctal = c => c >= 0x30 && c <= 0x37;
const isAlpha = c => (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);
const isWord = c => isAlpha(c) || isDigit(c) || c === 0x5f;
const isLineTerm = c => c === 0x0a || c === 0x0d || c === 0x2028 || c === 0x2029;
const isSpace = c =>
  c === 0x20 || (c >= 0x09 && c <= 0x0d) || c === 0xa0 || c === 0x1680 ||
  (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f ||
  c === 0x205f || c === 0x3000 || c === 0xfeff;
const hexVal = c => {
  if (isDigit(c)) return c - 0x30;
  if (c >= 0x41 && c <= 0x46) return c - 0x37;
  if (c >= 0x61 && c <= 0x66) return c - 0x57;
  return -1;
};

const CLASS_PRED = {
  d: isDigit, D: c => !isDigit(c),
  w: isWord, W: c => !isWord(c),
  s: isSpace, S: c => !isSpace(c),
};

const SIMPLE_ESCAPES = new Map([['f', 0x0c], ['n', 0x0a], ['r', 0x0d], ['t', 0x09], ['v', 0x0b]]);

// Canonicalização do modo não-Unicode (ECMA-262, Canonicalize sem 'u').
function caseMap(code, up) {
  const s = String.fromCharCode(code);
  const m = up ? s.toUpperCase() : s.toLowerCase();
  return m.length === 1 ? m.charCodeAt(0) : code;
}
function canon(code) {
  const u = caseMap(code, true);
  return code >= 128 && u < 128 ? code : u;
}

// Envolve um predicado de um caractere para a flag i: casa se algum membro a com
// canon(a) == canon(c) pertence ao conjunto. Candidatos cobrem as variações de caixa.
function withCase(pred, icase) {
  if (!icase) return pred;
  return c => {
    if (pred(c)) return true;
    const cc = canon(c);
    const cands = [canon(c), caseMap(c, false), caseMap(c, true), caseMap(cc, false)];
    for (const v of cands) {
      if (v !== c && canon(v) === cc && pred(v)) return true;
    }
    return false;
  };
}

function syntaxError(msg) {
  return new SyntaxError(`Invalid regular expression: ${msg}`);
}

function parseFlags(flags) {
  const f = { i: false, m: false, s: false };
  for (const ch of flags) {
    if (!(ch in f) || f[ch]) throw syntaxError(`Invalid flags '${flags}'`);
    f[ch] = true;
  }
  return f;
}

// ---------- parser: padrão -> AST ----------
// Nós: char{test} | assert{kind} | seq{terms} | alt{alts} | group{idx,body}
//      look{neg,body} | backref{n} | rep{min,max,greedy,body,lo,hi}

class Parser {
  constructor(src, flags) {
    this.src = src;
    this.pos = 0;
    this.icase = flags.i;
    this.flags = flags;
    this.groups = 0;
    this.backrefs = [];
  }

  get len() { return this.src.length; }
  ch(o = 0) { return this.src.charAt(this.pos + o); }
  cc(o = 0) { return this.src.charCodeAt(this.pos + o); }

  parse() {
    const node = this.disjunction();
    if (this.pos < this.len) throw syntaxError("Unmatched ')'");
    for (const n of this.backrefs) {
      if (n > this.groups) throw syntaxError('Invalid back reference');
    }
    return node;
  }

  disjunction() {
    const alts = [this.alternative()];
    while (this.ch() === '|') {
      this.pos++;
      alts.push(this.alternative());
    }
    return alts.length === 1 ? alts[0] : { t: 'alt', alts };
  }

  alternative() {
    const terms = [];
    while (this.pos < this.len && this.ch() !== '|' && this.ch() !== ')') {
      terms.push(this.term());
    }
    return { t: 'seq', terms };
  }

  term() {
    const g0 = this.groups;
    const c = this.ch();
    let atom;
    let quantifiable = true;

    if (c === '^' || c === '$') {
      this.pos++;
      atom = { t: 'assert', kind: c };
      quantifiable = false;
    } else if (c === '(') {
      atom = this.group();
    } else if (c === '.') {
      this.pos++;
      const s = this.flags.s;
      atom = { t: 'char', test: s ? () => true : x => !isLineTerm(x) };
    } else if (c === '[') {
      atom = this.charClass();
    } else if (c === '\\') {
      atom = this.atomEscape();
      if (atom.t === 'assert') quantifiable = false;
    } else if (c === '*' || c === '+' || c === '?') {
      throw syntaxError('Nothing to repeat');
    } else if (c === '{') {
      if (this.braces()) throw syntaxError('Nothing to repeat');
      this.pos++;
      atom = this.lit(0x7b);
    } else {
      const code = this.cc();
      this.pos++;
      atom = this.lit(code);
    }

    const q = this.quantifier();
    if (!q) return atom;
    if (!quantifiable) throw syntaxError('Nothing to repeat');
    let greedy = true;
    if (this.ch() === '?') {
      this.pos++;
      greedy = false;
    }
    return { t: 'rep', min: q.min, max: q.max, greedy, body: atom, lo: g0 + 1, hi: this.groups };
  }

  quantifier() {
    const c = this.ch();
    if (c === '*') { this.pos++; return { min: 0, max: Infinity }; }
    if (c === '+') { this.pos++; return { min: 1, max: Infinity }; }
    if (c === '?') { this.pos++; return { min: 0, max: 1 }; }
    const b = this.braces();
    if (!b) return null;
    if (b.max < b.min) throw syntaxError('numbers out of order in {} quantifier');
    this.pos = b.end;
    return b;
  }

  // Tenta ler {n}, {n,} ou {n,m} na posição dada, sem consumir.
  braces(at = this.pos) {
    const s = this.src;
    let i = at;
    if (s.charAt(i) !== '{') return null;
    i++;
    const num = () => {
      const st = i;
      while (isDigit(s.charCodeAt(i))) i++;
      return i > st ? Number(s.slice(st, i)) : null;
    };
    const min = num();
    if (min === null) return null;
    let max = min;
    if (s.charAt(i) === ',') {
      i++;
      const m = num();
      max = m === null ? Infinity : m;
    }
    if (s.charAt(i) !== '}') return null;
    return { min, max, end: i + 1 };
  }

  group() {
    this.pos++; // '('
    let node;
    if (this.ch() === '?') {
      const k = this.ch(1);
      if (k === ':') {
        this.pos += 2;
        node = this.disjunction();
      } else if (k === '=' || k === '!') {
        this.pos += 2;
        node = { t: 'look', neg: k === '!', body: this.disjunction() };
      } else {
        throw syntaxError('Invalid group');
      }
    } else {
      const idx = ++this.groups;
      node = { t: 'group', idx, body: this.disjunction() };
    }
    if (this.ch() !== ')') throw syntaxError('Unterminated group');
    this.pos++;
    return node;
  }

  lit(code) {
    return { t: 'char', test: withCase(c => c === code, this.icase) };
  }

  atomEscape() {
    this.pos++; // '\'
    if (this.pos >= this.len) throw syntaxError('\\ at end of pattern');
    const c = this.ch();
    if (c === 'b' || c === 'B') {
      this.pos++;
      return { t: 'assert', kind: c };
    }
    if (c in CLASS_PRED) {
      this.pos++;
      return { t: 'char', test: withCase(CLASS_PRED[c], this.icase) };
    }
    if (c >= '1' && c <= '9') {
      const st = this.pos;
      while (isDigit(this.cc())) this.pos++;
      const n = Number(this.src.slice(st, this.pos));
      this.backrefs.push(n);
      return { t: 'backref', n };
    }
    return this.lit(this.escapeChar(false));
  }

  // Lê um escape de caractere; pos aponta para o caractere após a '\'.
  escapeChar(inClass) {
    const c = this.ch();
    if (SIMPLE_ESCAPES.has(c)) {
      this.pos++;
      return SIMPLE_ESCAPES.get(c);
    }
    if (c === 'c') {
      const n = this.cc(1);
      if (isAlpha(n) || (inClass && (isDigit(n) || n === 0x5f))) {
        this.pos += 2;
        return n % 32;
      }
      return 0x5c; // '\' literal; o 'c' é tratado depois
    }
    if (c === 'x') {
      const h1 = hexVal(this.cc(1));
      const h2 = hexVal(this.cc(2));
      if (h1 >= 0 && h2 >= 0) {
        this.pos += 3;
        return h1 * 16 + h2;
      }
      this.pos++;
      return 0x78;
    }
    if (c === 'u') {
      let v = 0;
      let ok = true;
      for (let j = 1; j <= 4; j++) {
        const h = hexVal(this.cc(j));
        if (h < 0) { ok = false; break; }
        v = v * 16 + h;
      }
      if (ok) {
        this.pos += 5;
        return v;
      }
      this.pos++;
      return 0x75;
    }
    if (c >= '0' && c <= '7') return this.octal();
    const code = this.cc();
    this.pos++;
    return code; // escape de identidade
  }

  octal() {
    let v = 0;
    let n = 0;
    while (n < 3 && isOctal(this.cc())) {
      const nv = v * 8 + (this.cc() - 0x30);
      if (nv > 0xff) break;
      v = nv;
      this.pos++;
      n++;
    }
    return v;
  }

  classAtom() {
    if (this.ch() !== '\\') {
      const code = this.cc();
      this.pos++;
      return { code, p: x => x === code };
    }
    this.pos++;
    if (this.pos >= this.len) throw syntaxError('\\ at end of pattern');
    const c = this.ch();
    if (c === 'b') {
      this.pos++;
      return { code: 8, p: x => x === 8 };
    }
    if (c in CLASS_PRED) {
      this.pos++;
      return { p: CLASS_PRED[c] };
    }
    const code = this.escapeChar(true);
    return { code, p: x => x === code };
  }

  charClass() {
    this.pos++; // '['
    let negate = false;
    if (this.ch() === '^') {
      negate = true;
      this.pos++;
    }
    const items = [];
    for (;;) {
      if (this.pos >= this.len) throw syntaxError('Unterminated character class');
      if (this.ch() === ']') {
        this.pos++;
        break;
      }
      const a = this.classAtom();
      if (this.ch() === '-' && this.pos + 1 < this.len && this.ch(1) !== ']') {
        this.pos++; // '-'
        const b = this.classAtom();
        if (a.code !== undefined && b.code !== undefined) {
          if (a.code > b.code) throw syntaxError('Range out of order in character class');
          const lo = a.code;
          const hi = b.code;
          items.push(x => x >= lo && x <= hi);
        } else {
          items.push(a.p, x => x === 0x2d, b.p);
        }
      } else {
        items.push(a.p);
      }
    }
    const pred = x => {
      for (const p of items) if (p(x)) return true;
      return false;
    };
    const t = withCase(pred, this.icase);
    return { t: 'char', test: negate ? x => !t(x) : t };
  }
}

// ---------- compilação: AST -> funções de casamento em CPS ----------
// Cada matcher é (pos, k) => boolean. k é a continuação; devolve true se o resto casou.
// Invariante: quando uma função devolve false, o estado de capturas é o de entrada.

function restoreCaps(dst, src) {
  for (let i = 0; i < src.length; i++) dst[i] = src[i];
}

function seq(fns) {
  if (fns.length === 0) return (p, k) => k(p);
  let f = fns[fns.length - 1];
  for (let i = fns.length - 2; i >= 0; i--) {
    const a = fns[i];
    const b = f;
    f = (p, k) => a(p, q => b(q, k));
  }
  return f;
}

function compileNode(node, ctx) {
  const caps = ctx.caps;
  const icase = ctx.flags.i;

  switch (node.t) {
    case 'char': {
      const test = node.test;
      return (p, k) => p < ctx.s.length && test(ctx.s.charCodeAt(p)) && k(p + 1);
    }

    case 'assert': {
      const cond = assertFn(node.kind, ctx);
      return (p, k) => cond(p) && k(p);
    }

    case 'seq':
      return seq(node.terms.map(t => compileNode(t, ctx)));

    case 'alt': {
      const fns = node.alts.map(t => compileNode(t, ctx));
      return (p, k) => {
        for (const f of fns) if (f(p, k)) return true;
        return false;
      };
    }

    case 'group': {
      const body = compileNode(node.body, ctx);
      const si = 2 * node.idx;
      const ei = si + 1;
      return (p, k) => body(p, q => {
        const os = caps[si];
        const oe = caps[ei];
        caps[si] = p;
        caps[ei] = q;
        if (k(q)) return true;
        caps[si] = os;
        caps[ei] = oe;
        return false;
      });
    }

    case 'look': {
      const body = compileNode(node.body, ctx);
      if (!node.neg) {
        return (p, k) => {
          const snap = caps.slice();
          if (!body(p, () => true)) {
            restoreCaps(caps, snap);
            return false;
          }
          if (k(p)) return true;
          restoreCaps(caps, snap);
          return false;
        };
      }
      return (p, k) => {
        const snap = caps.slice();
        const ok = body(p, () => true);
        restoreCaps(caps, snap);
        return ok ? false : k(p);
      };
    }

    case 'backref': {
      const n = node.n;
      return (p, k) => {
        const s = caps[2 * n];
        const e = caps[2 * n + 1];
        if (s === undefined) return k(p);
        const len = e - s;
        const str = ctx.s;
        if (p + len > str.length) return false;
        for (let i = 0; i < len; i++) {
          const a = str.charCodeAt(s + i);
          const b = str.charCodeAt(p + i);
          if (a !== b && !(icase && canon(a) === canon(b))) return false;
        }
        return k(p + len);
      };
    }

    case 'rep':
      return compileRep(node, ctx);

    default:
      throw new Error(`nó desconhecido: ${node.t}`);
  }
}

function assertFn(kind, ctx) {
  const m = ctx.flags.m;
  const wordAt = i => i >= 0 && i < ctx.s.length && isWord(ctx.s.charCodeAt(i));
  switch (kind) {
    case '^': return p => p === 0 || (m && isLineTerm(ctx.s.charCodeAt(p - 1)));
    case '$': return p => p === ctx.s.length || (m && isLineTerm(ctx.s.charCodeAt(p)));
    case 'b': return p => wordAt(p - 1) !== wordAt(p);
    case 'B': return p => wordAt(p - 1) === wordAt(p);
    default: throw new Error(`asserção desconhecida: ${kind}`);
  }
}

function compileRep(node, ctx) {
  const { min, max, greedy, lo, hi } = node;

  // Caso rápido: corpo de um caractere, sem capturas e sem vazio possível.
  if (node.body.t === 'char') {
    const test = node.body.test;
    return (p, k) => {
      const s = ctx.s;
      const L = s.length;
      if (greedy) {
        let n = 0;
        while (n < max && p + n < L && test(s.charCodeAt(p + n))) n++;
        for (let i = n; i >= min; i--) if (k(p + i)) return true;
        return false;
      }
      let i = 0;
      while (i < min) {
        if (p + i >= L || !test(s.charCodeAt(p + i))) return false;
        i++;
      }
      for (;;) {
        if (k(p + i)) return true;
        if (i >= max || p + i >= L || !test(s.charCodeAt(p + i))) return false;
        i++;
      }
    };
  }

  const caps = ctx.caps;
  const body = compileNode(node.body, ctx);
  const hasGroups = hi >= lo;
  const from = 2 * lo;
  const to = 2 * hi + 2; // exclusivo

  const iter = (p, count, k) => {
    const attempt = () => {
      let snap = null;
      if (hasGroups) {
        // Capturas de dentro do grupo quantificado são zeradas a cada iteração.
        snap = caps.slice(from, to);
        for (let i = from; i < to; i++) caps[i] = undefined;
      }
      const ok = body(p, q => {
        // Iteração vazia depois de cumprido o mínimo é rejeitada.
        if (count >= min && q === p) return false;
        return iter(q, count + 1, k);
      });
      if (!ok && snap) {
        for (let i = 0; i < snap.length; i++) caps[from + i] = snap[i];
      }
      return ok;
    };
    if (count < min) return attempt();
    if (count >= max) return k(p);
    if (greedy) return attempt() || k(p);
    return k(p) || attempt();
  };

  return (p, k) => iter(p, 0, k);
}

// ---------- API pública ----------

export function compile(pattern, flags = '') {
  const fl = parseFlags(String(flags));
  const parser = new Parser(String(pattern), fl);
  const ast = parser.parse();
  const ng = parser.groups;
  const ctx = {
    s: '',
    caps: new Array(2 * (ng + 1)).fill(undefined),
    flags: fl,
  };
  const matcher = compileNode(ast, ctx);

  return {
    source: String(pattern),
    flags: String(flags),

    exec(str, start = 0) {
      str = String(str);
      ctx.s = str;
      let i = Math.floor(Number(start)) || 0;
      if (i < 0) i = 0;
      for (; i <= str.length; i++) {
        ctx.caps.fill(undefined);
        let end = -1;
        if (matcher(i, q => { end = q; return true; })) {
          const caps = ctx.caps;
          const captures = [str.slice(i, end)];
          for (let g = 1; g <= ng; g++) {
            const s = caps[2 * g];
            captures.push(s === undefined ? undefined : str.slice(s, caps[2 * g + 1]));
          }
          return { index: i, end, captures };
        }
      }
      return null;
    },
  };
}
