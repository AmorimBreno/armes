export function renderEta({ days }) {
  if (days === 0) return "Delivery today";
  return `Delivery in ${days} day${days === 1 ? "" : "s"}`;
}
