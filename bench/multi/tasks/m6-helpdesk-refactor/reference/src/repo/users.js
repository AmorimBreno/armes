// Acesso a dados de usuários.
import { nextId } from '../db.js';

const clone = v => structuredClone(v);

export function createUserRepo(db) {
  const find = id => db.users.find(u => u.id === id);
  return {
    insert(data) {
      const user = { id: nextId(db, 'u'), ...data };
      db.users.push(user);
      return clone(user);
    },
    get(id) {
      const u = find(id);
      return u ? clone(u) : null;
    },
    byEmail(email) {
      const u = db.users.find(x => x.email === email);
      return u ? clone(u) : null;
    },
    update(id, patch) {
      const u = find(id);
      Object.assign(u, patch);
      return clone(u);
    },
    list({ role } = {}) {
      return db.users.filter(u => !role || u.role === role).map(clone);
    },
  };
}
