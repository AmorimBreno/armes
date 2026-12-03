// LRU mínima baseada na ordem de inserção do Map.
export class Lru {
  constructor(max) {
    this.max = max;
    this.map = new Map();
  }
  get(key) {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }
  set(key, value) {
    this.map.delete(key);
    this.map.set(key, value);
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
  }
  delete(key) {
    return this.map.delete(key);
  }
  keys() {
    return [...this.map.keys()];
  }
  clear() {
    this.map.clear();
  }
  get size() {
    return this.map.size;
  }
}
