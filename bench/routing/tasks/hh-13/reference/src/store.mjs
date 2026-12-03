import { readFileSync } from "node:fs";
import { Money } from "./money.mjs";

export function loadSeed() {
  return JSON.parse(readFileSync(new URL("../data/products.json", import.meta.url), "utf8"));
}

// seed no formato v1: price em unidade maior. Internamente: price é Money.
export function createStore(seed = loadSeed()) {
  const map = new Map(
    seed.map((p) => [p.id, { id: p.id, name: p.name, price: Money.fromDecimal(p.price, p.currency), stock: p.stock }]),
  );
  let orderSeq = 0;
  return {
    get: (id) => (map.has(id) ? { ...map.get(id) } : null),
    list: () => [...map.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((p) => ({ ...p })),
    insert(p) {
      if (map.has(p.id)) return false;
      map.set(p.id, { ...p });
      return true;
    },
    adjustStock(id, delta) {
      map.get(id).stock += delta;
    },
    nextOrderId: () => "o" + ++orderSeq,
  };
}
