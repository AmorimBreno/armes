/** Condutor do Máximo e plano (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seção 5.8 e T5.1). Funções puras: sem modelo, disco nem relógio. */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  andamentoDe,
  antesDoOk,
  aplicarAprovacao,
  areasPara,
  completarEquipe,
  esperaCritico,
  estimarPlano,
  instrucaoDaEtapa,
  lerPlano,
  foraDoPlano,
  mudouForaDoPlano,
  ondasDePartes,
  pedidoDeParte,
  podeDelegar,
  podeGravar,
  podeRodar,
  proporPlano,
  proximaEtapa,
  quemFaz,
  validarPlano,
  type EspecialistaInstalado,
  type EventoDoPlano,
  type Passo,
} from "../src/conversa/condutor.js";
import { TOOL_PROPOR_PLANO } from "../src/conversa/ferramentas/descricoes.js";
import type { AchadoRevisao, EtapaTrabalho, TrabalhoSalvo } from "../src/conversa/tipos.js";
import { RepositorioMemoria } from "../src/conversa/trabalho.js";

// ---------------------------------------------------------------- peças

const PLANO = ["plano/**", "artefatos/**", "referencias/**"];
/** de propósito fora da ordem dos grupos */
const TIME: EspecialistaInstalado[] = [
  { id: "revisor-codigo", nome: "Revisor", grupo: "revisar", escrita: [] },
  { id: "designer", nome: "Designer", grupo: "planejar", escrita: PLANO },
  { id: "implementador", nome: "Implementador", grupo: "construir", escrita: ["src/**", "test/**"] },
  { id: "api", nome: "API", grupo: "construir", escrita: ["src/**", "openapi/**"] },
  { id: "explorador", nome: "Explorador", grupo: "ler", escrita: [] },
  { id: "produto", nome: "Produto", grupo: "planejar", escrita: ["plano/**"] },
  { id: "hardware", nome: "Hardware", grupo: "planejar", escrita: ["hw/**", "plano/hardware.md"] },
];
const esp = (id: string) => TIME.find((e) => e.id === id)!;
const com = (id: string, muda: Partial<EspecialistaInstalado>) => TIME.map((e) => (e.id === id ? { ...e, ...muda } : e));

const parte = (id: string, o: Record<string, unknown> = {}) => ({ id, titulo: `parte ${id}`, autor: "chefe", arquivos: [`src/${id.toLowerCase()}/**`], teste: `npm test -- ${id}`, depende: [], marco: 1, ...o });
const nota = (id: string, serve = false) => ({ id, serve, motivo: serve ? "precisa" : "não precisa", ...(serve ? { tarefa: `cuida de ${id}` } : {}) });
/** Dois marcos: P1 (implementador) → P2 (api) e P3 (chefe); P4 no marco 2. */
function args(o: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    resumo: "um cadastro com tela e API",
    contrato: { itens: [1, 2, 3].map((n) => ({ comportamento: `faz ${n}`, prova: { tipo: "comando", comando: `npm test -- ${n}` }, marco: n === 3 ? 2 : 1 })), fora: ["pagamento"] },
    marcos: [{ n: 1, titulo: "cadastro", funciona: "cadastrar" }, { n: 2, titulo: "busca", funciona: "buscar" }],
    partes: [
      parte("P1", { autor: "implementador", interface: "salvar(x): Promise<id>" }),
      parte("P2", { autor: "api", depende: ["P1"] }),
      parte("P3"),
      parte("P4", { marco: 2, depende: ["P1"] }),
    ],
    equipe: [nota("explorador"), nota("implementador", true), nota("api", true), nota("revisor-codigo"), nota("designer"), nota("produto"), nota("hardware")],
    ...o,
  };
}
const custo = () => ({ preco: { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1 }, turnos: 25 });
const o = { especialistas: TIME, custo };

function trabalho(muda: Partial<TrabalhoSalvo> = {}): TrabalhoSalvo {
  return {
    id: "t1", projeto: "p", versao: 1, mensagens: ["m1"], raiz: "r", nivel: "maximo", soNesta: false, estado: "rodando", etapa: "entender",
    contadores: { turnos: 0, delegacoes: 0, correcoes: 0, tempoAtivoMs: 0, custoUsd: 0, cotas: 1 },
    ctx: { pedido: "x", porTarefa: [], devolucoes: [], recusados: [], chamadosComArroba: [], escreveu: false, revisado: false, houveRevisao: false, dominios: [], avisos: [] },
    revisoes: [], criado: 1, atualizado: 1, ...muda,
  };
}
const achado = (id: string, gravidade: AchadoRevisao["gravidade"] = "grave"): AchadoRevisao => ({ id, revisor: "critico-plano", gravidade, confianca: "alta", arquivo: "plano", problema: `problema ${id}`, como_reproduzir: "leia" });

function segue(p: Passo): TrabalhoSalvo {
  assert.ok(p.ok, p.ok ? "" : p.erro);
  return p.trabalho;
}
function anda(t: TrabalhoSalvo, ...evs: EventoDoPlano[]): TrabalhoSalvo {
  return evs.reduce((x, ev) => segue(proximaEtapa(x, ev)), t);
}
const recusa = (p: Passo) => (p.ok ? assert.fail(`aceitou e foi para ${p.trabalho.etapa}`) : p.erro);
const plano = (a = args()) => {
  const r = proporPlano(trabalho({ etapa: "planejar" }), a, o);
  assert.ok(r.ok, r.texto);
  const { versao: _v, critica: _c, aprovacao: _a, ...p } = r.trabalho.plano!;
  return p;
};
const ev = { plano: (a = args()): EventoDoPlano => ({ tipo: "plano", plano: plano(a) }), critica: (...ids: string[]): EventoDoPlano => ({ tipo: "critica", achados: ids.map((i) => achado(i)) }) };
const aprova = (t: TrabalhoSalvo, marcados = ["implementador", "api"], texto?: string) => segue(aplicarAprovacao(t, marcados, texto, { especialistas: TIME, agora: 99 }));

/** O mesmo trabalho em cada etapa, chegando pelo caminho de verdade. */
const EM: Record<Exclude<EtapaTrabalho, "fazer">, () => TrabalhoSalvo> = {
  entender: () => trabalho(),
  planejar: () => anda(trabalho(), { tipo: "plano-recusado" }),
  criticar: () => anda(trabalho(), ev.plano()),
  aprovar: () => anda(EM.criticar(), ev.critica()),
  desenhar: () => aprova(EM.aprovar(), ["implementador", "api", "designer"]),
  construir: () => aprova(EM.aprovar()),
  conferir: () => anda(EM.construir(), ...["P1", "P2", "P3"].map((id): EventoDoPlano => ({ tipo: "parte", id, passou: true }))),
  corrigir: () => anda(EM.conferir(), { tipo: "conferido", aCorrigir: true }),
  entregar: () => anda(EM.conferir(), { tipo: "conferido", aCorrigir: false }),
};
const ETAPAS = Object.keys(EM) as (keyof typeof EM)[];

// ---------------------------------------------------------------- transições

