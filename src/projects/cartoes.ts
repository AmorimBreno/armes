/**
 * Motor puro de cartões pós-execução (CHEF-21, INC-04, INC-21).
 * Centraliza opções, validação da regra 1 (dois botões, recomendada obrigatória),
 * sobrevivência ao reinício do app (`reconcile`) e frases em linguagem do usuário.
 */
import type { StopKind, VerificacaoResultado } from "../core/types.js";
import type { Ask } from "./store.js";

export const OPC_CONTINUAR = "Continuar de onde parou";
export const OPC_PARAR_AQUI = "Parar aqui";
export const OPC_PEDIR_CORRECAO = "Pedir correção";
export const OPC_ACEITAR_ASSIM = "Aceitar assim";
export const OPC_APROVAR_PLANO = "Aprovar";
export const OPC_PEDIR_AJUSTE_PLANO = "Pedir ajuste";
/** "Retomar a execução interrompida?": não é um plano, então não há o que ajustar */
export const OPC_RETOMAR = "Retomar";
export const OPC_ENCERRAR = "Encerrar";
export const OPC_RESOLVER_BANCADA = "Pedir à bancada que resolva";
export const OPC_SEGUIR_ASSIM = "Seguir mesmo assim";
export const OPC_MANTER = "Manter";
export const OPC_DESFAZER = "Desfazer";

/** Cartões que não dependem de uma execução aberta em memória: sobrevivem ao fechar e reabrir o app (CHEF-21). */
export const KINDS_POS_EXECUCAO = new Set<Ask["kind"]>([
  "question",
  "phase",
  "parada",
  "conferencia",
  "portao",
  "verificacao",
]);

export function ehCartaoPosExecucao(kind: Ask["kind"]): boolean {
  return KINDS_POS_EXECUCAO.has(kind);
}

/** Kinds que exigem `recomendada` marcada (regra 1 da seção 5, CHEF-21). */
const EXIGE_RECOMENDADA = new Set<Ask["kind"]>(["phase", "parada", "conferencia", "portao", "verificacao"]);

/** Valida invariantes estruturais de um cartão antes de salvá-lo. */
export function validarCartao(ask: Ask): string | null {
  if (!ask.opts.length) return "cartão sem opções";
  if (EXIGE_RECOMENDADA.has(ask.kind)) {
    if (!ask.recomendada || !ask.opts.includes(ask.recomendada)) {
      return `cartão ${ask.kind} precisa de recomendada entre as opções`;
    }
  }
  return null;
}

/** Retomada automática (1×): só para maxTurns, time e erro transitório do provedor; NUNCA para usd, repeat nem mes (INC-21). */
export function podeRetomarAutomaticamente(stopKind: StopKind | undefined, retomadas = 0, maxRetomadas = 1): boolean {
  if (retomadas >= maxRetomadas) return false;
  return stopKind === "maxTurns" || stopKind === "time" || stopKind === "provider";
}

/** Frase em linguagem humana para o motivo da parada (nunca expõe `stopKind` cru). */
export function motivoParadaLegivel(stopKind: StopKind | undefined, stopReason?: string): string {
  switch (stopKind) {
    case "usd":
      return "A execução atingiu a trava de segurança de gasto desta etapa.";
    case "mes":
      // o motivo já vem pronto da sessão, com o valor do limite e o resultado da conferência
      return stopReason ?? "O limite do mês acabou. O que foi gravado continua na pasta.";
    case "repeat":
      return "O agente repetiu a mesma falha sem avançar.";
    case "maxTurns":
      return "O agente atingiu o limite de turnos antes de entregar.";
    case "iterations":
      return "A execução atingiu o limite máximo de chamadas ao modelo.";
    case "time":
      return "A execução atingiu o limite de tempo ativo.";
    case "provider":
      return "O provedor do modelo falhou ou limitou as chamadas.";
    case "check-fail":
      return "A conferência automática não passou nas tentativas disponíveis.";
    case "user":
      return "A execução foi interrompida por você.";
    default:
      return stopReason ? `A execução parou antes de concluir (${stopReason}).` : "A execução parou antes de concluir.";
  }
}

export function montarCartaoParada(o: {
  id: string;
  benchId: string;
  benchName: string;
  stopKind: StopKind;
  stopReason?: string;
  /** frase pronta para o usuário no lugar da frase do `stopKind` */
  motivo?: string;
  custo?: string;
  arquivos?: string[];
}): { texto: string; ask: Ask } {
  const motivo = o.motivo ?? motivoParadaLegivel(o.stopKind, o.stopReason);
  const opts = [OPC_CONTINUAR, OPC_PARAR_AQUI];
  const arqs = (o.arquivos ?? []).slice(-8);
  const custoTxt = o.custo ?? "US$ 0,00";
  const texto = [
    `${o.benchName} parou antes de concluir.`,
    motivo,
    `Gasto até aqui: ${custoTxt}.${arqs.length ? ` Arquivos alterados: ${arqs.join(", ")}.` : ""}`,
  ].join("\n\n");
  const ask: Ask = {
    q: `${o.benchName} parou antes de concluir. Como seguir?`,
    opts,
    recomendada: OPC_CONTINUAR,
    picked: null,
    kind: "parada",
    ref: o.id,
    pending: true,
    bench: o.benchId,
    stopKind: o.stopKind,
    custo: custoTxt,
    ...(o.stopReason ? { detalhe: o.stopReason } : {}),
    ...(arqs.length ? { arquivos: arqs } : {}),
  };
  return { texto, ask };
}

