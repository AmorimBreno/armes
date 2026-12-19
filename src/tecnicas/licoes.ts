import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Falha } from "../core/falhas.js";

/**
 * Lições com aprovação humana (ECON-16, docs/PLANO-FLUXO-DESENVOLVIMENTO.md).
 *
 * Coleta determinística de sinais já estruturados (ajustes pedidos pelo usuário, itens de parecer,
 * falhas de `src/core/falhas.ts` e observações). Apenas chaves que recorrem 3+ vezes viram propostas
 * `pendente`. Nada altera o comportamento antes da aprovação humana explícita na tela de Técnicas,
 * e rejeitar uma proposta impede que a mesma chave volte a aparecer em sincronizações futuras.
 */

export type FonteSinalLicao = "ajuste_usuario" | "parecer" | "falha" | "observacao";
export type DestinoLicao = "checklist_juiz" | "descricao_ferramenta";
export type StatusLicao = "pendente" | "aprovada" | "rejeitada";
export type DecisaoLicao = "aprovar" | "rejeitar";

export interface SinalLicao {
  fonte: FonteSinalLicao;
  chave: string;
  resumo: string;
  bancada?: string;
  projetoId?: string;
  ts: number;
}

export interface EvidenciaLicao {
  fonte: FonteSinalLicao;
  resumo: string;
  bancada?: string;
  projetoId?: string;
  ts: number;
}

export interface LicaoProposta {
  id: string;
  chave: string;
  titulo: string;
  regra: string;
  destino: DestinoLicao;
  ocorrencias: number;
  evidencias: EvidenciaLicao[];
  status: StatusLicao;
  versao: number;
  proveniencia: string;
  criadaEm: number;
  decididaEm?: number;
  motivoDecisao?: string;
}

export interface CandidataLicao {
  chave: string;
  titulo: string;
  regra: string;
  destino: DestinoLicao;
  ocorrencias: number;
  evidencias: EvidenciaLicao[];
  proveniencia: string;
}

export interface ResultadoSincronizacaoLicoes {
  criadas: LicaoProposta[];
  atualizadas: LicaoProposta[];
  ignoradasRejeitadas: string[];
  jaAprovadas: string[];
  candidatas: number;
}

const MAX_CHAVE_LEN = 120;
const MAX_EVIDENCIAS_SALVAS = 50;

const PISTA_FERRAMENTA =
  /\b(read_file|write_file|edit_file|list_dir|bash|ferramenta|ferramentas|tool|tools|comando|comandos|timeout_ms|replace_all|parametro|parametros|writepaths|escopo\s+de\s+escrita|shell)\b/i;

/**
 * Normaliza o texto de uma chave de sinal de forma determinística: minúsculas, sem acentos,
 * separadores colapsados em hífen e tamanho limitado.
 */
export function normalizarChaveSinal(texto: string): string {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_CHAVE_LEN)
    .replace(/-+$/g, "");
}

function limparEspacos(texto: string): string {
  return String(texto ?? "").replace(/\s+/g, " ").trim();
}

function idDaChave(chave: string): string {
  const hash = createHash("sha256").update(chave, "utf8").digest("hex").slice(0, 12);
  const pref = chave.slice(0, 28).replace(/-+$/g, "");
  return pref ? `licao-${pref}-${hash}` : `licao-${hash}`;
}

function inferirDestino(chave: string, evidencias: EvidenciaLicao[]): DestinoLicao {
  if (PISTA_FERRAMENTA.test(chave)) return "descricao_ferramenta";
  let pistasFerramenta = 0;
  for (const e of evidencias) {
    if (PISTA_FERRAMENTA.test(e.resumo)) pistasFerramenta++;
  }
  if (pistasFerramenta > 0 && pistasFerramenta * 2 >= evidencias.length) {
    return "descricao_ferramenta";
  }
  return "checklist_juiz";
}

function montarTitulo(chave: string, evidencias: EvidenciaLicao[]): string {
  const primeiro = evidencias.map((e) => limparEspacos(e.resumo)).find((r) => r.length > 0);
  const base = primeiro || chave.replace(/-/g, " ");
  const cap = base.charAt(0).toUpperCase() + base.slice(1);
  return cap.length > 100 ? `${cap.slice(0, 99).trimEnd()}…` : cap;
}

function montarRegra(destino: DestinoLicao, titulo: string): string {
  const corpo = titulo.replace(/[.!?]+$/g, "").trim();
  if (destino === "descricao_ferramenta") {
    return `Orientação de uso da ferramenta: ${corpo}.`;
  }
  return `Verificar antes de aprovar: ${corpo}.`;
}

