export class TTLCache {
  #max;
  #ttl;
  #now;
  #map = new Map();

  constructor({ max, ttlMs, now = Date.now }) {
    if (!Number.isInteger(max) || max < 1) throw new RangeError("max must be >= 1");
    if (!(ttlMs > 0)) throw new RangeError("ttlMs must be > 0");
    this.#max = max;
    this.#ttl = ttlMs;
    this.#now = now;
  }

  get size() {
    this.#purge();
    return this.#map.size;
  }

  set(key, value, ttlMs = this.#ttl) {
    this.#purge();
    this.#map.delete(key);
    this.#map.set(key, { value, expires: this.#now() + ttlMs });
    while (this.#map.size > this.#max) {
      const oldest = this.#map.keys().next().value;
      this.#map.delete(oldest);
    }
    return this;
  }

  get(key) {
    const e = this.#map.get(key);
    if (!e) return undefined;
    if (e.expires <= this.#now()) {
      this.#map.delete(key);
      return undefined;
    }
    this.#map.delete(key);
    this.#map.set(key, e);
    return e.value;
  }

  peek(key) {
    const e = this.#map.get(key);
    if (!e || e.expires <= this.#now()) return undefined;
    return e.value;
  }

  has(key) {
    const e = this.#map.get(key);
    if (!e) return false;
    if (e.expires <= this.#now()) {
      this.#map.delete(key);
      return false;
    }
    return true;
  }

  delete(key) {
    return this.#map.delete(key);
  }

  keys() {
    this.#purge();
    return [...this.#map.keys()];
  }

  #purge() {
    const t = this.#now();
    for (const [k, e] of this.#map) if (e.expires <= t) this.#map.delete(k);
  }
}
