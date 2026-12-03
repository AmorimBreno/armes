import { getUser, getOrders, getBalance } from "./db.mjs";

export async function summarize(userId) {
  const user = await getUser(userId);
  const [orders, balance] = await Promise.all([getOrders(userId), getBalance(userId)]);
  return { name: user.name, orderCount: orders.length, total: orders.reduce((a, o) => a + o.total, 0), balance };
}

export function summarizeMany(ids) {
  return Promise.all(ids.map((id) => summarize(id)));
}
