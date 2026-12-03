export class ProductService {
  constructor(db, cache) {
    this.db = db;
    this.cache = cache;
  }

  getById(id) {
    const key = `p:${id}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const p = this.db.get(id);
    if (p) this.cache.set(key, p, ["products"]);
    return p;
  }

  listByCategory(category) {
    const key = `list:${category}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const list = this.db.listByCategory(category);
    this.cache.set(key, list, [`cat:${category}`]);
    return list;
  }

  create(data) {
    return this.db.insert(data);
  }

  update(id, patch) {
    const updated = this.db.update(id, patch);
    this.cache.delete(`p:${id}`);
    return updated;
  }

  remove(id) {
    const ok = this.db.remove(id);
    this.cache.delete(`p:${id}`);
    return ok;
  }
}
