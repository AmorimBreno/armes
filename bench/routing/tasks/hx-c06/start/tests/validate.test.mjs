import test from "node:test";
import assert from "node:assert/strict";
import { validateChargeBody } from "../src/validate.mjs";

const ok = { cents: 1000, currency: "BRL", customerId: "c1" };

test("corpo válido", () => assert.deepEqual(validateChargeBody(ok), []));
test("cents zero", () => assert.equal(validateChargeBody({ ...ok, cents: 0 }).length, 1));
test("moeda desconhecida", () => assert.equal(validateChargeBody({ ...ok, currency: "XYZ" }).length, 1));
test("corpo nulo", () => assert.deepEqual(validateChargeBody(null), ["corpo inválido"]));
