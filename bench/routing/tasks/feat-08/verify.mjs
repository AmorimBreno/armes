import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const fail = (m) => { console.log(m); process.exit(1); };
const imp = (p) => import(pathToFileURL(resolve(p)).href);
try {
  const { createInvoice, computeTotal } = await imp("src/invoice.mjs");
  const { validateInvoice } = await imp("src/validate.mjs");
  const { toCSV, toJSON, fromJSON } = await imp("src/export.mjs");
  const { renderSummary } = await imp("src/summary.mjs");
  const rates = { USD: 5.2, JPY: 0.035, EUR: 6 };
  const mk = (items, r = rates) => createInvoice({ id: "X", items, rates: r });

  // totais: arredondamento por linha, meio para cima
  assert.equal(computeTotal(mk([{ desc: "a", qty: 1, unitMinor: 1, currency: "JPY" }])), 4);
  assert.equal(computeTotal(mk([{ desc: "a", qty: 1, unitMinor: 1, currency: "JPY" }, { desc: "b", qty: 1, unitMinor: 1, currency: "JPY" }])), 8, "soma de linhas arredondadas");
  assert.equal(computeTotal(mk([{ desc: "a", qty: 2, unitMinor: 1999, currency: "USD" }])), 20790);
  assert.equal(computeTotal(mk([{ desc: "a", qty: 1, unitMinor: 1500, currency: "JPY" }])), 5250);
  assert.equal(computeTotal(mk([{ desc: "a", qty: 3, unitMinor: 1000 }, { desc: "b", qty: 1, unitMinor: 1000, currency: "EUR" }])), 3000 + 6000);
  assert.equal(computeTotal(mk([{ desc: "a", qty: 2, unitMinor: 1050 }], {})), 2100, "BRL sem taxa");
  assert.equal(Number.isInteger(computeTotal(mk([{ desc: "a", qty: 7, unitMinor: 333, currency: "USD" }]))), true);

  // validação
  assert.deepEqual(validateInvoice(mk([{ desc: "a", qty: 1, unitMinor: 1, currency: "USD" }])), []);
  assert.deepEqual(validateInvoice(mk([{ desc: "a", qty: 1, unitMinor: 1 }], {})), []);
  const e1 = validateInvoice(mk([{ desc: "a", qty: 1, unitMinor: 1, currency: "GBP" }]));
  assert.ok(e1.length === 1 && /GBP/.test(e1[0]) && /currency/i.test(e1[0]), "moeda desconhecida: " + e1);
  for (const bad of [{}, { USD: 0 }, { USD: -1 }, { USD: Infinity }, { USD: NaN }, { USD: "5.2" }]) {
    const e = validateInvoice(mk([{ desc: "a", qty: 1, unitMinor: 1, currency: "USD" }], bad));
    assert.ok(e.length === 1 && /USD/.test(e[0]) && /rate/i.test(e[0]), "taxa inválida " + JSON.stringify(bad) + ": " + e);
  }
  assert.ok(validateInvoice(mk([{ desc: "", qty: 0, unitMinor: 1.5 }], {})).length >= 3, "erros antigos preservados");

  // CSV
  const csv = toCSV(mk([
    { desc: "Café, grande", qty: 2, unitMinor: 1234, currency: "USD" },
    { desc: 'Item "x"', qty: 1, unitMinor: 1500, currency: "JPY" },
    { desc: "Leite", qty: 3, unitMinor: 705 },
  ]));
  assert.equal(csv, [
    "desc,qty,currency,unit,line_total_brl",
    '"Café, grande",2,USD,12.34,128.34',
    '"Item ""x""",1,JPY,1500,52.50',
    "Leite,3,BRL,7.05,21.15",
  ].join("\n"));
  assert.equal(toCSV(mk([{ desc: "z", qty: 1, unitMinor: 5 }], {})).split("\n")[1], "z,1,BRL,0.05,0.05");

  // JSON
  const inv = mk([{ desc: "a", qty: 1, unitMinor: 100, currency: "USD" }, { desc: "b", qty: 1, unitMinor: 100 }]);
  const back = fromJSON(toJSON(inv));
  assert.deepEqual(back, inv);
  assert.equal(back.items[0].currency, "USD");
  assert.deepEqual(back.rates, rates);
  const old = fromJSON(JSON.stringify({ id: "O", items: [{ desc: "velho", qty: 1, unitMinor: 250 }] }));
  assert.equal(old.items[0].currency ?? "BRL", "BRL");
  assert.deepEqual(old.rates ?? {}, {});
  assert.equal(computeTotal(old), 250);

  // resumo
  assert.equal(renderSummary(mk([
    { desc: "Licença", qty: 1, unitMinor: 1200, currency: "USD" },
    { desc: "Café", qty: 2, unitMinor: 1050 },
    { desc: "Taxa", qty: 1, unitMinor: 150000, currency: "JPY" },
  ])), [
    "Licença x 1 = US$ 12,00 (R$ 62,40)",
    "Café x 2 = R$ 21,00",
    "Taxa x 1 = ¥ 150.000 (R$ 5.250,00)",
    "TOTAL R$ 5.333,40",
  ].join("\n"));
  assert.equal(renderSummary(mk([{ desc: "m", qty: 1, unitMinor: 123456789, currency: "EUR" }])).split("\n")[0], "m x 1 = € 1.234.567,89 (R$ 7.407.407,34)");

  const t = spawnSync("node", ["--test", ...readdirSync("test").filter((f) => f.endsWith(".mjs")).map((f) => "test/" + f)], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes em test/ falhando");
} catch (e) { fail("falhou: " + e.message.split("\n").slice(0, 6).join(" ")); }
