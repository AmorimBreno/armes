import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { parse } from "yaml";
import { ROOT } from "../core/config.js";

/**
 * Registro persistente de decisões, suposições, glossário, zona de exclusão e restrições (CONT-03 + DESC-04).
 *
 * - Tabela `project_decisions` na mesma conexão SQLite do `ProjectStore`.
 * - IDs sequenciais por projeto (`D-0001`, `D-0002`, ...).
 * - Catálogo único de temas carregado de `bancadas/_base/temas.yaml`, com fallback embutido resiliente.
 * - Sincronização determinística de seções geradas em arquivos de plano entre marcadores fixos, sem tocar o texto do autor.
 */

export type TipoDecisao = "decisao" | "suposicao" | "termo" | "exclusao" | "restricao";
export type StatusDecisao = "ativa" | "substituida" | "precisa_confirmar" | "rejeitada";
export type CustoSeErrado = "baixo" | "medio" | "alto";

export interface RegistroDecisao {
  id: string;
  projeto: string;
  tema: string;
  texto: string;
  tipo: TipoDecisao;
  origem: string;
  status: StatusDecisao;
  substitui?: string;
  bancada?: string;
  fase?: string;
  fonte?: string;
  porque?: string;
  custoSeErrado?: CustoSeErrado;
  mudaProduto?: boolean;
  ondeVale?: string;
  alternativas?: string[];
  revisada?: boolean;
  at: number;
}

export interface RegistrarDecisaoInput {
  projeto: string;
  tema: string;
  texto: string;
  tipo: TipoDecisao;
  origem: string;
  status?: StatusDecisao;
  substitui?: string;
  bancada?: string;
  fase?: string;
  fonte?: string;
  porque?: string;
  custoSeErrado?: CustoSeErrado;
  mudaProduto?: boolean;
  ondeVale?: string;
  alternativas?: string[];
  revisada?: boolean;
  at?: number;
  /** Quando true (padrão para resposta do usuário em decisao/suposicao), substitui o registro ativo no mesmo tema. */
  substituirMesmoTema?: boolean;
  /** Quando true, marca como `precisa_confirmar` sem desativar o registro ativo anterior. */
  precisaConfirmar?: boolean;
  /** Quando true, exige que o tema esteja no catálogo (lança erro se inválido ou sinônimo). */
  validarTema?: boolean;
}

export interface FiltroDecisoes {
  status?: StatusDecisao;
  tipo?: TipoDecisao;
  bancada?: string;
  tema?: string;
  apenasNaoRevisadas?: boolean;
}

export interface TemaDef {
  id: string;
  nome: string;
  descricao?: string;
  sinonimos?: string[];
  escopo?: string[];
  quem?: "usuario" | "tecnico";
}

export interface CatalogoTemas {
  temas: TemaDef[];
  origem: string;
}

export type ResolucaoTema = { ok: true; id: string } | { ok: false; sugestao?: string; motivo: string };

// ---------------------------------------------------------------- catálogo de temas

