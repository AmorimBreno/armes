import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { criarServidor } from "../src/servidor.js";

let servidor;
let base;
before(async () => {
  servidor = criarServidor();
  await new Promise((ok) => servidor.listen(0, ok));
  base = `http://localhost:${servidor.address().port}`;
});
after(() => servidor.close());

test("filtra por status", async () => {
  const { pedidos } = await (await fetch(`${base}/api/pedidos?status=pronto`)).json();
  assert.deepEqual(pedidos.map((p) => p.id), [3, 5]);
});

test("recusa pedido sem cliente", async () => {
  const r = await fetch(`${base}/api/pedidos`, { method: "POST", body: JSON.stringify({ cliente: "", totalCentavos: 100 }) });
  assert.equal(r.status, 422);
});
