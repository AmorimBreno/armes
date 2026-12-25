import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { abrirBanco } from "../../src/db/banco.js";
import { criarServidor } from "../../src/server.js";

let db;
let servidor;
let base;
before(async () => {
  db = abrirBanco(":memory:");
  db.exec(`
    insert into contas values ('ana', 'Ana', 'cliente'), ('bia', 'Bia', 'cliente'), ('gil', 'Gil', 'gerente');
    insert into sessoes values ('t-ana', 'ana'), ('t-bia', 'bia'), ('t-gil', 'gil');
    insert into pedidos values ('p1', 'ana', 10000, 'pago');
  `);
  servidor = criarServidor(db);
  await new Promise((ok) => servidor.listen(0, ok));
  base = `http://localhost:${servidor.address().port}`;
});
after(() => servidor.close());

const chamar = (metodo, caminho, { token, corpo, chave } = {}) =>
  fetch(base + caminho, { method: metodo, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(chave ? { "chave-de-repeticao": chave } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });

test("sem conta, 401; pedido de outra pessoa, 404", async () => {
  assert.equal((await chamar("GET", "/pedidos/p1")).status, 401);
  assert.equal((await chamar("GET", "/pedidos/p1", { token: "t-bia" })).status, 404);
  assert.equal((await chamar("GET", "/pedidos/p1", { token: "t-ana" })).status, 200);
});

test("a mesma chave cria um pedido só", async () => {
  const criar = async () => (await chamar("POST", "/pedidos", { token: "t-ana", chave: "k1", corpo: { totalCentavos: 500 } })).json();
  assert.equal((await criar()).id, (await criar()).id);
});
