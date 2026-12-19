import type { ExtraTool } from "../core/session.js";

/**
 * Parecer estruturado com prova ancorada (`relatar_parecer`), laço convergente (VERI-02 + VERI-06)
 * e resposta com evidência do autor (`responder_parecer`, EXEC-15).
 */

export type VereditoSpec = "conforme" | "corrigir" | "inconclusivo";
export type VereditoQualidade = "aprovado" | "corrigir" | "inconclusivo";
export type SeveridadeAchado = "grave" | "importante" | "menor";

export interface AchadoParecer {
  id: string;
  severidade: SeveridadeAchado;
  categoria: string;
  /** Caminho e linha no formato `arquivo:linha` ou `arquivo` quando medida de tela. */
  onde: string;
  falha: string;
  /** Trecho literal do pacote de revisão ou id de medida (obrigatório em grave/importante). */
  prova: string;
  correcao: string;
  criterio?: string;
}

export interface ItemAnteriorReleitura {
  id: string;
  status: "resolvido" | "persiste" | "procede_contestacao" | "nao_procede_contestacao";
  nota?: string;
}

export interface ParecerEstruturado {
  veredito_spec: VereditoSpec;
  veredito_qualidade: VereditoQualidade;
  achados: AchadoParecer[];
  nao_verificavel: string[];
  itens_anteriores?: ItemAnteriorReleitura[];
  fora_do_escopo?: string[];
  resumo?: string;
}

export interface ContextoValidacaoPacote {
  /** Arquivos presentes no pacote de revisão (caminhos relativos POSIX). */
  arquivosNoPacote: string[];
  /** Mapa opcional de `arquivo -> total de linhas` ou conteúdo para validar `arquivo:linha` e prova literal. */
  conteudoPorArquivo?: Record<string, string>;
  /** Texto bruto do diff/pacote para conferir provas literais. */
  textoPacote?: string;
  /** IDs de medidas de tela válidos (VERI-11a/b), ex.: `MED-01`, `contraste-1`. */
  medidasIds?: string[];
  /** Indica se é releitura (rodada > 0): exige resposta item a item aos achados anteriores. */
  achadosAnterioresIds?: string[];
}

export interface ValidacaoParecerResultado {
  ok: boolean;
  erros: string[];
  parecer?: ParecerEstruturado;
}

const VEREDITOS_SPEC = new Set<VereditoSpec>(["conforme", "corrigir", "inconclusivo"]);
const VEREDITOS_QUAL = new Set<VereditoQualidade>(["aprovado", "corrigir", "inconclusivo"]);
const SEVERIDADES = new Set<SeveridadeAchado>(["grave", "importante", "menor"]);
const NAO_TESTADO_RE = /\b(n[aã]o\s+testad[oa]|not\s+tested|untested|sem\s+testar)\b/i;