export const TEMAS_PADRAO: readonly TemaDef[] = [
  { id: "geral", nome: "Geral", descricao: "Decisões gerais ou migradas de projetos antigos", sinonimos: ["outro", "outros", "diversos"], escopo: ["produto"] },
  { id: "publico", nome: "Público e contexto", descricao: "Para quem é o produto e em que situação é usado", sinonimos: ["usuarios", "usuario", "audiencia", "personas", "quem-usa"], escopo: ["produto"], quem: "usuario" },
  { id: "escopo", nome: "Escopo da v1", descricao: "O que entra na primeira versão e o que fica de fora", sinonimos: ["mvp", "v1", "funcionalidades", "features", "anti-objetivos"], escopo: ["produto"], quem: "usuario" },
  { id: "autenticacao", nome: "Autenticação e contas", descricao: "Login, cadastro, sessão e recuperação de acesso", sinonimos: ["login", "contas", "conta", "auth", "acesso", "sessao", "cadastro", "signup"], escopo: ["produto", "api", "front-end"], quem: "usuario" },
  { id: "papeis", nome: "Papéis e permissões", descricao: "Perfis de usuário e o que cada papel pode ver ou fazer", sinonimos: ["permissoes", "roles", "perfis", "autorizacao", "rbac"], escopo: ["produto", "api"], quem: "usuario" },
  { id: "dados-pessoais", nome: "Dados pessoais e privacidade", descricao: "Coleta, proteção e exposição de dados pessoais", sinonimos: ["privacidade", "lgpd", "pii", "dados-sensiveis", "gdpr"], escopo: ["produto", "banco-de-dados", "api"], quem: "usuario" },
  { id: "retencao", nome: "Retenção e exclusão", descricao: "Por quanto tempo dados ficam guardados e como são apagados", sinonimos: ["exclusao-dados", "historico", "auditoria", "expiracao", "backup"], escopo: ["produto", "banco-de-dados"], quem: "usuario" },
  { id: "moeda-fuso", nome: "Moeda, fuso e idioma", descricao: "Moeda, fuso horário, idioma e formatos regionais", sinonimos: ["moeda", "fuso", "timezone", "idioma", "locale", "formato-data", "i18n"], escopo: ["produto", "front-end", "api"], quem: "usuario" },
  { id: "pagamentos", nome: "Pagamentos e cobrança", descricao: "Planos, checkout, cobrança e reembolsos", sinonimos: ["cobranca", "assinatura", "billing", "checkout", "stripe", "pix"], escopo: ["produto", "api"], quem: "usuario" },
  { id: "integracoes", nome: "Integrações externas", descricao: "Serviços de terceiros, webhooks e APIs externas", sinonimos: ["terceiros", "webhooks", "apis-externas", "servicos-externos"], escopo: ["produto", "api"], quem: "usuario" },
  { id: "infraestrutura", nome: "Infraestrutura", descricao: "Uso local ou nuvem, hospedagem e multiusuário", sinonimos: ["infra", "deploy", "hospedagem", "ambiente", "local", "nuvem", "servidor"], escopo: ["produto", "front-end", "publicacao"], quem: "usuario" },
  { id: "plataformas", nome: "Plataformas e telas", descricao: "Web, celular, desktop e suporte responsivo", sinonimos: ["plataforma", "dispositivos", "responsivo", "mobile", "desktop", "web"], escopo: ["produto", "front-end"], quem: "usuario" },
  { id: "visual", nome: "Direção visual e design system", descricao: "Paleta, tipografia, componentes e identidade visual", sinonimos: ["design", "design-system", "tema-visual", "cores", "tipografia", "estetica", "estilo", "identidade-visual"], escopo: ["front-end"], quem: "usuario" },
  { id: "animacoes", nome: "Animações e movimento", descricao: "Nível e estilo de transições e microinterações", sinonimos: ["animacao", "movimento", "transicoes", "microinteracoes"], escopo: ["front-end"], quem: "usuario" },
  { id: "fluxo", nome: "Fluxo e navegação", descricao: "Telas, jornada do usuário e navegação principal", sinonimos: ["navegacao", "telas", "jornada", "rotas-ui"], escopo: ["front-end"], quem: "usuario" },
  { id: "api-contrato", nome: "Contrato da API", descricao: "Formato de erro, paginação, idempotência e limites", sinonimos: ["api", "rotas", "endpoints", "paginacao", "formato-erro", "rate-limit", "openapi"], escopo: ["api"], quem: "tecnico" },
  { id: "banco-dados", nome: "Banco de dados e migrações", descricao: "Esquema, volume esperado, índices e reversão de migrações", sinonimos: ["banco", "db", "database", "schema", "esquema", "migracoes", "persistencia", "sql"], escopo: ["banco-de-dados"], quem: "tecnico" },
  { id: "verificacao", nome: "Nível de verificação", descricao: "Nível escolhido para revisões e checagens (econômica, equilibrada ou forte)", sinonimos: ["nivel-verificacao", "qualidade", "revisao", "testes"], escopo: ["produto"], quem: "usuario" },
  { id: "publicacao", nome: "Publicação e entrega", descricao: "Lojas, empacotamento, domínio e distribuição", sinonimos: ["entrega", "release", "lojas", "distribuicao", "dominio"], escopo: ["publicacao"], quem: "usuario" },
  { id: "hardware", nome: "Hardware e embarcado", descricao: "Tensões, alimentação, conectores, camadas, consumo e firmware", sinonimos: ["esquematico", "pcb", "placa", "firmware", "eletronica", "tensoes", "conectores"], escopo: ["esquematico", "placa", "firmware"], quem: "usuario" },
  { id: "criterios-aceite", nome: "Critérios de aceite", descricao: "O que define pronto e como validar a entrega", sinonimos: ["aceite", "pronto", "dod", "criterios"], escopo: ["produto"], quem: "usuario" },
  { id: "glossario", nome: "Glossário do domínio", descricao: "Vocabulário oficial do projeto e termos a evitar", sinonimos: ["termos", "vocabulario", "nomenclatura"], escopo: ["produto"], quem: "usuario" },
  { id: "exclusao", nome: "Zona de exclusão", descricao: "Módulos, caminhos ou abordagens explicitamente proibidos", sinonimos: ["nao-fazer", "proibido", "zona-exclusao"], escopo: ["produto"], quem: "usuario" },
  { id: "restricoes", nome: "Restrições globais", descricao: "Limites técnicos, orçamentários ou operacionais fixos", sinonimos: ["restricao", "limites", "requisitos-nao-funcionais", "performance"], escopo: ["produto"], quem: "usuario" },
];

