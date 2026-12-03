// Motor de expressões regulares por backtracking, escrito do zero (semântica do RegExp do JS, modo não-Unicode).

import { Worker, MessageChannel, receiveMessageOnPort, isMainThread, workerData } from 'node:worker_threads';

const isMainOverflowWorker = !isMainThread && workerData && workerData.__regexBigStack === true;

// Executa em uma thread com pilha grande quando a recursão do backtracking estoura a pilha.
function execInBigStack(pattern, flags, str, start) {
  const shared = new Int32Array(new SharedArrayBuffer(4));
  const { port1, port2 } = new MessageChannel();
  const w = new Worker(new URL(import.meta.url), {
    workerData: { __regexBigStack: true, pattern, flags, str, start, port: port2, shared },
    transferList: [port2],
    resourceLimits: { stackSizeMb: 1024 },
  });
  try {
    Atomics.wait(shared, 0, 0);
    const msg = receiveMessageOnPort(port1);
    if (!msg) throw new RangeError('Maximum call stack size exceeded');
    if (msg.message.error) throw new RangeError(msg.message.error);
    return msg.message.result;
  } finally {
    w.terminate();
    port1.close();
  }
}

if (isMainOverflowWorker) {
  const { pattern, flags, str, start, port, shared } = workerData;
  queueMicrotask(() => {
    let out;
    try { out = { result: compile(pattern, flags).execLocal(str, start) }; }
    catch (e) { out = { error: String(e && e.message) }; }
    port.postMessage(out);
    Atomics.store(shared, 0, 1);
    Atomics.notify(shared, 0);
  });
}

const LINE_TERM = (c) => c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
const isDigit = (c) => c >= 48 && c <= 57;
const isWord = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isSpace = (c) =>
  c === 9 || c === 10 || c === 11 || c === 12 || c === 13 || c === 32 || c === 0xa0 || c === 0x1680 ||
  (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f ||
  c === 0x3000 || c === 0xfeff;

// Canonicalize (não-Unicode, ignoreCase)
const canonCache = new Map();
function canon(c) {
  let r = canonCache.get(c);
  if (r !== undefined) return r;
  const ch = String.fromCharCode(c);
  const u = ch.toUpperCase();
  if (u.length !== 1) r = c;
  else {
    const uc = u.charCodeAt(0);
    r = c >= 128 && uc < 128 ? c : uc;
  }
  canonCache.set(c, r);
  return r;
}
let equivGroups = null;
function equivalents(c) {
  if (!equivGroups) {
    equivGroups = new Map();
    for (let x = 0; x <= 0xffff; x++) {
      const k = canon(x);
      let g = equivGroups.get(k);
      if (!g) equivGroups.set(k, (g = []));
      g.push(x);
    }
  }
  return equivGroups.get(canon(c));
}

const classEscape = (ch) => {
  switch (ch) {
    case 'd': return isDigit;
    case 'D': return (c) => !isDigit(c);
    case 'w': return isWord;
    case 'W': return (c) => !isWord(c);
    case 's': return isSpace;
    case 'S': return (c) => !isSpace(c);
  }
  return null;
};

function countGroups(p) {
  let n = 0;
  let inClass = false;
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === '\\') { i++; continue; }
    if (inClass) { if (ch === ']') inClass = false; continue; }
    if (ch === '[') inClass = true;
    else if (ch === '(' && p[i + 1] !== '?') n++;
  }
  return n;
}

class Parser {
  constructor(pattern, flags) {
    this.p = pattern;
    this.i = 0;
    this.flags = flags;
    this.totalGroups = countGroups(pattern);
    this.groupCount = 0;
  }
  err(msg) { throw new SyntaxError(`Invalid regular expression: /${this.p}/: ${msg}`); }
  eof() { return this.i >= this.p.length; }
  peek() { return this.p[this.i]; }

