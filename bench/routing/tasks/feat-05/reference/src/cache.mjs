export class TTLCache {
  #map = new Map();
  constructor({ maxSize, ttlMs, now = Date.now } = {}) {
    this.maxSize = maxSize;
    this.ttlMs = ttlMs;
    this.now = now;
  }
  #expired(e) {
    return this.now() - e.at >= this.ttlMs;
  }
  #purge() {
    for (const [k, e] of this.#map) if (this.#expired(e)) this.#map.delete(k);
  }
  set(k, v) {
    if (this.#map.has(k)) this.#map.delete(k);
    else {
      this.#purge();
      while (this.#map.size >= this.maxSize) this.#map.delete(this.#map.keys().next().value);
    }
    this.#map.set(k, { v, at: this.now() });
    return this;
  }
  get(k) {
    const e = this.#map.get(k);
    if (!e) return undefined;
    if (this.#expired(e)) { this.#map.delete(k); return undefined; }
    this.#map.delete(k);
    this.#map.set(k, e);
    return e.v;
  }
  has(k) {
    const e = this.#map.get(k);
    if (!e) return false;
    if (this.#expired(e)) { this.#map.delete(k); return false; }
    return true;
  }
  delete(k) {
    return this.#map.delete(k);
  }
  get size() {
    this.#purge();
    return this.#map.size;
  }
}