function montarProveniencia(evidencias: EvidenciaLicao[], ocorrencias: number): string {
  const contagemFontes = new Map<FonteSinalLicao, number>();
  const bancadas = new Set<string>();
  const projetos = new Set<string>();
  for (const e of evidencias) {
    contagemFontes.set(e.fonte, (contagemFontes.get(e.fonte) ?? 0) + 1);
    if (e.bancada) bancadas.add(e.bancada);
    if (e.projetoId) projetos.add(e.projetoId);
  }
  const fontesTxt = [...contagemFontes.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([f, n]) => `${f}: ${n}`)
    .join(", ");
  const partes = [`ECON-16`, `${ocorrencias} ${ocorrencias === 1 ? "ocorrência" : "ocorrências"} (${fontesTxt})`];
  if (bancadas.size > 0) partes.push(`bancadas: ${[...bancadas].sort().join(", ")}`);
  if (projetos.size > 0) partes.push(`projetos: ${[...projetos].sort().join(", ")}`);
  return partes.join(" · ");
}

/**
 * Converte uma `Falha` estruturada de `src/core/falhas.ts` em `SinalLicao` determinístico.
 */
export function sinalDeFalha(
  falha: Falha,
  ctx?: { bancada?: string; projetoId?: string; ts?: number },
): SinalLicao {
  const partesChave = ["falha", falha.tipo, falha.agente, falha.titulo].filter(Boolean).join("-");
  return {
    fonte: "falha",
    chave: normalizarChaveSinal(partesChave),
    resumo: limparEspacos(falha.titulo || falha.causa || falha.bruto),
    ...(ctx?.bancada ? { bancada: ctx.bancada } : {}),
    ...(ctx?.projetoId ? { projetoId: ctx.projetoId } : {}),
    ts: ctx?.ts ?? Date.now(),
  };
}

/**
 * Agrupa determinísticamente sinais iguais pela chave normalizada e devolve SOMENTE grupos
 * com `ocorrencias >= limiar` (padrão 3). Grupos abaixo do limiar (ex.: 2 ocorrências) são descartados.
 */
export function coletarSinaisParaLicoes(sinais: SinalLicao[], limiar = 3): CandidataLicao[] {
  const minOcorrencias = Math.max(1, Math.floor(Number.isFinite(limiar) ? limiar : 3));
  const grupos = new Map<string, EvidenciaLicao[]>();

  for (const s of sinais) {
    if (!s || typeof s !== "object") continue;
    const chave = normalizarChaveSinal(s.chave || s.resumo);
    if (!chave) continue;
    const ev: EvidenciaLicao = {
      fonte: s.fonte,
      resumo: limparEspacos(s.resumo || s.chave),
      ...(s.bancada ? { bancada: s.bancada } : {}),
      ...(s.projetoId ? { projetoId: s.projetoId } : {}),
      ts: Number.isFinite(s.ts) ? s.ts : 0,
    };
    const lista = grupos.get(chave);
    if (lista) lista.push(ev);
    else grupos.set(chave, [ev]);
  }

  const candidatas: CandidataLicao[] = [];
  for (const [chave, lista] of grupos.entries()) {
    if (lista.length < minOcorrencias) continue;
    const ordenadas = [...lista].sort(
      (a, b) => a.ts - b.ts || a.fonte.localeCompare(b.fonte) || a.resumo.localeCompare(b.resumo),
    );
    const destino = inferirDestino(chave, ordenadas);
    const titulo = montarTitulo(chave, ordenadas);
    const regra = montarRegra(destino, titulo);
    const evidencias = ordenadas.slice(-MAX_EVIDENCIAS_SALVAS);
    const proveniencia = montarProveniencia(ordenadas, lista.length);
    candidatas.push({
      chave,
      titulo,
      regra,
      destino,
      ocorrencias: lista.length,
      evidencias,
      proveniencia,
    });
  }

  candidatas.sort((a, b) => b.ocorrencias - a.ocorrencias || a.chave.localeCompare(b.chave));
  return candidatas;
}

/**
 * Formata apenas lições explicitamente `aprovada` (com versão e proveniência) para uso no checklist do juiz
 * ou em descrições de ferramenta. Ignora silenciosamente propostas `pendente` ou `rejeitada`.
 */
