// Motor de expressões regulares escrito do zero.
// Semântica de backtracking do ECMAScript (modo não-Unicode), implementada
// com continuações (CPS): cada nó recebe (posição, capturas, k) e devolve o
// resultado da continuação final ou null em caso de falha.

const INF = Infinity;

// ---------------------------------------------------------------------------
// Classes de caracteres (trabalham com códigos de unidades UTF-16)
// ---------------------------------------------------------------------------

const isDigitCode = (c) => c >= 48 && c <= 57;
const isLetterCode = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isWordCode = (c) => isDigitCode(c) || isLetterCode(c) || c === 95;
const isLineTerm = (c) => c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
const SPACE_CODES = new Set([
  9, 10, 11, 12, 13, 32, 0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
]);
const isSpaceCode = (c) => SPACE_CODES.has(c) || (c >= 0x2000 && c <= 0x200a);
const isDecChar = (ch) => ch !== undefined && ch >= '0' && ch <= '9' && ch.length === 1;

function hexVal(c) {
  if (c >= 48 && c <= 57) return c - 48;
  if (c >= 65 && c <= 70) return c - 55;
  if (c >= 97 && c <= 102) return c - 87;
  return -1;
}

// Conversão de caixa de um único caractere; se o resultado tiver mais de uma unidade, devolve o original.
function singleCase(c, method) {
  const s = String.fromCharCode(c)[method]();
  return s.length === 1 ? s.charCodeAt(0) : c;
}

// Canonicalize do ECMAScript (modo não-Unicode).
function canon(c) {
  const u = singleCase(c, 'toUpperCase');
  return c >= 128 && u < 128 ? c : u;
}

// Verdadeiro se o caractere pertence ao conjunto, considerando variantes de caixa quando `icase`.
function setMatches(has, neg, icase, c) {
  let found = has(c);
  if (!found && icase) {
    const cc = canon(c);
    const lowerCanon = singleCase(canon(c), 'toLowerCase');
    const cands = [singleCase(c, 'toLowerCase'), singleCase(c, 'toUpperCase'), lowerCanon, cc];
    for (const v of cands) {
      if (v !== c && canon(v) === cc && has(v)) {
        found = true;
        break;
      }
    }
  }
  return found !== neg;
}

// ---------------------------------------------------------------------------
// Pré-varredura: conta grupos de captura (necessário para decidir \N)
// ---------------------------------------------------------------------------

function countGroups(src) {
  let n = 0;
  let inClass = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') { i++; continue; }
    if (inClass) {
      if (c === ']') inClass = false;
      continue;
    }
    if (c === '[') inClass = true;
    else if (c === '(' && src[i + 1] !== '?') n++;
  }
  return n;
}

// ---------------------------------------------------------------------------
// Analisador: padrão -> AST
// ---------------------------------------------------------------------------

const lit = (code) => ({ type: 'set', has: (x) => x === code, neg: false });

class Parser {
  constructor(src, totalGroups, flags) {
    this.src = src;
    this.pos = 0;
    this.totalGroups = totalGroups;
    this.groupsSeen = 0;
    this.flags = flags;
  }

  err(msg) {
    return new SyntaxError(`${msg} em /${this.src}/ (posição ${this.pos})`);
  }

  parse() {
    const node = this.parseDisjunction();
    if (this.pos < this.src.length) throw this.err('parêntese de fechamento sobrando');
    return node;
  }

  parseDisjunction() {
    const alts = [this.parseAlternative()];
    while (this.src[this.pos] === '|') {
      this.pos++;
      alts.push(this.parseAlternative());
    }
    return alts.length === 1 ? alts[0] : { type: 'alt', alts };
  }

  parseAlternative() {
    const items = [];
    while (this.pos < this.src.length && this.src[this.pos] !== '|' && this.src[this.pos] !== ')') {
      items.push(this.parseTerm());
    }
    return { type: 'seq', items };
  }

  expectClose() {
    if (this.src[this.pos] !== ')') throw this.err('parêntese não fechado');
    this.pos++;
  }