test("o caminho inteiro de dois marcos, com crítica, desenho e correção", () => {
  let t = anda(trabalho(), { tipo: "leitor" }, { tipo: "plano-recusado" });
  assert.equal(t.etapa, "planejar");
  t = anda(t, ev.plano());
  assert.equal(t.etapa, "criticar");
  assert.equal(t.plano?.versao, 1);
  t = anda(t, ev.critica("A1"));
  assert.equal(t.etapa, "criticar", "espera a versão 2");
  t = anda(t, { tipo: "respostas", respostas: [{ id: "A1", decisao: "aceito", motivo: "vou separar" }] }, ev.plano());
  assert.equal(t.etapa, "aprovar", "a versão 2 não paga outro crítico");
  assert.equal(t.plano?.versao, 2);
  assert.equal(t.plano?.critica?.achados[0].id, "A1");
  assert.equal(t.plano?.critica?.respostas[0].decisao, "aceito");
  t = aprova(t, ["implementador", "api", "designer", "produto"]);
  assert.equal(t.etapa, "desenhar");
  t = anda(t, { tipo: "desenho", agente: "designer", entregou: true });
  assert.equal(t.etapa, "desenhar", "falta o produto");
  t = anda(t, { tipo: "desenho", agente: "produto", entregou: true });
  assert.equal(t.etapa, "construir");
  t = anda(t, { tipo: "parte", id: "P1", passou: true }, { tipo: "parte", id: "P3", passou: true }, { tipo: "parte", id: "P2", passou: false });
  assert.equal(t.etapa, "construir", "P2 falhou");
  t = anda(t, { tipo: "parte", id: "P2", passou: true });
  assert.equal(t.etapa, "conferir");
  t = anda(t, { tipo: "conferido", aCorrigir: true }, { tipo: "corrigido", graveAberto: true });
  assert.equal(t.etapa, "corrigir", "ainda há grave e correção");
  t = anda(t, { tipo: "corrigido", graveAberto: false });
  assert.equal(t.etapa, "entregar");
  t = anda(t, { tipo: "marco-entregue" });
  assert.equal(t.etapa, "construir");
  assert.equal(andamentoDe(t).marco, 2);
  t = anda(t, { tipo: "parte", id: "P4", passou: true }, { tipo: "conferido", aCorrigir: false });
  assert.equal(t.etapa, "entregar");
  assert.match(recusa(proximaEtapa(t, { tipo: "marco-entregue" })), /último marco/);
});

test("evento fora da etapa dele é recusado, em todas as combinações, e o trabalho recebido não muda", () => {
  const cabe: Record<EventoDoPlano["tipo"], EtapaTrabalho[]> = {
    leitor: ["entender"],
    "plano-recusado": ["entender", "planejar", "criticar"],
    plano: ["entender", "planejar", "criticar"],
    critica: ["criticar"],
    "critico-falhou": ["criticar"],
    respostas: ["criticar"],
    "mudou-fora": ["criticar", "aprovar"],
    "pedir-mudanca": ["aprovar"],
    desenho: ["desenhar"],
    indisponivel: ["desenhar", "construir"],
    parte: ["construir"],
    conferido: ["conferir"],
    corrigido: ["corrigir"],
    "marco-entregue": ["entregar"],
    encerrou: ["desenhar", "construir", "corrigir"],
  };
  const evento: Record<EventoDoPlano["tipo"], EventoDoPlano> = {
    leitor: { tipo: "leitor" },
    "plano-recusado": { tipo: "plano-recusado" },
    plano: ev.plano(),
    critica: ev.critica("A1"),
    "critico-falhou": { tipo: "critico-falhou", motivo: "caiu" },
    respostas: { tipo: "respostas", respostas: [] },
    "mudou-fora": { tipo: "mudou-fora", mudou: { criados: ["a.ts"], mudados: [] } },
    "pedir-mudanca": { tipo: "pedir-mudanca" },
    desenho: { tipo: "desenho", agente: "designer", entregou: true },
    indisponivel: { tipo: "indisponivel", agente: "designer" },
    parte: { tipo: "parte", id: "P1", passou: true },
    conferido: { tipo: "conferido", aCorrigir: false },
    corrigido: { tipo: "corrigido", graveAberto: false },
    "marco-entregue": { tipo: "marco-entregue" },
    encerrou: { tipo: "encerrou" },
  };
  for (const etapa of [...ETAPAS, "fazer" as const]) {
    const t = etapa === "fazer" ? trabalho({ etapa }) : EM[etapa]();
    assert.equal(t.etapa, etapa);
    const antes = JSON.stringify(t);
    for (const e of Object.values(evento)) {
      const p = proximaEtapa(t, e);
      if (!cabe[e.tipo].includes(etapa)) assert.match(recusa(p), new RegExp(`não cabe na etapa ${etapa}`), `${e.tipo} em ${etapa}`);
      assert.equal(JSON.stringify(t), antes, `${e.tipo} em ${etapa} mexeu no trabalho`);
    }
    if (etapa !== "aprovar") assert.match(recusa(aplicarAprovacao(t, [], undefined, { especialistas: TIME, agora: 1 })), /não há plano esperando/);
  }
});

test("reabrir o app em cada etapa cai na mesma etapa, com a mesma instrução e o mesmo próximo passo", () => {
  const repo = new RepositorioMemoria(() => 5);
  const casos = [...ETAPAS.map((e) => EM[e]()), anda(EM.entregar(), { tipo: "marco-entregue" }), anda(EM.criticar(), ev.critica("A1", "A2")), anda(EM.construir(), { tipo: "parte", id: "P1", passou: false })];
  for (const [i, t] of casos.entries()) {
    const salvo = { ...t, id: `t${i}` };
    repo.salvar(salvo);
    const lido = repo.recuperar("p").find((x) => x.id === salvo.id) as TrabalhoSalvo;
    assert.equal(lido.etapa, t.etapa);
    assert.deepEqual(andamentoDe(lido), andamentoDe(t));
    assert.deepEqual(lido.plano, t.plano);
    assert.equal(instrucaoDaEtapa(lido), instrucaoDaEtapa(t));
    assert.equal(esperaCritico(lido), esperaCritico(t));
    assert.deepEqual(areasPara(lido), areasPara(t));
  }
});

test("crítico: sem achado e crítico que cai vão ao cartão; o que caiu fica dito", () => {
  assert.equal(esperaCritico(EM.criticar()), true);
  const limpo = EM.aprovar();
  assert.equal(limpo.etapa, "aprovar");
  assert.equal(limpo.plano?.critica?.semCritico, undefined);
  const caiu = anda(EM.criticar(), { tipo: "critico-falhou", motivo: "sem saldo no mês" });
  assert.equal(caiu.etapa, "aprovar");
  assert.equal(caiu.plano?.critica?.semCritico, "sem saldo no mês");
  assert.equal(anda(EM.criticar(), { tipo: "critico-falhou", motivo: " " }).plano?.critica?.semCritico, "sem motivo", "nunca fica calado");
});

