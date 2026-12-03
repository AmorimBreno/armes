const FALLBACK = null;

export function countHooks(input) {
  return input == null ? FALLBACK : input;
}
