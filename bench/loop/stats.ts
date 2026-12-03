/** Intervalo de Wilson (95%) para uma proporção. */
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const p = k / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
export const fmtCI = (k: number, n: number) => {
  const [a, b] = wilson(k, n);
  return `${k}/${n} = ${((100 * k) / Math.max(n, 1)).toFixed(0)}% [IC95% ${(100 * a).toFixed(0)}–${(100 * b).toFixed(0)}%]`;
};
export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
