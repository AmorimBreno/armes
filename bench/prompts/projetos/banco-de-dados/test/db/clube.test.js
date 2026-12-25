import assert from "node:assert/strict";
import { test } from "node:test";
import { abrir, migrar } from "../../db/migrar.js";
import { assinar, cadastrar, mensalidades, porEmail } from "../../src/clube.js";

test("cadastra, assina e soma as mensalidades", () => {
  const db = abrir(":memory:");
  migrar(db);
  const id = cadastrar(db, { nome: "Ana", email: "ana@exemplo.com" });
  assinar(db, id, 49.9);
  assinar(db, id, 10);
  assert.equal(porEmail(db, "ana@exemplo.com").id, id);
  assert.equal(mensalidades(db, id), 59.9);
});