function normPath(p: string): string {
  return p.trim().replace(/\\/g, "/").replace(/^\.\//, "");
}

function extrairArquivoELinha(onde: string): { arquivo: string; linha?: number } {
  const s = onde.trim();
  const m = /^(.+?):(\d+)(?:[-–]\d+)?$/.exec(s);
  if (m) return { arquivo: normPath(m[1]), linha: Number(m[2]) };
  return { arquivo: normPath(s) };
}

/**
 * Valida em código um parecer estruturado (VERI-02):
 * - Proíbe `aprovado`/`conforme` quando existe achado `grave` ou `importante`.
 * - "não testado" nunca conta como aprovado (exige `inconclusivo` ou `corrigir`).
 * - Quando há `ctx` de pacote: `onde` deve citar arquivo presente no pacote e linha válida; `prova` de achado `grave`
 *   deve aparecer literalmente no pacote/arquivo ou corresponder a um id de medida válido.
 * - Zero achados com `conforme` + `aprovado` é explicitamente aceito.
 */
export function validarParecerEstruturado(
  raw: Record<string, unknown>,
  ctx?: ContextoValidacaoPacote,
): ValidacaoParecerResultado {
  const erros: string[] = [];
  const vSpec = typeof raw.veredito_spec === "string" ? (raw.veredito_spec.trim().toLowerCase() as VereditoSpec) : undefined;
  const vQual = typeof raw.veredito_qualidade === "string" ? (raw.veredito_qualidade.trim().toLowerCase() as VereditoQualidade) : undefined;

  if (!vSpec || !VEREDITOS_SPEC.has(vSpec)) erros.push("veredito_spec inválido: use conforme, corrigir ou inconclusivo.");
  if (!vQual || !VEREDITOS_QUAL.has(vQual)) erros.push("veredito_qualidade inválido: use aprovado, corrigir ou inconclusivo.");

  const rawAchados = Array.isArray(raw.achados) ? raw.achados : [];
  const achados: AchadoParecer[] = [];
  const arquivosSet = new Set((ctx?.arquivosNoPacote ?? []).map(normPath));
  const medidasSet = new Set(ctx?.medidasIds ?? []);
  const textoPacote = ctx?.textoPacote ?? "";

  for (let i = 0; i < rawAchados.length; i++) {
    const it = rawAchados[i] as Record<string, unknown> | null;
    if (!it || typeof it !== "object") {
      erros.push(`achados[${i}] inválido.`);
      continue;
    }
    const id = typeof it.id === "string" && it.id.trim() ? it.id.trim() : `A-${String(i + 1).padStart(2, "0")}`;
    const sev = typeof it.severidade === "string" ? (it.severidade.trim().toLowerCase() as SeveridadeAchado) : undefined;
    const categoria = typeof it.categoria === "string" ? it.categoria.trim() : "";
    const onde = typeof it.onde === "string" ? it.onde.trim() : "";
    const falha = typeof it.falha === "string" ? it.falha.trim() : "";
    const prova = typeof it.prova === "string" ? it.prova.trim() : "";
    const correcao = typeof it.correcao === "string" ? it.correcao.trim() : "";
    const criterio = typeof it.criterio === "string" && it.criterio.trim() ? it.criterio.trim() : undefined;

    if (!sev || !SEVERIDADES.has(sev)) erros.push(`Achado ${id}: severidade inválida (use grave, importante ou menor).`);
    if (!onde) erros.push(`Achado ${id}: informe 'onde' (arquivo:linha ou id da medida).`);
    if (!falha) erros.push(`Achado ${id}: descreva 'falha'.`);
    if (!correcao) erros.push(`Achado ${id}: informe 'correcao'.`);
    if ((sev === "grave" || sev === "importante") && !prova) {
      erros.push(`Achado ${id} (${sev}): exige 'prova' literal do pacote ou id de medida.`);
    }

    if (ctx && onde) {
      const ehMedida = medidasSet.has(onde);
      if (!ehMedida && arquivosSet.size > 0) {
        const { arquivo, linha } = extrairArquivoELinha(onde);
        if (!arquivosSet.has(arquivo)) {
          erros.push(`Achado ${id}: arquivo “${arquivo}” não consta no pacote de revisão.`);
        } else if (linha !== undefined && ctx.conteudoPorArquivo?.[arquivo] !== undefined) {
          const totalLinhas = ctx.conteudoPorArquivo[arquivo].split(/\r?\n/).length;
          if (linha < 1 || linha > totalLinhas) {
            erros.push(`Achado ${id}: linha ${linha} não existe em ${arquivo} (total: ${totalLinhas}).`);
          }
        }
      }

      if (sev === "grave" && prova) {
        const ehMedProva = medidasSet.has(prova);
        const { arquivo } = extrairArquivoELinha(onde);
        const contArq = ctx.conteudoPorArquivo?.[arquivo] ?? "";
        const temNoPacote = (textoPacote && textoPacote.includes(prova)) || (contArq && contArq.includes(prova));
        if (!ehMedProva && (textoPacote || contArq) && !temNoPacote) {
          erros.push(`Achado grave ${id}: a prova informada não aparece literalmente no pacote nem nas medidas.`);
        }
      }
    }

    if (sev && SEVERIDADES.has(sev)) {
      achados.push({
        id,
        severidade: sev,
        categoria: categoria || "geral",
        onde,
        falha,
        prova,
        correcao,
        ...(criterio ? { criterio } : {}),
      });
    }
  }

  const naoVerificavel = Array.isArray(raw.nao_verificavel)
    ? raw.nao_verificavel.map((x) => String(x).trim()).filter(Boolean)
    : [];

  const resumo = typeof raw.resumo === "string" ? raw.resumo.trim() : undefined;
  const temGraveOuImportante = achados.some((a) => a.severidade === "grave" || a.severidade === "importante");

  if (temGraveOuImportante && vSpec === "conforme" && vQual === "aprovado") {
    erros.push("Não é permitido aprovar (conforme/aprovado) quando há achado grave ou importante.");
  }

  const textoGlobal = [resumo ?? "", ...naoVerificavel].join(" ");
  if (NAO_TESTADO_RE.test(textoGlobal) && vSpec === "conforme" && vQual === "aprovado") {
    erros.push("“Não testado” nunca conta como aprovado: use inconclusivo ou corrigir.");
  }

  const rawAnteriores = Array.isArray(raw.itens_anteriores) ? raw.itens_anteriores : undefined;
  const itensAnteriores: ItemAnteriorReleitura[] | undefined = rawAnteriores
    ?.filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      id: String(x.id ?? "").trim(),
      status: String(x.status ?? "persiste").trim() as ItemAnteriorReleitura["status"],
      ...(typeof x.nota === "string" && x.nota.trim() ? { nota: x.nota.trim() } : {}),
    }))
    .filter((x) => !!x.id);

  if (ctx?.achadosAnterioresIds?.length) {
    const respondidos = new Set((itensAnteriores ?? []).map((x) => x.id));
    const faltam = ctx.achadosAnterioresIds.filter((id) => !respondidos.has(id));
    if (faltam.length) {
      erros.push(`Releitura incompleta: responda item a item aos achados anteriores ausentes (${faltam.join(", ")}).`);
    }
  }

  const foraDoEscopo = Array.isArray(raw.fora_do_escopo)
    ? raw.fora_do_escopo.map((x) => String(x).trim()).filter(Boolean)
    : undefined;

  if (erros.length) return { ok: false, erros };

  return {
    ok: true,
    erros: [],
    parecer: {
      veredito_spec: vSpec!,
      veredito_qualidade: vQual!,
      achados,
      nao_verificavel: naoVerificavel,
      ...(itensAnteriores?.length ? { itens_anteriores: itensAnteriores } : {}),
      ...(foraDoEscopo?.length ? { fora_do_escopo: foraDoEscopo } : {}),
      ...(resumo ? { resumo } : {}),
    },
  };
}

