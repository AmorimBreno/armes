const FALLBACK = null;

export function corsHeaders(input) {
  return input == null ? FALLBACK : input;
}
