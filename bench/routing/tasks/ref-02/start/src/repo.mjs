import { getUser, getOrders, getBalance } from "./db.mjs";

export function summarize(userId, cb) {
  getUser(userId, (err, user) => {
    if (err) return cb(err);
    let pending = 2;
    let failed = false;
    let orders, balance;
    const finish = (e) => {
      if (failed) return;
      if (e) {
        failed = true;
        return cb(e);
      }
      if (--pending === 0) {
        cb(null, { name: user.name, orderCount: orders.length, total: orders.reduce((a, o) => a + o.total, 0), balance });
      }
    };
    getOrders(userId, (e, o) => {
      orders = o;
      finish(e);
    });
    getBalance(userId, (e, b) => {
      balance = b;
      finish(e);
    });
  });
}

export function summarizeMany(ids, cb) {
  const results = new Array(ids.length);
  if (ids.length === 0) return cb(null, results);
  let pending = ids.length;
  let failed = false;
  ids.forEach((id, i) => {
    summarize(id, (err, s) => {
      if (failed) return;
      if (err) {
        failed = true;
        return cb(err);
      }
      results[i] = s;
      if (--pending === 0) cb(null, results);
    });
  });
}