export function formatarLicoesAprovadas(licoes: LicaoProposta[]): string {
  const aprovadas = licoes.filter((l) => l.status === "aprovada");
  if (aprovadas.length === 0) return "";
  return aprovadas.map((l) => `- [v${l.versao} · ${l.proveniencia}] ${l.regra}`).join("\n");
}

interface RowLicao {
  id: string;
  chave: string;
  status: string;
  ocorrencias: number;
  payload: string;
  criada_em: number;
  decidida_em: number | null;
}

function rowToLicao(row: RowLicao): LicaoProposta {
  const parsed = JSON.parse(row.payload) as LicaoProposta;
  const out: LicaoProposta = {
    ...parsed,
    id: row.id,
    chave: row.chave,
    status: row.status as StatusLicao,
    ocorrencias: Number(row.ocorrencias),
    criadaEm: Number(row.criada_em),
  };
  if (row.decidida_em != null) out.decididaEm = Number(row.decidida_em);
  else delete out.decididaEm;
  return out;
}

/**
 * Repositório SQLite (`node:sqlite`) de propostas de lições (ECON-16).
 *
 * Regras de negócio garantidas:
 * - Apenas sinais com >= `limiar` (padrão 3) viram proposta `pendente`.
 * - `aprovadasPara(destino)` devolve SOMENTE lições explicitamente `aprovada`.
 * - Rejeitar uma proposta grava o estado `rejeitada` pela `chave` normalizada e impede
 *   que `sincronizarSinais` volte a criar a mesma proposta no futuro.
 * - A decisão (`aprovar` / `rejeitar`) é pensada exclusivamente para a tela de Técnicas.
 */
export class LicoesStore {
  private db: DatabaseSync;
  private ownsDb: boolean;

  constructor(dbOrPath: DatabaseSync | string) {
    if (typeof dbOrPath === "string") {
      if (dbOrPath !== ":memory:") mkdirSync(dirname(dbOrPath), { recursive: true });
      this.db = new DatabaseSync(dbOrPath);
      this.ownsDb = true;
      this.db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA busy_timeout = 5000;
      `);
    } else {
      this.db = dbOrPath;
      this.ownsDb = false;
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS licoes_propostas (
        id TEXT PRIMARY KEY,
        chave TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL,
        ocorrencias INTEGER NOT NULL,
        payload TEXT NOT NULL,
        criada_em INTEGER NOT NULL,
        decidida_em INTEGER
      );
      CREATE INDEX IF NOT EXISTS licoes_propostas_status ON licoes_propostas (status);
    `);
  }

