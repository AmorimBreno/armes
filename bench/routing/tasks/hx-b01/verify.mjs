import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const fail = (m) => { console.log(m); process.exit(1); };
const imp = (p) => import(pathToFileURL(resolve(p)).href);
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const halfUp = (n, d) => { const neg = n < 0n; const a = neg ? -n : n; const r = (2n * a + d) / (2n * d); return neg ? -r : r; };
const bp = (pct) => BigInt(Math.round(pct * 100));
function refOrder(prices, items, dp, tr, n) {
  const lines = new Map();
  for (const it of items) lines.set(it.sku, (lines.get(it.sku) ?? 0n) + BigInt(it.qty));
  let sub = 0n;
  const ls = [];
  for (const [sku, q] of lines) { const t = BigInt(prices[sku]) * q; sub += t; ls.push({ sku, qty: Number(q), unit: prices[sku], total: Number(t) }); }
  const disc = halfUp(sub * bp(dp), 10000n);
  const tax = halfUp((sub - disc) * bp(tr), 10000n);
  const total = sub - disc + tax;
  const base = total / BigInt(n); let rest = total - base * BigInt(n);
  const inst = Array.from({ length: n }, () => Number(rest-- > 0n ? base + 1n : base));
  return { ls, sub: Number(sub), disc: Number(disc), tax: Number(tax), total: Number(total), inst };
}
const fmt = (c) => { const neg = c < 0; const a = Math.abs(c); return (neg ? "-" : "") + String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + String(a % 100).padStart(2, "0"); };
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const money = await imp("src/money.mjs");
  if (typeof money.toCents !== "function" || typeof money.fromCents !== "function") fail("money.mjs sem toCents/fromCents");
  for (const [d, c] of [[19.99, 1999], [0.29, 29], [1.005 * 0 + 4.35, 435], [1234567.89, 123456789], [0.07, 7]]) {
    if (money.toCents(d) !== c) fail(`toCents(${d}) = ${money.toCents(d)}, esperado ${c}`);
    if (money.fromCents(c) !== d) fail(`fromCents(${c}) = ${money.fromCents(c)}, esperado ${d}`);
  }
  const { createApp } = await imp("src/api.mjs");
  const { createOrder } = await imp("src/order.mjs");
  const { loadCatalog } = await imp("src/catalog.mjs");
  // contratos de dados
  const products = JSON.parse(readFileSync("data/products.json", "utf8"));
  const orders = JSON.parse(readFileSync("data/orders.json", "utf8"));
  if (JSON.stringify(orders).includes("Cents") || JSON.stringify(products).includes("Cents")) fail("formato de data/ foi alterado");
  const app0 = createApp({ products, orders });
  assert.deepEqual(app0.handle({ method: "GET", path: "/orders" }).body, orders, "GET /orders não reproduz data/orders.json");
  assert.deepEqual(app0.handle({ method: "GET", path: "/products" }).body, products, "GET /products mudou");
  // fuzz
  const R = rng(20240607);
  const pcts = [0, 5, 10, 12.5, 7.25, 2.5, 0.05, 33.33, 15, 8.75, 100, 0.5, 6.5];
  const N = 400;
  for (let k = 0; k < N; k++) {
    const nprod = 2 + Math.floor(R() * 5);
    const prices = {}; const plist = [];
    for (let i = 0; i < nprod; i++) { const c = 1 + Math.floor(R() * (R() < 0.2 ? 9999999 : 20000)); prices["S" + i] = c; plist.push({ sku: "S" + i, name: "P" + i, price: c / 100 }); }
    const items = Array.from({ length: 1 + Math.floor(R() * 5) }, () => ({ sku: "S" + Math.floor(R() * nprod), qty: 1 + Math.floor(R() * 40) }));
    const dp = pcts[Math.floor(R() * pcts.length)], tr = pcts[Math.floor(R() * pcts.length)], n = 1 + Math.floor(R() * 12);
    const app = createApp({ products: plist, orders: [] });
    const r = app.handle({ method: "POST", path: "/orders", body: { customer: "c" + k, items, discountPct: dp, taxRate: tr, installments: n } });
    const e = refOrder(prices, items, dp, tr, n);
    const ctx = `caso ${k} (desc ${dp}%, imp ${tr}%, ${n}x, itens ${JSON.stringify(items)})`;
    if (r.status !== 201) fail(`${ctx}: status ${r.status}`);
    const b = r.body;
    const exp = { subtotal: e.sub / 100, discount: e.disc / 100, tax: e.tax / 100, total: e.total / 100 };
    for (const key of Object.keys(exp)) if (b[key] !== exp[key]) fail(`${ctx}: ${key} = ${b[key]}, esperado ${exp[key]}`);
    if (JSON.stringify(b.installments) !== JSON.stringify(e.inst.map((c) => c / 100))) fail(`${ctx}: parcelas ${JSON.stringify(b.installments)} != ${JSON.stringify(e.inst.map((c) => c / 100))}`);
    if (b.lines.length !== e.ls.length) fail(`${ctx}: linhas`);
    e.ls.forEach((l, i) => { const bl = b.lines[i]; if (bl.sku !== l.sku || bl.qty !== l.qty || bl.unitPrice !== l.unit / 100 || bl.total !== l.total / 100) fail(`${ctx}: linha ${i} ${JSON.stringify(bl)}`); });
    // domínio em centavos inteiros
    const o = createOrder({ id: "x", customer: "c", catalog: loadCatalog(plist), items, discountPct: dp, taxRate: tr, installments: n });
    for (const [f, v] of [["subtotalCents", e.sub], ["discountCents", e.disc], ["taxCents", e.tax], ["totalCents", e.total]]) if (o[f] !== v || !Number.isSafeInteger(o[f])) fail(`${ctx}: createOrder.${f} = ${o[f]}, esperado inteiro ${v}`);
    if (JSON.stringify(o.installmentsCents) !== JSON.stringify(e.inst)) fail(`${ctx}: installmentsCents`);
    o.lines.forEach((l, i) => { if (l.unitCents !== e.ls[i].unit || l.totalCents !== e.ls[i].total) fail(`${ctx}: linha de domínio ${i}`); });
    // consistência de relatório
    if (k % 20 === 0) {
      const csv = app.handle({ method: "GET", path: "/report.csv" }).body;
      const want = `id;cliente;subtotal;desconto;imposto;total\nord-0001;c${k};${fmt(e.sub)};${fmt(e.disc)};${fmt(e.tax)};${fmt(e.total)}\nTOTAL;;;;;${fmt(e.total)}\n`;
      if (csv !== want) fail(`${ctx}: CSV\n${csv}\nesperado\n${want}`);
      const s = app.handle({ method: "GET", path: "/summary" }).body;
      if (s.count !== 1 || s.revenue !== e.total / 100 || s.averageTicket !== e.total / 100) fail(`${ctx}: summary ${JSON.stringify(s)}`);
    }
  }
  // sumário e CSV com muitos pedidos, incluindo nota de crédito negativa
  const mk = (id, total, extra = {}) => ({ id, customer: "N", lines: [{ sku: "A", name: "A", qty: 1, unitPrice: total, total }], subtotal: total, discount: 0, tax: 0, total, installments: [total], ...extra });
  const odd = [mk("ord-0001", 0.1), mk("ord-0002", 0.2), mk("ord-0003", 1234567.89), mk("ord-0004", -0.05), mk("ord-0005", 0.01)];
  const a2 = createApp({ products, orders: odd });
  const s = a2.handle({ method: "GET", path: "/summary" }).body;
  if (s.count !== 5 || s.revenue !== 1234568.15 || s.averageTicket !== 246913.63) fail(`summary de borda: ${JSON.stringify(s)}`);
  const csv = a2.handle({ method: "GET", path: "/report.csv" }).body.split("\n");
  if (csv[4] !== "ord-0004;N;-0,05;0,00;0,00;-0,05" || csv[6] !== "TOTAL;;;;;1.234.568,15") fail("CSV de borda: " + csv.join("|"));
  const s0 = createApp({ products, orders: [] }).handle({ method: "GET", path: "/summary" }).body;
  if (s0.count !== 0 || s0.revenue !== 0 || s0.averageTicket !== 0) fail("summary vazio");
  // erros
  const a3 = createApp({ products, orders: [] });
  for (const body of [{ customer: "x", items: [{ sku: "NOPE", qty: 1 }] }, { customer: "x", items: [{ sku: "CAN-01", qty: 1.5 }] }, { customer: "x", items: [{ sku: "CAN-01", qty: 0 }] }, { customer: "x", items: [{ sku: "CAN-01", qty: 1 }], installments: 13 }])
    if (a3.handle({ method: "POST", path: "/orders", body }).status !== 400) fail("erro 400 esperado para " + JSON.stringify(body));
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
