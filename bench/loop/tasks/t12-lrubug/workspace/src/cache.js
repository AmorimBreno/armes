export class LruTtl {
  #cap; #ttl; #now; #m = new Map();
  constructor({ capacity, ttlMs, now = Date.now } = {}) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError("capacity");
    if (!(typeof ttlMs === "number" && ttlMs > 0)) throw new RangeError("ttlMs");
    this.#cap = capacity; this.#ttl = ttlMs; this.#now = now;
  }
  #dead(e) { return this.#now() > e.exp; }
  #purge() { for (const [k, e] of this.#m) if (this.#dead(e)) this.#m.delete(k); }
  set(key, value, ttlMs) {
    const ttl = ttlMs === undefined ? this.#ttl : ttlMs;
    if (!(typeof ttl === "number" && ttl > 0)) throw new RangeError("ttl");
    if (this.#m.has(key)) { const old = this.#m.get(key); this.#m.delete(key); this.#m.set(key, { value, exp: old.exp }); return this; }
    else if (this.#m.size >= this.#cap) {
      if (this.#m.size >= this.#cap) this.#m.delete(this.#m.keys().next().value);
    }
    this.#m.set(key, { value, exp: this.#now() + ttl });
    return this;
  }
  get(key) {
    const e = this.#m.get(key);
    if (!e) return undefined;
    if (this.#dead(e)) { this.#m.delete(key); return undefined; }
    return e.value;
  }
  has(key) { const e = this.#m.get(key); if (!e) return false; if (this.#dead(e)) { this.#m.delete(key); return false; } this.#m.delete(key); this.#m.set(key, e); return true; }
  delete(key) { const e = this.#m.get(key); if (!e) return false; this.#m.delete(key); return true; }
  get size() { return this.#m.size; }
  keys() { return [...this.#m].filter(([, e]) => !this.#dead(e)).map(([k]) => k); }
  clear() { this.#m.clear(); }
}