  /**
   * Sincroniza sinais estruturados com o banco:
   * - gera novas propostas `pendente` para chaves com `ocorrencias >= limiar` (padrão 3);
   * - atualiza contagem e evidências de propostas ainda `pendente`;
   * - NUNCA recria nem reabre uma chave já `rejeitada`;
   * - preserva propostas já `aprovada` intactas.
   */
  sincronizarSinais(sinais: SinalLicao[], limiar = 3): ResultadoSincronizacaoLicoes {
    const candidatas = coletarSinaisParaLicoes(sinais, limiar);
    const criadas: LicaoProposta[] = [];
    const atualizadas: LicaoProposta[] = [];
    const ignoradasRejeitadas: string[] = [];
    const jaAprovadas: string[] = [];

    const sel = this.db.prepare(
      `SELECT id, chave, status, ocorrencias, payload, criada_em, decidida_em FROM licoes_propostas WHERE chave = ?`,
    );
    const ins = this.db.prepare(
      `INSERT INTO licoes_propostas (id, chave, status, ocorrencias, payload, criada_em, decidida_em) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const upd = this.db.prepare(
      `UPDATE licoes_propostas SET ocorrencias = ?, payload = ? WHERE id = ?`,
    );

    const agora = Date.now();
    for (const c of candidatas) {
      const row = sel.get(c.chave) as unknown as RowLicao | undefined;
      if (row) {
        if (row.status === "rejeitada") {
          ignoradasRejeitadas.push(c.chave);
          continue;
        }
        if (row.status === "aprovada") {
          jaAprovadas.push(c.chave);
          continue;
        }
        // Ainda pendente: atualiza contagem/evidências se cresceu
        const atual = rowToLicao(row);
        const novasOcorrencias = Math.max(atual.ocorrencias, c.ocorrencias);
        const mudouContagem = novasOcorrencias !== atual.ocorrencias;
        const novasEvidencias = c.evidencias.length >= atual.evidencias.length ? c.evidencias : atual.evidencias;
        if (mudouContagem || novasEvidencias.length > atual.evidencias.length) {
          const atualizada: LicaoProposta = {
            ...atual,
            ocorrencias: novasOcorrencias,
            evidencias: novasEvidencias,
            proveniencia: montarProveniencia(novasEvidencias, novasOcorrencias),
          };
          upd.run(atualizada.ocorrencias, JSON.stringify(atualizada), atualizada.id);
          atualizadas.push(atualizada);
        }
        continue;
      }

      const proposta: LicaoProposta = {
        id: idDaChave(c.chave),
        chave: c.chave,
        titulo: c.titulo,
        regra: c.regra,
        destino: c.destino,
        ocorrencias: c.ocorrencias,
        evidencias: c.evidencias,
        status: "pendente",
        versao: 1,
        proveniencia: c.proveniencia,
        criadaEm: agora,
      };
      ins.run(
        proposta.id,
        proposta.chave,
        proposta.status,
        proposta.ocorrencias,
        JSON.stringify(proposta),
        proposta.criadaEm,
        null,
      );
      criadas.push(proposta);
    }

    return {
      criadas,
      atualizadas,
      ignoradasRejeitadas,
      jaAprovadas,
      candidatas: candidatas.length,
    };
  }

  obter(id: string): LicaoProposta | undefined {
    const row = this.db
      .prepare(`SELECT id, chave, status, ocorrencias, payload, criada_em, decidida_em FROM licoes_propostas WHERE id = ?`)
      .get(id) as unknown as RowLicao | undefined;
    return row ? rowToLicao(row) : undefined;
  }

  obterPorChave(chave: string): LicaoProposta | undefined {
    const norm = normalizarChaveSinal(chave);
    if (!norm) return undefined;
    const row = this.db
      .prepare(`SELECT id, chave, status, ocorrencias, payload, criada_em, decidida_em FROM licoes_propostas WHERE chave = ?`)
      .get(norm) as unknown as RowLicao | undefined;
    return row ? rowToLicao(row) : undefined;
  }

  listar(filtro?: { status?: StatusLicao }): LicaoProposta[] {
    const rows = filtro?.status
      ? (this.db
          .prepare(
            `SELECT id, chave, status, ocorrencias, payload, criada_em, decidida_em FROM licoes_propostas WHERE status = ? ORDER BY ocorrencias DESC, criada_em DESC, id ASC`,
          )
          .all(filtro.status) as unknown as RowLicao[])
      : (this.db
          .prepare(
            `SELECT id, chave, status, ocorrencias, payload, criada_em, decidida_em FROM licoes_propostas ORDER BY ocorrencias DESC, criada_em DESC, id ASC`,
          )
          .all() as unknown as RowLicao[]);
    return rows.map(rowToLicao);
  }

  /**
   * Devolve SOMENTE lições explicitamente `aprovada` para o destino informado.
   * Propostas `pendente` ou `rejeitada` nunca são retornadas.
   */
  aprovadasPara(destino: DestinoLicao): LicaoProposta[] {
    return this.listar({ status: "aprovada" }).filter((l) => l.status === "aprovada" && l.destino === destino);
  }

  /**
   * Registra a decisão humana (`aprovar` ou `rejeitar`) tomada na tela de Técnicas.
   */
  decidir(id: string, decisao: DecisaoLicao, motivo?: string): LicaoProposta {
    if (decisao !== "aprovar" && decisao !== "rejeitar") {
      throw new Error(`decisão inválida: "${String(decisao)}" (use "aprovar" ou "rejeitar")`);
    }
    const atual = this.obter(id);
    if (!atual) {
      throw new Error(`lição não encontrada: ${id}`);
    }
    const status: StatusLicao = decisao === "aprovar" ? "aprovada" : "rejeitada";
    const decididaEm = Date.now();
    const motivoLimpo = motivo !== undefined ? limparEspacos(motivo) : undefined;
    const versao = atual.status === "pendente" ? atual.versao : atual.versao + 1;
    const atualizada: LicaoProposta = {
      ...atual,
      status,
      versao,
      decididaEm,
      ...(motivoLimpo ? { motivoDecisao: motivoLimpo } : {}),
    };
    if (!motivoLimpo) delete atualizada.motivoDecisao;

    this.db
      .prepare(`UPDATE licoes_propostas SET status = ?, payload = ?, decidida_em = ? WHERE id = ?`)
      .run(atualizada.status, JSON.stringify(atualizada), atualizada.decididaEm ?? null, atualizada.id);

    return atualizada;
  }

  close() {
    if (this.ownsDb) this.db.close();
  }
}