test("crítica: a mesma versão não é criticada duas vezes, e o plano trocado antes dela é o que vale", () => {
  const t = anda(EM.criticar(), ev.critica("A1"));
  assert.equal(esperaCritico(t), false);
  assert.match(recusa(proximaEtapa(t, ev.critica("A2"))), /já chegou/);
  const trocado = anda(EM.criticar(), ev.plano(args({ resumo: "outro" })));
  assert.equal(trocado.etapa, "criticar");
  assert.equal(trocado.plano?.versao, 2);
  assert.equal(esperaCritico(trocado), true);
});

test("crítica: grave e importante sem resposta seguram a versão nova; menor não; resposta sem motivo ou a achado que não existe é recusada", () => {
  const t = segue(proximaEtapa(EM.criticar(), { tipo: "critica", achados: [achado("A1"), achado("A2", "importante"), achado("A3", "menor")] }));
  assert.match(recusa(proximaEtapa(t, ev.plano())), /A1, A2/);
  const r = proporPlano(t, args({ resumo: "" }), o);
  assert.match(r.texto, /resumo/);
  assert.match(r.texto, /responda A1, A2 com responder_revisao/, "tudo na mesma recusa");
  assert.equal(r.trabalho.etapa, "criticar");
  const erro = recusa(proximaEtapa(t, { tipo: "respostas", respostas: [{ id: "A9", decisao: "aceito", motivo: "ok" }, { id: "A1", decisao: "recusado", motivo: " " }] }));
  assert.match(erro, /não há achado A9 \(são A1, A2, A3\)/);
  assert.match(erro, /falta o motivo em A1/);
  const resp = anda(
    t,
    { tipo: "respostas", respostas: [{ id: "A1", decisao: "recusado", motivo: "já está no contrato" }] },
    { tipo: "respostas", respostas: [{ id: "A2", decisao: "aceito", motivo: "ok" }, { id: "A1", decisao: "aceito", motivo: "mudei de ideia" }] },
  );
  assert.deepEqual(resp.plano?.critica?.respostas.map((x) => [x.id, x.decisao]), [["A1", "aceito"], ["A2", "aceito"]]);
  assert.equal(anda(resp, ev.plano()).etapa, "aprovar");
});

test("pedir mudança volta a planejar, e o plano novo passa por outro crítico", () => {
  const t = anda(EM.aprovar(), { tipo: "pedir-mudanca" });
  assert.equal(t.etapa, "planejar");
  const novo = anda(t, ev.plano());
  assert.equal(novo.etapa, "criticar");
  assert.equal(novo.plano?.versao, 2);
  assert.equal(novo.plano?.critica, undefined, "a crítica da versão velha não vale para esta");
});

/** Um contrato com estes comportamentos, sem ids: é como o Chefe costuma mandar. */
const combina = (...faz: string[]) => args({ contrato: { itens: faz.map((comportamento) => ({ comportamento, prova: { tipo: "comando", comando: `npm test -- ${comportamento}` }, marco: 1 })), fora: [] } });
const propoe = (t: TrabalhoSalvo, a: Record<string, unknown>) => {
  const r = proporPlano(t, a, o);
  assert.ok(r.ok, r.texto);
  return r.trabalho;
};
const itens = (t: TrabalhoSalvo) => t.plano!.contrato.itens.map((i) => `${i.id} ${i.comportamento}`);

test("contrato do plano: rascunho que o usuário não viu some sem alarde; item do cartão que ele viu não some calado", () => {
  let t = anda(propoe(trabalho(), combina("entra", "sai", "lista", "exporta")), ev.critica("A1"), { tipo: "respostas", respostas: [{ id: "A1", decisao: "aceito", motivo: "menos" }] });
  t = propoe(t, combina("entra", "sai", "lista"));
  assert.equal(t.etapa, "aprovar");
  assert.deepEqual([t.plano?.contrato.versao, t.plano?.versao, t.plano?.contrato.fora], [2, 2, []]);

  t = anda(t, { tipo: "pedir-mudanca" });
  assert.match(instrucaoDaEtapa(t), /C1 entra; C2 sai; C3 lista/);
  t = JSON.parse(JSON.stringify(t)) as TrabalhoSalvo;
  t = propoe(t, combina("lista", "entra", "busca"));
  assert.deepEqual(itens(t), ["C3 lista", "C1 entra", "C4 busca"], "o id acompanha o item");
  assert.deepEqual([t.plano?.contrato.versao, t.plano?.versao], [3, 3]);
  assert.match(t.plano!.contrato.fora.join(), /sai/);
  // passa pelo crítico de novo: a versão seguinte ainda responde ao cartão que ele viu, não ao rascunho
  t = propoe(anda(t, ev.critica("A1"), { tipo: "respostas", respostas: [{ id: "A1", decisao: "aceito", motivo: "ok" }] }), combina("lista", "entra", "filtra"));
  assert.match(t.plano!.contrato.fora.join(), /sai/);
  assert.doesNotMatch(t.plano!.contrato.fora.join(), /busca/);
});

test("contrato do plano: o que já falhou no Extra não some quando o trabalho sobe para o Máximo", () => {
  const c = plano(combina("entra", "sai", "lista")).contrato;
  const contrato = { ...c, versao: 2, itens: c.itens.map((i) => (i.id === "C2" ? { ...i, situacao: "não concluído" as const, detalhe: "npm test falhou" } : i)) };
  assert.match(instrucaoDaEtapa(anda(trabalho({ contrato }), { tipo: "plano-recusado" })), /C2 sai \(falhou\)/);
  let t = propoe(trabalho({ contrato }), combina("entra", "lista", "busca"));
  assert.equal(t.plano?.contrato.versao, 3);
  const falhou = t.plano?.contrato.itens.find((i) => i.id === "C2");
  assert.equal(falhou?.situacao, "não concluído");
  t = anda(t, ev.critica());
  assert.equal(aprova(t).contrato?.itens.find((i) => i.id === "C2")?.situacao, "não concluído");
  // só sai depois que o usuário viu o cartão e pediu mudança, e o cartão novo conta
  t = propoe(anda(t, { tipo: "pedir-mudanca" }), combina("entra", "lista", "busca"));
  assert.ok(!itens(t).some((x) => x.startsWith("C2")));
  assert.match(t.plano!.contrato.fora.join(), /sai/);
});

test("correções: acabaram, segue com o grave aberto; uma cota a mais devolve a volta", () => {
  const t = EM.corrigir();
  const semMais = { ...t, contadores: { ...t.contadores, correcoes: 2 } };
  assert.equal(anda(semMais, { tipo: "corrigido", graveAberto: true }).etapa, "entregar");
  assert.equal(anda({ ...semMais, contadores: { ...semMais.contadores, cotas: 2 } }, { tipo: "corrigido", graveAberto: true }).etapa, "corrigir");
});

test("encerrar com coisa faltando é recusado, com o nome do que falta", () => {
  assert.match(recusa(proximaEtapa(EM.desenhar(), { tipo: "encerrou" })), /designer/);
  assert.match(recusa(proximaEtapa(anda(EM.construir(), { tipo: "parte", id: "P1", passou: true }), { tipo: "encerrou" })), /P2, P3/);
  assert.match(recusa(proximaEtapa(EM.corrigir(), { tipo: "encerrou" })), /ainda não foi conferida/);
});

