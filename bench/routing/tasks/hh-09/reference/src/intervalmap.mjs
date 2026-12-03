function check(lo, hi) {
  if (typeof lo !== "number" || typeof hi !== "number" || Number.isNaN(lo) || Number.isNaN(hi)) {
    throw new TypeError("bounds must be numbers (not NaN)");
  }
  if (lo > hi) throw new RangeError("lo must be <= hi");
  return [lo === 0 ? 0 : lo, hi === 0 ? 0 : hi];
}

export class IntervalMap {
  #e = [];
  #eq;

  constructor({ equals = Object.is } = {}) {
    this.#eq = equals;
  }

  get size() {
    return this.#e.length;
  }

  // replaces [lo,hi) with `pieces` (sorted, inside [lo,hi), values may be undefined)
  #replace(lo, hi, pieces) {
    const out = [];
    for (const [a, b, v] of this.#e) {
      if (b <= lo || a >= hi) { out.push([a, b, v]); continue; }
      if (a < lo) out.push([a, lo, v]);
      if (b > hi) out.push([hi, b, v]);
    }
    for (const p of pieces) if (p[2] !== undefined && p[0] < p[1]) out.push(p);
    out.sort((x, y) => x[0] - y[0] || 0);
    const merged = [];
    for (const e of out) {
      const prev = merged[merged.length - 1];
      if (prev && prev[1] === e[0] && this.#eq(prev[2], e[2])) prev[1] = e[1];
      else merged.push(e);
    }
    this.#e = merged;
  }

  assign(lo, hi, value) {
    [lo, hi] = check(lo, hi);
    if (lo === hi) return;
    this.#replace(lo, hi, [[lo, hi, value]]);
  }

  #pieces(lo, hi) {
    const out = [];
    let cur = lo;
    for (const [a, b, v] of this.#e) {
      if (b <= lo) continue;
      if (a >= hi) break;
      const s = Math.max(a, lo), t = Math.min(b, hi);
      if (s > cur) out.push([cur, s, undefined]);
      out.push([s, t, v]);
      cur = t;
    }
    if (cur < hi) out.push([cur, hi, undefined]);
    return out;
  }

  update(lo, hi, fn) {
    [lo, hi] = check(lo, hi);
    if (typeof fn !== "function") throw new TypeError("fn must be a function");
    if (lo === hi) return;
    const pieces = this.#pieces(lo, hi);
    const results = pieces.map(([a, b, v]) => [a, b, fn(v, a, b)]);
    this.#replace(lo, hi, results);
  }

  get(x) {
    if (typeof x !== "number" || Number.isNaN(x)) return undefined;
    let l = 0, r = this.#e.length - 1;
    while (l <= r) {
      const m = (l + r) >> 1;
      const [a, b, v] = this.#e[m];
      if (x < a) r = m - 1;
      else if (x >= b) l = m + 1;
      else return v;
    }
    return undefined;
  }

  entries() {
    return this.#e.map((e) => [...e]);
  }

  gaps(lo, hi) {
    [lo, hi] = check(lo, hi);
    if (lo === hi) return [];
    return this.#pieces(lo, hi).filter((p) => p[2] === undefined).map((p) => [p[0], p[1]]);
  }

  slice(lo, hi) {
    [lo, hi] = check(lo, hi);
    const m = new IntervalMap({ equals: this.#eq });
    if (lo === hi) return m;
    m.#e = this.#pieces(lo, hi).filter((p) => p[2] !== undefined);
    return m;
  }
}
