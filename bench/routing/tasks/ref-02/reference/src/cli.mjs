import { summarize } from "./repo.mjs";

export async function printSummary(userId, log) {
  try {
    const s = await summarize(userId);
    log(`${s.name}: ${s.orderCount} orders, total ${s.total}, balance ${s.balance}`);
    return true;
  } catch (err) {
    log(`error: ${err.message}`);
    return false;
  }
}
