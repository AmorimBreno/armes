import { EventEmitter } from "node:events";
import { appendFile } from "node:fs/promises";

export const bus = new EventEmitter();
const store = new Map();

async function audit(kind, id, amount) {
  await appendFile("audit.log", JSON.stringify({ t: Date.now(), kind, id, amount }) + "\n");
}

function account(id) {
  let acc = store.get(id);
  if (!acc) {
    acc = { balance: 0, history: [] };
    store.set(id, acc);
  }
  return acc;
}

export async function deposit(id, amount) {
  if (!(amount > 0)) throw new RangeError("amount must be positive");
  const acc = account(id);
  const current = acc.balance;
  await audit("deposit", id, amount);
  acc.balance = current + amount;
  acc.history.push({ kind: "deposit", amount });
  bus.emit("change:" + id, acc.balance);
  return acc.balance;
}

export async function withdraw(id, amount) {
  if (!(amount > 0)) throw new RangeError("amount must be positive");
  const acc = account(id);
  if (acc.balance < amount) throw new Error("insufficient funds");
  await audit("withdraw", id, amount);
  acc.balance -= amount;
  acc.history.push({ kind: "withdraw", amount });
  bus.emit("change:" + id, acc.balance);
  return acc.balance;
}

export function watchBalance(id, cb) {
  bus.on("change:" + id, cb);
  return () => {};
}

export function balanceOf(id) {
  return account(id).balance;
}

export function historyPage(id, pageNum, size = 10) {
  const items = account(id).history;
  const start = pageNum * size - 1;
  return items.slice(start, start + size);
}
