import { readFileSync } from "node:fs";
import { join } from "node:path";
import { abrir, migrar } from "./migrar.js";

/** Cria um banco com os dados de exemplo: BANCO=.scratch/teste.db node db/semear.js */
const db = abrir(process.env.BANCO ?? "dados/clube.db");
migrar(db, "002_assinaturas.sql");
db.exec(readFileSync(join(import.meta.dirname, "exemplo.sql"), "utf8"));
db.close();
