// Motor de expressões regulares por backtracking (semântica do JS, modo não-Unicode).
import { Worker, isMainThread } from 'node:worker_threads';

const isDigit = (c) => c >= 48 && c <= 57;
const isWordCode = (c) =>
  (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isLineTerm = (c) => c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
const isSpaceCode = (c) =>
  c === 9 || c === 10 || c === 11 || c === 12 || c === 13 || c === 32 || c === 0xa0 ||
  c === 0x1680 || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 ||
  c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff;

// Canonicalize (modo não-Unicode, ignoreCase)
let CANON = null;
let INVERSE = null;
function buildCanon() {
  if (CANON) return;
  CANON = new Uint16Array(65536);
  for (let c = 0; c < 65536; c++) {
    const u = String.fromCharCode(c).toUpperCase();
    if (u.length !== 1) { CANON[c] = c; continue; }
    const cu = u.charCodeAt(0);
    CANON[c] = c >= 128 && cu < 128 ? c : cu;
  }
  INVERSE = new Map();
  for (let c = 0; c < 65536; c++) {
    const k = CANON[c];
    let arr = INVERSE.get(k);
    if (!arr) INVERSE.set(k, (arr = []));
    arr.push(c);
  }
}

const isHex = (ch) => ch !== undefined && '0123456789abcdefABCDEF'.includes(ch) && ch !== '';
const isOctal = (ch) => ch !== undefined && ch >= '0' && ch <= '7' && ch.length === 1;

const CLASS_ESC = {
  d: { fn: isDigit, neg: false },
  D: { fn: isDigit, neg: true },
  w: { fn: isWordCode, neg: false },
  W: { fn: isWordCode, neg: true },
  s: { fn: isSpaceCode, neg: false },
  S: { fn: isSpaceCode, neg: true },
};

function countGroups(p) {
  let n = 0;
  const names = new Map();
  let inClass = false;
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === '\\') { i++; continue; }
    if (inClass) { if (ch === ']') inClass = false; continue; }
    if (ch === '[') { inClass = true; continue; }
    if (ch === '(') {
      if (p[i + 1] !== '?') n++;
      else if (p[i + 2] === '<' && p[i + 3] !== '=' && p[i + 3] !== '!') {
        n++;
        const close = p.indexOf('>', i + 3);
        if (close > 0) names.set(p.slice(i + 3, close), n);
      }
    }
  }
  return { n, names };
}

class Parser {
  constructor(src, flags) {
    this.s = src;
    this.p = 0;
    this.flags = flags;
    const { n, names } = countGroups(src);
    this.totalGroups = n;
    this.names = names;
    this.groupIndex = 0;
  }
  err(msg) { throw new SyntaxError(`Invalid regular expression: /${this.s}/: ${msg}`); }
  peek(o = 0) { return this.s[this.p + o]; }
  eof() { return this.p >= this.s.length; }

  parse() {
    const node = this.disjunction();
    if (!this.eof()) {
      if (this.peek() === ')') this.err('Unmatched )');
      this.err('Unexpected character');
    }
    return node;
  }

  disjunction() {
    const alts = [this.alternative()];
    while (this.peek() === '|') { this.p++; alts.push(this.alternative()); }
    return alts.length === 1 ? alts[0] : { type: 'alt', alts };
  }

  alternative() {
    const items = [];
    while (!this.eof() && this.peek() !== '|' && this.peek() !== ')') items.push(this.term());
    return { type: 'seq', items };
  }

  tryQuantifier() {
    const ch = this.peek();
    let min, max;
    const start = this.p;
    if (ch === '*') { min = 0; max = Infinity; this.p++; }
    else if (ch === '+') { min = 1; max = Infinity; this.p++; }
    else if (ch === '?') { min = 0; max = 1; this.p++; }
    else if (ch === '{') {
      let q = this.p + 1;
      let a = '';
      while (isDigit(this.s.charCodeAt(q))) a += this.s[q++];
      if (!a) return null;
      min = Number(a);
      if (this.s[q] === '}') { max = min; q++; }
      else if (this.s[q] === ',') {
        q++;
        let b = '';
        while (isDigit(this.s.charCodeAt(q))) b += this.s[q++];
        if (this.s[q] !== '}') return null;
        q++;
        max = b ? Number(b) : Infinity;
      } else return null;
      this.p = q;
      if (min > max) { this.p = start; this.err('numbers out of order in {} quantifier'); }
    } else return null;
    let greedy = true;
    if (this.peek() === '?') { greedy = false; this.p++; }
    return { min, max, greedy };
  }

