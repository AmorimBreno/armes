import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, renameSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import type { DecisoesStore } from "./decisoes.js";
import type { EstadoFases, EstadoTarefa, TarefaFase } from "./fases.js";

/**
 * Migrações tolerantes do estado gravado e caminho único de plano (CONT-21 + INC-49).
 *
 * - `planoDe`: caminho único `plano/<id>.md` (INC-49).
 * - `migrarPlanoLegado`: move planos antigos (`src/PLANO-<id>.md`, `db/PLANO-<id>.md`, `docs/PLANO-<id>.md`, `PLANO-<id>.md`)
 *   para `plano/<id>.md` sem sobrescrever se o destino já existir.
 * - `migrarEstadoFasesLegado`: normaliza `TarefaFase.feita` -> `estado: "aprovada" | "pendente"` e tolera fases antigas
 *   renomeadas/removidas (`resumo`, `infra`) sem quebrar.
 * - `migrarDecisoesLegadas`: migra uma única vez (idempotente) decisões antigas para `project_decisions`.
 * - `precisaAvisoPreProduto` + `MENSAGEM_PRE_PRODUTO`: identifica projetos iniciados antes da etapa de Produto.
 */

export const MENSAGEM_PRE_PRODUTO =
  "Este projeto começou antes da etapa de Produto. O que ainda não foi definido será tratado como suposição visível pelas bancadas. Quer revisar o escopo do produto agora ou seguir de onde parou?";

// ---------------------------------------------------------------- INC-49: caminho único de plano

/** Caminho único do plano de uma bancada (`def.plano ?? "plano/<id>.md"`, INC-49). */
export function planoDe(def: { id: string; plano?: string }): string {
  const custom = def.plano?.trim();
  if (custom) return custom.replace(/\\/g, "/");
  return `plano/${def.id}.md`;
}

export interface ResultadoMigracaoPlano {
  migrado: boolean;
  de?: string;
  para?: string;
}

/**
 * Migra arquivo de plano legado (`src/PLANO-<id>.md`, `db/PLANO-<id>.md`, `docs/PLANO-<id>.md` ou `PLANO-<id>.md`)
 * para `plano/<id>.md` quando o destino ainda não existe.
 */
export function migrarPlanoLegado(dir: string, benchId: string): ResultadoMigracaoPlano {
  const id = benchId.trim();
  if (!id || id.includes("..") || id.includes("/") || id.includes("\\")) {
    return { migrado: false };
  }

  const destinoRel = `plano/${id}.md`;
  const destinoAbs = join(dir, "plano", `${id}.md`);
  if (existsSync(destinoAbs)) {
    return { migrado: false };
  }

  const candidatosRel = [
    `src/PLANO-${id}.md`,
    `db/PLANO-${id}.md`,
    `docs/PLANO-${id}.md`,
    `PLANO-${id}.md`,
  ];

  for (const origemRel of candidatosRel) {
    const origemAbs = join(dir, ...origemRel.split("/"));
    if (!existsSync(origemAbs)) continue;

    mkdirSync(join(dir, "plano"), { recursive: true });
    try {
      renameSync(origemAbs, destinoAbs);
    } catch {
      copyFileSync(origemAbs, destinoAbs);
      try {
        unlinkSync(origemAbs);
      } catch {
        /* mantém cópia segura caso não consiga remover origem */
      }
    }
    return { migrado: true, de: origemRel, para: destinoRel };
  }

  return { migrado: false };
}

// ---------------------------------------------------------------- CONT-21: EstadoFases legado

export type EstadoTarefaMigrado = EstadoTarefa | "pendente";

export interface TarefaFaseMigrada extends Omit<TarefaFase, "estado"> {
  estado: EstadoTarefaMigrado;
}

export interface EstadoFasesMigrado extends Omit<EstadoFases, "tarefas"> {
  tarefas?: TarefaFaseMigrada[];
  /** Fases antigas renomeadas ou movidas (`resumo`, `infra`) preservadas no estado para rastreio. */
  fasesLegadas?: string[];
}

export interface OpcoesMigracaoFases {
  /** Lista de ids de fases atualmente válidos na definição da bancada (opcional). */
  fasesValidas?: string[];
  /** Mapa de fase legada -> novo id (padrão: `{ resumo: "d2" }`). */
  mapaRenomeadas?: Record<string, string>;
}

const FASES_LEGADAS_CONHECIDAS = new Set(["resumo", "infra"]);
const MAPA_RENOMEADAS_PADRAO: Record<string, string> = { resumo: "d2" };