  parse() {
    const node = this.parseAlt();
    if (!this.eof()) this.err(this.peek() === ')' ? 'Unmatched \')\'' : 'Unexpected character');
    return node;
  }
  parseAlt() {
    const alts = [this.parseSeq()];
    while (this.peek() === '|') { this.i++; alts.push(this.parseSeq()); }
    return alts.length === 1 ? alts[0] : { type: 'alt', alts };
  }
  parseSeq() {
    const items = [];
    while (!this.eof() && this.peek() !== '|' && this.peek() !== ')') {
      items.push(this.parseTerm());
    }
    return { type: 'seq', items };
  }
  tryQuantBraces(pos) {
    // retorna {min,max,len} ou null
    const p = this.p;
    let j = pos + 1;
    let a = '';
    while (j < p.length && isDigit(p.charCodeAt(j))) a += p[j++];
    if (!a) return null;
    let min = Number(a), max = min;
    if (p[j] === ',') {
      j++;
      let b = '';
      while (j < p.length && isDigit(p.charCodeAt(j))) b += p[j++];
      max = b ? Number(b) : Infinity;
    }
    if (p[j] !== '}') return null;
    return { min, max, len: j + 1 - pos };
  }
  parseTerm() {
    const ch = this.peek();
    const groupStart = this.groupCount;
    let atom;
    let quantifiable = true;
    if (ch === '^') { this.i++; atom = { type: 'bol' }; quantifiable = false; }
    else if (ch === '$') { this.i++; atom = { type: 'eol' }; quantifiable = false; }
    else if (ch === '\\' && (this.p[this.i + 1] === 'b' || this.p[this.i + 1] === 'B')) {
      atom = { type: 'wordb', neg: this.p[this.i + 1] === 'B' };
      this.i += 2;
      quantifiable = false;
    } else if (ch === '(') {
      this.i++;
      if (this.peek() === '?') {
        const k = this.p[this.i + 1];
        if (k === ':') {
          this.i += 2;
          atom = this.parseAlt();
        } else if (k === '=' || k === '!') {
          this.i += 2;
          atom = { type: 'look', neg: k === '!', body: this.parseAlt() };
        } else this.err('Invalid group');
      } else {
        const idx = ++this.groupCount;
        atom = { type: 'group', idx, body: this.parseAlt() };
      }
      if (this.peek() !== ')') this.err('Unterminated group');
      this.i++;
    } else if (ch === '*' || ch === '+' || ch === '?') {
      this.err('Nothing to repeat');
    } else if (ch === '{') {
      if (this.tryQuantBraces(this.i)) this.err('Nothing to repeat');
      this.i++;
      atom = { type: 'char', c: 123 };
    } else if (ch === '[') {
      atom = this.parseClass();
    } else if (ch === '.') {
      this.i++;
      atom = { type: 'dot' };
    } else if (ch === '\\') {
      atom = this.parseAtomEscape();
    } else {
      this.i++;
      atom = { type: 'char', c: ch.charCodeAt(0) };
    }
    // quantificador
    const q = this.peek();
    let min, max, len = 0;
    if (q === '*') { min = 0; max = Infinity; len = 1; }
    else if (q === '+') { min = 1; max = Infinity; len = 1; }
    else if (q === '?') { min = 0; max = 1; len = 1; }
    else if (q === '{') {
      const r = this.tryQuantBraces(this.i);
      if (r) { min = r.min; max = r.max; len = r.len; }
    }
    if (!len) return atom;
    if (!quantifiable) this.err('Nothing to repeat');
    this.i += len;
    if (min > max) this.err('numbers out of order in {} quantifier');
    let greedy = true;
    if (this.peek() === '?') { greedy = false; this.i++; }
    return { type: 'quant', body: atom, min, max, greedy, gFrom: groupStart + 1, gTo: this.groupCount };
  }
  readHex(n) {
    const s = this.p.substr(this.i, n);
    if (s.length !== n) return -1;
    let v = 0;
    for (const ch of s) {
      const c = ch.charCodeAt(0);
      let d;
      if (c >= 48 && c <= 57) d = c - 48;
      else if (c >= 97 && c <= 102) d = c - 87;
      else if (c >= 65 && c <= 70) d = c - 55;
      else return -1;
      v = v * 16 + d;
    }
    this.i += n;
    return v;
  }
  // escape de caractere (após '\\', this.i aponta para o caractere do escape). Retorna código.
  charEscape(inClass) {
    const ch = this.p[this.i++];
    switch (ch) {
      case 'n': return 10;
      case 't': return 9;
      case 'r': return 13;
      case 'f': return 12;
      case 'v': return 11;
      case 'b': return 8; // só em classe
      case '0':
        if (!isDigit(this.p.charCodeAt(this.i))) return 0;
        return this.octal(0);
      case 'x': {
        const v = this.readHex(2);
        return v < 0 ? 120 : v;
      }
      case 'u': {
        const v = this.readHex(4);
        return v < 0 ? 117 : v;
      }
      case 'c': {
        const n = this.p.charCodeAt(this.i);
        if ((n >= 65 && n <= 90) || (n >= 97 && n <= 122) || (inClass && (isDigit(n) || n === 95))) {
          this.i++;
          return n % 32;
        }
        this.i--; // '\' literal seguido de 'c'
        return 92;
      }
    }
    if (inClass && ch >= '1' && ch <= '7') return this.octal(ch.charCodeAt(0) - 48);
    return ch.charCodeAt(0);
  }
  octal(first) {
    let v = first;
    for (let k = 0; k < 2; k++) {
      const c = this.p.charCodeAt(this.i);
      if (c >= 48 && c <= 55 && v * 8 + (c - 48) <= 255) { v = v * 8 + (c - 48); this.i++; }
      else break;
    }
    return v;
  }
  parseAtomEscape() {
    this.i++; // '\'
    if (this.eof()) this.err('\\ at end of pattern');
    const ch = this.peek();
    const ce = classEscape(ch);
    if (ce) { this.i++; return { type: 'set', test: ce }; }
    if (ch >= '1' && ch <= '9') {
      let s = '';
      let j = this.i;
      while (j < this.p.length && isDigit(this.p.charCodeAt(j))) s += this.p[j++];
      // maior prefixo que corresponde a um grupo existente
      let n = Number(s);
      while (s.length > 1 && n > this.totalGroups) { s = s.slice(0, -1); n = Number(s); }
      if (n > this.totalGroups) this.err('Invalid reference');
      this.i += s.length;
      return { type: 'backref', idx: n };
    }
    return { type: 'char', c: this.charEscape(false) };
  }
  parseClass() {
    this.i++; // '['
    let neg = false;
    if (this.peek() === '^') { neg = true; this.i++; }
    const ranges = [];
    const fns = [];
    const readAtom = () => {
      if (this.eof()) this.err('Unterminated character class');
      const ch = this.peek();
      if (ch === '\\') {
        this.i++;
        if (this.eof()) this.err('\\ at end of pattern');
        const ce = classEscape(this.peek());
        if (ce) { this.i++; return { fn: ce }; }
        return { c: this.charEscape(true) };
      }
      this.i++;
      return { c: ch.charCodeAt(0) };
    };
    for (;;) {
      if (this.eof()) this.err('Unterminated character class');
      if (this.peek() === ']') { this.i++; break; }
      const a = readAtom();
      if (this.peek() === '-' && this.p[this.i + 1] !== undefined && this.p[this.i + 1] !== ']') {
        this.i++;
        const b = readAtom();
        if (a.fn || b.fn) {
          if (a.fn) fns.push(a.fn); else ranges.push([a.c, a.c]);
          ranges.push([45, 45]);
          if (b.fn) fns.push(b.fn); else ranges.push([b.c, b.c]);
        } else {
          if (a.c > b.c) this.err('Range out of order in character class');
          ranges.push([a.c, b.c]);
        }
      } else if (a.fn) fns.push(a.fn);
      else ranges.push([a.c, a.c]);
    }
    const raw = (c) => {
      for (const [lo, hi] of ranges) if (c >= lo && c <= hi) return true;
      for (const f of fns) if (f(c)) return true;
      return false;
    };
    let test = raw;
    if (this.flags.i) {
      const cache = new Map();
      test = (c) => {
        let r = cache.get(c);
        if (r === undefined) {
          r = raw(c) || equivalents(c).some(raw);
          cache.set(c, r);
        }
        return r;
      };
    }
    return { type: 'set', test: neg ? (c) => !test(c) : test, rawClass: true };
  }
}

