import { abortError } from "./errors.mjs";

export function createFlights() {
  const map = new Map();

  function join(key, signal, start) {
    if (signal && signal.aborted) return Promise.reject(abortError());
    let f = map.get(key);
    if (!f) {
      const ctl = new AbortController();
      f = { ctl, subs: 0, promise: null };
      f.promise = start(ctl.signal).finally(() => {
        map.delete(key);
      });
      map.set(key, f);
    }
    f.subs++;
    const flight = f;
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        flight.ctl.abort();
        reject(abortError());
      };
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
      flight.promise.then(
        (v) => {
          if (signal) signal.removeEventListener("abort", onAbort);
          resolve(v);
        },
        (e) => {
          if (signal) signal.removeEventListener("abort", onAbort);
          reject(e);
        },
      );
    });
  }

  return { join, get size() { return map.size; } };
}
