import { STATUS_CONVERSA, totalTokensPrompt, type MedicaoAgente, type MedicaoRegistro, type Metricas } from "./metricas.js";

/**
 * Livro de custo por componente e guarda de regressão (ECON-02).
 * Agrega `metricas_execucoes` e `metricas_agentes` sem dupla contagem por projeto, bancada, fase, papel, rodada e
 * gatilho, responde "por que custou isso?" sem LLM e compara dois recortes contra um limite percentual de regressão.
 */

export interface FiltroCustos {
  projeto?: string;
  bancada?: string;
}

export interface AgregadoCusto {
  chave: string;
  custoUsd: number;
  custoTabelaUsd: number;
  /** participação percentual sobre o custo total (0 a 100) */
  pct: number;
  execucoes: number;
  turnos: number;
  tokensInput: number;
  tokensOutput: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface ParticipacaoPapel {
  papel: string;
  custoUsd: number;
  custoTabelaUsd: number;
  /** participação percentual sobre o custo total (0 a 100) */
  pct: number;
  chamadas: number;
  turnos: number;
}

export interface ExecucaoSemEntrega {
  run: string;
  projeto: string;
  bancada?: string;
  custoUsd: number;
  status: string;
  motivo: "sem_alteracoes" | "falha";
}

export interface RelatorioCustos {
  filtro: FiltroCustos;
  totalUsd: number;
  totalTabelaUsd: number;
  totalProvedorUsd: number;
  execucoes: number;
  entregas: number;
  custoPorEntrega: number | null;
  custoVerificacaoUsd: number;
  rodadasVerificador: number;
  retomadas: number;
  custoRetomadasUsd: number;
  execucoesSemEntrega: ExecucaoSemEntrega[];
  custoSemEntregaUsd: number;
  taxaCacheTokens: number | null;
  /** percentual do custo total atribuído a um papel em `metricas_agentes` (0 a 100; meta: 100) */
  atribuidoPct: number;
  naoAtribuidoUsd: number;
  participacaoPorPapel: ParticipacaoPapel[];
  porProjeto: Record<string, AgregadoCusto>;
  porBancada: Record<string, AgregadoCusto>;
  porFase: Record<string, AgregadoCusto>;
  porPapel: Record<string, AgregadoCusto>;
  porRodada: Record<string, AgregadoCusto>;
  porGatilho: Record<string, AgregadoCusto>;
}

export type SnapshotCusto = Pick<RelatorioCustos, "totalUsd"> &
  Partial<Pick<RelatorioCustos, "custoPorEntrega" | "taxaCacheTokens" | "porPapel" | "execucoes" | "entregas">>;

export interface VariacaoPapel {
  papel: string;
  antesUsd: number;
  depoisUsd: number;
  diferencaUsd: number;
  variacaoPct: number | null;
}

export interface ComparacaoCustos {
  regressao: boolean;
  variacaoPct: number;
  motivo: string;
  detalhes: {
    antesUsd: number;
    depoisUsd: number;
    diferencaUsd: number;
    limitePct: number;
    custoPorEntregaAntes: number | null;
    custoPorEntregaDepois: number | null;
    variacaoPorEntregaPct: number | null;
    taxaCacheAntes: number | null;
    taxaCacheDepois: number | null;
    variacaoPorPapel: VariacaoPapel[];
  };
}

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const r3 = (n: number) => Math.round(n * 1e3) / 1e3;
const r2 = (n: number) => Math.round(n * 1e2) / 1e2;

const PAPEIS_VERIFICACAO = new Set(["verificador", "revisor", "verifier", "reviewer"]);

interface BucketRaw {
  chave: string;
  custoUsd: number;
  custoTabelaUsd: number;
  execucoes: number;
  turnos: number;
  tokensInput: number;
  tokensOutput: number;
  cacheRead: number;
  cacheWrite: number;
}

function addBucket(
  map: Map<string, BucketRaw>,
  chave: string,
  item: {
    custo: number;
    custoTabela?: number;
    execucoes?: number;
    turnos?: number;
    tokensInput?: number;
    tokensOutput?: number;
    cacheRead?: number;
    cacheWrite?: number;
  },
) {
  let b = map.get(chave);
  if (!b) {
    b = { chave, custoUsd: 0, custoTabelaUsd: 0, execucoes: 0, turnos: 0, tokensInput: 0, tokensOutput: 0, cacheRead: 0, cacheWrite: 0 };
    map.set(chave, b);
  }
  b.custoUsd += item.custo;
  b.custoTabelaUsd += item.custoTabela ?? 0;
  b.execucoes += item.execucoes ?? 1;
  b.turnos += item.turnos ?? 0;
  b.tokensInput += item.tokensInput ?? 0;
  b.tokensOutput += item.tokensOutput ?? 0;
  b.cacheRead += item.cacheRead ?? 0;
  b.cacheWrite += item.cacheWrite ?? 0;
}

function finalizeBuckets(map: Map<string, BucketRaw>, totalUsd: number): Record<string, AgregadoCusto> {
  const out: Record<string, AgregadoCusto> = {};
  const sorted = [...map.values()].sort((a, b) => b.custoUsd - a.custoUsd || a.chave.localeCompare(b.chave));
  for (const b of sorted) {
    out[b.chave] = {
      chave: b.chave,
      custoUsd: r6(b.custoUsd),
      custoTabelaUsd: r6(b.custoTabelaUsd),
      pct: totalUsd > 0 ? r2((b.custoUsd / totalUsd) * 100) : 0,
      execucoes: b.execucoes,
      turnos: b.turnos,
      tokensInput: b.tokensInput,
      tokensOutput: b.tokensOutput,
      cacheRead: b.cacheRead,
      cacheWrite: b.cacheWrite,
    };
  }
  return out;
}

function isVerificacaoAgente(a: MedicaoAgente): boolean {
  return PAPEIS_VERIFICACAO.has(a.papel.toLowerCase()) || a.gatilho === "verificacao";
}

/**
 * Agrega `metricas_execucoes` + `metricas_agentes` em um relatório consolidado de custos por componente.
 */
export function relatorioCustos(metricas: Metricas, filtro: FiltroCustos = {}): RelatorioCustos {
  const execs: MedicaoRegistro[] = metricas.listarExecucoes({
    ...(filtro.projeto !== undefined ? { projeto: filtro.projeto } : {}),
    ...(filtro.bancada !== undefined ? { bancada: filtro.bancada } : {}),
  });
  const agentes: MedicaoAgente[] = metricas.listarAgentes({
    ...(filtro.projeto !== undefined ? { projeto: filtro.projeto } : {}),
    ...(filtro.bancada !== undefined ? { bancada: filtro.bancada } : {}),
  });

  const agentesPorRun = new Map<string, MedicaoAgente[]>();
  for (const a of agentes) {
    const arr = agentesPorRun.get(a.runId) ?? [];
    arr.push(a);
    agentesPorRun.set(a.runId, arr);
  }

  const execRuns = new Set<string>(execs.map((e) => e.run));

  const porProjetoMap = new Map<string, BucketRaw>();
  const porBancadaMap = new Map<string, BucketRaw>();
  const porFaseMap = new Map<string, BucketRaw>();
  const porPapelMap = new Map<string, BucketRaw>();
  const porRodadaMap = new Map<string, BucketRaw>();
  const porGatilhoMap = new Map<string, BucketRaw>();

  let totalUsd = 0;
  let totalTabelaUsd = 0;
  let totalProvedorUsd = 0;
  let entregas = 0;
  let custoVerificacaoUsd = 0;
  let rodadasVerificador = 0;
  let retomadas = 0;
  let custoRetomadasUsd = 0;
  let promptTokens = 0;
  let cacheReadTokens = 0;
  let custoAtribuidoUsd = 0;
  const execucoesSemEntrega: ExecucaoSemEntrega[] = [];

  for (const e of execs) {
    const runAgentes = agentesPorRun.get(e.run) ?? [];
    const somaAgTabela = runAgentes.reduce((s, a) => s + (a.custoTabela ?? 0), 0);
    const temAgTabela = runAgentes.some((a) => a.custoTabela != null);
    const tabelaRun = e.custoTabela != null ? e.custoTabela : temAgTabela ? somaAgTabela : 0;
    const provRun = e.custoProvedor != null ? e.custoProvedor : e.fonteCusto === "provider" ? e.custo : 0;

    totalUsd += e.custo;
    totalTabelaUsd += tabelaRun;
    totalProvedorUsd += provRun;

    const pTok = totalTokensPrompt(e.tokensInput ?? 0, e.cacheRead ?? 0, e.cacheWrite ?? 0);
    if (pTok > 0) {
      promptTokens += pTok;
      cacheReadTokens += e.cacheRead ?? 0;
    } else if (runAgentes.length) {
      for (const a of runAgentes) {
        promptTokens += totalTokensPrompt(a.tokensInput ?? 0, a.cacheRead ?? 0, a.cacheWrite ?? 0);
        cacheReadTokens += a.cacheRead ?? 0;
      }
    }

    const entregue = e.sucesso && !e.semAlteracoes;
    if (e.status === STATUS_CONVERSA) {
      // conversa com o chefe: entra no custo, não é entrega nem perda
    } else if (entregue) {
      entregas++;
    } else if (e.custo > 0) {
      execucoesSemEntrega.push({
        run: e.run,
        projeto: e.projeto,
        ...(e.bancada ? { bancada: e.bancada } : {}),
        custoUsd: r6(e.custo),
        status: e.status,
        motivo: e.semAlteracoes ? "sem_alteracoes" : "falha",
      });
    }

    // Verificação (sem dupla contagem entre campo agregado da execução e linhas de agentes)
    const agVerif = runAgentes.filter(isVerificacaoAgente);
    const custoVerifRun =
      (e.custoVerificacao ?? 0) > 0
        ? (e.custoVerificacao ?? 0)
        : agVerif.length > 0
          ? agVerif.reduce((s, a) => s + a.custo, 0)
          : e.gatilho === "verificacao"
            ? e.custo
            : 0;
    custoVerificacaoUsd += custoVerifRun;

    const rodadasAgVerif = agVerif.length;
    rodadasVerificador += Math.max(e.rodadasVerificador ?? 0, rodadasAgVerif);

    // Retomadas
    if (e.gatilho === "retomada") {
      retomadas++;
      custoRetomadasUsd += e.custo;
    } else {
      const agRet = runAgentes.filter((a) => a.gatilho === "retomada");
      if (agRet.length) {
        retomadas += agRet.length;
        custoRetomadasUsd += agRet.reduce((s, a) => s + a.custo, 0);
      }
    }

    // Dimensões de nível execução (projeto, bancada)
    addBucket(porProjetoMap, e.projeto, {
      custo: e.custo,
      custoTabela: tabelaRun,
      turnos: e.turnos,
      tokensInput: e.tokensInput,
      tokensOutput: e.tokensOutput,
      cacheRead: e.cacheRead,
      cacheWrite: e.cacheWrite,
    });
    addBucket(porBancadaMap, e.bancada ?? (e.origem === "chat" ? "chat" : "(sem bancada)"), {
      custo: e.custo,
      custoTabela: tabelaRun,
      turnos: e.turnos,
      tokensInput: e.tokensInput,
      tokensOutput: e.tokensOutput,
      cacheRead: e.cacheRead,
      cacheWrite: e.cacheWrite,
    });

    // Dimensões detalhadas (fase, papel, rodada, gatilho): usa `metricas_agentes` quando presentes; fallback na execução sem inventar papel
    if (runAgentes.length > 0) {
      for (const a of runAgentes) {
        custoAtribuidoUsd += a.custo;
        addBucket(porPapelMap, a.papel, {
          custo: a.custo,
          custoTabela: a.custoTabela,
          turnos: a.turnos,
          tokensInput: a.tokensInput,
          tokensOutput: a.tokensOutput,
          cacheRead: a.cacheRead,
          cacheWrite: a.cacheWrite,
        });
        addBucket(porFaseMap, a.fase ?? e.fase ?? "(sem fase)", {
          custo: a.custo,
          custoTabela: a.custoTabela,
          turnos: a.turnos,
          tokensInput: a.tokensInput,
          tokensOutput: a.tokensOutput,
          cacheRead: a.cacheRead,
          cacheWrite: a.cacheWrite,
        });
        addBucket(porRodadaMap, String(a.rodada ?? 0), {
          custo: a.custo,
          custoTabela: a.custoTabela,
          turnos: a.turnos,
          tokensInput: a.tokensInput,
          tokensOutput: a.tokensOutput,
          cacheRead: a.cacheRead,
          cacheWrite: a.cacheWrite,
        });
        addBucket(porGatilhoMap, a.gatilho ?? e.gatilho ?? e.origem, {
          custo: a.custo,
          custoTabela: a.custoTabela,
          turnos: a.turnos,
          tokensInput: a.tokensInput,
          tokensOutput: a.tokensOutput,
          cacheRead: a.cacheRead,
          cacheWrite: a.cacheWrite,
        });
      }
    } else {
      addBucket(porFaseMap, e.fase ?? "(sem fase)", {
        custo: e.custo,
        custoTabela: tabelaRun,
        turnos: e.turnos,
        tokensInput: e.tokensInput,
        tokensOutput: e.tokensOutput,
        cacheRead: e.cacheRead,
        cacheWrite: e.cacheWrite,
      });
      addBucket(porRodadaMap, "0", {
        custo: e.custo,
        custoTabela: tabelaRun,
        turnos: e.turnos,
        tokensInput: e.tokensInput,
        tokensOutput: e.tokensOutput,
        cacheRead: e.cacheRead,
        cacheWrite: e.cacheWrite,
      });
      addBucket(porGatilhoMap, e.gatilho ?? e.origem, {
        custo: e.custo,
        custoTabela: tabelaRun,
        turnos: e.turnos,
        tokensInput: e.tokensInput,
        tokensOutput: e.tokensOutput,
        cacheRead: e.cacheRead,
        cacheWrite: e.cacheWrite,
      });
    }
  }

  // Agentes órfãos (registrados sem linha correspondente em metricas_execucoes)
  let execucoesTotal = execs.length;
  for (const [runId, orphanAgentes] of agentesPorRun.entries()) {
    if (execRuns.has(runId)) continue;
    execucoesTotal++;
    for (const a of orphanAgentes) {
      totalUsd += a.custo;
      totalTabelaUsd += a.custoTabela ?? 0;
      custoAtribuidoUsd += a.custo;
      promptTokens += totalTokensPrompt(a.tokensInput ?? 0, a.cacheRead ?? 0, a.cacheWrite ?? 0);
      cacheReadTokens += a.cacheRead ?? 0;
      if (isVerificacaoAgente(a)) {
        custoVerificacaoUsd += a.custo;
        rodadasVerificador++;
      }
      if (a.gatilho === "retomada") {
        retomadas++;
        custoRetomadasUsd += a.custo;
      }
      addBucket(porProjetoMap, a.projeto, {
        custo: a.custo,
        custoTabela: a.custoTabela,
        turnos: a.turnos,
        tokensInput: a.tokensInput,
        tokensOutput: a.tokensOutput,
        cacheRead: a.cacheRead,
        cacheWrite: a.cacheWrite,
      });
      addBucket(porBancadaMap, a.bancada ?? "(sem bancada)", {
        custo: a.custo,
        custoTabela: a.custoTabela,
        turnos: a.turnos,
        tokensInput: a.tokensInput,
        tokensOutput: a.tokensOutput,
        cacheRead: a.cacheRead,
        cacheWrite: a.cacheWrite,
      });
      addBucket(porFaseMap, a.fase ?? "(sem fase)", {
        custo: a.custo,
        custoTabela: a.custoTabela,
        turnos: a.turnos,
        tokensInput: a.tokensInput,
        tokensOutput: a.tokensOutput,
        cacheRead: a.cacheRead,
        cacheWrite: a.cacheWrite,
      });
      addBucket(porPapelMap, a.papel, {
        custo: a.custo,
        custoTabela: a.custoTabela,
        turnos: a.turnos,
        tokensInput: a.tokensInput,
        tokensOutput: a.tokensOutput,
        cacheRead: a.cacheRead,
        cacheWrite: a.cacheWrite,
      });
      addBucket(porRodadaMap, String(a.rodada ?? 0), {
        custo: a.custo,
        custoTabela: a.custoTabela,
        turnos: a.turnos,
        tokensInput: a.tokensInput,
        tokensOutput: a.tokensOutput,
        cacheRead: a.cacheRead,
        cacheWrite: a.cacheWrite,
      });
      addBucket(porGatilhoMap, a.gatilho ?? "(sem gatilho)", {
        custo: a.custo,
        custoTabela: a.custoTabela,
        turnos: a.turnos,
        tokensInput: a.tokensInput,
        tokensOutput: a.tokensOutput,
        cacheRead: a.cacheRead,
        cacheWrite: a.cacheWrite,
      });
    }
  }

  const porProjeto = finalizeBuckets(porProjetoMap, totalUsd);
  const porBancada = finalizeBuckets(porBancadaMap, totalUsd);
  const porFase = finalizeBuckets(porFaseMap, totalUsd);
  const porPapel = finalizeBuckets(porPapelMap, totalUsd);
  const porRodada = finalizeBuckets(porRodadaMap, totalUsd);
  const porGatilho = finalizeBuckets(porGatilhoMap, totalUsd);

  const participacaoPorPapel: ParticipacaoPapel[] = Object.values(porPapel).map((p) => ({
    papel: p.chave,
    custoUsd: p.custoUsd,
    custoTabelaUsd: p.custoTabelaUsd,
    pct: p.pct,
    chamadas: p.execucoes,
    turnos: p.turnos,
  }));

  const atribuidoPct = totalUsd > 0 ? Math.min(100, r2((custoAtribuidoUsd / totalUsd) * 100)) : 0;
  const naoAtribuidoUsd = r6(Math.max(0, totalUsd - custoAtribuidoUsd));
  const custoSemEntregaUsd = r6(execucoesSemEntrega.reduce((s, e) => s + e.custoUsd, 0));

  return {
    filtro: { ...filtro },
    totalUsd: r6(totalUsd),
    totalTabelaUsd: r6(totalTabelaUsd),
    totalProvedorUsd: r6(totalProvedorUsd),
    execucoes: execucoesTotal,
    entregas,
    custoPorEntrega: entregas > 0 ? r6(totalUsd / entregas) : null,
    custoVerificacaoUsd: r6(custoVerificacaoUsd),
    rodadasVerificador,
    retomadas,
    custoRetomadasUsd: r6(custoRetomadasUsd),
    execucoesSemEntrega,
    custoSemEntregaUsd,
    taxaCacheTokens: promptTokens > 0 ? r3(Math.min(1, cacheReadTokens / promptTokens)) : null,
    atribuidoPct,
    naoAtribuidoUsd,
    participacaoPorPapel,
    porProjeto,
    porBancada,
    porFase,
    porPapel,
    porRodada,
    porGatilho,
  };
}

/**
 * Guarda de regressão de custo: compara dois relatórios (antes e depois) contra um limite percentual (padrão 10%).
 * Acusa `regressao: true` se a variação percentual do custo total superar `limitePct`.
 */
export function compararCustos(antes: SnapshotCusto, depois: SnapshotCusto, limitePct = 10): ComparacaoCustos {
  const antesUsd = r6(antes.totalUsd);
  const depoisUsd = r6(depois.totalUsd);
  const diferencaUsd = r6(depoisUsd - antesUsd);

  let variacaoPct = 0;
  let regressao = false;
  if (antesUsd === 0) {
    if (depoisUsd > 0) {
      variacaoPct = 100;
      regressao = true;
    } else {
      variacaoPct = 0;
      regressao = false;
    }
  } else {
    variacaoPct = r2(((depoisUsd - antesUsd) / antesUsd) * 100);
    regressao = variacaoPct > limitePct;
  }

  const cpeAntes = antes.custoPorEntrega ?? null;
  const cpeDepois = depois.custoPorEntrega ?? null;
  const variacaoPorEntregaPct =
    cpeAntes != null && cpeAntes > 0 && cpeDepois != null ? r2(((cpeDepois - cpeAntes) / cpeAntes) * 100) : null;

  const papeis = new Set<string>([...Object.keys(antes.porPapel ?? {}), ...Object.keys(depois.porPapel ?? {})]);
  const variacaoPorPapel: VariacaoPapel[] = [...papeis]
    .map((papel) => {
      const a = r6(antes.porPapel?.[papel]?.custoUsd ?? 0);
      const d = r6(depois.porPapel?.[papel]?.custoUsd ?? 0);
      const dif = r6(d - a);
      const pct = a > 0 ? r2(((d - a) / a) * 100) : d > 0 ? 100 : 0;
      return { papel, antesUsd: a, depoisUsd: d, diferencaUsd: dif, variacaoPct: pct };
    })
    .sort((x, y) => y.diferencaUsd - x.diferencaUsd);

  const maiorAlta = variacaoPorPapel.find((p) => p.diferencaUsd > 0);

  let motivo: string;
  if (antesUsd === 0 && depoisUsd === 0) {
    motivo = "Sem variação de custo (ambos US$ 0.0000).";
  } else if (antesUsd === 0 && depoisUsd > 0) {
    motivo = `Regressão de custo: passou de US$ 0.0000 para US$ ${depoisUsd.toFixed(4)} (base zerada, limite ${limitePct}%).`;
  } else if (regressao) {
    const extra = maiorAlta ? ` Maior alta: ${maiorAlta.papel} (+US$ ${maiorAlta.diferencaUsd.toFixed(4)}).` : "";
    motivo = `Regressão de custo: subiu ${variacaoPct.toFixed(1)}% (de US$ ${antesUsd.toFixed(4)} para US$ ${depoisUsd.toFixed(4)}), acima do limite de ${limitePct}%.${extra}`;
  } else if (variacaoPct > 0) {
    motivo = `Dentro do limite: subiu ${variacaoPct.toFixed(1)}% (de US$ ${antesUsd.toFixed(4)} para US$ ${depoisUsd.toFixed(4)}; limite ${limitePct}%).`;
  } else if (variacaoPct < 0) {
    motivo = `Redução de custo: caiu ${Math.abs(variacaoPct).toFixed(1)}% (de US$ ${antesUsd.toFixed(4)} para US$ ${depoisUsd.toFixed(4)}).`;
  } else {
    motivo = `Custo estável em US$ ${antesUsd.toFixed(4)} (variação 0.0%).`;
  }

  return {
    regressao,
    variacaoPct,
    motivo,
    detalhes: {
      antesUsd,
      depoisUsd,
      diferencaUsd,
      limitePct,
      custoPorEntregaAntes: cpeAntes,
      custoPorEntregaDepois: cpeDepois,
      variacaoPorEntregaPct,
      taxaCacheAntes: antes.taxaCacheTokens ?? null,
      taxaCacheDepois: depois.taxaCacheTokens ?? null,
      variacaoPorPapel,
    },
  };
}

/**
 * Gera um resumo curto e factual em português para o chefe responder "por que custou isso?" sem chamar LLM.
 */
export function resumoCustosParaChefe(relatorio: RelatorioCustos): string {
  if (relatorio.execucoes === 0 && relatorio.totalUsd === 0) {
    return "Ainda não há medições de custo registradas para este recorte.";
  }

  const linhas: string[] = [];
  const tabelaInfo = relatorio.totalTabelaUsd > 0 ? ` (tabela: US$ ${relatorio.totalTabelaUsd.toFixed(4)})` : "";
  const entregaInfo =
    relatorio.custoPorEntrega != null
      ? `${relatorio.entregas} ${relatorio.entregas === 1 ? "entrega" : "entregas"}, média US$ ${relatorio.custoPorEntrega.toFixed(4)}/entrega`
      : "nenhuma entrega concluída";
  linhas.push(
    `Total: US$ ${relatorio.totalUsd.toFixed(4)}${tabelaInfo} em ${relatorio.execucoes} ${relatorio.execucoes === 1 ? "execução" : "execuções"} (${entregaInfo}).`,
  );

  if (relatorio.participacaoPorPapel.length > 0) {
    const partes = relatorio.participacaoPorPapel
      .slice(0, 5)
      .map((p) => `${p.papel} ${p.pct.toFixed(1)}% (US$ ${p.custoUsd.toFixed(4)})`);
    const atribuicao = relatorio.atribuidoPct < 100 ? ` · atribuído: ${relatorio.atribuidoPct.toFixed(1)}%` : "";
    linhas.push(`Por papel: ${partes.join(", ")}${atribuicao}.`);
  } else if (relatorio.totalUsd > 0) {
    linhas.push(`Atribuição por papel: 0% (US$ ${relatorio.naoAtribuidoUsd.toFixed(4)} sem detalhamento de agente).`);
  }

  const extras: string[] = [];
  if (relatorio.custoVerificacaoUsd > 0 || relatorio.rodadasVerificador > 0) {
    extras.push(`verificação US$ ${relatorio.custoVerificacaoUsd.toFixed(4)} (${relatorio.rodadasVerificador} ${relatorio.rodadasVerificador === 1 ? "rodada" : "rodadas"})`);
  }
  if (relatorio.retomadas > 0) {
    extras.push(`${relatorio.retomadas} ${relatorio.retomadas === 1 ? "retomada" : "retomadas"} (US$ ${relatorio.custoRetomadasUsd.toFixed(4)})`);
  }
  if (relatorio.execucoesSemEntrega.length > 0) {
    extras.push(
      `${relatorio.execucoesSemEntrega.length} ${relatorio.execucoesSemEntrega.length === 1 ? "execução" : "execuções"} sem entrega (US$ ${relatorio.custoSemEntregaUsd.toFixed(4)})`,
    );
  }
  if (extras.length > 0) {
    linhas.push(`Destaques: ${extras.join("; ")}.`);
  }

  if (relatorio.taxaCacheTokens !== null) {
    linhas.push(`Cache de prompt: ${(relatorio.taxaCacheTokens * 100).toFixed(1)}% dos tokens lidos do cache.`);
  }

  return linhas.join("\n");
}
