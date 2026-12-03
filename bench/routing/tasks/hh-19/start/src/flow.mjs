import { once, sleep as defaultSleep } from "./util.mjs";

export function mapLimit(items, limit, iteratee, done) {
  done = once(done);
  if (!Number.isInteger(limit) || limit < 1) {
    queueMicrotask(() => done(new RangeError("limit must be a positive integer")));
    return;
  }
  const n = items.length;
  const results = new Array(n);
  if (n === 0) {
    queueMicrotask(() => done(null, results));
    return;
  }
  let next = 0;
  let running = 0;
  let finished = 0;
  let failed = false;

  function launch() {
    while (!failed && running < limit && next < n) {
      const i = next++;
      running++;
      let called = false;
      const cb = (err, val) => {
        if (called) return;
        called = true;
        running--;
        if (failed) return;
        if (err) {
          failed = true;
          done(err);
          return;
        }
        results[i] = val;
        finished++;
        if (finished === n) {
          done(null, results);
          return;
        }
        launch();
      };
      try {
        iteratee(items[i], i, cb);
      } catch (e) {
        cb(e);
      }
    }
  }
  launch();
}

export function series(tasks, done) {
  mapLimit(tasks, 1, (task, i, cb) => task(cb), done);
}

export function retry(opts, task, done) {
  const {
    times = 3,
    delay = 100,
    factor = 2,
    maxDelay = Infinity,
    shouldRetry = (e) => Boolean(e) && e.retryable === true,
    sleep = defaultSleep,
  } = opts || {};
  done = once(done);
  if (!Number.isInteger(times) || times < 1) {
    queueMicrotask(() => done(new RangeError("times must be a positive integer")));
    return;
  }
  let attempt = 0;
  const run = () => {
    attempt++;
    const cb = once((err, val) => {
      if (!err) return done(null, val);
      if (attempt >= times || !shouldRetry(err, attempt)) {
        if (typeof err === "object") err.attempts = attempt;
        return done(err);
      }
      sleep(Math.min(maxDelay, delay * factor ** (attempt - 1)), run);
    });
    try {
      task(attempt, cb);
    } catch (e) {
      cb(e);
    }
  };
  run();
}
