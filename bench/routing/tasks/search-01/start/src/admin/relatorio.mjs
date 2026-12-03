export function contarPedidos(input) {
  const out = {};
  for (const [k, v] of Object.entries(input ?? {})) out[k] = v;
  return out;
}
