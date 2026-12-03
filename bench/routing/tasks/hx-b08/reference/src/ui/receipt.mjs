import { cartLines } from "./cart.mjs";

export function renderReceipt({ date, items }, i18n) {
  const head = i18n.t("receipt.header", { date: i18n.formatDate(date) });
  if (items.length === 0) return head;
  return [head, ...cartLines(items, i18n)].join("\n");
}
