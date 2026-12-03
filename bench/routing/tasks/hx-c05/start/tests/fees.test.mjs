import test from "node:test";
import assert from "node:assert/strict";
import { feeFor } from "../src/fees.mjs";

test("faixa isenta", () => assert.equal(feeFor(9_999), 0));
test("primeira faixa paga", () => assert.equal(feeFor(10_000), 150 + 50));
test("faixa alta", () => assert.equal(feeFor(200_000), 400 + 600));
test("valor negativo", () => assert.throws(() => feeFor(-1), RangeError));
