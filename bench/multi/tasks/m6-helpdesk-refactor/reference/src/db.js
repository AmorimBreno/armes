// Banco em memória. Cada app tem o seu (sem estado global de módulo).
export function createDb() {
  return { users: [], tickets: [], comments: [], outbox: [], macros: [], seq: { u: 0, t: 0, c: 0, n: 0, m: 0 } };
}

export function nextId(db, prefix) {
  db.seq[prefix] += 1;
  return `${prefix}${db.seq[prefix]}`;
}
