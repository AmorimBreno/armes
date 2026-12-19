import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { FonteCusto } from "./metricas.js";

/**
 * Ledger de promoção de técnicas (ECON-12, docs/TECNICAS.md, docs/PLANO-FLUXO-DESENVOLVIMENTO.md §6.3).
 *
 * Cada técnica versionada registra em `tecnicas/<id>/ledger.yaml` (somente acréscimo) o pré-registro do experimento
 * (hipótese, controle, desenho, efeito mínimo, n calculado, fonte de custo única, orçamento e regras de parada/decisão),
 * o resultado em faixa com falhas e timeouts no denominador, e a decisão assinada por uma pessoa.
 *
 * Promoções sem ledger completo são recusadas; experimentos negativos alimentam `docs/NEGATIVOS.md`.
 */

export const FONTES_CUSTO_LEDGER: readonly FonteCusto[] = ["provider", "table", "catalog", "demo"] as const;
export const DECISOES_LEDGER = ["promover", "descartar", "manter-controle", "inconclusivo"] as const;
export type DecisaoLedger = (typeof DECISOES_LEDGER)[number];

export interface ResultadoLedger {
  /** tamanho total da amostra no denominador (inclui falhas, timeouts e "sem alterações") */
  n: number;
  /** falhas incluídas no denominador */
  falhas: number;
  /** timeouts incluídos no denominador */
  timeouts: number;
  /** resultado expresso em faixa/intervalo (ex.: "15/30 (50%, IC 95% 33%–67%) vs 21/30 (70%)") */
  faixa: string;
  /** execuções sem alterações incluídas no denominador (opcional) */
  semAlteracoes?: number;
  /** custo observado na fonte de custo declarada (opcional) */
  custoObservadoUsd?: number;
}

export interface LedgerEntrada {
  /** identificador opcional do experimento/técnica */
  id?: string;
  /** título legível do experimento/técnica (usado na geração de docs/NEGATIVOS.md) */
  nome?: string;
  /** versão da técnica avaliada */
  versao?: string;
  hipotese: string;
  controle: string;
  desenho: string;
  efeitoMinimo: string;
  nCalculado: number;
  fonteCusto: FonteCusto;
  orcamentoUsd: number;
  regraParada: string;
  regraDecisao: string;
  resultado: ResultadoLedger;
  decisao: DecisaoLedger;
  assinaturaHumana: string;
  /** data ISO no formato YYYY-MM-DD */
  data: string;
  /** arquivos/relatórios que comprovam a medição (opcional) */
  evidencia?: string;
  /** lição prática para evitar reincidência (opcional) */
  licao?: string;
}

export interface LeituraLedger {
  existe: boolean;
  arquivo: string;
  entradas: Partial<LedgerEntrada>[];
  erros: string[];
}

export interface ValidacaoLedger {
  valido: boolean;
  erros: string[];
}

export interface VerificacaoPromocao {
  pode: boolean;
  motivos: string[];
  entrada?: LedgerEntrada;
}

