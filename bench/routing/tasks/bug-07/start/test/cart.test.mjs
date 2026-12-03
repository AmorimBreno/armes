import test from "node:test";
import assert from "node:assert/strict";
import { cartTotal, formatBRL } from "../src/cart.mjs";

test("sem desconto", () => {
  assert.equal(cartTotal([{ price: 10, qty: 3 }]), 30);
});

test("desconto de 15% arredonda para cima (meio centavo)", () => {
  assert.equal(cartTotal([{ price: 1.5, qty: 1 }], 15), 1.28);
});

test("formata valor pequeno", () => {
  assert.equal(formatBRL(5), "R$ 5,00");
});
