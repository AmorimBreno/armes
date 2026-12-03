// Decodificador de DEFLATE cru (RFC 1951), implementado do zero em JavaScript puro.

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
  257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
  7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];
const CLEN_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** Leitor de bits LSB-first com verificação de truncamento. */
class BitReader {
  constructor(buf) {
    this.buf = buf;
    this.pos = 0;          // próximo byte a carregar
    this.bitbuf = 0;       // buffer de bits (LSB = próximo bit)
    this.bitcnt = 0;       // quantidade de bits válidos em bitbuf
    this.used = 0;         // bits consumidos de fato
    this.total = buf.length * 8;
  }

  // Carrega bytes até ter pelo menos 25 bits; além do fim, usa zeros
  // (o controle de truncamento é feito em drop/bits pelo contador `used`).
  fill() {
    while (this.bitcnt <= 24) {
      const b = this.pos < this.buf.length ? this.buf[this.pos] : 0;
      this.pos++;
      this.bitbuf |= b << this.bitcnt;
      this.bitcnt += 8;
    }
  }

  peek(n) {
    this.fill();
    return this.bitbuf & ((1 << n) - 1);
  }

  drop(n) {
    if (this.used + n > this.total) throw new Error('entrada truncada');
    this.bitbuf >>>= n;
    this.bitcnt -= n;
    this.used += n;
  }

  bits(n) {
    if (n === 0) return 0;
    this.fill();
    const v = this.bitbuf & ((1 << n) - 1);
    this.drop(n);
    return v;
  }

  alignToByte() {
    const r = this.used & 7;
    if (r !== 0) this.drop(8 - r);
  }
}

/**
 * Tabela de decodificação Huffman canônica por lookup direto.
 * Entrada: (símbolo << 4) | comprimento; 0 = código inválido.
 */
class Huffman {
  constructor(lengths) {
    let maxLen = 0;
    const count = new Uint16Array(16);
    for (let i = 0; i < lengths.length; i++) {
      const l = lengths[i];
      count[l]++;
      if (l > maxLen) maxLen = l;
    }
    count[0] = 0;

    // Verifica sobre-subscrição (códigos incompletos são aceitos).
    let left = 1;
    for (let len = 1; len <= 15; len++) {
      left <<= 1;
      left -= count[len];
      if (left < 0) throw new Error('código Huffman sobre-subscrito');
    }

    const nextCode = new Uint16Array(16);
    let code = 0;
    for (let len = 1; len <= 15; len++) {
      code = (code + count[len - 1]) << 1;
      nextCode[len] = code;
    }

    const size = 1 << maxLen;
    const table = new Uint16Array(size);
    for (let sym = 0; sym < lengths.length; sym++) {
      const len = lengths[sym];
      if (len === 0) continue;
      const c = nextCode[len]++;
      // inverte os `len` bits do código (o fluxo é lido LSB-first)
      let rev = 0;
      for (let i = 0; i < len; i++) rev |= ((c >> i) & 1) << (len - 1 - i);
      const entry = (sym << 4) | len;
      for (let i = rev; i < size; i += 1 << len) table[i] = entry;
    }
    this.table = table;
    this.maxLen = maxLen;
  }

  decode(br) {
    const e = this.table[br.peek(this.maxLen)];
    if (e === 0) throw new Error('código Huffman inválido');
    br.drop(e & 15);
    return e >> 4;
  }
}

let fixedTables = null;
function getFixedTables() {
  if (!fixedTables) {
    const l = new Uint8Array(288);
    l.fill(8, 0, 144);
    l.fill(9, 144, 256);
    l.fill(7, 256, 280);
    l.fill(8, 280, 288);
    const d = new Uint8Array(32).fill(5);
    fixedTables = { lit: new Huffman(l), dist: new Huffman(d) };
  }
  return fixedTables;
}

function buildDynamicTables(br) {
  const hlit = br.bits(5) + 257;
  const hdist = br.bits(5) + 1;
  const hclen = br.bits(4) + 4;
  if (hlit > 286 || hdist > 30) throw new Error('muitos símbolos de comprimento/distância');

  const clens = new Uint8Array(19);
  for (let i = 0; i < hclen; i++) clens[CLEN_ORDER[i]] = br.bits(3);
  const clHuff = new Huffman(clens);

  const total = hlit + hdist;
  const lengths = new Uint8Array(total);
  let i = 0;
  while (i < total) {
    const sym = clHuff.decode(br);
    if (sym < 16) {
      lengths[i++] = sym;
    } else {
      let len;
      let rep;
      if (sym === 16) {
        if (i === 0) throw new Error('repetição de comprimento sem anterior');
        len = lengths[i - 1];
        rep = 3 + br.bits(2);
      } else if (sym === 17) {
        len = 0;
        rep = 3 + br.bits(3);
      } else {
        len = 0;
        rep = 11 + br.bits(7);
      }
      if (i + rep > total) throw new Error('repetição de comprimento excede o total');
      lengths.fill(len, i, i + rep);
      i += rep;
    }
  }
  if (lengths[256] === 0) throw new Error('código de fim de bloco ausente');

  const lit = new Huffman(lengths.subarray(0, hlit));
  const dist = new Huffman(lengths.subarray(hlit));
  return { lit, dist };
}

export function inflate(input) {
  const br = new BitReader(input);
  let out = new Uint8Array(Math.max(1024, input.length * 4));
  let o = 0;

  const ensure = (need) => {
    if (o + need <= out.length) return;
    let cap = out.length * 2;
    while (cap < o + need) cap *= 2;
    const n = new Uint8Array(cap);
    n.set(out.subarray(0, o));
    out = n;
  };

  let final = 0;
  do {
    final = br.bits(1);
    const type = br.bits(2);

    if (type === 0) {
      // bloco armazenado
      br.alignToByte();
      const len = br.bits(16);
      const nlen = br.bits(16);
      if ((len ^ 0xffff) !== nlen) throw new Error('LEN/NLEN inconsistentes em bloco armazenado');
      ensure(len);
      for (let i = 0; i < len; i++) out[o++] = br.bits(8);
    } else if (type === 1 || type === 2) {
      const { lit, dist } = type === 1 ? getFixedTables() : buildDynamicTables(br);
      for (;;) {
        const sym = lit.decode(br);
        if (sym < 256) {
          ensure(1);
          out[o++] = sym;
        } else if (sym === 256) {
          break;
        } else {
          const li = sym - 257;
          if (li >= 29) throw new Error('símbolo de comprimento reservado');
          const len = LEN_BASE[li] + br.bits(LEN_EXTRA[li]);

          const ds = dist.decode(br);
          if (ds >= 30) throw new Error('símbolo de distância reservado');
          const d = DIST_BASE[ds] + br.bits(DIST_EXTRA[ds]);
          if (d > o) throw new Error('distância maior que o já produzido');

          ensure(len);
          let src = o - d;
          for (let k = 0; k < len; k++) out[o++] = out[src++];
        }
      }
    } else {
      throw new Error('tipo de bloco inválido (3)');
    }
  } while (!final);

  return out.slice(0, o);
}
