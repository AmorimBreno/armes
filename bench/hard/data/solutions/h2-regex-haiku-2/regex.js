// Motor de expressões regulares escrito do zero, com a semântica do RegExp
// do JavaScript (modo não-Unicode): backtracking, primeira alternativa que
// funciona, quantificadores gulosos/preguiçosos, capturas e lookaheads.
// Não usa RegExp nem métodos de String que aceitem regex.

const LINE_TERMS = new Set([0x0a, 0x0d, 0x2028, 0x2029]);

function isDigit(c) {
  return c >= 0x30 && c <= 0x39;
}

function isWord(c) {
  return (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || c === 0x5f;
}

function isSpace(c) {
  return (c >= 0x09 && c <= 0x0d) || c === 0x20 || c === 0xa0 || c === 0x1680 ||
    (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f ||
    c === 0x205f || c === 0x3000 || c === 0xfeff;
}

function isLetter(c) {
  return (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);
}

function hexVal(c) {
  if (c >= 0x30 && c <= 0x39) return c - 0x30;
  if (c >= 0x41 && c <= 0x46) return c - 0x37;
  if (c >= 0x61 && c <= 0x66) return c - 0x57;
  return -1;
}

const CLASS_ESC = {
  d: isDigit,
  D: (c) => !isDigit(c),
  w: isWord,
  W: (c) => !isWord(c),
  s: isSpace,
  S: (c) => !isSpace(c),
};

// Canonicalização de maiúsculas/minúsculas (regra do modo não-Unicode).
let CANON = null; // Uint16Array: code unit -> forma canônica
let INV = null;   // forma canônica -> lista de code units equivalentes

function initCase() {
  if (CANON) return;
  CANON = new Uint16Array(0x10000);
  INV = new Map();
  for (let c = 0; c < 0x10000; c++) {
    const up = String.fromCharCode(c).toUpperCase();
    let v = c;
    if (up.length === 1) {
      const u = up.charCodeAt(0);
      if (!(c >= 128 && u < 128)) v = u;
    }
    CANON[c] = v;
    let list = INV.get(v);
    if (!list) {
      list = [];
      INV.set(v, list);
    }
    list.push(c);
  }
}

function lit(code) {
  return { type: 'set', raw: (x) => x === code, neg: false };
}

// ---------- Parser: padrão -> AST ----------

class Parser {
  constructor(src, dotAll) {
    this.src = src;
    this.pos = 0;
    this.dotAll = dotAll;
    this.groups = 0;
    this.maxRef = 0;
  }

  at(o = 0) {
    return this.src[this.pos + o];
  }

  code(index) {
    return this.src.charCodeAt(index);
  }

  expect(ch) {
    if (this.src[this.pos] !== ch) throw new SyntaxError('parêntese não fechado');
    this.pos++;
  }

  parse() {
    const node = this.disj();
    if (this.pos < this.src.length) throw new SyntaxError('parêntese ")" sem abertura');
    if (this.maxRef > this.groups) throw new SyntaxError('retrorreferência a grupo inexistente');
    return { node, ngroups: this.groups };
  }

  disj() {
    const alts = [this.alt()];
    while (this.at() === '|') {
      this.pos++;
      alts.push(this.alt());
    }
    return alts.length === 1 ? alts[0] : { type: 'alt', alts };
  }

  alt() {
    const items = [];
    while (this.pos < this.src.length && this.at() !== '|' && this.at() !== ')') {
      items.push(this.term());
    }
    return { type: 'seq', items };
  }

  term() {
    const start = this.groups;
    const c = this.at();
    let node;
    let quantifiable = true;

    if (c === '^') {
      this.pos++;
      node = { type: 'bol' };
      quantifiable = false;
    } else if (c === '$') {
      this.pos++;
      node = { type: 'eol' };
      quantifiable = false;
    } else if (c === '\\' && (this.at(1) === 'b' || this.at(1) === 'B')) {
      node = { type: 'wordb', neg: this.at(1) === 'B' };
      this.pos += 2;
      quantifiable = false;
    } else if (c === '(') {
      if (this.at(1) === '?') {
        const t = this.at(2);
        if (t === '=' || t === '!') {
          this.pos += 3;
          const child = this.disj();
          this.expect(')');
          node = { type: 'look', neg: t === '!', node: child };
        } else if (t === ':') {
          this.pos += 3;
          node = this.disj();
          this.expect(')');
        } else {
          throw new SyntaxError('grupo inválido');
        }
      } else {
        this.pos++;
        const idx = ++this.groups;
        const child = this.disj();
        this.expect(')');
        node = { type: 'group', idx, node: child };
      }
    } else {
      node = this.atom();
    }
    return this.quant(node, start, quantifiable);
  }

  // Lê um quantificador `{n}`, `{n,}`, `{n,m}` em `p`; retorna null se não for um.
  brace(p) {
    let j = p + 1;
    const s = j;
    while (isDigit(this.code(j))) j++;
    if (j === s) return null;
    const min = Number(this.src.slice(s, j));
    let max = min;
    if (this.src[j] === ',') {
      j++;
      const s2 = j;
      while (isDigit(this.code(j))) j++;
      max = j === s2 ? Infinity : Number(this.src.slice(s2, j));
    }
    if (this.src[j] !== '}') return null;
    if (max < min) throw new SyntaxError('intervalo de quantificador inválido');
    return { min, max, end: j + 1 };
  }

  quant(node, start, quantifiable) {
    const c = this.at();
    let min;
    let max;
    if (c === '*') {
      min = 0; max = Infinity; this.pos++;
    } else if (c === '+') {
      min = 1; max = Infinity; this.pos++;
    } else if (c === '?') {
      min = 0; max = 1; this.pos++;
    } else if (c === '{') {
      const b = this.brace(this.pos);
      if (!b) return node; // '{' literal (Anexo B)
      min = b.min; max = b.max; this.pos = b.end;
    } else {
      return node;
    }
    if (!quantifiable) throw new SyntaxError('nada para repetir');
    let greedy = true;
    if (this.at() === '?') {
      greedy = false;
      this.pos++;
    }
    return { type: 'quant', node, min, max, greedy, cs: start + 1, ce: this.groups };
  }

  atom() {
    const c = this.src[this.pos++];
    switch (c) {
      case '.':
        return { type: 'set', raw: this.dotAll ? () => true : (x) => !LINE_TERMS.has(x), neg: false };
      case '[':
        return this.cls();
      case '\\':
        return this.escape();
      case '*':
      case '+':
      case '?':
        throw new SyntaxError('nada para repetir');
      case '{':
        if (this.brace(this.pos - 1)) throw new SyntaxError('nada para repetir');
        return lit(c.charCodeAt(0));
      default:
        return lit(c.charCodeAt(0));
    }
  }

  escape() {
    if (this.pos >= this.src.length) throw new SyntaxError('\\ no final do padrão');
    const c = this.src[this.pos];
    if (CLASS_ESC[c]) {
      this.pos++;
      return { type: 'set', raw: CLASS_ESC[c], neg: false };
    }
    if (c >= '1' && c <= '9') {
      let j = this.pos;
      while (isDigit(this.code(j))) j++;
      const n = Number(this.src.slice(this.pos, j));
      this.pos = j;
      if (n > this.maxRef) this.maxRef = n;
      return { type: 'backref', n };
    }
    return lit(this.charEscape());
  }

  // Escape de caractere (após a barra). Avança `pos` e retorna o code unit.
  charEscape() {
    if (this.pos >= this.src.length) throw new SyntaxError('\\ no final do padrão');
    const c = this.src[this.pos++];
    switch (c) {
      case 'n': return 10;
      case 't': return 9;
      case 'r': return 13;
      case 'f': return 12;
      case 'v': return 11;
      case 'b': return 8; // dentro de classe
      case '0': case '1': case '2': case '3':
      case '4': case '5': case '6': case '7':
        this.pos--;
        return this.octal();
      case 'c': {
        const l = this.code(this.pos);
        if (isLetter(l)) {
          this.pos++;
          return l % 32;
        }
        this.pos--; // '\' literal; o 'c' é reprocessado
        return 92;
      }
      case 'x': {
        const v = this.hex(2);
        return v === null ? 0x78 : v;
      }
      case 'u': {
        const v = this.hex(4);
        return v === null ? 0x75 : v;
      }
      default:
        return c.charCodeAt(0);
    }
  }

  octal() {
    let v = 0;
    let n = 0;
    while (n < 3 && this.pos < this.src.length) {
      const d = this.code(this.pos) - 0x30;
      if (d < 0 || d > 7) break;
      const nv = v * 8 + d;
      if (nv > 255) break;
      v = nv;
      this.pos++;
      n++;
    }
    return v;
  }

  hex(n) {
    let v = 0;
    for (let t = 0; t < n; t++) {
      const h = hexVal(this.code(this.pos + t));
      if (h < 0) return null;
      v = v * 16 + h;
    }
    this.pos += n;
    return v;
  }

  // Átomo de classe: { code } ou { pred }.
  classAtom() {
    if (this.pos >= this.src.length) throw new SyntaxError('classe [...] não fechada');
    const c = this.src[this.pos];
    if (c === '\\') {
      this.pos++;
      if (this.pos >= this.src.length) throw new SyntaxError('\\ no final do padrão');
      const e = this.src[this.pos];
      if (CLASS_ESC[e]) {
        this.pos++;
        return { pred: CLASS_ESC[e] };
      }
      return { code: this.charEscape() };
    }
    this.pos++;
    return { code: c.charCodeAt(0) };
  }

  cls() {
    let neg = false;
    if (this.src[this.pos] === '^') {
      neg = true;
      this.pos++;
    }
    const ranges = [];
    const preds = [];
    const addAtom = (x) => {
      if (x.pred) preds.push(x.pred);
      else ranges.push([x.code, x.code]);
    };
    for (;;) {
      if (this.pos >= this.src.length) throw new SyntaxError('classe [...] não fechada');
      if (this.src[this.pos] === ']') {
        this.pos++;
        break;
      }
      const a = this.classAtom();
      if (this.src[this.pos] === '-' && this.pos + 1 < this.src.length && this.src[this.pos + 1] !== ']') {
        this.pos++;
        const b = this.classAtom();
        if (a.pred || b.pred) {
          // Anexo B: intervalo com classe de escape vira literais
          addAtom(a);
          ranges.push([0x2d, 0x2d]);
          addAtom(b);
        } else {
          if (a.code > b.code) throw new SyntaxError('intervalo de classe fora de ordem');
          ranges.push([a.code, b.code]);
        }
      } else {
        addAtom(a);
      }
    }
    const raw = (x) => {
      for (let t = 0; t < ranges.length; t++) {
        if (x >= ranges[t][0] && x <= ranges[t][1]) return true;
      }
      for (let t = 0; t < preds.length; t++) {
        if (preds[t](x)) return true;
      }
      return false;
    };
    return { type: 'set', raw, neg };
  }
}

// ---------- Matcher: AST -> funções com continuação (CPS) ----------

function restoreCaps(ctx, snap) {
  for (let g = 0; g < snap.length; g++) ctx.caps[g] = snap[g];
}

function setMatcher(raw, neg, ctx) {
  return (i, k) => {
    if (i >= ctx.len) return false;
    const c = ctx.str.charCodeAt(i);
    let found = false;
    if (ctx.ic) {
      const eq = INV.get(CANON[c]);
      for (let t = 0; t < eq.length; t++) {
        if (raw(eq[t])) {
          found = true;
          break;
        }
      }
    } else {
      found = raw(c);
    }
    return found !== neg && k(i + 1);
  };
}

function build(node, ctx) {
  switch (node.type) {
    case 'set':
      return setMatcher(node.raw, node.neg, ctx);

    case 'seq': {
      const ms = node.items.map((n) => build(n, ctx));
      return ms.reduceRight(
        (next, m) => (i, k) => m(i, (j) => next(j, k)),
        (i, k) => k(i),
      );
    }

    case 'alt': {
      const ms = node.alts.map((n) => build(n, ctx));
      return (i, k) => {
        for (let t = 0; t < ms.length; t++) {
          if (ms[t](i, k)) return true;
        }
        return false;
      };
    }

    case 'group': {
      const m = build(node.node, ctx);
      const idx = node.idx;
      return (i, k) =>
        m(i, (j) => {
          const prev = ctx.caps[idx];
          ctx.caps[idx] = [i, j];
          if (k(j)) return true;
          ctx.caps[idx] = prev;
          return false;
        });
    }

    case 'bol':
      return (i, k) => (i === 0 || (ctx.ml && LINE_TERMS.has(ctx.str.charCodeAt(i - 1)))) && k(i);

    case 'eol':
      return (i, k) => (i === ctx.len || (ctx.ml && LINE_TERMS.has(ctx.str.charCodeAt(i)))) && k(i);

    case 'wordb': {
      const neg = node.neg;
      return (i, k) => {
        const a = i > 0 && isWord(ctx.str.charCodeAt(i - 1));
        const b = i < ctx.len && isWord(ctx.str.charCodeAt(i));
        return (a !== b) !== neg && k(i);
      };
    }

    case 'look': {
      const m = build(node.node, ctx);
      const neg = node.neg;
      const accept = () => true;
      return (i, k) => {
        const snap = ctx.caps.slice();
        const ok = m(i, accept);
        if (neg) {
          restoreCaps(ctx, snap); // capturas de negativo são descartadas
          return ok ? false : k(i);
        }
        if (!ok) return false;
        if (k(i)) return true;
        restoreCaps(ctx, snap);
        return false;
      };
    }

    case 'backref': {
      const n = node.n;
      return (i, k) => {
        const cap = ctx.caps[n];
        if (!cap) return k(i);
        const L = cap[1] - cap[0];
        if (i + L > ctx.len) return false;
        const s = ctx.str;
        for (let t = 0; t < L; t++) {
          const a = s.charCodeAt(cap[0] + t);
          const b = s.charCodeAt(i + t);
          if (ctx.ic ? CANON[a] !== CANON[b] : a !== b) return false;
        }
        return k(i + L);
      };
    }

    case 'quant': {
      const m = build(node.node, ctx);
      const { greedy, cs, ce } = node;
      const rep = (min, max, i, k) => {
        if (max === 0) return k(i);
        const body = () => {
          const saved = [];
          for (let g = cs; g <= ce; g++) {
            saved.push(ctx.caps[g]);
            ctx.caps[g] = undefined; // capturas são zeradas a cada iteração
          }
          const r = m(i, (j) => {
            if (min === 0 && j === i) return false; // iteração vazia após o mínimo
            return rep(min === 0 ? 0 : min - 1, max === Infinity ? Infinity : max - 1, j, k);
          });
          if (!r) {
            for (let g = cs; g <= ce; g++) ctx.caps[g] = saved[g - cs];
          }
          return r;
        };
        if (min > 0) return body();
        if (!greedy) return k(i) || body();
        return body() || k(i);
      };
      return (i, k) => rep(node.min, node.max, i, k);
    }

    default:
      throw new Error('nó desconhecido: ' + node.type);
  }
}

// ---------- API ----------

export function compile(pattern, flags = '') {
  const src = String(pattern);
  const fl = String(flags);
  for (let t = 0; t < fl.length; t++) {
    const f = fl[t];
    if (!'ims'.includes(f) || fl.indexOf(f) !== t) {
      throw new SyntaxError(`flag inválida: ${f}`);
    }
  }
  const ic = fl.includes('i');
  const ml = fl.includes('m');
  const dotAll = fl.includes('s');

  const { node, ngroups } = new Parser(src, dotAll).parse();
  if (ic) initCase();

  const ctx = { str: '', len: 0, caps: [], ic, ml };
  const root = build(node, ctx);

  return {
    exec(str, start = 0) {
      const s = String(str);
      ctx.str = s;
      ctx.len = s.length;
      let from = Math.floor(Number(start)) || 0;
      if (from < 0) from = 0;
      for (let p = from; p <= s.length; p++) {
        ctx.caps = new Array(ngroups + 1);
        let end = -1;
        if (root(p, (e) => {
          end = e;
          return true;
        })) {
          const captures = [s.slice(p, end)];
          for (let g = 1; g <= ngroups; g++) {
            const c = ctx.caps[g];
            captures.push(c ? s.slice(c[0], c[1]) : undefined);
          }
          return { index: p, end, captures };
        }
      }
      return null;
    },
  };
}
