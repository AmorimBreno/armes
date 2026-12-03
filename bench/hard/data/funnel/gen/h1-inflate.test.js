import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { inflate } from '../src/inflate.js';

test('bloco armazenado simples', () => {
  const data = Buffer.from('olá mundo');
  const out = inflate(zlib.deflateRawSync(data, { level: 0 }));
  assert.deepEqual(Buffer.from(out), data);
});

test('bloco armazenado vazio', () => {
  const data = Buffer.from('');
  const out = inflate(zlib.deflateRawSync(data, { level: 0 }));
  assert.deepEqual(Buffer.from(out), data);
});

test('bloco huffman fixo texto curto', () => {
  const data = Buffer.from('abcabcabc');
  const out = inflate(zlib.deflateRawSync(data, { strategy: zlib.constants.Z_FIXED }));
  assert.deepEqual(Buffer.from(out), data);
});

test('bloco huffman dinâmico compressão alta', () => {
  const data = Buffer.from('aaaaaabbbbbbccccccddddddeeeeeeffffffffgggggg');
  const out = inflate(zlib.deflateRawSync(data, { level: 9 }));
  assert.deepEqual(Buffer.from(out), data);
});

test('múltiplos blocos sequenciais', () => {
  const data = Buffer.from('x'.repeat(100000));
  const out = inflate(zlib.deflateRawSync(data));
  assert.deepEqual(Buffer.from(out), data);
});

test('texto binário aleatório', () => {
  const data = Buffer.alloc(5000);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.floor(Math.random() * 256);
  }
  const out = inflate(zlib.deflateRawSync(data));
  assert.deepEqual(Buffer.from(out), data);
});

test('bloco armazenado com múltiplos dados', () => {
  const data = Buffer.from('primeira segunda terceira quarta');
  const out = inflate(zlib.deflateRawSync(data, { level: 0 }));
  assert.deepEqual(Buffer.from(out), data);
});

test('entrada vazia comprimida', () => {
  const data = Buffer.from('');
  const compressed = zlib.deflateRawSync(data);
  const out = inflate(compressed);
  assert.deepEqual(Buffer.from(out), data);
});

test('tipo de bloco 3 lança erro', () => {
  assert.throws(() => inflate(Uint8Array.of(0x07)), Error);
});

test('bloco truncado lança erro', () => {
  const compressed = zlib.deflateRawSync(Buffer.from('teste'));
  compressed.pop();
  compressed.pop();
  assert.throws(() => inflate(compressed), Error);
});

test('distância além do produzido lança erro', () => {
  const malformed = Uint8Array.of(0x01, 0x03, 0x00, 0xfc, 0xff, 0x01, 0x82, 0x01, 0x00);
  assert.throws(() => inflate(malformed), Error);
});

test('símbolo comprimento 286 lança erro', () => {
  const malformed = Uint8Array.of(0x04, 0x00, 0x00, 0x00, 0x00, 0xb0, 0x49, 0x00, 0x00);
  assert.throws(() => inflate(malformed), Error);
});

test('símbolo comprimento 287 lança erro', () => {
  const malformed = Uint8Array.of(0x04, 0x00, 0x00, 0x00, 0x00, 0xb8, 0x49, 0x00, 0x00);
  assert.throws(() => inflate(malformed), Error);
});

test('símbolo distância 30 lança erro', () => {
  const malformed = Uint8Array.of(0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x48, 0x00, 0x00);
  assert.throws(() => inflate(malformed), Error);
});

test('símbolo distância 31 lança erro', () => {
  const malformed = Uint8Array.of(0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x50, 0x00, 0x00);
  assert.throws(() => inflate(malformed), Error);
});

test('repetição comprimento sem anterior lança erro', () => {
  const malformed = Uint8Array.of(0x06, 0x00, 0x00, 0x00, 0x00, 0x60, 0x00, 0x00);
  assert.throws(() => inflate(malformed), Error);
});

test('bytes sobrando ignorados', () => {
  const data = Buffer.from('teste');
  const compressed = zlib.deflateRawSync(data);
  const withExtra = Buffer.concat([compressed, Buffer.from([0xff, 0xff])]);
  const out = inflate(withExtra);
  assert.deepEqual(Buffer.from(out), data);
});

test('bloco armazenado LEN NLEN inconsistentes lança erro', () => {
  const malformed = Uint8Array.of(0x01, 0x05, 0x00, 0xfa, 0xff, 0x61);
  assert.throws(() => inflate(malformed), Error);
});

test('dados JSON comprimido', () => {
  const data = Buffer.from(JSON.stringify({ test: true, array: [1, 2, 3] }));
  const out = inflate(zlib.deflateRawSync(data, { level: 6 }));
  assert.deepEqual(Buffer.from(out), data);
});

test('texto repetitivo longo', () => {
  const data = Buffer.from('repetir '.repeat(1000));
  const out = inflate(zlib.deflateRawSync(data, { level: 9 }));
  assert.deepEqual(Buffer.from(out), data);
});

test('estratégia RLE', () => {
  const data = Buffer.from('aabbccddee');
  const out = inflate(zlib.deflateRawSync(data, { strategy: zlib.constants.Z_RLE }));
  assert.deepEqual(Buffer.from(out), data);
});

test('bloco final marcado corretamente', () => {
  const data = Buffer.from('final test data');
  const compressed = zlib.deflateRawSync(data);
  const out = inflate(compressed);
  assert.deepEqual(Buffer.from(out), data);
  assert.equal(out.length, data.length);
});

test('compressão zero com bloco armazenado múltiplo', () => {
  const data = Buffer.from('x'.repeat(200000));
  const out = inflate(zlib.deflateRawSync(data, { level: 0 }));
  assert.deepEqual(Buffer.from(out), data);
});