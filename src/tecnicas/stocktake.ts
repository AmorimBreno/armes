import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { MetricStore } from "./metricas.js";
import type { Tecnica } from "./registry.js";

/**
 * Inventário periódico de técnicas / Stocktake (ECON-21, docs/PLANO-FLUXO-DESENVOLVIMENTO.md).
 *
 * Coleta determinística (hash SHA-256, amostras, taxa de sucesso, dias sem disparo e detecção de
 * duplicidade) gerando um relatório somente leitura com vereditos sugeridos para revisão humana.
 *
 * Regras obrigatórias:
 * - Cobre TODAS as técnicas do registro.
 * - Técnica com `amostras === 0` recebe SEMPRE `veredito: "nao_medido"` (JAMAIS `"aposentar"`).
 * - NENHUM arquivo é criado ou alterado por este módulo.
 */

export type VereditoStocktake =
  | "manter"
  | "melhorar"
  | "atualizar"
  | "aposentar"
  | "fundir"
  | "nao_medido";

export interface MetricasStocktake {
  amostras: number;
  taxaSucesso: number | null;
  ultimoUsoEm?: number | null;
}

export interface ItemStocktake {
  id: string;
  nome: string;
  tipo: string;
  versao: string;
  ativa: boolean;
  hash: string;
  amostras: number;
  taxaSucesso: number | null;
  ultimoDisparoEm?: number;
  diasSemDisparo?: number;
  veredito: VereditoStocktake;
  motivo: string;
  similares?: string[];
}

export interface RelatorioStocktake {
  geradoEm: number;
  total: number;
  semDisparo60d: number;
  itens: ItemStocktake[];
  resumoMarkdown: string;
}

export interface StocktakeOptions {
  tecnicas: Tecnica[];
  metricasDe: (id: string) => MetricasStocktake;
  agora?: number;
  diasInativo?: number;
}

const MS_POR_DIA = 86_400_000;
const MIN_AMOSTRAS_MELHORAR = 5;
const LIMIAR_SUCESSO_MELHORAR = 0.5;

function canonicalJson(val: unknown): string {
  if (val === null || typeof val !== "object") return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(canonicalJson).join(",")}]`;
  const obj = val as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

/**
 * Calcula o hash SHA-256 determinístico de uma técnica a partir dos campos de conteúdo
 * (independente do caminho absoluto da pasta na máquina).
 */
export function hashTecnica(t: Tecnica): string {
  const payload = canonicalJson({
    id: t.id,
    tipo: t.tipo,
    versao: t.versao,
    nome: t.nome,
    descricao: t.descricao,
    autor: t.autor,
    ativa: t.ativa,
    origem: t.origem,
    escopo: [...t.escopo].sort(),
    dados: t.dados,
  });
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

function normalizarTextoComparacao(s: string): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectarSimilares(tecnicas: Tecnica[]): Map<string, string[]> {
  const porChave = new Map<string, string[]>();
  const registrar = (chave: string, id: string) => {
    const lista = porChave.get(chave);
    if (lista) {
      if (!lista.includes(id)) lista.push(id);
    } else {
      porChave.set(chave, [id]);
    }
  };

  for (const t of tecnicas) {
    const descNorm = normalizarTextoComparacao(t.descricao);
    if (descNorm.length >= 8) {
      registrar(`desc:${t.tipo}:${descNorm}`, t.id);
    }
    if (typeof t.dados?.regra === "string") {
      const regraNorm = normalizarTextoComparacao(t.dados.regra);
      if (regraNorm.length >= 8) {
        registrar(`regra:${t.tipo}:${regraNorm}`, t.id);
      }
    }
  }

  const similares = new Map<string, Set<string>>();
  for (const ids of porChave.values()) {
    if (ids.length < 2) continue;
    for (const id of ids) {
      let s = similares.get(id);
      if (!s) {
        s = new Set<string>();
        similares.set(id, s);
      }
      for (const outro of ids) {
        if (outro !== id) s.add(outro);
      }
    }
  }

  const out = new Map<string, string[]>();
  for (const [id, set] of similares.entries()) {
    out.set(id, [...set].sort());
  }
  return out;
}

const ROTULO_VEREDITO: Record<VereditoStocktake, string> = {
  manter: "Manter",
  melhorar: "Melhorar",
  atualizar: "Atualizar",
  aposentar: "Aposentar",
  fundir: "Fundir",
  nao_medido: "Não medido",
};

const escCell = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();

function gerarResumoMarkdown(rel: Omit<RelatorioStocktake, "resumoMarkdown">, diasInativo: number): string {
  const contagens: Record<VereditoStocktake, number> = {
    manter: 0,
    melhorar: 0,
    atualizar: 0,
    aposentar: 0,
    fundir: 0,
    nao_medido: 0,
  };
  for (const it of rel.itens) contagens[it.veredito]++;

  const dataIso = new Date(rel.geradoEm).toISOString();
  const linhas: string[] = [
    "# Inventário periódico de técnicas (Stocktake)",
    "",
    `> Relatório somente leitura (ECON-21). Nenhum arquivo do repositório ou do usuário é alterado sem aprovação humana item a item.`,
    "",
    `- **Gerado em:** ${dataIso}`,
    `- **Total de técnicas avaliadas:** ${rel.total}`,
    `- **Sem disparo há ${diasInativo}+ dias:** ${rel.semDisparo60d}`,
    `- **Vereditos:** Manter: ${contagens.manter} · Melhorar: ${contagens.melhorar} · Atualizar: ${contagens.atualizar} · Aposentar: ${contagens.aposentar} · Fundir: ${contagens.fundir} · Não medido: ${contagens.nao_medido}`,
    "",
  ];

  if (rel.itens.length === 0) {
    linhas.push("_Nenhuma técnica encontrada no registro._", "");
    return linhas.join("\n");
  }

  linhas.push(
    "| ID | Tipo | Versão | Ativa | Amostras | Sucesso | Dias sem disparo | Hash | Veredito | Motivo |",
    "|---|---|---|---|---:|---:|---:|---|---|---|",
  );

  for (const it of rel.itens) {
    const sucessoTxt = it.taxaSucesso === null ? "—" : `${Math.round(it.taxaSucesso * 100)}%`;
    const diasTxt = it.diasSemDisparo === undefined ? "—" : `${it.diasSemDisparo}d`;
    linhas.push(
      `| \`${escCell(it.id)}\` | ${escCell(it.tipo)} | ${escCell(it.versao)} | ${it.ativa ? "sim" : "não"} | ${it.amostras} | ${sucessoTxt} | ${diasTxt} | \`${it.hash.slice(0, 8)}\` | **${ROTULO_VEREDITO[it.veredito]}** | ${escCell(it.motivo)} |`,
    );
  }
  linhas.push("");
  return linhas.join("\n");
}

