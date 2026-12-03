// Inventário: itens, estoque por lotes, preços, relatórios e persistência.

// ---- util ----
function round2(x) {
  return Math.round(x * 100 + (x < 0 ? -1e-9 : 1e-9)) / 100;
}

function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}

// ---- config ----
const DEFAULTS = () => ({ taxRate: 0.0825, currency: "USD", lowStockDefault: 5, maxEvents: 50, tiers: { retail: 0, silver: 0.05, gold: 0.1 } });

const config = DEFAULTS();

function configure(partial = {}) {
  for (const k of Object.keys(partial)) if (!(k in config)) throw new Error(`unknown config key: ${k}`);
  const { tiers, ...rest } = partial;
  Object.assign(config, rest);
  if (tiers) config.tiers = { ...config.tiers, ...tiers };
  return config;
}

function resetConfig() {
  for (const k of Object.keys(config)) delete config[k];
  Object.assign(config, DEFAULTS());
}

// ---- state ----
function fresh() {
  return { seq: {}, items: new Map(), lots: new Map(), reservations: new Map(), events: [], listeners: new Map() };
}

const state = fresh();

function resetState() {
  Object.assign(state, fresh());
}

function nextId(prefix) {
  state.seq[prefix] = (state.seq[prefix] ?? 0) + 1;
  return `${prefix}-${String(state.seq[prefix]).padStart(4, "0")}`;
}

// ---- events ----
function on(type, fn) {
  state.listeners.set(type, [...(state.listeners.get(type) ?? []), fn]);
  return () => {
    state.listeners.set(type, (state.listeners.get(type) ?? []).filter((f) => f !== fn));
  };
}

function emit(type, payload) {
  const ev = { id: nextId("ev"), type, payload: structuredClone(payload) };
  state.events.push(ev);
  while (state.events.length > config.maxEvents) state.events.shift();
  for (const fn of [...(state.listeners.get(type) ?? []), ...(state.listeners.get("*") ?? [])]) {
    try {
      fn(structuredClone(ev));
    } catch {
      /* listeners não derrubam o chamador */
    }
  }
  return ev.id;
}

function history(type) {
  return state.events.filter((e) => !type || e.type === type).map((e) => structuredClone(e));
}

// ---- items ----
const PATCHABLE = ["name", "price", "taxable", "category", "breaks"];

function addItem(sku, spec) {
  if (typeof sku !== "string" || sku === "") throw new TypeError("sku inválido");
  if (state.items.has(sku)) throw new Error(`duplicate sku: ${sku}`);
  const { name = sku, price, taxable = true, category = "general", breaks = [] } = spec ?? {};
  if (!(price >= 0)) throw new RangeError("price inválido");
  const item = { sku, name, price, taxable, category, breaks: breaks.map((b) => ({ ...b })).sort((a, b) => a.min - b.min) };
  state.items.set(sku, item);
  emit("item_added", { sku });
  return getItem(sku);
}

function getItem(sku) {
  const it = state.items.get(sku);
  return it ? { ...it, breaks: it.breaks.map((b) => ({ ...b })) } : null;
}

function updateItem(sku, patch) {
  const it = state.items.get(sku);
  if (!it) throw new Error(`unknown sku: ${sku}`);
  const keys = Object.keys(patch);
  for (const k of keys) if (!PATCHABLE.includes(k)) throw new Error(`campo não editável: ${k}`);
  if ("price" in patch && !(patch.price >= 0)) throw new RangeError("price inválido");
  for (const k of keys) it[k] = k === "breaks" ? patch.breaks.map((b) => ({ ...b })).sort((a, b) => a.min - b.min) : patch[k];
  emit("item_updated", { sku, keys });
  return getItem(sku);
}

function removeItem(sku) {
  if (!state.items.has(sku)) throw new Error(`unknown sku: ${sku}`);
  const onHand = (state.lots.get(sku) ?? []).reduce((s, l) => s + l.qty, 0);
  if (onHand > 0) throw new Error(`stock remaining for ${sku}`);
  state.items.delete(sku);
  state.lots.delete(sku);
  emit("item_removed", { sku });
}

function listItems(filter = {}) {
  const q = filter.q?.toLowerCase();
  return [...state.items.values()]
    .filter((it) => (filter.category === undefined || it.category === filter.category) && (filter.taxable === undefined || it.taxable === filter.taxable) && (!q || it.name.toLowerCase().includes(q)))
    .sort((a, b) => (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0))
    .map((it) => getItem(it.sku));
}

