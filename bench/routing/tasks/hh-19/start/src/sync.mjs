import { mapLimit, retry, series } from "./flow.mjs";

export function syncRecords(ids, opts, done) {
  const { fetch, save, limit = 4, retryOpts = {}, onProgress } = opts;
  const missing = new Set();
  let completed = 0;

  mapLimit(
    ids,
    limit,
    (id, i, cb) => {
      retry(
        { times: 3, ...retryOpts },
        (attempt, rcb) => fetch(id, rcb),
        (err, rec) => {
          if (err && err.code === "NOT_FOUND") {
            missing.add(id);
            err = null;
            rec = null;
          }
          if (!err) {
            completed++;
            try {
              if (onProgress) onProgress(completed, ids.length);
            } catch {}
          }
          cb(err, rec);
        },
      );
    },
    (err, records) => {
      if (err) return done(err);
      const saved = [];
      const tasks = [];
      records.forEach((rec, i) => {
        if (rec === null) return;
        tasks.push((cb) => {
          try {
            save(rec, (e) => {
              if (e) {
                if (typeof e === "object") e.saved = saved.slice();
                return cb(e);
              }
              saved.push(ids[i]);
              cb(null);
            });
          } catch (e) {
            if (typeof e === "object") e.saved = saved.slice();
            cb(e);
          }
        });
      });
      series(tasks, (e) => {
        if (e) return done(e);
        done(null, { saved, missing: ids.filter((id) => missing.has(id)) });
      });
    },
  );
}
