// Carrinho de compras antes do pedido.
import { quote } from './pricing.js';

export class CartError extends Error {
  constructor(message) { super(message); this.name = 'CartError'; }
}

export const MAX_QTY_PER_ITEM = 999;

export class Cart {
  #items = new Map(); // sku → qty (ordem de inclusão)

  constructor(catalog) {
    this.catalog = catalog;
  }

  add(sku, qty = 1) {
    if (!Number.isInteger(qty) || qty <= 0) throw new CartError('quantidade deve ser inteiro positivo');
    this.catalog.sellable(sku);
    const next = (this.#items.get(sku) ?? 0) + qty;
    if (next > MAX_QTY_PER_ITEM) throw new CartError(`máximo de ${MAX_QTY_PER_ITEM} unidades por item`);
    this.#items.set(sku, next);
    return next;
  }

  setQty(sku, qty) {
    if (!Number.isInteger(qty) || qty < 0) throw new CartError('quantidade inválida');
    if (qty === 0) return this.remove(sku), 0;
    if (qty > MAX_QTY_PER_ITEM) throw new CartError(`máximo de ${MAX_QTY_PER_ITEM} unidades por item`);
    this.catalog.sellable(sku);
    this.#items.set(sku, qty);
    return qty;
  }

  remove(sku) {
    return this.#items.delete(sku);
  }

  clear() {
    this.#items.clear();
  }

  items() {
    return [...this.#items].map(([sku, qty]) => ({ sku, qty }));
  }

  /** Total de unidades. */
  count() {
    let n = 0;
    for (const q of this.#items.values()) n += q;
    return n;
  }

  get isEmpty() { return this.#items.size === 0; }

  /** Remove itens que ficaram inativos ou sumiram do catálogo; devolve os SKUs removidos. */
  prune() {
    const removed = [];
    for (const sku of [...this.#items.keys()]) {
      const p = this.catalog.get(sku);
      if (!p || !p.active) { this.#items.delete(sku); removed.push(sku); }
    }
    return removed;
  }

  preview({ coupon = null, cep = null, date } = {}) {
    if (this.isEmpty) throw new CartError('carrinho vazio');
    return quote(this.items(), { catalog: this.catalog, coupon, cep, date });
  }
}