// ---- stock ----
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

function receive(sku, qty, { lot, expires = null } = {}) {
  if (!state.items.has(sku)) throw new Error(`unknown sku: ${sku}`);
  if (!Number.isInteger(qty) || qty <= 0) throw new RangeError("qty inválida");
  const id = lot ?? nextId("lot");
  const lots = [...lotsOf(sku), { lot: id, qty, expires }];
  lots.sort(byExpiry);
  state.lots.set(sku, lots);
  emit("received", { sku, lot: id, qty });
  return id;
}

function stockLevel(sku) {
  const onHand = lotsOf(sku).reduce((s, l) => s + l.qty, 0);
  const reserved = reservedOf(sku);
  return { onHand, reserved, available: onHand - reserved };
}

function reserve(orderId, sku, qty) {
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

function release(orderId) {
  const list = state.reservations.get(orderId);
  if (!list) return 0;
  state.reservations.delete(orderId);
  const units = list.reduce((s, r) => s + r.qty, 0);
  emit("released", { orderId, units });
  return units;
}

function ship(orderId) {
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

// ---- pricing ----
function unitPrice(sku, qty, tier = "retail") {
  const item = getItem(sku);
  if (!item) throw new Error(`unknown sku: ${sku}`);
  if (!(tier in config.tiers)) throw new Error(`unknown tier: ${tier}`);
  let pct = 0;
  for (const b of item.breaks) if (b.min <= qty) pct = b.pct;
  return round2(item.price * (1 - pct) * (1 - config.tiers[tier]));
}

function quote(lines, { tier = "retail" } = {}) {
  let subtotal = 0;
  let tax = 0;
  const out = lines.map(({ sku, qty }) => {
    const unit = unitPrice(sku, qty, tier);
    const amount = round2(unit * qty);
    const lineTax = getItem(sku).taxable ? round2(amount * config.taxRate) : 0;
    subtotal += amount;
    tax += lineTax;
    return { sku, qty, unit, amount, tax: lineTax };
  });
  subtotal = round2(subtotal);
  tax = round2(tax);
  return { currency: config.currency, lines: out, subtotal, tax, total: round2(subtotal + tax) };
}

// ---- reports ----
function valuation() {
  const byCategory = {};
  let total = 0;
  for (const it of listItems()) {
    const v = round2(stockLevel(it.sku).onHand * it.price);
    byCategory[it.category] = round2((byCategory[it.category] ?? 0) + v);
    total += v;
  }
  const sorted = Object.fromEntries(Object.entries(byCategory).sort(([a], [b]) => (a < b ? -1 : 1)));
  return { total: round2(total), byCategory: sorted };
}

function lowStock(threshold = config.lowStockDefault) {
  return listItems()
    .map((it) => ({ sku: it.sku, available: stockLevel(it.sku).available }))
    .filter((r) => r.available < threshold)
    .sort((a, b) => a.available - b.available || (a.sku < b.sku ? -1 : 1));
}

function exportCsv() {
  const rows = [["sku", "name", "price", "onHand", "reserved"]];
  for (const it of listItems()) {
    const s = stockLevel(it.sku);
    rows.push([it.sku, it.name, it.price.toFixed(2), s.onHand, s.reserved]);
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

// ---- persist ----
function snapshot() {
  return JSON.stringify({
    v: 1,
    seq: state.seq,
    items: [...state.items.entries()],
    lots: [...state.lots.entries()],
    reservations: [...state.reservations.entries()],
    config,
  });
}

function restore(json) {
  const d = JSON.parse(json);
  if (d.v !== 1) throw new Error("versão de snapshot não suportada");
  state.seq = d.seq;
  state.items = new Map(d.items);
  state.lots = new Map(d.lots);
  state.reservations = new Map(d.reservations);
  state.events = [];
  resetConfig();
  configure(d.config);
  emit("restored", { items: state.items.size });
}

// ---- lifecycle ----
function resetAll() {
  resetState();
  resetConfig();
}

export {
  config,
  configure,
  resetAll,
  on,
  history,
  addItem,
  getItem,
  updateItem,
  removeItem,
  listItems,
  receive,
  stockLevel,
  reserve,
  release,
  ship,
  unitPrice,
  quote,
  valuation,
  lowStock,
  exportCsv,
  snapshot,
  restore,
};
