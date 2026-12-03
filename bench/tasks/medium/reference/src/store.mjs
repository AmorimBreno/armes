import { readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
export class Store {
  constructor(file) {
    this.file = file; this.tasks = new Map(); this.counter = 0;
    if (file && existsSync(file)) { const d = JSON.parse(readFileSync(file, "utf8")); this.counter = d.counter; for (const t of d.tasks) this.tasks.set(t.id, t); }
  }
  save() { if (!this.file) return; const tmp = this.file + ".tmp"; writeFileSync(tmp, JSON.stringify({ counter: this.counter, tasks: [...this.tasks.values()] })); renameSync(tmp, this.file); }
  create(data) { const id = "t" + ++this.counter; const now = new Date().toISOString(); const t = { id, ...data, status: "todo", createdAt: now, updatedAt: now, completedAt: null }; this.tasks.set(id, t); this.save(); return t; }
  get(id, owner) { const t = this.tasks.get(id); return t && t.owner === owner ? t : undefined; }
  update(t, patch) { Object.assign(t, patch, { updatedAt: new Date().toISOString() }); this.save(); return t; }
  delete(id) { this.tasks.delete(id); this.save(); }
  byOwner(owner) { return [...this.tasks.values()].filter((t) => t.owner === owner); }
}
