// Banco em memória. Cada createApp() cria o seu; nada é global.
// Só os repositórios (repo/) gravam nele.
export function createDb() {
  const db = {
    users: [],
    tickets: [],
    comments: [],
    outbox: [],
    macros: [],
    seq: { u: 0, t: 0, c: 0, n: 0, m: 0 },
  };
  db.nextId = prefix => {
    db.seq[prefix] += 1;
    return prefix + db.seq[prefix];
  };
  return db;
}
