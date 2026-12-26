/** Tabela dos cinco níveis e as estimativas do limite mensal (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T0.1). Sem modelo. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { lerNivel, nivelAcima, NIVEIS_PRONTOS, niveisParaTela, ordemDoNivel, podeChamar, TABELA_NIVEIS } from "../src/conversa/niveis.js";
import { GRUPOS, NIVEIS } from "../src/conversa/tipos.js";
import { estimarAgente, estimarTurno, LimiteMensalError, PRECO_PADRAO } from "../src/core/conta-mes.js";

const perto = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} devia ser ${b}`);

test("lerNivel: nome novo fica, nome antigo é traduzido", () => {
  for (const n of NIVEIS) assert.equal(lerNivel(n), n);
  assert.equal(lerNivel("economica"), "baixo");
  assert.equal(lerNivel("equilibrada"), "medio");
  assert.equal(lerNivel("forte"), "alto");
});

test("lerNivel: ausente ou lixo vira Médio", () => {
  for (const v of [undefined, null, "", "ultra", "Alto", " alto ", "constructor", "__proto__", 0, 3, true, [], ["alto"], {}, NaN]) assert.equal(lerNivel(v), "medio", String(JSON.stringify(v)));
});

test("tabela: os limites são os da seção 0.1 e só sobem de um nível para o outro", () => {
  assert.deepEqual(Object.keys(TABELA_NIVEIS), [...NIVEIS]);
  const coluna = (c: "delegacoes" | "simultaneos" | "turnos" | "minutos" | "correcoes") => NIVEIS.map((n) => TABELA_NIVEIS[n][c]);
  assert.deepEqual(coluna("delegacoes"), [0, 2, 5, 10, 24]);
  assert.deepEqual(coluna("simultaneos"), [1, 2, 3, 4, 5]);
  assert.deepEqual(coluna("turnos"), [30, 60, 60, 80, 120]);
  assert.deepEqual(coluna("minutos"), [10, 20, 40, 60, 120]);
  assert.deepEqual(coluna("correcoes"), [1, 2, 2, 2, 2]);
  assert.deepEqual(NIVEIS.map((n) => TABELA_NIVEIS[n].revisao), ["nenhuma", "nenhuma", "um", "dois-focos", "dois-revisores"]);
  assert.deepEqual(NIVEIS.filter((n) => TABELA_NIVEIS[n].contrato), ["extra", "maximo"]);
  assert.deepEqual(NIVEIS.filter((n) => TABELA_NIVEIS[n].usoReal), ["extra", "maximo"]);
  assert.deepEqual(NIVEIS.filter((n) => TABELA_NIVEIS[n].plano), ["maximo"]);
  assert.deepEqual(NIVEIS.filter((n) => TABELA_NIVEIS[n].ultracode), ["alto", "extra", "maximo"]);
  for (const [i, n] of NIVEIS.entries()) {
    assert.equal(TABELA_NIVEIS[n].id, n);
    assert.equal(ordemDoNivel(n), i);
    for (const t of ["nome", "paraQue", "quemFaz", "quemConfere"] as const) assert.ok(TABELA_NIVEIS[n][t].trim(), `${n}.${t}`);
  }
});

test("os cinco podem ser escolhidos, e do Máximo não há para onde subir", () => {
  assert.deepEqual(NIVEIS_PRONTOS, ["baixo", "medio", "alto", "extra", "maximo"]);
  assert.deepEqual(niveisParaTela().map((n) => [n.id, n.disponivel, !!n.motivo]), [["baixo", true, false], ["medio", true, false], ["alto", true, false], ["extra", true, false], ["maximo", true, false]]);
  const [ligado, desligado] = [true, false].map((segundoRevisor) => niveisParaTela({ segundoRevisor }).map((n) => n.quemConfere));
  assert.deepEqual(ligado, niveisParaTela().map((n) => n.quemConfere));
  assert.match(ligado[4], /dois revisores/);
  assert.deepEqual(desligado.slice(0, 4), ligado.slice(0, 4));
  assert.equal(desligado[4], ligado[4].replace("dois revisores", "um revisor"), "sem o segundo revisor, o Máximo não promete dois");
  assert.equal(nivelAcima("baixo"), "medio");
  assert.equal(nivelAcima("medio"), "alto");
  assert.equal(nivelAcima("alto"), "extra");
  assert.equal(nivelAcima("extra"), "maximo");
  assert.equal(nivelAcima("maximo"), undefined);
});

test("podeChamar: os quatro grupos nos cinco níveis", () => {
  const pode = Object.fromEntries(NIVEIS.map((n) => [n, GRUPOS.filter((grupo) => podeChamar(n, { grupo, aPartirDe: "baixo" }))]));
  assert.deepEqual(pode, {
    baixo: [],
    medio: ["ler"],
    alto: ["ler", "construir", "revisar"],
    extra: ["ler", "construir", "revisar", "planejar"],
    maximo: ["ler", "construir", "revisar", "planejar"],
  });
});

test("podeChamar: `a_partir_de` acima do grupo segura; abaixo dele não libera", () => {
  const conferente = { grupo: "revisar", aPartirDe: "maximo" } as const;
  assert.deepEqual(NIVEIS.filter((n) => podeChamar(n, conferente)), ["maximo"]);
  const leitorDoExtra = { grupo: "ler", aPartirDe: "extra" } as const;
  assert.deepEqual(NIVEIS.filter((n) => podeChamar(n, leitorDoExtra)), ["extra", "maximo"]);
  assert.equal(podeChamar("medio", { grupo: "construir", aPartirDe: "medio" }), false);
});

test("estimativa: sem preço conhecido usa o do Chefe, nunca zero", () => {
  assert.deepEqual(PRECO_PADRAO, { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 });
  // 4 mil de entrada a 4, 16 mil de cache a 0,2 e 1.500 de saída a 20
  const turno = 0.016 + 0.0032 + 0.03;
  perto(estimarAgente(undefined, 1), turno);
  perto(estimarAgente(undefined, 12), 12 * turno);
  perto(estimarTurno(undefined, 0), turno);
  assert.equal(estimarAgente(undefined, 5), estimarAgente(PRECO_PADRAO, 5));
});

test("estimativa: para de crescer em 12 turnos; o próximo turno segue o último, com um mínimo", () => {
  const barato = { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 1 };
  const turno = 0.004 + 0.0016 + 0.003;
  perto(estimarAgente(barato, 3), 3 * turno);
  assert.equal(estimarAgente(barato, 200), estimarAgente(barato, 12));
  perto(estimarTurno(barato, 1), 1.5);
  perto(estimarTurno(barato, 0.0001), turno);
});

test("LimiteMensalError se reconhece pelo código e leva o motivo", () => {
  const e = new LimiteMensalError("o mês chegou ao limite");
  assert.ok(e instanceof Error);
  assert.equal(e.codigo, "limite-mensal");
  assert.equal(e.message, "o mês chegou ao limite");
});
