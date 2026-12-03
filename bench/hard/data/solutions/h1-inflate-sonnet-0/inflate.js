const LBASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
const LEXT = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
const DBASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
const DEXT = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
const ORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];

function build(lengths, n) {
  const count = new Uint16Array(16);
  for (let i = 0; i < n; i++) count[lengths[i]]++;
  count[0] = 0;
  let left = 1;
  for (let l = 1; l < 16; l++) {
    left = (left << 1) - count[l];
    if (left < 0) throw new Error('código sobre-subscrito');
  }
  const offs = new Uint16Array(16);
  for (let l = 1; l < 15; l++) offs[l + 1] = offs[l] + count[l];
  const symbol = new Uint16Array(n);
  for (let i = 0; i < n; i++) if (lengths[i]) symbol[offs[lengths[i]]++] = i;
  return { count, symbol };
}

let fixedL, fixedD;

export function inflate(input) {
  const inp = input;
  const len = inp.length;
  let pos = 0, bitBuf = 0, bitCnt = 0;
  let out = new Uint8Array(Math.max(1024, len * 4));
  let op = 0;

  function bits(n) {
    while (bitCnt < n) {
      if (pos >= len) throw new Error('entrada truncada');
      bitBuf |= inp[pos++] << bitCnt;
      bitCnt += 8;
    }
    const v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCnt -= n;
    return v;
  }
  function decode(h) {
    let code = 0, first = 0, index = 0;
    const { count, symbol } = h;
    for (let l = 1; l < 16; l++) {
      if (bitCnt === 0) {
        if (pos >= len) throw new Error('entrada truncada');
        bitBuf = inp[pos++]; bitCnt = 8;
      }
      code |= bitBuf & 1;
      bitBuf >>>= 1; bitCnt--;
      const c = count[l];
      if (code - c < first) return symbol[index + (code - first)];
      index += c; first = (first + c) << 1; code <<= 1;
    }
    throw new Error('código inválido');
  }
  function ensure(n) {
    if (op + n > out.length) {
      const o = new Uint8Array(Math.max(out.length * 2, op + n));
      o.set(out.subarray(0, op));
      out = o;
    }
  }
  function codes(lh, dh) {
    for (;;) {
      let s = decode(lh);
      if (s < 256) {
        if (op >= out.length) ensure(1);
        out[op++] = s;
      } else if (s === 256) return;
      else {
        s -= 257;
        if (s >= 29) throw new Error('símbolo de comprimento inválido');
        const l = LBASE[s] + bits(LEXT[s]);
        const ds = decode(dh);
        if (ds >= 30) throw new Error('símbolo de distância inválido');
        const d = DBASE[ds] + bits(DEXT[ds]);
        if (d > op) throw new Error('distância inválida');
        ensure(l);
        for (let i = 0; i < l; i++, op++) out[op] = out[op - d];
      }
    }
  }

  let last;
  do {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0; bitCnt = 0;
      if (pos + 4 > len) throw new Error('entrada truncada');
      const n = inp[pos] | (inp[pos + 1] << 8);
      const nn = inp[pos + 2] | (inp[pos + 3] << 8);
      pos += 4;
      if ((n ^ 0xffff) !== nn) throw new Error('LEN/NLEN inconsistentes');
      if (pos + n > len) throw new Error('entrada truncada');
      ensure(n);
      out.set(inp.subarray(pos, pos + n), op);
      op += n; pos += n;
    } else if (type === 1) {
      if (!fixedL) {
        const l = new Uint8Array(288);
        l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288);
        fixedL = build(l, 288);
        fixedD = build(new Uint8Array(30).fill(5), 30);
      }
      codes(fixedL, fixedD);
    } else if (type === 2) {
      const nlen = bits(5) + 257, ndist = bits(5) + 1, ncode = bits(4) + 4;
      if (nlen > 286 || ndist > 30) throw new Error('contagens inválidas');
      const cl = new Uint8Array(19);
      for (let i = 0; i < ncode; i++) cl[ORDER[i]] = bits(3);
      const ch = build(cl, 19);
      const lens = new Uint8Array(nlen + ndist);
      let i = 0;
      while (i < nlen + ndist) {
        const s = decode(ch);
        if (s < 16) lens[i++] = s;
        else {
          let prev = 0, rep;
          if (s === 16) {
            if (i === 0) throw new Error('repetição sem anterior');
            prev = lens[i - 1]; rep = 3 + bits(2);
          } else if (s === 17) rep = 3 + bits(3);
          else rep = 11 + bits(7);
          if (i + rep > nlen + ndist) throw new Error('repetição excede');
          while (rep--) lens[i++] = prev;
        }
      }
      if (lens[256] === 0) throw new Error('sem código de fim de bloco');
      codes(build(lens.subarray(0, nlen), nlen), build(lens.subarray(nlen), ndist));
    } else throw new Error('tipo de bloco inválido');
  } while (!last);
  return out.slice(0, op);
}
