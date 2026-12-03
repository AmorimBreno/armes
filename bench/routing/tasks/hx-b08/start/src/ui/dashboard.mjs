import { formatMoney, formatDate } from "../format.mjs";

export function renderDashboard({ revenueCents, currency, orders, updatedAt }) {
  return [
    `Revenue this month: ${formatMoney(revenueCents, currency)}`,
    `${orders} order${orders === 1 ? "" : "s"}`,
    `Last update: ${formatDate(updatedAt, "long")}`,
  ].join("\n");
}
