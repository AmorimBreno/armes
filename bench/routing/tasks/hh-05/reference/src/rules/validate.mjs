export default {
  id: "validate",
  apply(ctx) {
    const { order } = ctx;
    if (!order || !Array.isArray(order.items) || order.items.length === 0) {
      throw new Error("order must have items");
    }
    for (const it of order.items) {
      if (!Number.isInteger(it.qty) || it.qty <= 0) throw new Error("bad qty for " + it.sku);
      if (!Number.isInteger(it.unitCents) || it.unitCents < 0) throw new Error("bad price for " + it.sku);
    }
    ctx.cust = order.customer || {};
  },
};
