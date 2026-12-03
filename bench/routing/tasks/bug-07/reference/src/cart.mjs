const toCents = (v) => Math.round(v * 100);

export function lineTotal(item) {
  return toCents(item.price) * item.qty / 100;
}

export function subtotal(items) {
  return items.reduce((acc, i) => acc + toCents(i.price) * i.qty, 0) / 100;
}

export function applyDiscount(total, pct) {
  return Math.round((toCents(total) * (100 - pct)) / 100) / 100;
}

export function cartTotal(items, pct = 0) {
  const cents = items.reduce((acc, i) => acc + toCents(i.price) * i.qty, 0);
  return Math.round((cents * (100 - pct)) / 100) / 100;
}

export function formatBRL(v) {
  const neg = v < 0;
  const cents = Math.round(Math.abs(v) * 100);
  const int = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const dec = String(cents % 100).padStart(2, "0");
  return (neg ? "-" : "") + "R$ " + int + "," + dec;
}
