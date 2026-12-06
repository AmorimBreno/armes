import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createShop, toCents, formatBRL, percentOf, allocate, addBusinessDays, businessDaysBetween, addDays, weekday,
  EventBus, Collection, transaction, ConflictError, Inventory, OutOfStockError, ReservationError, CatalogError,
  CouponError, OrderError, InvoiceError, shippingCost, deliveryEstimate, ShippingError, isValidCpf, formatCpf, ordersToCSV, invoiceToText,
} from '../src/index.js';

const T0 = Date.UTC(2024, 2, 8, 15); // sexta-feira, 2024-03-08 12h em Brasília
const MIN = 60000;
function makeShop(opts = {}) {
  let now = T0;
  const s = createShop({ clock: () => now, holidays: ['2024-03-29'], ...opts });
  s.setNow = t => { now = t; };
  s.advance = ms => { now += ms; };
  s.catalog.add({ sku: 'LIV-0001', name: 'Dom Casmurro', category: 'livros', price: 5000, weight: 400 });
  s.catalog.add({ sku: 'LIV-0002', name: 'Memórias Póstumas', category: 'livros', price: 3990, weight: 300, tags: ['machado'] });
  s.catalog.add({ sku: 'ELE-0001', name: 'Fone de ouvido', category: 'eletronicos', price: 20000, weight: 300 });
  s.catalog.add({ sku: 'ALI-0001', name: 'Café especial', category: 'alimentos', price: 2590, weight: 500, tags: ['grãos'] });
  for (const sku of ['LIV-0001', 'LIV-0002', 'ELE-0001', 'ALI-0001']) s.inventory.receive(sku, 'principal', 10);
  s.inventory.receive('ALI-0001', 'principal', 90);
  return s;
}
const SP = '01310-100';

// ---------- dias úteis (sintoma 1) ----------
test('addBusinessDays a partir de fim de semana e feriado', () => {
  assert.equal(addBusinessDays('2024-03-08', 1), '2024-03-11');
  assert.equal(addBusinessDays('2024-03-09', 1), '2024-03-11');
  assert.equal(addBusinessDays('2024-03-10', 3), '2024-03-13');
  assert.equal(addBusinessDays('2024-03-29', 1, ['2024-03-29']), '2024-04-01');
  assert.equal(addBusinessDays('2024-03-28', 1, ['2024-03-29']), '2024-04-01');
  assert.equal(addBusinessDays('2024-03-09', 0), '2024-03-11');
  assert.equal(addBusinessDays('2024-03-11', 0), '2024-03-11');
});
test('addBusinessDays e businessDaysBetween são consistentes para qualquer início', () => {
  const hol = ['2024-03-29', '2024-04-01', '2024-05-01'];
  for (let i = 0; i < 70; i++) {
    const start = addDays('2024-03-01', i);
    for (const n of [1, 2, 5, 9]) {
      const end = addBusinessDays(start, n, hol);
      assert.equal(businessDaysBetween(start, end, hol), n, `${start} + ${n}`);
      assert.notEqual(weekday(end), 0);
      assert.notEqual(weekday(end), 6);
    }
  }
});
test('previsão de entrega de pedido feito no fim de semana', () => {
  const s = makeShop();
  const sab = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP, date: '2024-03-09' });
  const sex = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP, date: '2024-03-08' });
  assert.equal(sex.deliveryEstimate, '2024-03-13');
  assert.equal(sab.deliveryEstimate, '2024-03-13');
  const dom = s.orders.create({ customer: 'bia', items: [{ sku: 'LIV-0002', qty: 1 }], cep: '50000-000', date: '2024-03-24' });
  assert.equal(dom.deliveryEstimate, '2024-04-03');
  assert.equal(deliveryEstimate('2024-03-16', '90000-000'), '2024-03-22');
});

