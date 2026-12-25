import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { rodarProvas } from "../src/conversa/contrato.js";
import type { Contrato, ItemContrato, Recibo, ResultadoDeTeste } from "../src/conversa/tipos.js";

/** O que a conferência do Alto e do Extra na tela mostrou de errado (T6.3b). */

const PASTA = "design/catalogo/components/app/";
interface Tela {
  ContratoCard: { html(c: Contrato): string };
  Recibo: { html(r: Recibo): string };
}
const window = {} as Tela;
for (const f of ["recibo.js", "contrato-card.js"]) runInNewContext(readFileSync(PASTA + f, "utf8"), { window });

const item = (id: string, x: Partial<ItemContrato>): ItemContrato => ({ id, comportamento: `item ${id}`, prova: { tipo: "comando", comando: "npm test" }, ...x });
const contrato = (...itens: ItemContrato[]): Contrato => ({ versao: 1, itens, fora: [], equipe: [] });
const doItem = (html: string, id: string) => html.split('<li class="ctr__item">').find((p) => p.includes(`>${id}</span>`)) ?? assert.fail(`sem o item ${id}`);

test("contrato: o detalhe que só repete o comando some, e o de uma falha fica", () => {
  const h = window.ContratoCard.html(contrato(
    item("C1", { situacao: "conferido por comando", detalhe: "Comando: npm test." }),
    item("C2", { situacao: "não concluído", detalhe: "O comando que confere este item falhou: npm test." }),
  ));
  assert.doesNotMatch(doItem(h, "C1"), /Comando: npm test/);
  assert.match(doItem(h, "C2"), /falhou: npm test\./);
});

test("contrato: item à mão diz que não foi conferido só depois de os outros serem conferidos", () => {
  const amao = item("C2", { prova: { tipo: "manual", como: "Ligue a placa" } });
  assert.doesNotMatch(doItem(window.ContratoCard.html(contrato(item("C1", {}), amao)), "C2"), /Não conferido/);
  assert.match(doItem(window.ContratoCard.html(contrato(item("C1", { situacao: "conferido por comando" }), amao)), "C2"), /Não conferido/);
});

test("recibo: o valor não quebra entre o US$ e o número", () => {
  const h = window.Recibo.html({ trabalho: "t", nivel: "extra", estado: "concluido", agentes: [], custoUsd: 0.11, tempoAtivoMs: 1000, arquivos: 1, itens: [] });
  assert.match(h, /class="rc__l">Nada foi conferido\. US\$\u00a00,11</);
});

test("comando que termina em ponto não ganha outro no detalhe", async () => {
  const jaRodados: ResultadoDeTeste[] = [{ comando: "test -d .", situacao: "passou", assinatura: [] }, { comando: "npm test", situacao: "passou", assinatura: [] }];
  const r = await rodarProvas(contrato(item("C1", { prova: { tipo: "comando", comando: "test -d ." } }), item("C2", {})), { execAsync: async () => assert.fail("já rodou") }, undefined, { jaRodados });
  assert.deepEqual(r.contrato.itens.map((i) => i.detalhe), ["Comando: test -d .", "Comando: npm test."]);
});
