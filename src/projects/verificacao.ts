import type { TipoProjeto } from "../workbench/bancada.js";
import type { PlataformaProjeto } from "../workbench/plataformas.js";
import type { Ask } from "./store.js";

/**
 * Política dos três níveis de verificação (VERI-07a) e seleção de modelo verificador com tier-alvo (ECON-06).
 *
 * Regras centrais:
 * - Os textos de cartão usam linguagem do usuário (zero jargão interno como G0, GATE, D1, LLM, tier, diff ou slop).
 * - Peças que dependem de técnicas desligadas nunca são prometidas como ativas: entram em `indisponiveis`.
 * - Verificador/revisor nunca usa modelo `light` (D9). Prefere o modelo fixado pelo usuário (se não `light`), depois o
 *   mais barato do `tierAlvo` (`medium` por padrão) de outro fabricante, e por fim do mesmo fabricante com aviso.
 */

export const NIVEIS_VERIFICACAO = ["economica", "equilibrada", "forte"] as const;
export type NivelVerificacao = (typeof NIVEIS_VERIFICACAO)[number];

export type FrequenciaJuiz = "nenhum" | "por_fase" | "por_tarefa";
export type CartaoFimFaseModo = "aviso" | "bloqueia";
export type SegurancaEstreitaModo = "aviso" | "no_juiz" | "passada_propria";
export type GuardaPlanoModo = "avisa" | "restaura";

/** Ids canônicos de técnicas opcionais que ativam peças adicionais de verificação. */
export const TECNICAS_VERIFICACAO = {
  revisorCodigo: "revisor-codigo",
  revisaoSeguranca: "revisao-seguranca",
  checagemConstrutorPlano: "checagem-construtor-plano",
  revisaoFinalConformidade: "revisao-final-conformidade",
  testesVerificador: "testes-verificador",
} as const;

export interface PoliticaVerificacao {
  nivel: NivelVerificacao;
  rotulo: string;
  resumoCurto: string;
  /** máximo de devoluções automáticas das checagens determinísticas antes de abrir cartão */
  devolucoesG0: number;
  /** frequência do verificador visual nas fases de tela */
  verificadorDesign: FrequenciaJuiz;
  /** frequência do revisor independente de código nas fases sem tela / bancadas técnicas */
  revisorCodigo: FrequenciaJuiz;
  /** máximo de rodadas de correção pedidas por um revisor independente */
  rodadasCorrecao: number;
  /** tier-alvo do verificador/revisor (sempre medium; heavy só na revisão final do Forte) */
  tierAlvoJuiz: "medium";
  /** comportamento do cartão ao fim de fase de implementação */
  cartaoFimFaseImplementacao: CartaoFimFaseModo;
  /** ação quando a mudança toca classe estreita de segurança (auth, sessão, SQL manual, subprocessos) */
  segurancaEstreita: SegurancaEstreitaModo;
  /** proteção contra perda/encolhimento acidental de seções aprovadas do plano */
  guardaPlano: GuardaPlanoModo;
  /** exigências extras do portão de passagem entre bancadas */
  portaoEncadeamento: {
    exigeArtefatos: boolean;
    exigeSuposicoesRevisadas: boolean;
  };
  /** peças previstas para este nível que estão desligadas no registro (nunca prometidas como ativas) */
  indisponiveis: string[];
}

export const ROTULOS_NIVEL: Record<NivelVerificacao, string> = {
  economica: "Econômica",
  equilibrada: "Equilibrada",
  forte: "Forte",
};

const SET_NIVEIS = new Set<string>(NIVEIS_VERIFICACAO);

export function ehNivelVerificacao(v: unknown): v is NivelVerificacao {
  return typeof v === "string" && SET_NIVEIS.has(v);
}

/** Aceita id (`economica`, `equilibrada`, `forte`) ou rótulo (`Econômica`, `Equilibrada`, `Forte`). */
export function normalizarNivelVerificacao(v: unknown): NivelVerificacao | undefined {
  if (typeof v !== "string") return undefined;
  const norm = v
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return ehNivelVerificacao(norm) ? norm : undefined;
}

/**
 * Política completa para um nível de verificação.
 * Quando `opts.tecnicasAtivas` é fornecido, peças dependentes de técnicas desligadas são rebaixadas de fato
 * e listadas em `indisponiveis` para nunca serem prometidas ao usuário.
 */
