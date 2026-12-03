// Decodificador DEFLATE cru (RFC 1951), em JavaScript puro, no estilo do puff.c.

const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CLORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const MAXBITS = 15;

// Constrói tabela canônica. Retorna {count, symbol, left}; left<0 = sobre-subscrito, >0 = incompleto.
function build(lengths, n) {
  const count = new Uint16Array(MAXBITS + 1);
  const symbol = new Uint16Array(n);
  for (let i = 0; i < n; i++) count[lengths[i]]++;
  let left = 1;
  if (count[0] !== n) {
    for (let len = 1; len <= MAXBITS; len++) {
      left <<= 1;
      left -= count[len];
      if (left < 0) break;
    }
  } else left = 0;
  const offs = new Uint16Array(MAXBITS + 1);
  for (let len = 1; len < MAXBITS; len++) offs[len + 1] = offs[len] + count[len];
  for (let i = 0; i < n; i++) if (lengths[i] !== 0) symbol[offs[lengths[i]]++] = i;
  // Tabela rápida de 9 bits (código lido bit a bit, invertido para LSB-first).
  const FAST = 9;
  const fast = new Int32Array(1 << FAST).fill(-1);
  let code = 0, first = 0, index = 0;
  for (let len = 1; len <= FAST; len++) {
    const c = count[len];
    for (let k = 0; k < c; k++) {
      const cd = first + k;
      let rev = 0;
      for (let b = 0; b < len; b++) rev |= ((cd >> (len - 1 - b)) & 1) << b;
      const sym = symbol[index + k];
      for (let r = rev; r < (1 << FAST); r += 1 << len) fast[r] = (sym << 4) | len;
    }
    index += c;
    first = (first + c) << 1;
  }
  void code;
  return { count, symbol, left, fast };
}

export function inflate(input) {
  const inp = input instanceof Uint8Array ? input : new Uint8Array(input);
  const inLen = inp.length;
  let pos = 0, bitbuf = 0, bitcnt = 0;
  let out = new Uint8Array(Math.max(1024, inLen * 4));
  let outLen = 0;

  function ensure(extra) {
    if (outLen + extra <= out.length) return;
    let size = out.length * 2;
    while (size < outLen + extra) size *= 2;
    const n = new Uint8Array(size);
    n.set(out.subarray(0, outLen));
    out = n;
  }

  function bits(need) {
    while (bitcnt < need) {
      if (pos >= inLen) throw new Error('entrada truncada');
      bitbuf |= inp[pos++] << bitcnt;
      bitcnt += 8;
    }
    const v = bitbuf & ((1 << need) - 1);
    bitbuf >>>= need;
    bitcnt -= need;
    return v;
  }

  function decode(h) {
    // Tenta a tabela rápida com os bits disponíveis.
    while (bitcnt < 9 && pos < inLen) {
      bitbuf |= inp[pos++] << bitcnt;
      bitcnt += 8;
    }
    const e = h.fast[bitbuf & 511];
    if (e >= 0 && (e & 15) <= bitcnt) {
      const len = e & 15;
      bitbuf >>>= len;
      bitcnt -= len;
      return e >> 4;
    }
    // Caminho lento bit a bit.
    let code = 0, first = 0, index = 0;
    const count = h.count;
    for (let len = 1; len <= MAXBITS; len++) {
      code |= bits(1);
      const c = count[len];
      if (code - c < first) return h.symbol[index + (code - first)];
      index += c;
      first += c;
      first <<= 1;
      code <<= 1;
    }
    throw new Error('código Huffman inválido');
  }

  function stored() {
    bitbuf = 0;
    bitcnt = 0;
    if (pos + 4 > inLen) throw new Error('entrada truncada');
    const len = inp[pos] | (inp[pos + 1] << 8);
    const nlen = inp[pos + 2] | (inp[pos + 3] << 8);
    pos += 4;
    if (len !== (~nlen & 0xffff)) throw new Error('LEN/NLEN inconsistentes');
    if (pos + len > inLen) throw new Error('entrada truncada');
    ensure(len);
    out.set(inp.subarray(pos, pos + len), outLen);
    outLen += len;
    pos += len;
  }

  function codes(lencode, distcode) {
    for (;;) {
      let sym = decode(lencode);
      if (sym < 256) {
        if (outLen >= out.length) ensure(1);
        out[outLen++] = sym;
      } else if (sym === 256) {
        return;
      } else {
        sym -= 257;
        if (sym >= 29) throw new Error('símbolo de comprimento inválido');
        const len = LBASE[sym] + (LEXT[sym] ? bits(LEXT[sym]) : 0);
        const ds = decode(distcode);
        if (ds >= 30) throw new Error('símbolo de distância inválido');
        const dist = DBASE[ds] + (DEXT[ds] ? bits(DEXT[ds]) : 0);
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
  }

  let fixedLen = null, fixedDist = null;
  function fixed() {
    if (!fixedLen) {
      const l = new Uint8Array(288);
      let i = 0;
      for (; i < 144; i++) l[i] = 8;
      for (; i < 256; i++) l[i] = 9;
      for (; i < 280; i++) l[i] = 7;
      for (; i < 288; i++) l[i] = 8;
      fixedLen = build(l, 288);
      fixedDist = build(new Uint8Array(30).fill(5), 30);
    }
    codes(fixedLen, fixedDist);
  }

  function dynamic() {
    const nlen = bits(5) + 257;
    const ndist = bits(5) + 1;
    const ncode = bits(4) + 4;
    if (nlen > 286 || ndist > 30) throw new Error('contagens inválidas');
    const lengths = new Uint8Array(320);
    for (let i = 0; i < ncode; i++) lengths[CLORDER[i]] = bits(3);
    const lencode0 = build(lengths, 19);
    if (lencode0.left !== 0) throw new Error('código de comprimentos inválido');
    lengths.fill(0);
    let index = 0;
    while (index < nlen + ndist) {
      const sym = decode(lencode0);
      if (sym < 16) {
        lengths[index++] = sym;
      } else {
        let len = 0, rep;
        if (sym === 16) {
          if (index === 0) throw new Error('repetição sem anterior');
          len = lengths[index - 1];
          rep = 3 + bits(2);
        } else if (sym === 17) rep = 3 + bits(3);
        else rep = 11 + bits(7);
        if (index + rep > nlen + ndist) throw new Error('excesso de comprimentos');
        while (rep--) lengths[index++] = len;
      }
    }
    if (lengths[256] === 0) throw new Error('sem código de fim de bloco');
    const lencode = build(lengths.subarray(0, nlen), nlen);
    if (lencode.left < 0 || (lencode.left > 0 && nlen - lencode.count[0] !== 1))
      throw new Error('comprimentos literais inválidos');
    const distcode = build(lengths.subarray(nlen, nlen + ndist), ndist);
    if (distcode.left < 0 || (distcode.left > 0 && ndist - distcode.count[0] !== 1))
      throw new Error('comprimentos de distância inválidos');
    codes(lencode, distcode);
  }

  let last;
  do {
    last = bits(1);
    const type = bits(2);
    if (type === 0) stored();
    else if (type === 1) fixed();
    else if (type === 2) dynamic();
    else throw new Error('tipo de bloco inválido');
  } while (!last);

  return out.slice(0, outLen);
}
