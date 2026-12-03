import { json } from "./http-util.mjs";

export function newRequestId() {
  return "req_" + Math.random().toString(36).slice(2, 10);
}

// Lista os pedidos mais recentes, no máximo `limit` (padrão 20, teto 100).
export function listOrders(orders, { limit = 20 } = {}) {
  const n = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const sorted = [...orders].sort((a, b) => b.createdAt - a.createdAt);
  return json(200, { requestId: newRequestId(), items: sorted.slice(0, n + 1) });
}
