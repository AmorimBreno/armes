// Caixa de saída de notificações.
import { nextId } from '../db.js';

const clone = v => structuredClone(v);

export function createOutboxRepo(db) {
  return {
    push(message) {
      const m = { id: nextId(db, 'n'), ...message };
      db.outbox.push(m);
      return clone(m);
    },
    list() {
      return db.outbox.map(clone);
    },
  };
}
