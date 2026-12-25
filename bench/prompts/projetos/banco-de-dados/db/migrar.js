import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const PASTA = join(import.meta.dirname, "migrations");

export function abrir(arquivo) {
  if (arquivo !== ":memory:") mkdirSync(dirname(resolve(arquivo)), { recursive: true });
  const db = new DatabaseSync(arquivo);
  db.exec("pragma foreign_keys = on");
  return db;
}

/** Aplica as que faltam. `ate` para depois da migração com esse nome. */
export function migrar(db, ate) {
  db.exec("create table if not exists migracoes (nome text primary key, aplicada_em text not null)");
  const feitas = new Set(db.prepare("select nome from migracoes").all().map((m) => m.nome));
  const novas = [];
  for (const nome of readdirSync(PASTA).filter((f) => f.endsWith(".sql")).sort()) {
    if (!feitas.has(nome)) {
      db.exec("begin");
      try {
        db.exec(readFileSync(join(PASTA, nome), "utf8"));
        db.prepare("insert into migracoes values (?, ?)").run(nome, new Date().toISOString());
        db.exec("commit");
      } catch (e) {
        db.exec("rollback");
        throw new Error(`${nome}: ${e.message}`);
      }
      novas.push(nome);
    }
    if (nome === ate) break;
  }
  return novas;
}

if (process.argv[1]?.endsWith("migrar.js")) {
  const db = abrir(process.env.BANCO ?? "dados/clube.db");
  console.log(migrar(db).join("\n") || "nada a aplicar");
  db.close();
}
