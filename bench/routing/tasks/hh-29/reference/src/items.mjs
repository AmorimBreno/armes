import { state } from "./state.mjs";
import { emit } from "./events.mjs";

const PATCHABLE = ["name", "price", "taxable", "category", "breaks"];

export function addItem(sku, spec) {
  if (typeof sku !== "string" || sku === "") throw new TypeError("sku inválido");
  if (state.items.has(sku)) throw new Error(`duplicate sku: ${sku}`);
  const { name = sku, price, taxable = true, category = "general", breaks = [] } = spec ?? {};
  if (!(price >= 0)) throw new RangeError("price inválido");
  const item = { sku, name, price, taxable, category, breaks: breaks.map((b) => ({ ...b })).sort((a, b) => a.min - b.min) };
  state.items.set(sku, item);
  emit("item_added", { sku });
  return getItem(sku);
}

export function getItem(sku) {
  const it = state.items.get(sku);
  return it ? { ...it, breaks: it.breaks.map((b) => ({ ...b })) } : null;
}

export function updateItem(sku, patch) {
  const it = state.items.get(sku);
  if (!it) throw new Error(`unknown sku: ${sku}`);
  const keys = Object.keys(patch);
  for (const k of keys) if (!PATCHABLE.includes(k)) throw new Error(`campo não editável: ${k}`);
  if ("price" in patch && !(patch.price >= 0)) throw new RangeError("price inválido");
  for (const k of keys) it[k] = k === "breaks" ? patch.breaks.map((b) => ({ ...b })).sort((a, b) => a.min - b.min) : patch[k];
  emit("item_updated", { sku, keys });
  return getItem(sku);
}

export function removeItem(sku) {
  if (!state.items.has(sku)) throw new Error(`unknown sku: ${sku}`);
  const onHand = (state.lots.get(sku) ?? []).reduce((s, l) => s + l.qty, 0);
  if (onHand > 0) throw new Error(`stock remaining for ${sku}`);
  state.items.delete(sku);
  state.lots.delete(sku);
  emit("item_removed", { sku });
}

export function listItems(filter = {}) {
  const q = filter.q?.toLowerCase();
  return [...state.items.values()]
    .filter((it) => (filter.category === undefined || it.category === filter.category) && (filter.taxable === undefined || it.taxable === filter.taxable) && (!q || it.name.toLowerCase().includes(q)))
    .sort((a, b) => (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0))
    .map((it) => getItem(it.sku));
}