export function politicaDe(
  nivel: NivelVerificacao,
  opts?: { tecnicasAtivas?: Set<string> },
): PoliticaVerificacao {
  const base: Omit<PoliticaVerificacao, "indisponiveis"> =
    nivel === "economica"
      ? {
          nivel: "economica",
          rotulo: ROTULOS_NIVEL.economica,
          resumoCurto: "Checagens automáticas essenciais e menor gasto, sem revisão independente extra.",
          devolucoesG0: 2,
          verificadorDesign: "nenhum",
          revisorCodigo: "nenhum",
          rodadasCorrecao: 0,
          tierAlvoJuiz: "medium",
          cartaoFimFaseImplementacao: "aviso",
          segurancaEstreita: "aviso",
          guardaPlano: "avisa",
          portaoEncadeamento: {
            exigeArtefatos: false,
            exigeSuposicoesRevisadas: false,
          },
        }
      : nivel === "equilibrada"
        ? {
            nivel: "equilibrada",
            rotulo: ROTULOS_NIVEL.equilibrada,
            resumoCurto: "Checagens automáticas mais revisão independente ao fim de cada etapa, equilibrando qualidade e custo.",
            devolucoesG0: 3,
            verificadorDesign: "por_fase",
            revisorCodigo: "por_fase",
            rodadasCorrecao: 1,
            tierAlvoJuiz: "medium",
            cartaoFimFaseImplementacao: "aviso",
            segurancaEstreita: "no_juiz",
            guardaPlano: "restaura",
            portaoEncadeamento: {
              exigeArtefatos: true,
              exigeSuposicoesRevisadas: false,
            },
          }
        : {
            nivel: "forte",
            rotulo: ROTULOS_NIVEL.forte,
            resumoCurto: "Conferência independente a cada tarefa, mais rodadas de correção e confirmação ao fim de cada etapa.",
            devolucoesG0: 3,
            verificadorDesign: "por_tarefa",
            revisorCodigo: "por_tarefa",
            rodadasCorrecao: 2,
            tierAlvoJuiz: "medium",
            cartaoFimFaseImplementacao: "bloqueia",
            segurancaEstreita: "passada_propria",
            guardaPlano: "restaura",
            portaoEncadeamento: {
              exigeArtefatos: true,
              exigeSuposicoesRevisadas: true,
            },
          };

  const indisponiveis: string[] = [];
  if (opts?.tecnicasAtivas) {
    const ativas = opts.tecnicasAtivas;

    if (base.revisorCodigo !== "nenhum" && !ativas.has(TECNICAS_VERIFICACAO.revisorCodigo)) {
      base.revisorCodigo = "nenhum";
      indisponiveis.push("Revisão independente de código");
    }

    if (nivel !== "economica" && !ativas.has(TECNICAS_VERIFICACAO.checagemConstrutorPlano)) {
      indisponiveis.push("Checagem prévia do plano técnico");
    }

    if (nivel === "forte") {
      if (!ativas.has(TECNICAS_VERIFICACAO.revisaoSeguranca)) {
        base.segurancaEstreita = base.verificadorDesign !== "nenhum" || base.revisorCodigo !== "nenhum" ? "no_juiz" : "aviso";
        indisponiveis.push("Passada dedicada de segurança");
      }
      if (!ativas.has(TECNICAS_VERIFICACAO.revisaoFinalConformidade)) {
        indisponiveis.push("Revisão final de conformidade");
      }
      if (!ativas.has(TECNICAS_VERIFICACAO.testesVerificador)) {
        indisponiveis.push("Testes próprios do revisor por contrato");
      }
    }
  }

  return { ...base, indisponiveis };
}

// ---------------------------------------------------------------- recomendação de nível

export interface RecomendacaoNivel {
  nivel: NivelVerificacao;
  motivo: string;
}

const REGEX_PAGAMENTO_FINANCEIRO =
  /\b(pagamentos?|cobrancas?|checkout|pix|faturamento|faturas?|assinaturas?|billing|stripe|mercadopago|paypal|carteira digital|transferencias?|fintech|contas? bancarias?|sistema bancario|operacoes? bancarias?|folha de pagamento|cartao de credito|banco digital)\b/i;

const REGEX_SAUDE =
  /\b(saude|medicos?|medicas?|clinicas?|clinicos?|hospitais?|hospitalar|pacientes?|prontuarios?|receitas? medicas?|diagnosticos?|exames? medicos?|telemedicina|farmacias?|laboratorios? clinicos?)\b/i;

const REGEX_AUTH_SENSIVEL =
  /\b(autenticacao|auth|oauth|sso|biometria|controle de acesso|dados sensiveis|lgpd|hipaa|criptografia|cofre de senhas|gestao de senhas|identidade|kyc|permissao critica|auditoria financeira|multi-?tenant critico)\b/i;

