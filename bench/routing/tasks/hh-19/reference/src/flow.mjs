import { sleep as defaultSleep } from "./util.mjs";

export function mapLimit(items, limit, iteratee) {
  return new Promise((resolve, reject) => {
    if (!Number.isInteger(limit) || limit < 1) {
      reject(new RangeError("limit must be a positive integer"));
      return;
    }
    const n = items.length;
    const results = new Array(n);
    if (n === 0) {
      resolve(results);
      return;
    }
    let next = 0;
    let running = 0;
    let finished = 0;
    let failed = false;

    const settle = (i, err, val, isErr) => {
      running--;
      if (failed) return;
      if (isErr) {
        failed = true;
        reject(err);
        return;
      }
      results[i] = val;
      finished++;
      if (finished === n) {
        resolve(results);
        return;
      }
      launch();
    };

    function launch() {
      while (!failed && running < limit && next < n) {
        const i = next++;
        running++;
        let p;
        try {
          p = iteratee(items[i], i);
        } catch (e) {
          settle(i, e, undefined, true);
          continue;
        }
        Promise.resolve(p).then(
          (val) => settle(i, null, val, false),
          (err) => settle(i, err, undefined, true),
        );
      }
    }
    launch();
  });
}

export function series(tasks) {
  return mapLimit(tasks, 1, (task) => task());
}

export async function retry(opts, task) {
  const {
    times = 3,
    delay = 100,
    factor = 2,
    maxDelay = Infinity,
    shouldRetry = (e) => Boolean(e) && e.retryable === true,
    sleep = defaultSleep,
  } = opts || {};
  if (!Number.isInteger(times) || times < 1) throw new RangeError("times must be a positive integer");
  for (let attempt = 1; ; attempt++) {
    try {
      return await task(attempt);
    } catch (err) {
      if (attempt >= times || !shouldRetry(err, attempt)) {
        if (typeof err === "object" && err !== null) err.attempts = attempt;
        throw err;
      }
      await sleep(Math.min(maxDelay, delay * factor ** (attempt - 1)));
    }
  }
}
