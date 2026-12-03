import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const fail = (m) => { console.log(m); process.exit(1); };
const imp = (p) => import(pathToFileURL(resolve(p)).href);
const SNAP = [[[],"Produto              Valor\n--------------------------\nTotal              R$ 0,00\nMédia              R$ 0,00\nMediana            R$ 0,00\nP90                R$ 0,00\nVendas grandes: 0,0%\n\nResumo: 0 vendas, R$ 0,00"],[[{"product":"Caneta","amount":2.5}],"Produto              Valor\nCaneta             R$ 2,50\n--------------------------\nTotal              R$ 2,50\nMédia              R$ 2,50\nMediana            R$ 2,50\nP90                R$ 2,50\nVendas grandes: 0,0%\n\nResumo: 1 vendas, R$ 2,50"],[[{"product":"Mesa","amount":1500},{"product":"Lápis","amount":0.99},{"product":"Notebook","amount":4999.9},{"product":"Cabo","amount":-30.456}],"Produto              Valor\nMesa           R$ 1.500,00\nLápis              R$ 0,99\nNotebook       R$ 4.999,90\nCabo             -R$ 30,46\n--------------------------\nTotal          R$ 6.470,43\nMédia          R$ 1.617,61\nMediana          R$ 750,50\nP90            R$ 4.999,90\nVendas grandes: 50,0%\n\nResumo: 4 vendas, R$ 6.470,43"],[[{"product":"A","amount":1000},{"product":"B","amount":999.995},{"product":"C","amount":1234567.891},{"product":"D","amount":7},{"product":"E","amount":12}],"Produto              Valor\nA              R$ 1.000,00\nB              R$ 1.000,00\nC           R$ 1.234.567,89\nD                  R$ 7,00\nE                 R$ 12,00\n--------------------------\nTotal       R$ 1.236.586,89\nMédia        R$ 247.317,38\nMediana        R$ 1.000,00\nP90         R$ 1.234.567,89\nVendas grandes: 40,0%\n\nResumo: 5 vendas, R$ 1.236.586,89"]];
try {
  // estrutura
  if (!existsSync("src/stats.mjs")) fail("falta src/stats.mjs");
  if (!existsSync("src/format.mjs")) fail("falta src/format.mjs");
  const stats = await imp("src/stats.mjs"), fmt = await imp("src/format.mjs");
  for (const n of ["sum", "mean", "median", "percentile"]) if (typeof stats[n] !== "function") fail("stats sem " + n);
  for (const n of ["formatCurrency", "formatPercent", "padLeft", "padRight"]) if (typeof fmt[n] !== "function") fail("format sem " + n);
  const rep = readFileSync("src/report.mjs", "utf8");
  if (/function\s+(sum|mean|median|percentile|formatCurrency|formatPercent|padLeft|padRight)\b/.test(rep) || /(const|let)\s+(sum|mean|median|percentile|formatCurrency|formatPercent|padLeft|padRight)\s*=/.test(rep)) fail("report.mjs ainda define auxiliares");
  if (!/stats\.mjs/.test(rep) || !/format\.mjs/.test(rep)) fail("report.mjs não importa dos novos módulos");
  if (!/format\.mjs/.test(readFileSync("src/cli.mjs", "utf8"))) fail("cli.mjs não importa de format.mjs");
  // comportamento
  const { main } = await imp("src/cli.mjs");
  const { buildReport } = await imp("src/report.mjs");
  SNAP.forEach(([sales, out], i) => assert.equal(main(sales), out, "saída do caso " + i));
  assert.equal(stats.median([5, 1, 3, 2]), 2.5); assert.equal(stats.percentile([1, 2, 3, 4], 90), 4); assert.equal(stats.mean([]), 0);
  assert.equal(fmt.padLeft(12345, 3), "12345"); assert.equal(fmt.formatPercent(0.25), "25,0%");
  assert.equal(typeof buildReport, "function");
  const t = spawnSync("node", ["--test", ...readdirSync("test").filter((f) => f.endsWith(".mjs")).map((f) => "test/" + f)], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes em test/ falhando");
} catch (e) { fail("falhou: " + e.message.split("\n").slice(0, 4).join(" ")); }
