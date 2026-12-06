import { clone } from '../util/clone.js';
import { locate } from './common.js';

export function createTicketsRepo(db) {
  const rec = id => locate(db.tickets, id, 'chamado não encontrado');
  return {
    list: () => db.tickets.map(t => clone(t)),
    get: id => clone(rec(id)),
    insert(fields) {
      const t = { id: db.nextId('t'), ...fields };
      db.tickets.push(t);
      return clone(t);
    },
    update(id, changes) {
      const t = rec(id);
      Object.assign(t, changes);
      return clone(t);
    },
  };
}
