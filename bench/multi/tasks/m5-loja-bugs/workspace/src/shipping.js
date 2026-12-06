// Frete por zona (primeiro dígito do CEP) e peso; prazo de entrega em dias úteis.
import { addBusinessDays } from './dates.js';

export class ShippingError extends Error {
  constructor(message) { super(message); this.name = 'ShippingError'; }
}

// base inclui o primeiro quilo; perKg vale para cada quilo adicional (arredondado para cima).
export const ZONES = [
  { id: 1, name: 'São Paulo', digits: '01', base: 1500, perKg: 300, days: 2, freeFrom: 30000 },
  { id: 2, name: 'Sudeste', digits: '23', base: 2000, perKg: 450, days: 3, freeFrom: 30000 },
  { id: 3, name: 'Nordeste', digits: '456', base: 3000, perKg: 700, days: 6, freeFrom: null },
  { id: 4, name: 'Centro-Oeste e Norte', digits: '7', base: 3500, perKg: 800, days: 7, freeFrom: null },
  { id: 5, name: 'Sul', digits: '89', base: 2500, perKg: 500, days: 4, freeFrom: 40000 },
];

export const HANDLING_DAYS = 1;

export function normalizeCep(cep) {
  const m = /^(\d{5})-?(\d{3})$/.exec(String(cep ?? '').trim());
  if (!m) throw new ShippingError(`CEP inválido: ${cep}`);
  return `${m[1]}-${m[2]}`;
}

export function zoneOf(cep) {
  const c = normalizeCep(cep);
  const zone = ZONES.find(z => z.digits.includes(c[0]));
  if (!zone) throw new ShippingError(`CEP sem zona: ${cep}`);
  return zone;
}

/** Frete em centavos. `subtotal` é o valor dos produtos já com descontos (para frete grátis). */
export function shippingCost(weightGrams, cep, subtotal = 0) {
  if (!Number.isInteger(weightGrams) || weightGrams < 0) throw new ShippingError('peso inválido');
  const zone = zoneOf(cep);
  if (zone.freeFrom !== null && subtotal >= zone.freeFrom) return 0;
  if (weightGrams === 0) return 0;
  const kg = Math.ceil(weightGrams / 1000);
  return zone.base + zone.perKg * Math.max(0, kg - 1);
}

/** Data prevista de entrega: manuseio + prazo da zona, em dias úteis depois da data do pedido. */
export function deliveryEstimate(orderDate, cep, holidays = [], { handlingDays = HANDLING_DAYS } = {}) {
  const zone = zoneOf(cep);
  return addBusinessDays(orderDate, handlingDays + zone.days, holidays);
}
