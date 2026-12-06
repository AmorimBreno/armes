// Monta a loja ligando todos os módulos.
import { EventBus } from './events.js';
import { Collection } from './store.js';
import { Catalog } from './catalog.js';
import { Inventory } from './inventory.js';
import { OrderService } from './orders.js';
import { InvoiceService } from './invoices.js';
import { CustomerRegistry } from './customers.js';
import { AuditLog } from './audit.js';
import { Cart } from './cart.js';
import { ReturnService } from './returns.js';
import { normalizeCoupon } from './pricing.js';
import * as reports from './reports.js';

export { toCents, formatBRL, percentOf, allocate, MoneyError } from './money.js';
export { addDays, addBusinessDays, nextBusinessDay, businessDaysBetween, isBusinessDay, weekday, formatDateBR, dateOfInstant, DateError } from './dates.js';
export { EventBus } from './events.js';
export { Collection, transaction, ConflictError, NotFoundError, StoreError } from './store.js';
export { Catalog, CatalogError } from './catalog.js';
export { Inventory, OutOfStockError, ReservationError, InventoryError } from './inventory.js';
export { quote, tierPercent, TAX_RATES, TIERS, CouponError, PricingError } from './pricing.js';
export { shippingCost, deliveryEstimate, zoneOf, ShippingError } from './shipping.js';
export { OrderService, OrderError, TRANSITIONS } from './orders.js';
export { InvoiceService, InvoiceError } from './invoices.js';
export { CustomerRegistry, CustomerError, isValidCpf, formatCpf } from './customers.js';
export { AuditLog } from './audit.js';
export { ordersToCSV, invoiceToText } from './export.js';
export { Cart, CartError } from './cart.js';
export { ReturnService, ReturnError } from './returns.js';
export * as reports from './reports.js';

/**
 * Cria uma loja completa. Opções: warehouses ([{ id, priority }]), holidays (["AAAA-MM-DD"]),
 * clock (() => ms), reservationTtlMs.
 */
export function createShop({ warehouses, holidays = [], clock = () => Date.now(), reservationTtlMs } = {}) {
  const bus = new EventBus();
  const audit = new AuditLog(bus, { clock });
  const catalog = new Catalog();
  const inventory = new Inventory({ warehouses, clock });
  const customers = new CustomerRegistry();
  const store = {
    orders: new Collection('orders', { indexes: ['status', 'customer'] }),
    coupons: new Collection('coupons', { key: 'code' }),
    invoices: new Collection('invoices', { key: 'number', unique: ['orderId'] }),
    returns: new Collection('returns', { indexes: ['orderId'] }),
  };
  const orders = new OrderService({ store, catalog, inventory, bus, clock, holidays, reservationTtlMs });
  const invoices = new InvoiceService({ collection: store.invoices });
  const returns = new ReturnService({ store, inventory, bus, clock });

  // Pontos de fidelidade: só para pedidos de clientes cadastrados.
  bus.on('order.paid', ({ id }) => {
    const o = store.orders.get(id);
    if (o && customers.get(o.customer)) customers.earn(o.customer, o);
  });
  bus.on('order.refunded', ({ id }) => {
    const o = store.orders.get(id);
    if (o && customers.get(o.customer)) customers.revoke(o.customer, o);
  });

  return {
    bus, audit, catalog, inventory, customers, orders, invoices, returns, store,
    cart() { return new Cart(catalog); },
    addCoupon(c) { return store.coupons.insert(normalizeCoupon(c)); },
    coupon(code) { return store.coupons.get(String(code).toUpperCase()); },
    report: {
      salesByDay: () => reports.salesByDay(store.orders.all()),
      topProducts: n => reports.topProducts(store.orders.all(), n),
      revenueByCategory: () => reports.revenueByCategory(store.orders.all()),
      averageTicket: () => reports.averageTicket(store.orders.all()),
      conversionRate: () => reports.conversionRate(store.orders.all()),
    },
  };
}
