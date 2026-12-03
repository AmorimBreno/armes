import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { runCases, assert } from "../../../lib/mini.mjs";

export default async function verify(dir) {
  dir = resolve(dir);
  let m = {};
  try { m = await import(pathToFileURL(join(dir, "index.mjs")).href + "?t=" + Date.now()); } catch (e) { m = { _e: e }; }
  const eq = assert.deepEqual;
  const C = [], t = (f, n, fn) => C.push([f, n, fn]);
  const shop = (stock = {}) => { const c = new m.Catalog(); for (const [sku, p] of [["a", 1000], ["b", 333], ["c", 1999], ["d", 5]]) c.add(sku, { name: sku.toUpperCase(), priceCents: p, ...(stock[sku] !== undefined ? { stock: stock[sku] } : {}) }); return c; };
  const cartOf = (o) => { const c = new m.Cart(); for (const [s, q] of Object.entries(o)) c.add(s, q); return c; };
  const co = (cart, cat, opts) => m.checkout(cartOf(cart), cat ?? shop(), opts);
  // compatibilidade
  t("compat", "formato antigo", () => { const r = co({ a: 2 }, shop(), { taxRate: 0.1 }); eq([r.subtotal, r.tax, r.total], [2000, 200, 2200]); });
  t("compat", "sem opções", () => { const r = co({ a: 1 }); eq([r.subtotal, r.tax, r.total], [1000, 0, 1000]); eq([r.discounts, r.discountTotal, r.taxable], [[], 0, 1000]); });
  t("compat", "produto desconhecido continua lançando", () => assert.throws(() => co({ zz: 1 })));
  t("compat", "fmt básico", () => { eq(m.fmt(1234), "R$ 12,34"); eq(m.fmt(5), "R$ 0,05"); eq(m.fmt(-250), "-R$ 2,50"); });
  t("compat", "fmt milhares", () => { eq(m.fmt(123456789), "R$ 1.234.567,89"); eq(m.fmt(100000), "R$ 1.000,00"); eq(m.fmt(99999), "R$ 999,99"); });
  // estoque
  t("stock", "stockOf", () => { const c = shop({ a: 5 }); eq(c.stockOf("a"), 5); eq(c.stockOf("b"), Infinity); });
  t("stock", "estoque inválido", () => { for (const s of [-1, 1.5, "3"]) assert.throws(() => new m.Catalog().add("x", { name: "x", priceCents: 1, stock: s }), RangeError); });
  t("stock", "erro com propriedades", () => { const c = shop({ a: 2 }); try { co({ a: 3 }, c); assert.fail("deveria lançar"); } catch (e) { eq(e.name, "InsufficientStockError"); assert.ok(e instanceof m.InsufficientStockError); eq([e.sku, e.requested, e.available], ["a", 3, 2]); } });
  t("stock", "limite exato passa", () => { const r = co({ a: 2 }, shop({ a: 2 })); eq(r.subtotal, 2000); });
  t("stock", "sem commit não muda", () => { const c = shop({ a: 5 }); co({ a: 2 }, c); eq(c.stockOf("a"), 5); });
  t("stock", "commit decrementa", () => { const c = shop({ a: 5, b: 1 }); co({ a: 2, b: 1, c: 4 }, c, { commit: true }); eq([c.stockOf("a"), c.stockOf("b"), c.stockOf("c")], [3, 0, Infinity]); });
  t("stock", "erro não altera nada", () => { const c = shop({ a: 5, b: 1 }); assert.throws(() => co({ a: 2, b: 2 }, c, { commit: true }), m.InsufficientStockError); eq([c.stockOf("a"), c.stockOf("b")], [5, 1]); });
  // cupons
  const P = (value, extra = {}) => ({ code: "P" + value, type: "percent", value, ...extra });
  t("coupon", "percent geral", () => { const r = co({ a: 2 }, shop(), { coupons: [P(10)] }); eq(r.discounts, [{ code: "P10", cents: 200 }]); eq([r.discountTotal, r.taxable, r.total], [200, 1800, 1800]); });
  t("coupon", "percent arredonda metade para cima", () => { const r = co({ b: 1 }, shop(), { coupons: [P(15)] }); eq(r.discountTotal, 50); const r2 = co({ d: 1 }, shop(), { coupons: [P(50)] }); eq(r2.discountTotal, 3); });
  t("coupon", "percent por sku usa valor original", () => { const r = co({ a: 1, b: 3 }, shop(), { coupons: [{ code: "F5", type: "fixed", value: 500 }, P(10, { sku: "a", code: "A10" })] }); eq(r.discounts, [{ code: "F5", cents: 500 }, { code: "A10", cents: 100 }]); });
  t("coupon", "percent por sku inexistente no carrinho", () => { const r = co({ a: 1 }, shop(), { coupons: [P(10, { sku: "c" })] }); eq([r.discounts, r.discountTotal], [[], 0]); });
  t("coupon", "fixed", () => { const r = co({ a: 1 }, shop(), { coupons: [{ code: "X", type: "fixed", value: 300 }] }); eq([r.discountTotal, r.total], [300, 700]); });
  t("coupon", "fixed limitado ao subtotal", () => { const r = co({ d: 1 }, shop(), { coupons: [{ code: "X", type: "fixed", value: 900 }] }); eq([r.discountTotal, r.total, r.taxable], [5, 0, 0]); });
  t("coupon", "bogo", () => { const r = co({ a: 5 }, shop(), { coupons: [{ code: "B", type: "bogo", value: 0, sku: "a" }] }); eq(r.discounts, [{ code: "B", cents: 2000 }]); eq(r.total, 3000); });
  t("coupon", "bogo com 1 unidade não dá desconto", () => { const r = co({ a: 1 }, shop(), { coupons: [{ code: "B", type: "bogo", value: 0, sku: "a" }] }); eq(r.discounts, []); });
  t("coupon", "bogo sem sku é inválido", () => assert.throws(() => co({ a: 2 }, shop(), { coupons: [{ code: "B", type: "bogo", value: 0 }] }), RangeError));
  t("coupon", "ordem importa", () => { const f = { code: "F", type: "fixed", value: 500 }; const r1 = co({ a: 2 }, shop(), { coupons: [f, P(10)] }); const r2 = co({ a: 2 }, shop(), { coupons: [P(10), f] }); eq(r1.discounts, [{ code: "F", cents: 500 }, { code: "P10", cents: 150 }]); eq(r2.discounts, [{ code: "P10", cents: 200 }, { code: "F", cents: 500 }]); });
  t("coupon", "mínimo usa subtotal corrente", () => { const r = co({ a: 2 }, shop(), { coupons: [{ code: "F", type: "fixed", value: 1200 }, { code: "M", type: "percent", value: 50, minSubtotalCents: 1000 }] }); eq(r.discounts, [{ code: "F", cents: 1200 }]); });
  t("coupon", "mínimo atingido", () => { const r = co({ a: 2 }, shop(), { coupons: [{ code: "M", type: "percent", value: 10, minSubtotalCents: 2000 }] }); eq(r.discountTotal, 200); });
  t("coupon", "código repetido ignorado", () => { const r = co({ a: 2 }, shop(), { coupons: [P(10), P(10)] }); eq(r.discounts.length, 1); });
  t("coupon", "tipo ou valor inválido", () => { assert.throws(() => co({ a: 1 }, shop(), { coupons: [{ code: "x", type: "magico", value: 1 }] }), RangeError); assert.throws(() => co({ a: 1 }, shop(), { coupons: [P(0)] }), RangeError); assert.throws(() => co({ a: 1 }, shop(), { coupons: [P(101)] }), RangeError); });
  t("coupon", "100% zera", () => { const r = co({ a: 1 }, shop(), { coupons: [P(100)], taxRate: 0.1 }); eq([r.taxable, r.tax, r.total], [0, 0, 0]); });
  t("coupon", "desconto não negativo em sequência", () => { const r = co({ d: 2 }, shop(), { coupons: [{ code: "A", type: "fixed", value: 8 }, { code: "B", type: "fixed", value: 8 }] }); eq(r.discounts, [{ code: "A", cents: 8 }, { code: "B", cents: 2 }]); eq(r.total, 0); });
  // imposto
  t("tax", "banker's: metade vai para o par", () => { eq(co({ d: 10 }, shop(), { taxRate: 0.05 }).tax, 2); eq(co({ d: 30 }, shop(), { taxRate: 0.05 }).tax, 8); eq(co({ d: 6 }, shop(), { taxRate: 0.05 }).tax, 2); });
  t("tax", "banker's 0,5 e 1,5", () => { eq(co({ d: 10 }, shop(), { taxRate: 0.01 }).tax, 0); eq(co({ d: 30 }, shop(), { taxRate: 0.01 }).tax, 2); });
  t("tax", "exatidão decimal", () => { eq(co({ a: 1 }, shop(), { taxRate: 0.0825 }).tax, 82); eq(co({ b: 3 }, shop(), { taxRate: 0.1 }).tax, 100); const c = new m.Catalog().add("x", { name: "x", priceCents: 1005 }); eq(m.checkout(cartOf({ x: 1 }), c.add("x", { name: "x", priceCents: 1005 }), { taxRate: 0.1 }).tax, 100); });
  t("tax", "incide após desconto", () => { const r = co({ a: 2 }, shop(), { coupons: [P(10)], taxRate: 0.1 }); eq([r.taxable, r.tax, r.total], [1800, 180, 1980]); });
  t("tax", "taxIncluded", () => { const r = co({ a: 1 }, shop(), { taxRate: 0.1, taxIncluded: true }); eq([r.taxable, r.tax, r.total], [1000, 91, 1000]); });
  t("tax", "taxIncluded banker's", () => { const r = co({ d: 21 }, shop(), { taxRate: 0.05, taxIncluded: true }); eq([r.tax, r.total], [5, 105]); });
  t("tax", "taxIncluded com cupom", () => { const r = co({ a: 2 }, shop(), { coupons: [P(10)], taxRate: 0.1, taxIncluded: true }); eq([r.taxable, r.tax, r.total], [1800, 164, 1800]); });
  t("tax", "taxa zero", () => { eq(co({ a: 1 }, shop(), { taxRate: 0 }).tax, 0); });
  t("tax", "taxa em notação científica", () => { eq(co({ a: 1 }, shop(), { taxRate: 1e-7 }).tax, 0); });
  // resultado
  t("result", "formato completo", () => { const r = co({ a: 2, c: 1 }, shop(), { coupons: [P(10, { code: "X" })], taxRate: 0.0825 }); eq(Object.keys(r).sort(), ["discountTotal", "discounts", "subtotal", "tax", "taxable", "total"]); eq(r.subtotal, 3999); eq(r.taxable, r.subtotal - r.discountTotal); eq(r.total, r.taxable + r.tax); });
  t("result", "módulos antigos intactos", () => { const c = shop(); eq(c.get("a").priceCents, 1000); eq(m.toCents(12.34), 1234); eq(cartOf({ a: 2, b: 1 }).lines(), [{ sku: "a", qty: 2 }, { sku: "b", qty: 1 }]); });
  const res = await runCases(C);
  if (m._e) res.failures.unshift("import index.mjs falhou: " + String(m._e.message).slice(0, 100));
  return res;
}
