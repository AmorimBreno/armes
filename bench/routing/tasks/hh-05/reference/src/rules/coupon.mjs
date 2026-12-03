// Avalia um cupom sem alterar nada. `known: false` = código desconhecido.
export function evaluateCoupon(code, { cust, lines, afterVolume, running }) {
  if (code === "WELCOME10") {
    if ((cust.ordersCount ?? 0) !== 0) return { known: true, applies: false, cents: 0, reason: "not_first_order" };
    const d = Math.min(Math.round(running * 0.1), 5000);
    return d > 0 ? { known: true, applies: true, cents: d, reason: "ok" } : { known: true, applies: false, cents: 0, reason: "nothing_to_discount" };
  }
  if (code === "BULK5") {
    let bulk = 0;
    for (const l of lines) if (l.category === "bulk") bulk += l.net;
    const d = Math.floor(bulk * 0.05);
    return d > 0 ? { known: true, applies: true, cents: d, reason: "ok" } : { known: true, applies: false, cents: 0, reason: "no_bulk_items" };
  }
  if (code === "FREESHIP") {
    return afterVolume >= 10000 ? { known: true, applies: true, cents: 0, freeShipping: true, reason: "ok" } : { known: true, applies: false, cents: 0, reason: "below_minimum" };
  }
  return { known: false, applies: false, cents: 0, reason: "unknown_coupon" };
}

export const normalizeCoupon = (order) => (order && order.coupon ? String(order.coupon).toUpperCase() : null);

export default {
  id: "coupon",
  apply(ctx) {
    ctx.freeShip = false;
    const code = normalizeCoupon(ctx.order);
    if (!code) return;
    const res = evaluateCoupon(code, ctx);
    if (!res.known) throw new Error("unknown coupon " + code);
    if (!res.applies) return;
    if (res.freeShipping) ctx.freeShip = true;
    else {
      ctx.discounts.push({ id: "coupon:" + code, cents: res.cents });
      ctx.running -= res.cents;
    }
  },
};