function build(ast, flags, ngroups, srcPattern, srcFlags) {
  // estado compartilhado durante um exec
  let s = '';
  let n = 0;
  const caps = new Array((ngroups + 1) * 2).fill(-1);

  const charTest = (node) => {
    if (node.type === 'char') {
      const c0 = node.c;
      if (flags.i) {
        const k = canon(c0);
        return (c) => c === c0 || canon(c) === k;
      }
      return (c) => c === c0;
    }
    if (node.type === 'dot') return flags.s ? () => true : (c) => !LINE_TERM(c);
    if (node.type === 'set') return node.test;
    return null;
  };

  // teste de um caractere para nós que sempre consomem exatamente um caractere e não têm grupos
  const singleCharTest = (node) => {
    const t = charTest(node);
    if (t) return t;
    if (node.type === 'seq' && node.items.length === 1) return singleCharTest(node.items[0]);
    if (node.type === 'alt') {
      const ts = node.alts.map(singleCharTest);
      if (ts.every(Boolean)) return (c) => { for (const f of ts) if (f(c)) return true; return false; };
    }
    return null;
  };

  const comp = (node) => {
    switch (node.type) {
      case 'char': case 'dot': case 'set': {
        const t = charTest(node);
        return (i, k) => i < n && t(s.charCodeAt(i)) && k(i + 1);
      }
      case 'seq': {
        const ms = node.items.map(comp);
        if (ms.length === 0) return (i, k) => k(i);
        if (ms.length === 1) return ms[0];
        return ms.reduceRight((next, m) => (next === null ? m : (i, k) => m(i, (j) => next(j, k))), null);
      }
      case 'alt': {
        const ts = node.alts.map(singleCharTest);
        if (ts.every(Boolean)) {
          const t = (c) => { for (const f of ts) if (f(c)) return true; return false; };
          return (i, k) => i < n && t(s.charCodeAt(i)) && k(i + 1);
        }
        const ms = node.alts.map(comp);
        return (i, k) => {
          for (const m of ms) if (m(i, k)) return true;
          return false;
        };
      }
      case 'group': {
        const m = comp(node.body);
        const a = node.idx * 2;
        return (i, k) => m(i, (j) => {
          const os = caps[a], oe = caps[a + 1];
          caps[a] = i; caps[a + 1] = j;
          if (k(j)) return true;
          caps[a] = os; caps[a + 1] = oe;
          return false;
        });
      }
      case 'backref': {
        const a = node.idx * 2;
        return (i, k) => {
          const st = caps[a], en = caps[a + 1];
          if (st < 0 || en < 0) return k(i);
          const len = en - st;
          if (i + len > n) return false;
          for (let x = 0; x < len; x++) {
            const c1 = s.charCodeAt(st + x), c2 = s.charCodeAt(i + x);
            if (c1 !== c2 && (!flags.i || canon(c1) !== canon(c2))) return false;
          }
          return k(i + len);
        };
      }
      case 'bol':
        return (i, k) => (i === 0 || (flags.m && LINE_TERM(s.charCodeAt(i - 1)))) && k(i);
      case 'eol':
        return (i, k) => (i === n || (flags.m && LINE_TERM(s.charCodeAt(i)))) && k(i);
      case 'wordb': {
        const neg = node.neg;
        return (i, k) => {
          const a = i > 0 && isWord(s.charCodeAt(i - 1));
          const b = i < n && isWord(s.charCodeAt(i));
          return (a !== b) !== neg && k(i);
        };
      }
      case 'look': {
        const m = comp(node.body);
        const yes = () => true;
        return (i, k) => {
          const snap = caps.slice();
          const r = m(i, yes);
          if (node.neg) {
            restore(snap);
            return !r && k(i);
          }
          if (!r) return false;
          if (k(i)) return true;
          restore(snap);
          return false;
        };
      }
      case 'quant':
        return compQuant(node);
    }
    throw new Error('nó desconhecido ' + node.type);
  };

  const restore = (snap) => { for (let x = 0; x < snap.length; x++) caps[x] = snap[x]; };

  const compQuant = (node) => {
    const { min, max, greedy } = node;
    const t = singleCharTest(node.body);
    if (t) {
      // caminho rápido iterativo para átomos de um caractere
      return (i, k) => {
        let cnt = 0;
        if (greedy) {
          while (cnt < max && i + cnt < n && t(s.charCodeAt(i + cnt))) cnt++;
          if (cnt < min) return false;
          for (let c = cnt; c >= min; c--) if (k(i + c)) return true;
          return false;
        }
        while (cnt < min) {
          if (i + cnt < n && t(s.charCodeAt(i + cnt))) cnt++;
          else return false;
        }
        for (;;) {
          if (k(i + cnt)) return true;
          if (cnt >= max || i + cnt >= n || !t(s.charCodeAt(i + cnt))) return false;
          cnt++;
        }
      };
    }
    const m = comp(node.body);
    const from = node.gFrom * 2, to = node.gTo * 2 + 2;
    const hasGroups = node.gTo >= node.gFrom;
    const rec = (i, count, k) => {
      if (count >= max) return k(i);
      const tryIter = () => {
        let saved = null;
        if (hasGroups) {
          saved = caps.slice(from, to);
          for (let x = from; x < to; x++) caps[x] = -1;
        }
        const r = m(i, (j) => {
          if (j === i && count >= min) return false;
          return rec(j, count + 1, k);
        });
        if (!r && hasGroups) for (let x = from; x < to; x++) caps[x] = saved[x - from];
        return r;
      };
      if (count < min) return tryIter();
      if (greedy) return tryIter() || k(i);
      return k(i) || tryIter();
    };
    return (i, k) => rec(i, 0, k);
  };

  const top = comp(ast);
  return {
    exec(str, start = 0) {
      try {
        return this.execLocal(str, start);
      } catch (e) {
        if (!(e instanceof RangeError) || isMainOverflowWorker) throw e;
        return execInBigStack(srcPattern, srcFlags, String(str), start);
      }
    },
    execLocal(str, start = 0) {
      s = String(str);
      n = s.length;
      let end = -1;
      const done = (j) => { end = j; return true; };
      for (let st = start; st <= n; st++) {
        caps.fill(-1);
        if (top(st, done)) {
          const captures = [s.slice(st, end)];
          for (let g = 1; g <= ngroups; g++) {
            const a = caps[g * 2], b = caps[g * 2 + 1];
            captures.push(a < 0 || b < 0 ? undefined : s.slice(a, b));
          }
          return { index: st, end, captures };
        }
      }
      return null;
    },
  };
}

export function compile(pattern, flags = '') {
  pattern = String(pattern);
  const f = { i: false, m: false, s: false };
  for (const ch of String(flags)) {
    if (!(ch in f) || f[ch]) throw new SyntaxError(`Invalid flags supplied to RegExp constructor '${flags}'`);
    f[ch] = true;
  }
  const parser = new Parser(pattern, f);
  const ast = parser.parse();
  return build(ast, f, parser.totalGroups, pattern, String(flags));
}