const ASSINATURAS_PROIBIDAS = new Set(["auto", "automatico", "automático", "agente", "bot", "llm", "ia", "ai", "sistema", "ci"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const nonEmptyStr = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

function isValidIsoDate(s: string): boolean {
  if (!ISO_DATE.test(s.trim())) return false;
  const [y, m, d] = s.trim().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Lê `tecnicas/<id>/ledger.yaml` (ou um caminho direto para `.yaml`).
 * Aceita lista raiz (`- hipotese: ...`) ou objeto `{ tecnica?, entradas: [...] }`.
 */
export function lerLedger(dir: string): LeituraLedger {
  const arquivo = /\.ya?ml$/i.test(dir) ? dir : join(dir, "ledger.yaml");
  if (!existsSync(arquivo)) {
    return { existe: false, arquivo, entradas: [], erros: [] };
  }
  let raw: unknown;
  try {
    raw = parse(readFileSync(arquivo, "utf8"));
  } catch (e) {
    return { existe: true, arquivo, entradas: [], erros: [`ledger.yaml inválido: ${(e as Error).message}`] };
  }

  let lista: unknown[];
  let tecnicaId: string | undefined;
  if (Array.isArray(raw)) {
    lista = raw;
  } else if (isObj(raw) && Array.isArray(raw.entradas)) {
    lista = raw.entradas;
    if (nonEmptyStr(raw.tecnica)) tecnicaId = raw.tecnica.trim();
    else if (nonEmptyStr(raw.id)) tecnicaId = raw.id.trim();
  } else {
    return {
      existe: true,
      arquivo,
      entradas: [],
      erros: ["ledger.yaml precisa ser uma lista de entradas ou um objeto com a chave `entradas`"],
    };
  }

  const erros: string[] = [];
  const entradas: Partial<LedgerEntrada>[] = [];
  for (let i = 0; i < lista.length; i++) {
    const item = lista[i];
    if (!isObj(item)) {
      erros.push(`entrada[${i}] não é um mapa YAML válido`);
      continue;
    }
    const normItem = { ...item } as Partial<LedgerEntrada>;
    if (normItem.versao !== undefined && typeof normItem.versao === "number") {
      normItem.versao = String(normItem.versao);
    }
    if (!normItem.id && tecnicaId) normItem.id = tecnicaId;
    entradas.push(normItem);
  }
  return { existe: true, arquivo, entradas, erros };
}

/**
 * Valida uma entrada do ledger de promoção, exigindo todos os campos do pré-registro,
 * o resultado em faixa com `n`, `falhas` e `timeouts` no denominador, a decisão e a assinatura humana.
 */
export function validarEntradaLedger(entrada: unknown): ValidacaoLedger {
  const erros: string[] = [];
  if (!isObj(entrada)) {
    return { valido: false, erros: ["entrada do ledger precisa ser um objeto"] };
  }

  if (!nonEmptyStr(entrada.hipotese)) erros.push("hipotese ausente ou vazia");
  if (!nonEmptyStr(entrada.controle)) erros.push("controle ausente ou vazio");
  if (!nonEmptyStr(entrada.desenho)) erros.push("desenho ausente ou vazio (ex.: pareado, nao-pareado, replay, simulacao)");

  const em = entrada.efeitoMinimo;
  const efeitoValido = nonEmptyStr(em) || (typeof em === "number" && Number.isFinite(em) && em > 0);
  if (!efeitoValido) erros.push("efeitoMinimo ausente ou inválido");

  if (typeof entrada.nCalculado !== "number" || !Number.isInteger(entrada.nCalculado) || entrada.nCalculado < 1) {
    erros.push("nCalculado precisa ser um inteiro >= 1");
  }

  if (!nonEmptyStr(entrada.fonteCusto) || !(FONTES_CUSTO_LEDGER as readonly string[]).includes(entrada.fonteCusto)) {
    erros.push(`fonteCusto inválida (use ${FONTES_CUSTO_LEDGER.join(" | ")})`);
  }

  if (typeof entrada.orcamentoUsd !== "number" || !Number.isFinite(entrada.orcamentoUsd) || entrada.orcamentoUsd < 0) {
    erros.push("orcamentoUsd precisa ser um número >= 0");
  }

  if (!nonEmptyStr(entrada.regraParada)) erros.push("regraParada ausente ou vazia");
  if (!nonEmptyStr(entrada.regraDecisao)) erros.push("regraDecisao ausente ou vazia");

  // Resultado
  const res = entrada.resultado;
  if (!isObj(res)) {
    erros.push("resultado ausente (precisa conter n, falhas, timeouts e faixa)");
  } else {
    const nOk = typeof res.n === "number" && Number.isInteger(res.n) && res.n >= 1;
    if (!nOk) erros.push("resultado.n precisa ser um inteiro >= 1");

    const fOk = typeof res.falhas === "number" && Number.isInteger(res.falhas) && res.falhas >= 0;
    if (!fOk) erros.push("resultado.falhas precisa ser um inteiro >= 0");
    else if (nOk && (res.falhas as number) > (res.n as number)) erros.push("resultado.falhas não pode ser maior que resultado.n");

    const tOk = typeof res.timeouts === "number" && Number.isInteger(res.timeouts) && res.timeouts >= 0;
    if (!tOk) erros.push("resultado.timeouts precisa ser um inteiro >= 0");
    else if (nOk && (res.timeouts as number) > (res.n as number)) erros.push("resultado.timeouts não pode ser maior que resultado.n");

    if (!nonEmptyStr(res.faixa)) erros.push("resultado.faixa ausente ou vazia (reporte em faixa, não só um ponto)");
  }

  if (!nonEmptyStr(entrada.decisao) || !(DECISOES_LEDGER as readonly string[]).includes(entrada.decisao)) {
    erros.push(`decisao inválida (use ${DECISOES_LEDGER.join(" | ")})`);
  }

  if (!nonEmptyStr(entrada.assinaturaHumana)) {
    erros.push("assinaturaHumana ausente (promoção/decisão exige assinatura humana)");
  } else if (ASSINATURAS_PROIBIDAS.has(entrada.assinaturaHumana.trim().toLowerCase())) {
    erros.push(`assinaturaHumana inválida ("${entrada.assinaturaHumana}"): decisão precisa ser assinada por uma pessoa`);
  }

  if (!nonEmptyStr(entrada.data) || !isValidIsoDate(entrada.data)) {
    erros.push("data ausente ou inválida (use formato ISO YYYY-MM-DD)");
  }

  return { valido: erros.length === 0, erros };
}

/**
 * Verifica se a técnica na pasta `dir` tem entrada `"promover"` completa e válida em `ledger.yaml`
 * (opcionalmente filtrando por `versao`).
 */
export function podePromoverTecnica(dir: string, versao?: string): VerificacaoPromocao {
  const lido = lerLedger(dir);
  if (!lido.existe) {
    return { pode: false, motivos: ["ledger.yaml não encontrado na pasta da técnica"] };
  }
  if (lido.erros.length > 0) {
    return { pode: false, motivos: lido.erros };
  }

  const candidatas = lido.entradas.filter((e) => {
    if (e.decisao !== "promover") return false;
    if (versao !== undefined && String(e.versao ?? "") !== String(versao)) return false;
    return true;
  });

  if (candidatas.length === 0) {
    return {
      pode: false,
      motivos: [
        versao !== undefined
          ? `nenhuma entrada com decisao "promover" para a versão ${versao} em ledger.yaml`
          : `nenhuma entrada com decisao "promover" em ledger.yaml`,
      ],
    };
  }

  // Ledger é somente acréscimo: avalia a entrada "promover" mais recente para a versão pedida
  const ultima = candidatas[candidatas.length - 1];
  const valid = validarEntradaLedger(ultima);
  if (!valid.valido) {
    return { pode: false, motivos: valid.erros };
  }
  return { pode: true, motivos: [], entrada: ultima as LedgerEntrada };
}

const escCell = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();

/**
 * Gera o conteúdo Markdown de `docs/NEGATIVOS.md` a partir de entradas do ledger (filtra automaticamente
 * entradas que não foram promovidas: `descartar`, `manter-controle`, `inconclusivo`).
 */
export function gerarMarkdownNegativos(entradas: LedgerEntrada[]): string {
  const negativos = entradas.filter((e) => e.decisao !== "promover");

  const linhas: string[] = [
    "# Experimentos negativos",
    "",
    "> Registro estruturado pelo esquema do ledger de promoção (`src/tecnicas/ledger.ts`, ECON-12). Todo experimento que não superou o controle ou violou a relação custo × qualidade fica documentado aqui para evitar que técnicas já refutadas voltem ao padrão (INC-64).",
    "",
  ];

  if (negativos.length === 0) {
    linhas.push("_Nenhum experimento negativo registrado até o momento._", "");
    return linhas.join("\n");
  }

  linhas.push(
    "## Resumo",
    "",
    "| Experimento | Controle | Desenho | Resultado (n / faixa) | Fonte de custo | Decisão | Data |",
    "|---|---|---|---|---|---|---|",
  );

  for (const e of negativos) {
    const titulo = e.nome || e.id || e.hipotese.slice(0, 60);
    const resTxt = `n=${e.resultado.n} (falhas=${e.resultado.falhas}, timeouts=${e.resultado.timeouts}): ${e.resultado.faixa}`;
    linhas.push(
      `| ${escCell(titulo)} | ${escCell(e.controle)} | ${escCell(e.desenho)} | ${escCell(resTxt)} | \`${escCell(e.fonteCusto)}\` | \`${escCell(e.decisao)}\` | ${escCell(e.data)} |`,
    );
  }

  linhas.push("", "## Registros completos", "");

  for (let i = 0; i < negativos.length; i++) {
    const e = negativos[i];
    const titulo = e.nome || e.id || `Experimento ${i + 1}`;
    const sufId = e.id && e.nome && e.id !== e.nome ? ` (\`${e.id}\`)` : "";
    const sufVer = e.versao ? ` — v${e.versao}` : "";
    linhas.push(`### ${i + 1}. ${titulo}${sufId}${sufVer}`, "");
    linhas.push(`- **Hipótese:** ${e.hipotese}`);
    linhas.push(`- **Controle:** ${e.controle}`);
    linhas.push(`- **Desenho:** ${e.desenho}`);
    linhas.push(`- **Efeito mínimo:** ${e.efeitoMinimo}`);
    linhas.push(`- **n calculado:** ${e.nCalculado}`);
    linhas.push(`- **Fonte de custo:** \`${e.fonteCusto}\``);
    linhas.push(`- **Orçamento:** US$ ${e.orcamentoUsd.toFixed(2)}`);
    linhas.push(`- **Regra de parada:** ${e.regraParada}`);
    linhas.push(`- **Regra de decisão:** ${e.regraDecisao}`);
    const extrasRes = [
      e.resultado.semAlteracoes !== undefined ? `sem alterações: ${e.resultado.semAlteracoes}` : "",
      e.resultado.custoObservadoUsd !== undefined ? `custo observado: US$ ${e.resultado.custoObservadoUsd.toFixed(4)}` : "",
    ]
      .filter(Boolean)
      .join("; ");
    linhas.push(
      `- **Resultado:** ${e.resultado.faixa} (n = ${e.resultado.n}, falhas = ${e.resultado.falhas}, timeouts = ${e.resultado.timeouts}${extrasRes ? `; ${extrasRes}` : ""})`,
    );
    linhas.push(`- **Decisão:** \`${e.decisao}\``);
    linhas.push(`- **Assinatura humana:** ${e.assinaturaHumana}`);
    linhas.push(`- **Data:** ${e.data}`);
    if (e.evidencia) linhas.push(`- **Evidência:** ${e.evidencia}`);
    if (e.licao) linhas.push(`- **Lição:** ${e.licao}`);
    linhas.push("");
  }

  return linhas.join("\n");
}
