export function bucket(flagName, userId) {
  let h = 0x811c9dc5;
  for (const byte of Buffer.from(`${flagName}:${userId}`, "utf8")) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h % 10000) / 100;
}
