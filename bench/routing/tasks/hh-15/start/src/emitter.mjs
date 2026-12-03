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
    const i = l.findIndex((x) => x.fn === fn);
    if (i >= 0) l.splice(i, 1);
    return this;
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
    for (let i = 0; i < l.length; i++) {
      const x = l[i];
      if (x.once) this.off(event, x.fn);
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
    await Promise.all(
      [...l].map((x) => {
        if (x.once) this.off(event, x.fn);
        return x.fn(...args);
      }),
    );
    return true;
  }
}
