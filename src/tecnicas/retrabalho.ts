/**
 * KPI de retrabalho, carga do usuário e classificador de mensagens de correção × mudança de ideia (ECON-03).
 * Módulo 100% puro e determinístico: deriva números a partir de mensagens, decisões/aprovações, fases/tarefas,
 * medições e suposições, sem chamar LLM nem acessar disco/banco.
 */

export type ClasseMensagemUsuario = "correcao" | "mudanca_ideia" | "neutro";

export interface MensagemRetrabalho {
  id?: string;
  from: "me" | "ai";
  t: string;
  ts: number;
  bench?: string;
  system?: boolean;
  discarded?: boolean;
  ask?: {
    q?: string;
    kind?: string;
    picked?: string | null;
    recomendada?: string;
    fase?: string;
    pending?: boolean;
    texto?: string;
  };
  artefato?: unknown;
  diagram?: unknown;
  diagrams?: unknown[];
}

export interface DecisaoRetrabalho {
  q: string;
  a: string;
  at: number;
  recomendada?: string;
  kind?: string;
  fase?: string;
  etapa?: "descoberta" | "implementacao" | string;
}

export interface AprovacaoRetrabalho {
  q: string;
  a: string;
  kind?: string;
  bench?: string;
  fase?: string;
  at: number;
  /** arquivos entregues nesta aprovação (para detectar regravação pós-aprovação) */
  arquivos?: string[];
}

export interface TarefaRetrabalho {
  id: string;
  fase?: string;
  feita?: boolean;
  estado?: "aberta" | "aprovada" | "aceita-com-pendencias" | "reprovada" | string;
  /** quantidade de critérios de aceite cobertos por esta tarefa (padrão 1 quando aprovada/feita) */
  criterios?: number;
  arquivos?: string[];
}

export interface FaseRetrabalho {
  id: string;
  bancada?: string;
  tipo?: "descoberta" | "implementacao" | string;
  aprovada?: boolean;
  reaberturas?: number;
  aprovadaEm?: number;
  criteriosEntregues?: number;
  tarefas?: TarefaRetrabalho[];
}

export interface MedicaoRetrabalho {
  custo: number;
  sucesso?: boolean;
  status?: string;
  ts?: number;
  veredito?: string;
  stopKind?: string;
  rodadasVerificador?: number;
  ajustesPedidos?: number;
  classeFalha?: string;
  gatilho?: string;
  fase?: string;
  cartoesAbertos?: number;
  cartoesRespondidos?: number;
  tempoPrimeiroArtefatoMs?: number;
}

export interface SuposicaoRetrabalho {
  id?: string;
  texto?: string;
  custo?: "baixo" | "medio" | "alto";
  revertida?: boolean;
  status?: "ativa" | "confirmada" | "revertida" | string;
}

export interface RecusaPerguntar {
  motivo: string;
  fase?: string;
  at?: number;
}

export interface ArquivoModificado {
  arquivo: string;
  at: number;
  fase?: string;
}

export interface RetrabalhoInput {
  projetoCriadoEm?: number;
  mensagens?: MensagemRetrabalho[];
  decisoes?: DecisaoRetrabalho[];
  aprovacoes?: AprovacaoRetrabalho[];
  fases?: FaseRetrabalho[];
  medicoes?: MedicaoRetrabalho[];
  suposicoes?: SuposicaoRetrabalho[];
  recusasPerguntar?: RecusaPerguntar[];
  arquivosModificados?: ArquivoModificado[];
  /** sobrescreve/informa a contagem explícita de critérios de aceite entregues */
  criteriosEntregues?: number;
  /** quando algo foi entregue pela primeira vez (null = nada ainda): antes disso, mensagem é pedido, não correção */
  primeiraEntregaEm?: number | null;
  /** contagem explícita opcional de fases reabertas */
  fasesReabertas?: number;
  /** contagem explícita opcional de arquivos regravados após aprovação */
  arquivosRegravadosAposAprovacao?: number;
}

