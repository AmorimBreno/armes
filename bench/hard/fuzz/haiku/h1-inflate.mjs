// Fuzzer diferencial/de propriedades para inflate (DEFLATE cru, RFC 1951).
// Uso: node fuzz/fuzz.mjs   (semente fixa, ~15 s; sai 0 se tudo confere, 1 com o primeiro contraexemplo)
//
// Oráculos usados (só afirmam o que a especificação determina):
//  - zlib.inflateRawSync: só para fluxos que o zlib ACEITA, a saída é determinada pelo RFC (exigimos igualdade).
//    Quando o zlib rejeita, NÃO afirmamos nada sobre fluxos arbitrários (ele é mais estrito em alguns detalhes
//    que a spec não lista, p.ex. código incompleto).
//  - Gerador próprio de fluxos (blocos armazenados, fixos e dinâmicos com códigos aleatórios completos,
//    repetições 16/17/18, HLIT/HDIST/HCLEN variados): a saída esperada é conhecida pela construção
//    e é conferida contra o zlib (se divergir, é bug do gerador e o fuzzer aborta com erro interno).
//  - Construtores de fluxos inválidos (cada um viola uma regra listada na spec): deve lançar Error.
//  - Prefixos próprios de fluxos válidos: são truncados, então devem lançar Error.
//  - Bytes após o último bloco: devem ser ignorados.
//  - Desempenho: 2 MB de texto em menos de 5 s.
//
// Os casos rodam num worker; se a implementação travar, o watchdog do thread principal encerra e reporta.

import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import zlib from 'node:zlib';
import { inflate } from '../src/inflate.js';

const SEED = 0x20261204;
const WATCHDOG_MS = 20000;
const PERF_LIMIT_MS = 5000;

// ---------------------------------------------------------------- PRNG determinístico (mulberry32)
function makeRng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const R = {
    next,
    int: (n) => Math.floor(next() * n),
    range: (a, b) => a + Math.floor(next() * (b - a + 1)),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    shuffle(a) {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
    bytes(n) {
      const b = new Uint8Array(n);
      for (let i = 0; i < n; i++) b[i] = Math.floor(next() * 256);
      return b;
    },
  };
  return R;
}

// ---------------------------------------------------------------- erros de controle
class Fail extends Error {
  constructor(report) {
    super('contraexemplo');
    this.report = report;
  }
}
class Internal extends Error {}

// ---------------------------------------------------------------- utilidades
let CASES = 0;

function post(msg) {
  if (parentPort) parentPort.postMessage(msg);
}

