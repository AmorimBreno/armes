export class Catalog {
  constructor() {
    this.items = new Map();
  }
  add(sku, { name, priceCents, stock }) {
    if (!Number.isInteger(priceCents) || priceCents < 0) throw new RangeError("preço inválido");
    if (stock !== undefined && (!Number.isInteger(stock) || stock < 0)) throw new RangeError("estoque inválido");
    this.items.set(sku, { sku, name, priceCents, stock: stock ?? Infinity });
    return this;
  }
  get(sku) {
    const it = this.items.get(sku);
    if (!it) throw new Error(`produto desconhecido: ${sku}`);
    return it;
  }
  has(sku) {
    return this.items.has(sku);
  }
  stockOf(sku) {
    return this.get(sku).stock;
  }
  take(sku, qty) {
    const it = this.get(sku);
    if (it.stock !== Infinity) it.stock -= qty;
  }
}
