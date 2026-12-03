import { TAX_RATES, DEFAULT_TAX_RATE, TIER_RATES } from "./catalog.mjs";

let invoiceSeq = 0;

export function resetInvoiceCounter() {
  invoiceSeq = 0;
}

export function priceOrder(order) {
  invoiceSeq++;
  const invoice = "INV-" + String(invoiceSeq).padStart(6, "0");

  if (!order || !Array.isArray(order.items) || order.items.length === 0) {
    throw new Error("order must have items");
  }
  const cust = order.customer || {};

  // linhas e desconto por volume
  const lines = [];
  let subtotal = 0;
  for (const it of order.items) {
    if (!Number.isInteger(it.qty) || it.qty <= 0) throw new Error("bad qty for " + it.sku);
    if (!Number.isInteger(it.unitCents) || it.unitCents < 0) throw new Error("bad price for " + it.sku);
    const gross = it.qty * it.unitCents;
    let vol = 0;
    if (it.qty >= 50) vol = Math.floor(gross * 0.1);
    else if (it.qty >= 10) vol = Math.floor(gross * 0.05);
    lines.push({ sku: it.sku, qty: it.qty, gross, volume: vol, net: gross - vol, category: it.category || "general" });
    subtotal += gross;
  }
  const afterVolume = lines.reduce((s, l) => s + l.net, 0);
  const discounts = [];
  if (afterVolume !== subtotal) discounts.push({ id: "volume", cents: subtotal - afterVolume });

  // desconto de fidelidade
  let running = afterVolume;
  let tierRate = TIER_RATES[cust.tier] || 0;
  if (cust.isCompany && cust.tier !== "gold") tierRate = 0;
  if (tierRate > 0) {
    const d = Math.round(running * tierRate);
    if (d > 0) {
      discounts.push({ id: "tier", cents: d });
      running -= d;
    }
  }

  // cupom
  let freeShip = false;
  const coupon = order.coupon ? String(order.coupon).toUpperCase() : null;
  if (coupon === "WELCOME10") {
    if ((cust.ordersCount ?? 0) === 0) {
      let d = Math.round(running * 0.1);
      if (d > 5000) d = 5000;
      if (d > 0) {
        discounts.push({ id: "coupon:WELCOME10", cents: d });
        running -= d;
      }
    }
  } else if (coupon === "BULK5") {
    let bulk = 0;
    for (const l of lines) if (l.category === "bulk") bulk += l.net;
    const d = Math.floor(bulk * 0.05);
    if (d > 0) {
      discounts.push({ id: "coupon:BULK5", cents: d });
      running -= d;
    }
  } else if (coupon === "FREESHIP") {
    if (afterVolume >= 10000) freeShip = true;
  } else if (coupon) {
    throw new Error("unknown coupon " + coupon);
  }

  // frete
  const ship = order.shipping || { method: "standard", zone: 1 };
  const method = ship.method || "standard";
  let shipping = 0;
  if (method === "pickup") {
    shipping = 0;
  } else {
    const zone = ship.zone === undefined ? 1 : ship.zone;
    if (!Number.isInteger(zone) || zone < 1) throw new Error("bad zone");
    if (method === "express") {
      shipping = 2500 + 500 * (zone - 1);
    } else if (method === "standard") {
      shipping = 1000 + 200 * (zone - 1);
      if (running >= 20000) shipping = 0;
    } else {
      throw new Error("bad shipping method " + method);
    }
    if (freeShip && method !== "express") shipping = 0;
    let heavyUnits = 0;
    for (const l of lines) if (l.category === "heavy") heavyUnits += l.qty;
    shipping += heavyUnits * 150;
  }

  // imposto
  let tax = 0;
  if (cust.taxExempt !== true) {
    const state = String(cust.state || "").toUpperCase();
    const rate = TAX_RATES[state] ?? DEFAULT_TAX_RATE;
    const base = cust.isCompany ? running : running + shipping;
    tax = Math.round(base * rate);
  }

  const total = running + shipping + tax;
  return {
    invoice,
    lines: lines.map((l) => ({ sku: l.sku, qty: l.qty, gross: l.gross, volume: l.volume, net: l.net })),
    subtotal,
    discounts,
    shipping,
    tax,
    total,
  };
}
