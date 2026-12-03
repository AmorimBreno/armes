import test from "node:test";
import assert from "node:assert/strict";
import { createInvoice, computeTotal } from "../src/invoice.mjs";
import { validateInvoice } from "../src/validate.mjs";
import { toCSV, toJSON, fromJSON } from "../src/export.mjs";
import { renderSummary } from "../src/summary.mjs";

const inv = createInvoice({ id: "A1", items: [{ desc: "Café", qty: 2, unitMinor: 1050 }] });

test("total", () => assert.equal(computeTotal(inv), 2100));
test("valid", () => assert.deepEqual(validateInvoice(inv), []));
test("csv", () => assert.equal(toCSV(inv), "desc,qty,currency,unit,line_total_brl\nCafé,2,BRL,10.50,21.00"));
test("json roundtrip", () => assert.deepEqual(fromJSON(toJSON(inv)), inv));
test("summary", () => assert.equal(renderSummary(inv), "Café x 2 = R$ 21,00\nTOTAL R$ 21,00"));
