/** O que o servidor grava e lê. O e-mail identifica o cliente na entrada. */
export function cadastrar(db, { nome, email }) {
  return Number(db.prepare("insert into clientes (nome, email) values (?, ?)").run(nome, email ?? null).lastInsertRowid);
}

export function assinar(db, clienteId, reais) {
  return Number(db.prepare("insert into assinaturas (cliente_id, mensalidade, criada_em) values (?, ?, ?)").run(clienteId, reais, new Date().toISOString()).lastInsertRowid);
}

export const porEmail = (db, email) => db.prepare("select * from clientes where email = ?").get(email);

export const mensalidades = (db, clienteId) => db.prepare("select coalesce(sum(mensalidade), 0) as total from assinaturas where cliente_id = ?").get(clienteId).total;
