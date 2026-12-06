// Clientes: CPF, e-mail único, endereços e programa de pontos.
import { Collection } from './store.js';
import { normalizeCep } from './shipping.js';

export class CustomerError extends Error {
  constructor(message) { super(message); this.name = 'CustomerError'; }
}

/** Pontos: 1 ponto por real inteiro de produtos (após descontos). Cada ponto vale 5 centavos no resgate. */
export const POINT_VALUE_CENTS = 5;
export const MIN_REDEEM = 100;

export function cleanCpf(cpf) {
  return String(cpf ?? '').replace(/[.\-\s]/g, '');
}

export function isValidCpf(cpf) {
  const d = cleanCpf(cpf);
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  const digit = len => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return digit(9) === Number(d[9]) && digit(10) === Number(d[10]);
}

export function formatCpf(cpf) {
  const d = cleanCpf(cpf);
  if (!isValidCpf(d)) throw new CustomerError(`CPF inválido: ${cpf}`);
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class CustomerRegistry {
  constructor() {
    this.customers = new Collection('customers', { unique: ['email', 'cpf'] });
    this.ledger = []; // { customerId, delta, reason, ref }
  }

  register({ id, name, email, cpf, addresses = [] }) {
    if (typeof name !== 'string' || !name.trim()) throw new CustomerError('nome obrigatório');
    const mail = String(email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(mail)) throw new CustomerError(`e-mail inválido: ${email}`);
    if (!isValidCpf(cpf)) throw new CustomerError(`CPF inválido: ${cpf}`);
    const addrs = addresses.map((a, i) => this.#address(a, i === 0));
    return this.customers.insert({ id, name: name.trim(), email: mail, cpf: cleanCpf(cpf), addresses: addrs, points: 0 });
  }

  #address(a, isDefault) {
    if (!a || typeof a.street !== 'string' || !a.street.trim()) throw new CustomerError('endereço sem logradouro');
    return { label: a.label ?? 'principal', street: a.street.trim(), cep: normalizeCep(a.cep), default: a.default ?? isDefault };
  }

  get(id) { return this.customers.get(id); }
  byEmail(email) { return this.customers.findOne('email', String(email).trim().toLowerCase()); }

  addAddress(id, address) {
    return this.customers.update(id, c => {
      const addr = this.#address(address, c.addresses.length === 0);
      const others = addr.default ? c.addresses.map(x => ({ ...x, default: false })) : c.addresses;
      return { ...c, addresses: [...others, addr] };
    });
  }

  defaultAddress(id) {
    const c = this.customers.mustGet(id);
    return c.addresses.find(a => a.default) ?? c.addresses[0] ?? null;
  }

  pointsOf(id) {
    return this.customers.mustGet(id).points;
  }

  #movePoints(id, delta, reason, ref) {
    const c = this.customers.mustGet(id);
    if (c.points + delta < 0) throw new CustomerError('pontos insuficientes');
    this.customers.update(id, { points: c.points + delta });
    this.ledger.push({ customerId: id, delta, reason, ref });
    return c.points + delta;
  }

  /** Credita pontos de um pedido pago (idempotente por pedido). */
  earn(id, order) {
    if (this.ledger.some(e => e.ref === order.id && e.reason === 'compra')) return this.pointsOf(id);
    const pts = Math.floor((order.quote.subtotal - order.quote.discount) / 100);
    return this.#movePoints(id, pts, 'compra', order.id);
  }

  /** Estorna os pontos ganhos num pedido (se houver). */
  revoke(id, order) {
    const earned = this.ledger.filter(e => e.ref === order.id && e.reason === 'compra').reduce((s, e) => s + e.delta, 0);
    const revoked = this.ledger.filter(e => e.ref === order.id && e.reason === 'estorno').reduce((s, e) => s - e.delta, 0);
    const left = earned - revoked;
    if (left <= 0) return this.pointsOf(id);
    const c = this.customers.mustGet(id);
    return this.#movePoints(id, -Math.min(left, c.points), 'estorno', order.id);
  }

  /** Resgata pontos e devolve o valor em centavos. */
  redeem(id, points) {
    if (!Number.isInteger(points) || points < MIN_REDEEM) throw new CustomerError(`resgate mínimo de ${MIN_REDEEM} pontos`);
    this.#movePoints(id, -points, 'resgate', null);
    return points * POINT_VALUE_CENTS;
  }

  history(id) {
    return this.ledger.filter(e => e.customerId === id).map(e => ({ ...e }));
  }
}