  term() {
    const ch = this.peek();
    // asserções
    if (ch === '^') { this.p++; return this.noQuant({ type: 'bol' }); }
    if (ch === '$') { this.p++; return this.noQuant({ type: 'eol' }); }
    if (ch === '\\' && (this.peek(1) === 'b' || this.peek(1) === 'B')) {
      this.p += 2;
      return this.noQuant({ type: 'wordb', neg: ch && this.s[this.p - 1] === 'B' });
    }
    if (ch === '(' && this.peek(1) === '?' && this.peek(2) === '<' && (this.peek(3) === '=' || this.peek(3) === '!')) {
      const neg = this.peek(3) === '!';
      this.p += 4;
      const before = this.groupIndex;
      const body = this.disjunction();
      if (this.peek() !== ')') this.err('Unterminated group');
      this.p++;
      return this.noQuant({ type: 'lookbehind', neg, body, gStart: before, gEnd: this.groupIndex });
    }
    const before = this.groupIndex;
    const atom = this.atom();
    const q = this.tryQuantifier();
    if (!q) return atom;
    return { type: 'rep', ...q, atom, gStart: before, gEnd: this.groupIndex };
  }

  noQuant(node) {
    const save = this.p;
    if (this.tryQuantifier()) { this.p = save; this.err('Nothing to repeat'); }
    return node;
  }

  atom() {
    const ch = this.peek();
    const c = this.s.charCodeAt(this.p);
    if (ch === '.') { this.p++; return { type: 'dot' }; }
    if (ch === '(') {
      this.p++;
      let node;
      if (this.peek() === '?') {
        const t = this.peek(1);
        if (t === ':') {
          this.p += 2;
          node = { type: 'ncgroup', body: this.disjunction() };
        } else if (t === '=' || t === '!') {
          this.p += 2;
          const before = this.groupIndex;
          const body = this.disjunction();
          node = { type: 'look', neg: t === '!', body, gStart: before, gEnd: this.groupIndex };
        } else if (t === '<') {
          const close = this.s.indexOf('>', this.p + 2);
          if (close < 0 || close === this.p + 2) this.err('Invalid capture group name');
          this.p = close + 1;
          const idx = ++this.groupIndex;
          node = { type: 'group', idx, body: this.disjunction() };
        } else this.err('Invalid group');
      } else {
        const idx = ++this.groupIndex;
        node = { type: 'group', idx, body: this.disjunction() };
      }
      if (this.peek() !== ')') this.err('Unterminated group');
      this.p++;
      return node;
    }
    if (ch === '[') return this.charClass();
    if (ch === '\\') return this.atomEscape();
    if (ch === '*' || ch === '+' || ch === '?') this.err('Nothing to repeat');
    if (ch === '{') {
      if (this.tryQuantifier()) this.err('Nothing to repeat');
      this.p++;
      return { type: 'char', c };
    }
    this.p++;
    return { type: 'char', c };
  }

  atomEscape() {
    this.p++; // '\'
    if (this.eof()) this.err('\\ at end of pattern');
    const ch = this.peek();
    const c = this.s.charCodeAt(this.p);
    if (ch >= '1' && ch <= '9') {
      let q = this.p;
      let num = '';
      while (isDigit(this.s.charCodeAt(q))) num += this.s[q++];
      const n = Number(num);
      if (n <= this.totalGroups) { this.p = q; return { type: 'backref', idx: n }; }
      this.err('Invalid escape (reference to nonexistent group)');
    }
    if (ch === 'k' && this.names.size > 0) {
      if (this.peek(1) !== '<') this.err('Invalid named reference');
      const close = this.s.indexOf('>', this.p + 2);
      if (close < 0) this.err('Invalid named reference');
      const name = this.s.slice(this.p + 2, close);
      if (!this.names.has(name)) this.err('Invalid named capture referenced');
      this.p = close + 1;
      return { type: 'backref', idx: this.names.get(name) };
    }
    if (CLASS_ESC[ch]) { this.p++; return { type: 'set', set: { ranges: [], fns: [CLASS_ESC[ch]] }, negate: false }; }
    return { type: 'char', c: this.charEscape(false) };
  }

