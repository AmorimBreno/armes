/** Textos de quem revisa e constrói no Alto (T3.7), e o que vale para a pasta `agentes/` inteira. Sem modelo. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { parse as parseYaml } from "yaml";
import { carga, conferirEspecialista, conferirRevisor, externas, lerGuia, nomesDeGuias, servidores } from "./textos-comum.js";

const REVISORES = ["revisor-codigo", "seguranca", "revisor-ui", "revisor-ux", "revisor-fluxo"];
const CONSTROEM = ["implementador", "front-end", "ui", "animacao", "api", "banco-de-dados", "testes", "mobile"];

for (const id of REVISORES) {
  test(`${id}: texto completo, só lê`, () => {
    const e = conferirEspecialista(id);
    conferirRevisor(e);
    assert.equal(e.aPartirDe, "alto");
  });
}

for (const id of CONSTROEM) {
  test(`${id}: texto completo, grava só nas áreas dele`, () => {
    const e = conferirEspecialista(id);
    assert.deepEqual([e.grupo, e.aPartirDe], ["construir", "alto"]);
    assert.ok(e.ferramentas.includes("write_file") && e.escrita.length > 0);
  });
}

test("revisor de tela e de fluxo só são oferecidos com captura", () => {
  for (const id of ["revisor-ui", "revisor-fluxo"]) assert.deepEqual(carga.lista.find((e) => e.id === id)!.exige, ["capturar_tela"], id);
});

test("agentes/ carrega sem erro; os leitores também cumprem as regras; verificador-design virou revisor-ui", () => {
  assert.deepEqual(carga.erros, []);
  assert.equal(carga.lista.length, 27);
  assert.ok(!carga.lista.some((e) => e.id === "verificador-design"));
  for (const id of ["explorador", "pesquisador", "analista-visual"]) conferirEspecialista(id);
});

test("catálogo de MCP e skills de terceiros só citam quem existe", () => {
  const ids = new Set(["chefe", ...carga.lista.map((e) => e.id)]);
  for (const s of servidores) for (const p of s.para) assert.ok(ids.has(p), `${s.id}: para ${p}`);
  for (const s of externas) for (const p of s.especialistas) assert.ok(ids.has(p), `${s.id}: ${p}`);
});

test("guias: descrição curta, tamanho, data de conferência e citações que existem", () => {
  for (const nome of nomesDeGuias) {
    const texto = lerGuia(nome);
    const cab = parseYaml(/^---\n([\s\S]*?)\n---\n/.exec(texto)![1]!) as { name: string; description: string };
    assert.equal(cab.name, nome);
    assert.ok(cab.description.length <= 240, `${nome}: description com ${cab.description.length}`);
    assert.ok(texto.trimEnd().split("\n").length <= 250, `${nome}: mais de 250 linhas`);
    if (nome.startsWith("guia-")) assert.match(texto, /Conferido em \d\d\/\d\d\/\d{4}\.\s*$/, nome);
    for (const m of texto.matchAll(/`((?:guia|modelo)-[a-z0-9-]+)`/g)) assert.ok(nomesDeGuias.includes(m[1]!), `${nome}: cita ${m[1]}, que não existe`);
    const donos = carga.lista.filter((e) => e.guias.includes(nome) || e.skills.includes(nome)).map((e) => e.id);
    for (const m of texto.matchAll(/skill\s+externa\s+`([a-z0-9-]+)`/g)) {
      const s = externas.find((x) => x.id === m[1]);
      assert.ok(s, `${nome}: a skill externa ${m[1]} não existe`);
      for (const d of donos) assert.ok(s.especialistas.includes(d), `${nome}: ${m[1]} não é de ${d}`);
    }
  }
});
