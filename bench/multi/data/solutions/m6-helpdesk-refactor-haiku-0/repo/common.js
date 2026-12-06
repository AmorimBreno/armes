import { fail } from '../errors.js';

// Registro interno pelo id; lança NOT_FOUND com o rótulo dado.
export function locate(list, id, label) {
  const rec = list.find(r => r.id === id);
  if (!rec) throw fail('NOT_FOUND', label + ': ' + id);
  return rec;
}