export interface KpiPrincipalRetrabalho {
  ajustesPedidos: number;
  mensagensCorrecao: number;
  fasesReabertas: number;
  totalCorrecoes: number;
  criteriosEntregues: number;
  correcoesPorCriterio: number | null;
}

export interface CargaUsuarioRetrabalho {
  interacoesBloqueantes: number;
  tempoPrimeiroArtefatoMs: number | null;
  custoPorPerguntaRespondida: number | null;
}

export interface SecundariosRetrabalho {
  rodadasVerificador: number;
  checksFalhosAoEncerrar: number;
  arquivosRegravadosAposAprovacao: number;
  recusasPerguntarPorMotivo: Record<string, number>;
  taxaAceiteRecomendada: number | null;
  taxaSuposicoesCustoBaixo: number | null;
  suposicoesRevertidas: number;
  perguntasNaImplementacao: number;
  mudancasDeIdeia: number;
}

export interface RelatorioRetrabalho {
  kpiPrincipal: KpiPrincipalRetrabalho;
  cargaUsuario: CargaUsuarioRetrabalho;
  secundarios: SecundariosRetrabalho;
}

export interface MensagemRotulada {
  texto: string;
  esperado: ClasseMensagemUsuario;
}

export interface MetricasClasse {
  tp: number;
  fp: number;
  fn: number;
  precisao: number | null;
  revocacao: number | null;
  f1: number | null;
}

export interface ResultadoPrecisaoRevocacao {
  total: number;
  acertos: number;
  acuracia: number | null;
  /** métricas da classe alvo principal ("correcao", meta >= 0,8 em ECON-03) */
  precisao: number | null;
  revocacao: number | null;
  f1: number | null;
  porClasse: Record<ClasseMensagemUsuario, MetricasClasse>;
  erros: { texto: string; esperado: ClasseMensagemUsuario; previsto: ClasseMensagemUsuario }[];
}

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const r3 = (n: number) => Math.round(n * 1e3) / 1e3;

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const normPath = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "").trim();

const FASES_IMPLEMENTACAO = new Set(["layout", "elementos", "animacoes-ui", "detalhes", "construcao", "implementacao"]);

const IS_AJUSTE = (s: string) => /\bpedir\s+ajuste\b/i.test(norm(s));
const IS_APROVACAO = (s: string) => /\b(aprovar|aprovad[oa]|aceitar)\b/i.test(norm(s)) && !IS_AJUSTE(s);

/** Frases que negam defeito (evitam falso positivo de "erro/bug/falha" em mensagens positivas). */
const NEGACOES_DEFEITO: RegExp[] = [
  /\bsem\s+(nenhum\s+|qualquer\s+)?(erro|erros|bug|bugs|falha|falhas|problema|problemas)\b/g,
  /\b(nao\s+deu|nenhum|zero)\s+(erro|erros|bug|bugs|falha|falhas|problema|problemas)\b/g,
  /\bnao\s+tem\s+(erro|erros|bug|bugs|falha|falhas|problema|problemas)\b/g,
];

