import test from "node:test";
import assert from "node:assert/strict";
import { calcularFrete } from "../src/index.mjs";

test("frete grátis", () => assert.equal(calcularFrete({ subtotal: 30000, pesoTotal: 2 }), 0));