const STOPWORDS_TEMA = new Set([
  "de", "da", "do", "das", "dos", "em", "na", "no", "nas", "nos",
  "para", "com", "por", "sem", "sobre", "que", "uma", "uns", "umas",
  "tema", "sistema", "modulo", "parte", "item", "secao", "regra",
]);

/** Normaliza texto de tema para comparação sem acentos, minúsculas e hífen. */
export function normalizarTemaTexto(s: string): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function tokensDeTema(norm: string): string[] {
  return norm
    .split("-")
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOPWORDS_TEMA.has(t));
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function clonarPadrao(): CatalogoTemas {
  return {
    origem: "embutido",
    temas: TEMAS_PADRAO.map((t) => ({
      ...t,
      ...(t.sinonimos ? { sinonimos: [...t.sinonimos] } : {}),
      ...(t.escopo ? { escopo: [...t.escopo] } : {}),
    })),
  };
}

function parseTemaItem(raw: unknown, idHint?: string): TemaDef | null {
  if (typeof raw === "string") {
    const id = normalizarTemaTexto(raw);
    return id ? { id, nome: raw.trim() } : null;
  }
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = normalizarTemaTexto(typeof o.id === "string" ? o.id : idHint ?? "");
  if (!id) return null;
  const nome = typeof o.nome === "string" && o.nome.trim() ? o.nome.trim() : id;
  const descricao = typeof o.descricao === "string" && o.descricao.trim() ? o.descricao.trim() : undefined;
  const sinonimos = Array.isArray(o.sinonimos)
    ? o.sinonimos.map((x) => normalizarTemaTexto(String(x))).filter((x) => x && x !== id)
    : undefined;
  const escopo = Array.isArray(o.escopo) ? o.escopo.map((x) => String(x).trim()).filter(Boolean) : undefined;
  const quem = o.quem === "usuario" || o.quem === "tecnico" ? o.quem : undefined;
  return {
    id,
    nome,
    ...(descricao ? { descricao } : {}),
    ...(sinonimos?.length ? { sinonimos: [...new Set(sinonimos)] } : {}),
    ...(escopo?.length ? { escopo } : {}),
    ...(quem ? { quem } : {}),
  };
}

function resolverCaminhoTemas(baseDir?: string): string | null {
  const base = baseDir ? resolve(baseDir) : ROOT;
  if (existsSync(base)) {
    try {
      if (statSync(base).isFile()) return base;
    } catch {
      /* segue para candidatos */
    }
  }
  const candidatos = [
    join(base, "bancadas", "_base", "temas.yaml"),
    join(base, "_base", "temas.yaml"),
    join(base, "temas.yaml"),
  ];
  for (const c of candidatos) {
    if (existsSync(c)) {
      try {
        if (statSync(c).isFile()) return c;
      } catch {
        /* próximo */
      }
    }
  }
  return null;
}

/**
 * Carrega o catálogo de temas a partir de `bancadas/_base/temas.yaml` (ou caminho informado).
 * Caso o arquivo ainda não exista ou esteja inválido, usa o catálogo embutido seguro.
 */
export function carregarTemas(baseDir?: string): CatalogoTemas {
  const arquivo = resolverCaminhoTemas(baseDir);
  if (!arquivo) return clonarPadrao();
  try {
    const raw = parse(readFileSync(arquivo, "utf8")) as unknown;
    const lista: TemaDef[] = [];
    if (Array.isArray(raw)) {
      for (const item of raw) {
        const parsed = parseTemaItem(item);
        if (parsed) lista.push(parsed);
      }
    } else if (raw && typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      if (Array.isArray(obj.temas)) {
        for (const item of obj.temas) {
          const parsed = parseTemaItem(item);
          if (parsed) lista.push(parsed);
        }
      } else if (obj.temas && typeof obj.temas === "object") {
        for (const [k, v] of Object.entries(obj.temas as Record<string, unknown>)) {
          const parsed = parseTemaItem(v, k);
          if (parsed) lista.push(parsed);
        }
      } else {
        for (const [k, v] of Object.entries(obj)) {
          const parsed = parseTemaItem(v, k);
          if (parsed) lista.push(parsed);
        }
      }
    }
    if (!lista.length) return clonarPadrao();
    // Garante ids únicos preservando a primeira ocorrência
    const vistos = new Set<string>();
    const unicos: TemaDef[] = [];
    for (const t of lista) {
      if (vistos.has(t.id)) continue;
      vistos.add(t.id);
      unicos.push(t);
    }
    return { temas: unicos, origem: arquivo };
  } catch {
    return clonarPadrao();
  }
}

