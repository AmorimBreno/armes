// "Banco" em memória global. createApp() zera tudo.
export const db = {
  users: [],
  tickets: [],
  comments: [],
  outbox: [],
  macros: [],
  seq: { u: 0, t: 0, c: 0, n: 0, m: 0 },
};

export function resetDb() {
  db.users = [];
  db.tickets = [];
  db.comments = [];
  db.outbox = [];
  db.macros = [];
  db.seq = { u: 0, t: 0, c: 0, n: 0, m: 0 };
}

export function nextId(prefix) {
  db.seq[prefix] += 1;
  return prefix + db.seq[prefix];
}