  parseTerm() {
    const src = this.src;
    const c = src[this.pos];

    // Asserções: não quantificáveis (o quantificador seguinte gera erro "nada para repetir").
    if (c === '^' || c === '$') {
      this.pos++;
      return { type: 'assert', kind: c };
    }
    if (c === '\\' && (src[this.pos + 1] === 'b' || src[this.pos + 1] === 'B')) {
      const kind = src[this.pos + 1];
      this.pos += 2;
      return { type: 'assert', kind };
    }

    const g0 = this.groupsSeen;
    let atom;
    if (c === '(') {
      if (src[this.pos + 1] === '?') {
        const t = src[this.pos + 2];
        if (t === ':') {
          this.pos += 3;
          atom = this.parseDisjunction();
          this.expectClose();
        } else if (t === '=' || t === '!') {
          this.pos += 3;
          const body = this.parseDisjunction();
          this.expectClose();
          atom = { type: 'look', neg: t === '!', body };
        } else {
          throw this.err('grupo não suportado');
        }
      } else {
        this.pos++;
        const idx = ++this.groupsSeen;
        const body = this.parseDisjunction();
        this.expectClose();
        atom = { type: 'group', idx, body };
      }
    } else if (c === '.') {
      this.pos++;
      const dotAll = this.flags.s;
      atom = { type: 'set', has: dotAll ? () => true : (x) => !isLineTerm(x), neg: false };
    } else if (c === '[') {
      atom = this.parseClass();
    } else if (c === '\\') {
      atom = this.parseEscapeTerm();
    } else if (c === '*' || c === '+' || c === '?') {
      throw this.err('nada para repetir');
    } else if (c === '{') {
      if (this.bracesAt(this.pos)) throw this.err('nada para repetir');
      this.pos++;
      atom = lit(123);
    } else {
      this.pos++;
      atom = lit(c.charCodeAt(0));
    }

    const q = this.parseQuantifier();
    if (!q) return atom;
    let greedy = true;
    if (src[this.pos] === '?') {
      greedy = false;
      this.pos++;
    }
    return {
      type: 'rep', min: q.min, max: q.max, greedy, body: atom,
      p0: g0 + 1, p1: this.groupsSeen,
    };
  }

  // Escape fora de classe: retrorreferência ou caractere/classe.
  parseEscapeTerm() {
    const src = this.src;
    let p = this.pos + 1;
    if (src[p] >= '1' && src[p] <= '9') {
      while (isDecChar(src[p])) p++;
      const num = Number(src.slice(this.pos + 1, p));
      if (num <= this.totalGroups) {
        this.pos = p;
        return { type: 'backref', n: num };
      }
      if (p === this.pos + 2) throw this.err('retrorreferência a grupo inexistente');
    }
    return this.toNode(this.escapeAtom(false));
  }

  toNode(e) {
    if (e.ch !== undefined) return lit(e.ch);
    return { type: 'set', has: e.has, neg: false };
  }

  bracesAt(p) {
    const s = this.src;
    if (s[p] !== '{') return null;
    let q = p + 1;
    const d1 = q;
    while (isDecChar(s[q])) q++;
    if (q === d1) return null;
    const min = Number(s.slice(d1, q));
    let max = min;
    if (s[q] === ',') {
      q++;
      const d2 = q;
      while (isDecChar(s[q])) q++;
      max = q === d2 ? INF : Number(s.slice(d2, q));
    }
    if (s[q] !== '}') return null;
    return { min, max, end: q + 1 };
  }

  parseQuantifier() {
    const c = this.src[this.pos];
    if (c === '*') { this.pos++; return { min: 0, max: INF }; }
    if (c === '+') { this.pos++; return { min: 1, max: INF }; }
    if (c === '?') { this.pos++; return { min: 0, max: 1 }; }
    if (c === '{') {
      const r = this.bracesAt(this.pos);
      if (r) {
        if (r.max < r.min) throw this.err('quantificador fora de ordem');
        this.pos = r.end;
        return { min: r.min, max: r.max };
      }
    }
    return null;
  }

  // Lê um escape (pos aponta para a barra). Devolve {ch} ou {has}.
  escapeAtom(inClass) {
    const src = this.src;
    this.pos++;
    const n = src[this.pos];
    if (n === undefined) throw this.err('barra invertida no fim do padrão');
    this.pos++;
    switch (n) {
      case 'd': return { has: isDigitCode };
      case 'D': return { has: (c) => !isDigitCode(c) };
      case 'w': return { has: isWordCode };
      case 'W': return { has: (c) => !isWordCode(c) };
      case 's': return { has: isSpaceCode };
      case 'S': return { has: (c) => !isSpaceCode(c) };
      case 'f': return { ch: 12 };
      case 'n': return { ch: 10 };
      case 'r': return { ch: 13 };
      case 't': return { ch: 9 };
      case 'v': return { ch: 11 };
      case 'b': return { ch: 8 };
      case 'c': {
        const code = src.charCodeAt(this.pos);
        if (isLetterCode(code) || (inClass && (isDigitCode(code) || code === 95))) {
          this.pos++;
          return { ch: code % 32 };
        }
        this.pos--; // a barra vira literal; o 'c' é lido depois
        return { ch: 92 };
      }
      case 'x': {
        const v = this.hex(2);
        return { ch: v >= 0 ? v : 120 };
      }
      case 'u': {
        const v = this.hex(4);
        return { ch: v >= 0 ? v : 117 };
      }
      case '0': case '1': case '2': case '3': case '4': case '5': case '6': case '7':
        this.pos--;
        return { ch: this.legacyOctal() };
      default:
        // escape de identidade: qualquer outro caractere representa a si mesmo
        return { ch: n.charCodeAt(0) };
    }
  }

