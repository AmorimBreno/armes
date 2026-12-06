// Acesso a dados de comentários.
import { nextId } from '../db.js';

const clone = v => structuredClone(v);

export function createCommentRepo(db) {
  return {
    insert(data) {
      const comment = { id: nextId(db, 'c'), ...data };
      db.comments.push(comment);
      return clone(comment);
    },
    byTicket(ticketId) {
      return db.comments.filter(c => c.ticketId === ticketId).map(clone);
    },
  };
}
