import { abortError } from "./errors.mjs";

export function createFlights() {
  const map = new Map();

  function join(key, signal, start) {
    if (signal && signal.aborted) return Promise.reject(abortError());
    let f = map.get(key);
    if (!f) {
      const ctl = new AbortController();
      f = { ctl, subs: 0, promise: null };
      const self = f;
      map.set(key, self);
      f.promise = start(ctl.signal).finally(() => {
        if (map.get(key) === self) map.delete(key);
      });
    }
    f.subs++;
    const flight = f;
    return new Promise((resolve, reject) => {
      let settled = false;
      const onAbort = () => {
        if (settled) return;
        settled = true;
        flight.subs--;
        if (flight.subs === 0) {
          if (map.get(key) === flight) map.delete(key);
          flight.ctl.abort();
        }
        reject(abortError());
      };
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
      flight.promise.then(
        (v) => {
          if (settled) return;
          settled = true;
          if (signal) signal.removeEventListener("abort", onAbort);
          resolve(v);
        },
        (e) => {
          if (settled) return;
          settled = true;
          if (signal) signal.removeEventListener("abort", onAbort);
          reject(e);
        },
      );
    });
  }

  return { join, get size() { return map.size; } };
}
