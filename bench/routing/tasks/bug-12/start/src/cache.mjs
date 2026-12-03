export class TagCache {
  constructor({ ttl = 60000, now = () => Date.now() } = {}) {
    this.ttl = ttl;
    this.now = now;
    this.map = new Map();
    this.tags = new Map();
  }
  get(key) {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (this.now() >= e.expires) {
      this.map.delete(key);
      return undefined;
    }
    return e.value;
  }
  set(key, value, tags = []) {
    this.map.set(key, { value, expires: this.now() + this.ttl });
    for (const t of tags) {
      if (!this.tags.has(t)) this.tags.set(t, new Set());
      this.tags.get(t).add(key);
    }
  }
  delete(key) {
    this.map.delete(key);
  }
  invalidateTag(tag) {
    for (const k of this.tags.get(tag) ?? []) this.map.delete(k);
    this.tags.delete(tag);
  }
}
