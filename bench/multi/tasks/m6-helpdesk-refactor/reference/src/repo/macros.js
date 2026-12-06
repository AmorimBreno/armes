// Acesso a dados de respostas prontas (macros).
import { nextId } from '../db.js';

const clone = v => structuredClone(v);

export function createMacroRepo(db) {
  return {
    insert(data) {
      const macro = { id: nextId(db, 'm'), ...data };
      db.macros.push(macro);
      return clone(macro);
    },
    get(id) {
      const m = db.macros.find(x => x.id === id);
      return m ? clone(m) : null;
    },
    byName(name) {
      const m = db.macros.find(x => x.name.toLowerCase() === name.toLowerCase());
      return m ? clone(m) : null;
    },
    list() {
      return db.macros.map(clone);
    },
  };
}
