const PHASES = { early: 0, normal: 1, late: 2 };

export class Pipeline {
  #items = [];
  #seq = 0;

  add(fn, { phase = "normal", priority = 0, name = fn.name } = {}) {
    this.#items.push({ fn, name, phase: PHASES[phase], priority, seq: this.#seq++ });
  }

  ordered() {
    return [...this.#items]
      .sort((a, b) => a.phase - b.phase || b.priority - a.priority || a.seq - b.seq)
      .map((i) => i.fn);
  }
}
