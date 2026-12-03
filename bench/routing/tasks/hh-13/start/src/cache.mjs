// cache de respostas GET, indexado pela chave informada
export function createCache() {
  const m = new Map();
  return {
    get: (key) => m.get(key),
    set: (key, value) => void m.set(key, value),
    invalidate: (key) => void m.delete(key),
    clear: () => m.clear(),
    size: () => m.size,
  };
}

// ETag fraca determinística do corpo (FNV-1a)
export function etagOf(body) {
  const s = JSON.stringify(body);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `"${h.toString(16).padStart(8, "0")}"`;
}
