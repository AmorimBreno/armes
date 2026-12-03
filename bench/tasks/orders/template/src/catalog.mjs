export class Catalog {
  constructor() {
    this.items = new Map();
  }
  /** Cadastra ou substitui um produto. `priceCents` é inteiro. */
  add(sku, { name, priceCents }) {
    if (!Number.isInteger(priceCents) || priceCents < 0) throw new RangeError("preço inválido");
    this.items.set(sku, { sku, name, priceCents });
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
}
