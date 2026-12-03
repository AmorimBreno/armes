let latency = 5;
export const calls = { getUser: 0, getOrders: 0, getBalance: 0 };

export function setLatency(ms) {
  latency = ms;
}

const wait = () => new Promise((r) => setTimeout(r, latency));

const USERS = { 1: { id: 1, name: "Ana" }, 2: { id: 2, name: "Beto" }, 3: { id: 3, name: "Carla" } };
const ORDERS = { 1: [{ total: 30 }, { total: 12.5 }], 2: [], 3: [{ total: 99 }] };
const BALANCE = { 1: 10, 2: 0, 3: 250 };

export async function getUser(id) {
  calls.getUser++;
  await wait();
  const u = USERS[id];
  if (!u) throw new Error(`user not found: ${id}`);
  return { ...u };
}

export async function getOrders(userId) {
  calls.getOrders++;
  await wait();
  if (userId === 3) throw new Error("orders service unavailable");
  return (ORDERS[userId] || []).map((o) => ({ ...o }));
}

export async function getBalance(userId) {
  calls.getBalance++;
  await wait();
  return BALANCE[userId] ?? 0;
}
