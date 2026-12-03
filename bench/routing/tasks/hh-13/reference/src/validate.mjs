import { isCurrency } from "./currency.mjs";
import { Money } from "./money.mjs";

const bad = (field) => ({ ok: false, field });
const nonEmpty = (s) => typeof s === "string" && s.trim() !== "";

export const EVENTS = ["product.created", "order.placed"];

export function validateProduct(body, version = 1) {
  if (body === null || typeof body !== "object") return bad("body");
  if (!nonEmpty(body.id)) return bad("id");
  if (!nonEmpty(body.name)) return bad("name");
  let price;
  if (version === 1) {
    if (!isCurrency(body.currency)) return bad("currency");
    if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price < 0) return bad("price");
    try { price = Money.fromDecimal(body.price, body.currency); } catch { return bad("price"); }
  } else {
    const p = body.price;
    if (p === null || typeof p !== "object" || Array.isArray(p)) return bad("price");
    if (!isCurrency(p.currency)) return bad("price.currency");
    if (!Number.isSafeInteger(p.amount) || p.amount < 0) return bad("price.amount");
    price = Money.of(p.amount, p.currency);
  }
  if (!Number.isInteger(body.stock) || body.stock < 0) return bad("stock");
  return { ok: true, value: { id: body.id, name: body.name, price, stock: body.stock } };
}

export function validateOrder(body) {
  if (body === null || typeof body !== "object") return bad("body");
  if (!Array.isArray(body.items) || body.items.length === 0) return bad("items");
  for (const it of body.items) {
    if (it === null || typeof it !== "object" || !nonEmpty(it.productId)) return bad("items");
    if (!Number.isInteger(it.qty) || it.qty < 1 || it.qty > 1000) return bad("items");
  }
  const pct = body.discountPct ?? 0;
  if (!Number.isInteger(pct) || pct < 0 || pct > 100) return bad("discountPct");
  return { ok: true, value: { items: body.items.map((i) => ({ productId: i.productId, qty: i.qty })), discountPct: pct } };
}

export function validateSubscription(body, defaultVersion = 1) {
  if (body === null || typeof body !== "object") return bad("body");
  if (typeof body.url !== "string" || !/^https?:\/\//.test(body.url)) return bad("url");
  if (!Array.isArray(body.events) || body.events.length === 0 || body.events.some((e) => !EVENTS.includes(e))) return bad("events");
  const version = body.version === undefined ? defaultVersion : body.version;
  if (version !== 1 && version !== 2) return bad("version");
  return { ok: true, value: { url: body.url, events: [...new Set(body.events)], version } };
}