  // Lê o escape de caractere (após '\'), avançando p; devolve o código.
  charEscape(inClass) {
    const ch = this.peek();
    const c = this.s.charCodeAt(this.p);
    this.p++;
    switch (ch) {
      case 'n': return 10;
      case 't': return 9;
      case 'r': return 13;
      case 'f': return 12;
      case 'v': return 11;
      case 'b': if (inClass) return 8; break;
      case 'c': {
        const nx = this.s.charCodeAt(this.p);
        if ((nx >= 65 && nx <= 90) || (nx >= 97 && nx <= 122) || (inClass && (isDigit(nx) || nx === 95))) {
          this.p++;
          return nx % 32;
        }
        this.p--; // '\c' => '\' literal, 'c' processado depois
        return 92;
      }
      case 'x': {
        if (isHex(this.s[this.p]) && isHex(this.s[this.p + 1])) {
          const v = parseInt(this.s.substr(this.p, 2), 16);
          this.p += 2;
          return v;
        }
        return 120;
      }
      case 'u': {
        const h = this.s.substr(this.p, 4);
        if (h.length === 4 && [...h].every(isHex)) { this.p += 4; return parseInt(h, 16); }
        return 117;
      }
      case '0': case '1': case '2': case '3': case '4': case '5': case '6': case '7': {
        if (ch === '0' && !isDigit(this.s.charCodeAt(this.p))) return 0;
        // octal legado
        let v = c - 48;
        if (isOctal(this.s[this.p])) {
          v = v * 8 + (this.s.charCodeAt(this.p++) - 48);
          if (c <= 51 && isOctal(this.s[this.p])) v = v * 8 + (this.s.charCodeAt(this.p++) - 48);
        }
        return v;
      }
    }
    return c;
  }

  charClass() {
    this.p++; // '['
    let negate = false;
    if (this.peek() === '^') { negate = true; this.p++; }
    const set = { ranges: [], fns: [] };
    const addAtom = (a) => { if (a.fn) set.fns.push(a.fn); else set.ranges.push([a.c, a.c]); };
    while (true) {
      if (this.eof()) this.err('Unterminated character class');
      if (this.peek() === ']') { this.p++; break; }
      const a = this.classAtom();
      if (this.peek() === '-' && this.peek(1) !== undefined && this.peek(1) !== ']') {
        this.p++;
        const b = this.classAtom();
        if (a.fn || b.fn) { addAtom(a); set.ranges.push([45, 45]); addAtom(b); continue; }
        if (a.c > b.c) this.err('Range out of order in character class');
        set.ranges.push([a.c, b.c]);
        continue;
      }
      addAtom(a);
    }
    return { type: 'set', set, negate };
  }

  classAtom() {
    const ch = this.peek();
    if (ch === '\\') {
      this.p++;
      if (this.eof()) this.err('\\ at end of pattern');
      const e = this.peek();
      if (CLASS_ESC[e]) { this.p++; return { fn: CLASS_ESC[e] }; }
      if (e === '-') { this.p++; return { c: 45 }; }
      if (e === '8' || e === '9') { this.p++; return { c: e.charCodeAt(0) }; }
      return { c: this.charEscape(true) };
    }
    this.p++;
    return { c: ch.charCodeAt(0) };
  }
}

function makeSetTest(set, negate, icase) {
  const { ranges, fns } = set;
  const raw = (c) => {
    for (let r = 0; r < ranges.length; r++) if (c >= ranges[r][0] && c <= ranges[r][1]) return true;
    for (let f = 0; f < fns.length; f++) if (fns[f].fn(c) !== fns[f].neg) return true;
    return false;
  };
  let test = raw;
  if (icase) {
    test = (c) => {
      if (raw(c)) return true;
      const list = INVERSE.get(CANON[c]);
      for (let k = 0; k < list.length; k++) if (list[k] !== c && raw(list[k])) return true;
      return false;
    };
  }
  return negate ? (c) => !test(c) : test;
}

