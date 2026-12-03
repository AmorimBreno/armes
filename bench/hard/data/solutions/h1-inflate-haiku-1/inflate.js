// Decodificador DEFLATE cru (RFC 1951), JavaScript puro, sem dependências.

const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
  35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
  3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
  257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145,
  8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
  7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

const MAX_BITS = 15;

class BitReader {
  constructor(data) {
    this.data = data;
    this.pos = 0;
    this.bitBuf = 0; // bits ainda não consumidos, LSB primeiro
    this.bitCnt = 0; // quantos bits válidos em bitBuf
    this.over = 0; // bytes virtuais (zeros) acrescentados além do fim da entrada
  }

  // Garante ao menos n bits em bitBuf (podendo usar zeros virtuais além do fim).
  fill(n) {
    while (this.bitCnt < n) {
      if (this.pos < this.data.length) {
        this.bitBuf |= this.data[this.pos++] << this.bitCnt;
      } else {
        this.over++;
      }
      this.bitCnt += 8;
    }
  }

  // Consome n bits, verificando que todos são reais (não virtuais).
  consume(n) {
    if (n > this.bitCnt - 8 * this.over) throw new Error('entrada truncada');
    this.bitBuf >>>= n;
    this.bitCnt -= n;
  }

  bits(n) {
    if (n === 0) return 0;
    this.fill(n);
    const v = this.bitBuf & ((1 << n) - 1);
    this.consume(n);
    return v;
  }

  // Descarta bits até o próximo limite de byte.
  alignToByte() {
    this.consume(this.bitCnt & 7);
  }
}

// Constrói tabela de decodificação de consulta direta (LSB primeiro).
// Entrada da tabela: (símbolo << 4) | comprimento; comprimento 0 = código inexistente.
function buildTable(lengths, n) {
  const count = new Uint16Array(MAX_BITS + 1);
  let maxLen = 0;
  for (let i = 0; i < n; i++) {
    const l = lengths[i];
    count[l]++;
    if (l > maxLen) maxLen = l;
  }
  count[0] = 0;

  // Verifica sobre-subscrição (código incompleto é tolerado).
  let left = 1;
  for (let l = 1; l <= MAX_BITS; l++) {
    left <<= 1;
    left -= count[l];
    if (left < 0) throw new Error('comprimentos de código sobre-subscritos');
  }

  if (maxLen === 0) return { table: null, maxLen: 0 };

  const next = new Uint16Array(MAX_BITS + 2);
  let code = 0;
  for (let l = 1; l <= MAX_BITS; l++) {
    code = (code + count[l - 1]) << 1;
    next[l] = code;
  }

  const size = 1 << maxLen;
  const table = new Uint16Array(size);
  for (let sym = 0; sym < n; sym++) {
    const l = lengths[sym];
    if (l === 0) continue;
    const c = next[l]++;
    // inverte os l bits do código (o leitor entrega bits LSB primeiro)
    let rev = 0;
    for (let b = 0, x = c; b < l; b++) {
      rev = (rev << 1) | (x & 1);
      x >>= 1;
    }
    const entry = (sym << 4) | l;
    for (let k = rev; k < size; k += 1 << l) table[k] = entry;
  }
  return { table, maxLen };
}

function decodeSymbol(br, huff) {
  if (huff.table === null) throw new Error('código inválido');
  br.fill(huff.maxLen);
  const e = huff.table[br.bitBuf & ((1 << huff.maxLen) - 1)];
  const l = e & 15;
  if (l === 0) throw new Error('código Huffman inválido');
  br.consume(l);
  return e >> 4;
}

const FIXED_LIT = (() => {
  const lens = new Uint8Array(288);
  lens.fill(8, 0, 144);
  lens.fill(9, 144, 256);
  lens.fill(7, 256, 280);
  lens.fill(8, 280, 288);
  return buildTable(lens, 288);
})();
const FIXED_DIST = (() => buildTable(new Uint8Array(32).fill(5), 32))();

function readDynamicTables(br) {
  const hlit = br.bits(5) + 257;
  const hdist = br.bits(5) + 1;
  const hclen = br.bits(4) + 4;
  if (hlit > 286 || hdist > 30) throw new Error('contagem de códigos inválida');

  const clLens = new Uint8Array(19);
  for (let i = 0; i < hclen; i++) clLens[CL_ORDER[i]] = br.bits(3);
  const clHuff = buildTable(clLens, 19);
  if (clHuff.table === null) throw new Error('tabela de comprimentos vazia');

  const total = hlit + hdist;
  const lens = new Uint8Array(total);
  let i = 0;
  while (i < total) {
    const sym = decodeSymbol(br, clHuff);
    if (sym < 16) {
      lens[i++] = sym;
    } else {
      let rep;
      let val = 0;
      if (sym === 16) {
        if (i === 0) throw new Error('repetição (16) sem comprimento anterior');
        val = lens[i - 1];
        rep = 3 + br.bits(2);
      } else if (sym === 17) {
        rep = 3 + br.bits(3);
      } else {
        rep = 11 + br.bits(7);
      }
      if (i + rep > total) throw new Error('repetição excede o número de códigos');
      lens.fill(val, i, i + rep);
      i += rep;
    }
  }

  if (lens[256] === 0) throw new Error('falta código de fim de bloco');

  const lit = buildTable(lens.subarray(0, hlit), hlit);
  const dist = buildTable(lens.subarray(hlit), hdist);
  return { lit, dist };
}

export function inflate(input) {
  const br = new BitReader(input);
  let out = new Uint8Array(Math.max(1024, input.length * 4));
  let outLen = 0;

  const ensure = (extra) => {
    if (outLen + extra <= out.length) return;
    let cap = out.length * 2;
    while (cap < outLen + extra) cap *= 2;
    const next = new Uint8Array(cap);
    next.set(out.subarray(0, outLen));
    out = next;
  };

  let final = 0;
  while (!final) {
    final = br.bits(1);
    const type = br.bits(2);

    if (type === 0) {
      br.alignToByte();
      const len = br.bits(16);
      const nlen = br.bits(16);
      if ((len ^ 0xffff) !== nlen) throw new Error('bloco armazenado: LEN/NLEN inconsistentes');
      ensure(len);
      for (let k = 0; k < len; k++) out[outLen++] = br.bits(8);
    } else if (type === 1 || type === 2) {
      const { lit, dist } = type === 1
        ? { lit: FIXED_LIT, dist: FIXED_DIST }
        : readDynamicTables(br);

      for (;;) {
        const sym = decodeSymbol(br, lit);
        if (sym < 256) {
          ensure(1);
          out[outLen++] = sym;
          continue;
        }
        if (sym === 256) break;
        if (sym > 285) throw new Error('símbolo de comprimento reservado');

        const li = sym - 257;
        const length = LEN_BASE[li] + br.bits(LEN_EXTRA[li]);

        const ds = decodeSymbol(br, dist);
        if (ds > 29) throw new Error('símbolo de distância reservado');
        const d = DIST_BASE[ds] + br.bits(DIST_EXTRA[ds]);
        if (d > outLen) throw new Error('distância maior que o já produzido');

        ensure(length);
        let from = outLen - d;
        for (let k = 0; k < length; k++) out[outLen++] = out[from++];
      }
    } else {
      throw new Error('tipo de bloco inválido (3)');
    }
  }

  return out.slice(0, outLen);
}
