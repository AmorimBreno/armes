import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { stringify } from "yaml";
import { ROOT } from "../src/core/config.js";
import { compararCustos, relatorioCustos, resumoCustosParaChefe } from "../src/tecnicas/custos.js";
import {
  gerarMarkdownNegativos,
  lerLedger,
  podePromoverTecnica,
  validarEntradaLedger,
  type LedgerEntrada,
} from "../src/tecnicas/ledger.js";
import { listarExecucoes, MetricStore, type Medicao } from "../src/tecnicas/metricas.js";
import {
  calcularPrecisaoRevocacao,
  calcularRetrabalho,
  classificarMensagemUsuario,
  type MensagemRotulada,
} from "../src/tecnicas/retrabalho.js";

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
      origem: "bancada",
      projeto: "p-old",
      bancada: "api",
      fase: "construcao",
      modelo: "anthropic/claude-sonnet-5.5",
      custo: 0.42,
      sucesso: true,
      turnos: 8,
      status: "done",
      tecnicas: [{ id: "perfil-v17", versao: "17" }],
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
      nivelVerificacao: "equilibrada",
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
    bancada: "api",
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
    assert.equal(todas[0].nivelVerificacao, "equilibrada");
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

    const tec = m2.daTecnica("perfil-v17");
    assert.equal(tec.amostras, 2);
    assert.equal(tec.taxaSucesso, 1);
    assert.equal(tec.custoPorSucesso, 0.27);
    assert.equal(tec.taxaCacheTokens, 0.8);
    assert.equal(tec.estado, "medido");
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
    assert.equal(m.daTecnica("inexistente").estado, "não medido");
    assert.equal(m.daTecnica("inexistente").rotulo, "não medido");

    const base: Omit<Medicao, "run" | "ts" | "custo" | "sucesso"> = {
      origem: "bancada",
      projeto: "proj-a",
      bancada: "front-end",
      modelo: "anthropic/claude-sonnet-5.5",
      turnos: 4,
      status: "done",
      tecnicas: [{ id: "t1", versao: "1" }],
      tokensInput: 10_000,
      tokensOutput: 1_000,
      cacheRead: 7_500,
      cacheWrite: 500,
    };

    m.registrar({ ...base, run: "r1", ts: 100, custo: 0.2, sucesso: true });
    m.registrar({ ...base, run: "r2", ts: 200, custo: 0.4, sucesso: false, status: "error", veredito: "fail", stopKind: "check-fail", classeFalha: "check-fail" });
    m.registrar({ ...base, projeto: "proj-b", bancada: "api", run: "r3", ts: 300, custo: 0.1, sucesso: true, tokensInput: 2_000, cacheRead: 8_000, cacheWrite: 0 });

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
    assert.equal(m.listarExecucoes({ bancada: "api" }).length, 1);
    assert.equal(m.listarExecucoes({ desde: 200 }).length, 2);
    assert.equal(m.listarExecucoes({ limite: 1 }).length, 1);
    assert.equal(m.listarExecucoes({ limite: 1 })[0].run, "r3");

    // Filtros de listarAgentes
    m.registrarAgente({ runId: "r1", projeto: "proj-a", bancada: "front-end", fase: "layout", agente: "a1", papel: "implementador", modelo: "m", rodada: 0, gatilho: "tarefa", custo: 0.12, ts: 101 });
    m.registrarAgente({ runId: "r1", projeto: "proj-a", bancada: "front-end", fase: "layout", agente: "v1", papel: "verificador", modelo: "m", rodada: 1, gatilho: "verificacao", custo: 0.08, ts: 102 });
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
      origem: "bancada",
      projeto: "p1",
      bancada: "front-end",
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
      tecnicas: [],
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
      bancada: "front-end",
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
      bancada: "front-end",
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
      origem: "bancada",
      projeto: "p1",
      bancada: "front-end",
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
      tecnicas: [],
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
      bancada: "front-end",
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
      origem: "bancada",
      projeto: "p1",
      bancada: "api",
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
      tecnicas: [],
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
      bancada: "api",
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
    assert.equal(rel.porBancada["front-end"].custoUsd, 0.85);
    assert.equal(rel.porBancada.api.custoUsd, 0.15);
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

    // Filtro por bancada funciona
    const soApi = relatorioCustos(m, { projeto: "p1", bancada: "api" });
    assert.equal(soApi.totalUsd, 0.15);
    assert.equal(soApi.entregas, 0);
    assert.equal(soApi.custoPorEntrega, null);
  } finally {
    m.close();
  }
});

