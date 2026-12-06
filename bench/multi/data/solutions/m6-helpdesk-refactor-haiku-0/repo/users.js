import { clone } from '../util/clone.js';
import { locate } from './common.js';

export function createUsersRepo(db) {
  const rec = id => locate(db.users, id, 'usuário não encontrado');
  return {
    list: () => db.users.map(u => clone(u)),
    get: id => clone(rec(id)),
    findByEmail(email) {
      const u = db.users.find(x => x.email === email);
      return u ? clone(u) : undefined;
    },
    insert(fields) {
      const u = { id: db.nextId('u'), ...fields };
      db.users.push(u);
      return clone(u);
    },
    update(id, changes) {
      const u = rec(id);
      Object.assign(u, changes);
      return clone(u);
    },
  };
}
