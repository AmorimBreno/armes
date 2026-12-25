/** Textos do Máximo (T5.3): o crítico do plano, o conferente e o texto do nível. Sem modelo. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { podeChamar, TABELA_NIVEIS } from "../src/conversa/niveis.js";
import { ROOT } from "../src/core/config.js";
import { conferirEspecialista, conferirRevisor } from "./textos-comum.js";

for (const id of ["critico-plano", "conferente"]) {
  test(`${id}: texto completo, só lê, sem bash, só no Máximo`, () => {
    const e = conferirEspecialista(id);
    conferirRevisor(e);
    assert.ok(!e.ferramentas.includes("bash") && !e.ferramentas.includes("processo"), e.ferramentas.join());
    assert.equal(e.aPartirDe, "maximo");
    const quem = { grupo: e.grupo, aPartirDe: e.aPartirDe };
    for (const nivel of ["baixo", "medio", "alto", "extra"] as const) assert.equal(podeChamar(nivel, quem), false, nivel);
    assert.equal(podeChamar("maximo", quem), true);
  });
}

test("o texto do nível Máximo diz as mesmas cotas do código e o que o Chefe usa", () => {
  const texto = readFileSync(join(ROOT, "agentes", "_chefe", "nivel-maximo.md"), "utf8");
  const { delegacoes, simultaneos } = TABELA_NIVEIS.maximo;
  assert.match(texto, new RegExp(`até ${delegacoes} pedidos no trabalho e ${simultaneos} ao mesmo tempo`));
  for (const nome of ["propor_plano", "responder_revisao", "conferente", "produto"]) assert.ok(texto.includes(`\`${nome}\``), nome);
});
