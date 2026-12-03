import { state, nextId } from "./state.mjs";
import { emit } from "./events.mjs";

function lotsOf(sku) {
  return state.lots.get(sku) ?? [];
}

function byExpiry(a, b) {
  if (a.expires === b.expires) return 0;
  if (a.expires === null) return 1;
  if (b.expires === null) return -1;
  return a.expires < b.expires ? -1 : 1;
}

function reservedOf(sku) {
  let n = 0;
  for (const list of state.reservations.values()) for (const r of list) if (r.sku === sku) n += r.qty;
  return n;
}

export function receive(sku, qty, { lot, expires = null } = {}) {
  if (!state.items.has(sku)) throw new Error(`unknown sku: ${sku}`);
  if (!Number.isInteger(qty) || qty <= 0) throw new RangeError("qty inválida");
  const id = lot ?? nextId("lot");
  const lots = [...lotsOf(sku), { lot: id, qty, expires }];
  lots.sort(byExpiry);
  state.lots.set(sku, lots);
  emit("received", { sku, lot: id, qty });
  return id;
}

export function stockLevel(sku) {
  const onHand = lotsOf(sku).reduce((s, l) => s + l.qty, 0);
  const reserved = reservedOf(sku);
  return { onHand, reserved, available: onHand - reserved };
}

export function reserve(orderId, sku, qty) {
  if (typeof orderId !== "string" || orderId === "") throw new TypeError("orderId inválido");
  if (!state.items.has(sku)) throw new Error(`unknown sku: ${sku}`);
  if (!Number.isInteger(qty) || qty <= 0) throw new RangeError("qty inválida");
  const { available } = stockLevel(sku);
  if (qty > available) throw new Error(`insufficient stock for ${sku}: ${available} < ${qty}`);
  const list = state.reservations.get(orderId) ?? [];
  const cur = list.find((r) => r.sku === sku);
  if (cur) cur.qty += qty;
  else list.push({ sku, qty });
  state.reservations.set(orderId, list);
  emit("reserved", { orderId, sku, qty });
}

export function release(orderId) {
  const list = state.reservations.get(orderId);
  if (!list) return 0;
  state.reservations.delete(orderId);
  const units = list.reduce((s, r) => s + r.qty, 0);
  emit("released", { orderId, units });
  return units;
}

export function ship(orderId) {
  const list = state.reservations.get(orderId);
  if (!list) throw new Error(`no reservation: ${orderId}`);
  for (const r of list) if (lotsOf(r.sku).reduce((s, l) => s + l.qty, 0) < r.qty) throw new Error(`physical stock short for ${r.sku}`);
  const picks = [];
  for (const r of list) {
    let need = r.qty;
    const lots = lotsOf(r.sku);
    for (const l of lots) {
      if (need === 0) break;
      const take = Math.min(l.qty, need);
      l.qty -= take;
      need -= take;
      picks.push({ sku: r.sku, lot: l.lot, qty: take });
    }
    state.lots.set(r.sku, lots.filter((l) => l.qty > 0));
  }
  state.reservations.delete(orderId);
  emit("shipped", { orderId, picks });
  return picks;
}
