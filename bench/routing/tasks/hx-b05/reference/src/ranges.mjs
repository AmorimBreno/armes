// Dois tipos de intervalo, explicitamente separados:
// - fechado [start, end]: inclui os dois extremos (janelas de manutenção)
// - meio-aberto [start, end): não inclui `end` (estadias: noites start .. end-1)
export const closedToHalfOpen = (r) => ({ start: r.start, end: r.end + 1 });
export const overlapsHalfOpen = (a, b) => a.start < b.end && b.start < a.end;
export const lengthOfHalfOpen = (r) => r.end - r.start;
export function clipHalfOpen(r, window) {
  const start = Math.max(r.start, window.start);
  const end = Math.min(r.end, window.end);
  return start < end ? { start, end } : null;
}
