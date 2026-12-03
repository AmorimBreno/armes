import { fromApi } from "./serialize.mjs";

export function createStore(initialOrders = []) {
  const orders = initialOrders.map(fromApi);
  let seq = orders.length;
  return {
    nextId() {
      seq += 1;
      return "ord-" + String(seq).padStart(4, "0");
    },
    add(order) {
      orders.push(order);
      return order;
    },
    get: (id) => orders.find((o) => o.id === id),
    all: () => [...orders],
  };
}