/** Sinais de mudança de ideia / escopo novo (contados à parte, não entram no KPI de correções). */
const REGRAS_MUDANCA_IDEIA: [RegExp, number][] = [
  [/\bmudei\s+de\s+(ideia|opiniao|planos?)\b/, 3],
  [/\bpensando\s+melhor\b/, 3],
  [/\brepensando\b/, 3],
  [/\besquece\s+(o\s+que\s+(eu\s+)?(disse|falei|pedi)|aquilo|isso\s+de\s+antes)\b/, 3],
  [/\b(resolvi|decidi)\s+(mudar|trocar|incluir|adicionar|usar|fazer|remover|tirar)\b/, 3],
  [/\b(nao\s+tinha\s+(pedido|falado|mencionado)|esqueci\s+de\s+(pedir|falar|mencionar|incluir))\b/, 3],
  [/\b(novo\s+requisito|nova\s+funcionalidade|nova\s+tela|mudar\s+o\s+escopo|muda\s+o\s+escopo)\b/, 2],
  [/\bna\s+verdade\s+(quero|prefiro|vamos|melhor|gostaria)\b/, 2],
  [/\bagora\s+(quero|prefiro|vamos)\s+(mudar|trocar|adicionar|incluir|fazer|usar|colocar|transformar)\b/, 2],
  [/\b(quero|vamos)\s+(adicionar|incluir|acrescentar)\s+(tambem|mais\s+um|mais\s+uma|uma\s+nova|um\s+novo)\b/, 2],
  [/\balem\s+disso\s*,?\s*(quero|vamos|adiciona|inclui|coloca|acrescenta)\b/, 2],
  [/\bem\s+vez\s+de\b.*\b(vamos|quero|prefiro|faz|usa|transforma|troca|abre|coloca)\b/, 2],
  [/\bno\s+lugar\s+de\b.*\b(vamos|quero|prefiro|usa|coloca)\b/, 2],
  [/\bprefiro\s+(mudar|trocar|usar\s+.+\s+agora)\b/, 2],
];

/** Sinais de correção de erro / defeito / divergência da entrega anterior. */
const REGRAS_CORRECAO: [RegExp, number][] = [
  [/\b(erro|erros|bug|bugs|crash|exception|excecao|stack\s*trace|500|404)\b/, 2],
  [/\b(quebrad[oa]s?|quebrou|quebrando|falha|falhou|falhando|travou|travando|congelou)\b/, 2],
  [/\b(corrij[ae]|corrigir|corrige|consert[ae]|consertar|arrum[ae]|arrumar|refaz|refazer)\b/, 2],
  [/\b(errad[oa]s?|incorret[oa]s?|invalido|invalida)\b/, 2],
  [/\b(nao\s+(era|foi)\s+isso|diferente\s+do\s+(combinado|plano|prototipo|pedido|que\s+pedi))\b/, 3],
  [/\b(nao\s+seguiu|ignorou|ignoraram|esqueceu|esqueceram|faltou|faltando)\b/, 2],
  [/\b(sumiu|sumiram|desapareceu|desapareceram)\b/, 2],
  [/\b(nao\s+funciona|nao\s+esta\s+funcionando|parou\s+de\s+funcionar|nao\s+abre|nao\s+salva|nao\s+carrega|nao\s+aparece|nao\s+responde|nao\s+atualiza|nao\s+valida)\b/, 3],
  [/\b(continua\s+(dando|com|quebrad|errad|falhando)|ainda\s+nao\s+(resolveu|funciona|abre|salva|passa)|voltou\s+o\s+(bug|erro|problema)|regrediu)\b/, 3],
  [/\b(desalinhad[oa]s?|cortando|sobrepost[oa]s?|sobrepondo|overflow|ilegivel|em\s+branco|fora\s+do\s+lugar|duplicad[oa]s?)\b/, 2],
];

/**
 * Classificador heurístico puro de mensagens do usuário: separa correção de erro/entrega (`"correcao"`),
 * mudança de ideia/escopo (`"mudanca_ideia"`) e interações normais (`"neutro"`).
 */