function normalizarBusca(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Recomenda o nível inicial de verificação sem chamar modelo:
 * - padrão: `"equilibrada"`;
 * - sobe para `"forte"` quando o resumo envolve pagamentos/finanças, saúde ou autenticação/dados sensíveis.
 */
export function recomendarNivel(projeto: {
  kind?: TipoProjeto;
  plataformas?: readonly PlataformaProjeto[];
  resumo?: string;
}): RecomendacaoNivel {
  const resumoNorm = normalizarBusca(projeto.resumo ?? "");

  if (resumoNorm) {
    if (REGEX_PAGAMENTO_FINANCEIRO.test(resumoNorm)) {
      return {
        nivel: "forte",
        motivo: "O projeto envolve pagamentos ou dados financeiros, onde falhas têm impacto alto.",
      };
    }
    if (REGEX_SAUDE.test(resumoNorm)) {
      return {
        nivel: "forte",
        motivo: "O projeto envolve dados de saúde ou atendimento clínico, recomendando conferência mais rigorosa.",
      };
    }
    if (REGEX_AUTH_SENSIVEL.test(resumoNorm)) {
      return {
        nivel: "forte",
        motivo: "O projeto envolve autenticação ou dados sensíveis, recomendando conferência por tarefa.",
      };
    }
  }

  const plats = projeto.plataformas ?? [];
  const temHardware = projeto.kind === "hardware" || plats.includes("hardware");
  if (temHardware) {
    return {
      nivel: "equilibrada",
      motivo: "Equilibra checagens automáticas, revisão por etapa e controle de custo para o projeto.",
    };
  }

  return {
    nivel: "equilibrada",
    motivo: "Equilibra velocidade, controle de custo e revisão independente ao fim de cada etapa.",
  };
}

// ---------------------------------------------------------------- cartão do nível (VERI-07a)

/**
 * VERI-07b: Conta o número real de conferências independentes pagas previstas para um nível de verificação,
 * calculado a partir das fases e tarefas reais do plano (e não de médias fixas).
 */
export function contarPassadasPagas(
  bancadas: readonly {
    /** bancada com verificação visual; `false` = só o revisor de código confere, nas fases de implementação */
    visual?: boolean;
    fases?: readonly { tipo?: "descoberta" | "implementacao"; verificar?: boolean; tarefasCount?: number }[];
  }[],
  nivel: NivelVerificacao,
  opts?: { tecnicasAtivas?: Set<string> },
): number {
  const pol = politicaDe(nivel, opts);
  if (pol.verificadorDesign === "nenhum" && pol.revisorCodigo === "nenhum") return 0;
  let total = 0;
  for (const b of bancadas) {
    for (const f of b.fases ?? []) {
      if (b.visual === false) {
        if (f.tipo !== "implementacao" || pol.revisorCodigo === "nenhum") continue;
        total += pol.revisorCodigo === "por_tarefa" ? Math.max(1, f.tarefasCount ?? 1) : 1;
        continue;
      }
      if (!f.verificar) continue;
      if (f.tipo === "implementacao") {
        const freq = pol.verificadorDesign;
        if (freq === "por_tarefa") total += Math.max(1, f.tarefasCount ?? 1);
        else if (freq === "por_fase") total += 1;
      } else {
        if (pol.verificadorDesign !== "nenhum") total += 1;
      }
    }
  }
  return total;
}

function linhaDoNivel(
  pol: PoliticaVerificacao,
  recomendada: boolean,
  custo?: string,
  passadasPagas?: number,
): string {
  const tag = recomendada ? " (recomendada)" : "";
  const custoTxt = custo ? `Custo medido: ${custo}.` : "Custo ainda não medido.";
  const passadasTxt =
    passadasPagas !== undefined
      ? passadasPagas === 0
        ? "0 conferências extras pagas previstas."
        : `${passadasPagas} conferência${passadasPagas === 1 ? "" : "s"} independente${passadasPagas === 1 ? "" : "s"} prevista${passadasPagas === 1 ? "" : "s"} no plano atual.`
      : "";

  let detalhe: string;
  if (pol.nivel === "economica") {
    detalhe =
      "Roda checagens automáticas (até 2 tentativas de correção), sem revisão visual ou de código por outro modelo.";
  } else if (pol.nivel === "equilibrada") {
    const revisoes: string[] = [];
    if (pol.verificadorDesign === "por_fase") revisoes.push("revisão visual ao fim de cada etapa");
    if (pol.revisorCodigo === "por_fase") revisoes.push("revisão independente de código ao fim de cada etapa");
    const revTxt = revisoes.length ? revisoes.join(" e ") : "checagens automáticas";
    detalhe = `Roda checagens automáticas (até ${pol.devolucoesG0} tentativas) com ${revTxt} e até ${pol.rodadasCorrecao} rodada de correção.`;
  } else {
    const revisoes: string[] = [];
    if (pol.verificadorDesign === "por_tarefa") revisoes.push("revisão visual a cada tarefa");
    if (pol.revisorCodigo === "por_tarefa") revisoes.push("revisão independente de código a cada tarefa");
    if (pol.segurancaEstreita === "passada_propria") revisoes.push("checagem dedicada de segurança quando aplicável");
    const revTxt = revisoes.length ? revisoes.join(", ") : "checagens automáticas reforçadas";
    detalhe = `Roda checagens automáticas (até ${pol.devolucoesG0} tentativas) com ${revTxt}, até ${pol.rodadasCorrecao} rodadas de correção e confirmação ao fim de cada etapa de implementação.`;
  }

  return `- **${pol.rotulo}${tag}**: ${detalhe}${passadasTxt ? ` ${passadasTxt}` : ""} ${custoTxt}`;
}

/**
 * Monta o cartão `kind: "verificacao"` em linguagem do usuário, sem jargão técnico interno.
 * A opção recomendada aparece sempre primeiro nos botões.
 */
export function montarCartaoNivel(opts: {
  id: string;
  benchId?: string;
  recomendacao: RecomendacaoNivel;
  custoMedido?: Partial<Record<NivelVerificacao, string>>;
  passadasPagas?: Partial<Record<NivelVerificacao, number>>;
  tecnicasAtivas?: Set<string>;
}): { texto: string; ask: Ask } {
  const recNivel = opts.recomendacao.nivel;
  const ordemBase: NivelVerificacao[] = ["equilibrada", "forte", "economica"];
  const ordem: NivelVerificacao[] = [recNivel, ...ordemBase.filter((n) => n !== recNivel)];

  const politicas = ordem.map((n) => politicaDe(n, { tecnicasAtivas: opts.tecnicasAtivas }));
  const linhas = politicas.map((p) =>
    linhaDoNivel(p, p.nivel === recNivel, opts.custoMedido?.[p.nivel], opts.passadasPagas?.[p.nivel]),
  );

  const indisponiveisUnicos = [...new Set(politicas.flatMap((p) => p.indisponiveis))];
  const partes: string[] = [
    "Escolha o nível de verificação para este projeto.",
    `Recomendação: **${ROTULOS_NIVEL[recNivel]}** — ${opts.recomendacao.motivo}`,
    linhas.join("\n"),
  ];
  if (indisponiveisUnicos.length) {
    partes.push(`Ainda não disponíveis nesta versão: ${indisponiveisUnicos.join(", ")}.`);
  }
  partes.push("Você pode trocar o nível a qualquer momento pelo chat ou pelo painel do projeto.");

  const rotulos = ordem.map((n) => ROTULOS_NIVEL[n]);
  const ask: Ask = {
    q: "Qual nível de verificação você quer usar neste projeto?",
    opts: rotulos,
    recomendada: ROTULOS_NIVEL[recNivel],
    picked: null,
    kind: "verificacao",
    ref: opts.id,
    pending: true,
    ...(opts.benchId ? { bench: opts.benchId } : {}),
  };

  return { texto: partes.join("\n\n"), ask };
}

// ---------------------------------------------------------------- seleção do modelo verificador (ECON-06)

export interface ModeloVerificadorCandidato {
  id: string;
  nivel: string;
  entrada?: number;
  saida?: number;
}

export interface EscolhaModeloVerificador {
  modelo?: string;
  origem?: "fixado" | "outro-fabricante" | "mesmo-fabricante";
  mesmoFabricante?: boolean;
  aviso?: string;
  recusado?: string;
}

const REGEX_MODELO_LIGHT = /(^|[-_/])(haiku|mini|nano|lite|light)([-_.\d/]|$)/i;

function ehNivelLight(nivel?: string): boolean {
  return (nivel ?? "").trim().toLowerCase() === "light";
}

function precoOrdenacao(c: ModeloVerificadorCandidato): number {
  const temEntrada = typeof c.entrada === "number" && Number.isFinite(c.entrada);
  const temSaida = typeof c.saida === "number" && Number.isFinite(c.saida);
  if (!temEntrada && !temSaida) return Number.POSITIVE_INFINITY;
  return (temEntrada ? c.entrada! : 0) + (temSaida ? c.saida! : 0);
}

function ordenarMaisBarato(lista: ModeloVerificadorCandidato[]): ModeloVerificadorCandidato[] {
  return [...lista].sort((a, b) => {
    const diff = precoOrdenacao(a) - precoOrdenacao(b);
    if (diff !== 0) return diff;
    const diffSaida = (a.saida ?? Number.POSITIVE_INFINITY) - (b.saida ?? Number.POSITIVE_INFINITY);
    if (diffSaida !== 0) return diffSaida;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Escolhe o modelo do verificador/revisor (ECON-06, D9):
 * 1. Recusa modelos `light` com explicação clara.
 * 2. Respeita o modelo fixado pelo usuário (desde que não seja `light`).
 * 3. Escolhe o mais barato do `tierAlvo` (`medium` padrão) de outro fabricante.
 * 4. Se não houver outro fabricante disponível, usa o mais barato do `tierAlvo` do mesmo fabricante com `aviso`
 *    (nunca trava a bancada).
 */
export function escolherModeloVerificador(o: {
  fixado?: string;
  tierAlvo?: "medium" | "heavy";
  catalogo: ModeloVerificadorCandidato[];
  excluirFabricantes: Set<string>;
  fabricanteDe: (m: string) => string;
}): EscolhaModeloVerificador {
  const tierAlvo = o.tierAlvo ?? "medium";
  const excluidos = new Set([...o.excluirFabricantes].map((f) => f.trim().toLowerCase()).filter(Boolean));
  const porId = new Map(o.catalogo.map((c) => [c.id, c]));

  const fixado = o.fixado?.trim();
  if (fixado) {
    const info = porId.get(fixado);
    const isLight = info ? ehNivelLight(info.nivel) : REGEX_MODELO_LIGHT.test(fixado);
    if (isLight) {
      return {
        recusado: `O modelo "${fixado}" é de nível leve (light) e não pode atuar como verificador independente, porque modelos leves deixam escapar defeitos importantes. Escolha um modelo intermediário (medium) ou avançado (heavy).`,
      };
    }
    const fab = o.fabricanteDe(fixado).trim().toLowerCase();
    const mesmo = !!fab && excluidos.has(fab);
    return {
      modelo: fixado,
      origem: "fixado",
      mesmoFabricante: mesmo,
      ...(mesmo
        ? { aviso: `O modelo fixado (${fixado}) pertence ao mesmo fabricante do autor; mantido conforme sua escolha.` }
        : {}),
    };
  }

  const elegiveis = o.catalogo.filter((c) => !ehNivelLight(c.nivel));
  const tierAlternativo = tierAlvo === "medium" ? "heavy" : "medium";
  const faixas: Array<{ tier: "medium" | "heavy"; fallbackTier: boolean }> = [
    { tier: tierAlvo, fallbackTier: false },
    { tier: tierAlternativo, fallbackTier: true },
  ];

  for (const { tier, fallbackTier } of faixas) {
    const doTier = elegiveis.filter((c) => c.nivel.trim().toLowerCase() === tier);
    if (!doTier.length) continue;

    const outros = ordenarMaisBarato(
      doTier.filter((c) => {
        const fab = o.fabricanteDe(c.id).trim().toLowerCase();
        return !fab || !excluidos.has(fab);
      }),
    );
    if (outros.length) {
      return {
        modelo: outros[0].id,
        origem: "outro-fabricante",
        mesmoFabricante: false,
        ...(fallbackTier
          ? {
              aviso: `Nenhum modelo disponível no nível ${tierAlvo}; usando ${outros[0].id} (${tier}) de outro fabricante.`,
            }
          : {}),
      };
    }

    const mesmos = ordenarMaisBarato(doTier);
    if (mesmos.length) {
      return {
        modelo: mesmos[0].id,
        origem: "mesmo-fabricante",
        mesmoFabricante: true,
        aviso: fallbackTier
          ? `Nenhum modelo de outro fabricante ou do nível ${tierAlvo} disponível; usando ${mesmos[0].id} (${tier}) do mesmo fabricante para não interromper a bancada.`
          : `Nenhum modelo de outro fabricante disponível no nível ${tierAlvo}; usando ${mesmos[0].id} do mesmo fabricante para não interromper a bancada.`,
      };
    }
  }

  return {
    recusado:
      "Nenhum modelo intermediário (medium) ou avançado (heavy) disponível no catálogo para atuar como verificador; modelos leves (light) são recusados para verificação independente.",
  };
}
