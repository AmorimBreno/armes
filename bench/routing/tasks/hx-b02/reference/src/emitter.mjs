export class Emitter {
  #listeners = new Map();

  on(name, fn) {
    if (!this.#listeners.has(name)) this.#listeners.set(name, []);
    this.#listeners.get(name).push(fn);
    return this;
  }

  once(name, fn) {
    const wrapper = (...args) => {
      this.off(name, wrapper);
      fn(...args);
    };
    wrapper.orig = fn;
    return this.on(name, wrapper);
  }

  off(name, fn) {
    const list = this.#listeners.get(name);
    if (!list) return this;
    const i = list.findIndex((f) => f === fn || f.orig === fn);
    if (i >= 0) list.splice(i, 1);
    return this;
  }

  emit(name, ...args) {
    const list = this.#listeners.get(name);
    if (!list || list.length === 0) {
      if (name === "error") throw args[0];
      return false;
    }
    for (const fn of [...list]) fn(...args);
    return true;
  }

  listenerCount(name) {
    return this.#listeners.get(name)?.length ?? 0;
  }

  iterate(name, { highWaterMark = Infinity, endEvent = "end", errorEvent = "error" } = {}) {
    const buf = [];
    let wake = null;
    let ended = false;
    let failure = null;
    let hasFailure = false;
    let detached = false;
    const poke = () => { if (wake) { const w = wake; wake = null; w(); } };
    const fail = (e) => { if (!hasFailure) { hasFailure = true; failure = e; } ended = true; detach(); poke(); };
    const onData = (v) => {
      if (buf.length >= highWaterMark) return fail(new RangeError("buffer overflow"));
      buf.push(v);
      poke();
    };
    const onEnd = () => { ended = true; detach(); poke(); };
    const onErr = (e) => fail(e);
    const detach = () => {
      if (detached) return;
      detached = true;
      this.off(name, onData);
      this.off(endEvent, onEnd);
      this.off(errorEvent, onErr);
    };
    this.on(name, onData);
    this.on(endEvent, onEnd);
    this.on(errorEvent, onErr);
    async function* gen() {
      try {
        while (true) {
          if (buf.length) { yield buf.shift(); continue; }
          if (hasFailure) { hasFailure = false; throw failure; }
          if (ended) return;
          await new Promise((r) => (wake = r));
        }
      } finally {
        detach();
      }
    }
    const g = gen();
    return {
      next: (v) => g.next(v),
      return: (v) => { detach(); buf.length = 0; return g.return(v); },
      throw: (e) => { detach(); return g.throw(e); },
      [Symbol.asyncIterator]() { return this; },
    };
  }
}
