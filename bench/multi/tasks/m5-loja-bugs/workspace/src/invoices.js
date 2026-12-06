// Notas fiscais: numeração sequencial por série e ano, linhas com imposto e resumo por alíquota.
import { ConflictError } from './store.js';
import { sumCents } from './money.js';
import { parseDate } from './dates.js';

export class InvoiceError extends Error {
  constructor(message) { super(message); this.name = 'InvoiceError'; }
}

const BILLABLE = new Set(['paid', 'shipped', 'delivered']);

export class InvoiceService {
  #counters = new Map(); // "série|ano" → último número usado

  constructor({ collection }) {
    this.invoices = collection;
  }

  #next(series, year) {
    const k = `${series}|${year}`;
    return (this.#counters.get(k) ?? 0) + 1;
  }

  issue(order, { series = 'A', date } = {}) {
    if (!order || !BILLABLE.has(order.status)) throw new InvoiceError('só pedidos pagos podem ser faturados');
    if (!/^[A-Z]{1,3}$/.test(series)) throw new InvoiceError(`série inválida: ${series}`);
    const theDate = date ?? order.paidDate;
    const { y } = parseDate(theDate);
    if (this.invoices.findOne('orderId', order.id)) throw new InvoiceError(`pedido já faturado: ${order.id}`);
    const seq = this.#next(series, y);
    const number = `${series}-${y}-${String(seq).padStart(6, '0')}`;
    const lines = order.quote.lines.map(l => ({ sku: l.sku, name: l.name, qty: l.qty, value: l.net - l.couponDiscount, taxRate: l.taxRate, tax: l.tax }));
    const byRate = new Map();
    for (const l of lines) {
      const e = byRate.get(l.taxRate) ?? { rate: l.taxRate, base: 0, tax: 0 };
      e.base += l.value;
      e.tax += l.tax;
      byRate.set(l.taxRate, e);
    }
    const products = sumCents(lines.map(l => l.value));
    const tax = sumCents(lines.map(l => l.tax));
    const invoice = {
      number, series, year: y, seq, orderId: order.id, customer: order.customer, date: theDate, lines,
      taxSummary: [...byRate.values()].sort((a, b) => a.rate - b.rate),
      totals: { products, tax, shipping: order.quote.shipping, total: products + tax + order.quote.shipping },
    };
    try {
      this.invoices.insert(invoice);
    } catch (err) {
      if (err instanceof ConflictError) throw new InvoiceError(`pedido já faturado: ${order.id}`);
      throw err;
    }
    this.#counters.set(`${series}|${y}`, seq);
    return invoice;
  }

  get(number) {
    return this.invoices.get(number);
  }

  forOrder(orderId) {
    return this.invoices.findOne('orderId', orderId);
  }
}
