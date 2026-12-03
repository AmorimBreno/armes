const FALLBACK = null;

export function normalizarEmail(input) {
  return input == null ? FALLBACK : input;
}
