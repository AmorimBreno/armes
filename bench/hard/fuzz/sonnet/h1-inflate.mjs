import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const hex = (b, n = 80) => { const a = Buffer.from(b); const s = a.subarray(0, n).toString('hex'); return s + (a.length > n ? `...(${a.length} bytes)` : ` (${a.length} bytes)`); };

if (isMainThread) {
  const w = new Worker(fileURLToPath(import.meta.url));
  let last = '(nenhum)';
  const done = (code, msg) => { if (msg) console.log(msg); process.exit(code); };
  const timer = setTimeout(() => done(1, `FALHA: tempo esgotado/travamento. Último caso: ${last}`), 24000);
  w.on('message', (m) => {
    if (m.t === 'case') last = m.d;
    else if (m.t === 'fail') done(1, m.d);
    else if (m.t === 'ok') { clearTimeout(timer); done(0, m.d); }
  });
  w.on('error', (e) => done(1, 'FALHA: erro no worker: ' + (e && e.stack || e)));
} else {
  const { inflate } = await import('../src/inflate.js');
  // PRNG xorshift32 / mulberry32
  let s = 0x1234abcd >>> 0;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = (n) => Math.floor(rnd() * n);
  const START = Date.now();
  const LIMIT = 17000;
  const fail = (d) => { parentPort.postMessage({ t: 'fail', d }); process.exit(1); };
  const eq = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

  function run(f) { try { return { v: f() }; } catch (e) { return { e }; } }
  function expectOut(name, input, expected) {
    parentPort.postMessage({ t: 'case', d: `${name} input=${hex(input)}` });
    const r = run(() => inflate(input));
    if (r.e) fail(`FALHA [${name}] lançou ${r.e && r.e.message}\n entrada: ${hex(input, 300)}\n esperado: ${hex(expected, 100)}`);
    if (!(r.v instanceof Uint8Array)) fail(`FALHA [${name}] retorno não é Uint8Array\n entrada: ${hex(input, 300)}`);
    if (!eq(r.v, expected)) fail(`FALHA [${name}] saída difere\n entrada: ${hex(input, 300)}\n obtido:   ${hex(r.v, 100)}\n esperado: ${hex(expected, 100)}`);
  }
  function expectThrow(name, input) {
    parentPort.postMessage({ t: 'case', d: `${name} input=${hex(input)}` });
    const r = run(() => inflate(input));
    if (!r.e) fail(`FALHA [${name}] deveria lançar Error, retornou ${hex(r.v, 100)}\n entrada: ${hex(input, 300)}`);
  }

  // gerador de dados
  function genData(n) {
    const kind = ri(6);
    const out = Buffer.alloc(n);
    if (kind === 0) for (let i = 0; i < n; i++) out[i] = ri(256);
    else if (kind === 1) out.fill(ri(256));
    else if (kind === 2) { const k = 1 + ri(4); for (let i = 0; i < n; i++) out[i] = 97 + ri(k); }
    else if (kind === 3) { const p = 1 + ri(300); const pat = Buffer.from(Array.from({ length: p }, () => ri(256))); for (let i = 0; i < n; i++) out[i] = pat[i % p]; if (n && rnd() < .5) out[ri(n)] = ri(256); }
    else if (kind === 4) { const w = ['the ', 'quick ', 'brown ', 'fox ', 'jumps ', 'over ', 'lazy ', 'dog ', 'ção ', '\n']; let o = ''; while (o.length < n) o += w[ri(w.length)]; out.write(o, 'latin1'); }
    else for (let i = 0; i < n; i++) out[i] = rnd() < .9 ? 0 : ri(256);
    return out;
  }
  const sizes = () => { const r = rnd(); return r < .3 ? ri(20) : r < .8 ? ri(3000) : r < .97 ? ri(70000) : 100000 + ri(200000); };

  const C = zlib.constants;
  const strategies = [C.Z_DEFAULT_STRATEGY, C.Z_FILTERED, C.Z_HUFFMAN_ONLY, C.Z_RLE, C.Z_FIXED];
  function zopts() { return { level: ri(10), strategy: strategies[ri(5)], memLevel: 1 + ri(9), windowBits: 9 + ri(7) }; }
  function zc(data, o) { try { return zlib.deflateRawSync(data, o); } catch { return zlib.deflateRawSync(data, { level: o.level, strategy: o.strategy }); } }

  // shrink: reduz dados mantendo falha
  function check1(data, o) {
    const c = zc(data, o);
    const r = run(() => inflate(c));
    return !(!r.e && r.v instanceof Uint8Array && eq(r.v, data));
  }
  function shrinkReport(data, o, name) {
    let d = data;
    for (let it = 0; it < 60 && d.length > 0; it++) {
      let ch = false;
      for (const cand of [d.subarray(0, d.length >> 1), d.subarray(d.length >> 1), d.subarray(0, d.length - 1)]) {
        if (cand.length < d.length && check1(cand, o)) { d = Buffer.from(cand); ch = true; break; }
      }
      if (!ch) break;
    }
    const c = zc(d, o);
    const r = run(() => inflate(c));
    fail(`FALHA [${name}] opts=${JSON.stringify(o)}\n dados (${d.length} bytes): ${hex(d, 100)}\n entrada deflate: ${hex(c, 300)}\n obtido: ${r.e ? 'exceção ' + r.e.message : hex(r.v, 100)}\n esperado: ${hex(d, 100)}`);
  }

  // escritor de bits
  class BW {
    constructor() { this.b = []; this.cur = 0; this.n = 0; }
    bits(v, n) { for (let i = 0; i < n; i++) { this.cur |= ((v >> i) & 1) << this.n; if (++this.n === 8) { this.b.push(this.cur); this.cur = 0; this.n = 0; } } }
    huff(code, len) { for (let i = len - 1; i >= 0; i--) this.bits((code >> i) & 1, 1); }
    align() { if (this.n) { this.b.push(this.cur); this.cur = 0; this.n = 0; } }
    bytes() { const c = this.b.slice(); if (this.n) c.push(this.cur); return Uint8Array.from(c); }
  }
  function fixedLit(w, sym) {
    if (sym < 144) w.huff(0x30 + sym, 8);
    else if (sym < 256) w.huff(0x190 + sym - 144, 9);
    else if (sym < 280) w.huff(sym - 256, 7);
    else w.huff(0xC0 + sym - 280, 8);
  }
  const LB = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
  const LE = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  const DB = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  const DE = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  function putMatch(w, len, dist) {
    let li = 28; while (LB[li] > len) li--;
    fixedLit(w, 257 + li); w.bits(len - LB[li], LE[li]);
    let di = 29; while (DB[di] > dist) di--;
    w.huff(di, 5); w.bits(dist - DB[di], DE[di]);
  }

  // 1) zlib como oráculo, vários níveis/estratégias
  function caseZlib() {
    const data = genData(sizes()); const o = zopts();
    const c = zc(data, o);
    parentPort.postMessage({ t: 'case', d: `zlib opts=${JSON.stringify(o)} n=${data.length}` });
    const r = run(() => inflate(c));
    if (r.e || !(r.v instanceof Uint8Array) || !eq(r.v, data)) shrinkReport(data, o, 'zlib');
    // bytes sobrando ignorados
    const junk = Buffer.from(Array.from({ length: 1 + ri(8) }, () => ri(256)));
    expectOut('sobras', Buffer.concat([c, junk]), data);
    // Buffer vs Uint8Array
    expectOut('uint8array', new Uint8Array(c), data);
    // truncamento: zlib também rejeita => deve lançar
    if (c.length > 1) {
      const t = c.subarray(0, 1 + ri(c.length - 1));
      if (run(() => zlib.inflateRawSync(t)).e) expectThrow('truncado', t);
    }
    if (c.length > 0) { const t = c.subarray(0, c.length - 1); if (run(() => zlib.inflateRawSync(t)).e) expectThrow('truncado-1', t); }
    // mutação: se zlib aceita, não pode lançar e deve igualar
    for (let k = 0; k < 3; k++) {
      const m = Buffer.from(c);
      if (!m.length) break;
      m[ri(m.length)] ^= 1 << ri(8);
      const zr = run(() => zlib.inflateRawSync(m, { finishFlush: C.Z_SYNC_FLUSH }));
      const full = run(() => zlib.inflateRawSync(m));
      if (!full.e && !zr.e) expectOut('mutado', m, full.v);
    }
  }

  // 2) blocos armazenados + zlib em sequência (multibloco)
  function caseMulti() {
    const parts = [], exp = [];
    const nb = 1 + ri(5);
    for (let i = 0; i < nb; i++) {
      const d = genData(ri(rnd() < .1 ? 70000 : 300));
      for (let off = 0; off < Math.max(d.length, 1) && off <= d.length; off += 65535) {
        const ch = d.subarray(off, Math.min(off + 65535, d.length));
        const len = ch.length;
        const final = i === nb - 1 && false;
        parts.push(Buffer.from([final ? 1 : 0, len & 255, len >> 8, ~len & 255, (~len >> 8) & 255]), ch);
        exp.push(ch);
        if (off + 65535 >= d.length) break;
      }
    }
    const tail = genData(ri(5000)); const c = zc(tail, zopts());
    parts.push(c); exp.push(tail);
    expectOut('multibloco', Buffer.concat(parts), Buffer.concat(exp));
  }

  // 3) Huffman fixo gerado por mim, com modelo ingênuo
  function caseFixed() {
    const w = new BW(); const out = [];
    const nblocks = 1 + ri(3);
    for (let b = 0; b < nblocks; b++) {
      const last = b === nblocks - 1;
      w.bits(last ? 1 : 0, 1); w.bits(1, 2);
      const nt = ri(40);
      for (let i = 0; i < nt; i++) {
        if (out.length === 0 || rnd() < .5) { const v = ri(256); fixedLit(w, v); out.push(v); }
        else {
          const len = rnd() < .3 ? 3 + ri(3) : rnd() < .2 ? 258 : 3 + ri(256);
          const maxd = Math.min(out.length, 32768);
          const dist = rnd() < .4 ? 1 + ri(Math.min(maxd, 4)) : rnd() < .2 ? maxd : 1 + ri(maxd);
          putMatch(w, len, dist);
          for (let k = 0; k < len; k++) out.push(out[out.length - dist]);
        }
      }
      fixedLit(w, 256);
    }
    const bytes = w.bytes();
    expectOut('fixo-manual', bytes, Uint8Array.from(out));
    const junk = Uint8Array.from([ri(256), ri(256)]);
    expectOut('fixo-manual+sobras', Buffer.concat([bytes, junk]), Uint8Array.from(out));
    // truncado: remover último byte (EOB final fica incompleto) — só se a remoção realmente corta bits
    if (bytes.length > 1) expectThrow('fixo-truncado', bytes.subarray(0, bytes.length - 1 - ri(Math.min(3, bytes.length - 1))));
  }

  // 4) Casos inválidos feitos à mão
  function caseInvalid() {
    // tipo 3 (final ou não)
    for (const first of [0x06, 0x07]) expectThrow('tipo3', Uint8Array.of(first, 0, 0, 0, 0));
    expectThrow('tipo3-apos-bloco', Uint8Array.of(0x00, 0, 0, 0xff, 0xff, 0x07));
    // vazios
    expectThrow('entrada-vazia', new Uint8Array(0));
    // stored com NLEN errado
    for (let i = 0; i < 20; i++) {
      const len = ri(100), nl = ri(65536);
      if (nl === (~len & 0xffff)) continue;
      const d = genData(len);
      expectThrow('stored-nlen', Buffer.concat([Buffer.from([1, len & 255, len >> 8, nl & 255, nl >> 8]), d]));
    }
    // stored truncado
    const len = 1 + ri(50), d = genData(len);
    expectThrow('stored-dados-truncados', Buffer.concat([Buffer.from([1, len, 0, ~len & 255, 255]), d.subarray(0, len - 1)]));
    expectThrow('stored-header-truncado', Uint8Array.of(1, 5, 0, 0xfa));
    expectThrow('stored-sem-header', Uint8Array.of(1));
    // distância maior que produzido
    for (let i = 0; i < 20; i++) {
      const w = new BW(); w.bits(1, 1); w.bits(1, 2);
      const pre = ri(6); for (let k = 0; k < pre; k++) fixedLit(w, ri(256));
      putMatch(w, 3 + ri(10), pre + 1 + ri(100));
      fixedLit(w, 256);
      expectThrow('dist-excessiva', w.bytes());
    }
    { const w = new BW(); w.bits(1, 1); w.bits(1, 2); putMatch(w, 3, 1); fixedLit(w, 256); expectThrow('dist-sem-saida', w.bytes()); }
    // símbolos reservados 286/287 e distância 30/31
    for (const sym of [286, 287]) { const w = new BW(); w.bits(1, 1); w.bits(1, 2); fixedLit(w, 97); fixedLit(w, sym); w.bits(0, 10); fixedLit(w, 256); expectThrow('lit-reservado-' + sym, w.bytes()); }
    for (const ds of [30, 31]) { const w = new BW(); w.bits(1, 1); w.bits(1, 2); for (let k = 0; k < 40; k++) fixedLit(w, 97); fixedLit(w, 257); w.huff(ds, 5); w.bits(0, 13); fixedLit(w, 256); expectThrow('dist-reservada-' + ds, w.bytes()); }
    // dinâmico: símbolo 16 sem anterior
    { const w = new BW(); w.bits(1, 1); w.bits(2, 2); w.bits(0, 5); w.bits(0, 5); w.bits(0, 4); // HLIT=257 HDIST=1 HCLEN=4
      w.bits(1, 3); w.bits(0, 3); w.bits(0, 3); w.bits(1, 3); // ordem 16,17,18,0: 16 e 0 com len 1
      w.huff(1, 1); /* sym 16 -> código '1' (0 é sym 0 -> '0'; 16 é maior) */ w.bits(0, 2); // repete
      for (let k = 0; k < 300; k++) w.huff(0, 1);
      expectThrow('rep16-sem-anterior', w.bytes()); }
    // dinâmico: código de comprimentos sobre-subscrito (3 símbolos de len 1)
    { const w = new BW(); w.bits(1, 1); w.bits(2, 2); w.bits(0, 5); w.bits(0, 5); w.bits(0, 4);
      w.bits(1, 3); w.bits(1, 3); w.bits(1, 3); w.bits(0, 3);
      for (let k = 0; k < 40; k++) w.bits(ri(256), 8);
      expectThrow('clen-sobre-subscrito', w.bytes()); }
    // dinâmico: litlen sobre-subscrito: HCLEN=19, sym0 e sym1 com len 1; 257 comprimentos = 1
    { const w = new BW(); w.bits(1, 1); w.bits(2, 2); w.bits(0, 5); w.bits(0, 5); w.bits(15, 4);
      const order = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
      for (const sy of order) w.bits(sy === 0 || sy === 1 ? 1 : 0, 3);
      for (let k = 0; k < 257; k++) w.huff(1, 1); // sym 1 => '1'
      w.huff(1, 1); // dist len 1
      for (let k = 0; k < 30; k++) w.bits(0, 8);
      expectThrow('litlen-sobre-subscrito', w.bytes()); }
    // dinâmico: dist sobre-subscrito (3 códigos de len 1) com litlen válido
    { const w = new BW(); w.bits(1, 1); w.bits(2, 2); w.bits(0, 5); w.bits(2, 5); w.bits(15, 4); // HDIST=3
      const order = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
      for (const sy of order) w.bits(sy === 0 || sy === 1 ? 1 : 0, 3);
      // litlen: 256 zeros? usar 0 para 0..255, 1 para 256 e 257(len1 ×2 ok)
      for (let k = 0; k < 256; k++) w.huff(0, 1);
      w.huff(1, 1); w.huff(1, 1);
      for (let k = 0; k < 3; k++) w.huff(1, 1); // 3 dist len 1 => sobre-subscrito
      for (let k = 0; k < 30; k++) w.bits(0, 8);
      expectThrow('dist-sobre-subscrito', w.bytes()); }
  }

  // 5) lixo aleatório: se zlib aceita, impl deve igualar (zlib é mais estrito que a spec)
  function caseGarbage() {
    const n = 1 + ri(60); const b = Buffer.from(Array.from({ length: n }, () => ri(256)));
    const z = run(() => zlib.inflateRawSync(b));
    parentPort.postMessage({ t: 'case', d: 'lixo ' + hex(b) });
    if (!z.e) expectOut('lixo-aceito-por-zlib', b, z.v);
  }

  // 6) desempenho
  function perf() {
    const words = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa'];
    let t = ''; while (t.length < 2 * 1024 * 1024) t += words[ri(10)] + (rnd() < .1 ? '\n' : ' ') + ri(1000) + ' ';
    const data = Buffer.from(t.slice(0, 2 * 1024 * 1024));
    for (const level of [1, 6, 9]) {
      const c = zlib.deflateRawSync(data, { level });
      const t0 = Date.now();
      expectOut('perf-2MB-nivel' + level, c, data);
      if (Date.now() - t0 > 5000) fail(`FALHA: 2 MB em ${Date.now() - t0} ms (>5 s)`);
    }
  }

  // casos fixos de borda
  expectOut('vazio-fixo', Uint8Array.of(0x03, 0x00), new Uint8Array(0));
  expectOut('vazio-zlib', zlib.deflateRawSync(Buffer.alloc(0)), new Uint8Array(0));
  expectOut('vazio-stored', Uint8Array.of(1, 0, 0, 0xff, 0xff), new Uint8Array(0));
  expectOut('stored-65535', Buffer.concat([Buffer.from([1, 255, 255, 0, 0]), Buffer.alloc(65535, 7)]), Buffer.alloc(65535, 7));
  caseInvalid();
  perf();
  const cases = [caseZlib, caseZlib, caseMulti, caseFixed, caseFixed, caseGarbage, caseGarbage, caseGarbage];
  let n = 0;
  while (Date.now() - START < LIMIT) { cases[ri(cases.length)](); n++; if (n % 25 === 0) caseInvalid(); }
  parentPort.postMessage({ t: 'ok', d: `OK: ${n} casos aleatórios em ${Date.now() - START} ms` });
}
