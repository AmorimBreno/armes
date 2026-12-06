// Barramento de eventos síncrono com prioridade, curinga e isolamento de erros.

export class EventBus {
  #handlers = new Map(); // evento → [{ fn, priority, seq, once }]
  #seq = 0;
  #history = [];
  errors = [];

  constructor({ historySize = 100 } = {}) {
    this.historySize = historySize;
  }

  on(event, fn, { priority = 0, once = false } = {}) {
    if (typeof event !== 'string' || !event) throw new TypeError('evento inválido');
    if (typeof fn !== 'function') throw new TypeError('handler deve ser função');
    const list = this.#handlers.get(event) ?? [];
    list.push({ fn, priority, seq: this.#seq++, once });
    list.sort((a, b) => b.priority - a.priority || a.seq - b.seq);
    this.#handlers.set(event, list);
    return () => this.off(event, fn);
  }

  once(event, fn, opts = {}) {
    return this.on(event, fn, { ...opts, once: true });
  }

  off(event, fn) {
    const list = this.#handlers.get(event);
    if (!list) return false;
    const idx = list.findIndex(h => h.fn === fn);
    if (idx < 0) return false;
    list.splice(idx, 1);
    if (!list.length) this.#handlers.delete(event);
    return true;
  }

  listenerCount(event) {
    return (this.#handlers.get(event) ?? []).length;
  }

  /** Chama os handlers do evento e depois os de '*'. Devolve quantos foram chamados. */
  emit(event, payload) {
    this.#history.push({ event, payload, at: this.#history.length });
    if (this.#history.length > this.historySize) this.#history.shift();
    let called = 0;
    const run = (name, args) => {
      for (const h of [...(this.#handlers.get(name) ?? [])]) {
        if (h.once) this.off(name, h.fn);
        try {
          h.fn(...args);
        } catch (err) {
          this.errors.push({ event, error: err });
        }
        called++;
      }
    };
    run(event, [payload, event]);
    if (event !== '*') run('*', [event, payload]);
    return called;
  }

  history(event) {
    return this.#history.filter(h => !event || h.event === event).map(h => ({ event: h.event, payload: h.payload }));
  }
}
