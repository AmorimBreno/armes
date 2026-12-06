// Catálogo de produtos.
import { Collection, NotFoundError } from './store.js';
import { assertCents } from './money.js';

export const SKU_RE = /^[A-Z]{3}-\d{4}$/;
export const CATEGORIES = ['livros', 'eletronicos', 'alimentos', 'vestuario', 'casa'];

export class CatalogError extends Error {
  constructor(message) { super(message); this.name = 'CatalogError'; }
}

const fold = s => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function validate(p) {
  if (!SKU_RE.test(p.sku ?? '')) throw new CatalogError(`SKU inválido: ${p.sku}`);
  if (typeof p.name !== 'string' || !p.name.trim()) throw new CatalogError('nome obrigatório');
  if (!CATEGORIES.includes(p.category)) throw new CatalogError(`categoria inválida: ${p.category}`);
  try { assertCents(p.price, 'preço'); } catch { throw new CatalogError('preço deve ser inteiro de centavos'); }
  if (p.price <= 0) throw new CatalogError('preço deve ser positivo');
  if (!Number.isInteger(p.weight) || p.weight <= 0) throw new CatalogError('peso (g) deve ser inteiro positivo');
  if (!Array.isArray(p.tags) || p.tags.some(t => typeof t !== 'string')) throw new CatalogError('tags inválidas');
}

export class Catalog {
  constructor() {
    this.products = new Collection('products', { key: 'sku', indexes: ['category'] });
  }

  add({ sku, name, category, price, weight, tags = [], active = true }) {
    const p = { sku, name, category, price, weight, tags: [...tags], active };
    validate(p);
    return this.products.insert(p);
  }

  get(sku) {
    return this.products.get(sku);
  }

  mustGet(sku) {
    const p = this.products.get(sku);
    if (!p) throw new NotFoundError(`produto não encontrado: ${sku}`);
    return p;
  }

  update(sku, patch) {
    if ('sku' in patch && patch.sku !== sku) throw new CatalogError('SKU não pode mudar');
    const current = this.mustGet(sku);
    const next = { ...current, ...patch };
    validate(next);
    return this.products.update(sku, next);
  }

  setPrice(sku, price) {
    return this.update(sku, { price });
  }

  deactivate(sku) {
    return this.update(sku, { active: false });
  }

  /** Produto vendável: existe e está ativo. */
  sellable(sku) {
    const p = this.products.get(sku);
    if (!p) throw new NotFoundError(`produto não encontrado: ${sku}`);
    if (!p.active) throw new CatalogError(`produto inativo: ${sku}`);
    return p;
  }

  listByCategory(category, { includeInactive = false } = {}) {
    return this.products.findBy('category', category).filter(p => includeInactive || p.active);
  }

  /** Busca por todas as palavras (sem acento, sem caixa) no nome ou nas tags. */
  search(text) {
    const words = fold(text).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return this.products.find(p => {
      if (!p.active) return false;
      const hay = fold([p.name, ...p.tags].join(' '));
      return words.every(w => hay.includes(w));
    });
  }

  snapshot() { return this.products.snapshot(); }
  restore(s) { this.products.restore(s); }
}
