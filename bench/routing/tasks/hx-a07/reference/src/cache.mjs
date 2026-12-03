import { LRU } from "./lru.mjs";

export class AsyncCache {
  constructor({ max = 100, ttlMs = Infinity, now = Date.now } = {}) {
    this.lru = new LRU(max);
    this.ttlMs = ttlMs;
    this.now = now;
    this.inflight = new Map();
  }

  _purge() {
    const t = this.now();
    for (const [k, e] of this.lru.entries()) if (t >= e.expiresAt) this.lru.delete(k);
  }

  _store(key, value) {
    this._purge();
    this.lru.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }

  get size() {
    this._purge();
    return this.lru.size;
  }

  peek(key) {
    const e = this.lru.peek(key);
    return e && this.now() < e.expiresAt ? e.value : undefined;
  }

  set(key, value) {
    this.inflight.delete(key);
    this._store(key, value);
  }

  invalidate(key) {
    const had = this.lru.delete(key);
    const had2 = this.inflight.delete(key);
    return had || had2;
  }

  clear() {
    this.lru.clear();
    this.inflight.clear();
  }

  get(key, loader, { signal } = {}) {
    if (signal && signal.aborted) return Promise.reject(signal.reason);
    const e = this.lru.peek(key);
    if (e) {
      if (this.now() < e.expiresAt) {
        this.lru.get(key);
        return Promise.resolve(e.value);
      }
      this.lru.delete(key);
    }
    let f = this.inflight.get(key);
    if (!f) f = this._start(key, loader);
    return this._wait(key, f, signal);
  }

  _start(key, loader) {
    const ctl = new AbortController();
    const f = { ctl, waiters: 0, promise: null };
    this.inflight.set(key, f);
    let p;
    try {
      p = Promise.resolve(loader(ctl.signal));
    } catch (err) {
      p = Promise.reject(err);
    }
    f.promise = p.then(
      (value) => {
        if (this.inflight.get(key) === f) {
          this.inflight.delete(key);
          this._store(key, value);
        }
        return value;
      },
      (err) => {
        if (this.inflight.get(key) === f) this.inflight.delete(key);
        throw err;
      },
    );
    return f;
  }

  _wait(key, f, signal) {
    return new Promise((resolve, reject) => {
      f.waiters++;
      let done = false;
      const onAbort = () => {
        if (done) return;
        done = true;
        f.waiters--;
        reject(signal.reason);
        if (f.waiters === 0) {
          if (this.inflight.get(key) === f) this.inflight.delete(key);
          f.ctl.abort(signal.reason);
        }
      };
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
      f.promise.then(
        (v) => { if (done) return; done = true; if (signal) signal.removeEventListener("abort", onAbort); resolve(v); },
        (e) => { if (done) return; done = true; if (signal) signal.removeEventListener("abort", onAbort); reject(e); },
      );
    });
  }
}