/**
 * Valida um tema contra o catálogo:
 * - Aceita id exato (normalizado sem acentos e em minúsculas).
 * - Casa sinônimos e detecta tema parecido (distância de edição + overlap de tokens).
 * - Por padrão recusa sinônimos e temas parecidos retornando `{ ok: false, sugestao, motivo }` para evitar fragmentação de temas;
 *   passe `aceitarSinonimos: true` se quiser canonicalizar sinônimos automaticamente.
 */
export function resolverTema(
  tema: string,
  catalogo: CatalogoTemas = clonarPadrao(),
  opts?: { aceitarSinonimos?: boolean },
): ResolucaoTema {
  const original = String(tema ?? "").trim();
  const norm = normalizarTemaTexto(original);
  if (!norm) return { ok: false, motivo: "tema vazio" };

  // 1. Id exato
  for (const t of catalogo.temas) {
    if (normalizarTemaTexto(t.id) === norm) return { ok: true, id: t.id };
  }

  // 2. Sinônimo exato
  for (const t of catalogo.temas) {
    const syns = (t.sinonimos ?? []).map(normalizarTemaTexto);
    if (syns.includes(norm)) {
      if (opts?.aceitarSinonimos) return { ok: true, id: t.id };
      return {
        ok: false,
        sugestao: t.id,
        motivo: `tema "${original}" é sinônimo de "${t.id}"; use o id oficial "${t.id}"`,
      };
    }
  }

  // 3. Tema parecido (distância de Levenshtein + overlap de tokens em id, nome e sinônimos)
  const inTokens = tokensDeTema(norm);
  let melhor: { id: string; score: number } | undefined;

  const pontuarCandidato = (alvo: string): number => {
    const a = normalizarTemaTexto(alvo);
    if (!a) return 0;
    const maxLen = Math.max(norm.length, a.length);
    let score = 0;

    // Similaridade por distância de edição (typos e variantes próximas)
    if (maxLen >= 4) {
      const dist = levenshtein(norm, a);
      const sim = 1 - dist / maxLen;
      if ((dist <= 2 && sim >= 0.7) || (dist === 1 && maxLen >= 4)) {
        score = Math.max(score, sim + 0.2);
      }
    }

    // Prefixo ou contenção direta de termo significativo (>= 4 chars)
    if (norm.length >= 4 && a.length >= 4 && (norm.includes(a) || a.includes(norm))) {
      const ratio = Math.min(norm.length, a.length) / maxLen;
      if (ratio >= 0.45) score = Math.max(score, 0.72 + ratio * 0.2);
    }

    // Overlap de tokens significativos
    const alvoTokens = tokensDeTema(a);
    if (inTokens.length && alvoTokens.length) {
      let hits = 0;
      for (const it of inTokens) {
        const casou = alvoTokens.some((at) => {
          if (it === at) return true;
          if (Math.min(it.length, at.length) >= 5 && levenshtein(it, at) <= 1) return true;
          return false;
        });
        if (casou) hits++;
      }
      if (hits > 0) {
        const overlap = hits / Math.min(inTokens.length, alvoTokens.length);
        const jaccard = hits / (inTokens.length + alvoTokens.length - hits);
        if (overlap >= 0.5) {
          score = Math.max(score, 0.65 + jaccard * 0.3);
        }
      }
    }

    return score;
  };

  for (const t of catalogo.temas) {
    const candidatos = [t.id, t.nome, ...(t.sinonimos ?? [])];
    let bestThemeScore = 0;
    for (const c of candidatos) {
      bestThemeScore = Math.max(bestThemeScore, pontuarCandidato(c));
    }
    if (bestThemeScore >= 0.65 && (!melhor || bestThemeScore > melhor.score)) {
      melhor = { id: t.id, score: bestThemeScore };
    }
  }

  if (melhor) {
    return {
      ok: false,
      sugestao: melhor.id,
      motivo: `tema "${original}" é parecido com "${melhor.id}"; use o id oficial "${melhor.id}"`,
    };
  }

  return {
    ok: false,
    motivo: `tema "${original}" não está no catálogo de temas`,
  };
}

// ---------------------------------------------------------------- persistência SQLite

function estaNaoRevisada(r: RegistroDecisao): boolean {
  if (r.revisada === true) return false;
  if (r.revisada === false) return true;
  if (r.status === "precisa_confirmar") return true;
  return r.tipo === "suposicao" && r.origem !== "usuario";
}