export function classificarMensagemUsuario(texto: string): ClasseMensagemUsuario {
  const n = norm(texto);
  if (!n) return "neutro";

  let mudancaScore = 0;
  for (const [re, peso] of REGRAS_MUDANCA_IDEIA) {
    if (re.test(n)) mudancaScore += peso;
  }

  let semNegacoes = n;
  for (const neg of NEGACOES_DEFEITO) {
    semNegacoes = semNegacoes.replace(neg, " ");
  }

  let correcaoScore = 0;
  for (const [re, peso] of REGRAS_CORRECAO) {
    if (re.test(semNegacoes)) correcaoScore += peso;
  }

  if (mudancaScore === 0 && correcaoScore === 0) return "neutro";
  if (mudancaScore > correcaoScore) return "mudanca_ideia";
  if (correcaoScore > mudancaScore) return "correcao";
  // Empate: marcador explícito de pivô vence; caso contrário, prioriza capturar correção
  if (/\b(mudei\s+de\s+(ideia|opiniao)|pensando\s+melhor|esquece\s+o\s+que)\b/.test(n)) return "mudanca_ideia";
  return "correcao";
}

/**
 * Calcula precisão, revocação e F1 do classificador `classificarMensagemUsuario` sobre um conjunto rotulado.
 */
export function calcularPrecisaoRevocacao(rotuladas: MensagemRotulada[]): ResultadoPrecisaoRevocacao {
  const classes: ClasseMensagemUsuario[] = ["correcao", "mudanca_ideia", "neutro"];
  const counts: Record<ClasseMensagemUsuario, { tp: number; fp: number; fn: number }> = {
    correcao: { tp: 0, fp: 0, fn: 0 },
    mudanca_ideia: { tp: 0, fp: 0, fn: 0 },
    neutro: { tp: 0, fp: 0, fn: 0 },
  };
  let acertos = 0;
  const erros: { texto: string; esperado: ClasseMensagemUsuario; previsto: ClasseMensagemUsuario }[] = [];

  for (const item of rotuladas) {
    const previsto = classificarMensagemUsuario(item.texto);
    if (previsto === item.esperado) {
      acertos++;
      counts[item.esperado].tp++;
    } else {
      counts[previsto].fp++;
      counts[item.esperado].fn++;
      erros.push({ texto: item.texto, esperado: item.esperado, previsto });
    }
  }

  const porClasse = {} as Record<ClasseMensagemUsuario, MetricasClasse>;
  for (const c of classes) {
    const { tp, fp, fn } = counts[c];
    const precisao = tp + fp > 0 ? r3(tp / (tp + fp)) : null;
    const revocacao = tp + fn > 0 ? r3(tp / (tp + fn)) : null;
    const f1 = precisao != null && revocacao != null && precisao + revocacao > 0 ? r3((2 * precisao * revocacao) / (precisao + revocacao)) : null;
    porClasse[c] = { tp, fp, fn, precisao, revocacao, f1 };
  }

  const total = rotuladas.length;
  return {
    total,
    acertos,
    acuracia: total > 0 ? r3(acertos / total) : null,
    precisao: porClasse.correcao.precisao,
    revocacao: porClasse.correcao.revocacao,
    f1: porClasse.correcao.f1,
    porClasse,
    erros,
  };
}

/**
 * Calcula o KPI principal de retrabalho, a carga sobre o usuário e os indicadores secundários de um projeto.
 */