export function compile(pattern, flags = '') {
  pattern = String(pattern);
  flags = String(flags);
  let icase = false, multiline = false, dotAll = false;
  for (const f of flags) {
    if (f === 'i' && !icase) icase = true;
    else if (f === 'm' && !multiline) multiline = true;
    else if (f === 's' && !dotAll) dotAll = true;
    else throw new SyntaxError(`Invalid regular expression flags '${flags}'`);
  }
  if (icase) buildCanon();
  const parser = new Parser(pattern, flags);
  const ast = parser.parse();
  const nGroups = parser.totalGroups;

  let str = '';
  let len = 0;
  let caps = null;

  const isWordAt = (i) => i >= 0 && i < len && isWordCode(str.charCodeAt(i));

  // Retorna função de teste de um caractere se o nó for de um único caractere sem capturas.
  function charTest(node) {
    if (node.type === 'char') {
      const c = node.c;
      if (icase) { const cc = CANON[c]; return (x) => CANON[x] === cc; }
      return (x) => x === c;
    }
    if (node.type === 'dot') return dotAll ? () => true : (x) => !isLineTerm(x);
    if (node.type === 'set') return makeSetTest(node.set, node.negate, icase);
    return null;
  }

  function comp(node) {
    switch (node.type) {
      case 'char': case 'dot': case 'set': {
        const t = charTest(node);
        return (i, k) => i < len && t(str.charCodeAt(i)) && k(i + 1);
      }
      case 'seq': {
        const ms = node.items.map(comp);
        if (ms.length === 0) return (i, k) => k(i);
        let m = ms[ms.length - 1];
        for (let j = ms.length - 2; j >= 0; j--) {
          const a = ms[j], b = m;
          m = (i, k) => a(i, (x) => b(x, k));
        }
        return m;
      }
      case 'alt': {
        const ms = node.alts.map(comp);
        return (i, k) => {
          for (let j = 0; j < ms.length; j++) if (ms[j](i, k)) return true;
          return false;
        };
      }
      case 'ncgroup': return comp(node.body);
      case 'group': {
        const body = comp(node.body);
        const si = node.idx * 2, ei = si + 1;
        return (i, k) => body(i, (j) => {
          const ps = caps[si], pe = caps[ei];
          caps[si] = i; caps[ei] = j;
          if (k(j)) return true;
          caps[si] = ps; caps[ei] = pe;
          return false;
        });
      }
      case 'backref': {
        const si = node.idx * 2, ei = si + 1;
        return (i, k) => {
          const s = caps[si], e = caps[ei];
          if (s < 0 || e < 0) return k(i);
          const n = e - s;
          if (i + n > len) return false;
          if (icase) {
            for (let j = 0; j < n; j++) if (CANON[str.charCodeAt(s + j)] !== CANON[str.charCodeAt(i + j)]) return false;
          } else {
            for (let j = 0; j < n; j++) if (str.charCodeAt(s + j) !== str.charCodeAt(i + j)) return false;
          }
          return k(i + n);
        };
      }
      case 'bol':
        return (i, k) => (i === 0 || (multiline && isLineTerm(str.charCodeAt(i - 1)))) && k(i);
      case 'eol':
        return (i, k) => (i === len || (multiline && isLineTerm(str.charCodeAt(i)))) && k(i);
      case 'wordb': {
        const neg = node.neg;
        return (i, k) => ((isWordAt(i - 1) !== isWordAt(i)) !== neg) && k(i);
      }
      case 'look': {
        const body = comp(node.body);
        const neg = node.neg;
        return (i, k) => {
          const snap = caps.slice();
          const ok = body(i, () => true);
          if (neg) {
            caps = snap;
            return ok ? false : k(i);
          }
          if (!ok) { caps = snap; return false; }
          if (k(i)) return true;
          caps = snap;
          return false;
        };
      }
      case 'lookbehind': {
        const body = comp(node.body);
        const neg = node.neg;
        return (i, k) => {
          const snap = caps.slice();
          let ok = false;
          for (let j = i; j >= 0 && !ok; j--) ok = body(j, (e) => e === i);
          if (neg) {
            caps = snap;
            return ok ? false : k(i);
          }
          if (!ok) { caps = snap; return false; }
          if (k(i)) return true;
          caps = snap;
          return false;
        };
      }
      case 'rep': return compRep(node);
    }
    throw new Error('nó desconhecido ' + node.type);
  }

  function compRep(node) {
    const { min, max, greedy } = node;
    const t = charTest(node.atom);
    if (t) {
      // caminho rápido: átomo de um caractere, sem capturas
      return (i, k) => {
        let n = 0;
        const lim = Math.min(max, len - i);
        if (greedy) {
          while (n < lim && t(str.charCodeAt(i + n))) n++;
          if (n < min) return false;
          for (; n >= min; n--) if (k(i + n)) return true;
          return false;
        }
        while (n < min) { if (n >= lim || !t(str.charCodeAt(i + n))) return false; n++; }
        while (true) {
          if (k(i + n)) return true;
          if (n >= lim || !t(str.charCodeAt(i + n))) return false;
          n++;
        }
      };
    }
    const atom = comp(node.atom);
    const cs = node.gStart * 2 + 2, ce = node.gEnd * 2 + 2;
    const rm = (mn, mx, i, k) => {
      if (mx === 0) return k(i);
      const d = (y) => {
        if (mn === 0 && y === i) return false;
        return rm(mn === 0 ? 0 : mn - 1, mx - 1, y, k);
      };
      let saved = null;
      if (ce > cs) {
        saved = caps.slice(cs, ce);
        for (let j = cs; j < ce; j++) caps[j] = -1;
      }
      const restore = () => { if (saved) for (let j = cs; j < ce; j++) caps[j] = saved[j - cs]; };
      if (mn > 0) {
        if (atom(i, d)) return true;
        restore();
        return false;
      }
      if (greedy) {
        if (atom(i, d)) return true;
        restore();
        return k(i);
      }
      restore();
      if (k(i)) return true;
      if (saved) for (let j = cs; j < ce; j++) caps[j] = -1;
      if (atom(i, d)) return true;
      restore();
      return false;
    };
    return (i, k) => rm(min, max, i, k);
  }

  const matcher = comp(ast);

  return {
    source: pattern,
    flags,
    exec(input, start = 0) {
      try {
        return run(input, start);
      } catch (e) {
        // backtracking muito profundo: refaz em uma thread com pilha grande
        if (e instanceof RangeError && isMainThread) return execBigStack(pattern, flags, String(input), start);
        throw e;
      }
    },
  };

  function run(input, start) {
      str = String(input);
      len = str.length;
      start = Math.max(0, Math.trunc(Number(start)) || 0);
      for (let s = start; s <= len; s++) {
        caps = new Array(nGroups * 2 + 2).fill(-1);
        let endPos = -1;
        if (matcher(s, (e) => { endPos = e; return true; })) {
          const captures = [str.slice(s, endPos)];
          for (let g = 1; g <= nGroups; g++) {
            const a = caps[g * 2], b = caps[g * 2 + 1];
            captures.push(a < 0 || b < 0 ? undefined : str.slice(a, b));
          }
          return { index: s, end: endPos, captures };
        }
      }
      return null;
  }
}