/** VERI-06: só achado `grave` ou `importante` (ou veredito `corrigir` com grave/importante) abre rodada de correção; `menor` vira pendência. */
export function precisaRodadaCorrecao(p: ParecerEstruturado): boolean {
  const temBloqueante = p.achados.some((a) => a.severidade === "grave" || a.severidade === "importante");
  if (temBloqueante) return true;
  if (p.achados.length === 0 && (p.veredito_spec === "corrigir" || p.veredito_qualidade === "corrigir")) return true;
  return false;
}

/** Formata o parecer estruturado em texto legível (compatível com cartões e planos). */
export function formatarParecerEstruturado(p: ParecerEstruturado): string {
  const veredito = precisaRodadaCorrecao(p)
    ? "corrigir"
    : p.veredito_spec === "inconclusivo" || p.veredito_qualidade === "inconclusivo"
      ? "inconclusivo"
      : "aprovado";
  const linhas = [
    `VEREDITO: ${veredito}`,
    `Especificação: ${p.veredito_spec} · Qualidade: ${p.veredito_qualidade}`,
  ];
  if (p.resumo) linhas.push(`Resumo: ${p.resumo}`);
  if (p.achados.length) {
    linhas.push("Achados:");
    for (const a of p.achados) {
      linhas.push(`- [${a.id}] (${a.severidade} · ${a.categoria}) ${a.onde}: ${a.falha} → ${a.correcao}${a.prova ? ` (prova: ${a.prova})` : ""}`);
    }
  } else {
    linhas.push("Achados: nenhum.");
  }
  if (p.nao_verificavel.length) {
    linhas.push(`Não verificável: ${p.nao_verificavel.join("; ")}`);
  }
  if (p.fora_do_escopo?.length) {
    linhas.push(`Fora do escopo (não reabre rodada): ${p.fora_do_escopo.join("; ")}`);
  }
  return linhas.join("\n");
}

