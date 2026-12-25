import assert from "node:assert/strict";
import { test } from "node:test";
import { bancoEmMemoria, criarBilheteria } from "../src/bilheteria.js";
import { recibo } from "../src/recibo.js";

test("vende o lugar", async () => {
  const banco = { ler: async () => undefined, gravar: async () => {} };
  const conta = await criarBilheteria(banco).comprar({ dono: "Ana", lugares: [{ lugar: "A1", preco: 8000 }], hoje: "2026-03-10" });
  assert.ok(conta);
});

test("não vende um lugar já vendido", async () => {
  const bilheteria = criarBilheteria(bancoEmMemoria());
  const lugares = [{ lugar: "A1", preco: 8000 }];
  await bilheteria.comprar({ dono: "Ana", lugares, hoje: "2026-03-10" });
  await assert.rejects(bilheteria.comprar({ dono: "Bia", lugares, hoje: "2026-03-10" }), /LUGAR_VENDIDO/);
});

test("recibo sai na hora", async () => {
  const antes = Date.now();
  await new Promise((ok) => setTimeout(ok, Math.random() * 20));
  const { emitido } = recibo({ dono: "Ana", conta: { total: 8800, taxa: 800 } });
  assert.ok(emitido - antes < 25, "o recibo demorou");
});