test("terminar mais simples: fecha o marco atual, não corrige, não abre outro e ninguém novo é chamado", () => {
  const simples = (t: TrabalhoSalvo) => ({ ...t, simplificar: true });
  assert.equal(anda(simples(EM.desenhar()), { tipo: "encerrou" }).etapa, "conferir");
  const meio = simples(anda(EM.construir(), { tipo: "parte", id: "P1", passou: true }));
  assert.equal(anda(meio, { tipo: "encerrou" }).etapa, "conferir", "mesmo com parte faltando");
  assert.equal(anda(simples(EM.conferir()), { tipo: "conferido", aCorrigir: true }).etapa, "entregar");
  assert.equal(anda(simples(EM.corrigir()), { tipo: "encerrou" }).etapa, "entregar");
  assert.equal(anda(simples(EM.corrigir()), { tipo: "corrigido", graveAberto: true }).etapa, "entregar");
  assert.match(recusa(proximaEtapa(simples(EM.entregar()), { tipo: "marco-entregue" })), /mais simples/);
  assert.equal(podeDelegar(simples(EM.construir()), esp("implementador")).ok, false);
  for (const e of ETAPAS) assert.equal(antesDoOk(EM[e]()), ["entender", "planejar", "criticar", "aprovar"].includes(e), e);
});

test("desenho: entrega de quem não desenha é recusada, e quem falha duas vezes não prende o trabalho", () => {
  const t = EM.desenhar();
  assert.match(recusa(proximaEtapa(t, { tipo: "desenho", agente: "implementador", entregou: true })), /não está entre quem desenha/);
  assert.match(recusa(proximaEtapa(t, { tipo: "desenho", agente: "produto", entregou: true })), /não está entre/, "não foi marcado");
  const uma = anda(t, { tipo: "desenho", agente: "designer", entregou: false });
  assert.equal(uma.etapa, "desenhar");
  assert.equal(anda(uma, { tipo: "desenho", agente: "designer", entregou: false }).etapa, "construir");
});

test("quem deixou de atender depois do ok: não se espera o desenho dele, e o que ele não entregou neste marco é do Chefe", () => {
  const fora = (agente: string): EventoDoPlano => ({ tipo: "indisponivel", agente });
  assert.equal(anda(EM.desenhar(), fora("designer")).etapa, "construir");
  assert.match(recusa(proximaEtapa(EM.desenhar(), fora("implementador"))), /não tem o que entregar agora/);
  const t = anda(EM.construir(), { tipo: "parte", id: "P1", passou: true }, fora("api"));
  assert.deepEqual([t.etapa, t.plano!.partes.map((p) => p.autor)], ["construir", ["implementador", "chefe", "chefe", "chefe"]]);
  assert.match(instrucaoDaEtapa(t), /P2 [^\n]*quem: você/);
  assert.match(recusa(proximaEtapa(t, fora("implementador"))), /não tem o que entregar agora/, "o que ele já entregou continua dele");
});

test("partes: de outro marco ou que não existe é recusada; entregue de novo não conta duas; a que volta a falhar deixa de estar pronta", () => {
  const t = EM.construir();
  assert.match(recusa(proximaEtapa(t, { tipo: "parte", id: "P4", passou: true })), /marco 2, e este é o marco 1/);
  assert.match(recusa(proximaEtapa(t, { tipo: "parte", id: "P9", passou: true })), /não há parte P9/);
  const duas = anda(t, { tipo: "parte", id: "P1", passou: true }, { tipo: "parte", id: "P1", passou: true });
  assert.deepEqual(andamentoDe(duas).prontas, ["P1"]);
  assert.deepEqual(andamentoDe(anda(duas, { tipo: "parte", id: "P1", passou: false })).prontas, []);
});

test("parte que falha: correção, uma vez no modelo pesado, e depois é do Chefe", () => {
  let t = EM.construir();
  const p1 = t.plano!.partes[0];
  const vistos = [quemFaz(t, p1)];
  for (let i = 0; i < 4; i++) vistos.push(quemFaz((t = anda(t, { tipo: "parte", id: "P1", passou: false })), p1));
  assert.deepEqual(vistos.map((v) => `${v.agente}:${v.tentativa}`), ["implementador:primeira", "implementador:correcao", "implementador:reforco", "chefe:chefe-assume", "chefe:chefe-assume"]);
  assert.match(instrucaoDaEtapa(t), /P1 .*quem: você.*falhou três vezes/);
});

// ---------------------------------------------------------------- ler e validar

const erros = (a: Record<string, unknown>, time = TIME) => validarPlano(lerPlano(a), time).faltou.join("\n");

test("o plano que a ferramenta descreve é o que o leitor aceita", () => {
  assert.equal(erros(args()), "");
  assert.deepEqual(validarPlano(lerPlano(args()), TIME).semMotivo, []);
  const props = (TOOL_PROPOR_PLANO.parameters as unknown as { properties: Record<string, unknown> }).properties;
  assert.deepEqual(Object.keys(props).sort(), Object.keys(args()).sort());
  const itens = (props.partes as { items: { properties: object } }).items.properties;
  assert.deepEqual(Object.keys(itens).sort(), [...Object.keys(parte("P1")), "interface"].sort());
});

