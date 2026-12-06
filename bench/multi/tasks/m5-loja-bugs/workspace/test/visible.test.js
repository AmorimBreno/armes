// Testes de regressão existentes (todos passam hoje). Não editar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createShop, toCents, formatBRL, allocate, addBusinessDays, Inventory, OutOfStockError } from '../src/index.js';

function shop() {
  let now = Date.UTC(2024, 2, 6, 15); // quarta-feira
  const s = createShop({ clock: () => now });
  s.advance = ms => { now += ms; };
  s.catalog.add({ sku: 'LIV-0001', name: 'Dom Casmurro', category: 'livros', price: 5000, weight: 400 });
  s.catalog.add({ sku: 'ELE-0001', name: 'Fone', category: 'eletronicos', price: 20000, weight: 300 });
  s.inventory.receive('LIV-0001', 'principal', 5);
  s.inventory.receive('ELE-0001', 'principal', 5);
  return s;
}

test('dinheiro', () => {
  assert.equal(toCents('R$ 1.234,56'), 123456);
  assert.equal(formatBRL(123456), 'R$ 1.234,56');
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
});
test('dias úteis a partir de dia útil', () => {
  assert.equal(addBusinessDays('2024-03-06', 2), '2024-03-08');
  assert.equal(addBusinessDays('2024-03-08', 1), '2024-03-11');
});
test('estoque', () => {
  const inv = new Inventory();
  inv.receive('A', 'principal', 3);
  inv.reserve('o1', [{ sku: 'A', qty: 2 }]);
  assert.equal(inv.available('A'), 1);
  assert.throws(() => inv.reserve('o2', [{ sku: 'A', qty: 2 }]), OutOfStockError);
  assert.equal(inv.release('o1'), true);
  assert.equal(inv.available('A'), 3);
});
test('pedido completo', () => {
  const s = shop();
  const o = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 1 }, { sku: 'ELE-0001', qty: 1 }], cep: '01310-100' });
  assert.equal(o.quote.subtotal, 25000);
  assert.equal(o.quote.tax, 3600);
  assert.equal(o.quote.shipping, 1500);
  assert.equal(o.quote.total, 30100);
  assert.equal(o.deliveryEstimate, '2024-03-11');
  s.orders.pay(o.id, o.quote.total);
  s.orders.ship(o.id);
  assert.equal(s.inventory.onHand('LIV-0001'), 4);
  assert.deepEqual(s.orders.listByStatus('shipped').map(x => x.id), [o.id]);
});
test('cupom geral', () => {
  const s = shop();
  s.addCoupon({ code: 'TUDO10', type: 'percent', value: 10 });
  const o = s.orders.create({ customer: 'ana', items: [{ sku: 'LIV-0001', qty: 2 }], cep: '01310-100', coupon: 'tudo10' });
  assert.equal(o.quote.discount, 1000);
});
