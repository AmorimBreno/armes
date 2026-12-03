import { Money } from "./money.mjs";

// SDK in-process: conversa com `handle` (de createApp) e devolve objetos de domínio com Money.
export function createClient(handle, { version = 1 } = {}) {
  if (version !== 1 && version !== 2) throw new RangeError("versão inválida");
  const headers = version === 1 ? {} : { "x-api-version": String(version) };
  function call(method, path, body) {
    const res = handle({ method, path, headers: { ...headers }, body });
    if (res.status >= 400) throw Object.assign(new Error(res.body.error), { status: res.status, body: res.body });
    return res.body;
  }
  const money = (v, currency) => (version === 1 ? Money.fromDecimal(v, currency) : Money.of(v.amount, v.currency));
  const product = (b) => ({ id: b.id, name: b.name, price: money(b.price, b.currency), stock: b.stock });
  const order = (b) => {
    const cur = version === 1 ? b.currency : b.subtotal.currency;
    return {
      id: b.id,
      currency: cur,
      lines: b.lines.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, unitPrice: money(l.unitPrice, cur), total: money(l.total, cur) })),
      subtotal: money(b.subtotal, cur),
      discount: money(b.discount, cur),
      total: money(b.total, cur),
    };
  };
  return {
    listProducts: () => call("GET", "/products").items.map(product),
    getProduct: (id) => product(call("GET", "/products/" + id)),
    createProduct: (p) =>
      product(call("POST", "/products", version === 1
        ? { id: p.id, name: p.name, price: p.price.toNumber(), currency: p.price.currency, stock: p.stock }
        : { id: p.id, name: p.name, price: p.price.toJSON(), stock: p.stock })),
    placeOrder: ({ items, discountPct }) => order(call("POST", "/orders", { items, discountPct })),
    subscribe(url, events, opts = {}) {
      const body = { url, events };
      if (opts.version !== undefined) body.version = opts.version;
      const r = call("POST", "/subscriptions", body);
      return { id: r.id, url: r.url, events: r.events, version: r.version ?? opts.version ?? version };
    },
  };
}