// ---------------------------------------------------------------- EXEC-15: responder_parecer

export interface RespostaItemParecer {
  id: string;
  status: "corrigido" | "contestado";
  evidencia: string;
}

export interface ValidacaoRespostaParecer {
  ok: boolean;
  erros: string[];
  itens?: RespostaItemParecer[];
}

/**
 * Valida a resposta do autor aos achados graves/importantes da rodada anterior (EXEC-15):
 * - Todos os achados obrigatórios precisam ser respondidos.
 * - `corrigido` exige mudança no diff da rodada (quando informado).
 * - `contestado` exige evidência concreta (`arquivo:linha`, saída de comando ou trecho do plano).
 */
export function validarRespostaParecer(
  raw: Record<string, unknown>,
  o: { achadosObrigatoriosIds: string[]; arquivosNoDiffRodada?: string[] },
): ValidacaoRespostaParecer {
  const erros: string[] = [];
  const lista = Array.isArray(raw.itens) ? raw.itens : [];
  if (!lista.length && o.achadosObrigatoriosIds.length > 0) {
    return { ok: false, erros: ["Informe todos os itens respondidos em itens[]."] };
  }
  const itens: RespostaItemParecer[] = [];
  const vistos = new Set<string>();
  const temDiff = (o.arquivosNoDiffRodada?.length ?? 0) > 0;

  for (let i = 0; i < lista.length; i++) {
    const it = lista[i] as Record<string, unknown> | null;
    if (!it || typeof it !== "object") {
      erros.push(`itens[${i}] inválido.`);
      continue;
    }
    const id = typeof it.id === "string" ? it.id.trim() : "";
    const status = it.status === "corrigido" || it.status === "contestado" ? it.status : undefined;
    const evidencia = typeof it.evidencia === "string" ? it.evidencia.trim() : "";
    if (!id) erros.push(`itens[${i}]: informe o id do achado.`);
    if (!status) erros.push(`Item ${id || i}: status deve ser "corrigido" ou "contestado".`);
    if (!evidencia || evidencia.length < 4) erros.push(`Item ${id || i}: informe evidência concreta (arquivo:linha, comando ou trecho do plano).`);
    if (status === "corrigido" && o.arquivosNoDiffRodada !== undefined && !temDiff) {
      erros.push(`Item ${id}: marcado como "corrigido", mas não houve mudança no diff da rodada.`);
    }
    if (status === "contestado" && !/(:[0-9]+|plano\/|src\/|test\/|exit\s+0|passou|AC-\d{3}|D-\d{4})/i.test(evidencia)) {
      erros.push(`Item ${id}: contestação exige referência verificável (arquivo:linha, plano/, critério AC-NNN, decisão D-NNNN ou saída de comando).`);
    }
    if (id && status && evidencia) {
      vistos.add(id);
      itens.push({ id, status, evidencia });
    }
  }

  const faltam = o.achadosObrigatoriosIds.filter((id) => !vistos.has(id));
  if (faltam.length) {
    erros.push(`Faltam respostas para os achados obrigatórios: ${faltam.join(", ")}.`);
  }

  return erros.length ? { ok: false, erros } : { ok: true, erros: [], itens };
}

