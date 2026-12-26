import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { compararCustos, relatorioCustos, resumoCustosParaChefe } from "../src/tecnicas/custos.js";
import { listarExecucoes, MetricStore, type Medicao } from "../src/tecnicas/metricas.js";

const tmp = (prefix = "armes-onda1-") => mkdtempSync(join(tmpdir(), prefix));

// ---------------------------------------------------------------- ECON-01

test("ECON-01: migração idempotente de banco legado (10 colunas) preserva dados e ativa novos campos + metricas_agentes", () => {
  const dir = tmp("armes-mig-");
  const dbPath = join(dir, "legado.db");

  // Cria banco estritamente no esquema legado original (sem colunas novas nem metricas_agentes)
  const raw = new DatabaseSync(dbPath);
  raw.exec(`
    CREATE TABLE metricas_execucoes (
      run TEXT PRIMARY KEY, origem TEXT, projeto TEXT, bancada TEXT, modelo TEXT,
      custo REAL, sucesso INTEGER, turnos INTEGER, status TEXT, ts INTEGER
    );
    CREATE TABLE metricas_tecnicas (
      run TEXT, tecnica TEXT, versao TEXT, PRIMARY KEY (run, tecnica)
    );
    INSERT INTO metricas_execucoes VALUES ('r-legado', 'bancada', 'p-old', 'api', 'anthropic/claude-haiku-5.5', 0.12, 1, 5, 'done', 1000);
    INSERT INTO metricas_tecnicas VALUES ('r-legado', 'perfil-v17', '17');
  `);
  raw.close();

  // Primeira abertura migra sem perder dados
  const m1 = new MetricStore(dbPath);
  const leg = m1.listarExecucoes({ projeto: "p-old" });
  assert.equal(leg.length, 1);
  assert.equal(leg[0].run, "r-legado");
  assert.equal(leg[0].custo, 0.12);
  assert.equal(leg[0].sucesso, true);
  assert.equal(leg[0].tokensInput, 0);
  assert.equal(leg[0].custoTabela, undefined);

  // Grava nova execução com todos os 4 grupos + agente filho
  assert.equal(
    m1.registrar({
      run: "r-v2",
      origem: "chat",
      projeto: "p-old",
      fase: "construcao",
      modelo: "anthropic/claude-sonnet-5.5",
      custo: 0.42,
      sucesso: true,
      turnos: 8,
      status: "done",
      ts: 2000,
      tokensInput: 20_000,
      tokensOutput: 2_500,
      cacheRead: 16_000,
      cacheWrite: 2_000,
      cacheEscritaPrimeiroTurno: 1_800,
      imagens: 2,
      tokensEstimados: false,
      custoProvedor: 0.42,
      custoTabela: 0.31,
      fonteCusto: "provider",
      custoVerificacao: 0.12,
      veredito: "aprovado",
      stopKind: undefined,
      rodadasVerificador: 1,
      semAlteracoes: false,
      ajustesPedidos: 1,
      classeFalha: undefined,
      gatilho: "tarefa",
      cartoesAbertos: 2,
      cartoesRespondidos: 2,
      esperaUsuarioMs: 14_500,
      mensagensUsuario: 3,
      tempoPrimeiroArtefatoMs: 42_000,
    }),
    true,
  );
  const agId = m1.registrarAgente({
    runId: "r-v2",
    projeto: "p-old",
    fase: "construcao",
    agente: "impl-1",
    papel: "implementador",
    tier: "medium",
    modelo: "anthropic/claude-sonnet-5.5",
    rodada: 0,
    gatilho: "tarefa",
    custo: 0.3,
    custoTabela: 0.22,
    turnos: 6,
    tokensInput: 15_000,
    tokensOutput: 2_000,
    cacheRead: 12_000,
    cacheWrite: 1_500,
    ts: 1900,
  });
  assert.ok(agId > 0);
  m1.close();

  // Segunda abertura: migração é idempotente e mantém os registros
  const m2 = new MetricStore(dbPath);
  try {
    const todas = listarExecucoes(m2, { projeto: "p-old" });
    assert.equal(todas.length, 2);
    assert.equal(todas[0].run, "r-v2");
    assert.equal(todas[0].cacheEscritaPrimeiroTurno, 1_800);
    assert.equal(todas[0].imagens, 2);
    assert.equal(todas[0].custoProvedor, 0.42);
    assert.equal(todas[0].custoTabela, 0.31);
    assert.equal(todas[0].fonteCusto, "provider");
    assert.equal(todas[0].custoVerificacao, 0.12);
    assert.equal(todas[0].veredito, "aprovado");
    assert.equal(todas[0].rodadasVerificador, 1);
    assert.equal(todas[0].ajustesPedidos, 1);
    assert.equal(todas[0].gatilho, "tarefa");
    assert.equal(todas[0].cartoesAbertos, 2);
    assert.equal(todas[0].cartoesRespondidos, 2);
    assert.equal(todas[0].esperaUsuarioMs, 14_500);
    assert.equal(todas[0].mensagensUsuario, 3);
    assert.equal(todas[0].tempoPrimeiroArtefatoMs, 42_000);

    const ags = m2.agentesDaExecucao("r-v2");
    assert.equal(ags.length, 1);
    assert.equal(ags[0].papel, "implementador");
    assert.equal(ags[0].custoTabela, 0.22);
  } finally {
    m2.close();
  }
});

