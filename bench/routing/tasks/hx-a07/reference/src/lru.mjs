export class LRU {
  constructor(max) {
    this.max = max;
    this.map = new Map();
  }

  get size() {
    return this.map.size;
  }

  peek(key) {
    return this.map.get(key);
  }

  get(key) {
    if (!this.map.has(key)) return undefined;
    const v = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, v);
    return v;
  }

  set(key, value) {
    this.map.delete(key);
    this.map.set(key, value);
    const evicted = [];
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
      evicted.push(oldest);
    }
    return evicted;
  }

  delete(key) {
    return this.map.delete(key);
  }

  entries() {
    return [...this.map.entries()];
  }

  clear() {
    this.map.clear();
  }
}