const WORKER_SRC = `
const { parentPort, workerData } = require('node:worker_threads');
(async () => {
  const { compile } = await import(workerData.url);
  parentPort.on('message', ({ pattern, flags, input, start, sab }) => {
    const i32 = new Int32Array(sab, 0, 2);
    let out;
    try { out = { ok: compile(pattern, flags).exec(input, start) }; }
    catch (e) { out = { err: String(e && e.message) }; }
    const json = Buffer.from(JSON.stringify(out, (k, v) => v === undefined ? null : v));
    const data = new Uint8Array(sab, 8);
    if (json.length > data.length) { i32[1] = -json.length; }
    else { data.set(json); i32[1] = json.length; }
    Atomics.store(i32, 0, 1);
    Atomics.notify(i32, 0);
  });
})();
`;

function execBigStack(pattern, flags, input, start) {
  let size = 1 << 20;
  for (;;) {
    const sab = new SharedArrayBuffer(8 + size + input.length * 6);
    const worker = new Worker(WORKER_SRC, {
      eval: true,
      workerData: { url: import.meta.url },
      resourceLimits: { stackSizeMb: 1024 },
    });
    worker.postMessage({ pattern, flags, input, start, sab });
    const i32 = new Int32Array(sab, 0, 2);
    Atomics.wait(i32, 0, 0);
    worker.terminate();
    const n = i32[1];
    if (n < 0) { size = -n; continue; }
    const out = JSON.parse(Buffer.from(new Uint8Array(sab, 8, n)).toString());
    if (out.err !== undefined) throw new RangeError(out.err);
    const r = out.ok;
    if (r) r.captures = r.captures.map((c) => (c === null ? undefined : c));
    return r;
  }
}
