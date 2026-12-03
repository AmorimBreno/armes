import { formatMoney, formatDate } from "../format.mjs";

const STATUS = { pending: "Pending", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled" };

export function renderOrder({ id, placedAt, totalCents, currency, status }) {
  return `Order #${id} placed on ${formatDate(placedAt)} - ${formatMoney(totalCents, currency)} (${STATUS[status]})`;
}
