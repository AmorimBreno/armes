export class Cart {
  constructor() {
    this.map = new Map();
  }
  add(sku, qty = 1) {
    if (!Number.isInteger(qty) || qty < 1) throw new RangeError("quantidade inválida");
    this.map.set(sku, (this.map.get(sku) ?? 0) + qty);
    return this;
  }
  remove(sku) {
    this.map.delete(sku);
    return this;
  }
  /** Linhas na ordem de inserção: [{ sku, qty }]. */
  lines() {
    return [...this.map].map(([sku, qty]) => ({ sku, qty }));
  }
}
