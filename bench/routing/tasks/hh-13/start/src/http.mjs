import { createStore } from "./store.mjs";
import { createCache, etagOf } from "./cache.mjs";
import { createWebhooks } from "./webhooks.mjs";
import { validateProduct, validateOrder, validateSubscription } from "./validate.mjs";
import { priceOrder } from "./pricing.mjs";
import { productRepr, orderRepr } from "./serialize.mjs";

const json = (status, body, headers = {}) => ({ status, headers: { "content-type": "application/json", ...headers }, body });
const badRequest = (field) => json(400, { error: "bad_request", field });

export function createApp({ products } = {}) {
  const store = createStore(products);
  const cache = createCache();
  const webhooks = createWebhooks();

  function getProduct(req, id) {
    const key = req.path;
    const hit = cache.get(key);
    if (hit) return reply(req, hit);
    const p = store.get(id);
    if (!p) return json(404, { error: "not_found" });
    const body = productRepr(p);
    const res = json(200, body, { etag: etagOf(body) });
    cache.set(key, res);
    return reply(req, res);
  }

  function reply(req, res) {
    const inm = req.headers?.["if-none-match"];
    if (inm && res.headers.etag === inm) return { status: 304, headers: { etag: res.headers.etag }, body: null };
    return res;
  }

  function createProduct(req) {
    const v = validateProduct(req.body);
    if (!v.ok) return badRequest(v.field);
    if (!store.insert(v.value)) return json(409, { error: "conflict" });
    const body = productRepr(v.value);
    webhooks.emit("product.created", body);
    return json(201, body);
  }

  function placeOrder(req) {
    const v = validateOrder(req.body);
    if (!v.ok) return badRequest(v.field);
    const lines = [];
    for (const it of v.value.items) {
      const product = store.get(it.productId);
      if (!product) return json(404, { error: "not_found", productId: it.productId });
      lines.push({ product, qty: it.qty });
    }
    if (new Set(lines.map((l) => l.product.currency)).size > 1) return json(422, { error: "mixed_currency" });
    const need = new Map();
    for (const l of lines) need.set(l.product.id, (need.get(l.product.id) ?? 0) + l.qty);
    for (const [id, qty] of need) if (store.get(id).stock < qty) return json(409, { error: "out_of_stock", productId: id });
    const priced = priceOrder(lines, v.value.discountPct);
    const order = { id: store.nextOrderId(), currency: lines[0].product.currency, ...priced };
    for (const [id, qty] of need) {
      store.adjustStock(id, -qty);
      cache.invalidate("/products/" + id);
    }
    const body = orderRepr(order);
    webhooks.emit("order.placed", body);
    return json(201, body);
  }

  function handle(req) {
    const { method, path } = req;
    let m;
    if (method === "GET" && path === "/products") return json(200, { items: store.list().map(productRepr) });
    if (method === "GET" && (m = /^\/products\/([^/]+)$/.exec(path))) return getProduct(req, m[1]);
    if (method === "POST" && path === "/products") return createProduct(req);
    if (method === "POST" && path === "/orders") return placeOrder(req);
    if (method === "POST" && path === "/subscriptions") {
      const v = validateSubscription(req.body);
      if (!v.ok) return badRequest(v.field);
      return json(201, webhooks.subscribe(v.value));
    }
    return json(404, { error: "not_found" });
  }

  return { handle, webhooks, store };
}
