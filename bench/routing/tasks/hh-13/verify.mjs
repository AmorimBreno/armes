import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const fails = [];
const T = async (name, fn) => { try { await fn(); } catch (e) { if (fails.length < 12) fails.push(name + ": " + String(e && e.message).split("\n").slice(0, 3).join(" ").slice(0, 300)); } };
const imp = (p) => import(pathToFileURL(resolve(p)).href);
let http, client, cli, moneyM;
try { http = await imp("src/http.mjs"); client = await imp("src/client.mjs"); cli = await imp("src/cli.mjs"); moneyM = await imp("src/money.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }
const { createApp } = http; const { createClient } = client; const { Money } = moneyM;
const call = (app, method, path, body, v, headers = {}) => app.handle({ method, path, body, headers: { ...(v ? { "x-api-version": String(v) } : {}), ...headers } });
const fresh = () => createApp();
const empty = () => createApp({ products: [] });

await T("v1 produtos seed", () => {
  const a = fresh();
  const g = (id) => call(a, "GET", "/products/" + id).body;
  assert.deepEqual(g("p-006"), { id: "p-006", name: "Tâmaras", price: 2.345, currency: "KWD", stock: 8 });
  assert.deepEqual(g("p-005"), { id: "p-005", name: "Onigiri", price: 1200, currency: "JPY", stock: 30 });
  assert.equal(g("p-004").price, 0.29);
  assert.equal(g("p-007").price, 0.1);
  const l = call(a, "GET", "/products");
  assert.equal(l.body.items.length, 7);
  assert.deepEqual(Object.keys(l.body.items[0]), ["id", "name", "price", "currency", "stock"]);
});
await T("v2 produto", () => {
  const a = fresh();
  const r = call(a, "GET", "/products/p-002", undefined, 2);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { id: "p-002", name: "Caderno", price: { amount: 1999, currency: "BRL" }, stock: 40 });
  assert.deepEqual(call(a, "GET", "/products/p-005", undefined, "2").body.price, { amount: 1200, currency: "JPY" });
  assert.deepEqual(call(a, "GET", "/products/p-006", undefined, 2).body.price, { amount: 2345, currency: "KWD" });
  const l = call(a, "GET", "/products", undefined, 2);
  assert.deepEqual(l.body.items.map((i) => i.price.amount), [350, 1999, 2900, 29, 1200, 2345, 10]);
  assert.equal(call(a, "GET", "/products/nope", undefined, 2).status, 404);
});
await T("versão não suportada", () => {
  const a = fresh();
  for (const v of ["3", "0", "x", "2.0", "1.5"]) for (const [m, p] of [["GET", "/products"], ["GET", "/zzz"], ["POST", "/orders"]]) {
    const r = call(a, m, p, {}, v);
    assert.equal(r.status, 400); assert.deepEqual(r.body, { error: "unsupported_version" });
  }
  assert.equal(call(a, "GET", "/products", undefined, "1").status, 200);
  assert.equal(call(a, "GET", "/products", undefined, 1).status, 200);
});
const order = (a, items, pct, v) => call(a, "POST", "/orders", pct === undefined ? { items } : { items, discountPct: pct }, v);
await T("pedido v1 exato", () => {
  let a = fresh();
  let r = order(a, [{ productId: "p-007", qty: 3 }], 33, 1);
  assert.equal(r.status, 201);
  assert.deepEqual(r.body, { id: "o1", currency: "EUR", lines: [{ productId: "p-007", name: "Grampo", qty: 3, unitPrice: 0.1, total: 0.3 }], subtotal: 0.3, discount: 0.1, total: 0.2 });
  a = fresh();
  r = order(a, [{ productId: "p-006", qty: 3 }], 10);
  assert.deepEqual(r.body, { id: "o1", currency: "KWD", lines: [{ productId: "p-006", name: "Tâmaras", qty: 3, unitPrice: 2.345, total: 7.035 }], subtotal: 7.035, discount: 0.704, total: 6.331 });
  a = fresh();
  r = order(a, [{ productId: "p-005", qty: 3 }, { productId: "p-005", qty: 1 }], 7);
  assert.deepEqual(r.body.lines.map((l) => l.total), [3600, 1200]);
  assert.equal(r.body.subtotal, 4800); assert.equal(r.body.discount, 336); assert.equal(r.body.total, 4464);
  a = fresh();
  r = order(a, [{ productId: "p-002", qty: 7 }, { productId: "p-001", qty: 3 }], 15);
  assert.equal(r.body.subtotal, 150.43); assert.equal(r.body.discount, 22.56); assert.equal(r.body.total, 127.87);
  assert.equal(r.body.lines[0].total, 139.93);
});
await T("pedido v2 exato", () => {
  const a = fresh();
  const r = order(a, [{ productId: "p-006", qty: 3 }], 10, 2);
  assert.equal(r.status, 201);
  assert.deepEqual(r.body, { id: "o1", lines: [{ productId: "p-006", name: "Tâmaras", qty: 3, unitPrice: { amount: 2345, currency: "KWD" }, total: { amount: 7035, currency: "KWD" } }], subtotal: { amount: 7035, currency: "KWD" }, discount: { amount: 704, currency: "KWD" }, total: { amount: 6331, currency: "KWD" } });
  const r2 = order(a, [{ productId: "p-001", qty: 1 }], undefined, 2);
  assert.deepEqual(r2.body.discount, { amount: 0, currency: "BRL" });
  assert.equal(r2.body.id, "o2");
});
await T("erros de pedido", () => {
  for (const v of [1, 2]) {
    const a = fresh();
    assert.deepEqual(order(a, [{ productId: "p-001", qty: 1 }, { productId: "p-003", qty: 1 }], 0, v).body, { error: "mixed_currency" });
    assert.equal(order(a, [{ productId: "p-001", qty: 1 }, { productId: "p-003", qty: 1 }], 0, v).status, 422);
    assert.deepEqual(order(a, [{ productId: "zz", qty: 1 }], 0, v).body, { error: "not_found", productId: "zz" });
    let r = order(a, [{ productId: "p-006", qty: 5 }, { productId: "p-006", qty: 4 }], 0, v);
    assert.equal(r.status, 409); assert.deepEqual(r.body, { error: "out_of_stock", productId: "p-006" });
    assert.equal(call(a, "GET", "/products/p-006", undefined, v).body.stock, 8);
    r = order(a, [{ productId: "p-001", qty: 1 }], 101, v);
    assert.equal(r.status, 400); assert.deepEqual(r.body, { error: "bad_request", field: "discountPct" });
    assert.equal(order(a, [{ productId: "p-001", qty: 0 }], 0, v).body.field, "items");
    assert.equal(order(a, [], 0, v).body.field, "items");
  }
});
const P = (o) => ({ id: "n1", name: "Novo", stock: 3, ...o });
await T("validação v1", () => {
  const a = empty();
  const post = (b) => call(a, "POST", "/products", b);
  for (const [p, c, f] of [[10.005, "BRL", "price"], [0.5, "JPY", "price"], [1.2345, "KWD", "price"], ["10", "BRL", "price"], [-1, "BRL", "price"], [1e-7, "USD", "price"], [1e21, "USD", "price"], [NaN, "USD", "price"], [1, "XYZ", "currency"], [1, undefined, "currency"]]) {
    const r = post(P({ price: p, currency: c }));
    assert.equal(r.status, 400, `${p} ${c}`); assert.deepEqual(r.body, { error: "bad_request", field: f }, `${p} ${c}`);
  }
  assert.equal(post(P({ id: "", price: 1, currency: "BRL" })).body.field, "id");
  assert.equal(post(P({ stock: -1, price: 1, currency: "BRL" })).body.field, "stock");
  const ok = [[0.29, "BRL", 29], [4.35, "USD", 435], [1.15, "EUR", 115], [8.2, "KWD", 8200], [19.999, "KWD", 19999], [500, "JPY", 500], [0, "BRL", 0], [1.1, "BRL", 110], [0.07, "USD", 7], [123456.78, "BRL", 12345678]];
  ok.forEach(([p, c, amt], i) => {
    const r = post(P({ id: "k" + i, price: p, currency: c }));
    assert.equal(r.status, 201, `${p} ${c}`);
    assert.deepEqual(r.body, { id: "k" + i, name: "Novo", price: p, currency: c, stock: 3 });
    assert.deepEqual(call(a, "GET", "/products/k" + i, undefined, 2).body.price, { amount: amt, currency: c });
  });
  assert.equal(post(P({ id: "k0", price: 1, currency: "BRL" })).status, 409);
});
await T("validação v2", () => {
  const a = empty();
  const post = (b) => call(a, "POST", "/products", b, 2);
  for (const [p, f] of [[{ amount: 1.5, currency: "BRL" }, "price.amount"], [{ amount: -5, currency: "BRL" }, "price.amount"], [{ amount: "100", currency: "BRL" }, "price.amount"], [{ amount: 2 ** 60, currency: "BRL" }, "price.amount"], [{ currency: "BRL" }, "price.amount"], [{ amount: 100, currency: "XYZ" }, "price.currency"], [{ amount: 100 }, "price.currency"], [10.5, "price"], [null, "price"], [undefined, "price"], ["x", "price"]]) {
    const r = post(P({ price: p }));
    assert.equal(r.status, 400, JSON.stringify(p)); assert.deepEqual(r.body, { error: "bad_request", field: f }, JSON.stringify(p));
  }
  const r = post(P({ price: { amount: 1999, currency: "BRL" }, currency: "USD" }));
  assert.equal(r.status, 201);
  assert.deepEqual(r.body, { id: "n1", name: "Novo", price: { amount: 1999, currency: "BRL" }, stock: 3 });
  assert.deepEqual(call(a, "GET", "/products/n1").body, { id: "n1", name: "Novo", price: 19.99, currency: "BRL", stock: 3 });
  assert.equal(post(P({ price: { amount: 1, currency: "JPY" } })).status, 409);
  assert.equal(post(P({ id: "j", price: { amount: 500, currency: "JPY" } })).status, 201);
  assert.equal(call(a, "GET", "/products/j").body.price, 500);
});
await T("cache por versão", () => {
  const a = fresh();
  const g = (v, h) => call(a, "GET", "/products/p-001", undefined, v, h);
  const r1 = g(1), r2 = g(2);
  assert.deepEqual(r1.body, { id: "p-001", name: "Caneta", price: 3.5, currency: "BRL", stock: 120 });
  assert.deepEqual(r2.body, { id: "p-001", name: "Caneta", price: { amount: 350, currency: "BRL" }, stock: 120 });
  assert.notEqual(r1.headers.etag, r2.headers.etag);
  assert.deepEqual(g(1).body, r1.body); assert.deepEqual(g(2).body, r2.body);
  assert.equal(g(2, { "if-none-match": r1.headers.etag }).status, 200);
  assert.equal(g(1, { "if-none-match": r2.headers.etag }).status, 200);
  assert.equal(g(2, { "if-none-match": r2.headers.etag }).status, 304);
  assert.equal(g(undefined, { "if-none-match": r1.headers.etag }).status, 304);
  order(a, [{ productId: "p-001", qty: 5 }], 0, 1);
  const s1 = g(1), s2 = g(2);
  assert.equal(s1.body.stock, 115); assert.equal(s2.body.stock, 115);
  assert.notEqual(s1.headers.etag, r1.headers.etag);
  assert.equal(g(2, { "if-none-match": r2.headers.etag }).status, 200);
  order(a, [{ productId: "p-001", qty: 5 }], 0, 2);
  assert.equal(g(1).body.stock, 110); assert.equal(g(2).body.stock, 110);
  // produto criado depois de um 404 não pode ficar com 404 em cache
  assert.equal(call(a, "GET", "/products/new1", undefined, 2).status, 404);
  call(a, "POST", "/products", P({ id: "new1", price: 1, currency: "USD" }));
  assert.equal(call(a, "GET", "/products/new1", undefined, 2).status, 200);
});
await T("webhooks por versão", () => {
  const a = empty();
  const s1 = call(a, "POST", "/subscriptions", { url: "http://a", events: ["product.created", "order.placed"] });
  const s2 = call(a, "POST", "/subscriptions", { url: "http://b", events: ["product.created", "order.placed"] }, 2);
  const s3 = call(a, "POST", "/subscriptions", { url: "http://c", events: ["order.placed"], version: 2 }, 1);
  const s4 = call(a, "POST", "/subscriptions", { url: "http://d", events: ["product.created"], version: 1 }, 2);
  assert.deepEqual(s1.body, { id: "s1", url: "http://a", events: ["product.created", "order.placed"] });
  assert.deepEqual(s2.body, { id: "s2", url: "http://b", events: ["product.created", "order.placed"], version: 2 });
  assert.deepEqual(s3.body, { id: "s3", url: "http://c", events: ["order.placed"] });
  assert.deepEqual(s4.body, { id: "s4", url: "http://d", events: ["product.created"], version: 1 });
  for (const v of [3, 0, "2", null]) { const r = call(a, "POST", "/subscriptions", { url: "http://e", events: ["order.placed"], version: v }); assert.equal(r.status, 400); assert.equal(r.body.field, "version"); }
  call(a, "POST", "/products", P({ id: "w1", price: 2.5, currency: "BRL", stock: 10 }), 1);
  assert.deepEqual(a.webhooks.outbox.map((o) => o.subscriptionId), ["s1", "s2", "s4"]);
  const [o1, o2, o4] = a.webhooks.outbox;
  assert.deepEqual(o1, { subscriptionId: "s1", url: "http://a", event: "product.created", body: { event: "product.created", data: { id: "w1", name: "Novo", price: 2.5, currency: "BRL", stock: 10 } } });
  assert.deepEqual(o2.body, { event: "product.created", version: 2, data: { id: "w1", name: "Novo", price: { amount: 250, currency: "BRL" }, stock: 10 } });
  assert.deepEqual(o4.body, { event: "product.created", data: { id: "w1", name: "Novo", price: 2.5, currency: "BRL", stock: 10 } });
  a.webhooks.outbox.length = 0;
  order(a, [{ productId: "w1", qty: 2 }], 10, 2);
  assert.deepEqual(a.webhooks.outbox.map((o) => o.subscriptionId), ["s1", "s2", "s3"]);
  const ob = Object.fromEntries(a.webhooks.outbox.map((o) => [o.subscriptionId, o.body]));
  assert.deepEqual(ob.s1, { event: "order.placed", data: { id: "o1", currency: "BRL", lines: [{ productId: "w1", name: "Novo", qty: 2, unitPrice: 2.5, total: 5 }], subtotal: 5, discount: 0.5, total: 4.5 } });
  const v2data = { id: "o1", lines: [{ productId: "w1", name: "Novo", qty: 2, unitPrice: { amount: 250, currency: "BRL" }, total: { amount: 500, currency: "BRL" } }], subtotal: { amount: 500, currency: "BRL" }, discount: { amount: 50, currency: "BRL" }, total: { amount: 450, currency: "BRL" } };
  assert.deepEqual(ob.s2, { event: "order.placed", version: 2, data: v2data });
  assert.deepEqual(ob.s3, { event: "order.placed", version: 2, data: v2data });
});
await T("Money", () => {
  const m = Money.of(1990, "BRL");
  assert.equal(m.amount, 1990); assert.equal(m.currency, "BRL");
  assert.equal(m.toDecimalString(), "19.90"); assert.equal(m.toNumber(), 19.9);
  assert.deepEqual(JSON.parse(JSON.stringify({ m })), { m: { amount: 1990, currency: "BRL" } });
  assert.equal(Money.of(1200, "JPY").toDecimalString(), "1200");
  assert.equal(Money.of(2345, "KWD").toDecimalString(), "2.345");
  assert.equal(Money.of(5, "USD").toDecimalString(), "0.05"); assert.equal(Money.of(5, "KWD").toDecimalString(), "0.005");
  assert.equal(Money.of(0, "BRL").toDecimalString(), "0.00");
  assert.equal(Money.of(-250, "USD").toDecimalString(), "-2.50");
  assert.ok(m.add(Money.of(10, "BRL")).equals(Money.of(2000, "BRL")));
  assert.ok(m.times(3).equals(Money.of(5970, "BRL")));
  assert.ok(!m.equals(Money.of(1990, "USD"))); assert.ok(!m.equals({ amount: 1990, currency: "BRL" }));
  assert.throws(() => m.add(Money.of(1, "USD")), TypeError);
  for (const [a, c] of [[1.5, "BRL"], ["1", "BRL"], [NaN, "BRL"], [2 ** 60, "BRL"], [1, "XYZ"], [1, undefined]]) assert.throws(() => Money.of(a, c), RangeError);
  assert.ok(Money.fromDecimal(19.99, "BRL").equals(Money.of(1999, "BRL")));
  assert.ok(Money.fromDecimal("0.29", "USD").equals(Money.of(29, "USD")));
  assert.ok(Money.fromDecimal(500, "JPY").equals(Money.of(500, "JPY")));
  assert.ok(Money.fromDecimal(4.35, "USD").equals(Money.of(435, "USD")));
  for (const [v, c] of [[1.005, "BRL"], [0.1 + 0.2, "BRL"], [0.5, "JPY"], ["1.2345", "KWD"], ["abc", "BRL"], [1e-7, "BRL"]]) assert.throws(() => Money.fromDecimal(v, c), RangeError, `${v}`);
});
await T("SDK v1 e v2", () => {
  for (const version of [1, 2]) {
    const a = fresh(); const c = createClient(a.handle, { version });
    const list = c.listProducts();
    assert.equal(list.length, 7);
    for (const p of list) assert.ok(p.price instanceof Money);
    const k = c.getProduct("p-006");
    assert.deepEqual({ ...k, price: k.price.toJSON() }, { id: "p-006", name: "Tâmaras", price: { amount: 2345, currency: "KWD" }, stock: 8 });
    const created = c.createProduct({ id: "s1", name: "Sdk", price: Money.of(1999, "KWD"), stock: 2 });
    assert.ok(created.price.equals(Money.of(1999, "KWD")));
    assert.deepEqual(call(a, "GET", "/products/s1", undefined, 2).body.price, { amount: 1999, currency: "KWD" });
    const o = c.placeOrder({ items: [{ productId: "p-006", qty: 3 }], discountPct: 10 });
    assert.equal(o.id, "o1"); assert.equal(o.currency, "KWD");
    assert.ok(o.subtotal.equals(Money.of(7035, "KWD"))); assert.ok(o.discount.equals(Money.of(704, "KWD"))); assert.ok(o.total.equals(Money.of(6331, "KWD")));
    assert.equal(o.lines.length, 1); assert.ok(o.lines[0].unitPrice.equals(Money.of(2345, "KWD"))); assert.ok(o.lines[0].total.equals(Money.of(7035, "KWD")));
    assert.equal(o.lines[0].productId, "p-006"); assert.equal(o.lines[0].qty, 3);
    const o0 = c.placeOrder({ items: [{ productId: "p-005", qty: 1 }] });
    assert.ok(o0.discount.equals(Money.of(0, "JPY"))); assert.equal(o0.currency, "JPY");
    assert.equal(c.getProduct("p-006").stock, 5);
    assert.throws(() => c.getProduct("nope"), (e) => e.status === 404);
    assert.throws(() => c.placeOrder({ items: [{ productId: "p-006", qty: 99 }] }), (e) => e.status === 409 && e.body.error === "out_of_stock");
    const sub = c.subscribe("http://x", ["order.placed"]);
    assert.deepEqual(sub, { id: "s1", url: "http://x", events: ["order.placed"], version });
    const sub2 = c.subscribe("http://y", ["order.placed"], { version: version === 1 ? 2 : 1 });
    assert.equal(sub2.version, version === 1 ? 2 : 1);
  }
});
await T("CLI", () => {
  for (const version of [1, 2]) {
    const a = fresh(); const c = createClient(a.handle, { version });
    assert.equal(cli.renderProduct(c.getProduct("p-005")), "p-005  Onigiri  JPY 1200  (estoque: 30)");
    assert.equal(cli.renderProduct(c.getProduct("p-006")), "p-006  Tâmaras  KWD 2,345  (estoque: 8)");
    assert.equal(cli.renderProduct(c.getProduct("p-006"), "en-US"), "p-006  Tâmaras  KWD 2.345  (stock: 8)");
    assert.equal(cli.renderProduct(c.getProduct("p-004"), "en-US"), "p-004  Cabo USB  USD 0.29  (stock: 500)");
    const o = c.placeOrder({ items: [{ productId: "p-002", qty: 2 }, { productId: "p-004", qty: 3 }].slice(0, 1), discountPct: 10 });
    assert.equal(cli.renderOrder(o), "2 x Caderno  BRL 19,99 = BRL 39,98\nSubtotal: BRL 39,98\nDesconto: BRL 4,00\nTotal: BRL 35,98");
    assert.equal(cli.renderOrder(o, "en-US"), "2 x Caderno  BRL 19.99 = BRL 39.98\nSubtotal: BRL 39.98\nDiscount: BRL 4.00\nTotal: BRL 35.98");
    const j = c.placeOrder({ items: [{ productId: "p-005", qty: 2 }, { productId: "p-005", qty: 1 }] });
    assert.equal(cli.renderOrder(j, "en-US"), "2 x Onigiri  JPY 1200 = JPY 2400\n1 x Onigiri  JPY 1200 = JPY 1200\nSubtotal: JPY 3600\nTotal: JPY 3600");
  }
});
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
