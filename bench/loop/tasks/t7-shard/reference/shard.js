export function shardFor(chave) {
  if (typeof chave !== "string") throw new TypeError("chave deve ser string");
  let h = 0x811c9dc5;
  for (const b of Buffer.from(chave, "utf8")) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h % 16;
}
