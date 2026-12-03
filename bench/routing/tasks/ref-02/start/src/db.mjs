let latency = 5;
export const calls = { getUser: 0, getOrders: 0, getBalance: 0 };

export function setLatency(ms) {
  latency = ms;
}

const USERS = { 1: { id: 1, name: "Ana" }, 2: { id: 2, name: "Beto" }, 3: { id: 3, name: "Carla" } };
const ORDERS = { 1: [{ total: 30 }, { total: 12.5 }], 2: [], 3: [{ total: 99 }] };
const BALANCE = { 1: 10, 2: 0, 3: 250 };

export function getUser(id, cb) {
  calls.getUser++;
  setTimeout(() => {
    const u = USERS[id];
    if (!u) return cb(new Error(`user not found: ${id}`));
    cb(null, { ...u });
  }, latency);
}

export function getOrders(userId, cb) {
  calls.getOrders++;
  setTimeout(() => {
    if (userId === 3) return cb(new Error("orders service unavailable"));
    cb(null, (ORDERS[userId] || []).map((o) => ({ ...o })));
  }, latency);
}

export function getBalance(userId, cb) {
  calls.getBalance++;
  setTimeout(() => cb(null, BALANCE[userId] ?? 0), latency);
}