/** Ferramenta `relatar_parecer` para agentes verificadores/revisores (VERI-02). Encerra a execução ao validar. */
export function ferramentaRelatarParecer(
  onParecer: (p: ParecerEstruturado) => string | void,
  getCtx?: () => ContextoValidacaoPacote | undefined,
): ExtraTool {
  return {
    tool: {
      name: "relatar_parecer",
      description:
        "Entrega o parecer estruturado da revisão e encerra este passo. Só aprove (conforme + aprovado) se não houver achado grave nem importante e tudo o que importa tiver sido verificado; 'não testado' nunca conta como aprovado. Zero achados é válido. Cite arquivo:linha existente no pacote e trecho literal como prova em achados graves.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["veredito_spec", "veredito_qualidade", "achados", "nao_verificavel"],
        properties: {
          veredito_spec: { type: "string", enum: ["conforme", "corrigir", "inconclusivo"] },
          veredito_qualidade: { type: "string", enum: ["aprovado", "corrigir", "inconclusivo"] },
          resumo: { type: "string" },
          achados: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "severidade", "categoria", "onde", "falha", "prova", "correcao"],
              properties: {
                id: { type: "string" },
                severidade: { type: "string", enum: ["grave", "importante", "menor"] },
                categoria: { type: "string" },
                onde: { type: "string" },
                falha: { type: "string" },
                prova: { type: "string" },
                correcao: { type: "string" },
                criterio: { type: "string" },
              },
            },
          },
          nao_verificavel: { type: "array", items: { type: "string" } },
          itens_anteriores: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "status"],
              properties: {
                id: { type: "string" },
                status: { type: "string", enum: ["resolvido", "persiste", "procede_contestacao", "nao_procede_contestacao"] },
                nota: { type: "string" },
              },
            },
          },
          fora_do_escopo: { type: "array", items: { type: "string" } },
        },
      } as never,
    },
    async run(args) {
      const val = validarParecerEstruturado(args, getCtx?.());
      if (!val.ok) return `erro: ${val.erros.join(" ")}`;
      const err = onParecer(val.parecer!);
      if (err) return `erro: ${err}`;
      return {
        text: `Parecer registrado (${val.parecer!.veredito_spec} / ${val.parecer!.veredito_qualidade}, ${val.parecer!.achados.length} achado(s)).`,
        encerrar: true,
      };
    },
  };
}

/** Ferramenta `responder_parecer` para o autor responder item a item na rodada de correção (EXEC-15). */
export function ferramentaResponderParecer(
  onResponder: (itens: RespostaItemParecer[]) => string | void,
  getCtx: () => { achadosObrigatoriosIds: string[]; arquivosNoDiffRodada?: string[] },
): ExtraTool {
  return {
    tool: {
      name: "responder_parecer",
      description:
        "Responde item a item aos achados graves e importantes do revisor antes de concluir a rodada de correção. Marque 'corrigido' (exige alteração real) ou 'contestado' (exige evidência concreta: arquivo:linha, plano/, critério AC-NNN ou saída de comando).",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["itens"],
        properties: {
          itens: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "status", "evidencia"],
              properties: {
                id: { type: "string" },
                status: { type: "string", enum: ["corrigido", "contestado"] },
                evidencia: { type: "string" },
              },
            },
          },
        },
      } as never,
    },
    async run(args) {
      const val = validarRespostaParecer(args, getCtx());
      if (!val.ok) return `erro: ${val.erros.join(" ")}`;
      const err = onResponder(val.itens!);
      if (err) return `erro: ${err}`;
      return `Respostas ao parecer registradas (${val.itens!.length} item(ns)). Agora você pode concluir a tarefa ou fase.`;
    },
  };
}

// ---------------------------------------------------------------- VERI-22: Segunda leitura só para achado grave

export interface RefutacaoAchado {
  id: string;
  refutado: boolean;
  onde?: string;
  evidencia: string;
}

export interface ResultadoRefutacaoParecer {
  parecer: ParecerEstruturado;
  derrubados: string[];
  mantidos: string[];
}

const PESO_SEVERIDADE: Record<SeveridadeAchado, number> = {
  grave: 3,
  importante: 2,
  menor: 1,
};

