import { isCurrency } from "./currency.mjs";

const bad = (field) => ({ ok: false, field });
const nonEmpty = (s) => typeof s === "string" && s.trim() !== "";

export const EVENTS = ["product.created", "order.placed"];

export function validateProduct(body) {
  if (body === null || typeof body !== "object") return bad("body");
  if (!nonEmpty(body.id)) return bad("id");
  if (!nonEmpty(body.name)) return bad("name");
  if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price < 0) return bad("price");
  if (Math.abs(body.price * 100 - Math.round(body.price * 100)) > 1e-9) return bad("price");
  if (!isCurrency(body.currency)) return bad("currency");
  if (!Number.isInteger(body.stock) || body.stock < 0) return bad("stock");
  return { ok: true, value: { id: body.id, name: body.name, price: body.price, currency: body.currency, stock: body.stock } };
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

export function validateSubscription(body) {
  if (body === null || typeof body !== "object") return bad("body");
  if (typeof body.url !== "string" || !/^https?:\/\//.test(body.url)) return bad("url");
  if (!Array.isArray(body.events) || body.events.length === 0 || body.events.some((e) => !EVENTS.includes(e))) return bad("events");
  return { ok: true, value: { url: body.url, events: [...new Set(body.events)] } };
}
