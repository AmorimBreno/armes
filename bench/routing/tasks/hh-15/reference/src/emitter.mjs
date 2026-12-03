export class Emitter {
  #listeners = new Map();

  #list(event) {
    let l = this.#listeners.get(event);
    if (!l) this.#listeners.set(event, (l = []));
    return l;
  }

  on(event, fn) {
    this.#list(event).push({ fn, once: false });
    return this;
  }

  once(event, fn) {
    this.#list(event).push({ fn, once: true });
    return this;
  }

  off(event, fn) {
    const l = this.#list(event);
    const i = l.findLastIndex((x) => x.fn === fn);
    if (i >= 0) l.splice(i, 1);
    return this;
  }

  #remove(l, x) {
    const i = l.indexOf(x);
    if (i >= 0) l.splice(i, 1);
  }

  listenerCount(event) {
    return this.#list(event).length;
  }

  emit(event, ...args) {
    const l = this.#list(event);
    if (l.length === 0) {
      if (event === "error") throw args[0];
      return false;
    }
    for (const x of [...l]) {
      if (x.once) {
        if (x.fired) continue;
        x.fired = true;
        this.#remove(l, x);
      }
      x.fn(...args);
    }
    return true;
  }

  async emitAsync(event, ...args) {
    const l = this.#list(event);
    if (l.length === 0) {
      if (event === "error") throw args[0];
      return false;
    }
    for (const x of [...l]) {
      if (x.once) {
        if (x.fired) continue;
        x.fired = true;
        this.#remove(l, x);
      }
      await x.fn(...args);
    }
    return true;
  }
}
