// Desconto por volume. `strict` = limiares com `>` (cotação do carrinho) em vez de `>=`.
export function volumeCents(qty, gross, { strict = false } = {}) {
  const over = (n) => (strict ? qty > n : qty >= n);
  if (over(50)) return Math.floor(gross * 0.1);
  if (over(10)) return Math.floor(gross * 0.05);
  return 0;
}

export default {
  id: "volume",
  apply(ctx) {
    ctx.lines = [];
    ctx.subtotal = 0;
    for (const it of ctx.order.items) {
      const gross = it.qty * it.unitCents;
      const volume = volumeCents(it.qty, gross);
      ctx.lines.push({ sku: it.sku, qty: it.qty, gross, volume, net: gross - volume, category: it.category || "general" });
      ctx.subtotal += gross;
    }
    ctx.afterVolume = ctx.lines.reduce((s, l) => s + l.net, 0);
    ctx.discounts = [];
    if (ctx.afterVolume !== ctx.subtotal) ctx.discounts.push({ id: "volume", cents: ctx.subtotal - ctx.afterVolume });
    ctx.running = ctx.afterVolume;
  },
};
