import { mapLimit, retry, series } from "./flow.mjs";

export async function syncRecords(ids, opts) {
  const { fetch, save, limit = 4, retryOpts = {}, onProgress } = opts;
  const missing = new Set();
  let completed = 0;

  const records = await mapLimit(ids, limit, async (id) => {
    let rec;
    try {
      rec = await retry({ times: 3, ...retryOpts }, () => fetch(id));
    } catch (err) {
      if (err && err.code === "NOT_FOUND") {
        missing.add(id);
        rec = null;
      } else {
        throw err;
      }
    }
    completed++;
    try {
      if (onProgress) onProgress(completed, ids.length);
    } catch {}
    return rec;
  });

  const saved = [];
  const tasks = [];
  records.forEach((rec, i) => {
    if (rec === null) return;
    tasks.push(async () => {
      try {
        await save(rec);
      } catch (e) {
        if (typeof e === "object" && e !== null) e.saved = saved.slice();
        throw e;
      }
      saved.push(ids[i]);
    });
  });
  await series(tasks);
  return { saved, missing: ids.filter((id) => missing.has(id)) };
}