test("ECON-02: compararCustos acusa regressão plantada de +20% e aprova variação dentro do limite", () => {
  const mAntes = new MetricStore(":memory:");
  const mDepois = new MetricStore(":memory:");
  try {
    mAntes.registrar({ run: "a1", origem: "bancada", projeto: "p", bancada: "api", modelo: "m", custo: 1.0, sucesso: true, turnos: 5, status: "done", tecnicas: [], ts: 1 });
    mAntes.registrarAgente({ runId: "a1", projeto: "p", bancada: "api", agente: "dev", papel: "implementador", modelo: "m", custo: 0.7, ts: 1 });
    mAntes.registrarAgente({ runId: "a1", projeto: "p", bancada: "api", agente: "ver", papel: "verificador", modelo: "m", custo: 0.3, ts: 2 });

    // Regressão plantada de +20% (verificador dobrou de 0.30 para 0.50 -> total 1.20)
    mDepois.registrar({ run: "d1", origem: "bancada", projeto: "p", bancada: "api", modelo: "m", custo: 1.2, sucesso: true, turnos: 6, status: "done", tecnicas: [], ts: 1 });
    mDepois.registrarAgente({ runId: "d1", projeto: "p", bancada: "api", agente: "dev", papel: "implementador", modelo: "m", custo: 0.7, ts: 1 });
    mDepois.registrarAgente({ runId: "d1", projeto: "p", bancada: "api", agente: "ver", papel: "verificador", modelo: "m", custo: 0.5, ts: 2 });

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

// ---------------------------------------------------------------- ECON-03

test("ECON-03: calcularRetrabalho calcula KPI principal, carga do usuário e todos os secundários", () => {
  const rel = calcularRetrabalho({
    projetoCriadoEm: 1_000,
    mensagens: [
      {
        id: "m1",
        from: "ai",
        t: "Qual estilo visual?",
        ts: 2_000,
        ask: { q: "Qual estilo visual?", kind: "question", picked: "Minimalista", recomendada: "Minimalista", fase: "referencias" },
      },
      {
        id: "m2",
        from: "ai",
        t: "Aqui vai o primeiro protótipo.",
        ts: 16_000,
        artefato: { id: "a1" },
      },
      {
        id: "m3",
        from: "ai",
        t: "Fase design-system pronta.",
        ts: 20_000,
        ask: { q: "Aprovar design-system?", kind: "phase", picked: "Pedir ajuste", fase: "design-system" },
      },
      {
        id: "m4",
        from: "me",
        t: "O botão de salvar não funciona e o título está desalinhado.",
        ts: 25_000,
      },
      {
        id: "m5",
        from: "me",
        t: "Mudei de ideia, quero tema escuro em vez de claro.",
        ts: 30_000,
      },
      {
        id: "m6",
        from: "me",
        t: "Pode seguir, ficou ótimo e sem erros!",
        ts: 35_000,
      },
      {
        id: "m7",
        from: "ai",
        t: "Qual formato de exportação?",
        ts: 40_000,
        ask: { q: "Formato de exportação?", kind: "question", picked: "CSV", recomendada: "JSON", fase: "layout" },
      },
    ],
    decisoes: [
      { q: "Qual estilo visual?", a: "Minimalista", recomendada: "Minimalista", fase: "referencias", at: 3_000 },
      { q: "Formato de exportação?", a: "CSV", recomendada: "JSON", fase: "layout", etapa: "implementacao", at: 41_000 },
    ],
    aprovacoes: [
      { q: "Aprovar design-system?", a: "Pedir ajuste", kind: "phase", bench: "front-end", fase: "design-system", at: 21_000 },
      { q: "Aprovar design-system?", a: "Aprovar e seguir", kind: "phase", bench: "front-end", fase: "design-system", at: 36_000, arquivos: ["src/theme.css", "src/tokens.ts"] },
      // Reabertura posterior da fase já aprovada
      { q: "Aprovar design-system?", a: "Pedir ajuste", kind: "phase", bench: "front-end", fase: "design-system", at: 50_000 },
    ],
    fases: [
      { id: "referencias", bancada: "front-end", tipo: "descoberta", aprovada: true },
      { id: "design-system", bancada: "front-end", tipo: "descoberta", aprovada: true, reaberturas: 1 },
      {
        id: "layout",
        bancada: "front-end",
        tipo: "implementacao",
        tarefas: [
          { id: "t1", estado: "aprovada", criterios: 2 },
          { id: "t2", estado: "aprovada", criterios: 2 },
          { id: "t3", estado: "reprovada", criterios: 1 },
        ],
      },
    ],
    medicoes: [
      { custo: 0.2, gatilho: "resposta", rodadasVerificador: 0 },
      { custo: 0.3, gatilho: "resposta", rodadasVerificador: 0 },
      { custo: 0.5, gatilho: "tarefa", rodadasVerificador: 2, veredito: "fail", stopKind: "check-fail" },
      { custo: 0.4, gatilho: "tarefa", rodadasVerificador: 1, veredito: "aprovado" },
    ],
    suposicoes: [
      { id: "s1", custo: "baixo", status: "ativa" },
      { id: "s2", custo: "baixo", revertida: true },
      { id: "s3", custo: "alto", status: "ativa" },
      { id: "s4", custo: "medio", status: "revertida" },
    ],
    recusasPerguntar: [
      { motivo: "nao_muda_produto", fase: "layout" },
      { motivo: "nao_muda_produto", fase: "layout" },
      { motivo: "sem_recomendada", fase: "referencias" },
    ],
    arquivosModificados: [
      { arquivo: "src/theme.css", at: 35_000 }, // antes da aprovação em 36_000 -> não conta
      { arquivo: "src/tokens.ts", at: 55_000 }, // depois da aprovação em 36_000 -> conta
      { arquivo: "src/novo.ts", at: 56_000 }, // arquivo não aprovado -> não conta
    ],
  });

  // KPI principal: 2 "Pedir ajuste" (t=20k/21k deduplicado + t=50k) + 1 mensagem correção + 1 fase reaberta = 4
  assert.equal(rel.kpiPrincipal.ajustesPedidos, 2);
  assert.equal(rel.kpiPrincipal.mensagensCorrecao, 1);
  assert.equal(rel.kpiPrincipal.fasesReabertas, 1);
  assert.equal(rel.kpiPrincipal.totalCorrecoes, 4);
  assert.equal(rel.kpiPrincipal.criteriosEntregues, 4);
  assert.equal(rel.kpiPrincipal.correcoesPorCriterio, 1);

  // Carga do usuário
  assert.equal(rel.cargaUsuario.interacoesBloqueantes, 3); // 3 cartões ask
  assert.equal(rel.cargaUsuario.tempoPrimeiroArtefatoMs, 15_000); // 16_000 - 1_000
  assert.equal(rel.cargaUsuario.custoPorPerguntaRespondida, 0.25); // (0.20 + 0.30) / 2 perguntas respondidas

  // Secundários
  assert.equal(rel.secundarios.rodadasVerificador, 3);
  assert.equal(rel.secundarios.checksFalhosAoEncerrar, 1);
  assert.equal(rel.secundarios.arquivosRegravadosAposAprovacao, 1);
  assert.deepEqual(rel.secundarios.recusasPerguntarPorMotivo, { nao_muda_produto: 2, sem_recomendada: 1 });
  assert.equal(rel.secundarios.taxaAceiteRecomendada, 0.5); // 1 de 2 (Minimalista sim, JSON->CSV não)
  assert.equal(rel.secundarios.taxaSuposicoesCustoBaixo, 0.5); // 2 de 4
  assert.equal(rel.secundarios.suposicoesRevertidas, 2); // s2 e s4
  assert.equal(rel.secundarios.perguntasNaImplementacao, 1); // layout
  assert.equal(rel.secundarios.mudancasDeIdeia, 1); // m5 separada de correções!
});

test("ECON-03: classificarMensagemUsuario separa correção vs mudança de ideia vs neutro com precisão/revocação >= 0,8", () => {
  assert.equal(classificarMensagemUsuario("O botão de enviar está quebrado e dá erro 500"), "correcao");
  assert.equal(classificarMensagemUsuario("Mudei de ideia, quero adicionar também modo escuro"), "mudanca_ideia");
  assert.equal(classificarMensagemUsuario("Aprovado, ficou ótimo e sem erros!"), "neutro");

  const rotuladas: MensagemRotulada[] = [
    // Correções (10)
    { texto: "Isso está quebrado, o botão não funciona", esperado: "correcao" },
    { texto: "Não era isso que eu pedi, ficou errado", esperado: "correcao" },
    { texto: "O layout está desalinhado e cortando no mobile", esperado: "correcao" },
    { texto: "Corrija o erro 500 ao salvar o formulário", esperado: "correcao" },
    { texto: "Faltou validar o campo de email, conserta isso", esperado: "correcao" },
    { texto: "Voltou o bug anterior no menu lateral", esperado: "correcao" },
    { texto: "A cor ficou errada, não seguiu o design system", esperado: "correcao" },
    { texto: "Ainda não resolveu, continua dando erro no teste", esperado: "correcao" },
    { texto: "Os dados sumiram depois de recarregar a página", esperado: "correcao" },
    { texto: "A tela abre em branco e a tabela está duplicada", esperado: "correcao" },
    // Mudanças de ideia (10)
    { texto: "Mudei de ideia, prefiro usar tema escuro agora", esperado: "mudanca_ideia" },
    { texto: "Pensando melhor, vamos trocar o menu lateral por barra no topo", esperado: "mudanca_ideia" },
    { texto: "Na verdade quero adicionar também um filtro por data", esperado: "mudanca_ideia" },
    { texto: "Agora quero mudar o nome do app para Velo", esperado: "mudanca_ideia" },
    { texto: "Esquece o que eu disse antes, vamos fazer diferente", esperado: "mudanca_ideia" },
    { texto: "Resolvi mudar o fluxo: em vez de modal, abre numa página nova", esperado: "mudanca_ideia" },
    { texto: "Decidi incluir login com Google nessa versão também", esperado: "mudanca_ideia" },
    { texto: "Em vez de lista, vamos transformar em kanban", esperado: "mudanca_ideia" },
    { texto: "Quero acrescentar uma nova tela de relatórios que eu não tinha pedido", esperado: "mudanca_ideia" },
    { texto: "Repensando aqui, prefiro usar abas no lugar de cards", esperado: "mudanca_ideia" },
    // Neutras (10)
    { texto: "Pode seguir", esperado: "neutro" },
    { texto: "Aprovado, ficou ótimo e sem erros!", esperado: "neutro" },
    { texto: "Opção 1, a recomendada", esperado: "neutro" },
    { texto: "Qual banco você sugere?", esperado: "neutro" },
    { texto: "Sim, pode continuar", esperado: "neutro" },
    { texto: "Ok, obrigado! Não deu nenhum erro aqui.", esperado: "neutro" },
    { texto: "Quanto custou até agora?", esperado: "neutro" },
    { texto: "Mostra o plano da API", esperado: "neutro" },
    { texto: "Beleza, vamos para a próxima fase", esperado: "neutro" },
    { texto: "Quem vai usar são pequenos escritórios de contabilidade", esperado: "neutro" },
  ];

  const met = calcularPrecisaoRevocacao(rotuladas);
  assert.equal(met.total, 30);
  assert.ok((met.precisao ?? 0) >= 0.8, `precisão correção esperada >= 0.8, obtida ${met.precisao}; erros: ${JSON.stringify(met.erros)}`);
  assert.ok((met.revocacao ?? 0) >= 0.8, `revocação correção esperada >= 0.8, obtida ${met.revocacao}; erros: ${JSON.stringify(met.erros)}`);
  assert.ok((met.porClasse.mudanca_ideia.precisao ?? 0) >= 0.8);
  assert.ok((met.porClasse.mudanca_ideia.revocacao ?? 0) >= 0.8);
  assert.ok((met.acuracia ?? 0) >= 0.9);
});

// ---------------------------------------------------------------- ECON-12

function entradaCompleta(over: Partial<LedgerEntrada> = {}): LedgerEntrada {
  return {
    id: "perfil-teste",
    nome: "Perfil de teste",
    versao: "2",
    hipotese: "Aumentar timeout do comando reduz falhas em tarefas longas.",
    controle: "perfil-v17 (v17)",
    desenho: "pareado",
    efeitoMinimo: "+15 pp em h2/h6/h9 sem elevar custo por sucesso",
    nCalculado: 30,
    fonteCusto: "table",
    orcamentoUsd: 4.5,
    regraParada: "Parar se custo ultrapassar US$ 4,50 ou após 30 execuções.",
    regraDecisao: "Promover se acerto >= 25/30 e custo por sucesso <= US$ 0,062.",
    resultado: {
      n: 30,
      falhas: 4,
      timeouts: 0,
      faixa: "26/30 (86,7%, IC 95% 70%–95%) vs 21/30 (70%)",
      custoObservadoUsd: 1.56,
    },
    decisao: "promover",
    assinaturaHumana: "Breno",
    data: "2026-12-18",
    ...over,
  };
}

test("ECON-12: ledger incompleto ou inválido é recusado; ledger completo permite promoção por versão", () => {
  // Validação direta: completa passa
  const ok = validarEntradaLedger(entradaCompleta());
  assert.equal(ok.valido, true);
  assert.deepEqual(ok.erros, []);

  // Incompleta: vários campos ausentes/inválidos
  const ruim = validarEntradaLedger({
    hipotese: "",
    controle: "v17",
    desenho: "pareado",
    efeitoMinimo: "",
    nCalculado: 0,
    fonteCusto: "misturada",
    orcamentoUsd: -5,
    regraParada: "",
    regraDecisao: "promover",
    resultado: { n: 10, falhas: 12, timeouts: -1, faixa: "" },
    decisao: "promover",
    assinaturaHumana: "bot",
    data: "18/12/2026",
  });
  assert.equal(ruim.valido, false);
  const msg = ruim.erros.join(" | ");
  assert.match(msg, /hipotese/);
  assert.match(msg, /efeitoMinimo/);
  assert.match(msg, /nCalculado/);
  assert.match(msg, /fonteCusto/);
  assert.match(msg, /orcamentoUsd/);
  assert.match(msg, /regraParada/);
  assert.match(msg, /resultado\.falhas/);
  assert.match(msg, /resultado\.timeouts/);
  assert.match(msg, /resultado\.faixa/);
  assert.match(msg, /assinaturaHumana/);
  assert.match(msg, /data/);

  // Sem arquivo ledger.yaml -> recusado
  const pastaVazia = tmp("armes-ledger-vazio-");
  assert.equal(lerLedger(pastaVazia).existe, false);
  assert.equal(podePromoverTecnica(pastaVazia).pode, false);

  // Só entrada "descartar" -> recusado para promoção
  const pastaDescarte = tmp("armes-ledger-desc-");
  writeFileSync(join(pastaDescarte, "ledger.yaml"), stringify([entradaCompleta({ decisao: "descartar" })]));
  const rDesc = podePromoverTecnica(pastaDescarte);
  assert.equal(rDesc.pode, false);
  assert.match(rDesc.motivos[0], /nenhuma entrada com decisao "promover"/);

  // Entrada "promover" incompleta -> recusada
  const pastaInc = tmp("armes-ledger-inc-");
  const semAssinatura: Record<string, unknown> = { ...entradaCompleta() };
  delete semAssinatura.assinaturaHumana;
  writeFileSync(join(pastaInc, "ledger.yaml"), stringify({ tecnica: "perfil-teste", entradas: [semAssinatura] }));
  const rInc = podePromoverTecnica(pastaInc, "2");
  assert.equal(rInc.pode, false);
  assert.match(rInc.motivos.join(" | "), /assinaturaHumana/);

  // Ledger completo (formato objeto com `entradas`) -> aceito para versão 2, recusado para versão 3
  const pastaOk = tmp("armes-ledger-ok-");
  mkdirSync(pastaOk, { recursive: true });
  writeFileSync(
    join(pastaOk, "ledger.yaml"),
    stringify({
      tecnica: "perfil-teste",
      entradas: [entradaCompleta({ versao: "1", decisao: "manter-controle" }), entradaCompleta({ versao: "2", decisao: "promover" })],
    }),
  );
  const rOk = podePromoverTecnica(pastaOk, "2");
  assert.equal(rOk.pode, true);
  assert.equal(rOk.entrada?.assinaturaHumana, "Breno");
  assert.equal(podePromoverTecnica(pastaOk, "3").pode, false);
});

test("ECON-12: gerarMarkdownNegativos filtra promovidas e docs/NEGATIVOS.md cobre os 6 experimentos históricos", () => {
  const md = gerarMarkdownNegativos([
    entradaCompleta({ id: "t-ok", nome: "Promovida", decisao: "promover" }),
    entradaCompleta({
      id: "v18",
      nome: "v18 — parada rígida",
      decisao: "manter-controle",
      resultado: { n: 30, falhas: 15, timeouts: 0, faixa: "15/30 vs 21/30" },
      licao: "Não endurecer parada sem classificador.",
    }),
    entradaCompleta({
      id: "show-budget",
      nome: "showBudget por turno",
      decisao: "descartar",
      resultado: { n: 27, falhas: 12, timeouts: 0, faixa: "56% e custo 2,8x" },
    }),
  ]);
  assert.match(md, /# Experimentos negativos/);
  assert.doesNotMatch(md, /Promovida/);
  assert.match(md, /v18 — parada rígida/);
  assert.match(md, /showBudget por turno/);
  assert.match(md, /15\/30 vs 21\/30/);
  assert.match(md, /Não endurecer parada sem classificador/);

  // Conferência do docs/NEGATIVOS.md entregue no repositório
  const negativosPath = resolve(ROOT, "docs", "NEGATIVOS.md");
  assert.ok(existsSync(negativosPath), "docs/NEGATIVOS.md deve existir");
  const doc = readFileSync(negativosPath, "utf8");
  assert.match(doc, /Poda do histórico/i);
  assert.match(doc, /28% a \+45%|28% a 45%/);
  assert.match(doc, /showBudget/);
  assert.match(doc, /2,8×|2,8x/);
  assert.match(doc, /v18/);
  assert.match(doc, /15\/30/);
  assert.match(doc, /21\/30/);
  assert.match(doc, /v19/);
  assert.match(doc, /AUC\s*=?\s*0,50/i);
  assert.match(doc, /58%/);
});