// ---------- índices da coleção (sintoma 2) ----------
test('findBy por campo indexado acompanha updates', () => {
  const c = new Collection('t', { indexes: ['status', 'tag'] });
  c.insert({ id: 'a', status: 'novo' });
  c.insert({ id: 'b', status: 'novo', tag: 'x' });
  c.update('a', { status: 'pago' });
  c.update('b', d => ({ ...d, tag: undefined, status: 'novo' }));
  assert.deepEqual(c.findBy('status', 'novo').map(d => d.id), ['b']);
  assert.deepEqual(c.findBy('status', 'pago').map(d => d.id), ['a']);
  assert.deepEqual(c.findBy('tag', 'x'), []);
  assert.deepEqual(c.findBy('tag', null).map(d => d.id), ['a', 'b']);
  c.update('a', { status: 'novo' });
  assert.deepEqual(c.findBy('status', 'novo').map(d => d.id), ['a', 'b']);
  assert.deepEqual(c.findBy('status', 'pago'), []);
});
test('listByStatus reflete o ciclo de vida do pedido', () => {
  const s = makeShop();
  const a = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP });
  const b = s.orders.create({ customer: 'bia', items: [{ sku: 'LIV-0002', qty: 1 }], cep: SP });
  s.orders.pay(a.id, a.quote.total);
  assert.deepEqual(s.orders.listByStatus('pending').map(o => o.id), [b.id]);
  assert.deepEqual(s.orders.listByStatus('paid').map(o => [o.id, o.status]), [[a.id, 'paid']]);
  s.orders.ship(a.id);
  s.orders.cancel(b.id);
  assert.deepEqual(s.orders.listByStatus('paid'), []);
  assert.deepEqual(s.orders.listByStatus('shipped').map(o => o.id), [a.id]);
  assert.deepEqual(s.orders.listByStatus('cancelled').map(o => o.id), [b.id]);
  assert.deepEqual(s.orders.listByStatus('pending'), []);
});
test('mudar a categoria de um produto move-o na listagem por categoria', () => {
  const s = makeShop();
  s.catalog.update('LIV-0002', { category: 'casa' });
  assert.deepEqual(s.catalog.listByCategory('livros').map(p => p.sku), ['LIV-0001']);
  assert.deepEqual(s.catalog.listByCategory('casa').map(p => p.sku), ['LIV-0002']);
});
test('transação desfaz inserções, updates e índices', () => {
  const c = new Collection('t', { indexes: ['status'], unique: ['email'] });
  c.insert({ id: 'a', status: 'novo', email: 'a@x' });
  assert.throws(() => transaction([c], () => {
    c.update('a', { status: 'pago', email: 'b@x' });
    c.insert({ status: 'novo', email: 'c@x' });
    throw new Error('falhou');
  }), /falhou/);
  assert.deepEqual(c.findBy('status', 'novo').map(d => d.id), ['a']);
  assert.deepEqual(c.findBy('status', 'pago'), []);
  assert.equal(c.findOne('email', 'b@x'), null);
  assert.equal(c.size, 1);
  assert.equal(c.insert({ status: 'x' }).id, 't-1');
  assert.throws(() => c.insert({ id: 'z', email: 'a@x' }), ConflictError);
});

// ---------- reservas expiradas (sintoma 3) ----------
test('liberar reserva expirada ou já baixada não mexe no estoque', () => {
  let now = 0;
  const inv = new Inventory({ clock: () => now });
  inv.receive('A', 'principal', 10);
  inv.reserve('o1', [{ sku: 'A', qty: 4 }], { ttlMs: 1000 });
  inv.reserve('o2', [{ sku: 'A', qty: 2 }], { ttlMs: 5000 });
  now = 1000;
  assert.deepEqual(inv.expire(), ['o1']);
  assert.equal(inv.available('A'), 8);
  assert.equal(inv.release('o1'), false);
  assert.equal(inv.available('A'), 8);
  assert.equal(inv.reserved('A'), 2);
  inv.commit('o2');
  assert.equal(inv.release('o2'), false);
  assert.equal(inv.onHand('A'), 8);
  assert.equal(inv.available('A'), 8);
  assert.throws(() => inv.commit('o1'), ReservationError);
});
test('cancelar pedido cuja reserva expirou não cria estoque fantasma', () => {
  const s = makeShop();
  const o = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 2 }], cep: SP });
  assert.equal(s.inventory.available('LIV-0001'), 8);
  s.advance(16 * MIN);
  assert.deepEqual(s.orders.sweep(), [o.id]);
  assert.equal(s.orders.get(o.id).reservationExpired, true);
  assert.equal(s.inventory.available('LIV-0001'), 10);
  s.orders.cancel(o.id, 'desistiu');
  assert.equal(s.inventory.available('LIV-0001'), 10);
  assert.equal(s.inventory.onHand('LIV-0001'), 10);
  assert.equal(s.orders.get(o.id).status, 'cancelled');
});
test('pagar depois da expiração reserva de novo; sem estoque, falha e o pedido continua pendente', () => {
  const s = makeShop();
  const a = s.orders.create({ customer: 'ana', items: [{ sku: 'ELE-0001', qty: 2 }], cep: SP });
  s.advance(20 * MIN);
  s.orders.sweep();
  const b = s.orders.create({ customer: 'bia', items: [{ sku: 'ELE-0001', qty: 9 }], cep: SP });
  assert.throws(() => s.orders.pay(a.id, a.quote.total), OutOfStockError);
  assert.equal(s.orders.get(a.id).status, 'pending');
  s.orders.cancel(a.id);
  assert.equal(s.inventory.available('ELE-0001'), 1);
  s.orders.cancel(b.id);
  assert.equal(s.inventory.available('ELE-0001'), 10);
  const c = s.orders.create({ customer: 'caio', items: [{ sku: 'LIV-0001', qty: 3 }], cep: SP });
  s.advance(20 * MIN);
  s.orders.sweep();
  s.orders.pay(c.id, c.quote.total);
  assert.equal(s.inventory.available('LIV-0001'), 7);
  assert.equal(s.inventory.reservationOf(c.id).status, 'active');
  assert.equal(s.orders.get(c.id).reservationExpired, false);
});