test("ECON-01: resumo sem amostras retorna 'não medido'; filtros em listarExecucoes e listarAgentes funcionam", () => {
  const m = new MetricStore(":memory:");
  try {
    const vazio = m.resumo();
    assert.equal(vazio.amostras, 0);
    assert.equal(vazio.taxaSucesso, null);
    assert.equal(vazio.custoPorSucesso, null);
    assert.equal(vazio.taxaCacheTokens, null);
    assert.equal(vazio.estado, "não medido");
    assert.equal(vazio.rotulo, "não medido");

    const base: Omit<Medicao, "run" | "ts" | "custo" | "sucesso"> = {
      origem: "chat",
      projeto: "proj-a",
      modelo: "anthropic/claude-sonnet-5.5",
      turnos: 4,
      status: "done",
      tokensInput: 10_000,
      tokensOutput: 1_000,
      cacheRead: 7_500,
      cacheWrite: 500,
    };

    m.registrar({ ...base, run: "r1", ts: 100, custo: 0.2, sucesso: true });
    m.registrar({ ...base, run: "r2", ts: 200, custo: 0.4, sucesso: false, status: "error", veredito: "fail", stopKind: "check-fail", classeFalha: "check-fail" });
    m.registrar({ ...base, projeto: "proj-b", run: "r3", ts: 300, custo: 0.1, sucesso: true, tokensInput: 2_000, cacheRead: 8_000, cacheWrite: 0 });

    const rA = m.resumo({ projeto: "proj-a" });
    assert.equal(rA.amostras, 2);
    assert.equal(rA.custoTotal, 0.6);
    assert.equal(rA.custoMedio, 0.3);
    assert.equal(rA.taxaSucesso, 0.5);
    assert.equal(rA.custoPorSucesso, 0.6);
    assert.equal(rA.taxaCacheTokens, 0.75);
    assert.equal(rA.estado, "medido");

    // Convenção uncached (tokensInput < cacheRead + cacheWrite): taxaCacheTokens fica em [0, 1]
    const rB = m.resumo({ projeto: "proj-b" });
    assert.equal(rB.taxaCacheTokens, 0.8);

    // Filtros de listarExecucoes
    assert.equal(m.listarExecucoes({ projeto: "proj-a" }).length, 2);
    assert.equal(m.listarExecucoes({ desde: 200 }).length, 2);
    assert.equal(m.listarExecucoes({ limite: 1 }).length, 1);
    assert.equal(m.listarExecucoes({ limite: 1 })[0].run, "r3");

    // Filtros de listarAgentes
    m.registrarAgente({ runId: "r1", projeto: "proj-a", fase: "layout", agente: "a1", papel: "implementador", modelo: "m", rodada: 0, gatilho: "tarefa", custo: 0.12, ts: 101 });
    m.registrarAgente({ runId: "r1", projeto: "proj-a", fase: "layout", agente: "v1", papel: "verificador", modelo: "m", rodada: 1, gatilho: "verificacao", custo: 0.08, ts: 102 });
    assert.equal(m.agentesDaExecucao("r1").map((a) => a.papel).join(","), "implementador,verificador");
    assert.equal(m.listarAgentes({ papel: "verificador" }).length, 1);
    assert.equal(m.listarAgentes({ projeto: "proj-a", limite: 1 }).length, 1);
  } finally {
    m.close();
  }
});

// ---------------------------------------------------------------- ECON-02

