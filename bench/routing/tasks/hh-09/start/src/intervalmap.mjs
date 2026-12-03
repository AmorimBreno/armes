export class IntervalMap {
  #e = [];
  #eq;

  constructor({ equals = Object.is } = {}) {
    this.#eq = equals;
  }

  get size() {
    return this.#e.length;
  }

  assign(lo, hi, value) {
    throw new Error("not implemented");
  }

  update(lo, hi, fn) {
    throw new Error("not implemented");
  }

  get(x) {
    for (const [lo, hi, v] of this.#e) if (lo <= x && x < hi) return v;
    return undefined;
  }

  entries() {
    return this.#e.map((e) => [...e]);
  }

  gaps(lo, hi) {
    throw new Error("not implemented");
  }

  slice(lo, hi) {
    throw new Error("not implemented");
  }
}
