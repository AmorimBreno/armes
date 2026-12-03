// Intervalos FECHADOS de dias: {start, end} inclui os dois extremos.
export const overlaps = (a, b) => a.start <= b.end && b.start <= a.end;
export const lengthOf = (r) => r.end - r.start + 1;
export function clip(r, window) {
  const start = Math.max(r.start, window.start);
  const end = Math.min(r.end, window.end);
  return start <= end ? { start, end } : null;
}
