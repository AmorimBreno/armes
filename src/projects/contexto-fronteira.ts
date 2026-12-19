/**
 * Fronteira de contexto e telemetria da cauda de execuções (CONT-16, [MEDIR]).
 *
 * - Primeiro mede quantas execuções ultrapassaram o limiar da janela do modelo (padrão 60%)
 *   e qual o custo acumulado dessa cauda.
 * - Avalia a fronteira atual da janela (`normal` < 60%, `aviso` em 60%..84%, `parar` >= 85% com `stopKind: "contexto"`).
 * - Só autoriza recomeço semeado na fronteira quando existe handoff válido ("Sem handoff, não recomeça").
 */

export const LIMIAR_AVISO_CONTEXTO = 0.6;
export const LIMIAR_PARAR_CONTEXTO = 0.85;
export const MAX_RECOMECOS_CONTEXTO = 1;

export interface AmostraExecucaoContexto {
  tokensEntrada?: number;
  janelaModelo?: number;
  custoUsd?: number;
}

export interface EstatisticasContexto {
  totalExecucoes: number;
  comJanelaConhecida: number;
  acimaLimiar: number;
  limiar: number;
  taxaAcimaLimiar: number;
  custoTotalUsd: number;
  custoCaudaUsd: number;
  maiorRazaoUso: number;
}

export interface DecisaoFronteiraContexto {
  acao: "normal" | "aviso" | "parar";
  razaoUso: number;
  mensagem?: string;
  stopKind?: "contexto";
}

function arredondarUsd(valor: number): number {
  return Number(valor.toFixed(6));
}

/**
 * Primeiro passo de telemetria (CONT-16): conta quantas execuções passaram do `limiar`
 * da janela do modelo (padrão 60%) e calcula o custo acumulado da cauda.
 */
export function contarExecucoesAcimaLimiar(
  execucoes: Array<AmostraExecucaoContexto>,
  limiar = LIMIAR_AVISO_CONTEXTO,
): EstatisticasContexto {
  const limiarEfetivo = Number.isFinite(limiar) && limiar > 0 ? limiar : LIMIAR_AVISO_CONTEXTO;
  let comJanelaConhecida = 0;
  let acimaLimiar = 0;
  let custoTotal = 0;
  let custoCauda = 0;
  let maiorRazaoUso = 0;

  for (const ex of execucoes) {
    const custo =
      typeof ex.custoUsd === "number" && Number.isFinite(ex.custoUsd) && ex.custoUsd > 0
        ? ex.custoUsd
        : 0;
    custoTotal += custo;

    const tokens = ex.tokensEntrada;
    const janela = ex.janelaModelo;
    if (
      typeof tokens !== "number" ||
      typeof janela !== "number" ||
      !Number.isFinite(tokens) ||
      !Number.isFinite(janela) ||
      tokens < 0 ||
      janela <= 0
    ) {
      continue;
    }

    comJanelaConhecida++;
    const razao = tokens / janela;
    if (razao > maiorRazaoUso) maiorRazaoUso = razao;

    if (razao > limiarEfetivo) {
      acimaLimiar++;
      custoCauda += custo;
    }
  }

  return {
    totalExecucoes: execucoes.length,
    comJanelaConhecida,
    acimaLimiar,
    limiar: limiarEfetivo,
    taxaAcimaLimiar: comJanelaConhecida > 0 ? acimaLimiar / comJanelaConhecida : 0,
    custoTotalUsd: arredondarUsd(custoTotal),
    custoCaudaUsd: arredondarUsd(custoCauda),
    maiorRazaoUso,
  };
}

/**
 * Avalia o uso atual de tokens frente à janela do modelo:
 * - `< 0.60` (`avisoEm`): `acao: "normal"`;
 * - `>= 0.60 && < 0.85`: `acao: "aviso"` pedindo para concluir o item atual e registrar pendências no handoff;
 * - `>= 0.85` (`pararEm`): `acao: "parar"` com `stopKind: "contexto"`.
 */
export function avaliarFronteiraContexto(
  usoTokens: number,
  janelaModelo: number,
  opts?: { avisoEm?: number; pararEm?: number },
): DecisaoFronteiraContexto {
  const avisoEm =
    opts?.avisoEm !== undefined && Number.isFinite(opts.avisoEm) && opts.avisoEm > 0
      ? opts.avisoEm
      : LIMIAR_AVISO_CONTEXTO;
  const pararEm =
    opts?.pararEm !== undefined && Number.isFinite(opts.pararEm) && opts.pararEm > avisoEm
      ? opts.pararEm
      : Math.max(LIMIAR_PARAR_CONTEXTO, avisoEm);

  if (!Number.isFinite(usoTokens) || !Number.isFinite(janelaModelo) || usoTokens <= 0 || janelaModelo <= 0) {
    return { acao: "normal", razaoUso: 0 };
  }

  const razaoUso = usoTokens / janelaModelo;
  const pct = Math.round(razaoUso * 100);

  if (razaoUso >= pararEm) {
    return {
      acao: "parar",
      razaoUso,
      stopKind: "contexto",
      mensagem: `Contexto em ${pct}% da janela do modelo: encerrando na fronteira para recomeçar com estado novo a partir do handoff.`,
    };
  }

  if (razaoUso >= avisoEm) {
    return {
      acao: "aviso",
      razaoUso,
      mensagem: `Contexto em ${pct}% da janela: conclua o item atual e registre no handoff o que ficou pendente.`,
    };
  }

  return { acao: "normal", razaoUso };
}

/**
 * Decide se o manager pode recomeçar o mesmo passo em nova execução após parada por fronteira de contexto.
 * Regra explícita (CONT-16): "Sem handoff, não recomeça."
 */
export function podeRecomecarNaFronteira(o: {
  stopKind?: string;
  temHandoffValido: boolean;
  recomecosJaFeitos: number;
  maxRecomecos?: number;
}): boolean {
  if (o.stopKind !== "contexto") return false;
  if (!o.temHandoffValido) return false;
  const max = o.maxRecomecos ?? MAX_RECOMECOS_CONTEXTO;
  if (!Number.isFinite(max) || max < 1) return false;
  if (!Number.isFinite(o.recomecosJaFeitos) || o.recomecosJaFeitos < 0) return false;
  return o.recomecosJaFeitos < max;
}
