import { clone } from '../util/clone.js';

export function createCommentsRepo(db) {
  return {
    listByTicket: ticketId => db.comments.filter(c => c.ticketId === ticketId).map(c => clone(c)),
    insert(fields) {
      const c = { id: db.nextId('c'), ...fields };
      db.comments.push(c);
      return clone(c);
    },
  };
}
