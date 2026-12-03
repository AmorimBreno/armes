import test from "node:test";
import assert from "node:assert/strict";
import { formatMoney } from "../src/money.mjs";

test("formata", () => assert.equal(formatMoney(100), "R$ 1,00"));
