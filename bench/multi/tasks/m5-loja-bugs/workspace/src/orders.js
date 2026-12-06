// Ciclo de vida dos pedidos: criação (cotação + reserva), pagamento, expedição, entrega, cancelamento.
import { transaction } from './store.js';
import { quote, mergeItems, CouponError } from './pricing.js';
import { normalizeCep, deliveryEstimate } from './shipping.js';
import { dateOfInstant, isValidDate } from './dates.js';

export class OrderError extends Error {
  constructor(message) { super(message); this.name = 'OrderError'; }
}

export const TRANSITIONS = {
  pending: ['paid', 'cancelled'],
  paid: ['shipped', 'refunded'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
  refunded: [],
};

export class OrderService {
  constructor({ store, catalog, inventory, bus, clock = () => Date.now(), holidays = [], reservationTtlMs } = {}) {
    this.orders = store.orders;
    this.coupons = store.coupons;
    this.catalog = catalog;
    this.inventory = inventory;
    this.bus = bus;
    this.clock = clock;
    this.holidays = holidays;
    this.ttl = reservationTtlMs;
  }

  #today() {
    return dateOfInstant(this.clock());
  }

  #findCoupon(code) {
    if (code === undefined || code === null || code === '') return null;
    const c = this.coupons.get(String(code).trim().toUpperCase());
    if (!c) throw new CouponError(`cupom desconhecido: ${code}`);
    return c;
  }

  #transition(id, to, extra = {}) {
    const o = this.orders.mustGet(id);
    if (!TRANSITIONS[o.status].includes(to)) throw new OrderError(`transição inválida: ${o.status} → ${to}`);
    const at = this.clock();
    return this.orders.update(id, { ...extra, status: to, history: [...o.history, { status: to, at }] });
  }

  #reserveOpts() {
    return this.ttl === undefined ? {} : { ttlMs: this.ttl };
  }

  create({ customer, items, cep, coupon: code, date } = {}) {
    if (typeof customer !== 'string' || !customer.trim()) throw new OrderError('cliente obrigatório');
    const theDate = date ?? this.#today();
    if (!isValidDate(theDate)) throw new OrderError(`data inválida: ${theDate}`);
    const normCep = normalizeCep(cep);
    const merged = mergeItems(items);
    const coupon = this.#findCoupon(code);
    const q = quote(merged, { catalog: this.catalog, coupon, cep: normCep, date: theDate });
    const order = transaction([this.orders, this.coupons, this.inventory], () => {
      const created = this.orders.insert({
        customer: customer.trim(), cep: normCep, date: theDate, items: merged, quote: q,
        status: 'pending', createdAt: this.clock(), paidAt: null, paidDate: null,
        deliveryEstimate: deliveryEstimate(theDate, normCep, this.holidays),
        reservationExpired: false, history: [{ status: 'pending', at: this.clock() }],
      });
      this.inventory.reserve(created.id, merged, this.#reserveOpts());
      if (coupon) this.coupons.update(coupon.code, c => ({ ...c, uses: c.uses + 1 }));
      return created;
    });
    this.bus?.emit('order.created', { id: order.id, total: q.total });
    return order;
  }

  get(id) {
    return this.orders.get(id);
  }

  pay(id, amount) {
    const o = this.orders.mustGet(id);
    if (o.status !== 'pending') throw new OrderError(`transição inválida: ${o.status} → paid`);
    if (amount !== o.quote.total) throw new OrderError('valor pago difere do total');
    const r = this.inventory.reservationOf(id);
    if (!r || r.status !== 'active') this.inventory.reserve(id, o.items, this.#reserveOpts());
    const now = this.clock();
    const paid = this.#transition(id, 'paid', { paidAt: now, paidDate: dateOfInstant(now), reservationExpired: false });
    this.bus?.emit('order.paid', { id, total: o.quote.total });
    return paid;
  }

  ship(id) {
    const o = this.orders.mustGet(id);
    if (o.status !== 'paid') throw new OrderError(`transição inválida: ${o.status} → shipped`);
    this.inventory.commit(id);
    const shipped = this.#transition(id, 'shipped');
    this.bus?.emit('order.shipped', { id });
    return shipped;
  }

  deliver(id) {
    const delivered = this.#transition(id, 'delivered');
    this.bus?.emit('order.delivered', { id });
    return delivered;
  }

  /** Pendente → cancelado; pago → estornado. Libera a reserva e devolve o uso do cupom. */
  cancel(id, reason = '') {
    const o = this.orders.mustGet(id);
    const to = o.status === 'paid' ? 'refunded' : 'cancelled';
    const done = this.#transition(id, to, { cancelReason: reason });
    this.inventory.release(id);
    if (o.quote.coupon && this.coupons.has(o.quote.coupon)) this.coupons.update(o.quote.coupon, c => ({ ...c, uses: Math.max(0, c.uses - 1) }));
    this.bus?.emit(to === 'refunded' ? 'order.refunded' : 'order.cancelled', { id, reason });
    return done;
  }

  /** Expira reservas vencidas; os pedidos pendentes afetados ficam marcados com reservationExpired. */
  sweep(now = this.clock()) {
    const expired = this.inventory.expire(now);
    for (const id of expired) {
      const o = this.orders.get(id);
      if (o && o.status === 'pending') {
        this.orders.update(id, { reservationExpired: true });
        this.bus?.emit('order.reservation_expired', { id });
      }
    }
    return expired;
  }

  listByStatus(status) {
    if (!Object.hasOwn(TRANSITIONS, status)) throw new OrderError(`status desconhecido: ${status}`);
    return this.orders.findBy('status', status);
  }

  listByCustomer(customer) {
    return this.orders.findBy('customer', customer);
  }
}