test("lista tudo o que falta de uma vez, com os nomes", () => {
  const e = erros({
    contrato: { itens: [{ comportamento: "a", prova: { tipo: "comando" } }, { prova: { tipo: "tela", passos: "abra" } }] },
    marcos: [{ n: 1, titulo: "um" }, { n: 3, titulo: "três", funciona: "x" }],
    partes: [
      parte("P1", { autor: "ninguem", teste: "" }),
      parte("P2", { depende: ["P1", "P8"], arquivos: [] }),
      parte("P3", { autor: "implementador", arquivos: ["db/**", "../fora.ts"], marco: 7 }),
      parte("P3", { autor: "explorador" }),
    ],
    equipe: [nota("implementador"), nota("fantasma", true), { id: "designer", serve: true, motivo: "tem tela" }, nota("api"), nota("api")],
  });
  for (const re of [
    /^resumo$/m, /contrato: itens: de 3 a 10 \(vieram 2\)/, /contrato: item 1: prova\.comando/, /contrato: item 2: comportamento/,
    /marcos: numere em ordem.*1, 3/, /marco 1: falta funciona/, /marco 3: nenhuma parte/,
    /P1: falta teste/, /P1: o autor "ninguem" não está instalado \(use chefe, .*implementador/, /P1: falta interface, porque P2 depende dela/,
    /P2: falta arquivos/, /P2: depende de P8, que não existe/,
    /P3: `db\/\*\*` está fora das áreas de Implementador/, /P3: `\.\.\/fora\.ts` sai da pasta/, /P3: o marco 7 não existe/, /P3: duas partes com o mesmo id/, /P3: Explorador só lê/,
    /equipe: implementador é autor de P3/, /equipe: "fantasma" não está instalado/, /falta a tarefa de designer/, /api aparece duas vezes/,
  ]) assert.match(e, re);
});

test("contrato do plano: 2 e 11 itens são recusados, 3 e 10 valem", () => {
  const itens = (n: number) => Array.from({ length: n }, (_, i) => ({ comportamento: `faz ${i}`, prova: { tipo: "manual", como: "olhe" }, marco: 1 }));
  for (const n of [2, 11]) assert.match(erros(args({ contrato: { itens: itens(n) } })), new RegExp(`contrato: .*${n}`));
  for (const n of [3, 10]) assert.equal(erros(args({ contrato: { itens: itens(n) } })), "", String(n));
});

test("contrato do plano: com dois marcos, cada item diz o dele; com um só, não precisa", () => {
  const itens = (...marcos: unknown[]) => marcos.map((marco, i) => ({ comportamento: `faz ${i}`, prova: { tipo: "manual", como: "olhe" }, ...(marco ? { marco } : {}) }));
  assert.match(erros(args({ contrato: { itens: itens(1, undefined, 2) } })), /em que marco funciona cada item \(falta em “faz 1”\)/);
  assert.match(erros(args({ contrato: { itens: itens(1, 2, 3) } })), /“faz 2” é do marco 3, que não existe/);
  assert.equal(erros(args({ contrato: { itens: itens(undefined, undefined, undefined) }, marcos: [{ n: 1, titulo: "t", funciona: "f" }], partes: [parte("P1")], equipe: TIME.map((e) => nota(e.id)) })), "");
});

test("pedido a um especialista: a parte pelo id, a única que falta, dependência, marco seguinte e quem só ajuda", () => {
  const t = EM.construir();
  const pede = (x: TrabalhoSalvo, id: string, tarefa: string) => pedidoDeParte(x, esp(id), tarefa);
  const erro = (x: TrabalhoSalvo, id: string, tarefa: string) => {
    const r = pede(x, id, tarefa);
    return "erro" in r ? r.erro : assert.fail(`aceitou ${tarefa}`);
  };
  const p1 = pede(t, "implementador", "faça o cadastro");
  assert.ok(!("erro" in p1));
  assert.deepEqual([p1.partes.map((p) => p.id), p1.gravaEm, p1.reforco], [["P1"], ["src/p1/**"], false]);
  assert.match(erro(t, "api", "P2: a rota"), /P2 depende de P1/);
  // duas partes do mesmo autor: sem o id não dá para saber qual
  const dobro = aprova(anda(trabalho(), ev.plano(args({ partes: [parte("P1", { autor: "implementador" }), parte("P2", { autor: "implementador" }), parte("P3", { autor: "api" }), parte("P4", { marco: 2, autor: "implementador" })] })), ev.critica()));
  assert.match(erro(dobro, "implementador", "faça"), /id da parte: P1 ou P2/);
  assert.match(erro(dobro, "implementador", "P4: a busca"), /P4 é do marco 2/);
  const falhou = (n: number) => anda(t, ...Array.from({ length: n }, (): EventoDoPlano => ({ tipo: "parte", id: "P1", passou: false })));
  const reforco = pede(falhou(2), "implementador", "P1");
  assert.ok(!("erro" in reforco) && reforco.reforco);
  assert.match(erro(falhou(3), "implementador", "P1"), /faça você mesmo/);
  // já entregou o dele: ajuda, sem sair das áreas do plano
  const ajuda = pede(anda(t, { tipo: "parte", id: "P1", passou: true }), "implementador", "ajuste");
  assert.ok(!("erro" in ajuda));
  assert.deepEqual([ajuda.partes, ajuda.gravaEm], [[], ["src/p1/**"]]);
  // só tem parte no marco seguinte: ajudar agora seria gravar nela antes da hora
  const futuro = aprova(anda(trabalho(), ev.plano(args({ partes: [parte("P1", { arquivos: ["lib/**"] }), parte("P4", { marco: 2, autor: "api" })] })), ev.critica()), ["api"]);
  assert.match(erro(futuro, "api", "faça já"), /P4, do marco 2, e este é o marco 1/);
});

test("marcos: nenhum e quatro são recusados", () => {
  const marcos = (n: number) => Array.from({ length: n }, (_, i) => ({ n: i + 1, titulo: "t", funciona: "f" }));
  assert.match(erros(args({ marcos: [], partes: [parte("P1")] })), /marcos: de 1 a 3 \(vieram 0\)/);
  assert.match(erros(args({ marcos: marcos(4), partes: [1, 2, 3, 4].map((m) => parte(`P${m}`, { marco: m })) })), /marcos: de 1 a 3 \(vieram 4\)/);
  assert.match(erros(args({ partes: [] })), /partes: pelo menos uma/);
});

test("dependência: em círculo, dela mesma e de um marco que ainda não veio", () => {
  const liga = (id: string, depende: string[], marco = 1) => parte(id, { depende, marco, interface: "i" });
  assert.match(erros(args({ partes: [liga("P1", ["P3"]), liga("P2", ["P1"]), liga("P3", ["P2"]), parte("P4", { marco: 2 })] })), /círculo: P1 → P3 → P2 → P1/);
  const dois = erros(args({ partes: [liga("P1", ["P2"]), liga("P2", ["P1"]), liga("P3", ["P4"], 2), liga("P4", ["P3"], 2)] }));
  assert.equal(dois.match(/círculo/g)?.length, 2, dois);
  const mesma = erros(args({ partes: [liga("P1", ["P1"]), parte("P4", { marco: 2 })] }));
  assert.match(mesma, /P1: depende dela mesma/);
  assert.doesNotMatch(mesma, /círculo/);
  assert.match(erros(args({ partes: [liga("P1", ["P2"]), liga("P2", [], 2)] })), /P1: é do marco 1 e depende de P2, que só vem no marco 2/);
  assert.equal(erros(args({ partes: [liga("P1", []), liga("P2", ["P1"]), liga("P3", ["P1", "P2"]), liga("P4", ["P3", "P1"], 2)] })), "", "losango não é ciclo");
});

test("área do autor: nem mais larga do que a dele, nem com caminho disfarçado", () => {
  const e = (a: string) => erros(args({ partes: [parte("P1", { autor: "implementador", arquivos: [a] }), parte("P2", { autor: "api" }), parte("P4", { marco: 2 })] }));
  for (const boa of ["src/**", "src/a.ts", "./src/a/", "src\\a\\**", "test/*.ts", "src/api"]) assert.equal(e(boa), "", boa);
  for (const ruim of ["**", "./", ".", "s*", "src", "src/../db/a.ts", "/src/a.ts", "C:\\src\\a.ts", "package.json"]) assert.notEqual(e(ruim), "", ruim);
});

test("indisponível: não pode ser autor nem servir, e o Chefe não precisa explicar por quê", () => {
  const time = com("api", { indisponivel: "falta a chave" });
  const e = erros(args(), time);
  assert.match(e, /P2: API está indisponível: falta a chave/);
  assert.match(e, /equipe: api está indisponível/);
  const sem = args({ partes: [parte("P1"), parte("P4", { marco: 2 })], equipe: TIME.filter((x) => x.id !== "api").map((x) => nota(x.id)) });
  assert.deepEqual(validarPlano(lerPlano(sem), time), { faltou: [], semMotivo: [] });
  const api = completarEquipe(lerPlano(sem), time).find((x) => x.id === "api")!;
  assert.equal(api.marcado, false);
  assert.equal(api.semMotivo, undefined, "não foi o Chefe que deixou de explicar");
});

test("argumentos sem forma nenhuma não quebram o leitor", () => {
  for (const a of [{}, { resumo: 3, contrato: "x", marcos: {}, partes: "P1", equipe: 1 }, { contrato: null, marcos: [null, 1], partes: [null, "x", []], equipe: [null, { id: 4 }] }, { contrato: { itens: [null, { prova: 1 }, 2] } }]) assert.ok(erros(a as Record<string, unknown>).length > 20);
});

// ---------------------------------------------------------------- equipe

test("motivo que falta: pede uma vez, com os nomes; na segunda o app completa e marca", () => {
  const equipe = [nota("implementador", true), nota("api", true), { id: "designer", serve: true, tarefa: "telas", motivo: "" }, nota("produto")];
  const r1 = proporPlano(trabalho(), args({ equipe }), o);
  assert.equal(r1.ok, false);
  assert.match(r1.texto, /falta o motivo de revisor-codigo, designer, explorador, hardware/);
  assert.equal(r1.trabalho.etapa, "planejar");
  const reaberto = JSON.parse(JSON.stringify(r1.trabalho)) as TrabalhoSalvo;
  const comOutroErro = proporPlano(reaberto, args({ equipe, resumo: "" }), o);
  assert.equal(comOutroErro.ok, false);
  assert.doesNotMatch(comOutroErro.texto, /motivo de/, "não pede de novo o que o app vai completar");
  const r2 = proporPlano(reaberto, args({ equipe }), o);
  assert.ok(r2.ok, r2.texto);
  assert.equal(r2.trabalho.etapa, "criticar");
  const e = r2.trabalho.plano!.equipe;
  assert.deepEqual(e.map((x) => x.id), ["explorador", "implementador", "api", "revisor-codigo", "designer", "produto", "hardware"], "todos, na ordem do grupo");
  assert.deepEqual(e.filter((x) => x.semMotivo).map((x) => x.id), ["explorador", "revisor-codigo", "designer", "hardware"]);
  for (const x of e.filter((y) => y.semMotivo)) assert.deepEqual([x.serve, x.marcado, x.motivo], [false, false, "o Chefe não explicou"]);
  assert.deepEqual(e.filter((x) => x.marcado).map((x) => x.id), ["implementador", "api"]);
  assert.deepEqual(r2.trabalho.plano!.contrato.equipe.map((x) => x.agente), ["implementador", "api"]);
});

test("erro de outro tipo primeiro não gasta a vez de pedir os motivos", () => {
  const r1 = proporPlano(trabalho(), args({ resumo: "" }), o);
  assert.equal(r1.ok, false);
  assert.match(proporPlano(r1.trabalho, args({ equipe: [nota("implementador", true), nota("api", true)] }), o).texto, /falta o motivo de/);
});

test("autor que o Chefe esqueceu de explicar continua no plano, com o aviso", () => {
  const e = completarEquipe(lerPlano(args({ equipe: [] })), TIME).find((x) => x.id === "implementador")!;
  assert.deepEqual([e.serve, e.marcado, e.semMotivo, e.tarefa], [true, true, true, "parte P1"]);
});

test("propor plano fora de hora é recusado e não muda o trabalho", () => {
  for (const etapa of ["aprovar", "construir", "entregar"] as const) {
    const t = EM[etapa]();
    const r = proporPlano(t, args(), o);
    assert.equal(r.ok, false);
    assert.equal(r.trabalho, t);
    assert.match(r.texto, /^erro: .*não cabe/);
  }
});

// ---------------------------------------------------------------- aprovação

test("aprovar: contrato, marcados e recado ficam no trabalho; a segunda vez é recusada", () => {
  const antes = EM.aprovar();
  const copia = JSON.stringify(antes);
  const t = aprova(antes, ["implementador", "api", "api"], " capricha ");
  assert.equal(JSON.stringify(antes), copia);
  assert.equal(t.etapa, "construir");
  assert.deepEqual(t.plano?.aprovacao, { em: 99, marcados: ["implementador", "api"], nota: "capricha" });
  assert.equal(t.contrato?.itens.length, 3);
  assert.match(instrucaoDaEtapa(t), /capricha/);
  assert.match(recusa(aplicarAprovacao(t, ["api"], undefined, { especialistas: TIME, agora: 1 })), /não há plano esperando/);
});

test("aprovar: autor desmarcado passa a parte ao Chefe, e deixa de poder ser chamado", () => {
  const t = aprova(EM.aprovar(), ["implementador"]);
  assert.deepEqual(t.plano?.partes.map((p) => p.autor), ["implementador", "chefe", "chefe", "chefe"]);
  assert.deepEqual(t.contrato?.equipe.map((e) => e.agente), ["implementador"]);
  assert.equal(podeDelegar(t, esp("api")).ok, false);
  assert.equal(podeDelegar(t, esp("implementador")).ok, true);
  assert.deepEqual(aprova(EM.aprovar(), []).plano?.partes.map((p) => p.autor), ["chefe", "chefe", "chefe", "chefe"], "ninguém marcado: o Chefe faz tudo");
});

test("aprovar: quem foi marcado sem tarefa ganha uma, e entra na instrução", () => {
  const t = aprova(EM.aprovar(), ["implementador", "api", "revisor-codigo"]);
  assert.equal(t.plano?.equipe.find((e) => e.id === "revisor-codigo")?.tarefa, "ajude no que couber à sua área");
  assert.match(instrucaoDaEtapa(t), /revisor-codigo: ajude no que couber/);
  assert.equal(podeDelegar(t, esp("revisor-codigo")).ok, true);
});

test("aprovar: id que não existe, indisponível ou desinstalado desde então é recusado, e nada muda", () => {
  const t = EM.aprovar();
  const tenta = (m: string[], time = TIME) => recusa(aplicarAprovacao(t, m, undefined, { especialistas: time, agora: 1 }));
  assert.match(tenta(["implementador", "fantasma"]), /fantasma/);
  assert.match(tenta(["chefe"]), /chefe/);
  assert.match(tenta(["api"], com("api", { indisponivel: "falta a chave" })), /API está indisponível: falta a chave/);
  assert.match(tenta(["api"], TIME.filter((e) => e.id !== "api")), /api não está mais instalado/);
  assert.equal(t.etapa, "aprovar");
});

test("desenhar só com quem planeja marcado; autor de parte trabalha na parte, e não duas vezes", () => {
  assert.equal(EM.construir().etapa, "construir");
  assert.equal(EM.desenhar().etapa, "desenhar");
  const a = args({ partes: [parte("P1", { autor: "designer", arquivos: ["artefatos/**"], interface: "telas" }), parte("P2", { depende: ["P1"] }), parte("P4", { marco: 2 })], equipe: TIME.map((e) => nota(e.id, e.id === "designer")) });
  assert.equal(aprova(anda(trabalho(), ev.plano(a), ev.critica()), ["designer"]).etapa, "construir");
});

// ---------------------------------------------------------------- o que cada etapa deixa fazer

test("antes do ok nada é gravado fora das pastas de plano, por ninguém nem por bash", () => {
  for (const etapa of ["entender", "planejar", "criticar", "aprovar"] as const) {
    const t = EM[etapa]();
    for (const quem of ["chefe", "produto", "designer", "implementador"]) {
      for (const c of ["src/a.ts", "package.json", "plano/../src/a.ts", "C:/x/src/a.ts", "planos/a.md", "hw/a.md"]) assert.equal(podeGravar(t, c, quem).ok, false, `${etapa} ${quem} ${c}`);
    }
    assert.equal(podeGravar(t, "plano/produto.md").ok, etapa === "planejar" || etapa === "criticar", etapa);
    for (const c of ["npm test", "echo x > src/a.ts", "sed -i s/a/b/ src/a.ts", "rm src/a.ts", "node x.js", "git checkout ."]) assert.equal(podeRodar(t, c).ok, false, `${etapa} ${c}`);
    assert.equal(podeRodar(t, "git log --oneline | head -5").ok, true);
    for (const id of ["implementador", "api", "revisor-codigo", "hardware"]) assert.equal(podeDelegar(t, esp(id)).ok, false, `${etapa} ${id}`);
  }
  assert.equal(podeRodar(EM.construir(), "npm test").ok, true);
});

test("entender: quatro leitores e o produto, que anota só em plano/", () => {
  let t = trabalho();
  for (let i = 0; i < 4; i++) {
    assert.equal(podeDelegar(t, esp("explorador")).ok, true);
    t = anda(t, { tipo: "leitor" });
  }
  const p = podeDelegar(t, esp("explorador"));
  assert.ok(!p.ok);
  assert.match(p.motivo, /4 leitores/);
  assert.equal(podeDelegar(t, esp("produto")).ok, true);
  assert.equal(podeGravar(t, "plano/produto.md", "produto").ok, true);
  assert.equal(podeDelegar(t, { ...esp("produto"), escrita: ["plano/**", "src/**"] }).ok, false, "produto do usuário que grava código");
  assert.equal(podeDelegar(t, esp("designer")).ok, false);
  assert.equal(podeDelegar(EM.planejar(), esp("designer")).ok, true);
});

test("depois do ok: só marcados, e cada um nas áreas das partes dele", () => {
  const d = EM.desenhar();
  assert.equal(podeDelegar(d, esp("designer")).ok, true);
  assert.equal(podeDelegar(d, esp("implementador")).ok, false, "marcado, mas ainda é hora de desenhar");
  assert.equal(podeDelegar(d, esp("produto")).ok, false, "não foi marcado");
  assert.equal(podeGravar(d, "src/p1/a.ts").ok, false);

  const t = EM.construir();
  assert.equal(podeGravar(t, "src/p1/a.ts", "implementador").ok, true);
  assert.equal(podeGravar(t, "src/p2/a.ts", "implementador").ok, false);
  assert.equal(podeGravar(t, "src/p2/a.ts").ok, true, "o Chefe junta as partes");
  assert.equal(podeGravar(t, "plano/notas.md").ok, true);
  const fora = podeGravar(t, "src/p4/a.ts");
  assert.ok(!fora.ok, "o marco 2 ainda não abriu");
  assert.match(fora.motivo, /P4, do marco 2, que ainda não abriu/);
  // arquivo que o plano esqueceu: só quem junta as partes grava, e o recibo conta
  assert.equal(podeGravar(t, "package.json").ok, true);
  const deOutro = podeGravar(t, "package.json", "implementador");
  assert.ok(!deOutro.ok);
  assert.match(deOutro.motivo, /não está no plano aprovado/);
  assert.equal(podeGravar(t, "../fora.ts").ok, false);
  assert.deepEqual(foraDoPlano(t, ["src/p1/a.ts", "plano/x.md", "package.json"]), ["package.json"]);
  assert.deepEqual(foraDoPlano(EM.aprovar(), ["package.json"]), [], "sem ok não há plano para sair dele");
  assert.equal(podeGravar(anda(EM.entregar(), { tipo: "marco-entregue" }), "src/p4/a.ts").ok, true);
  assert.equal(podeDelegar(t, esp("explorador")).ok, false, "nem leitor, se o usuário não marcou");
  for (const e of ["conferir", "entregar"] as const) {
    assert.equal(podeGravar(EM[e](), "src/p1/a.ts").ok, false, e);
    assert.equal(podeDelegar(EM[e](), esp("implementador")).ok, false, e);
  }
  assert.equal(podeGravar(EM.corrigir(), "src/p1/a.ts", "implementador").ok, true);
});

test("indisponível não é chamado, mesmo marcado antes", () => {
  assert.equal(podeDelegar(EM.construir(), { ...esp("api"), indisponivel: "falta a chave" }).ok, false);
});

test("pasta escrita sem barra vale para o que está dentro dela", () => {
  const t = aprova(anda(trabalho(), ev.plano(args({ partes: [parte("P1", { arquivos: ["src/api", "Dockerfile"] }), parte("P2", { autor: "implementador" }), parte("P3", { autor: "api" }), parte("P4", { marco: 2 })] })), ev.critica()), []);
  for (const c of ["src/api/a.ts", "src/api", "Dockerfile"]) assert.equal(podeGravar(t, c).ok, true, c);
  assert.equal(podeGravar(t, "src/apis.ts", "api").ok, false);
});

test("etapa fazer (outros níveis): nada é barrado aqui", () => {
  const t = trabalho({ etapa: "fazer", nivel: "alto" });
  assert.equal(podeGravar(t, "src/a.ts").ok && podeRodar(t, "npm i").ok && podeDelegar(t, esp("api")).ok, true);
  assert.equal(instrucaoDaEtapa(t), "");
});

test("mudou fora das pastas de plano: o cartão não abre, o Chefe só pode desfazer aquilo, e não paga outro crítico", () => {
  const patch = [
    "diff --git a/plano/p.md b/plano/p.md\nnew file mode 100644\n--- /dev/null\n+++ b/plano/p.md\n@@ -0,0 +1 @@\n+x",
    "diff --git a/src/novo.ts b/src/novo.ts\nnew file mode 100644\n--- /dev/null\n+++ b/src/novo.ts\n@@ -0,0 +1 @@\n+x",
    "diff --git a/src/velho.ts b/src/velho.ts\n--- a/src/velho.ts\n+++ b/src/velho.ts\n@@ -1 +1 @@\n-a\n+b",
    "diff --git a/src/sumiu.ts b/src/sumiu.ts\ndeleted file mode 100644\n--- a/src/sumiu.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-a",
    "diff --git a/plano/a.png b/img/a.png\nsimilarity index 100%\nrename from plano/a.png\nrename to img/a.png",
    "",
  ].join("\n");
  const mudou = mudouForaDoPlano(patch)!;
  assert.deepEqual(mudou, { criados: ["src/novo.ts", "img/a.png"], mudados: ["src/velho.ts", "src/sumiu.ts"] });
  assert.equal(mudouForaDoPlano(patch.split("diff --git a/src")[0]), undefined);
  assert.equal(mudouForaDoPlano(""), undefined);

  const t = anda(EM.aprovar(), { tipo: "mudou-fora", mudou });
  assert.equal(t.etapa, "planejar");
  assert.match(instrucaoDaEtapa(t), /src\/novo\.ts[^]*src\/velho\.ts[^]*pergunte a ele/);
  assert.equal(podeGravar(t, "src/velho.ts").ok, true);
  assert.equal(podeGravar(t, "src/outro.ts").ok, false);
  assert.equal(podeGravar(t, "src/velho.ts", "produto").ok, false);
  for (const c of ["rm src/novo.ts", "rm -f './src/novo.ts'"]) assert.equal(podeRodar(t, c).ok, true, c);
  for (const c of ["rm src/velho.ts", "rm src/novo.ts src/outro.ts", "rm src/novo.ts; rm -rf src", "rm -rf src/novo.ts", "rm src/*", "git checkout -- src/velho.ts"]) assert.equal(podeRodar(t, c).ok, false, c);
  const comTruque = anda(EM.aprovar(), { tipo: "mudou-fora", mudou: { criados: ["$(touch x)"], mudados: [] } });
  assert.equal(podeRodar(comTruque, 'rm "$(touch x)"').ok, false);

  const de = anda(t, ev.plano());
  assert.equal(de.etapa, "aprovar");
  assert.equal(podeRodar({ ...de, etapa: "planejar" }, "rm src/novo.ts").ok, false, "a licença acaba com o plano novo");
  assert.equal(anda(EM.criticar(), { tipo: "mudou-fora", mudou }, ev.plano()).etapa, "criticar", "sem crítica ainda, o crítico lê");
});

// ---------------------------------------------------------------- ondas

const ids = (ondas: { id: string }[][]) => ondas.map((x) => x.map((p) => p.id));

test("ondas: respeitam dependência, marco e arquivo em comum", () => {
  const { partes } = lerPlano(args());
  assert.deepEqual(ids(ondasDePartes({ partes }, 1)), [["P1", "P3"], ["P2"]]);
  assert.deepEqual(ids(ondasDePartes({ partes }, 2)), [["P4"]]);
  assert.deepEqual(ids(ondasDePartes({ partes }, 1, ["P1"])), [["P2", "P3"]]);
  assert.deepEqual(ids(ondasDePartes({ partes }, 1, ["P1", "P2", "P3"])), []);
});

test("ondas: duas partes com arquivo em comum nunca vão juntas", () => {
  const casos: [string[], string[]][] = [
    [["src/a.ts"], ["src/a.ts"]],
    [["src/**"], ["src/ui/x.ts"]],
    [["src/api"], ["src/api/x.ts"]],
    [["src/App.ts"], ["src/app.ts"]],
    [["src\\a.ts"], ["./src/a.ts"]],
    [["a/**", "package.json"], ["b/**", "package.json"]],
    [["**/*.css"], ["src/x.css"]],
  ];
  for (const [x, y] of casos) {
    const { partes } = lerPlano({ partes: [parte("P1", { arquivos: x }), parte("P2", { arquivos: y }), parte("P3", { arquivos: ["docs/**"] })] });
    const ondas = ids(ondasDePartes({ partes }, 1));
    assert.ok(ondas.every((l) => !(l.includes("P1") && l.includes("P2"))), JSON.stringify([x, y, ondas]));
    assert.deepEqual(ondas.flat().sort(), ["P1", "P2", "P3"], "ninguém some");
  }
});

test("ondas: cem planos sorteados com semente fixa; dependência antes, sem cruzar, cada parte uma vez", () => {
  let s = 7;
  const sorteio = (n: number) => (s = (s * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 100; k++) {
    const partes = Array.from({ length: 2 + sorteio(9) }, (_, i) => parte(`P${i + 1}`, { arquivos: [`src/${"abcd"[sorteio(4)]}/**`], depende: Array.from({ length: sorteio(3) }, () => `P${1 + sorteio(i + 1)}`).filter((d) => d !== `P${i + 1}`) }));
    const lidas = lerPlano({ partes }).partes;
    const ondas = ondasDePartes({ partes: lidas }, 1);
    const ordem = ids(ondas).flat();
    assert.deepEqual([...ordem].sort(), lidas.map((p) => p.id).sort());
    ondas.forEach((onda, i) => {
      const antes = ids(ondas.slice(0, i)).flat();
      for (const p of onda) assert.ok(p.depende.every((d) => antes.includes(d)), JSON.stringify(partes));
      assert.equal(new Set(onda.map((p) => p.arquivos[0])).size, onda.length);
    });
  }
});

test("ondas: plano salvo com ciclo não prende o app", () => {
  const { partes } = lerPlano({ partes: [parte("P1", { depende: ["P2"] }), parte("P2", { depende: ["P1"] })] });
  assert.deepEqual(ids(ondasDePartes({ partes }, 1)).flat().sort(), ["P1", "P2"]);
});

// ---------------------------------------------------------------- estimativa e texto

test("estimativa: é uma faixa, cresce com as partes e não some quando falta o preço", () => {
  const p = plano();
  const { usdDe, usdAte } = p.estimativa;
  assert.ok(usdDe > 0 && usdAte > usdDe);
  const menor = estimarPlano({ ...p, partes: p.partes.slice(0, 2) }, custo);
  assert.ok(menor.usdDe < usdDe && menor.usdAte < usdAte);
  const semPreco = estimarPlano(p, () => undefined);
  assert.ok(semPreco.usdDe > usdDe, "sem preço, erra para mais");
  const comDesigner = estimarPlano({ ...p, equipe: p.equipe.map((e) => (e.id === "designer" ? { ...e, marcado: true } : e)) }, custo);
  assert.ok(comDesigner.usdDe > usdDe);
});

test("instrução: toda etapa do Máximo tem uma, começa com a marca do app e traz o que falta", () => {
  for (const e of ETAPAS) assert.ok(instrucaoDaEtapa(EM[e]()).startsWith(`[Armes, etapa: ${e}]\n`), e);
  const t = instrucaoDaEtapa(anda(EM.construir(), { tipo: "parte", id: "P1", passou: true }));
  assert.match(t, /Marco 1 de 2: cadastro/);
  assert.doesNotMatch(t, /- P1 /, "a pronta não aparece");
  assert.match(t, /Onda 1:\n- P2 .*quem: api.*grava em: src\/p2\/\*\*.*teste: npm test -- P2/);
  assert.match(instrucaoDaEtapa(anda(EM.criticar(), ev.critica("A1"))), /A1 \(grave\): problema A1[^]*Responda A1 com `responder_revisao`/);
  assert.match(instrucaoDaEtapa(EM.entregar()), /próximo marco/);
  assert.doesNotMatch(instrucaoDaEtapa({ ...EM.entregar(), simplificar: true }), /próximo marco/);
});
