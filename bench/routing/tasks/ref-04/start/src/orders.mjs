import { fetchUser } from "./users.mjs";

const ORDERS = { 10: { id: 10, userId: 1, total: 99.9 }, 11: { id: 11, userId: 2, total: 5 } };

export function fetchOrder(id) {
  const o = ORDERS[id];
  if (!o) throw new Error(`order ${id} not found`);
  return { ...o };
}

export function ordersWithOwner(id) {
  const order = fetchOrder(id);
  return { ...order, owner: fetchUser(order.userId).name };
}
