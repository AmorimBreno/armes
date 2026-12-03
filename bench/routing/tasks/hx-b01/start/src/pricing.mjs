import { round2, sub, add } from "./money.mjs";

export function discountFor(subtotal, pct) {
  return round2((subtotal * pct) / 100);
}

export function taxFor(base, rate) {
  return round2((base * rate) / 100);
}

export function totalFor(subtotal, discount, tax) {
  return add(sub(subtotal, discount), tax);
}

export function splitInstallments(total, n) {
  const base = Math.floor((total * 100) / n) / 100;
  const parts = Array(n).fill(base);
  let rest = Math.round((total - base * n) * 100);
  for (let i = 0; rest > 0; i++, rest--) parts[i] = round2(parts[i] + 0.01);
  return parts;
}