function normalizarTarefaLegada(raw: unknown, idx: number, mapa: Record<string, string>, validas?: Set<string>): TarefaFaseMigrada | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  const faseOrig = typeof t.fase === "string" ? t.fase : "";
  const faseRenomeada = validas && !validas.has(faseOrig) && mapa[faseOrig] && validas.has(mapa[faseOrig])
    ? mapa[faseOrig]
    : faseOrig;

  const estadoBruto = typeof t.estado === "string" ? t.estado.trim() : "";
  const feita =
    typeof t.feita === "boolean"
      ? t.feita
      : estadoBruto === "aprovada" || estadoBruto === "aceita-com-pendencias";

  const estado: EstadoTarefaMigrado =
    estadoBruto === "aprovada" ||
    estadoBruto === "aberta" ||
    estadoBruto === "pendente" ||
    estadoBruto === "aceita-com-pendencias" ||
    estadoBruto === "reprovada"
      ? estadoBruto
      : feita
        ? "aprovada"
        : "pendente";

  const arquivos = Array.isArray(t.arquivos)
    ? t.arquivos.filter((a): a is string => typeof a === "string" && a.length > 0)
    : undefined;

  return {
    id: typeof t.id === "string" && t.id.trim() ? t.id.trim() : `tarefa-${idx + 1}`,
    fase: faseRenomeada,
    titulo: typeof t.titulo === "string" ? t.titulo : "",
    foco: typeof t.foco === "string" ? t.foco : "",
    ...(arquivos?.length ? { arquivos } : {}),
    feita,
    estado,
    ...(typeof t.parecer === "string" ? { parecer: t.parecer } : {}),
  };
}

/**
 * Normaliza um `EstadoFases` gravado em formato antigo:
 * - Deriva `TarefaFase.estado` (`"aprovada" | "pendente"`) a partir de `feita` quando `estado` está ausente.
 * - Tolera fases antigas renomeadas/removidas (`resumo`, `infra`) sem quebrar, remapeando quando `fasesValidas` é informado.
 */
export function migrarEstadoFasesLegado(
  fase: unknown,
  opcoes?: OpcoesMigracaoFases,
): EstadoFasesMigrado | undefined {
  if (!fase || typeof fase !== "object") return undefined;
  const f = fase as Record<string, unknown>;
  const mapa = { ...MAPA_RENOMEADAS_PADRAO, ...(opcoes?.mapaRenomeadas ?? {}) };
  const validas = opcoes?.fasesValidas?.length ? new Set(opcoes.fasesValidas) : undefined;

  const fasesLegadas = new Set<string>(
    Array.isArray(f.fasesLegadas) ? f.fasesLegadas.filter((x): x is string => typeof x === "string") : [],
  );

  const registrarSeLegada = (id: string) => {
    if (!id) return;
    if (FASES_LEGADAS_CONHECIDAS.has(id) || (validas && !validas.has(id))) {
      fasesLegadas.add(id);
    }
  };

  const aprovadasRaw = Array.isArray(f.aprovadas)
    ? f.aprovadas.filter((x): x is string => typeof x === "string" && x.length > 0)
    : [];
  const aprovadas: string[] = [];
  const addAprovada = (id: string) => {
    if (id && !aprovadas.includes(id)) aprovadas.push(id);
  };

  for (const id of aprovadasRaw) {
    registrarSeLegada(id);
    if (validas && !validas.has(id)) {
      const novo = mapa[id];
      if (novo && validas.has(novo)) addAprovada(novo);
      // Preserva também o id original para manter histórico legível sem perder aprovações
      addAprovada(id);
    } else {
      addAprovada(id);
    }
  }

  const puladasRaw = Array.isArray(f.puladas)
    ? f.puladas.filter((x): x is string => typeof x === "string" && x.length > 0)
    : undefined;
  const puladas = puladasRaw ? [...new Set(puladasRaw)] : undefined;
  if (puladas) {
    for (const id of puladas) registrarSeLegada(id);
  }

  let atual = typeof f.atual === "string" ? f.atual : "";
  registrarSeLegada(atual);

  if (atual && validas && !validas.has(atual)) {
    const renomeada = mapa[atual];
    if (renomeada && validas.has(renomeada)) {
      atual = renomeada;
    } else {
      // Fase removida (ex.: `infra` movida para o Produto): avança para a próxima fase válida não concluída
      const feitas = new Set([...aprovadas, ...(puladas ?? [])]);
      atual = opcoes!.fasesValidas!.find((id) => !feitas.has(id)) ?? "";
    }
  }

  const tarefas = Array.isArray(f.tarefas)
    ? f.tarefas
        .map((t, i) => normalizarTarefaLegada(t, i, mapa, validas))
        .filter((t): t is TarefaFaseMigrada => t !== null)
    : undefined;

  if (tarefas) {
    for (const t of tarefas) registrarSeLegada(t.fase);
  }

  let passo = f.passo && typeof f.passo === "object" ? { ...(f.passo as Record<string, unknown>) } : undefined;
  if (passo && typeof passo.fase === "string") {
    registrarSeLegada(passo.fase);
    if (validas && !validas.has(passo.fase)) {
      const ren = mapa[passo.fase];
      if (ren && validas.has(ren)) {
        passo.fase = ren;
      } else if (atual) {
        passo.fase = atual;
      }
    }
  }

  const { tarefas: _tarefasOrig, ...resto } = f as unknown as EstadoFases;
  const out: EstadoFasesMigrado = {
    ...resto,
    atual,
    aprovadas,
    ...(puladas ? { puladas } : {}),
    ...(tarefas ? { tarefas } : {}),
    ...(passo ? { passo: passo as unknown as EstadoFases["passo"] } : {}),
    ...(fasesLegadas.size ? { fasesLegadas: [...fasesLegadas] } : {}),
  };

  return out;
}