test("ECON-02: relatorioCustos atribui 100% por papel, detecta execuções sem entrega e resumoCustosParaChefe é factual", () => {
  const m = new MetricStore(":memory:");
  try {
    // Execução 1: entrega válida (implementador + verificador)
    m.registrar({
      run: "run-1",
      origem: "chat",
      projeto: "p1",
      fase: "layout",
      modelo: "anthropic/claude-sonnet-5.5",
      custo: 0.6,
      custoProvedor: 0.6,
      custoTabela: 0.45,
      fonteCusto: "provider",
      custoVerificacao: 0.2,
      rodadasVerificador: 1,
      sucesso: true,
      turnos: 10,
      status: "done",
      ts: 1000,
      tokensInput: 20_000,
      tokensOutput: 2_000,
      cacheRead: 16_000,
      cacheWrite: 2_000,
      gatilho: "tarefa",
    });
    m.registrarAgente({
      runId: "run-1",
      projeto: "p1",
      fase: "layout",
      agente: "dev-front",
      papel: "implementador",
      tier: "medium",
      modelo: "anthropic/claude-sonnet-5.5",
      rodada: 0,
      gatilho: "tarefa",
      custo: 0.4,
      custoTabela: 0.3,
      turnos: 7,
      tokensInput: 14_000,
      tokensOutput: 1_500,
      cacheRead: 11_000,
      cacheWrite: 1_500,
      ts: 1001,
    });
    m.registrarAgente({
      runId: "run-1",
      projeto: "p1",
      fase: "layout",
      agente: "verif-design",
      papel: "verificador",
      tier: "medium",
      modelo: "openai/gpt-5.5",
      rodada: 1,
      gatilho: "verificacao",
      custo: 0.2,
      custoTabela: 0.15,
      turnos: 3,
      tokensInput: 6_000,
      tokensOutput: 500,
      cacheRead: 5_000,
      cacheWrite: 500,
      ts: 1002,
    });

    // Execução 2: retomada que gastou mas terminou sem alterações (sem entrega!)
    m.registrar({
      run: "run-2",
      origem: "chat",
      projeto: "p1",
      fase: "layout",
      modelo: "anthropic/claude-sonnet-5.5",
      custo: 0.25,
      custoProvedor: 0.25,
      custoTabela: 0.2,
      fonteCusto: "provider",
      sucesso: true,
      semAlteracoes: true,
      turnos: 4,
      status: "done",
      ts: 2000,
      tokensInput: 10_000,
      tokensOutput: 800,
      cacheRead: 5_000,
      cacheWrite: 1_000,
      gatilho: "retomada",
    });
    m.registrarAgente({
      runId: "run-2",
      projeto: "p1",
      fase: "layout",
      agente: "dev-front",
      papel: "implementador",
      tier: "medium",
      modelo: "anthropic/claude-sonnet-5.5",
      rodada: 0,
      gatilho: "retomada",
      custo: 0.25,
      custoTabela: 0.2,
      turnos: 4,
      tokensInput: 10_000,
      tokensOutput: 800,
      cacheRead: 5_000,
      cacheWrite: 1_000,
      ts: 2001,
    });

    // Execução 3: falha paga na bancada API (sem entrega!)
    m.registrar({
      run: "run-3",
      origem: "chat",
      projeto: "p1",
      fase: "construcao",
      modelo: "anthropic/claude-sonnet-5.5",
      custo: 0.15,
      custoProvedor: 0.15,
      custoTabela: 0.1,
      fonteCusto: "provider",
      sucesso: false,
      veredito: "fail",
      turnos: 3,
      status: "error",
      ts: 3000,
      tokensInput: 10_000,
      tokensOutput: 500,
      cacheRead: 7_000,
      cacheWrite: 500,
      gatilho: "ajuste",
    });
    m.registrarAgente({
      runId: "run-3",
      projeto: "p1",
      fase: "construcao",
      agente: "plan-api",
      papel: "planejador",
      tier: "medium",
      modelo: "anthropic/claude-sonnet-5.5",
      rodada: 0,
      gatilho: "ajuste",
      custo: 0.15,
      custoTabela: 0.1,
      turnos: 3,
      tokensInput: 10_000,
      tokensOutput: 500,
      cacheRead: 7_000,
      cacheWrite: 500,
      ts: 3001,
    });

    const rel = relatorioCustos(m, { projeto: "p1" });
    assert.equal(rel.totalUsd, 1.0);
    assert.equal(rel.totalTabelaUsd, 0.75);
    assert.equal(rel.execucoes, 3);
    assert.equal(rel.entregas, 1);
    assert.equal(rel.custoPorEntrega, 1.0);
    assert.equal(rel.custoVerificacaoUsd, 0.2);
    assert.equal(rel.rodadasVerificador, 1);
    assert.equal(rel.retomadas, 1);
    assert.equal(rel.custoRetomadasUsd, 0.25);
    assert.equal(rel.atribuidoPct, 100);
    assert.equal(rel.naoAtribuidoUsd, 0);
    assert.equal(rel.taxaCacheTokens, 0.7); // (16k + 5k + 7k) / 40k = 28k/40k = 0.7

    // Soma das participações por papel = 100%
    const somaPct = rel.participacaoPorPapel.reduce((s, p) => s + p.pct, 0);
    assert.equal(somaPct, 100);
    assert.equal(rel.porPapel.implementador.custoUsd, 0.65);
    assert.equal(rel.porPapel.verificador.custoUsd, 0.2);
    assert.equal(rel.porPapel.planejador.custoUsd, 0.15);

    // Agregações por dimensão
    assert.equal(rel.porProjeto.p1.custoUsd, 1.0);
    assert.equal(rel.porFase.layout.custoUsd, 0.85);
    assert.equal(rel.porFase.construcao.custoUsd, 0.15);
    assert.equal(rel.porRodada["0"].custoUsd, 0.8);
    assert.equal(rel.porRodada["1"].custoUsd, 0.2);
    assert.equal(rel.porGatilho.tarefa.custoUsd, 0.4);
    assert.equal(rel.porGatilho.verificacao.custoUsd, 0.2);
    assert.equal(rel.porGatilho.retomada.custoUsd, 0.25);
    assert.equal(rel.porGatilho.ajuste.custoUsd, 0.15);

    // Execuções sem entrega: run-2 (sem_alteracoes) + run-3 (falha)
    assert.equal(rel.execucoesSemEntrega.length, 2);
    assert.equal(rel.custoSemEntregaUsd, 0.4);
    assert.deepEqual(
      rel.execucoesSemEntrega.map((e) => [e.run, e.motivo]).sort(),
      [
        ["run-2", "sem_alteracoes"],
        ["run-3", "falha"],
      ],
    );

    // Resumo curto para o chefe (sem LLM)
    const texto = resumoCustosParaChefe(rel);
    assert.match(texto, /US\$ 1\.0000/);
    assert.match(texto, /tabela: US\$ 0\.7500/);
    assert.match(texto, /implementador 65\.0%/);
    assert.match(texto, /verificação US\$ 0\.2000/);
    assert.match(texto, /1 retomada/);
    assert.match(texto, /2 execuções sem entrega/);
    assert.match(texto, /70\.0%/);
  } finally {
    m.close();
  }
});