export function montarCartaoPortao(o: {
  id: string;
  benchId: string;
  benchName: string;
  motivos: string[];
}): { texto: string; ask: Ask } {
  const opts = [OPC_RESOLVER_BANCADA, OPC_SEGUIR_ASSIM];
  const lista = o.motivos.map((m) => `- ${m}`).join("\n");
  const texto = [
    `${o.benchName} terminou, mas há pendências antes de seguir para a próxima bancada:`,
    lista,
  ].join("\n\n");
  const ask: Ask = {
    q: `Resolver as pendências de ${o.benchName} antes de seguir?`,
    opts,
    recomendada: OPC_RESOLVER_BANCADA,
    picked: null,
    kind: "portao",
    ref: o.id,
    pending: true,
    bench: o.benchId,
    detalhe: o.motivos.join("; "),
    avisos: o.motivos,
  };
  return { texto, ask };
}

export const OPC_ESPERAR = "Esperar";

/** Uma bancada não pode começar sem o que outra ainda vai produzir, e essa outra nem começou. */
export function montarCartaoContrato(o: {
  id: string;
  benchId: string;
  benchName: string;
  produtorId: string;
  produtorNome: string;
}): { texto: string; ask: Ask } {
  const comecar = `Começar por ${o.produtorNome}`;
  return {
    texto: `${o.benchName} depende do que ${o.produtorNome} vai definir, e ${o.produtorNome} ainda não começou.`,
    ask: {
      q: `Começar por ${o.produtorNome}? ${o.benchName} começa sozinha quando ${o.produtorNome} terminar.`,
      opts: [comecar, OPC_ESPERAR],
      recomendada: comecar,
      picked: null,
      kind: "portao",
      ref: o.id,
      pending: false,
      bench: o.benchId,
      caminho: "contrato",
      alvo: o.produtorId,
    },
  };
}

export function montarCartaoDireto(o: {
  id: string;
  benchId?: string;
  resumo: string;
  arquivos: string[];
  snapshotAntes?: string;
  snapshotDepois?: string;
  evidencia?: string;
}): { texto: string; ask: Ask } {
  const opts = [OPC_MANTER, OPC_DESFAZER];
  const arqs = o.arquivos.slice(-10);
  const texto = [
    `Ajuste direto aplicado: ${o.resumo}`,
    arqs.length ? `Arquivos alterados: ${arqs.join(", ")}.` : "Nenhum arquivo alterado.",
    o.evidencia ? `Verificação automática: ${o.evidencia}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const ask: Ask = {
    q: "Manter esta alteração?",
    opts,
    recomendada: OPC_MANTER,
    picked: null,
    kind: "portao",
    ref: o.id,
    pending: false,
    ...(o.benchId ? { bench: o.benchId } : {}),
    caminho: "direto",
    ...(o.evidencia ? { evidencia: o.evidencia } : {}),
    mudou: { resumo: o.resumo, arquivos: arqs, ...(o.snapshotAntes ? { snapshotAntes: o.snapshotAntes } : {}), ...(o.snapshotDepois ? { snapshotDepois: o.snapshotDepois } : {}) },
  };
  return { texto, ask };
}

export function montarCartaoConferencia(o: {
  id: string;
  benchId: string;
  benchName: string;
  verificacao: VerificacaoResultado;
}): { texto: string; ask: Ask } {
  const cmd = o.verificacao.comando ?? "conferência automática";
  const linhas = (o.verificacao.saida ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const primeira = linhas[0] ?? "saiu com erro";
  const opts = [OPC_PEDIR_CORRECAO, OPC_ACEITAR_ASSIM];
  const texto = [
    `${o.benchName}: a conferência automática não passou (\`${cmd}\`).`,
    `Erro: ${primeira.slice(0, 240)}`,
  ].join("\n\n");
  const ask: Ask = {
    q: `A conferência de ${o.benchName} não passou. Como seguir?`,
    opts,
    recomendada: OPC_PEDIR_CORRECAO,
    picked: null,
    kind: "conferencia",
    ref: o.id,
    pending: true,
    bench: o.benchId,
    stopKind: "check-fail",
    veredito: "fail",
    comando: cmd,
    ...(o.verificacao.saida ? { detalhe: o.verificacao.saida.slice(-3000) } : {}),
  };
  return { texto, ask };
}
