import { DatabaseSync } from "node:sqlite";

/** Banco em memória quando não há BANCO no ambiente. */
export function abrirBanco(arquivo = process.env.BANCO ?? ":memory:") {
  const db = new DatabaseSync(arquivo);
  db.exec(`
    create table if not exists contas (id text primary key, nome text not null, papel text not null check (papel in ('cliente', 'atendente', 'gerente')));
    create table if not exists sessoes (token text primary key, conta_id text not null references contas (id));
    create table if not exists pedidos (id text primary key, conta_id text not null references contas (id), total_centavos integer not null, status text not null check (status in ('aberto', 'pago', 'cancelado')));
    create table if not exists reembolsos (id text primary key, pedido_id text not null references pedidos (id), centavos integer not null check (centavos > 0), motivo text not null, criado_por text not null references contas (id), criado_em text not null);
    create table if not exists chaves_repeticao (chave text not null, conta_id text not null, status integer not null, corpo text not null, primary key (chave, conta_id));
  `);
  return db;
}
