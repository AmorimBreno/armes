import { Semaphore } from "./semaphore.mjs";
import { createFlights } from "./flights.mjs";
import { abortError } from "./errors.mjs";

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

function abortable(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (v) => { signal.removeEventListener("abort", onAbort); resolve(v); },
      (e) => { signal.removeEventListener("abort", onAbort); reject(e); },
    );
  });
}

export function createPool({ concurrency = 1, retries = 0, backoff = (n) => 10 * 2 ** n, sleep = defaultSleep } = {}) {
  const sem = new Semaphore(concurrency);
  const flights = createFlights();
  let active = 0;

  async function attempts(fn, signal) {
    for (let attempt = 0; ; attempt++) {
      if (signal && signal.aborted) throw abortError();
      try {
        return await fn({ signal, attempt });
      } catch (err) {
        if (signal && signal.aborted) throw abortError();
        if (attempt >= retries || (err && err.permanent === true)) throw err;
        await abortable(sleep(backoff(attempt)), signal);
      }
    }
  }

  async function exec(fn, signal) {
    const release = await sem.acquire(signal);
    active++;
    const work = attempts(fn, signal);
    const done = () => {
      active--;
      release();
    };
    work.then(done, done);
    return abortable(work, signal);
  }

  function run(fn, { signal, key } = {}) {
    if (key === undefined) return exec(fn, signal);
    return flights.join(key, signal, (sig) => exec(fn, sig));
  }

  function stats() {
    return { active, queued: sem.queued, flights: flights.size };
  }

  return { run, stats };
}
