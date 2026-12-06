// Cópia profunda para não vazar referências do estado interno.
export function clone(value) {
  return structuredClone(value);
}