  hex(count) {
    let v = 0;
    for (let k = 0; k < count; k++) {
      const d = hexVal(this.src.charCodeAt(this.pos + k));
      if (d < 0) return -1;
      v = v * 16 + d;
    }
    this.pos += count;
    return v;
  }

  legacyOctal() {
    const s = this.src;
    const first = s.charCodeAt(this.pos) - 48;
    const max = first <= 3 ? 3 : 2;
    let v = 0;
    let len = 0;
    while (len < max) {
      const d = s.charCodeAt(this.pos) - 48;
      if (!(d >= 0 && d <= 7)) break;
      v = v * 8 + d;
      this.pos++;
      len++;
    }
    return v;
  }

  parseClass() {
    const src = this.src;
    this.pos++; // '['
    let neg = false;
    if (src[this.pos] === '^') {
      neg = true;
      this.pos++;
    }
    const parts = [];
    const toPred = (a) => (a.ch !== undefined ? (x) => x === a.ch : a.has);
    for (;;) {
      if (this.pos >= src.length) throw this.err('classe [ não fechada');
      if (src[this.pos] === ']') {
        this.pos++;
        break;
      }
      const a = this.classAtom();
      if (src[this.pos] === '-' && this.pos + 1 < src.length && src[this.pos + 1] !== ']') {
        this.pos++;
        const b = this.classAtom();
        if (a.ch !== undefined && b.ch !== undefined) {
          if (a.ch > b.ch) throw this.err('intervalo fora de ordem');
          const lo = a.ch;
          const hi = b.ch;
          parts.push((x) => x >= lo && x <= hi);
        } else {
          parts.push(toPred(a));
          parts.push((x) => x === 45);
          parts.push(toPred(b));
        }
      } else {
        parts.push(toPred(a));
      }
    }
    const has = (x) => {
      for (const p of parts) if (p(x)) return true;
      return false;
    };
    return { type: 'set', has, neg };
  }

  classAtom() {
    if (this.src[this.pos] === '\\') return this.escapeAtom(true);
    const c = this.src[this.pos];
    this.pos++;
    return { ch: c.charCodeAt(0) };
  }
}

// ---------------------------------------------------------------------------
// Construção dos matchers (CPS com backtracking)
// ---------------------------------------------------------------------------

function seqOf(ms) {
  if (ms.length === 0) return (i, caps, k) => k(i, caps);
  if (ms.length === 1) return ms[0];
  const head = ms[0];
  const tail = seqOf(ms.slice(1));
  return (i, caps, k) => head(i, caps, (j, c2) => tail(j, c2, k));
}

// Zera as capturas dos grupos p0..p1 (início de cada iteração de quantificador).
function clearGroups(caps, p0, p1) {
  if (p1 < p0) return caps;
  const nc = caps.slice();
  for (let g = p0; g <= p1; g++) nc[g] = undefined;
  return nc;
}

