import assert from "node:assert/strict";
import { test } from "node:test";
import { shippingFor } from "../src/frete/shipping.js";
import { closeOrder } from "../src/rotas/checkout.js";

test("entrega grátis a partir de R$ 199", () => {
  assert.equal(shippingFor(19900, {}), 0);
  assert.equal(shippingFor(19899, {}), 1800);
});

test("o cupom conta antes do frete", () => {
  const pedido = closeOrder({ items: [{ price: 10000, qty: 2 }], coupon: 1000 });
  assert.deepEqual(pedido, { subtotal: 19000, shipping: 1800, total: 20800 });
});
