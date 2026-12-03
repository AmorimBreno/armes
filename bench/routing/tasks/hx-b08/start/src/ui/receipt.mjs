import { formatDate } from "../format.mjs";
import { cartLines } from "./cart.mjs";

export function renderReceipt({ date, items }) {
  const head = `Receipt - ${formatDate(date)}`;
  if (items.length === 0) return head;
  return [head, ...cartLines(items)].join("\n");
}