/**
 * Gera o relatório de inventário periódico (stocktake) cobrindo TODAS as técnicas fornecidas.
 * Função 100% pura e determinística (sem escrita em disco nem chamadas a LLM).
 */
export function gerarStocktakeTecnicas(o: StocktakeOptions): RelatorioStocktake {
  const agora = o.agora ?? Date.now();
  const diasInativo = Math.max(1, Math.floor(o.diasInativo ?? 60));
  const mapaSimilares = detectarSimilares(o.tecnicas);

  const itens: ItemStocktake[] = [];
  let semDisparo60d = 0;

  for (const t of o.tecnicas) {
    const m = o.metricasDe(t.id) ?? { amostras: 0, taxaSucesso: null, ultimoUsoEm: null };
    const amostras = Math.max(0, Math.floor(Number(m.amostras) || 0));
    const taxaSucesso =
      amostras > 0 && m.taxaSucesso !== null && Number.isFinite(m.taxaSucesso)
        ? Math.round(Math.max(0, Math.min(1, m.taxaSucesso)) * 1000) / 1000
        : null;
    const ultimoDisparoEm =
      amostras > 0 && typeof m.ultimoUsoEm === "number" && Number.isFinite(m.ultimoUsoEm) && m.ultimoUsoEm > 0
        ? m.ultimoUsoEm
        : undefined;
    const diasSemDisparo =
      ultimoDisparoEm !== undefined ? Math.max(0, Math.floor((agora - ultimoDisparoEm) / MS_POR_DIA)) : undefined;

    if (diasSemDisparo !== undefined && diasSemDisparo >= diasInativo) {
      semDisparo60d++;
    }

    const similares = mapaSimilares.get(t.id);
    const hash = hashTecnica(t);

    let veredito: VereditoStocktake;
    let motivo: string;

    // REGRA OBRIGATÓRIA (ECON-21): técnica com 0 amostras recebe SEMPRE "nao_medido" (JAMAIS "aposentar").
    if (amostras === 0) {
      veredito = "nao_medido";
      motivo = similares?.length
        ? `Sem amostras medidas (não pode aposentar sem medição); nota: possui sobreposição textual com ${similares.join(", ")}.`
        : "Sem amostras medidas até o momento; aguardar execuções antes de decidir (nunca aposentar sem dados).";
    } else if (similares && similares.length > 0) {
      veredito = "fundir";
      motivo = `Sobreposição detectada com ${similares.join(", ")} (mesmo tipo "${t.tipo}" e descrição/regra equivalente); avaliar fusão com aprovação humana.`;
    } else if (amostras >= MIN_AMOSTRAS_MELHORAR && taxaSucesso !== null && taxaSucesso < LIMIAR_SUCESSO_MELHORAR) {
      veredito = "melhorar";
      motivo = `Taxa de sucesso baixa (${Math.round(taxaSucesso * 100)}% em ${amostras} amostras, abaixo de 50%); revisar conteúdo ou critérios da técnica.`;
    } else if (diasSemDisparo !== undefined && diasSemDisparo >= diasInativo) {
      if (!t.ativa || diasSemDisparo >= diasInativo * 2 || (taxaSucesso !== null && taxaSucesso < LIMIAR_SUCESSO_MELHORAR)) {
        veredito = "aposentar";
        motivo = `${t.ativa ? "Ativa" : "Desativada"} e sem disparo há ${diasSemDisparo} dias (limite: ${diasInativo}d); sugerido aposentar — apenas relatório, requer aprovação humana.`;
      } else {
        veredito = "atualizar";
        motivo = `Ativa, mas sem disparo há ${diasSemDisparo} dias (limite: ${diasInativo}d); sugerido atualizar ou revisar gatilhos — apenas relatório, requer aprovação humana.`;
      }
    } else {
      veredito = "manter";
      const pct = taxaSucesso !== null ? `${Math.round(taxaSucesso * 100)}% de sucesso` : "sem taxa calculada";
      const usoTxt = diasSemDisparo !== undefined ? `, último disparo há ${diasSemDisparo}d` : "";
      motivo = `${amostras} ${amostras === 1 ? "amostra" : "amostras"} com ${pct}${usoTxt}; técnica saudável.`;
    }

    const item: ItemStocktake = {
      id: t.id,
      nome: t.nome,
      tipo: t.tipo,
      versao: t.versao,
      ativa: t.ativa,
      hash,
      amostras,
      taxaSucesso,
      ...(ultimoDisparoEm !== undefined ? { ultimoDisparoEm } : {}),
      ...(diasSemDisparo !== undefined ? { diasSemDisparo } : {}),
      veredito,
      motivo,
      ...(similares?.length ? { similares } : {}),
    };
    itens.push(item);
  }

  const base = {
    geradoEm: agora,
    total: itens.length,
    semDisparo60d,
    itens,
  };

  return {
    ...base,
    resumoMarkdown: gerarResumoMarkdown(base, diasInativo),
  };
}