// ---------- cupom por categoria (sintoma 4) ----------
test('cupom percentual de categoria incide só sobre os itens da categoria', () => {
  const s = makeShop();
  s.addCoupon({ code: 'livros10', type: 'percent', value: 10, category: 'livros' });
  const o = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }, { sku: 'ELE-0001', qty: 1 }], cep: SP, coupon: 'LIVROS10' });
  assert.equal(o.quote.discount, 500);
  assert.deepEqual(o.quote.lines.map(l => [l.sku, l.couponDiscount, l.tax]), [['LIV-0001', 500, 0], ['ELE-0001', 0, 3600]]);
  assert.equal(o.quote.shipping, 1500);
  assert.equal(o.quote.total, 29600);
  const o2 = s.orders.create({ customer: 'bia', items: [{ sku: 'ALI-0001', qty: 1 }, { sku: 'LIV-0002', qty: 2 }, { sku: 'LIV-0001', qty: 1 }], cep: SP, coupon: 'livros10' });
  assert.equal(o2.quote.discount, 1298);
  assert.deepEqual(o2.quote.lines.map(l => l.couponDiscount), [0, 798, 500]);
});
test('cupons sem categoria, valor fixo e restrições continuam funcionando', () => {
  const s = makeShop();
  s.addCoupon({ code: 'TUDO5', type: 'percent', value: 5 });
  s.addCoupon({ code: 'CAFE50', type: 'fixed', value: 5000, category: 'alimentos' });
  s.addCoupon({ code: 'MIN300', type: 'fixed', value: 1000, minSubtotal: 30000, validTo: '2024-03-31' });
  s.addCoupon({ code: 'UMAVEZ', type: 'percent', value: 50, maxUses: 1 });
  const a = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }, { sku: 'ELE-0001', qty: 1 }], cep: SP, coupon: 'tudo5' });
  assert.equal(a.quote.discount, 1250);
  assert.deepEqual(a.quote.lines.map(l => l.couponDiscount), [250, 1000]);
  const b = s.orders.create({ customer: 'ana', items: [{ sku: 'ALI-0001', qty: 1 }, { sku: 'LIV-0001', qty: 1 }], cep: SP, coupon: 'CAFE50' });
  assert.equal(b.quote.discount, 2590);
  assert.throws(() => s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP, coupon: 'MIN300' }), /subtotal mínimo/);
  assert.throws(() => s.orders.create({ customer: 'ana', items: [{ sku: 'ELE-0001', qty: 2 }], cep: SP, coupon: 'MIN300', date: '2024-04-01' }), /fora da validade/);
  assert.throws(() => s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP, coupon: 'NADA' }), CouponError);
  assert.throws(() => s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP, coupon: 'CAFE50' }), /nenhum item elegível/);
  const u = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP, coupon: 'UMAVEZ' });
  assert.equal(s.coupon('UMAVEZ').uses, 1);
  assert.throws(() => s.orders.create({ customer: 'bia', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP, coupon: 'UMAVEZ' }), /esgotado/);
  s.orders.cancel(u.id);
  assert.equal(s.coupon('UMAVEZ').uses, 0);
  assert.equal(s.orders.create({ customer: 'bia', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP, coupon: 'UMAVEZ' }).quote.discount, 2500);
});