export function calcularRetrabalho(input: RetrabalhoInput): RelatorioRetrabalho {
  const mensagens = input.mensagens ?? [];
  const decisoes = input.decisoes ?? [];
  const aprovacoes = input.aprovacoes ?? [];
  const fases = input.fases ?? [];
  const medicoes = input.medicoes ?? [];
  const suposicoes = input.suposicoes ?? [];
  const recusasPerguntar = input.recusasPerguntar ?? [];
  const arquivosModificados = input.arquivosModificados ?? [];

  // Mapa de fases de implementação (declaradas + conhecidas)
  const implFases = new Set<string>(FASES_IMPLEMENTACAO);
  for (const f of fases) {
    if (f.tipo === "implementacao") implFases.add(f.id);
    else if (f.tipo === "descoberta") implFases.delete(f.id);
  }

  // 1. "Pedir ajuste": o mesmo clique fica no cartão (com a hora em que o cartão abriu) e em `aprovacoes` (com a hora da
  // resposta), então a hora não serve para casar os dois. Por pergunta, vale o lugar que guardou mais cliques.
  const ajustesPorPergunta = new Map<string, { cartoes: number; aprovacoes: number }>();
  const contarAjuste = (q: string, onde: "cartoes" | "aprovacoes") => {
    const c = ajustesPorPergunta.get(norm(q)) ?? { cartoes: 0, aprovacoes: 0 };
    c[onde]++;
    ajustesPorPergunta.set(norm(q), c);
  };
  for (const m of mensagens) if (m.ask?.picked && IS_AJUSTE(m.ask.picked)) contarAjuste(m.ask.q ?? "", "cartoes");
  for (const ap of aprovacoes) if (IS_AJUSTE(ap.a)) contarAjuste(ap.q, "aprovacoes");
  const ajustesCliques = [...ajustesPorPergunta.values()].reduce((s, c) => s + Math.max(c.cartoes, c.aprovacoes), 0);
  const ajustesMedicoes = medicoes.reduce((s, m) => s + (m.ajustesPedidos ?? 0), 0);
  const ajustesPedidos = Math.max(ajustesCliques, ajustesMedicoes);

  // 2. Mensagens de correção e mudanças de ideia (classificador determinístico)
  let mensagensCorrecao = 0;
  let mudancasDeIdeia = 0;
  for (const m of mensagens) {
    if (m.from !== "me" || m.system || m.discarded) continue;
    if (input.primeiraEntregaEm === null || (input.primeiraEntregaEm !== undefined && m.ts < input.primeiraEntregaEm)) continue;
    if (IS_AJUSTE(m.t) && norm(m.t) === "pedir ajuste") continue; // ação de botão já contada em ajustesPedidos
    const cls = classificarMensagemUsuario(m.t);
    if (cls === "correcao") mensagensCorrecao++;
    else if (cls === "mudanca_ideia") mudancasDeIdeia++;
  }

  // 3. Fases aprovadas reabertas
  const reaberturasPorFase = new Map<string, number>();
  for (const f of fases) {
    const key = `${f.bancada ?? ""}:${f.id}`;
    if ((f.reaberturas ?? 0) > 0) {
      reaberturasPorFase.set(key, Math.max(reaberturasPorFase.get(key) ?? 0, f.reaberturas ?? 0));
    }
  }
  const aprovacoesOrdenadas = [...aprovacoes].sort((a, b) => a.at - b.at);
  const jaAprovada = new Set<string>();
  const reabInferidas = new Map<string, number>();
  for (const ap of aprovacoesOrdenadas) {
    if (ap.kind && ap.kind !== "phase" && ap.kind !== "approval") continue;
    const faseId = ap.fase ?? norm(ap.q);
    if (!faseId) continue;
    const key = `${ap.bench ?? ""}:${faseId}`;
    if (jaAprovada.has(key)) {
      if (IS_AJUSTE(ap.a) || IS_APROVACAO(ap.a)) {
        reabInferidas.set(key, (reabInferidas.get(key) ?? 0) + 1);
      }
    } else if (IS_APROVACAO(ap.a)) {
      jaAprovada.add(key);
    }
  }
  for (const [key, count] of reabInferidas.entries()) {
    reaberturasPorFase.set(key, Math.max(reaberturasPorFase.get(key) ?? 0, count));
  }
  const somaReabFases = [...reaberturasPorFase.values()].reduce((s, n) => s + n, 0);
  const fasesReabertas = Math.max(somaReabFases, input.fasesReabertas ?? 0);

  // 4. Critérios de aceite entregues e KPI principal
  let criteriosDerivados = 0;
  for (const f of fases) {
    if (f.criteriosEntregues !== undefined) {
      criteriosDerivados += f.criteriosEntregues;
    } else if (f.tarefas?.length) {
      for (const t of f.tarefas) {
        const aprovada = t.estado === "aprovada" || (t.estado === undefined && t.feita === true);
        if (aprovada) criteriosDerivados += t.criterios ?? 1;
      }
    }
  }
  const criteriosEntregues = input.criteriosEntregues !== undefined ? input.criteriosEntregues : criteriosDerivados;
  const totalCorrecoes = ajustesPedidos + mensagensCorrecao + fasesReabertas;
  const correcoesPorCriterio = criteriosEntregues > 0 ? r3(totalCorrecoes / criteriosEntregues) : null;

  // 5. Carga do usuário
  const asks = mensagens.filter((m) => !!m.ask).map((m) => ({ msg: m, ask: m.ask! }));
  const cartoesAbertosMed = medicoes.reduce((s, m) => s + (m.cartoesAbertos ?? 0), 0);
  const interacoesBloqueantes =
    asks.length > 0
      ? Math.max(asks.length, cartoesAbertosMed)
      : Math.max(cartoesAbertosMed, aprovacoes.length + decisoes.length);

  // Tempo até o primeiro artefato
  const temposMed = medicoes
    .map((m) => m.tempoPrimeiroArtefatoMs)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0);
  let tempoPrimeiroArtefatoMs: number | null = temposMed.length > 0 ? Math.min(...temposMed) : null;
  if (tempoPrimeiroArtefatoMs === null) {
    const inicio =
      input.projetoCriadoEm ??
      (mensagens.length > 0 ? Math.min(...mensagens.map((m) => m.ts)) : undefined);
    const primeiroArtefato = mensagens
      .filter(
        (m) =>
          m.from === "ai" &&
          (m.artefato != null || m.diagram != null || (m.diagrams?.length ?? 0) > 0 || m.ask?.kind === "phase"),
      )
      .sort((a, b) => a.ts - b.ts)[0];
    if (inicio !== undefined && primeiroArtefato && primeiroArtefato.ts >= inicio) {
      tempoPrimeiroArtefatoMs = primeiroArtefato.ts - inicio;
    }
  }

  // Custo por pergunta respondida
  const perguntasRespondidasAsk = asks.filter((a) => a.ask.kind === "question" && a.ask.picked != null && a.ask.picked !== "").length;
  const perguntasRespondidasDec = decisoes.length;
  const cartoesRespondidosMed = medicoes.reduce((s, m) => s + (m.cartoesRespondidos ?? 0), 0);
  const perguntasRespondidas =
    perguntasRespondidasAsk > 0 || perguntasRespondidasDec > 0
      ? Math.max(perguntasRespondidasAsk, perguntasRespondidasDec)
      : cartoesRespondidosMed;

  let custoPorPerguntaRespondida: number | null = null;
  if (perguntasRespondidas > 0 && medicoes.length > 0) {
    const temGatilho = medicoes.some((m) => !!m.gatilho);
    const custoRespostas = medicoes
      .filter((m) => m.gatilho === "resposta")
      .reduce((s, m) => s + (m.custo ?? 0), 0);
    if (custoRespostas > 0) {
      custoPorPerguntaRespondida = r6(custoRespostas / perguntasRespondidas);
    } else if (!temGatilho) {
      const custoTotal = medicoes.reduce((s, m) => s + (m.custo ?? 0), 0);
      custoPorPerguntaRespondida = r6(custoTotal / perguntasRespondidas);
    }
    // com gatilho e sem execução de "resposta": não medido, e não "custou zero"
  }

  // 6. Indicadores secundários
  const rodadasVerificador = medicoes.reduce(
    (s, m) => s + ((m.rodadasVerificador ?? 0) > 0 ? (m.rodadasVerificador ?? 0) : m.gatilho === "verificacao" ? 1 : 0),
    0,
  );
  const checksFalhosAoEncerrar = medicoes.filter(
    (m) => m.veredito === "fail" || m.stopKind === "check-fail" || m.classeFalha === "check-fail",
  ).length;

  // Arquivos regravados após aprovação
  const arquivosAprovadosEm = new Map<string, number>();
  for (const ap of aprovacoesOrdenadas) {
    if (!IS_APROVACAO(ap.a) || !ap.arquivos?.length) continue;
    for (const arq of ap.arquivos) {
      const p = normPath(arq);
      const prev = arquivosAprovadosEm.get(p);
      if (prev === undefined || ap.at < prev) arquivosAprovadosEm.set(p, ap.at);
    }
  }
  const regravados = new Set<string>();
  for (const mod of arquivosModificados) {
    const p = normPath(mod.arquivo);
    const aprovAt = arquivosAprovadosEm.get(p);
    if (aprovAt !== undefined && mod.at > aprovAt) regravados.add(p);
  }
  const arquivosRegravadosAposAprovacao = Math.max(regravados.size, input.arquivosRegravadosAposAprovacao ?? 0);

  // Recusas de perguntar por motivo
  const recusasPerguntarPorMotivo: Record<string, number> = {};
  for (const r of recusasPerguntar) {
    const m = r.motivo.trim() || "outro";
    recusasPerguntarPorMotivo[m] = (recusasPerguntarPorMotivo[m] ?? 0) + 1;
  }

  // % de respostas iguais à recomendada (sem dupla contagem entre ask e decisoes)
  let totalComRecomendada = 0;
  let aceitouRecomendada = 0;
  const perguntasComRecVistas = new Set<string>();
  for (const { ask } of asks) {
    if (ask.recomendada && ask.picked != null && ask.picked !== "") {
      totalComRecomendada++;
      if (norm(ask.picked) === norm(ask.recomendada)) aceitouRecomendada++;
      if (ask.q) perguntasComRecVistas.add(norm(ask.q));
    }
  }
  for (const d of decisoes) {
    if (!d.recomendada) continue;
    if (perguntasComRecVistas.has(norm(d.q))) continue;
    totalComRecomendada++;
    if (norm(d.a) === norm(d.recomendada)) aceitouRecomendada++;
  }
  const taxaAceiteRecomendada = totalComRecomendada > 0 ? r3(aceitouRecomendada / totalComRecomendada) : null;

  // Suposições
  const taxaSuposicoesCustoBaixo =
    suposicoes.length > 0 ? r3(suposicoes.filter((s) => s.custo === "baixo").length / suposicoes.length) : null;
  const suposicoesRevertidas = suposicoes.filter((s) => s.revertida === true || s.status === "revertida").length;

  // Perguntas na implementação
  const perguntasImplVistas = new Set<string>();
  let perguntasNaImplementacao = 0;
  for (const { ask } of asks) {
    if (ask.kind !== "question") continue;
    if (ask.fase && implFases.has(ask.fase)) {
      perguntasNaImplementacao++;
      if (ask.q) perguntasImplVistas.add(norm(ask.q));
    }
  }
  for (const d of decisoes) {
    if (perguntasImplVistas.has(norm(d.q))) continue;
    if (d.etapa === "implementacao" || (d.fase && implFases.has(d.fase))) {
      perguntasNaImplementacao++;
    }
  }

  return {
    kpiPrincipal: {
      ajustesPedidos,
      mensagensCorrecao,
      fasesReabertas,
      totalCorrecoes,
      criteriosEntregues,
      correcoesPorCriterio,
    },
    cargaUsuario: {
      interacoesBloqueantes,
      tempoPrimeiroArtefatoMs,
      custoPorPerguntaRespondida,
    },
    secundarios: {
      rodadasVerificador,
      checksFalhosAoEncerrar,
      arquivosRegravadosAposAprovacao,
      recusasPerguntarPorMotivo,
      taxaAceiteRecomendada,
      taxaSuposicoesCustoBaixo,
      suposicoesRevertidas,
      perguntasNaImplementacao,
      mudancasDeIdeia,
    },
  };
}
