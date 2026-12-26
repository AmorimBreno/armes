/**
 * Trabalho salvo, relógio, limites e ações (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T1.7), e as colunas novas do registro.
 * Só banco e contas: nenhum modelo, nenhuma espera.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { TABELA_NIVEIS } from "../src/conversa/niveis.js";
import { RegistroConversa } from "../src/conversa/registro.js";
import { novoCtx, type CartaoConversa, type EstadoTrabalho, type LimiteBatido, type MsgCtx, type Nivel, type TrabalhoSalvo } from "../src/conversa/tipos.js";
import { acoesPossiveis, comCotas, doSalvo, limiteBatido, limitesBatidos, paraSalvar, Relogio, RepositorioMemoria, RepositorioSqlite } from "../src/conversa/trabalho.js";

type Mudanca = Partial<Omit<TrabalhoSalvo, "contadores" | "ctx">> & { contadores?: Partial<TrabalhoSalvo["contadores"]>; ctx?: Partial<TrabalhoSalvo["ctx"]> };

let n = 0;
function trabalho(o: Mudanca = {}): TrabalhoSalvo {
  const id = o.id ?? `t${++n}`;
  return {
    projeto: "p",
    versao: 1,
    mensagens: ["m1"],
    raiz: "p-m1",
    nivel: "medio",
    soNesta: false,
    estado: "rodando",
    etapa: "fazer",
    revisoes: [],
    criado: 1000,
    atualizado: 1000,
    ...o,
    id,
    contadores: { turnos: 0, delegacoes: 0, correcoes: 0, tempoAtivoMs: 0, custoUsd: 0, cotas: 1, ...o.contadores },
    ctx: { ...paraSalvar(novoCtx("m1", "p-m1", "faça x")), ...o.ctx },
  };
}

const cartao = (kind: CartaoConversa["kind"], qual?: LimiteBatido): CartaoConversa => ({ id: "c1", q: "?", opts: [], kind, texto: "", ...(qual ? { limite: { qual, uso: "" } } : {}) });
const acoes = (t: TrabalhoSalvo, o?: Parameters<typeof acoesPossiveis>[1]) => acoesPossiveis(t, o).map((b) => b.acao);
const ids = (ts: TrabalhoSalvo[]) => ts.map((t) => t.id);

// ---------------------------------------------------------------- contexto

test("contexto: vai para o JSON e volta igual, com Map, Set e os testes de antes", () => {
  const t = trabalho({ contadores: { delegacoes: 2 }, ctx: { testesDeAntes: [{ comando: "npm test", situacao: "falhou", assinatura: ["a.test"] }] } });
  const ctx: MsgCtx = {
    ...novoCtx("m1", "p-m1", "faça x"),
    delegacoes: 2,
    trabalho: t,
    porTarefa: new Map([["explorador:ler", 2]]),
    devolucoes: new Map([["portão", 1]]),
    recusados: new Set(["npm test"]),
    chamadosComArroba: new Map([["seguranca", 1]]),
    negados: new Set(["npm install"]),
    dominios: new Set(["exemplo.com"]),
    avisos: ["terminou o servidor"],
    escreveu: true,
    revisado: true,
    houveRevisao: true,
    revisaoParcial: true,
    semRevisao: "limite do mês",
    ficouSemRevisao: true,
    faltouDelegacao: true,
  };
  t.ctx = paraSalvar(ctx);
  assert.equal(t.ctx.testesDeAntes?.[0]?.comando, "npm test", "regravar o contexto perdia os testes de antes");
  const salvo = JSON.parse(JSON.stringify(t.ctx));
  assert.deepEqual(salvo, t.ctx);
  assert.deepEqual(doSalvo(salvo, { id: "m1", raiz: "p-m1", trabalho: t }), ctx);
});

test("contexto: o que é só desta execução não volta, e a cópia não divide nada com o salvo", () => {
  const ctx: MsgCtx = { ...novoCtx("m1", "p-m1", "faça x"), conferido: "diff", pendencias: ["falta"], reservaMes: "r1", reservaRevisao: "r2", tempoEsgotado: () => true, avisos: ["a"] };
  const c = paraSalvar(ctx);
  const volta = doSalvo(c, { id: "m2", raiz: "p-m2" });
  assert.deepEqual([volta.id, volta.raiz, volta.pedido, volta.delegacoes], ["m2", "p-m2", "faça x", 0]);
  assert.deepEqual([volta.conferido, volta.pendencias, volta.reservaMes, volta.reservaRevisao, volta.tempoEsgotado], [undefined, [], undefined, undefined, undefined]);
  volta.avisos!.push("b");
  volta.recusados.add("x");
  assert.deepEqual([c.avisos, c.recusados, ctx.avisos], [["a"], [], ["a"]]);
});

// ---------------------------------------------------------------- banco

for (const [nome, criar] of [
  ["sqlite", (agora?: () => number) => new RepositorioSqlite(new DatabaseSync(":memory:"), agora)],
  ["memória", (agora?: () => number) => new RepositorioMemoria(agora)],
] as const) {
  test(`${nome}: salva por cima, carimba a hora, lista do mais novo e não guarda a referência`, () => {
    let agora = 5000;
    const r = criar(() => agora);
    const t = trabalho({ id: "a", criado: 1 });
    r.salvar(t);
    assert.equal(t.atualizado, 5000);
    t.estado = "concluido";
    assert.equal(r.ler("p", "a")?.estado, "rodando", "mudar o objeto não pode mudar o que está salvo");
    agora = 6000;
    r.salvar(t);
    assert.deepEqual(r.ler("p", "a"), t);
    assert.equal(r.ler("p", "a")?.atualizado, 6000);
    r.salvar(trabalho({ id: "b", criado: 2 }));
    r.salvar(trabalho({ id: "c", criado: 2 }));
    assert.deepEqual(ids(r.listar("p")), ["c", "b", "a"]);
    assert.deepEqual(ids(r.listar("p", 1)), ["c"]);
    assert.equal(r.ler("outro", "a"), undefined);
    assert.equal(r.ler("p", "nada"), undefined);
  });

  test(`${nome}: recuperar interrompe o que rodava e devolve só o que espera algo`, () => {
    const r = criar();
    const estados: EstadoTrabalho[] = ["rodando", "esperando_resposta", "esperando_limite", "esperando_plano", "parado", "concluido", "nao_concluido"];
    estados.forEach((estado, i) => r.salvar(trabalho({ id: estado, estado, criado: i, foto: "s1", contadores: { custoUsd: 0.5, turnos: 7 } })));
    r.salvar(trabalho({ id: "de-outro", projeto: "q" }));
    const esperam = ["rodando", "esperando_resposta", "esperando_limite", "esperando_plano"];
    assert.deepEqual(ids(r.recuperar("p")), esperam);
    const t = r.ler("p", "rodando")!;
    assert.deepEqual([t.estado, t.interrompido, t.motivo, t.foto, t.contadores.custoUsd, t.contadores.turnos], ["parado", true, "o app fechou no meio", "s1", 0.5, 7]);
    assert.deepEqual([r.ler("p", "parado")!.interrompido, r.ler("p", "concluido")!.estado], [undefined, "concluido"], "quem o usuário parou não foi interrompido");
    assert.equal(r.ler("q", "de-outro")!.estado, "rodando", "mexeu no trabalho de outro projeto");
    assert.deepEqual(ids(r.recuperar("p")), esperam, "o interrompido continua esperando na abertura seguinte");
    // o usuário continuou e parou: já não é o app que o interrompeu
    delete t.interrompido;
    r.salvar(t);
    assert.deepEqual(ids(r.recuperar("p")), esperam.slice(1));
  });

  test(`${nome}: remover um projeto não mexe no outro`, () => {
    const r = criar();
    r.salvar(trabalho({ id: "a" }));
    r.salvar(trabalho({ id: "b", projeto: "q" }));
    r.removerProjeto("p");
    assert.deepEqual([r.listar("p"), ids(r.listar("q"))], [[], ["b"]]);
  });
}

test("banco: fechar o app e abrir de novo mantém o trabalho", () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-trabalho-"));
  try {
    const abrir = () => new DatabaseSync(join(dir, "armes.db"));
    let db = abrir();
    const t = trabalho({ id: "a", estado: "esperando_resposta", limite: "turnos", cartao: cartao("limite", "turnos"), diffHash: "abc" });
    new RepositorioSqlite(db).salvar(t);
    db.close();
    db = abrir();
    assert.deepEqual(new RepositorioSqlite(db).recuperar("p"), [t]);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("banco: linha corrompida não impede as outras", () => {
  const db = new DatabaseSync(":memory:");
  const r = new RepositorioSqlite(db);
  r.salvar(trabalho({ id: "bom", criado: 1 }));
  const ruins = ["{\"id\":", "", "null", "[]", "{\"versao\":1}", "{\"id\":\"x\",\"contadores\":{},\"ctx\":{}}"];
  const por = db.prepare("INSERT INTO conversa_trabalhos (id, projeto, estado, dados, criado, atualizado) VALUES (?, 'p', 'rodando', ?, 0, 0)");
  ruins.forEach((dados, i) => por.run(`ruim${i}`, dados));
  assert.deepEqual(ids(r.listar("p")), ["bom"]);
  assert.equal(r.ler("p", "ruim0"), undefined);
  assert.deepEqual(ids(r.recuperar("p")), ["bom"]);
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM conversa_trabalhos").get() as { c: number }).c, ruins.length + 1, "não apaga o que não leu");
});

test("banco: trabalho de uma versão mais nova aparece parado, sem ação, e o original fica intacto", () => {
  const db = new DatabaseSync(":memory:");
  const r = new RepositorioSqlite(db);
  const futuro = JSON.stringify({ versao: 2, id: "f", nivel: "alto", contadores: "outra forma" });
  db.prepare("INSERT INTO conversa_trabalhos (id, projeto, estado, dados, criado, atualizado) VALUES ('f', 'p', 'rodando', ?, 3, 4)").run(futuro);
  const t = r.ler("p", "f")!;
  assert.deepEqual([t.estado, t.nivel, t.criado, t.contadores.turnos, t.ctx.recusados], ["parado", "alto", 3, 0, []]);
  assert.match(t.motivo ?? "", /versão mais nova/);
  assert.deepEqual(acoesPossiveis(t, { nivelAcima: "extra", areaSensivel: true }), []);
  assert.deepEqual(r.recuperar("p"), []);
  t.estado = "concluido";
  r.salvar(t);
  const linha = db.prepare("SELECT estado, dados FROM conversa_trabalhos WHERE id = 'f'").get() as { estado: string; dados: string };
  assert.deepEqual([linha.estado, linha.dados], ["rodando", futuro]);
});

// ---------------------------------------------------------------- relógio

test("relógio: conta do que já tinha, e pausa dentro de pausa só volta quando as duas fecham", () => {
  let agora = 0;
  const r = new Relogio(1000, () => agora);
  agora = 500;
  assert.equal(r.ativoMs(), 1500);
  r.pausar();
  agora = 5_000;
  r.pausar();
  agora = 6_000;
  r.retomar();
  agora = 9_000;
  assert.equal(r.ativoMs(), 1500, "ainda há um cartão aberto");
  r.retomar();
  agora = 9_100;
  assert.equal(r.ativoMs(), 1600);
  r.retomar(); // a mais: não adianta nem atrasa
  agora = 9_200;
  assert.equal(r.ativoMs(), 1700);
  r.pausar();
  agora = 20_000;
  assert.equal(r.ativoMs(), 1700, "um retomar a mais não pode ter gasto a pausa seguinte");
});

test("relógio: esgota no minuto exato, e a hora do sistema para trás não devolve tempo", () => {
  let agora = 100_000;
  const r = new Relogio(0, () => agora);
  agora += 59_999;
  assert.equal(r.esgotou(1), false);
  agora += 1;
  assert.equal(r.esgotou(1), true);
  assert.equal(r.esgotou(2), false);
  const s = new Relogio(60_000, () => agora);
  agora = 0;
  assert.equal(s.ativoMs(), 60_000);
  assert.equal(s.esgotou(1), true);
});

// ---------------------------------------------------------------- limites

const M = TABELA_NIVEIS.medio;
const CHEIO = { tempoAtivoMs: M.minutos * 60_000, turnos: M.turnos, correcoes: M.correcoes, delegacoes: M.delegacoes };

test("limites: um de cada vez, e juntos na ordem tempo, turnos, correções, delegações", () => {
  assert.equal(limiteBatido(trabalho(), M), undefined);
  assert.equal(limiteBatido(trabalho({ contadores: { tempoAtivoMs: CHEIO.tempoAtivoMs - 1, turnos: M.turnos - 1, correcoes: M.correcoes - 1 } }), M), undefined);
  assert.equal(limiteBatido(trabalho({ contadores: { tempoAtivoMs: CHEIO.tempoAtivoMs } }), M), "tempo");
  assert.equal(limiteBatido(trabalho({ contadores: { turnos: M.turnos } }), M), "turnos");
  assert.equal(limiteBatido(trabalho({ contadores: { correcoes: M.correcoes } }), M), "correcoes");
  assert.equal(limiteBatido(trabalho({ contadores: { delegacoes: M.delegacoes }, ctx: { faltouDelegacao: true } }), M), "delegacoes");
  assert.deepEqual(limitesBatidos(trabalho({ contadores: CHEIO, ctx: { faltouDelegacao: true } }), M), ["tempo", "turnos", "correcoes", "delegacoes"]);
});

test("limites: delegação só conta quando foi recusada, e no Baixo nunca", () => {
  assert.equal(limiteBatido(trabalho({ contadores: { delegacoes: M.delegacoes } }), M), undefined, "gastar a cota sem pedir mais não é limite");
  assert.equal(limiteBatido(trabalho({ nivel: "baixo", ctx: { faltouDelegacao: true } }), TABELA_NIVEIS.baixo), undefined);
});

test("limites: Continuar soma uma cota de tudo, e a recusa antiga deixa de contar", () => {
  const cotas = (c: number) => trabalho({ contadores: { ...CHEIO, cotas: c }, ctx: { faltouDelegacao: true } });
  assert.equal(limitesBatidos(cotas(1), M).length, 4);
  assert.deepEqual(limitesBatidos(cotas(2), M), []);
  assert.deepEqual((({ turnos, minutos, delegacoes, correcoes, simultaneos }) => [turnos, minutos, delegacoes, correcoes, simultaneos])(comCotas(M, 2)), [120, 40, 4, 4, M.simultaneos]);
});

test("limites: quem terminou no último turno não foi parado por ele", () => {
  assert.equal(limiteBatido(trabalho({ estado: "concluido", contadores: CHEIO }), M), undefined);
  assert.equal(limiteBatido(trabalho({ estado: "concluido", contadores: CHEIO, ctx: { faltouDelegacao: true } }), M), "delegacoes");
  assert.equal(limiteBatido(trabalho({ estado: "nao_concluido", contadores: CHEIO }), M), "tempo");
});

// ---------------------------------------------------------------- ações

test("ações: cada estado sem limite", () => {
  const esperado: Record<EstadoTrabalho, string[]> = {
    rodando: ["simplificar", "parar"],
    esperando_resposta: ["parar"],
    esperando_limite: ["continuar"],
    esperando_plano: ["parar"],
    parado: ["continuar"],
    concluido: [],
    nao_concluido: [],
  };
  for (const [estado, as] of Object.entries(esperado)) assert.deepEqual(acoes(trabalho({ estado: estado as EstadoTrabalho }), { nivelAcima: "alto" }), as, estado);
  assert.deepEqual(acoes(trabalho({ simplificar: true })), ["parar"]);
  assert.deepEqual(acoes(trabalho({ estado: "parado", interrompido: true })), ["continuar"]);
});

test("ações: cartão de limite, em cada limite, com e sem nível acima", () => {
  const base = ["continuar", "entregar", "parar"];
  const com = ["continuar", "subir-nivel", "entregar", "parar"];
  const no = (limite: LimiteBatido, o: Mudanca = {}) => trabalho({ estado: "esperando_resposta", limite, ...o });
  for (const l of ["tempo", "turnos", "correcoes", "delegacoes"] as const) assert.deepEqual(acoes(no(l)), base, `${l} sem nível acima`);
  assert.deepEqual(acoes(no("correcoes"), { nivelAcima: "alto" }), com);
  assert.deepEqual(acoes(no("delegacoes"), { nivelAcima: "alto" }), com);
  assert.deepEqual(acoes(no("tempo"), { nivelAcima: "alto" }), base, "sem nada quebrado, mais uma cota basta");
  assert.deepEqual(acoes(no("turnos"), { nivelAcima: "alto" }), base);

  const recibo = (situacao: "não concluído" | "não conferido"): TrabalhoSalvo["recibo"] => ({ trabalho: "t", nivel: "medio", estado: "nao_concluido", agentes: [], custoUsd: 0, tempoAtivoMs: 0, arquivos: 1, itens: [{ texto: "npm test", situacao }] });
  assert.deepEqual(acoes(no("turnos", { recibo: recibo("não concluído") }), { nivelAcima: "alto" }), com, "com teste quebrado");
  assert.deepEqual(acoes(no("turnos", { recibo: recibo("não conferido") }), { nivelAcima: "alto" }), base);
  assert.deepEqual(acoes(no("tempo", { contadores: { delegacoes: 2 }, ctx: { faltouDelegacao: true } }), { nivelAcima: "alto" }), com, "dois limites: tempo e delegação recusada");
  assert.deepEqual(acoes(no("turnos", { nivel: "baixo", ctx: { faltouDelegacao: true } }), { nivelAcima: "medio" }), base, "no Baixo a recusa é regra");
});

test("ações: textos dos botões, o que cada um faz e quais dependem do saldo", () => {
  const t = trabalho({ nivel: "baixo", estado: "esperando_resposta", limite: "correcoes", cartao: cartao("limite", "correcoes"), contadores: { custoUsd: 0.12 } });
  const quatro = acoesPossiveis(t, { nivelAcima: "medio" });
  assert.deepEqual(quatro.map(({ explica: _, ...b }) => b), [
    { acao: "continuar", rotulo: "Continuar", precisaDeSaldo: true },
    { acao: "subir-nivel", rotulo: "Continuar no Médio", precisaDeSaldo: true },
    { acao: "entregar", rotulo: "Entregar como está" },
    { acao: "parar", rotulo: "Parar" },
  ]);
  const diz = Object.fromEntries(quatro.map((b) => [b.acao, b.explica ?? ""]));
  assert.match(diz.continuar, /consertar de novo.*gasto novo\. Até aqui o trabalho gastou US\$ 0,12\./);
  assert.match(diz["subir-nivel"], /Quem faz: .*gastar mais/);
  assert.match(diz.entregar, /sem gastar mais/);
  assert.match(diz.parar, /continuar depois/);
  assert.equal(new Set(Object.values(diz)).size, 4);
  const semGasto = acoesPossiveis(trabalho({ estado: "esperando_resposta", limite: "tempo" }))[0].explica!;
  assert.match(semGasto, /^Mais uma rodada, de até \d+ minutos/);
  assert.doesNotMatch(semGasto, /US\$/, "não inventa valor");
  assert.deepEqual(acoesPossiveis(trabalho({ estado: "esperando_limite", limite: "mes" }), { nivelAcima: "alto" }), [{ acao: "continuar", rotulo: "Continuar", precisaDeSaldo: true }]);
});

test("ações: não concluído com algo a resolver dá Consertar e Entregar como está, uma vez, e no Máximo só com o plano aprovado", () => {
  const recibo = (situacao: "não concluído" | "não conferido"): TrabalhoSalvo["recibo"] => ({ trabalho: "t", nivel: "alto", estado: "nao_concluido", agentes: [], custoUsd: 0, tempoAtivoMs: 0, arquivos: 1, itens: [{ texto: "Defeito grave em aberto", situacao }] });
  const no = (o: Mudanca = {}) => trabalho({ nivel: "alto", estado: "nao_concluido", recibo: recibo("não concluído"), ...o });
  const [consertar, entregar] = acoesPossiveis(no());
  assert.deepEqual([consertar.acao, consertar.rotulo, consertar.precisaDeSaldo, entregar.acao], ["continuar", "Consertar", true, "entregar"]);
  assert.deepEqual(acoes(no({ entregue: true })), [], "a pessoa já aceitou como está");
  assert.deepEqual(acoes(no({ recibo: recibo("não conferido") })), []);
  assert.deepEqual(acoes(no({ nivel: "maximo" })), []);
});

test("ações: só o cartão de limite dá Continuar; outro cartão aberto, mesmo com limite velho, só dá Parar", () => {
  for (const kind of ["question", "permission", "plano", "mcp", "ultracode"] as const) {
    assert.deepEqual(acoes(trabalho({ estado: "esperando_resposta", limite: "turnos", cartao: cartao(kind) }), { nivelAcima: "alto" }), ["parar"], kind);
  }
  assert.deepEqual(acoes(trabalho({ estado: "esperando_resposta", cartao: cartao("limite", "tempo") })), ["continuar", "entregar", "parar"], "o limite pode estar só no cartão");
});

test("ações: revisar o diff só no Baixo e no Médio, terminado, em área sensível e uma vez", () => {
  const sensivel = { areaSensivel: true };
  for (const nivel of ["baixo", "medio"] as Nivel[]) for (const estado of ["concluido", "nao_concluido"] as const) {
    assert.deepEqual(acoesPossiveis(trabalho({ nivel, estado }), sensivel), [{ acao: "revisar-diff", rotulo: "Revisar este diff", precisaDeSaldo: true }]);
    assert.deepEqual(acoes(trabalho({ nivel, estado }), { areaSensivel: false }), []);
  }
  assert.deepEqual(acoes(trabalho({ estado: "concluido", ctx: { houveRevisao: true } }), sensivel), []);
  assert.deepEqual(acoes(trabalho({ nivel: "alto", estado: "concluido" }), sensivel), [], "no Alto a revisão é do app");
  assert.deepEqual(acoes(trabalho(), sensivel), ["simplificar", "parar"]);
});

test("ações: mudar o contrato só no Extra e no Máximo, com contrato, rodando ou terminado", () => {
  const contrato = { versao: 1, itens: [], fora: [], equipe: [] };
  for (const nivel of ["extra", "maximo"] as Nivel[]) {
    assert.deepEqual(acoes(trabalho({ nivel, contrato })), ["simplificar", "parar", "mudar-contrato"]);
    assert.deepEqual(acoes(trabalho({ nivel, contrato, estado: "concluido" })), ["mudar-contrato"]);
    assert.deepEqual(acoes(trabalho({ nivel, contrato, estado: "esperando_resposta", limite: "tempo" })), ["continuar", "entregar", "parar"]);
    assert.deepEqual(acoes(trabalho({ nivel, estado: "concluido" })), []);
  }
  assert.deepEqual(acoes(trabalho({ nivel: "alto", contrato, estado: "concluido" })), []);
});

// ---------------------------------------------------------------- registro

const no = (id: string, projeto = "p") => ({ id, projeto, mensagem: "m1", pai: "", agente: "principal", modelo: "x", inicio: 1 });

test("registro: nível, esforço e cache; sem registro fica ausente, nunca zero", () => {
  const r = new RegistroConversa(":memory:");
  r.abrir({ ...no("a"), nivel: "alto", esforco: "high" });
  r.uso("a", { input: 10, output: 2, custoUsd: 0.1, turnos: 1, cacheRead: 0, cacheWrite: 7 });
  r.uso("a", { input: 20, output: 4, custoUsd: 0.2, turnos: 2 });
  r.abrir(no("b"));
  r.uso("b", { input: 1, output: 1, custoUsd: 0, turnos: 1 });
  const [a, b] = r.nos("p");
  assert.deepEqual([a!.nivel, a!.esforco, a!.input, a!.cacheRead, a!.cacheWrite], ["alto", "high", 20, 0, 7]);
  for (const k of ["nivel", "esforco", "cacheRead", "cacheWrite"]) assert.equal(k in b!, false, k);
  r.close();
});

test("registro: prefixo e histórico não se apagam um ao outro, e saem com o projeto", () => {
  const r = new RegistroConversa(":memory:");
  assert.equal(r.prefixo("p"), undefined);
  r.salvarPrefixo("p", "você é o Chefe\n");
  assert.deepEqual([r.prefixo("p"), r.historico("p")], ["você é o Chefe\n", []], "prefixo salvo antes do primeiro histórico");
  r.salvarHistorico("p", [{ role: "user", content: "oi", timestamp: 1 }]);
  assert.equal(r.prefixo("p"), "você é o Chefe\n");
  r.salvarPrefixo("p", "outro");
  assert.deepEqual([r.prefixo("p"), r.historico("p").length], ["outro", 1]);
  r.salvarPrefixo("q", "do q");
  r.removerProjeto("p");
  assert.deepEqual([r.prefixo("p"), r.prefixo("q")], [undefined, "do q"]);
  r.close();
});

test("registro: banco antigo, sem as colunas, abre com os dados e aceita os campos novos", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE conversa_nos (
      id TEXT PRIMARY KEY, projeto TEXT, mensagem TEXT, pai TEXT, agente TEXT, pedido TEXT, entrega TEXT, estado TEXT,
      modelo TEXT, reserva TEXT, input INTEGER DEFAULT 0, output INTEGER DEFAULT 0, custo REAL DEFAULT 0, turnos INTEGER DEFAULT 0,
      inicio INTEGER, fim INTEGER, ferramentas TEXT DEFAULT '[]', disparos TEXT DEFAULT '[]'
    );
    CREATE TABLE conversa_historico (projeto TEXT PRIMARY KEY, mensagens TEXT, atualizado INTEGER);
    INSERT INTO conversa_nos (id, projeto, agente, estado, modelo, input, custo, inicio) VALUES ('velho', 'p', 'principal', 'ok', 'x', 9, 0.3, 0);
    INSERT INTO conversa_historico VALUES ('p', '[{"role":"user","content":"oi","timestamp":1}]', 1);
  `);
  new RegistroConversa(db);
  const r = new RegistroConversa(db); // a segunda abertura não tenta criar de novo
  assert.deepEqual([r.historico("p").length, r.prefixo("p"), r.custoTotal("p")], [1, undefined, 0.3]);
  r.abrir({ ...no("novo"), nivel: "baixo" });
  r.uso("novo", { input: 1, output: 1, custoUsd: 0, turnos: 1, cacheRead: 5 });
  r.salvarPrefixo("p", "x");
  const [velho, novo] = r.nos("p");
  assert.deepEqual([velho!.input, velho!.nivel, velho!.cacheRead], [9, undefined, undefined]);
  assert.deepEqual([novo!.nivel, novo!.cacheRead, novo!.cacheWrite], ["baixo", 5, undefined]);
  assert.equal(r.historico("p").length, 1);
});