// ---------- regressões gerais ----------
test('dinheiro', () => {
  assert.equal(toCents('R$ 1.234,56'), 123456);
  assert.equal(toCents('-3,5'), -350);
  assert.equal(toCents(12.34), 1234);
  assert.throws(() => toCents('1.23'));
  assert.equal(formatBRL(-123456), '-R$ 1.234,56');
  assert.equal(formatBRL(5), 'R$ 0,05');
  assert.equal(percentOf(105, 10), 11);
  assert.equal(percentOf(-105, 10), -11);
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocate(-5, [1, 1]), [-3, -2]);
  assert.deepEqual(allocate(26327, [3, 7]), [7898, 18429]);
});
test('barramento de eventos', () => {
  const bus = new EventBus();
  const log = [];
  bus.on('x', p => log.push('a' + p));
  bus.on('x', p => log.push('b' + p), { priority: 5 });
  bus.once('x', p => log.push('c' + p));
  bus.on('*', (e, p) => log.push(`*${e}${p}`));
  bus.on('x', () => { throw new Error('falha'); });
  assert.equal(bus.emit('x', 1), 5);
  assert.equal(bus.emit('x', 2), 4);
  assert.deepEqual(log, ['b1', 'a1', 'c1', '*x1', 'b2', 'a2', '*x2']);
  assert.equal(bus.errors.length, 2);
  assert.deepEqual(bus.history('x').map(h => h.payload), [1, 2]);
});
test('catálogo: validação, busca sem acento e inativos', () => {
  const s = makeShop();
  assert.throws(() => s.catalog.add({ sku: 'liv-1', name: 'x', category: 'livros', price: 1, weight: 1 }), CatalogError);
  assert.throws(() => s.catalog.add({ sku: 'LIV-0009', name: 'x', category: 'brinquedos', price: 1, weight: 1 }), CatalogError);
  assert.throws(() => s.catalog.add({ sku: 'LIV-0001', name: 'x', category: 'livros', price: 1, weight: 1 }), ConflictError);
  assert.deepEqual(s.catalog.search('CAFE graos').map(p => p.sku), ['ALI-0001']);
  assert.deepEqual(s.catalog.search('memorias machado').map(p => p.sku), ['LIV-0002']);
  s.catalog.deactivate('LIV-0002');
  assert.deepEqual(s.catalog.search('machado'), []);
  assert.deepEqual(s.catalog.listByCategory('livros').map(p => p.sku), ['LIV-0001']);
  assert.deepEqual(s.catalog.listByCategory('livros', { includeInactive: true }).map(p => p.sku), ['LIV-0001', 'LIV-0002']);
  assert.throws(() => s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0002', qty: 1 }], cep: SP }), /inativo/);
});
test('estoque com vários depósitos, tudo ou nada e ajuste', () => {
  const inv = new Inventory({ warehouses: [{ id: 'sp', priority: 1 }, { id: 'rj', priority: 0 }] });
  inv.receive('A', 'sp', 5);
  inv.receive('A', 'rj', 2);
  const r = inv.reserve('o1', [{ sku: 'A', qty: 3 }, { sku: 'A', qty: 1 }]);
  assert.deepEqual(r.items, [{ sku: 'A', wh: 'rj', qty: 2 }, { sku: 'A', wh: 'sp', qty: 2 }]);
  assert.equal(inv.available('A'), 3);
  let err;
  try { inv.reserve('o2', [{ sku: 'A', qty: 4 }, { sku: 'B', qty: 1 }]); } catch (e) { err = e; }
  assert.ok(err instanceof OutOfStockError);
  assert.deepEqual(err.missing, [{ sku: 'A', missing: 1 }, { sku: 'B', missing: 1 }]);
  assert.equal(inv.available('A'), 3);
  assert.throws(() => inv.reserve('o1', [{ sku: 'A', qty: 1 }]), ReservationError);
  inv.commit('o1');
  assert.equal(inv.onHand('A'), 3);
  assert.equal(inv.onHand('A', 'rj'), 0);
  assert.throws(() => inv.adjust('A', 'sp', -4));
  assert.equal(inv.adjust('A', 'sp', -3), 0);
});
test('cotação: desconto progressivo, imposto por categoria e frete por zona', () => {
  const s = makeShop();
  const q10 = s.cart();
  q10.add('ALI-0001', 10);
  const p = q10.preview({ cep: '20000-000', date: '2024-03-08' });
  assert.deepEqual([p.lines[0].gross, p.lines[0].tierDiscount, p.lines[0].net, p.lines[0].tax], [25900, 1295, 24605, 1722]);
  assert.equal(p.shipping, 2000 + 450 * 4);
  assert.equal(p.total, 24605 + 1722 + 3800);
  q10.setQty('ALI-0001', 50);
  assert.equal(q10.preview({ date: '2024-03-08' }).lines[0].tierDiscount, 12950);
  assert.equal(shippingCost(1000, '01000-000', 30000), 0);
  assert.equal(shippingCost(1001, '40000-000', 999999), 3700);
  assert.equal(shippingCost(500, '90000-000', 39999), 2500);
  assert.equal(shippingCost(500, '90000000', 40000), 0);
  assert.throws(() => shippingCost(1, '1234-567', 0), ShippingError);
});
test('carrinho', () => {
  const s = makeShop();
  const c = s.cart();
  c.add('LIV-0001');
  c.add('ELE-0001', 2);
  c.add('LIV-0001', 2);
  assert.deepEqual(c.items(), [{ sku: 'LIV-0001', qty: 3 }, { sku: 'ELE-0001', qty: 2 }]);
  assert.equal(c.count(), 5);
  c.setQty('ELE-0001', 0);
  assert.deepEqual(c.items(), [{ sku: 'LIV-0001', qty: 3 }]);
  s.catalog.deactivate('LIV-0001');
  assert.deepEqual(c.prune(), ['LIV-0001']);
  assert.ok(c.isEmpty);
});
test('transições de pedido e valor pago', () => {
  const s = makeShop();
  const o = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP });
  assert.throws(() => s.orders.ship(o.id), OrderError);
  assert.throws(() => s.orders.pay(o.id, o.quote.total - 1), /difere/);
  s.orders.pay(o.id, o.quote.total);
  assert.throws(() => s.orders.deliver(o.id), OrderError);
  s.orders.ship(o.id);
  s.orders.deliver(o.id);
  assert.throws(() => s.orders.cancel(o.id), OrderError);
  assert.deepEqual(s.orders.get(o.id).history.map(h => h.status), ['pending', 'paid', 'shipped', 'delivered']);
  assert.equal(s.inventory.onHand('LIV-0001'), 9);
  assert.throws(() => s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 99 }], cep: SP }), OutOfStockError);
  assert.equal(s.store.orders.size, 1);
});
test('notas fiscais: numeração por série e ano, sem buracos em falha', () => {
  const s = makeShop();
  const mk = () => { const o = s.orders.create({ customer: 'ana', items: [{ sku: 'ELE-0001', qty: 1 }, { sku: 'LIV-0001', qty: 1 }], cep: SP }); return s.orders.pay(o.id, o.quote.total); };
  const a = mk(), b = mk(), c = mk(), d = mk();
  const pend = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP });
  assert.equal(s.invoices.issue(a).number, 'A-2024-000001');
  assert.throws(() => s.invoices.issue(pend), InvoiceError);
  assert.throws(() => s.invoices.issue(a), /já faturado/);
  const nb = s.invoices.issue(b);
  assert.equal(nb.number, 'A-2024-000002');
  assert.equal(s.invoices.issue(c, { series: 'B' }).number, 'B-2024-000001');
  assert.equal(s.invoices.issue(d, { date: '2025-01-02' }).number, 'A-2025-000001');
  assert.deepEqual(nb.taxSummary, [{ rate: 0, base: 5000, tax: 0 }, { rate: 18, base: 20000, tax: 3600 }]);
  assert.deepEqual(nb.totals, { products: 25000, tax: 3600, shipping: 1500, total: 30100 });
  assert.equal(s.invoices.forOrder(b.id).number, 'A-2024-000002');
  const txt = invoiceToText(nb);
  assert.match(txt, /^NOTA FISCAL A-2024-000002\nData: 08\/03\/2024/);
  assert.match(txt, /TOTAL\s+R\$ 301,00\n$/);
});
test('relatórios e exportação', () => {
  const s = makeShop();
  const a = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 2 }, { sku: 'ALI-0001', qty: 1 }], cep: SP });
  s.orders.pay(a.id, a.quote.total);
  s.advance(24 * 60 * MIN);
  const b = s.orders.create({ customer: 'bia', items: [{ sku: 'LIV-0001', qty: 1 }, { sku: 'ELE-0001', qty: 1 }], cep: SP });
  s.orders.pay(b.id, b.quote.total);
  const c = s.orders.create({ customer: 'caio', items: [{ sku: 'ALI-0001', qty: 5 }], cep: SP });
  s.orders.cancel(c.id);
  s.orders.create({ customer: 'dani', items: [{ sku: 'ALI-0001', qty: 1 }], cep: SP });
  assert.deepEqual(s.report.salesByDay(), [{ day: '2024-03-08', orders: 1, revenue: a.quote.total }, { day: '2024-03-09', orders: 1, revenue: b.quote.total }]);
  assert.deepEqual(s.report.topProducts(2).map(p => [p.sku, p.qty, p.revenue]), [['LIV-0001', 3, 15000], ['ELE-0001', 1, 20000]]);
  assert.deepEqual(s.report.revenueByCategory(), { alimentos: 2590, eletronicos: 20000, livros: 15000 });
  assert.equal(s.report.averageTicket(), Math.round((a.quote.total + b.quote.total) / 2));
  assert.equal(s.report.conversionRate(), 2 / 3);
  assert.equal(ordersToCSV([s.orders.get(a.id)], ['id', 'cliente', 'status', 'total']), `id;cliente;status;total\r\n${a.id};ana;paid;${(a.quote.total / 100).toFixed(2).replace('.', ',')}\r\n`);
  assert.equal(s.orders.listByCustomer('bia').length, 1);
});
test('clientes: CPF e pontos de fidelidade', () => {
  assert.equal(isValidCpf('529.982.247-25'), true);
  assert.equal(isValidCpf('529.982.247-24'), false);
  assert.equal(isValidCpf('111.111.111-11'), false);
  assert.equal(formatCpf('52998224725'), '529.982.247-25');
  const s = makeShop();
  s.customers.register({ id: 'ana', name: 'Ana', email: 'Ana@Ex.com', cpf: '529.982.247-25', addresses: [{ street: 'Rua A, 1', cep: '01310100' }] });
  assert.throws(() => s.customers.register({ id: 'ana2', name: 'Ana 2', email: 'ana@ex.com', cpf: '390.533.447-05' }), ConflictError);
  assert.equal(s.customers.defaultAddress('ana').cep, '01310-100');
  const o = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 2 }, { sku: 'ALI-0001', qty: 1 }], cep: SP });
  s.orders.pay(o.id, o.quote.total);
  assert.equal(s.customers.pointsOf('ana'), 125);
  s.orders.cancel(o.id);
  assert.equal(s.orders.get(o.id).status, 'refunded');
  assert.equal(s.customers.pointsOf('ana'), 0);
  assert.equal(s.inventory.available('LIV-0001'), 10);
});
test('devoluções parciais com reembolso proporcional e volta ao estoque', () => {
  const s = makeShop();
  const o = s.orders.create({ customer: 'ana', items: [{ sku: 'ALI-0001', qty: 10 }], cep: SP });
  s.orders.pay(o.id, o.quote.total);
  s.orders.ship(o.id);
  s.orders.deliver(o.id);
  assert.equal(s.inventory.onHand('ALI-0001'), 90);
  const r = s.returns.request(o.id, [{ sku: 'ALI-0001', qty: 3 }], { date: '2024-03-15' });
  assert.equal(r.refund, 7898);
  assert.throws(() => s.returns.request(o.id, [{ sku: 'ALI-0001', qty: 8 }], { date: '2024-03-15' }), /acima do comprado/);
  assert.throws(() => s.returns.request(o.id, [{ sku: 'ALI-0001', qty: 1 }], { date: '2024-03-16' }), /prazo/);
  s.returns.receive(r.id, 'principal');
  assert.equal(s.inventory.onHand('ALI-0001'), 93);
  assert.equal(s.returns.refund(r.id).status, 'refunded');
  assert.deepEqual(s.audit.byPrefix('return.').map(e => e.event), ['return.requested', 'return.received', 'return.refunded']);
  assert.equal(s.audit.trail(o.id).length, 4);
});
test('clientes: resgate de pontos e endereço padrão', () => {
  const s = makeShop();
  s.customers.register({ id: 'ana', name: 'Ana', email: 'ana@ex.com', cpf: '52998224725', addresses: [{ street: 'Rua A, 1', cep: '01310-100' }] });
  s.customers.addAddress('ana', { label: 'trabalho', street: 'Av. B, 2', cep: '20000000', default: true });
  assert.deepEqual(s.customers.get('ana').addresses.map(a => [a.label, a.default]), [['principal', false], ['trabalho', true]]);
  assert.equal(s.customers.defaultAddress('ana').cep, '20000-000');
  const o = s.orders.create({ customer: 'ana', items: [{ sku: 'ELE-0001', qty: 1 }], cep: SP });
  s.orders.pay(o.id, o.quote.total);
  assert.equal(s.customers.pointsOf('ana'), 200);
  assert.throws(() => s.customers.redeem('ana', 99), /mínimo/);
  assert.equal(s.customers.redeem('ana', 150), 750);
  assert.equal(s.customers.pointsOf('ana'), 50);
  s.orders.cancel(o.id);
  assert.equal(s.customers.pointsOf('ana'), 0);
  assert.deepEqual(s.customers.history('ana').map(e => [e.reason, e.delta]), [['compra', 200], ['resgate', -150], ['estorno', -50]]);
  assert.equal(s.customers.byEmail(' ANA@EX.COM ').id, 'ana');
});
test('coleção: remoção, chave única e busca sem índice', () => {
  const c = new Collection('u', { key: 'code', unique: ['email'], indexes: ['grupo'] });
  c.insert({ code: 'a', email: 'a@x', grupo: 1, n: 1 });
  c.insert({ code: 'b', email: 'b@x', grupo: 1, n: 2 });
  assert.throws(() => c.update('b', { email: 'a@x' }), ConflictError);
  assert.throws(() => c.update('b', { code: 'z' }));
  assert.equal(c.remove('a'), true);
  assert.equal(c.remove('a'), false);
  assert.deepEqual(c.findBy('grupo', 1).map(d => d.code), ['b']);
  c.insert({ code: 'c', email: 'a@x', grupo: 2, n: 2 });
  assert.deepEqual(c.findBy('n', 2).map(d => d.code), ['b', 'c']);
  const got = c.get('b');
  got.n = 99;
  assert.equal(c.get('b').n, 2);
});
test('reservas vencem no instante exato e a expirada pode ser substituída', () => {
  let now = 0;
  const inv = new Inventory({ clock: () => now });
  inv.receive('A', 'principal', 5);
  inv.reserve('o1', [{ sku: 'A', qty: 5 }], { ttlMs: 100 });
  now = 99;
  assert.deepEqual(inv.expire(), []);
  now = 100;
  assert.deepEqual(inv.expire(), ['o1']);
  assert.deepEqual(inv.expire(), []);
  inv.reserve('o1', [{ sku: 'A', qty: 3 }], { ttlMs: 100 });
  assert.equal(inv.available('A'), 2);
  assert.equal(inv.release('o1'), true);
  assert.equal(inv.release('o1'), false);
  assert.equal(inv.available('A'), 5);
});
test('auditoria registra o fluxo completo', () => {
  const s = makeShop();
  const a = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP });
  const b = s.orders.create({ customer: 'bia', items: [{ sku: 'LIV-0001', qty: 1 }], cep: SP });
  s.orders.pay(a.id, a.quote.total);
  s.orders.cancel(a.id);
  s.advance(30 * MIN);
  s.orders.sweep();
  s.orders.cancel(b.id);
  assert.deepEqual(s.audit.summary(), { 'order.cancelled': 1, 'order.created': 2, 'order.paid': 1, 'order.refunded': 1, 'order.reservation_expired': 1 });
  assert.deepEqual(s.audit.trail(b.id).map(e => e.event), ['order.created', 'order.reservation_expired', 'order.cancelled']);
  assert.equal(s.inventory.available('LIV-0001'), 10);
  assert.deepEqual(s.orders.listByStatus('refunded').map(o => o.id), [a.id]);
  assert.deepEqual(s.orders.listByStatus('cancelled').map(o => o.id), [b.id]);
});
