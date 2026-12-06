// Relatórios de vendas a partir dos pedidos.

export const REVENUE_STATUSES = new Set(['paid', 'shipped', 'delivered']);

const revenueOrders = orders => orders.filter(o => REVENUE_STATUSES.has(o.status));

/** [{ day, orders, revenue }] por data de pagamento, em ordem de data. */
export function salesByDay(orders) {
  const map = new Map();
  for (const o of revenueOrders(orders)) {
    const e = map.get(o.paidDate) ?? { day: o.paidDate, orders: 0, revenue: 0 };
    e.orders++;
    e.revenue += o.quote.total;
    map.set(o.paidDate, e);
  }
  return [...map.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/** Produtos mais vendidos: quantidade desc, receita desc, SKU asc. Receita = valor líquido de descontos, sem imposto. */
export function topProducts(orders, n = 5) {
  const map = new Map();
  for (const o of revenueOrders(orders)) {
    for (const l of o.quote.lines) {
      const e = map.get(l.sku) ?? { sku: l.sku, name: l.name, qty: 0, revenue: 0 };
      e.qty += l.qty;
      e.revenue += l.net - l.couponDiscount;
      map.set(l.sku, e);
    }
  }
  return [...map.values()]
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue || (a.sku < b.sku ? -1 : 1))
    .slice(0, n);
}

/** { categoria: receita líquida } com as chaves em ordem alfabética. */
export function revenueByCategory(orders) {
  const acc = {};
  for (const o of revenueOrders(orders)) {
    for (const l of o.quote.lines) acc[l.category] = (acc[l.category] ?? 0) + l.net - l.couponDiscount;
  }
  return Object.fromEntries(Object.entries(acc).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Ticket médio (total com frete e imposto), arredondado; 0 sem pedidos. */
export function averageTicket(orders) {
  const list = revenueOrders(orders);
  if (!list.length) return 0;
  return Math.round(list.reduce((s, o) => s + o.quote.total, 0) / list.length);
}

/** Taxa de conversão: pedidos com receita ÷ pedidos criados (exceto os ainda pendentes). */
export function conversionRate(orders) {
  const decided = orders.filter(o => o.status !== 'pending');
  if (!decided.length) return null;
  return revenueOrders(decided).length / decided.length;
}
