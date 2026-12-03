import { loadCatalog, listProducts } from "./catalog.mjs";
import { createOrder } from "./order.mjs";
import { createStore } from "./store.mjs";
import { toApi } from "./serialize.mjs";
import { totals, renderCsv } from "./report.mjs";
import { fromCents } from "./money.mjs";

export function createApp({ products, orders = [] }) {
  const catalog = loadCatalog(products);
  const store = createStore(orders);
  function handle({ method, path, body }) {
    if (method === "GET" && path === "/products") return { status: 200, body: listProducts(catalog) };
    if (method === "GET" && path === "/orders") return { status: 200, body: store.all().map(toApi) };
    if (method === "GET" && path === "/summary") return { status: 200, body: summary(store.all()) };
    if (method === "GET" && path === "/report.csv") return { status: 200, body: renderCsv(store.all()) };
    if (method === "GET" && path.startsWith("/orders/")) {
      const o = store.get(path.slice(8));
      return o ? { status: 200, body: toApi(o) } : { status: 404, body: { error: "não encontrado" } };
    }
    if (method === "POST" && path === "/orders") {
      try {
        const order = createOrder({ id: store.nextId(), catalog, ...body });
        store.add(order);
        return { status: 201, body: toApi(order) };
      } catch (e) {
        return { status: 400, body: { error: e.message } };
      }
    }
    return { status: 404, body: { error: "rota desconhecida" } };
  }
  return { handle };
}

function summary(orders) {
  const t = totals(orders);
  return { count: t.count, revenue: fromCents(t.revenueCents), averageTicket: fromCents(t.averageTicketCents) };
}
