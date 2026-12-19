import type { DatabaseSync } from "node:sqlite";

/**
 * Handoffs com evidência validada por código e portão de encadeamento entre bancadas (CONT-04 + CONT-05).
 *
 * - Evidências de `comando` precisam casar com verificação aprovada após a última edição.
 * - Evidências de `arquivo` precisam existir no diff real (normalizando `\` -> `/`).
 * - Itens alegados sem evidência válida são movidos automaticamente para `pendente` como bloqueantes.
 * - Portão de encadeamento segue a tabela 4.2 por nível (`economica`, `equilibrada`, `forte`).
 */

export type TipoEvidencia = "comando" | "arquivo" | "artefato" | "medida" | "decisao";

export interface EvidenciaItem {
  tipo: TipoEvidencia;
  ref: string;
}

export interface ItemEntregue {
  item: string;
  evidencia?: EvidenciaItem;
}

export interface ItemPendente {
  item: string;
  bloqueante: boolean;
  semEvidencia?: boolean;
  motivo?: string;
}

export interface TentativaFalha {
  abordagem: string;
  motivo: string;
}

export interface VerificacaoHandoff {
  comando: string;
  resultado: string;
  ultimaLinha: string;
}

export type StatusHandoff = "ativo" | "revertido";

export interface HandoffRegistro {
  id: string;
  projeto: string;
  bancada: string;
  fase?: string;
  resumo: string;
  entregue: ItemEntregue[];
  pendente: ItemPendente[];
  naoFuncionou: TentativaFalha[];
  aprendido: string[];
  arquivos: string[];
  verificacoes: VerificacaoHandoff[];
  suposicoes: string[];
  artefatos: string[];
  modelo?: string;
  custoUsd: number;
  status: StatusHandoff;
  semRelatorio?: boolean;
  at: number;
}

export interface ContextoValidacaoHandoff {
  arquivosDiff: string[];
  verificacoesPosEdicao: VerificacaoHandoff[];
  artefatos?: string[];
}

export interface ResultadoValidacaoHandoff {
  handoffValidado: HandoffRegistro;
  avisos: string[];
  movidosParaPendente: number;
}

export type NivelVerificacao = "economica" | "equilibrada" | "forte";

export interface OpcoesPortaoEncadeamento {
  handoff?: HandoffRegistro;
  tipoEntrega: "codigo" | "documento";
  stopKind?: string;
  artefatosObrigatoriosFaltando?: string[];
  artefatosDesatualizados?: string[];
  suposicoesMudaProdutoNaoRevisadas?: number;
  nivel: NivelVerificacao;
}

export interface ResultadoPortaoEncadeamento {
  passou: boolean;
  motivos: string[];
  bloqueante: boolean;
}

// ---------------------------------------------------------------- validação de evidência (CONT-04)

