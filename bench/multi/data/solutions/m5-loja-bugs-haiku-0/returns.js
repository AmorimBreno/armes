// Devoluções de pedidos entregues: pedido de devolução, recebimento no depósito e reembolso.
import { allocate } from './money.js';
import { dateOfInstant, diffDays, isValidDate } from './dates.js';

export class ReturnError extends Error {
  constructor(message) { super(message); this.name = 'ReturnError'; }
}

export const RETURN_WINDOW_DAYS = 7;

export class ReturnService {
  constructor({ store, inventory, bus, clock = () => Date.now(), windowDays = RETURN_WINDOW_DAYS }) {
    this.orders = store.orders;
    this.returns = store.returns;
    this.inventory = inventory;
    this.bus = bus;
    this.clock = clock;
    this.windowDays = windowDays;
  }

  #deliveredDate(order) {
    const h = [...order.history].reverse().find(e => e.status === 'delivered');
    return h ? dateOfInstant(h.at) : null;
  }

  /** Unidades já devolvidas (ou em devolução) por SKU de um pedido. */
  returnedQty(orderId) {
    const out = {};
    for (const r of this.returns.findBy('orderId', orderId)) {
      if (r.status === 'rejected') continue;
      for (const it of r.items) out[it.sku] = (out[it.sku] ?? 0) + it.qty;
    }
    return out;
  }

  /**
   * Abre uma devolução. Reembolso de cada item = parte proporcional (valor líquido + imposto) da linha;
   * o frete não é reembolsado.
   */
  request(orderId, items, { date, reason = '' } = {}) {
    const order = this.orders.mustGet(orderId);
    if (order.status !== 'delivered') throw new ReturnError('só pedidos entregues podem ser devolvidos');
    const theDate = date ?? dateOfInstant(this.clock());
    if (!isValidDate(theDate)) throw new ReturnError('data inválida');
    const delivered = this.#deliveredDate(order);
    if (diffDays(delivered, theDate) > this.windowDays) throw new ReturnError('prazo de devolução encerrado');
    if (!Array.isArray(items) || !items.length) throw new ReturnError('nenhum item para devolver');
    const already = this.returnedQty(orderId);
    const lines = [];
    for (const { sku, qty } of items) {
      const line = order.quote.lines.find(l => l.sku === sku);
      if (!line) throw new ReturnError(`item não pertence ao pedido: ${sku}`);
      if (!Number.isInteger(qty) || qty <= 0) throw new ReturnError(`quantidade inválida para ${sku}`);
      const left = line.qty - (already[sku] ?? 0);
      if (qty > left) throw new ReturnError(`quantidade acima do comprado para ${sku}`);
      const value = line.net - line.couponDiscount + line.tax;
      const [refund] = allocate(value, [qty, line.qty - qty]);
      lines.push({ sku, qty, refund });
      already[sku] = (already[sku] ?? 0) + qty;
    }
    const ret = this.returns.insert({
      orderId, customer: order.customer, date: theDate, reason, items: lines,
      refund: lines.reduce((s, l) => s + l.refund, 0), status: 'requested', warehouse: null,
    });
    this.bus?.emit('return.requested', { id: ret.id, orderId });
    return ret;
  }

  receive(returnId, warehouse) {
    const r = this.returns.mustGet(returnId);
    if (r.status !== 'requested') throw new ReturnError(`devolução não está aguardando recebimento: ${r.status}`);
    for (const it of r.items) this.inventory.receive(it.sku, warehouse, it.qty);
    const done = this.returns.update(returnId, { status: 'received', warehouse });
    this.bus?.emit('return.received', { id: returnId, orderId: r.orderId });
    return done;
  }

  reject(returnId, why = '') {
    const r = this.returns.mustGet(returnId);
    if (r.status !== 'requested') throw new ReturnError(`devolução não pode ser rejeitada: ${r.status}`);
    return this.returns.update(returnId, { status: 'rejected', rejectReason: why });
  }

  refund(returnId) {
    const r = this.returns.mustGet(returnId);
    if (r.status !== 'received') throw new ReturnError('reembolso só depois do recebimento');
    const done = this.returns.update(returnId, { status: 'refunded', refundedAt: this.clock() });
    this.bus?.emit('return.refunded', { id: returnId, orderId: r.orderId, amount: r.refund });
    return done;
  }

  forOrder(orderId) {
    return this.returns.findBy('orderId', orderId);
  }
}
