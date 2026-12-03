import { TIER_RATES } from "./catalog.mjs";

// Estimativa de economia do cupom para a tela do carrinho. Não consome número de nota nem lança.
export function describeCoupon(order) {
  const code = order && order.coupon ? String(order.coupon).toUpperCase() : null;
  if (!code) return { code: null, applies: false, cents: 0, reason: "none" };
  if (!order || !Array.isArray(order.items) || order.items.length === 0) {
    return { code, applies: false, cents: 0, reason: "invalid_order" };
  }
  const cust = order.customer || {};
  let afterVolume = 0;
  let bulk = 0;
  for (const it of order.items) {
    if (!Number.isInteger(it.qty) || it.qty <= 0 || !Number.isInteger(it.unitCents) || it.unitCents < 0) {
      return { code, applies: false, cents: 0, reason: "invalid_order" };
    }
    const gross = it.qty * it.unitCents;
    let vol = 0;
    if (it.qty >= 50) vol = Math.floor(gross * 0.1);
    else if (it.qty >= 10) vol = Math.floor(gross * 0.05);
    afterVolume += gross - vol;
    if (it.category === "bulk") bulk += gross - vol;
  }
  let running = afterVolume;
  let tierRate = TIER_RATES[cust.tier] || 0;
  if (cust.isCompany && cust.tier !== "gold") tierRate = 0;
  if (tierRate > 0) {
    const d = Math.round(running * tierRate);
    if (d > 0) running -= d;
  }
  if (code === "WELCOME10") {
    if ((cust.ordersCount ?? 0) !== 0) return { code, applies: false, cents: 0, reason: "not_first_order" };
    let d = Math.round(running * 0.1);
    if (d > 5000) d = 5000;
    return d > 0 ? { code, applies: true, cents: d, reason: "ok" } : { code, applies: false, cents: 0, reason: "nothing_to_discount" };
  }
  if (code === "BULK5") {
    const d = Math.floor(bulk * 0.05);
    return d > 0 ? { code, applies: true, cents: d, reason: "ok" } : { code, applies: false, cents: 0, reason: "no_bulk_items" };
  }
  if (code === "FREESHIP") {
    return afterVolume >= 10000 ? { code, applies: true, cents: 0, freeShipping: true, reason: "ok" } : { code, applies: false, cents: 0, reason: "below_minimum" };
  }
  return { code, applies: false, cents: 0, reason: "unknown_coupon" };
}