test("ECON-02: compararCustos acusa regressão plantada de +20% e aprova variação dentro do limite", () => {
  const mAntes = new MetricStore(":memory:");
  const mDepois = new MetricStore(":memory:");
  try {
    mAntes.registrar({ run: "a1", origem: "chat", projeto: "p", modelo: "m", custo: 1.0, sucesso: true, turnos: 5, status: "done", ts: 1 });
    mAntes.registrarAgente({ runId: "a1", projeto: "p", agente: "dev", papel: "implementador", modelo: "m", custo: 0.7, ts: 1 });
    mAntes.registrarAgente({ runId: "a1", projeto: "p", agente: "ver", papel: "verificador", modelo: "m", custo: 0.3, ts: 2 });

    // Regressão plantada de +20% (verificador dobrou de 0.30 para 0.50 -> total 1.20)
    mDepois.registrar({ run: "d1", origem: "chat", projeto: "p", modelo: "m", custo: 1.2, sucesso: true, turnos: 6, status: "done", ts: 1 });
    mDepois.registrarAgente({ runId: "d1", projeto: "p", agente: "dev", papel: "implementador", modelo: "m", custo: 0.7, ts: 1 });
    mDepois.registrarAgente({ runId: "d1", projeto: "p", agente: "ver", papel: "verificador", modelo: "m", custo: 0.5, ts: 2 });

    const antes = relatorioCustos(mAntes, { projeto: "p" });
    const depois = relatorioCustos(mDepois, { projeto: "p" });

    const cmp = compararCustos(antes, depois, 10);
    assert.equal(cmp.regressao, true);
    assert.equal(cmp.variacaoPct, 20);
    assert.match(cmp.motivo, /Regressão de custo.*20\.0%.*limite de 10%/);
    assert.match(cmp.motivo, /verificador/);
    assert.equal(cmp.detalhes.diferencaUsd, 0.2);
    assert.equal(cmp.detalhes.variacaoPorPapel[0].papel, "verificador");
    assert.equal(cmp.detalhes.variacaoPorPapel[0].diferencaUsd, 0.2);

    // Dentro do limite (+8%)
    const ok = compararCustos(antes, { totalUsd: 1.08, custoPorEntrega: 1.08 }, 10);
    assert.equal(ok.regressao, false);
    assert.equal(ok.variacaoPct, 8);
    assert.match(ok.motivo, /Dentro do limite/);

    // Redução (-15%)
    const queda = compararCustos(antes, { totalUsd: 0.85, custoPorEntrega: 0.85 }, 10);
    assert.equal(queda.regressao, false);
    assert.equal(queda.variacaoPct, -15);
    assert.match(queda.motivo, /Redução de custo/);
  } finally {
    mAntes.close();
    mDepois.close();
  }
});

// ---------------------------------------------------------------- ECON-12

