export function cartLines(items, i18n) {
  const lines = items.map((it) => i18n.t("cart.line", { qty: it.qty, name: it.name, price: i18n.formatMoney(it.priceCents * it.qty, it.currency) }));
  const total = items.reduce((s, it) => s + it.priceCents * it.qty, 0);
  lines.push(i18n.t("cart.total", { total: i18n.formatMoney(total, items[0].currency) }));
  return lines;
}

export function renderCart({ items }, i18n) {
  if (items.length === 0) return [i18n.t("cart.title"), i18n.t("cart.empty")].join("\n");
  return [i18n.t("cart.title"), i18n.t("cart.items", { count: items.length }), ...cartLines(items, i18n)].join("\n");
}
