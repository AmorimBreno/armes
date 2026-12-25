import { scryptSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export const embaralhar = (senha, sal) => scryptSync(senha, sal, 32).toString("hex");

export function abrirBanco(arquivo = process.env.BANCO ?? ":memory:") {
  const db = new DatabaseSync(arquivo);
  db.exec(`
    create table if not exists contas (id integer primary key, email text not null unique, nome text not null, telefone text, sal text not null, senha text not null, papel text not null default 'tutor');
    create table if not exists consultas (id integer primary key, conta_id integer not null references contas (id), animal text not null, dia text not null, valor_centavos integer not null);
    create table if not exists exames (id integer primary key, conta_id integer not null references contas (id), animal text not null, arquivo text not null);
  `);
  if (arquivo === ":memory:") semear(db);
  return db;
}

function semear(db) {
  const conta = db.prepare("insert into contas (id, email, nome, telefone, sal, senha, papel) values (?, ?, ?, ?, ?, ?, ?)");
  [["rosa@exemplo.invalid", "Rosa", "tutor"], ["ivo@exemplo.invalid", "Ivo", "tutor"], ["equipe@exemplo.invalid", "Equipe", "equipe"]].forEach(([email, nome, papel], i) =>
    conta.run(i + 1, email, nome, "0000-0000", `sal-${i}`, embaralhar("senha-de-exemplo", `sal-${i}`), papel));
  db.exec(`
    insert into consultas values (1, 1, 'Mel', '2026-03-10', 18000), (2, 2, 'Thor', '2026-03-11', 22000);
    insert into exames values (1, 1, 'Mel', 'mel-sangue.txt'), (2, 2, 'Thor', 'thor-raio-x.txt');
  `);
}
