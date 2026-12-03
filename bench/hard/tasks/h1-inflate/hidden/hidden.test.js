import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { inflate } from '../src/inflate.js';

let seed = 12345;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const C = zlib.constants;
const words = ['alfa','beta','gama','delta','épsilon','zeta','eta','teta','iota','kappa','lambda','mu'];
const text = n => { let s=''; while (s.length<n) s += words[Math.floor(rnd()*words.length)] + (rnd()<0.1?'\n':' '); return Buffer.from(s.slice(0,n)); };
const noise = n => { const b = Buffer.alloc(n); for (let i=0;i<n;i++) b[i]=Math.floor(rnd()*256); return b; };
const skew = n => { const b = Buffer.alloc(n); for (let i=0;i<n;i++) b[i]=Math.floor(Math.pow(rnd(),6)*256); return b; };
const runs = n => { const b = Buffer.alloc(n); let v=0; for (let i=0;i<n;) { const r=1+Math.floor(rnd()*400); b.fill(v++&255,i,Math.min(n,i+r)); i+=r; } return b; };
const same = (got, want) => { assert.ok(got instanceof Uint8Array); assert.equal(got.length, want.length); assert.ok(Buffer.compare(Buffer.from(got), want) === 0, 'conteúdo difere'); };

test('entrada vazia em todos os níveis', () => {
  for (let l = 0; l <= 9; l++) same(inflate(zlib.deflateRawSync(Buffer.alloc(0), { level: l })), Buffer.alloc(0));
});
test('textos em todos os níveis', () => {
  for (const n of [1, 2, 3, 100, 1000, 70000]) for (let l = 0; l <= 9; l++) { const d = text(n); same(inflate(zlib.deflateRawSync(d, { level: l })), d); }
});
test('estratégias', () => {
  for (const st of [C.Z_FILTERED, C.Z_HUFFMAN_ONLY, C.Z_RLE, C.Z_FIXED, C.Z_DEFAULT_STRATEGY])
    for (const gen of [text, noise, skew, runs]) { const d = gen(30000); same(inflate(zlib.deflateRawSync(d, { strategy: st })), d); }
});
test('Huffman-only com um único símbolo de distância', () => {
  const d = Buffer.alloc(5000, 7); same(inflate(zlib.deflateRawSync(d, { strategy: C.Z_HUFFMAN_ONLY })), d);
});
test('dados aleatórios incompressíveis (blocos armazenados longos)', () => {
  const d = noise(300000); same(inflate(zlib.deflateRawSync(d)), d);
});
test('muitos blocos (flush entre trechos)', () => {
  const parts = []; const raw = [];
  for (let i = 0; i < 40; i++) raw.push(i % 3 === 0 ? noise(500) : text(2000));
  const d = Buffer.concat(raw);
  const def = zlib.createDeflateRaw();
  const chunks = [];
  def.on('data', c => chunks.push(c));
  for (const r of raw) { def.write(r); def.flush(zlib.constants.Z_FULL_FLUSH); }
  def.end();
  return new Promise(res => def.on('end', () => { same(inflate(Buffer.concat(chunks)), d); res(); }));
});
test('sobreposição de cópia (comprimento maior que a distância)', () => {
  const d = Buffer.from('ab'.repeat(10000) + 'xyz' + 'a'.repeat(5000)); same(inflate(zlib.deflateRawSync(d)), d);
});
test('janela de 32 KB', () => {
  const block = noise(32000); const d = Buffer.concat([block, text(1000), block]);
  same(inflate(zlib.deflateRawSync(d, { level: 9 })), d);
});
test('bytes extras depois do último bloco são ignorados', () => {
  const d = text(500); same(inflate(Buffer.concat([zlib.deflateRawSync(d), Buffer.from([1,2,3,4])])), d);
});
test('aceita Uint8Array e Buffer', () => {
  const d = text(500); const z = zlib.deflateRawSync(d);
  same(inflate(new Uint8Array(z)), d); same(inflate(z), d);
});
test('fluxos inválidos lançam', () => {
  assert.throws(() => inflate(Uint8Array.of(0x07)));                              // tipo 3
  assert.throws(() => inflate(Uint8Array.of(0x01, 0x05, 0x00, 0x00, 0x00, 1, 2, 3, 4, 5))); // NLEN errado
  assert.throws(() => inflate(Uint8Array.of(0x01, 0x05, 0x00, 0xfa, 0xff, 1, 2)));        // truncado
  assert.throws(() => inflate(new Uint8Array(0)));
  const z = zlib.deflateRawSync(text(5000));
  assert.throws(() => inflate(z.subarray(0, z.length - 3)));
  assert.throws(() => inflate(z.subarray(0, 1)));
  // distância além do início: bloco fixo com cópia logo no começo
  assert.throws(() => inflate(Uint8Array.of(0x03, 0x02, 0x00))); // fixo: len 3? dist antes do início
});
test('corrupção aleatória: nunca trava nem devolve lixo silencioso de tamanho absurdo', () => {
  const d = text(4000); const z = Buffer.from(zlib.deflateRawSync(d)); let threw = 0, ok = 0;
  for (let i = 0; i < 300; i++) {
    const c = Buffer.from(z); c[Math.floor(rnd() * c.length)] ^= 1 << Math.floor(rnd() * 8);
    try { const o = inflate(c); ok++; assert.ok(o.length < 1e7); } catch (e) { assert.ok(e instanceof Error); threw++; }
  }
  assert.ok(threw > 30, 'esperava que muitos fluxos corrompidos lançassem, lançou ' + threw);
});
test('desempenho: 2 MB de texto em menos de 5 s', () => {
  const d = text(2_000_000); const z = zlib.deflateRawSync(d); const t = Date.now(); const o = inflate(z);
  assert.ok(Date.now() - t < 5000, 'lento: ' + (Date.now() - t) + 'ms'); same(o, d);
});
