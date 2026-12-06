import { clone } from '../util/clone.js';
import { locate } from './common.js';

export function createMacrosRepo(db) {
  return {
    list: () => db.macros.map(m => clone(m)),
    get: id => clone(locate(db.macros, id, 'resposta pronta não encontrada')),
    findByName(name) {
      const m = db.macros.find(x => x.name.toLowerCase() === name.toLowerCase());
      return m ? clone(m) : undefined;
    },
    insert(fields) {
      const m = { id: db.nextId('m'), ...fields };
      db.macros.push(m);
      return clone(m);
    },
  };
}
