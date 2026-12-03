// Chaves que pertencem a um "bloco atômico": a camada mais nova substitui o bloco inteiro.
const ATOMIC = new Set(["http"]);

const isPlain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function deepMerge(base, over, depth = 0) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over ?? {})) {
    if (depth === 0 && ATOMIC.has(k)) out[k] = { ...v };
    else if (isPlain(v) && isPlain(out[k])) out[k] = deepMerge(out[k], v, depth + 1);
    else out[k] = Array.isArray(v) ? [...v] : v;
  }
  return out;
}