function prioridadeSuposicao(r: RegistroDecisao): number {
  const muda = r.mudaProduto ? 10 : 0;
  const custo = r.custoSeErrado === "alto" ? 4 : r.custoSeErrado === "medio" ? 2 : 1;
  const confirmar = r.status === "precisa_confirmar" ? 1 : 0;
  return muda + custo + confirmar;
}

export function numeroIdDecisao(id: string): number {
  const m = /^D-(\d+)$/i.exec(id);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

export class DecisoesStore {
  private catalogo: CatalogoTemas;
  private now: () => number;

  constructor(
    private db: DatabaseSync,
    opts?: { catalogo?: CatalogoTemas; now?: () => number },
  ) {
    this.catalogo = opts?.catalogo ?? carregarTemas();
    this.now = opts?.now ?? (() => Date.now());
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS project_decisions (
        project_id TEXT NOT NULL,
        id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        tema TEXT NOT NULL,
        tipo TEXT NOT NULL,
        status TEXT NOT NULL,
        bancada TEXT,
        at INTEGER NOT NULL,
        payload TEXT NOT NULL,
        PRIMARY KEY (project_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_project_decisions_proj_status ON project_decisions (project_id, status);
      CREATE INDEX IF NOT EXISTS idx_project_decisions_proj_tema ON project_decisions (project_id, tema);
    `);
  }

  private proximoSeq(pid: string): number {
    const r = this.db
      .prepare("SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM project_decisions WHERE project_id = ?")
      .get(pid) as { n: number };
    return r.n;
  }

  private ativaNoTemaInterno(pid: string, temaNorm: string, tipos: TipoDecisao[]): RegistroDecisao | undefined {
    const rows = this.db
      .prepare("SELECT payload FROM project_decisions WHERE project_id = ? AND tema = ? AND status = 'ativa' ORDER BY seq DESC")
      .all(pid, temaNorm) as { payload: string }[];
    for (const row of rows) {
      const reg = JSON.parse(row.payload) as RegistroDecisao;
      if (tipos.includes(reg.tipo)) return reg;
    }
    return undefined;
  }

  /** Registra uma decisão, suposição, termo, exclusão ou restrição com ID sequencial `D-0001`, `D-0002`, ... */
  registrar(input: RegistrarDecisaoInput): RegistroDecisao {
    const temaNorm = normalizarTemaTexto(input.tema) || input.tema.trim().toLowerCase();
    if (input.validarTema) {
      const res = resolverTema(input.tema, this.catalogo);
      if (!res.ok) throw new Error(res.motivo);
    }

    const ehDecisaoOuSuposicao = input.tipo === "decisao" || input.tipo === "suposicao";
    const substituirMesmoTema =
      input.substituirMesmoTema !== undefined
        ? input.substituirMesmoTema
        : input.origem === "usuario" && ehDecisaoOuSuposicao;

    // "geral" não é um assunto: é onde caem respostas sem tema, que não têm nada a ver umas com as outras
    const anterior = ehDecisaoOuSuposicao && temaNorm !== "geral"
      ? this.ativaNoTemaInterno(input.projeto, temaNorm, ["decisao", "suposicao"])
      : undefined;

    let status: StatusDecisao = input.status ?? "ativa";
    let substitui = input.substitui;
    let substituirAnteriorId: string | undefined;

    if (input.precisaConfirmar) {
      status = "precisa_confirmar";
      if (anterior && !substitui) substitui = anterior.id;
    } else if (anterior) {
      if (substituirMesmoTema) {
        substituirAnteriorId = anterior.id;
        substitui = anterior.id;
      } else if (input.origem !== "usuario" && ehDecisaoOuSuposicao) {
        // Agente ou chefe batendo em tema já ativo não sobrescreve silenciosamente: entra para confirmação
        status = "precisa_confirmar";
        if (!substitui) substitui = anterior.id;
      }
    }

    const revisada =
      input.revisada !== undefined
        ? input.revisada
        : status === "precisa_confirmar"
          ? false
          : input.origem === "usuario" && input.tipo !== "suposicao"
            ? true
            : input.origem === "usuario"
              ? true
              : false;

    const seq = this.proximoSeq(input.projeto);
    const id = `D-${String(seq).padStart(4, "0")}`;
    const at = input.at ?? this.now();

    const registro: RegistroDecisao = {
      id,
      projeto: input.projeto,
      tema: temaNorm,
      texto: input.texto.trim(),
      tipo: input.tipo,
      origem: input.origem,
      status,
      ...(substitui ? { substitui } : {}),
      ...(input.bancada ? { bancada: input.bancada } : {}),
      ...(input.fase ? { fase: input.fase } : {}),
      ...(input.fonte ? { fonte: input.fonte } : {}),
      ...(input.porque ? { porque: input.porque } : {}),
      ...(input.custoSeErrado ? { custoSeErrado: input.custoSeErrado } : {}),
      ...(input.mudaProduto !== undefined ? { mudaProduto: input.mudaProduto } : {}),
      ...(input.ondeVale ? { ondeVale: input.ondeVale } : {}),
      ...(input.alternativas?.length ? { alternativas: [...input.alternativas] } : {}),
      revisada,
      at,
    };

    this.db.exec("BEGIN");
    try {
      if (substituirAnteriorId && anterior) {
        const atualizado: RegistroDecisao = { ...anterior, status: "substituida" };
        this.db
          .prepare("UPDATE project_decisions SET status = ?, payload = ? WHERE project_id = ? AND id = ?")
          .run("substituida", JSON.stringify(atualizado), input.projeto, substituirAnteriorId);
      }
      this.db
        .prepare(
          `INSERT INTO project_decisions (project_id, id, seq, tema, tipo, status, bancada, at, payload)
           VALUES (?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          input.projeto,
          registro.id,
          seq,
          registro.tema,
          registro.tipo,
          registro.status,
          registro.bancada ?? null,
          registro.at,
          JSON.stringify(registro),
        );
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }

    return registro;
  }

  obter(pid: string, id: string): RegistroDecisao | undefined {
    const r = this.db
      .prepare("SELECT payload FROM project_decisions WHERE project_id = ? AND id = ?")
      .get(pid, id) as { payload: string } | undefined;
    return r ? (JSON.parse(r.payload) as RegistroDecisao) : undefined;
  }

  listar(pid: string, filtro?: FiltroDecisoes): RegistroDecisao[] {
    const conds: string[] = ["project_id = ?"];
    const params: (string | number)[] = [pid];

    if (filtro?.status) {
      conds.push("status = ?");
      params.push(filtro.status);
    }
    if (filtro?.tipo) {
      conds.push("tipo = ?");
      params.push(filtro.tipo);
    }
    if (filtro?.bancada) {
      conds.push("bancada = ?");
      params.push(filtro.bancada);
    }
    if (filtro?.tema) {
      conds.push("tema = ?");
      params.push(normalizarTemaTexto(filtro.tema) || filtro.tema.trim().toLowerCase());
    }

    const sql = `SELECT payload FROM project_decisions WHERE ${conds.join(" AND ")} ORDER BY seq ASC`;
    const rows = this.db.prepare(sql).all(...params) as { payload: string }[];
    let lista = rows.map((r) => JSON.parse(r.payload) as RegistroDecisao);

    if (filtro?.apenasNaoRevisadas) {
      lista = lista.filter((r) => {
        if (!filtro.status && r.status !== "ativa" && r.status !== "precisa_confirmar") return false;
        return estaNaoRevisada(r);
      });
    }
    return lista;
  }

  /**
   * Retorna a decisão ativa para o tema (para `perguntar` recusar pergunta repetida devolvendo a decisão ativa).
   * Por padrão busca `tipo === "decisao"`; passe `{ incluirSuposicoes: true }` para incluir suposições ativas.
   */
  ativaNoTema(pid: string, tema: string, opts?: { incluirSuposicoes?: boolean }): RegistroDecisao | undefined {
    const temaNorm = normalizarTemaTexto(tema) || tema.trim().toLowerCase();
    if (!temaNorm) return undefined;
    const tipos: TipoDecisao[] = opts?.incluirSuposicoes ? ["decisao", "suposicao"] : ["decisao"];
    return this.ativaNoTemaInterno(pid, temaNorm, tipos);
  }

  /**
   * Atualiza o status de um registro (ex.: confirmar `precisa_confirmar` -> `ativa`, rejeitar/reverter suposição).
   * Quando um registro com `substitui` é confirmado como `ativa`, marca o registro substituído como `substituida`.
   */
  atualizarStatus(pid: string, id: string, status: StatusDecisao): RegistroDecisao | undefined {
    const atual = this.obter(pid, id);
    if (!atual) return undefined;
    const revisada = status === "precisa_confirmar" ? false : true;
    const novo: RegistroDecisao = { ...atual, status, revisada };

    this.db.exec("BEGIN");
    try {
      if (status === "ativa" && atual.substitui) {
        const ant = this.obter(pid, atual.substitui);
        if (ant && ant.status === "ativa") {
          const antAtualizado: RegistroDecisao = { ...ant, status: "substituida" };
          this.db
            .prepare("UPDATE project_decisions SET status = ?, payload = ? WHERE project_id = ? AND id = ?")
            .run("substituida", JSON.stringify(antAtualizado), pid, ant.id);
        }
      }
      this.db
        .prepare("UPDATE project_decisions SET status = ?, payload = ? WHERE project_id = ? AND id = ?")
        .run(status, JSON.stringify(novo), pid, id);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }

    return novo;
  }

  /** Liga um registro à resposta de onde ele veio (`fonteLegada`): a migração não cria outro para a mesma resposta. */
  vincularFonte(pid: string, id: string, fonte: string): void {
    const atual = this.obter(pid, id);
    if (!atual) return;
    this.db.prepare("UPDATE project_decisions SET payload = ? WHERE project_id = ? AND id = ?").run(JSON.stringify({ ...atual, fonte }), pid, id);
  }

  /** Marca explicitamente um registro como revisado (ou não revisado) sem alterar seu status. */
  marcarRevisada(pid: string, id: string, revisada = true): RegistroDecisao | undefined {
    const atual = this.obter(pid, id);
    if (!atual) return undefined;
    const novo: RegistroDecisao = { ...atual, revisada };
    this.db
      .prepare("UPDATE project_decisions SET payload = ? WHERE project_id = ? AND id = ?")
      .run(JSON.stringify(novo), pid, id);
    return novo;
  }

  /**
   * Seleciona as suposições para exibição no cartão: prioriza `mudaProduto: true` e `custoSeErrado: "alto"`,
   * limitando `visiveis` a `limite` (padrão 5) e retornando o `total` de suposições ativas no escopo.
   */
  suposicoesParaCartao(pid: string, bancada?: string, limite = 5): { visiveis: RegistroDecisao[]; total: number } {
    const todas = this.listar(pid, { tipo: "suposicao", ...(bancada ? { bancada } : {}) }).filter(
      (r) => r.status === "ativa" || r.status === "precisa_confirmar",
    );
    const ordenadas = [...todas].sort((a, b) => {
      const diff = prioridadeSuposicao(b) - prioridadeSuposicao(a);
      if (diff !== 0) return diff;
      return numeroIdDecisao(a.id) - numeroIdDecisao(b.id);
    });
    return {
      visiveis: ordenadas.slice(0, Math.max(0, limite)),
      total: todas.length,
    };
  }

  removerProjeto(pid: string): void {
    this.db.prepare("DELETE FROM project_decisions WHERE project_id = ?").run(pid);
  }
}

// ---------------------------------------------------------------- sincronização de marcadores em planos

export const MARCADORES_PLANO = {
  decisoes: { inicio: "<!-- armes:decisoes:inicio -->", fim: "<!-- armes:decisoes:fim -->", titulo: "## Decisões" },
  suposicoes: { inicio: "<!-- armes:suposicoes:inicio -->", fim: "<!-- armes:suposicoes:fim -->", titulo: "## Suposições" },
  glossario: { inicio: "<!-- armes:glossario:inicio -->", fim: "<!-- armes:glossario:fim -->", titulo: "## Glossário" },
} as const;

function ordenarPorId(registros: RegistroDecisao[]): RegistroDecisao[] {
  return [...registros].sort((a, b) => {
    const diff = numeroIdDecisao(a.id) - numeroIdDecisao(b.id);
    if (diff !== 0) return diff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

function renderizarDecisoes(registros: RegistroDecisao[]): string {
  const itens = ordenarPorId(
    registros.filter(
      (r) =>
        (r.status === "ativa" || r.status === "precisa_confirmar") &&
        (r.tipo === "decisao" || r.tipo === "restricao" || r.tipo === "exclusao"),
    ),
  );
  if (!itens.length) return "_Nenhuma decisão registrada._";
  return itens
    .map((r) => {
      const tags: string[] = [];
      if (r.tipo === "restricao") tags.push("restrição");
      if (r.tipo === "exclusao") tags.push("exclusão");
      if (r.status === "precisa_confirmar") tags.push("precisa confirmar");
      const prefixoTag = tags.length ? ` [${tags.join(", ")}]` : "";
      const detalhe = [
        r.porque ? `por quê: ${r.porque}` : "",
        r.ondeVale ? `onde vale: ${r.ondeVale}` : "",
      ]
        .filter(Boolean)
        .join("; ");
      return `- **${r.id}** (${r.tema})${prefixoTag}: ${r.texto}${detalhe ? ` — ${detalhe}` : ""}`;
    })
    .join("\n");
}

function renderizarSuposicoes(registros: RegistroDecisao[]): string {
  const itens = ordenarPorId(
    registros.filter(
      (r) => (r.status === "ativa" || r.status === "precisa_confirmar") && r.tipo === "suposicao",
    ),
  );
  if (!itens.length) return "_Nenhuma suposição registrada._";
  return itens
    .map((r) => {
      const metas: string[] = [r.tema];
      if (r.custoSeErrado) metas.push(`custo se errado: ${r.custoSeErrado}`);
      if (r.mudaProduto) metas.push("muda o produto");
      if (r.status === "precisa_confirmar") metas.push("precisa confirmar");
      const extras = [
        r.porque ? `motivo: ${r.porque}` : "",
        r.ondeVale ? `onde vale: ${r.ondeVale}` : "",
        r.alternativas?.length ? `alternativas: ${r.alternativas.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("; ");
      return `- **${r.id}** (${metas.join(" · ")}): ${r.texto}${extras ? ` — ${extras}` : ""}`;
    })
    .join("\n");
}

function renderizarGlossario(registros: RegistroDecisao[]): string {
  const itens = ordenarPorId(registros.filter((r) => r.status === "ativa" && r.tipo === "termo"));
  if (!itens.length) return "_Nenhum termo registrado._";
  return itens
    .map((r) => `- **${r.id}**: ${r.texto}${r.porque ? ` (${r.porque})` : ""}`)
    .join("\n");
}

function temTituloAntesDoMarcador(textoAntes: string, titulo: string): boolean {
  const linhas = textoAntes.split(/\r?\n/);
  for (let i = linhas.length - 1; i >= 0; i--) {
    const l = linhas[i].trim();
    if (!l) continue;
    return l.toLowerCase() === titulo.toLowerCase();
  }
  return false;
}

function aplicarSecaoMarcada(
  conteudo: string,
  spec: { inicio: string; fim: string; titulo: string },
  corpo: string,
): string {
  const idxInicio = conteudo.indexOf(spec.inicio);
  const idxFim = idxInicio >= 0 ? conteudo.indexOf(spec.fim, idxInicio + spec.inicio.length) : -1;

  if (idxInicio >= 0 && idxFim > idxInicio) {
    const antes = conteudo.slice(0, idxInicio);
    const depois = conteudo.slice(idxFim + spec.fim.length);
    const blocoInterno = temTituloAntesDoMarcador(antes, spec.titulo) ? corpo : `${spec.titulo}\n\n${corpo}`;
    return `${antes}${spec.inicio}\n${blocoInterno}\n${spec.fim}${depois}`;
  }

  const blocoNovo = `${spec.inicio}\n${spec.titulo}\n\n${corpo}\n${spec.fim}`;
  if (!conteudo.trim()) return blocoNovo;
  const sep = conteudo.endsWith("\n\n") ? "" : conteudo.endsWith("\n") ? "\n" : "\n\n";
  return `${conteudo}${sep}${blocoNovo}`;
}

/**
 * Reescreve de forma determinística somente o conteúdo entre os marcadores fixos do Armes
 * (`decisoes`, `suposicoes`, `glossario`), preservando integralmente o texto do usuário.
 * Se algum marcador não existir no arquivo, anexa ao final sem tocar no conteúdo existente.
 */
export function sincronizarSecoesNoPlano(conteudo: string, registros: RegistroDecisao[]): string {
  let out = conteudo;
  out = aplicarSecaoMarcada(out, MARCADORES_PLANO.decisoes, renderizarDecisoes(registros));
  out = aplicarSecaoMarcada(out, MARCADORES_PLANO.suposicoes, renderizarSuposicoes(registros));
  out = aplicarSecaoMarcada(out, MARCADORES_PLANO.glossario, renderizarGlossario(registros));
  return out;
}

/**
 * Remove as seções gerenciadas pelo Armes (`<!-- armes:<secao>:inicio --> ... <!-- armes:<secao>:fim -->`)
 * tanto em conteúdo completo quanto em diffs unificados, para o diff do autor ignorar essas seções.
 */
export function removerMarcadoresDoDiff(texto: string): string {
  const linhas = texto.split(/\r?\n/);
  const saida: string[] = [];
  let secaoAberta: string | null = null;

  const reInicio = /^[+\- ]?\s*<!--\s*armes:([a-z0-9_-]+):inicio\s*-->$/i;
  const reFim = /^[+\- ]?\s*<!--\s*armes:([a-z0-9_-]+):fim\s*-->$/i;

  for (const linha of linhas) {
    const trimmed = linha.trim();
    if (!secaoAberta) {
      const mIni = reInicio.exec(trimmed);
      if (mIni) {
        secaoAberta = mIni[1].toLowerCase();
        continue;
      }
      saida.push(linha);
    } else {
      const mFim = reFim.exec(trimmed);
      if (mFim && mFim[1].toLowerCase() === secaoAberta) {
        secaoAberta = null;
      }
    }
  }

  return saida.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
}
