// "Banco" em memória; conta leituras para podermos medir o cache.
export class Db {
  constructor(rows = []) {
    this.rows = new Map(rows.map((r) => [r.id, { ...r }]));
    this.nextId = Math.max(0, ...rows.map((r) => r.id)) + 1;
    this.reads = 0;
  }
  get(id) {
    this.reads++;
    const r = this.rows.get(id);
    return r ? { ...r } : undefined;
  }
  listByCategory(category) {
    this.reads++;
    return [...this.rows.values()].filter((r) => r.category === category).map((r) => ({ ...r }));
  }
  insert(data) {
    const row = { ...data, id: this.nextId++ };
    this.rows.set(row.id, row);
    return { ...row };
  }
  update(id, patch) {
    const cur = this.rows.get(id);
    if (!cur) return undefined;
    Object.assign(cur, patch, { id });
    return { ...cur };
  }
  remove(id) {
    return this.rows.delete(id);
  }
}
