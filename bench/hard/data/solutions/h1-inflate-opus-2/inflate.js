// Decodificador DEFLATE cru (RFC 1951) em JavaScript puro.

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
  35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
  3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
  257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
  7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

// Constrói tabela de decodificação: entrada = (símbolo << 4) | comprimento; 0 = código inválido.
function buildTable(lengths, allowIncomplete = false) {
  const count = new Uint16Array(16);
  let maxBits = 0;
  for (const l of lengths) {
    count[l]++;
    if (l > maxBits) maxBits = l;
  }
  count[0] = 0;
  let left = 1;
  for (let i = 1; i <= 15; i++) {
    left = (left << 1) - count[i];
    if (left < 0) throw new Error('códigos Huffman sobre-subscritos');
  }
  // como o zlib: código incompleto só é aceito com no máximo um código de 1 bit
  if (left > 0 && maxBits > 1 && !allowIncomplete) throw new Error('códigos Huffman incompletos');
  if (maxBits === 0) maxBits = 1;
  const next = new Uint16Array(16);
  let code = 0;
  for (let i = 1; i <= 15; i++) {
    code = (code + count[i - 1]) << 1;
    next[i] = code;
  }
  const size = 1 << maxBits;
  const table = new Int32Array(size);
  for (let sym = 0; sym < lengths.length; sym++) {
    const len = lengths[sym];
    if (!len) continue;
    let c = next[len]++;
    // inverte bits (fluxo é LSB-primeiro)
    let rev = 0;
    for (let i = 0; i < len; i++) { rev = (rev << 1) | (c & 1); c >>= 1; }
    const entry = (sym << 4) | len;
    for (let j = rev; j < size; j += 1 << len) table[j] = entry;
  }
  return { table, maxBits };
}

let FIXED_LIT = null, FIXED_DIST = null;
function fixedTables() {
  if (!FIXED_LIT) {
    const l = new Uint8Array(288);
    l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288);
    FIXED_LIT = buildTable(l, true);
    FIXED_DIST = buildTable(new Uint8Array(30).fill(5), true);
  }
  return [FIXED_LIT, FIXED_DIST];
}

export function inflate(input) {
  if (!(input instanceof Uint8Array)) throw new Error('entrada deve ser Uint8Array');
  const src = input;
  const n = src.length;
  let pos = 0;      // próximo byte a carregar
  let bitBuf = 0;   // bits pendentes
  let bitCnt = 0;
  let overrun = 0;  // bytes "virtuais" (zeros) lidos além do fim

  let out = new Uint8Array(Math.max(1024, n * 4));
  let outLen = 0;
  const ensure = (extra) => {
    if (outLen + extra > out.length) {
      let sz = out.length * 2;
      while (sz < outLen + extra) sz *= 2;
      const o = new Uint8Array(sz);
      o.set(out.subarray(0, outLen));
      out = o;
    }
  };

  const fill = (need) => {
    while (bitCnt < need) {
      if (pos < n) bitBuf |= src[pos++] << bitCnt;
      else overrun++;
      bitCnt += 8;
    }
  };
  const checkOverrun = () => {
    // bits realmente consumidos não podem vir de bytes virtuais
    if (overrun && bitCnt < overrun * 8) throw new Error('entrada truncada');
  };
  const bits = (k) => {
    if (k === 0) return 0;
    fill(k);
    const v = bitBuf & ((1 << k) - 1);
    bitBuf >>>= k;
    bitCnt -= k;
    checkOverrun();
    return v;
  };
  const decode = (h) => {
    fill(h.maxBits);
    const e = h.table[bitBuf & ((1 << h.maxBits) - 1)];
    if (e === 0) throw new Error('código Huffman inválido');
    const len = e & 15;
    bitBuf >>>= len;
    bitCnt -= len;
    checkOverrun();
    return e >> 4;
  };

  let final = 0;
  do {
    final = bits(1);
    const type = bits(2);
    if (type === 0) {
      // descarta bits até o limite do byte
      bitBuf = 0; bitCnt = 0;
      if (overrun) throw new Error('entrada truncada');
      if (pos + 4 > n) throw new Error('entrada truncada');
      const len = src[pos] | (src[pos + 1] << 8);
      const nlen = src[pos + 2] | (src[pos + 3] << 8);
      pos += 4;
      if ((len ^ 0xffff) !== nlen) throw new Error('LEN/NLEN inconsistentes');
      if (pos + len > n) throw new Error('entrada truncada');
      ensure(len);
      out.set(src.subarray(pos, pos + len), outLen);
      outLen += len;
      pos += len;
      continue;
    }
    let lit, dist;
    if (type === 1) {
      [lit, dist] = fixedTables();
    } else if (type === 2) {
      const hlit = bits(5) + 257;
      const hdist = bits(5) + 1;
      const hclen = bits(4) + 4;
      if (hlit > 286 || hdist > 30) throw new Error('contagens inválidas');
      const clLens = new Uint8Array(19);
      for (let i = 0; i < hclen; i++) clLens[CL_ORDER[i]] = bits(3);
      const clTable = buildTable(clLens);
      const lens = new Uint8Array(hlit + hdist);
      let i = 0;
      while (i < hlit + hdist) {
        const sym = decode(clTable);
        if (sym < 16) { lens[i++] = sym; continue; }
        let val = 0, rep;
        if (sym === 16) {
          if (i === 0) throw new Error('repetição sem anterior');
          val = lens[i - 1];
          rep = 3 + bits(2);
        } else if (sym === 17) rep = 3 + bits(3);
        else rep = 11 + bits(7);
        if (i + rep > hlit + hdist) throw new Error('repetição excede contagem');
        lens.fill(val, i, i + rep);
        i += rep;
      }
      if (lens[256] === 0) throw new Error('sem fim de bloco');
      lit = buildTable(lens.subarray(0, hlit));
      dist = buildTable(lens.subarray(hlit));
    } else {
      throw new Error('tipo de bloco inválido');
    }

    for (;;) {
      const sym = decode(lit);
      if (sym < 256) {
        if (outLen >= out.length) ensure(1);
        out[outLen++] = sym;
      } else if (sym === 256) {
        break;
      } else {
        const li = sym - 257;
        if (li >= 29) throw new Error('símbolo de comprimento reservado');
        const len = LEN_BASE[li] + bits(LEN_EXTRA[li]);
        const ds = decode(dist);
        if (ds >= 30) throw new Error('símbolo de distância reservado');
        const d = DIST_BASE[ds] + bits(DIST_EXTRA[ds]);
        if (d > outLen) throw new Error('distância inválida');
        ensure(len);
        let from = outLen - d;
        if (d >= len) {
          out.copyWithin(outLen, from, from + len);
          outLen += len;
        } else {
          for (let k = 0; k < len; k++) out[outLen++] = out[from++];
        }
      }
    }
  } while (!final);

  return out.slice(0, outLen);
}
