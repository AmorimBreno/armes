import { summarize } from "./repo.mjs";

export function printSummary(userId, log, cb) {
  summarize(userId, (err, s) => {
    if (err) {
      log(`error: ${err.message}`);
      return cb(null, false);
    }
    log(`${s.name}: ${s.orderCount} orders, total ${s.total}, balance ${s.balance}`);
    cb(null, true);
  });
}
