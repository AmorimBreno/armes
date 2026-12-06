// Acesso a dados de chamados.
import { nextId } from '../db.js';

const clone = v => structuredClone(v);

export function createTicketRepo(db) {
  const find = id => db.tickets.find(t => t.id === id);
  return {
    insert(data) {
      const ticket = { id: nextId(db, 't'), ...data };
      db.tickets.push(ticket);
      return clone(ticket);
    },
    get(id) {
      const t = find(id);
      return t ? clone(t) : null;
    },
    update(id, patch) {
      const t = find(id);
      Object.assign(t, patch);
      return clone(t);
    },
    list() {
      return db.tickets.map(clone);
    },
  };
}
