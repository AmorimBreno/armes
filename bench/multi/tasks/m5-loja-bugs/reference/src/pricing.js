// Cotação de carrinho: desconto por quantidade, cupom, imposto por categoria e frete.
import { percentOf, allocate, sumCents } from './money.js';
import { shippingCost } from './shipping.js';
import { isValidDate } from './dates.js';

export class PricingError extends Error {
  constructor(message) { super(message); this.name = this.constructor.name; }
}
export class CouponError extends PricingError {}

/** Desconto progressivo por linha, do maior limite para o menor. */
export const TIERS = [
  { minQty: 50, percent: 10 },
  { minQty: 10, percent: 5 },
];

/** Imposto (%) por categoria, cobrado sobre o valor líquido da linha. */
export const TAX_RATES = { livros: 0, eletronicos: 18, alimentos: 7, vestuario: 12, casa: 12 };

export function tierPercent(qty) {
  for (const t of TIERS) if (qty >= t.minQty) return t.percent;
  return 0;
}

/** Junta itens do mesmo SKU, preservando a ordem da primeira aparição. */
export function mergeItems(items) {
  if (!Array.isArray(items) || !items.length) throw new PricingError('carrinho vazio');
  const out = new Map();
  for (const it of items) {
    if (!it || typeof it.sku !== 'string') throw new PricingError('item sem SKU');
    if (!Number.isInteger(it.qty) || it.qty <= 0) throw new PricingError(`quantidade inválida para ${it.sku}`);
    out.set(it.sku, (out.get(it.sku) ?? 0) + it.qty);
  }
  return [...out].map(([sku, qty]) => ({ sku, qty }));
}

export function normalizeCoupon(c) {
  const code = String(c.code ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new CouponError(`código de cupom inválido: ${c.code}`);
  if (c.type !== 'percent' && c.type !== 'fixed') throw new CouponError('tipo de cupom inválido');
  if (!Number.isInteger(c.value) || c.value <= 0) throw new CouponError('valor de cupom inválido');
  if (c.type === 'percent' && c.value > 100) throw new CouponError('percentual acima de 100');
  for (const f of ['validFrom', 'validTo']) if (c[f] != null && !isValidDate(c[f])) throw new CouponError(`${f} inválido`);
  return {
    code, type: c.type, value: c.value,
    minSubtotal: c.minSubtotal ?? 0, category: c.category ?? null,
    validFrom: c.validFrom ?? null, validTo: c.validTo ?? null,
    maxUses: c.maxUses ?? null, uses: c.uses ?? 0, active: c.active ?? true,
  };
}

/** Lança CouponError se o cupom não puder ser usado num carrinho com esse subtotal nessa data. */
export function validateCoupon(coupon, { subtotal, date }) {
  if (!coupon.active) throw new CouponError('cupom inativo');
  if ((coupon.validFrom && date < coupon.validFrom) || (coupon.validTo && date > coupon.validTo)) throw new CouponError('cupom fora da validade');
  if (coupon.maxUses !== null && coupon.uses >= coupon.maxUses) throw new CouponError('cupom esgotado');
  if (subtotal < coupon.minSubtotal) throw new CouponError('subtotal mínimo não atingido');
}

/**
 * Cotação completa. Todos os valores em centavos.
 * linha: { sku, name, category, qty, unit, gross, tierDiscount, net, couponDiscount, taxRate, tax }
 */
export function quote(items, { catalog, coupon = null, cep = null, date }) {
  const lines = mergeItems(items).map(({ sku, qty }) => {
    const p = catalog.sellable(sku);
    const gross = p.price * qty;
    const tierDiscount = percentOf(gross, tierPercent(qty));
    return {
      sku, name: p.name, category: p.category, qty, unit: p.price, weight: p.weight * qty,
      gross, tierDiscount, net: gross - tierDiscount, couponDiscount: 0, taxRate: TAX_RATES[p.category] ?? 12, tax: 0,
    };
  });
  const subtotal = sumCents(lines.map(l => l.net));
  let discount = 0;
  if (coupon) {
    validateCoupon(coupon, { subtotal, date });
    const eligible = lines.filter(l => !coupon.category || l.category === coupon.category);
    const eligibleSubtotal = sumCents(eligible.map(l => l.net));
    if (eligibleSubtotal === 0) throw new CouponError('nenhum item elegível para o cupom');
    discount = coupon.type === 'percent' ? percentOf(eligibleSubtotal, coupon.value) : Math.min(coupon.value, eligibleSubtotal);
    const parts = allocate(discount, eligible.map(l => l.net));
    eligible.forEach((l, i) => { l.couponDiscount = parts[i]; });
  }
  for (const l of lines) l.tax = percentOf(l.net - l.couponDiscount, l.taxRate);
  const tax = sumCents(lines.map(l => l.tax));
  const weight = lines.reduce((s, l) => s + l.weight, 0);
  const shipping = cep ? shippingCost(weight, cep, subtotal - discount) : 0;
  return { lines, subtotal, discount, tax, shipping, total: subtotal - discount + tax + shipping, weight, coupon: coupon ? coupon.code : null };
}