/**
 * Lê métricas agregadas por técnica de um SQLite existente estritamente em modo SOMENTE LEITURA
 * (nunca cria, migra ou altera o arquivo do banco).
 */
export function lerMetricasStocktakeSomenteLeitura(dbPath: string): Map<string, MetricasStocktake> {
  const out = new Map<string, MetricasStocktake>();
  if (!dbPath || !existsSync(dbPath)) return out;
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    const rows = db
      .prepare(
        `SELECT t.tecnica id, COUNT(*) n, SUM(e.sucesso) ok, MAX(e.ts) ultimoUsoEm
         FROM metricas_tecnicas t
         JOIN metricas_execucoes e ON e.run = t.run
         GROUP BY t.tecnica`,
      )
      .all() as { id: string; n: number; ok: number | null; ultimoUsoEm: number | null }[];
    for (const r of rows) {
      const amostras = Number(r.n ?? 0);
      const ok = Number(r.ok ?? 0);
      out.set(String(r.id), {
        amostras,
        taxaSucesso: amostras > 0 ? Math.round((ok / amostras) * 1000) / 1000 : null,
        ultimoUsoEm: r.ultimoUsoEm != null ? Number(r.ultimoUsoEm) : null,
      });
    }
  } catch {
    // Banco sem tabelas de métricas ou inacessível: retorna vazio sem alterar nada
  } finally {
    try {
      db?.close();
    } catch {
      /* ignorar */
    }
  }
  return out;
}

/**
 * Adaptador para consultar métricas de um `MetricStore` já aberto em memória ou disco.
 */
export function metricasStocktakeDeStore(store: MetricStore): (id: string) => MetricasStocktake {
  return (id: string) => {
    const d = store.daTecnica(id);
    return {
      amostras: d.amostras,
      taxaSucesso: d.taxaSucesso,
      ultimoUsoEm: d.ultimas[0]?.ts ?? null,
    };
  };
}
