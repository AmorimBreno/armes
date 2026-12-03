// SDK in-process: conversa com `handle` (de createApp) e devolve objetos de domínio.
export function createClient(handle) {
  function call(method, path, body) {
    const res = handle({ method, path, headers: {}, body });
    if (res.status >= 400) throw Object.assign(new Error(res.body.error), { status: res.status, body: res.body });
    return res.body;
  }
  return {
    listProducts: () => call("GET", "/products").items,
    getProduct: (id) => call("GET", "/products/" + id),
    createProduct: (p) => call("POST", "/products", p),
    placeOrder: ({ items, discountPct }) => call("POST", "/orders", { items, discountPct }),
    subscribe: (url, events) => call("POST", "/subscriptions", { url, events }),
  };
}
