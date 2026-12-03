import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { inflate } from '../src/inflate.js';

test('bloco armazenado', () => {
  const data = Buffer.from('olá mundo');
  const out = inflate(zlib.deflateRawSync(data, { level: 0 }));
  assert.deepEqual(Buffer.from(out), data);
});
test('huffman fixo curto', () => {
  const data = Buffer.from('abcabcabcabc');
  const out = inflate(zlib.deflateRawSync(data, { strategy: zlib.constants.Z_FIXED }));
  assert.deepEqual(Buffer.from(out), data);
});
test('tipo de bloco 3 lança', () => {
  assert.throws(() => inflate(Uint8Array.of(0x07)));
});