function eq(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function cat(...arrs) {
  let n = 0;
  for (const a of arrs) n += a.length;
  const out = new Uint8Array(n);
  let p = 0;
  for (const a of arrs) {
    out.set(a, p);
    p += a.length;
  }
  return out;
}

function hexOf(bytes, max = 300) {
  const head = Buffer.from(bytes.subarray(0, max)).toString('hex');
  return bytes.length > max ? `${head}… (${bytes.length} bytes)` : `${head} (${bytes.length} bytes)`;
}

const bytesDesc = (b) => `saída de ${b.length} bytes: ${hexOf(b, 64)}`;

// Chama a implementação com proteção: registra a chamada (para diagnóstico de travamento) e classifica o resultado.
function runImpl(input) {
  const call = { t: 'call', len: input.length, head: Uint8Array.from(input.subarray(0, 256)) };
  post(call);
  let out;
  try {
    out = inflate(input);
  } catch (e) {
    if (e instanceof Error) return { kind: 'throw', msg: String(e.message) };
    return { kind: 'bad', msg: `lançou valor que não é Error: ${String(e)}` };
  }
  if (!(out instanceof Uint8Array)) return { kind: 'bad', msg: 'retorno não é Uint8Array' };
  return { kind: 'ret', out };
}

function describe(o) {
  if (o.kind === 'ret') return bytesDesc(o.out);
  if (o.kind === 'throw') return `lança Error("${o.msg}")`;
  return `inválido: ${o.msg}`;
}

function zInflate(input) {
  try {
    return { ok: true, out: new Uint8Array(zlib.inflateRawSync(input)) };
  } catch {
    return { ok: false };
  }
}

// Minimização greedy por remoção de blocos de bytes (só aceita candidatos que mantêm a falha).
function shrinkBytes(input, fails, budget = 400) {
  let cur = input;
  let evals = 0;
  let chunk = cur.length >> 1 || 1;
  for (;;) {
    let progressed = false;
    for (let i = 0; i + chunk <= cur.length && evals < budget; ) {
      const cand = cat(cur.subarray(0, i), cur.subarray(i + chunk));
      evals++;
      if (fails(cand)) {
        cur = cand;
        progressed = true;
      } else {
        i += chunk;
      }
    }
    if (evals >= budget) break;
    if (!progressed) {
      if (chunk === 1) break;
      chunk >>= 1;
    }
  }
  return cur;
}

// Comparação estrita com o oráculo zlib: só se aplica quando o zlib aceita o fluxo.
function strictCheck(family, note, input, expected) {
  const o = runImpl(input);
  CASES++;
  if (o.kind === 'ret' && eq(o.out, expected)) return;
  const z0 = zInflate(input);
  if (z0.ok && !eq(z0.out, expected)) {
    throw new Internal(`${family}: o zlib decodifica diferente do gerador (bug no fuzzer)`);
  }
  const bad = (x) => {
    const z = zInflate(x);
    if (!z.ok) return false;
    const oo = runImpl(x);
    return !(oo.kind === 'ret' && eq(oo.out, z.out));
  };
  let small = input;
  if (bad(input)) small = shrinkBytes(input, bad);
  const oo = runImpl(small);
  const z = zInflate(small);
  throw new Fail({
    family,
    note,
    input: Uint8Array.from(small),
    got: describe(oo),
    exp: z.ok ? bytesDesc(z.out) : `${bytesDesc(expected)} (zlib rejeita a entrada mínima; esperado do gerador)`,
  });
}

// ---------------------------------------------------------------- tabelas do DEFLATE
const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function lenIdx(L) {
  if (L === 258) return 28;
  let i = 27;
  while (LEN_BASE[i] > L) i--;
  return i;
}
function distIdx(D) {
  let i = 29;
  while (DIST_BASE[i] > D) i--;
  return i;
}

// Códigos canônicos (RFC 1951 §3.2.2) a partir dos comprimentos.
function canonicalCodes(lens) {
  const bl = new Array(16).fill(0);
  for (const l of lens) if (l) bl[l]++;
  const next = new Array(16).fill(0);
  let code = 0;
  for (let b = 1; b <= 15; b++) {
    code = (code + bl[b - 1]) << 1;
    next[b] = code;
  }
  const codes = new Array(lens.length).fill(0);
  for (let s = 0; s < lens.length; s++) if (lens[s]) codes[s] = next[lens[s]]++;
  return codes;
}

const FIXED_LENS = Array.from({ length: 288 }, (_, s) => (s < 144 ? 8 : s < 256 ? 9 : s < 280 ? 7 : 8));
const FIXED_CODES = canonicalCodes(FIXED_LENS);
const DIST5_LENS = new Array(32).fill(5);
const DIST5_CODES = canonicalCodes(DIST5_LENS);

// Comprimentos de um código de Huffman COMPLETO sobre `syms` (n >= 2), por divisão aleatória de folhas.
function completeLengths(R, syms, alphabet, maxLen) {
  const depths = [0];
  while (depths.length < syms.length) {
    const cand = [];
    for (let i = 0; i < depths.length; i++) if (depths[i] < maxLen) cand.push(i);
    const i = cand[R.int(cand.length)];
    const d = depths[i];
    depths[i] = d + 1;
    depths.push(d + 1);
  }
  const order = R.shuffle(syms.slice());
  const lens = new Array(alphabet).fill(0);
  order.forEach((s, k) => {
    lens[s] = depths[k];
  });
  return lens;
}

function lastNZ(arr) {
  for (let i = arr.length - 1; i >= 0; i--) if (arr[i]) return i;
  return -1;
}

// Escritor de bits LSB-first; códigos de Huffman são escritos MSB-first.
class Bits {
  constructor() {
    this.out = [];
    this.acc = 0;
    this.nb = 0;
  }
  put(v, n) {
    for (let i = 0; i < n; i++) {
      this.acc |= ((v >>> i) & 1) << this.nb;
      if (++this.nb === 8) {
        this.out.push(this.acc);
        this.acc = 0;
        this.nb = 0;
      }
    }
  }
  huff(code, len) {
    for (let i = len - 1; i >= 0; i--) this.put((code >>> i) & 1, 1);
  }
  alignRandom(R) {
    while (this.nb) this.put(R.int(2), 1); // bits de preenchimento são descartados pelo RFC
  }
  raw(bytes) {
    if (this.nb) throw new Internal('escritor: raw fora de alinhamento');
    for (const b of bytes) this.out.push(b);
  }
  finish(R) {
    this.alignRandom(R);
    return Uint8Array.from(this.out);
  }
}

function storedHeader(bw, len, nlen) {
  bw.raw([len & 255, (len >>> 8) & 255, nlen & 255, (nlen >>> 8) & 255]);
}

function emitTokens(bw, toks, litCodes, litLens, distCodes, distLens) {
  for (const t of toks) {
    if (t[0] === 0) {
      bw.huff(litCodes[t[1]], litLens[t[1]]);
    } else {
      const L = t[1];
      const D = t[2];
      const ls = lenIdx(L);
      bw.huff(litCodes[257 + ls], litLens[257 + ls]);
      bw.put(L - LEN_BASE[ls], LEN_EXTRA[ls]);
      const ds = distIdx(D);
      bw.huff(distCodes[ds], distLens[ds]);
      bw.put(D - DIST_BASE[ds], DIST_EXTRA[ds]);
    }
  }
  bw.huff(litCodes[256], litLens[256]);
}

// Codifica a sequência de comprimentos com 16/17/18 (16 nunca no início; pode atravessar lit→dist).
function encodeLens(seq, R) {
  const items = [];
  let i = 0;
  while (i < seq.length) {
    const v = seq[i];
    let run = 1;
    while (i + run < seq.length && seq[i + run] === v && run < 138) run++;
    if (v === 0 && run >= 3 && R.chance(0.85)) {
      if (run >= 11) items.push([18, run - 11, 7]);
      else items.push([17, run - 3, 3]);
      i += run;
    } else if (v !== 0 && run >= 4 && R.chance(0.85)) {
      items.push([v, 0, 0]);
      i++;
      let rem = run - 1;
      while (rem >= 3) {
        const k = Math.min(rem, 6);
        items.push([16, k - 3, 2]);
        i += k;
        rem -= k;
      }
    } else {
      items.push([v, 0, 0]);
      i++;
    }
  }
  return items;
}

function emitDynamic(bw, R, fin, toks) {
  const usedL = new Set([256]);
  const usedD = new Set();
  for (const t of toks) {
    if (t[0] === 0) usedL.add(t[1]);
    else {
      usedL.add(257 + lenIdx(t[1]));
      usedD.add(distIdx(t[2]));
    }
  }
  for (let k = R.int(4); k > 0; k--) usedL.add(R.int(286));
  for (let k = R.int(3); k > 0; k--) usedD.add(R.int(30));
  while (usedL.size < 2) usedL.add(R.int(286));
  while (usedD.size < 2) usedD.add(R.int(30));
  const litLens = completeLengths(R, [...usedL], 286, 15);
  const distLens = completeLengths(R, [...usedD], 30, 15);
  const litCodes = canonicalCodes(litLens);
  const distCodes = canonicalCodes(distLens);

  let hlit = Math.max(257, lastNZ(litLens) + 1);
  if (R.chance(0.3)) hlit = R.range(hlit, 286);
  let hdist = Math.max(1, lastNZ(distLens) + 1);
  if (R.chance(0.3)) hdist = R.range(hdist, 30);

  const seq = [...litLens.slice(0, hlit), ...distLens.slice(0, hdist)];
  const items = encodeLens(seq, R);
  const clSyms = [...new Set(items.map((x) => x[0]))];
  while (clSyms.length < 2) {
    const s = R.int(19);
    if (!clSyms.includes(s)) clSyms.push(s);
  }
  const clLens = completeLengths(R, clSyms, 19, 7);
  const clCodes = canonicalCodes(clLens);
  let ncodes = 4;
  for (let i = 0; i < 19; i++) if (clLens[CL_ORDER[i]]) ncodes = Math.max(ncodes, i + 1);
  if (R.chance(0.3)) ncodes = Math.min(19, ncodes + R.int(4));

  bw.put(fin, 1);
  bw.put(2, 2);
  bw.put(hlit - 257, 5);
  bw.put(hdist - 1, 5);
  bw.put(ncodes - 4, 4);
  for (let i = 0; i < ncodes; i++) bw.put(clLens[CL_ORDER[i]], 3);
  for (const [sym, val, nbits] of items) {
    bw.huff(clCodes[sym], clLens[sym]);
    bw.put(val, nbits);
  }
  emitTokens(bw, toks, litCodes, litLens, distCodes, distLens);
}

// Tokens aleatórios sobre a saída já produzida (modelo ingênuo: copia byte a byte, inclusive sobreposta).
function genTokens(R, out, count) {
  const toks = [];
  for (let t = 0; t < count; t++) {
    if (out.length === 0 || R.chance(0.4)) {
      const b = R.chance(0.5) ? R.int(256) : 97 + R.int(26);
      out.push(b);
      toks.push([0, b]);
    } else {
      const dmax = Math.min(out.length, 32768);
      const d = R.chance(0.3) ? 1 + R.int(Math.min(dmax, 8)) : R.chance(0.15) ? dmax : 1 + R.int(dmax);
      const L = R.chance(0.15) ? R.pick([3, 4, 10, 227, 257, 258]) : 3 + R.int(256);
      toks.push([1, L, d]);
      for (let k = 0; k < L; k++) out.push(out[out.length - d]);
    }
  }
  return toks;
}

// Gera um fluxo válido aleatório com blocos de todos os tipos. Saída esperada = modelo ingênuo.
function buildModelStream(R) {
  const bw = new Bits();
  const out = [];
  const nb = 1 + R.int(6);
  for (let bi = 0; bi < nb; bi++) {
    const fin = bi === nb - 1 ? 1 : 0;
    const kind = R.int(3);
    if (kind === 0) {
      const len = R.chance(0.05) ? 65535 : R.int(R.chance(0.5) ? 64 : 3000);
      const data = R.bytes(len);
      bw.put(fin, 1);
      bw.put(0, 2);
      bw.alignRandom(R);
      storedHeader(bw, len, (~len) & 0xffff);
      bw.raw(data);
      for (const b of data) out.push(b);
    } else if (kind === 1) {
      const toks = genTokens(R, out, R.int(200));
      bw.put(fin, 1);
      bw.put(1, 2);
      emitTokens(bw, toks, FIXED_CODES, FIXED_LENS, DIST5_CODES, DIST5_LENS);
    } else {
      const toks = genTokens(R, out, R.int(1500));
      emitDynamic(bw, R, fin, toks);
    }
  }
  return { stream: bw.finish(R), expected: Uint8Array.from(out) };
}

// ---------------------------------------------------------------- geradores de dados
const WORDS = ['olá', 'mundo', 'deflate', 'huffman', 'bloco', 'fixo', 'dinâmico', 'the', 'quick', 'brown', 'fox', 'jumps', 'over', 'lazy', 'dog', 'lorem', 'ipsum', 'dolor', 'sit', 'amet', '0123', 'zlib', 'a', 'de', 'que', 'e', 'o'];

function genText(R, size) {
  const parts = [];
  let len = 0;
  while (len < size) {
    const s = R.pick(WORDS) + (R.chance(0.1) ? '\n' : ' ');
    parts.push(s);
    len += Buffer.byteLength(s);
  }
  return new Uint8Array(Buffer.from(parts.join('')).subarray(0, size));
}

function genData(R, size) {
  const mode = R.int(3);
  if (mode === 2) return genText(R, size);
  const out = new Uint8Array(size);
  let n = 0;
  const alpha = R.chance(0.5) ? null : R.bytes(R.pick([2, 3, 8, 40]));
  const lit = () => (alpha ? alpha[R.int(alpha.length)] : R.int(256));
  while (n < size) {
    const k = R.int(10);
    if (k < 3 || n < 4) {
      const m = 1 + R.int(mode === 0 ? 64 : 12);
      for (let j = 0; j < m && n < size; j++) out[n++] = lit();
    } else if (k < 7) {
      const dmax = Math.min(n, 32768);
      const d = R.chance(0.4) ? 1 + R.int(Math.min(dmax, 16)) : 1 + R.int(dmax);
      const L = R.chance(0.2) ? 258 : 3 + R.int(R.chance(0.5) ? 10 : 300);
      for (let j = 0; j < L && n < size; j++) {
        out[n] = out[n - d];
        n++;
      }
    } else if (k < 8) {
      const b = lit();
      const m = 1 + R.int(R.chance(0.3) ? 600 : 20);
      for (let j = 0; j < m && n < size; j++) out[n++] = b;
    } else {
      const m = 1 + R.int(50);
      for (let j = 0; j < m && n < size; j++) out[n++] = R.int(256);
    }
  }
  return out;
}

function sizeDist(R) {
  const p = R.next();
  if (p < 0.15) return R.int(17);
  if (p < 0.6) return R.range(17, 600);
  if (p < 0.92) return R.range(601, 20000);
  if (p < 0.995) return R.range(20001, 120000);
  return R.range(200000, 300000);
}

function randomParams(R) {
  return {
    level: R.pick([-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
    strategy: R.pick([0, 1, 2, 3, 4]), // DEFAULT, FILTERED, HUFFMAN_ONLY, RLE, FIXED
    windowBits: R.range(9, 15),
    memLevel: R.range(1, 9),
  };
}

// Fonte de fluxos válidos com saída conhecida (zlib ou gerador próprio).
function sourceWithExpected(R, maxStream) {
  for (let t = 0; ; t++) {
    let s;
    if (R.chance(0.5)) {
      const data = genData(R, R.int(Math.max(1, maxStream)));
      s = { stream: new Uint8Array(zlib.deflateRawSync(data, randomParams(R))), expected: data };
    } else {
      s = buildModelStream(R);
    }
    if (s.stream.length <= maxStream || t >= 50) return s;
  }
}

// Variantes de entrada: Uint8Array próprio, Buffer, e view com byteOffset != 0.
function asInput(kind, c) {
  if (kind === 0) return c;
  if (kind === 1) return Buffer.from(c);
  const big = new Uint8Array(c.length + 7);
  big.set(c, 3);
  return big.subarray(3, 3 + c.length);
}

// ---------------------------------------------------------------- famílias de casos
function famRoundtrip(R, n, name) {
  for (let i = 0; i < n; i++) {
    const data = genData(R, sizeDist(R));
    const params = randomParams(R);
    const comp = (d) => new Uint8Array(zlib.deflateRawSync(d, params));
    const kind = R.int(3);
    const c = comp(data);
    const o = runImpl(asInput(kind, c));
    CASES++;
    if (o.kind === 'ret' && eq(o.out, data)) continue;
    const fails = (d) => {
      const oo = runImpl(asInput(kind, comp(d)));
      return !(oo.kind === 'ret' && eq(oo.out, d));
    };
    const small = fails(data) ? shrinkBytes(data, fails) : data;
    const cs = comp(small);
    const oo = runImpl(asInput(kind, cs));
    throw new Fail({
      family: name,
      note: `params=${JSON.stringify(params)} variante=${['Uint8Array', 'Buffer', 'view com offset'][kind]}; entrada = zlib(dados mínimos)`,
      input: Uint8Array.from(cs),
      got: describe(oo),
      exp: bytesDesc(small),
    });
  }
  return n;
}

function famModel(R, n, name) {
  for (let i = 0; i < n; i++) {
    const { stream, expected } = buildModelStream(R);
    const z = zInflate(stream);
    if (!z.ok || !eq(z.out, expected)) {
      throw new Internal('gerador de blocos produziu fluxo que o zlib não decodifica igual ao modelo');
    }
    strictCheck(name, 'blocos stored/fixo/dinâmico (códigos aleatórios completos, 16/17/18, HLIT/HDIST/HCLEN variados)', stream, expected);
  }
  return n;
}

function prefixBlocks(R, bw, n) {
  for (let i = 0; i < n; i++) {
    if (R.chance(0.5)) {
      const len = R.int(8);
      bw.put(0, 1);
      bw.put(0, 2);
      bw.alignRandom(R);
      storedHeader(bw, len, (~len) & 0xffff);
      bw.raw(R.bytes(len));
    } else {
      bw.put(0, 1);
      bw.put(1, 2);
      bw.huff(FIXED_CODES[256], FIXED_LENS[256]);
    }
  }
}

const INVALID_KINDS = ['btype3', 'stored-nlen', 'dist-longe', 'reserved-lit', 'reserved-dist', 'cl-first-16', 'cl-oversub', 'lit-oversub'];

// Cada construtor gera um fluxo que viola UMA regra explícita da spec (deve lançar Error).
function fixedSym(bw, s) {
  bw.huff(FIXED_CODES[s], FIXED_LENS[s]);
}

function buildInvalid(R, kind) {
  const bw = new Bits();
  switch (kind) {
    case 'btype3': {
      prefixBlocks(R, bw, R.int(3));
      bw.put(1, 1);
      bw.put(3, 2);
      break;
    }
    case 'stored-nlen': {
      prefixBlocks(R, bw, R.int(3));
      const len = R.int(60);
      const nlen = R.chance(0.4) ? len : ((~len & 0xffff) ^ (1 << R.int(16))) & 0xffff;
      bw.put(1, 1);
      bw.put(0, 2);
      bw.alignRandom(R);
      storedHeader(bw, len, nlen);
      bw.raw(R.bytes(len));
      break;
    }
    case 'dist-longe': {
      // k literais, depois cópia (comprimento 3) com distância > bytes já produzidos
      bw.put(1, 1);
      bw.put(1, 2);
      const k = R.int(4);
      for (let j = 0; j < k; j++) fixedSym(bw, R.int(256));
      const L = R.range(3, 10);
      const ls = lenIdx(L);
      fixedSym(bw, 257 + ls);
      bw.put(L - LEN_BASE[ls], LEN_EXTRA[ls]);
      const D = k + 1 + R.int(40);
      const ds = distIdx(D);
      bw.huff(ds, 5);
      bw.put(D - DIST_BASE[ds], DIST_EXTRA[ds]);
      fixedSym(bw, 256);
      break;
    }
    case 'reserved-lit': {
      bw.put(1, 1);
      bw.put(1, 2);
      const k = R.int(3);
      for (let j = 0; j < k; j++) fixedSym(bw, R.int(256));
      fixedSym(bw, R.pick([286, 287]));
      break;
    }
    case 'reserved-dist': {
      bw.put(1, 1);
      bw.put(1, 2);
      const k = R.int(3);
      for (let j = 0; j < k; j++) fixedSym(bw, R.int(256));
      fixedSym(bw, 257); // comprimento 3
      bw.huff(R.pick([30, 31]), 5); // distância reservada
      bw.put(R.int(1 << 13), 13);
      break;
    }
    case 'cl-first-16': {
      // Código de comprimentos completo: 16(1), 0(2), 1(3), 17(4), 18(4). A primeira entrada é 16 (inválida).
      // O resto é codificado de modo que um decodificador que IGNORE a regra ainda produza um bloco válido
      // (lit: 65 e 256 com 1 bit; 4 zeros iniciais de 16 + resto = 258 entradas), para que o teste detecte a falta da checagem.
      const CLL = new Array(19).fill(0);
      CLL[16] = 1;
      CLL[0] = 2;
      CLL[1] = 3;
      CLL[17] = 4;
      CLL[18] = 4;
      const CLC = canonicalCodes(CLL);
      bw.put(1, 1);
      bw.put(2, 2);
      bw.put(0, 5); // HLIT = 257
      bw.put(0, 5); // HDIST = 1
      bw.put(14, 4); // HCLEN = 18 entradas
      for (let i = 0; i < 18; i++) bw.put(CLL[CL_ORDER[i]], 3);
      bw.huff(CLC[16], CLL[16]);
      bw.put(0, 2); // repetição de 3 (inválida: não há anterior)
      const sym = (s, extra = 0, nb = 0) => {
        bw.huff(CLC[s], CLL[s]);
        bw.put(extra, nb);
      };
      sym(18, 50, 7); // 61 zeros
      sym(1); // comprimento 1 no símbolo 65
      sym(18, 127, 7); // 138 zeros
      sym(18, 41, 7); // 52 zeros
      sym(1); // comprimento 1 no símbolo 256 (EOB)
      sym(0); // distância: comprimento 0
      bw.put(1, 1); // EOB com código 1 (no decodificador ingênuo: 65 = 0, 256 = 1)
      break;
    }
    case 'cl-oversub': {
      bw.put(1, 1);
      bw.put(2, 2);
      bw.put(0, 5);
      bw.put(0, 5);
      bw.put(0, 4);
      bw.put(1, 3); // 16
      bw.put(1, 3); // 17
      bw.put(1, 3); // 18 -> três códigos de 1 bit: sobre-subscrito
      bw.put(0, 3);
      break;
    }
    case 'lit-oversub': {
      // Lit/len: EOB (256), 257 e 258 com comprimento 1 -> três códigos de 1 bit (sobre-subscrito).
      // Código de comprimentos completo: 0(1), 1(2), 18(2). Um decodificador ingênuo decodificaria EOB com o bit 0.
      const CLL = new Array(19).fill(0);
      CLL[0] = 1;
      CLL[1] = 2;
      CLL[18] = 2;
      const CLC = canonicalCodes(CLL);
      bw.put(1, 1);
      bw.put(2, 2);
      bw.put(2, 5); // HLIT = 259 - 257 = 2 -> 259 comprimentos de lit/len (0..258)
      bw.put(0, 5); // HDIST = 1
      bw.put(14, 4); // HCLEN = 18 entradas
      for (let i = 0; i < 18; i++) bw.put(CLL[CL_ORDER[i]], 3);
      const sym = (s, extra = 0, nb = 0) => {
        bw.huff(CLC[s], CLL[s]);
        bw.put(extra, nb);
      };
      sym(18, 127, 7); // 138 zeros (símbolos 0..137)
      sym(18, 107, 7); // 118 zeros (138..255)
      sym(1);
      sym(1);
      sym(1); // 256, 257, 258 com comprimento 1
      sym(0); // distância: 1 entrada, comprimento 0
      bw.put(0, 1); // EOB com código 0 (no decodificador ingênuo)
      break;
    }
    default:
      throw new Internal(`tipo desconhecido ${kind}`);
  }
  for (let j = R.int(8); j > 0; j--) bw.put(R.int(256), 8); // lixo depois do defeito
  return bw.finish(R);
}

function famInvalid(R, n, name) {
  for (let i = 0; i < n; i++) {
    const kind = INVALID_KINDS[i % INVALID_KINDS.length];
    const stream = buildInvalid(R, kind);
    if (zInflate(stream).ok) throw new Internal(`construtor '${kind}' gerou fluxo que o zlib aceita (bug no fuzzer)`);
    const o = runImpl(stream);
    CASES++;
    if (o.kind !== 'throw') {
      throw new Fail({
        family: name,
        note: `violação: ${kind}`,
        input: Uint8Array.from(stream),
        got: describe(o),
        exp: 'lança Error',
      });
    }
  }
  return n;
}

function famTruncate(R, n, name) {
  for (let s = 0; s < n; s++) {
    const { stream } = sourceWithExpected(R, 300);
    const L = stream.length;
    let ps = [];
    if (L <= 80) ps = Array.from({ length: L }, (_, i) => i);
    else {
      ps = [0, L - 1];
      for (let k = 0; k < 30; k++) ps.push(R.int(L));
    }
    for (const p of ps) {
      const X = stream.slice(0, p);
      if (zInflate(X).ok) continue; // não deveria acontecer para prefixo próprio; se acontecer, não afirmamos
      const o = runImpl(X);
      CASES++;
      if (o.kind === 'throw') continue;
      // minimiza: menor prefixo do mesmo fluxo que o zlib rejeita e a implementação aceita
      for (let q = 0; q <= p; q++) {
        const Y = stream.slice(0, q);
        if (zInflate(Y).ok) continue;
        const oo = runImpl(Y);
        if (oo.kind !== 'throw') {
          throw new Fail({
            family: name,
            note: `prefixo de ${L} bytes de um fluxo válido (truncado: deve lançar Error)`,
            input: Uint8Array.from(Y),
            got: describe(oo),
            exp: 'lança Error (entrada truncada)',
          });
        }
      }
    }
  }
  return n;
}

function famTrailing(R, n, name) {
  for (let i = 0; i < n; i++) {
    const { stream, expected } = sourceWithExpected(R, 3000);
    const junk = R.bytes(1 + R.int(12));
    strictCheck(name, 'bytes depois do último bloco devem ser ignorados', cat(stream, junk), expected);
  }
  return n;
}

function mutate(R, base) {
  if (base.length === 0) return R.bytes(R.int(41));
  const len = base.length;
  switch (R.int(6)) {
    case 0: {
      const x = Uint8Array.from(base);
      for (let k = 1 + R.int(3); k > 0; k--) {
        const pos = R.int(len * 8);
        x[pos >> 3] ^= 1 << (pos & 7);
      }
      return x;
    }
    case 1: {
      const x = Uint8Array.from(base);
      x[R.int(len)] = R.int(256);
      return x;
    }
    case 2: {
      const a = R.int(len);
      const b = a + 1 + R.int(Math.min(8, len - a));
      return cat(base.subarray(0, a), base.subarray(b));
    }
    case 3: {
      const a = R.int(len + 1);
      return cat(base.subarray(0, a), R.bytes(1 + R.int(4)), base.subarray(a));
    }
    case 4:
      return cat(base.subarray(0, R.int(len)), R.bytes(R.int(10)));
    default:
      return R.bytes(R.int(41));
  }
}

// Oráculo zlib de mão única: se o zlib aceita e a implementação RETORNA, o resultado deve ser igual.
// (Rejeitar fluxo que o zlib aceita não é afirmado aqui: há casos de borda do RFC que o zlib trata de forma distinta.)
function famMutate(R, n, name) {
  for (let i = 0; i < n; i++) {
    const src = sourceWithExpected(R, 5000);
    const X = mutate(R, src.stream);
    const z = zInflate(X);
    const o = runImpl(X);
    CASES++;
    const bad = o.kind === 'bad' || (z.ok && o.kind === 'ret' && !eq(o.out, z.out));
    if (!bad) continue;
    const fails = (x) => {
      const oo = runImpl(x);
      if (oo.kind === 'bad') return true;
      const zz = zInflate(x);
      return zz.ok && oo.kind === 'ret' && !eq(oo.out, zz.out);
    };
    const small = shrinkBytes(X, fails);
    const oo = runImpl(small);
    const zz = zInflate(small);
    throw new Fail({
      family: name,
      note: 'mutação de fluxo válido: se o zlib aceita, a saída deve ser igual',
      input: Uint8Array.from(small),
      got: describe(oo),
      exp: zz.ok ? bytesDesc(zz.out) : 'não verificado (zlib rejeita; só se afirma igualdade quando o zlib aceita)',
    });
  }
  return n;
}

function famPerf(R, name) {
  const data = genText(R, 2 * 1024 * 1024);
  const c = new Uint8Array(zlib.deflateRawSync(data, { level: 6 }));
  const t0 = performance.now();
  const o = runImpl(c);
  const ms = performance.now() - t0;
  CASES++;
  if (o.kind !== 'ret' || !eq(o.out, data)) {
    throw new Fail({
      family: name,
      note: '2 MB de texto (zlib nível 6)',
      input: c,
      got: describe(o),
      exp: bytesDesc(data),
    });
  }
  if (ms > PERF_LIMIT_MS) {
    throw new Fail({
      family: name,
      note: `2 MB de texto levaram ${ms.toFixed(0)} ms (limite ${PERF_LIMIT_MS} ms)`,
      input: c,
      got: `${ms.toFixed(0)} ms`,
      exp: `< ${PERF_LIMIT_MS} ms`,
    });
  }
}

// ---------------------------------------------------------------- orquestração
function runAll() {
  const families = [
    ['roundtrip zlib (níveis, estratégias, janelas, variantes de entrada)', famRoundtrip, 1200],
    ['blocos gerados (stored/fixo/dinâmico)', famModel, 700],
    ['fluxos inválidos construídos', famInvalid, 800],
    ['truncamento de fluxos válidos', famTruncate, 150],
    ['bytes após o último bloco', famTrailing, 400],
    ['mutações com oráculo zlib', famMutate, 3000],
  ];
  families.forEach(([name, fn, n], i) => {
    fn(makeRng(SEED + i * 7919), n, name);
  });
  famPerf(makeRng(SEED + 99991), 'desempenho');
  return { cases: CASES };
}

function formatFail(r) {
  return [
    `FALHA [${r.family}]`,
    `  motivo:   ${r.note}`,
    `  entrada:  ${hexOf(r.input, 300)}`,
    `  obtido:   ${r.got}`,
    `  esperado: ${r.exp}`,
  ];
}

function workerMain() {
  const t0 = Date.now();
  try {
    const res = runAll();
    post({ t: 'ok', cases: res.cases, ms: Date.now() - t0 });
  } catch (e) {
    if (e instanceof Fail) post({ t: 'fail', report: e.report });
    else post({ t: 'internal', msg: String((e && e.stack) || e) });
  }
}

function mainThread() {
  const worker = new Worker(new URL(import.meta.url));
  let done = false;
  let last = null;
  let watchdog = null;
  const finish = async (code, lines) => {
    if (done) return;
    done = true;
    clearTimeout(watchdog);
    for (const l of lines) console.log(l);
    await worker.terminate();
    process.exitCode = code;
  };
  watchdog = setTimeout(() => {
    finish(1, [
      `TRAVAMENTO: a implementação não retornou em ${WATCHDOG_MS / 1000} s.`,
      last ? `  última chamada (${last.len} bytes): ${hexOf(last.head, 256)}` : '  nenhuma chamada registrada',
    ]);
  }, WATCHDOG_MS);
  worker.on('message', (m) => {
    if (m.t === 'call') {
      last = m;
      return;
    }
    if (m.t === 'fail') return finish(1, formatFail(m.report));
    if (m.t === 'internal') return finish(1, ['ERRO INTERNO DO FUZZER (bug no fuzzer):', m.msg]);
    if (m.t === 'ok') return finish(0, [`OK: ${m.cases} casos, sem contraexemplo (semente fixa, ${m.ms} ms)`]);
  });
  worker.on('error', (e) => finish(1, [`FALHA: exceção não tratada: ${e && e.message}`]));
  worker.on('exit', (code) => {
    if (!done) finish(1, [`FALHA: worker encerrou inesperadamente (código ${code})`]);
  });
}

if (isMainThread) mainThread();
else workerMain();
