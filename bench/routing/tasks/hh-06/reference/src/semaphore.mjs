import { abortError } from "./errors.mjs";

export class Semaphore {
  constructor(size) {
    this.free = size;
    this.waiters = [];
  }

  get queued() {
    return this.waiters.length;
  }

  acquire(signal) {
    if (signal && signal.aborted) return Promise.reject(abortError());
    if (this.free > 0 && this.waiters.length === 0) {
      this.free--;
      return Promise.resolve(this.#releaser());
    }
    return new Promise((resolve, reject) => {
      const w = { resolve, signal, done: false };
      w.onAbort = () => {
        if (w.done) return;
        w.done = true;
        const i = this.waiters.indexOf(w);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(abortError());
      };
      if (signal) signal.addEventListener("abort", w.onAbort, { once: true });
      this.waiters.push(w);
    });
  }

  #releaser() {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.#next();
    };
  }

  #next() {
    let w;
    while ((w = this.waiters.shift()) && w.done);
    if (!w) {
      this.free++;
      return;
    }
    if (w.signal) w.signal.removeEventListener("abort", w.onAbort);
    w.done = true;
    w.resolve(this.#releaser());
  }
}
