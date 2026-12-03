// Decodificador de DEFLATE cru (RFC 1951), em JavaScript puro, sem dependências.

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
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function truncado() {
  return new Error('DEFLATE inválido: entrada truncada');
}

function codigoInvalido(msg) {
  return new Error(`DEFLATE inválido: ${msg}`);
}

function inverterBits(codigo, len) {
  let r = 0;
  for (let i = 0; i < len; i++) {
    r = (r << 1) | (codigo & 1);
    codigo >>>= 1;
  }
  return r;
}

// Constrói uma tabela de consulta direta: indexada pelos próximos `bits` bits
// (LSB primeiro). Cada entrada guarda (símbolo << 4) | comprimento; 0 = código inválido.
function construirHuffman(lengths) {
  const n = lengths.length;
  const count = new Uint16Array(16);
  let maxLen = 0;
  for (let i = 0; i < n; i++) {
    const l = lengths[i];
    count[l]++;
    if (l > maxLen) maxLen = l;
  }
  count[0] = 0;

  let restante = 1;
  for (let len = 1; len <= 15; len++) {
    restante = (restante << 1) - count[len];
    if (restante < 0) throw codigoInvalido('códigos de Huffman sobre-subscritos');
  }

  const bits = Math.max(maxLen, 1);
  const size = 1 << bits;
  const table = new Uint32Array(size);

  const proximo = new Uint16Array(16);
  let codigo = 0;
  for (let len = 1; len <= 15; len++) {
    codigo = (codigo + count[len - 1]) << 1;
    proximo[len] = codigo;
  }

  for (let sym = 0; sym < n; sym++) {
    const len = lengths[sym];
    if (len === 0) continue;
    const c = proximo[len]++;
    const r = inverterBits(c, len);
    const entrada = (sym << 4) | len;
    for (let i = r; i < size; i += 1 << len) table[i] = entrada;
  }

  return { table, mask: size - 1, bits };
}

let tabelasFixas = null;
function obterTabelasFixas() {
  if (!tabelasFixas) {
    const lit = new Uint8Array(288);
    lit.fill(8, 0, 144);
    lit.fill(9, 144, 256);
    lit.fill(7, 256, 280);
    lit.fill(8, 280, 288);
    const dist = new Uint8Array(32).fill(5);
    tabelasFixas = { lit: construirHuffman(lit), dist: construirHuffman(dist) };
  }
  return tabelasFixas;
}

class LeitorDeBits {
  constructor(buf) {
    this.buf = buf;
    this.pos = 0;
    this.bitbuf = 0;
    this.bitcnt = 0;
  }

  preencher() {
    while (this.bitcnt <= 16 && this.pos < this.buf.length) {
      this.bitbuf |= this.buf[this.pos++] << this.bitcnt;
      this.bitcnt += 8;
    }
  }

  bits(n) {
    if (this.bitcnt < n) {
      this.preencher();
      if (this.bitcnt < n) throw truncado();
    }
    const v = this.bitbuf & ((1 << n) - 1);
    this.bitbuf >>>= n;
    this.bitcnt -= n;
    return v;
  }

  decodificar(h) {
    if (this.bitcnt < h.bits) this.preencher();
    const e = h.table[this.bitbuf & h.mask];
    const len = e & 15;
    if (len === 0) {
      // Pode ser código inválido ou falta de bits; com bits insuficientes o
      // padrão lido é incompleto, então só afirmamos "truncado" se faltarem bits.
      if (this.bitcnt < h.bits) throw truncado();
      throw codigoInvalido('código de Huffman inexistente');
    }
    if (len > this.bitcnt) throw truncado();
    this.bitbuf >>>= len;
    this.bitcnt -= len;
    return e >>> 4;
  }
}

export function inflate(input) {
  if (!ArrayBuffer.isView(input)) {
    throw new TypeError('inflate espera Uint8Array ou Buffer');
  }
  const src = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  const br = new LeitorDeBits(src);

  let out = new Uint8Array(Math.max(1024, src.length * 4));
  let olen = 0;

  const garantir = (n) => {
    if (olen + n <= out.length) return;
    let cap = out.length * 2;
    while (cap < olen + n) cap *= 2;
    const nova = new Uint8Array(cap);
    nova.set(out.subarray(0, olen));
    out = nova;
  };

  const blocoHuffman = (lit, dist) => {
    for (;;) {
      const sym = br.decodificar(lit);
      if (sym < 256) {
        garantir(1);
        out[olen++] = sym;
        continue;
      }
      if (sym === 256) return;

      const li = sym - 257;
      if (li >= 29) throw codigoInvalido(`símbolo de comprimento reservado (${sym})`);
      const comprimento = LEN_BASE[li] + br.bits(LEN_EXTRA[li]);

      const ds = br.decodificar(dist);
      if (ds >= 30) throw codigoInvalido(`símbolo de distância reservado (${ds})`);
      const distancia = DIST_BASE[ds] + br.bits(DIST_EXTRA[ds]);
      if (distancia > olen) throw codigoInvalido('distância maior que a saída produzida');

      garantir(comprimento);
      let origem = olen - distancia;
      for (let k = 0; k < comprimento; k++) out[olen++] = out[origem++];
    }
  };

  const blocoDinamico = () => {
    const hlit = br.bits(5) + 257;
    const hdist = br.bits(5) + 1;
    const hclen = br.bits(4) + 4;
    if (hlit > 286) throw codigoInvalido(`HLIT reservado (${hlit})`);
    if (hdist > 30) throw codigoInvalido(`HDIST reservado (${hdist})`);

    const clens = new Uint8Array(19);
    for (let i = 0; i < hclen; i++) clens[CL_ORDER[i]] = br.bits(3);
    const clh = construirHuffman(clens);

    const total = hlit + hdist;
    const lens = new Uint8Array(total);
    let i = 0;
    while (i < total) {
      const sym = br.decodificar(clh);
      if (sym < 16) {
        lens[i++] = sym;
        continue;
      }
      let valor = 0;
      let repeticoes;
      if (sym === 16) {
        if (i === 0) throw codigoInvalido('repetição (16) sem comprimento anterior');
        valor = lens[i - 1];
        repeticoes = 3 + br.bits(2);
      } else if (sym === 17) {
        repeticoes = 3 + br.bits(3);
      } else {
        repeticoes = 11 + br.bits(7);
      }
      if (i + repeticoes > total) throw codigoInvalido('repetição de comprimentos ultrapassa o total');
      lens.fill(valor, i, i + repeticoes);
      i += repeticoes;
    }

    if (lens[256] === 0) throw codigoInvalido('código de fim de bloco ausente');

    return {
      lit: construirHuffman(lens.subarray(0, hlit)),
      dist: construirHuffman(lens.subarray(hlit)),
    };
  };

  let ultimo;
  do {
    ultimo = br.bits(1);
    const tipo = br.bits(2);

    if (tipo === 0) {
      br.bits(br.bitcnt & 7); // descarta bits até o limite de byte
      const len = br.bits(16);
      const nlen = br.bits(16);
      if ((len ^ 0xffff) !== nlen) throw codigoInvalido('LEN/NLEN inconsistentes em bloco armazenado');
      garantir(len);
      for (let k = 0; k < len; k++) out[olen++] = br.bits(8);
    } else if (tipo === 1) {
      const f = obterTabelasFixas();
      blocoHuffman(f.lit, f.dist);
    } else if (tipo === 2) {
      const d = blocoDinamico();
      blocoHuffman(d.lit, d.dist);
    } else {
      throw codigoInvalido('tipo de bloco 3 é reservado');
    }
  } while (!ultimo);

  return out.slice(0, olen);
}