function normalizarProvaAchado(prova: string): string {
  return String(prova ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Deduplica achados pelo trecho de `prova` normalizado, mantendo a maior severidade em caso de duplicata (VERI-22).
 * Achados sem prova não são colapsados entre si.
 */
export function deduplicarAchadosPorProva(achados: AchadoParecer[]): AchadoParecer[] {
  const resultado: AchadoParecer[] = [];
  const indicePorProva = new Map<string, number>();

  for (const achado of achados) {
    const chave = normalizarProvaAchado(achado.prova);
    if (!chave) {
      resultado.push(achado);
      continue;
    }

    const idx = indicePorProva.get(chave);
    if (idx === undefined) {
      indicePorProva.set(chave, resultado.length);
      resultado.push(achado);
      continue;
    }

    const atual = resultado[idx];
    if (PESO_SEVERIDADE[achado.severidade] > PESO_SEVERIDADE[atual.severidade]) {
      resultado[idx] = achado;
    }
  }

  return resultado;
}

/**
 * Seleciona **SOMENTE** achados com `severidade === "grave"` para a segunda leitura de refutação (VERI-22).
 * Nunca dispara para achados `importante` ou `menor`.
 */
export function selecionarAchadosParaRefutacao(parecer: ParecerEstruturado): AchadoParecer[] {
  return parecer.achados.filter((a) => a.severidade === "grave");
}

function refutacaoAncoradaEmContexto(
  ref: RefutacaoAchado,
  ctx?: ContextoValidacaoPacote,
): boolean {
  if (!ref.refutado) return false;
  if (!ref.onde || !ref.onde.trim()) return false;
  if (!ref.evidencia || !ref.evidencia.trim()) return false;
  if (!ctx) return false;

  const { arquivo, linha } = extrairArquivoELinha(ref.onde);
  if (!arquivo || linha === undefined || !Number.isInteger(linha) || linha < 1) {
    return false;
  }

  const arquivosSet = new Set((ctx.arquivosNoPacote ?? []).map(normPath));
  const conteudosNorm = new Map<string, string>();
  for (const [k, v] of Object.entries(ctx.conteudoPorArquivo ?? {})) {
    conteudosNorm.set(normPath(k), v);
  }

  const existeNoPacote = arquivosSet.has(arquivo) || conteudosNorm.has(arquivo);
  if (!existeNoPacote) return false;

  const conteudo = conteudosNorm.get(arquivo);
  if (conteudo !== undefined) {
    const totalLinhas = conteudo.split(/\r?\n/).length;
    if (linha < 1 || linha > totalLinhas) return false;
  }

  return true;
}

/**
 * Aplica refutações de segunda leitura sobre um parecer estruturado (VERI-22):
 * - Só pode derrubar achados `grave` quando `refutado === true` e `onde` aponta para `arquivo:linha` existente em `ctx`.
 * - Se não for verificável, o achado continua valendo.
 * - NUNCA cria achados novos e NUNCA altera achados `importante` ou `menor`.
 */
export function aplicarRefutacao(
  parecer: ParecerEstruturado,
  refutacoes: RefutacaoAchado[],
  ctx?: ContextoValidacaoPacote,
): ResultadoRefutacaoParecer {
  const porId = new Map<string, RefutacaoAchado>();
  for (const r of refutacoes) {
    const id = r?.id?.trim();
    if (id && !porId.has(id)) porId.set(id, r);
  }

  const achadosRestantes: AchadoParecer[] = [];
  const derrubados: string[] = [];
  const mantidos: string[] = [];

  for (const achado of parecer.achados) {
    if (achado.severidade !== "grave") {
      achadosRestantes.push(achado);
      mantidos.push(achado.id);
      continue;
    }

    const ref = porId.get(achado.id);
    if (ref && refutacaoAncoradaEmContexto(ref, ctx)) {
      derrubados.push(achado.id);
    } else {
      achadosRestantes.push(achado);
      mantidos.push(achado.id);
    }
  }

  const aindaTemBloqueante = achadosRestantes.some(
    (a) => a.severidade === "grave" || a.severidade === "importante",
  );
  const veredito_spec: VereditoSpec =
    derrubados.length > 0 && !aindaTemBloqueante && parecer.veredito_spec === "corrigir"
      ? "conforme"
      : parecer.veredito_spec;
  const veredito_qualidade: VereditoQualidade =
    derrubados.length > 0 && !aindaTemBloqueante && parecer.veredito_qualidade === "corrigir"
      ? "aprovado"
      : parecer.veredito_qualidade;

  return {
    parecer: {
      ...parecer,
      veredito_spec,
      veredito_qualidade,
      achados: achadosRestantes,
    },
    derrubados,
    mantidos,
  };
}