function build(node, ctx, flags, total) {
  switch (node.type) {
    case 'seq':
      return seqOf(node.items.map((n) => build(n, ctx, flags, total)));

    case 'alt': {
      const ms = node.alts.map((n) => build(n, ctx, flags, total));
      return (i, caps, k) => {
        for (const m of ms) {
          const r = m(i, caps, k);
          if (r !== null) return r;
        }
        return null;
      };
    }

    case 'set': {
      const { has, neg } = node;
      return (i, caps, k) => {
        if (i < ctx.s.length && setMatches(has, neg, flags.i, ctx.s.charCodeAt(i))) {
          return k(i + 1, caps);
        }
        return null;
      };
    }

    case 'group': {
      const body = build(node.body, ctx, flags, total);
      const idx = node.idx;
      return (i, caps, k) => body(i, caps, (j, c2) => {
        const nc = c2.slice();
        nc[idx] = [i, j];
        return k(j, nc);
      });
    }

    case 'look': {
      const body = build(node.body, ctx, flags, total);
      if (!node.neg) {
        return (i, caps, k) => {
          const r = body(i, caps, (j, c2) => ({ j, c2 }));
          return r === null ? null : k(i, r.c2);
        };
      }
      return (i, caps, k) => (body(i, caps, () => true) !== null ? null : k(i, caps));
    }

    case 'backref': {
      const n = node.n;
      return (i, caps, k) => {
        const g = caps[n];
        if (g === undefined) return k(i, caps);
        const s = ctx.s;
        const len = g[1] - g[0];
        if (i + len > s.length) return null;
        for (let t = 0; t < len; t++) {
          const a = s.charCodeAt(g[0] + t);
          const b = s.charCodeAt(i + t);
          if (a !== b && !(flags.i && canon(a) === canon(b))) return null;
        }
        return k(i + len, caps);
      };
    }

    case 'assert': {
      const kind = node.kind;
      return (i, caps, k) => {
        const s = ctx.s;
        let ok;
        if (kind === '^') {
          ok = i === 0 || (flags.m && isLineTerm(s.charCodeAt(i - 1)));
        } else if (kind === '$') {
          ok = i === s.length || (flags.m && isLineTerm(s.charCodeAt(i)));
        } else {
          const a = i > 0 && isWordCode(s.charCodeAt(i - 1));
          const b = i < s.length && isWordCode(s.charCodeAt(i));
          ok = (a !== b) === (kind === 'b');
        }
        return ok ? k(i, caps) : null;
      };
    }

    case 'rep': {
      const { min, max, greedy, p0, p1 } = node;

      // Caso rápido: corpo é um único caractere sem capturas (iterativo, sem recursão profunda).
      if (node.body.type === 'set') {
        const { has, neg } = node.body;
        const mt = (p) => setMatches(has, neg, flags.i, ctx.s.charCodeAt(p));
        return (i, caps, k) => {
          const lim = Math.min(max, ctx.s.length - i);
          if (greedy) {
            let cnt = 0;
            while (cnt < lim && mt(i + cnt)) cnt++;
            for (let c = cnt; c >= min; c--) {
              const r = k(i + c, caps);
              if (r !== null) return r;
            }
            return null;
          }
          let cnt = 0;
          while (cnt < min) {
            if (cnt >= lim || !mt(i + cnt)) return null;
            cnt++;
          }
          for (;;) {
            const r = k(i + cnt, caps);
            if (r !== null) return r;
            if (cnt >= lim || !mt(i + cnt)) return null;
            cnt++;
          }
        };
      }

      const body = build(node.body, ctx, flags, total);
      const attempt = (i, caps, k, mn, mx) => {
        if (mx === 0) return k(i, caps);
        const inner = clearGroups(caps, p0, p1);
        const d = (j, c2) => {
          if (mn === 0 && j === i) return null; // iteração vazia após o mínimo: rejeita
          return attempt(j, c2, k, mn === 0 ? 0 : mn - 1, mx === INF ? INF : mx - 1);
        };
        if (mn !== 0) return body(i, inner, d);
        if (!greedy) {
          const z = k(i, caps);
          return z !== null ? z : body(i, inner, d);
        }
        const z = body(i, inner, d);
        return z !== null ? z : k(i, caps);
      };
      return (i, caps, k) => attempt(i, caps, k, min, max);
    }

    default:
      throw new Error(`nó desconhecido: ${node.type}`);
  }
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

export function compile(pattern, flags = '') {
  const src = String(pattern);
  const fl = String(flags);
  const parsedFlags = { i: false, m: false, s: false };
  for (const f of fl) {
    if (!'ims'.includes(f)) throw new SyntaxError(`flag desconhecida: ${f}`);
    if (parsedFlags[f]) throw new SyntaxError(`flag repetida: ${f}`);
    parsedFlags[f] = true;
  }

  const total = countGroups(src);
  const parser = new Parser(src, total, parsedFlags);
  const ast = parser.parse();
  const ctx = { s: '' };
  const matcher = build(ast, ctx, parsedFlags, total);
  const groupCount = parser.groupsSeen;

  return {
    source: src,
    flags: fl,
    groupCount,
    exec(str, start = 0) {
      const s = String(str);
      ctx.s = s;
      let i = Math.trunc(Number(start)) || 0;
      if (i < 0) i = 0;
      const done = (j, c) => ({ end: j, caps: c });
      for (; i <= s.length; i++) {
        const r = matcher(i, new Array(groupCount + 1).fill(undefined), done);
        if (r !== null) {
          const captures = [s.slice(i, r.end)];
          for (let g = 1; g <= groupCount; g++) {
            const cap = r.caps[g];
            captures.push(cap === undefined ? undefined : s.slice(cap[0], cap[1]));
          }
          return { index: i, end: r.end, captures };
        }
      }
      return null;
    },
  };
}