function normalizarCaminho(p: string): string {
  return p.trim().replace(/\\/g, "/").replace(/^\.\//, "");
}

function caminhoSemLinha(ref: string): string {
  const norm = normalizarCaminho(ref);
  return norm.replace(/(?::\d+(?::\d+)?|#L\d+(?:-L\d+)?)$/i, "");
}

function verificacaoPassou(resultado: string): boolean {
  const r = resultado.trim().toLowerCase();
  return r === "pass" || r === "passou" || r === "ok" || r === "passed";
}

function tokensComando(cmd: string): string[] {
  return cmd
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .split(" ")
    .filter(Boolean);
}

function contemSubsequenciaContigua(alvo: string[], sub: string[]): boolean {
  if (!sub.length || sub.length > alvo.length) return false;
  for (let i = 0; i <= alvo.length - sub.length; i++) {
    let ok = true;
    for (let j = 0; j < sub.length; j++) {
      if (alvo[i + j] !== sub[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function comandoCasa(comandoVerificado: string, ref: string): boolean {
  const cmdTokens = tokensComando(comandoVerificado);
  const refTokens = tokensComando(ref);
  if (!cmdTokens.length || !refTokens.length) return false;

  const cmdNorm = cmdTokens.join(" ");
  const refNorm = refTokens.join(" ");
  if (cmdNorm === refNorm) return true;

  // Permite casar subcomando contíguo (ex.: ref "tsx --test a.ts" casa "npx tsx --test a.ts")
  // exigindo ao menos 2 tokens quando o comando verificado tem >= 2 tokens para evitar falsos positivos como "npm"
  const minTokens = Math.min(2, cmdTokens.length);
  if (refTokens.length >= minTokens && contemSubsequenciaContigua(cmdTokens, refTokens)) return true;
  if (cmdTokens.length >= minTokens && contemSubsequenciaContigua(refTokens, cmdTokens)) return true;

  return false;
}

function validarEvidenciaItem(
  ev: EvidenciaItem | undefined,
  arquivosDiffSet: Set<string>,
  verificacoesAprovadas: VerificacaoHandoff[],
  artefatosSet: Set<string>,
): { ok: true } | { ok: false; razao: string } {
  if (!ev || !ev.ref || !ev.ref.trim()) {
    return { ok: false, razao: "evidência ausente" };
  }

  const ref = ev.ref.trim();

  switch (ev.tipo) {
    case "comando": {
      const casou = verificacoesAprovadas.some((v) => comandoCasa(v.comando, ref));
      return casou
        ? { ok: true }
        : { ok: false, razao: `comando "${ref}" não consta entre verificações aprovadas após a última edição` };
    }
    case "arquivo": {
      const normExato = normalizarCaminho(ref);
      const normBase = caminhoSemLinha(ref);
      if (arquivosDiffSet.has(normExato) || arquivosDiffSet.has(normBase)) return { ok: true };
      return { ok: false, razao: `arquivo "${ref}" não aparece no diff real da execução` };
    }
    case "artefato": {
      const norm = normalizarCaminho(ref);
      if (artefatosSet.has(norm)) return { ok: true };
      for (const art of artefatosSet) {
        if (art === norm || art.endsWith(`/${norm}`) || art.startsWith(`artefatos/${norm}/`)) {
          return { ok: true };
        }
      }
      return { ok: false, razao: `artefato "${ref}" não consta entre os artefatos registrados` };
    }
    case "medida": {
      return ref.length > 0 ? { ok: true } : { ok: false, razao: "referência de medida vazia" };
    }
    case "decisao": {
      return /^D-\d{4,}$/i.test(ref)
        ? { ok: true }
        : { ok: false, razao: `referência de decisão inválida ("${ref}")` };
    }
    default:
      return { ok: false, razao: `tipo de evidência desconhecido` };
  }
}

/**
 * Valida todas as alegações de `entregue` contra os dados objetivos da execução (`arquivosDiff`,
 * `verificacoesPosEdicao`, `artefatos`). Qualquer item sem evidência verificada é movido para
 * `pendente` com `bloqueante: true, semEvidencia: true, motivo: "sem evidência verificada"`.
 */
export function validarHandoff(
  entrada: HandoffRegistro,
  contexto: ContextoValidacaoHandoff,
): ResultadoValidacaoHandoff {
  const arquivosNorm = [...new Set(contexto.arquivosDiff.map(normalizarCaminho).filter(Boolean))];
  const arquivosSet = new Set(arquivosNorm);
  const verificacoes = contexto.verificacoesPosEdicao.map((v) => ({ ...v }));
  const verificacoesAprovadas = verificacoes.filter((v) => verificacaoPassou(v.resultado));

  const artefatosLista =
    contexto.artefatos !== undefined
      ? [...new Set(contexto.artefatos.map(normalizarCaminho).filter(Boolean))]
      : [...new Set((entrada.artefatos ?? []).map(normalizarCaminho).filter(Boolean))];
  const artefatosSet = new Set(artefatosLista);

  const entreguesValidos: ItemEntregue[] = [];
  const pendentes: ItemPendente[] = (entrada.pendente ?? []).map((p) => ({ ...p }));
  const avisos: string[] = [];
  let movidosParaPendente = 0;

  for (const item of entrada.entregue ?? []) {
    const check = validarEvidenciaItem(item.evidencia, arquivosSet, verificacoesAprovadas, artefatosSet);
    if (check.ok) {
      entreguesValidos.push({
        item: item.item,
        ...(item.evidencia ? { evidencia: { ...item.evidencia } } : {}),
      });
    } else {
      pendentes.push({
        item: item.item,
        bloqueante: true,
        semEvidencia: true,
        motivo: "sem evidência verificada",
      });
      avisos.push(`Item "${item.item}" movido para pendência bloqueante: ${check.razao}.`);
      movidosParaPendente++;
    }
  }

  const handoffValidado: HandoffRegistro = {
    ...entrada,
    entregue: entreguesValidos,
    pendente: pendentes,
    naoFuncionou: (entrada.naoFuncionou ?? []).map((t) => ({ ...t })),
    aprendido: [...(entrada.aprendido ?? [])],
    arquivos: arquivosNorm,
    verificacoes,
    suposicoes: [...(entrada.suposicoes ?? [])],
    artefatos: artefatosLista,
  };

  return { handoffValidado, avisos, movidosParaPendente };
}

// ---------------------------------------------------------------- persistência SQLite

export type SalvarHandoffInput = Omit<HandoffRegistro, "id"> & { id?: string };

export class HandoffStore {
  constructor(private db: DatabaseSync) {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS project_handoffs (
        project_id TEXT NOT NULL,
        id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        bancada TEXT NOT NULL,
        status TEXT NOT NULL,
        at INTEGER NOT NULL,
        payload TEXT NOT NULL,
        PRIMARY KEY (project_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_project_handoffs_proj_bancada ON project_handoffs (project_id, bancada, seq DESC);
      CREATE INDEX IF NOT EXISTS idx_project_handoffs_proj_status ON project_handoffs (project_id, status, seq DESC);
    `);
  }

  private proximoSeq(pid: string): number {
    const r = this.db
      .prepare("SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM project_handoffs WHERE project_id = ?")
      .get(pid) as { n: number };
    return r.n;
  }

  salvar(h: SalvarHandoffInput): HandoffRegistro {
    const existente = h.id
      ? (this.db
          .prepare("SELECT seq FROM project_handoffs WHERE project_id = ? AND id = ?")
          .get(h.projeto, h.id) as { seq: number } | undefined)
      : undefined;

    const seq = existente?.seq ?? this.proximoSeq(h.projeto);
    const id = h.id?.trim() || `H-${String(seq).padStart(4, "0")}`;

    const registro: HandoffRegistro = {
      ...h,
      id,
      arquivos: (h.arquivos ?? []).map(normalizarCaminho),
      entregue: (h.entregue ?? []).map((e) => ({ ...e, ...(e.evidencia ? { evidencia: { ...e.evidencia } } : {}) })),
      pendente: (h.pendente ?? []).map((p) => ({ ...p })),
      naoFuncionou: (h.naoFuncionou ?? []).map((t) => ({ ...t })),
      aprendido: [...(h.aprendido ?? [])],
      verificacoes: (h.verificacoes ?? []).map((v) => ({ ...v })),
      suposicoes: [...(h.suposicoes ?? [])],
      artefatos: [...(h.artefatos ?? [])],
    };

    this.db
      .prepare(
        `INSERT INTO project_handoffs (project_id, id, seq, bancada, status, at, payload)
         VALUES (?,?,?,?,?,?,?)
         ON CONFLICT(project_id, id) DO UPDATE SET
           bancada = excluded.bancada,
           status = excluded.status,
           at = excluded.at,
           payload = excluded.payload`,
      )
      .run(
        registro.projeto,
        registro.id,
        seq,
        registro.bancada,
        registro.status,
        registro.at,
        JSON.stringify(registro),
      );

    return registro;
  }

  ultimo(pid: string, bancada: string): HandoffRegistro | undefined {
    const r = this.db
      .prepare(
        `SELECT payload FROM project_handoffs
         WHERE project_id = ? AND bancada = ? AND status = 'ativo'
         ORDER BY seq DESC, at DESC LIMIT 1`,
      )
      .get(pid, bancada) as { payload: string } | undefined;
    return r ? (JSON.parse(r.payload) as HandoffRegistro) : undefined;
  }

  recentes(pid: string, limite = 3): HandoffRegistro[] {
    const rows = this.db
      .prepare(
        `SELECT payload FROM project_handoffs
         WHERE project_id = ? AND status = 'ativo'
         ORDER BY seq DESC, at DESC LIMIT ?`,
      )
      .all(pid, Math.max(0, limite)) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as HandoffRegistro);
  }

  /** Marca como `revertido` todos os handoffs ativos gravados após o timestamp `ts` (CHEF-17). */
  marcarRevertidosApos(pid: string, ts: number): number {
    const rows = this.db
      .prepare(
        `SELECT id, payload FROM project_handoffs
         WHERE project_id = ? AND status = 'ativo' AND at > ?`,
      )
      .all(pid, ts) as { id: string; payload: string }[];
    if (!rows.length) return 0;

    this.db.exec("BEGIN");
    try {
      const upd = this.db.prepare(
        "UPDATE project_handoffs SET status = 'revertido', payload = ? WHERE project_id = ? AND id = ?",
      );
      for (const row of rows) {
        const h = JSON.parse(row.payload) as HandoffRegistro;
        const atualizado: HandoffRegistro = { ...h, status: "revertido" };
        upd.run(JSON.stringify(atualizado), pid, row.id);
      }
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    return rows.length;
  }

  listar(pid: string, opts?: { bancada?: string; apenasAtivos?: boolean }): HandoffRegistro[] {
    const conds = ["project_id = ?"];
    const params: (string | number)[] = [pid];
    if (opts?.bancada) {
      conds.push("bancada = ?");
      params.push(opts.bancada);
    }
    if (opts?.apenasAtivos) {
      conds.push("status = 'ativo'");
    }
    const rows = this.db
      .prepare(`SELECT payload FROM project_handoffs WHERE ${conds.join(" AND ")} ORDER BY seq ASC`)
      .all(...params) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as HandoffRegistro);
  }

  removerProjeto(pid: string): void {
    this.db.prepare("DELETE FROM project_handoffs WHERE project_id = ?").run(pid);
  }
}

// ---------------------------------------------------------------- renderização markdown

/** Renderiza o handoff em Markdown determinístico para `plano/entregas/<bancada>.md`. */
export function renderizarHandoffMarkdown(h: HandoffRegistro): string {
  const dataIso = new Date(h.at).toISOString();
  const linhas: string[] = [
    `# Entrega — ${h.bancada}${h.fase ? ` (${h.fase})` : ""}`,
    "",
    `- **ID:** ${h.id}`,
    `- **Data:** ${dataIso}`,
    `- **Status:** ${h.status}${h.semRelatorio ? " (sem relatório do agente)" : ""}`,
    ...(h.modelo ? [`- **Modelo:** ${h.modelo}`] : []),
    `- **Custo:** US$ ${h.custoUsd.toFixed(4)}`,
    "",
    "## Resumo",
    "",
    h.resumo || "_Sem resumo informado._",
    "",
    "## Entregue",
    "",
  ];

  if (h.entregue.length) {
    for (const e of h.entregue) {
      const ev = e.evidencia ? ` _[${e.evidencia.tipo}: \`${e.evidencia.ref}\`]_` : "";
      linhas.push(`- ${e.item}${ev}`);
    }
  } else {
    linhas.push("_Nenhum item entregue com evidência verificada._");
  }

  linhas.push("", "## Pendências", "");
  if (h.pendente.length) {
    for (const p of h.pendente) {
      const tags: string[] = [p.bloqueante ? "bloqueante" : "não bloqueante"];
      if (p.semEvidencia) tags.push("sem evidência");
      const mot = p.motivo ? ` — ${p.motivo}` : "";
      linhas.push(`- [${tags.join(", ")}] ${p.item}${mot}`);
    }
  } else {
    linhas.push("_Nenhuma pendência._");
  }

  if (h.naoFuncionou.length) {
    linhas.push("", "## O que não funcionou", "");
    for (const t of h.naoFuncionou) {
      linhas.push(`- **${t.abordagem}**: ${t.motivo}`);
    }
  }

  if (h.aprendido.length) {
    linhas.push("", "## Aprendizado", "");
    for (const a of h.aprendido) {
      linhas.push(`- ${a}`);
    }
  }

  if (h.arquivos.length) {
    linhas.push("", "## Arquivos alterados", "");
    for (const f of h.arquivos) {
      linhas.push(`- \`${f}\``);
    }
  }

  if (h.verificacoes.length) {
    linhas.push("", "## Verificações", "");
    for (const v of h.verificacoes) {
      linhas.push(`- \`${v.comando}\` · ${v.resultado} · ${v.ultimaLinha}`);
    }
  }

  if (h.suposicoes.length) {
    linhas.push("", "## Suposições", "");
    for (const s of h.suposicoes) {
      linhas.push(`- ${s}`);
    }
  }

  if (h.artefatos.length) {
    linhas.push("", "## Artefatos", "");
    for (const art of h.artefatos) {
      linhas.push(`- \`${art}\``);
    }
  }

  return `${linhas.join("\n")}\n`;
}

// ---------------------------------------------------------------- portão de encadeamento (Tabela 4.2 + CONT-05)

/**
 * Avalia se a bancada pode encadear automaticamente para a próxima segundo a Tabela 4.2 + CONT-05:
 * - **Econômica:** pendência bloqueante, entrega vazia, parada (`stopKind`).
 * - **Equilibrada:** tudo da Econômica + artefato obrigatório ausente ou desatualizado.
 * - **Forte:** tudo da Equilibrada + suposição que muda o produto ainda não revisada.
 */
export function avaliarPortaoEncadeamento(opts: OpcoesPortaoEncadeamento): ResultadoPortaoEncadeamento {
  const motivos: string[] = [];

  // 1. Parada antes do fim (todos os níveis)
  if (opts.stopKind && opts.stopKind.trim()) {
    motivos.push("a execução parou antes de concluir a entrega");
  }

  // 2. Pendência bloqueante (todos os níveis)
  const bloqueantes = opts.handoff?.pendente.filter((p) => p.bloqueante) ?? [];
  if (bloqueantes.length > 0) {
    const lista = bloqueantes
      .slice(0, 3)
      .map((p) => p.item)
      .join("; ");
    motivos.push(
      bloqueantes.length === 1
        ? `há 1 pendência bloqueante: ${lista}`
        : `há ${bloqueantes.length} pendências bloqueantes: ${lista}`,
    );
  }

  // 3. Entrega vazia (todos os níveis)
  const h = opts.handoff;
  const entregaVazia =
    !h ||
    (opts.tipoEntrega === "codigo"
      ? h.arquivos.length === 0
      : h.arquivos.length === 0 && h.entregue.length === 0 && h.artefatos.length === 0);
  if (entregaVazia) {
    motivos.push(
      opts.tipoEntrega === "codigo"
        ? "entrega vazia em bancada de código (nenhum arquivo alterado)"
        : "entrega vazia (nenhum item entregue ou artefato produzido)",
    );
  }

  // 4. Artefato obrigatório ausente ou desatualizado (Equilibrada e Forte)
  if (opts.nivel === "equilibrada" || opts.nivel === "forte") {
    const faltando = opts.artefatosObrigatoriosFaltando?.filter(Boolean) ?? [];
    if (faltando.length > 0) {
      motivos.push(`artefato obrigatório ausente: ${faltando.join(", ")}`);
    }
    const desatualizados = opts.artefatosDesatualizados?.filter(Boolean) ?? [];
    if (desatualizados.length > 0) {
      motivos.push(`artefato desatualizado: ${desatualizados.join(", ")}`);
    }
  }

  // 5. Suposição que muda o produto ainda não revisada (somente Forte)
  if (opts.nivel === "forte") {
    const n = opts.suposicoesMudaProdutoNaoRevisadas ?? 0;
    if (n > 0) {
      motivos.push(
        n === 1
          ? "há 1 suposição que muda o produto ainda não revisada"
          : `há ${n} suposições que mudam o produto ainda não revisadas`,
      );
    }
  }

  const passou = motivos.length === 0;
  return {
    passou,
    motivos,
    bloqueante: !passou,
  };
}
