// Decodificador DEFLATE cru (RFC 1951), em JavaScript puro.

const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
  35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
  3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
  257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
  7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CLORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

const MAXBITS = 15;

// Constrói tabela de decodificação rápida: índice = próximos MAXBITS bits (LSB primeiro),
// valor = (símbolo << 4) | comprimento; 0 = código inválido.
// Retorna { table, bits } ou lança se sobre-subscrito / incompleto (exceto código único).
function build(lengths, n, allowIncomplete, noCheck = false) {
  const count = new Uint16Array(MAXBITS + 1);
  let maxLen = 0;
  for (let i = 0; i < n; i++) {
    count[lengths[i]]++;
    if (lengths[i] > maxLen) maxLen = lengths[i];
  }
  count[0] = 0;
  let left = 1;
  for (let len = 1; len <= MAXBITS; len++) {
    left <<= 1;
    left -= count[len];
    if (left < 0) throw new Error('código Huffman sobre-subscrito');
  }
  const used = n - 0;
  let nonzero = 0;
  for (let i = 0; i < n; i++) if (lengths[i]) nonzero++;
  if (left > 0 && !noCheck) {
    // incompleto: só aceitável para um único código (ou nenhum, se permitido)
    if (!(allowIncomplete && nonzero <= 1) && !(nonzero === 1 && maxLen === 1)) {
      throw new Error('código Huffman incompleto');
    }
  }
  void used;
  const bits = Math.max(maxLen, 1);
  const size = 1 << bits;
  const table = new Int32Array(size);
  const next = new Uint16Array(MAXBITS + 2);
  let code = 0;
  for (let len = 1; len <= MAXBITS; len++) {
    code = (code + count[len - 1]) << 1;
    next[len] = code;
  }
  for (let sym = 0; sym < n; sym++) {
    const len = lengths[sym];
    if (!len) continue;
    let c = next[len]++;
    // inverter bits
    let r = 0;
    for (let i = 0; i < len; i++) { r = (r << 1) | (c & 1); c >>= 1; }
    const entry = (sym << 4) | len;
    for (let j = r; j < size; j += 1 << len) table[j] = entry;
  }
  return { table, bits, mask: size - 1 };
}

let FIXED_L = null, FIXED_D = null;
function fixed() {
  if (!FIXED_L) {
    const l = new Uint8Array(288);
    for (let i = 0; i < 144; i++) l[i] = 8;
    for (let i = 144; i < 256; i++) l[i] = 9;
    for (let i = 256; i < 280; i++) l[i] = 7;
    for (let i = 280; i < 288; i++) l[i] = 8;
    FIXED_L = build(l, 288, false, true);
    const d = new Uint8Array(30).fill(5);
    FIXED_D = build(d, 30, true, true);
  }
  return [FIXED_L, FIXED_D];
}

export function inflate(input) {
  if (!(input instanceof Uint8Array)) input = new Uint8Array(input);
  const inLen = input.length;
  let pos = 0;
  let bitBuf = 0, bitCnt = 0;

  let out = new Uint8Array(Math.max(1024, inLen * 4));
  let outLen = 0;
  const ensure = (need) => {
    if (outLen + need > out.length) {
      let sz = out.length * 2;
      while (sz < outLen + need) sz *= 2;
      const o = new Uint8Array(sz);
      o.set(out.subarray(0, outLen));
      out = o;
    }
  };

  const need = (n) => {
    while (bitCnt < n) {
      if (pos >= inLen) throw new Error('entrada truncada');
      bitBuf |= input[pos++] << bitCnt;
      bitCnt += 8;
    }
  };
  const bits = (n) => {
    if (n === 0) return 0;
    need(n);
    const v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCnt -= n;
    return v;
  };
  const decode = (h) => {
    // carrega até h.bits bits sem exigir que existam todos
    while (bitCnt < h.bits && pos < inLen) {
      bitBuf |= input[pos++] << bitCnt;
      bitCnt += 8;
    }
    const e = h.table[bitBuf & h.mask];
    const len = e & 15;
    if (len === 0) {
      if (bitCnt < h.bits) throw new Error('entrada truncada');
      throw new Error('código Huffman inválido');
    }
    if (len > bitCnt) throw new Error('entrada truncada');
    bitBuf >>>= len;
    bitCnt -= len;
    return e >> 4;
  };

  const codes = (lh, dh) => {
    for (;;) {
      const sym = decode(lh);
      if (sym < 256) {
        if (outLen >= out.length) ensure(1);
        out[outLen++] = sym;
      } else if (sym === 256) {
        return;
      } else {
        const li = sym - 257;
        if (li >= 29) throw new Error('símbolo de comprimento inválido');
        const len = LBASE[li] + bits(LEXT[li]);
        if (!dh) throw new Error('sem código de distância');
        const ds = decode(dh);
        if (ds >= 30) throw new Error('símbolo de distância inválido');
        const dist = DBASE[ds] + bits(DEXT[ds]);
        if (dist > outLen) throw new Error('distância grande demais');
        ensure(len);
        let from = outLen - dist;
        if (dist >= len) {
          out.copyWithin(outLen, from, from + len);
          outLen += len;
        } else {
          for (let i = 0; i < len; i++) out[outLen++] = out[from++];
        }
      }
    }
  };

  let last = 0;
  while (!last) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0; bitCnt = 0; // descarta até a fronteira de byte
      if (pos + 4 > inLen) throw new Error('entrada truncada');
      const len = input[pos] | (input[pos + 1] << 8);
      const nlen = input[pos + 2] | (input[pos + 3] << 8);
      pos += 4;
      if (len !== (~nlen & 0xffff)) throw new Error('LEN/NLEN inconsistentes');
      if (pos + len > inLen) throw new Error('entrada truncada');
      ensure(len);
      out.set(input.subarray(pos, pos + len), outLen);
      outLen += len;
      pos += len;
    } else if (type === 1) {
      const [l, d] = fixed();
      codes(l, d);
    } else if (type === 2) {
      const nlen = bits(5) + 257;
      const ndist = bits(5) + 1;
      const ncode = bits(4) + 4;
      if (nlen > 286 || ndist > 30) throw new Error('contagens inválidas');
      const cl = new Uint8Array(19);
      for (let i = 0; i < ncode; i++) cl[CLORDER[i]] = bits(3);
      const ch = build(cl, 19, false);
      const lengths = new Uint8Array(nlen + ndist);
      let i = 0;
      while (i < nlen + ndist) {
        const sym = decode(ch);
        if (sym < 16) {
          lengths[i++] = sym;
        } else {
          let val = 0, rep;
          if (sym === 16) {
            if (i === 0) throw new Error('repetição sem anterior');
            val = lengths[i - 1];
            rep = 3 + bits(2);
          } else if (sym === 17) {
            rep = 3 + bits(3);
          } else {
            rep = 11 + bits(7);
          }
          if (i + rep > nlen + ndist) throw new Error('repetição excede');
          while (rep--) lengths[i++] = val;
        }
      }
      if (lengths[256] === 0) throw new Error('sem código de fim de bloco');
      const lh = build(lengths.subarray(0, nlen), nlen, false);
      const dl = lengths.subarray(nlen);
      let dn = 0;
      for (let k = 0; k < ndist; k++) if (dl[k]) dn++;
      const dh = dn === 0 ? null : build(dl, ndist, true);
      codes(lh, dh);
    } else {
      throw new Error('tipo de bloco inválido');
    }
  }
  return out.slice(0, outLen);
}