// ---------------------------------------------------------------- CONT-21: decisões legadas -> project_decisions

export interface DecisaoLegada {
  q: string;
  a: string;
  at: number;
}

export interface ResultadoMigracaoDecisoes {
  migradas: number;
  ignoradas: number;
  ids: string[];
}

function fingerprintLegada(escopo: string, d: DecisaoLegada): string {
  const hash = createHash("sha256")
    .update(`${escopo}|${d.q ?? ""}|${d.a ?? ""}|${d.at ?? 0}`)
    .digest("hex")
    .slice(0, 16);
  return `legado:${escopo}:${hash}`;
}

function textoDecisaoLegada(d: DecisaoLegada): string {
  const q = (d.q ?? "").trim();
  const a = (d.a ?? "").trim();
  if (q && a) return `${q}: ${a}`;
  return a || q;
}

/**
 * Migra de forma idempotente as decisões antigas (`ProjectRow.decisions` e `BenchRow.decisions`)
 * para `project_decisions` com `tema: "geral"`, `origem: "usuario"` e `status: "ativa"`.
 */
export function migrarDecisoesLegadas(
  decisoesStore: DecisoesStore,
  pid: string,
  projectDecisions: DecisaoLegada[],
  benches: { id: string; decisions: DecisaoLegada[] }[],
): ResultadoMigracaoDecisoes {
  const existentes = decisoesStore.listar(pid);
  const fontesVistas = new Set(existentes.map((r) => r.fonte).filter((x): x is string => !!x));

  let migradas = 0;
  let ignoradas = 0;
  const ids: string[] = [];

  const processar = (escopo: string, itens: DecisaoLegada[], bancada?: string) => {
    for (const d of itens ?? []) {
      const texto = textoDecisaoLegada(d);
      if (!texto) {
        ignoradas++;
        continue;
      }
      const fonte = fingerprintLegada(escopo, d);
      if (fontesVistas.has(fonte)) {
        ignoradas++;
        continue;
      }
      fontesVistas.add(fonte);
      const reg = decisoesStore.registrar({
        projeto: pid,
        tema: "geral",
        texto,
        tipo: "decisao",
        origem: "usuario",
        status: "ativa",
        ...(bancada ? { bancada } : {}),
        fonte,
        at: typeof d.at === "number" && Number.isFinite(d.at) ? d.at : 0,
        substituirMesmoTema: false,
        revisada: true,
      });
      ids.push(reg.id);
      migradas++;
    }
  };

  processar("projeto", projectDecisions);
  for (const b of benches ?? []) {
    processar(`bancada:${b.id}`, b.decisions, b.id);
  }

  return { migradas, ignoradas, ids };
}

// ---------------------------------------------------------------- CONT-21: aviso pré-Produto

/**
 * Retorna `true` quando o projeto já tem atividade em alguma bancada que não é `produto`
 * mas não possui `plano/produto.md` (nem bancada `produto` concluída).
 */
export function precisaAvisoPreProduto(
  benches: { id: string; state: string }[],
  temPlanoProduto: boolean,
): boolean {
  if (temPlanoProduto) return false;
  if (benches.some((b) => b.id === "produto" && b.state === "done")) return false;
  return benches.some(
    (b) => b.id !== "produto" && b.state !== "idle" && b.state !== "nao_se_aplica",
  );
}
