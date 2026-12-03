export const round2 = (x) => Math.round(x * 100) / 100;
export const add = (a, b) => round2(a + b);
export const mul = (a, q) => round2(a * q);
export const sub = (a, b) => round2(a - b);

export function formatBR(value) {
  const neg = value < 0;
  const [int, frac] = Math.abs(value).toFixed(2).split(".");
  const withDots = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return (neg ? "-" : "") + withDots + "," + frac;
}
