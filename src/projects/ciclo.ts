import type { BancadaDef } from "../workbench/bancada.js";
import type { ArtefatoPassagem } from "./contratos.js";
import type { BenchRow } from "./store.js";

/**
 * Ciclo de vida do projeto como máquina de estados (CHEF-04) e ordem calculada por contratos (CHEF-09).
 * Módulo 100% puro e determinístico (US$ 0).
 */

export const ETAPAS_CICLO = [
  "descoberta_produto",
  "planejamento",
  "construcao",
  "integracao",
  "revisao_final",
  "entrega",
  "entregue",
] as const;

export type EtapaCiclo = (typeof ETAPAS_CICLO)[number];

export const ROTULO_CICLO: Record<EtapaCiclo, string> = {
  descoberta_produto: "Descoberta do produto",
  planejamento: "Planejamento técnico",
  construcao: "Construção",
  integracao: "Integração",
  revisao_final: "Revisão final",
  entrega: "Entrega",
  entregue: "Entregue",
};

export interface EstadoCiclo {
  etapa: EtapaCiclo;
  rotulo: string;
  falta: string[];
  etapas: { id: EtapaCiclo; rotulo: string; status: "done" | "now" | "todo" }[];
  progressoPct: number;
}

export interface AvaliarCicloInput {
  benches: readonly Pick<BenchRow, "id" | "name" | "state" | "definida" | "fase">[];
  integracaoOk?: boolean;
  revisaoFinalOk?: boolean;
  entregueEm?: number;
}

/**
 * Deriva a etapa real do ciclo de vida do projeto a partir dos fatos gravados (CHEF-04).
 * Projetos antigos sem bancada `produto` entram direto na etapa que os fatos permitem.
 */
export function avaliarCiclo(input: AvaliarCicloInput): EstadoCiclo {
  const ativas = input.benches.filter((b) => b.state !== "nao_se_aplica");
  const produto = ativas.find((b) => b.id === "produto");
  const tecnicas = ativas.filter((b) => b.id !== "produto");
  const falta: string[] = [];

  let etapa: EtapaCiclo;

  if (input.entregueEm) {
    etapa = "entregue";
  } else if (produto && produto.state !== "done") {
    etapa = "descoberta_produto";
    falta.push("Concluir e aprovar a descoberta do Produto");
  } else if (tecnicas.length === 0) {
    etapa = produto ? "planejamento" : "descoberta_produto";
    falta.push("Definir ao menos uma bancada técnica para construir o projeto");
  } else {
    const todasTecDone = tecnicas.every((b) => b.state === "done");
    const algumaTecAndou = tecnicas.some((b) => b.state !== "idle" || (b.fase?.aprovadas?.length ?? 0) > 0);
    if (!todasTecDone) {
      if (!algumaTecAndou) {
        etapa = "planejamento";
        falta.push(`Planejar e iniciar ${tecnicas.map((b) => b.name).join(", ")}`);
      } else {
        etapa = "construcao";
        const pendentes = tecnicas.filter((b) => b.state !== "done").map((b) => b.name);
        falta.push(`Concluir as bancadas: ${pendentes.join(", ")}`);
      }
    } else if (!input.integracaoOk) {
      etapa = "integracao";
      falta.push("Executar a verificação de integração entre as bancadas");
    } else if (!input.revisaoFinalOk) {
      etapa = "revisao_final";
      falta.push("Executar a revisão final do projeto");
    } else {
      etapa = "entrega";
      falta.push("Confirmar o cartão de entrega");
    }
  }

  const idx = ETAPAS_CICLO.indexOf(etapa);
  const etapas = ETAPAS_CICLO.map((id, i) => ({
    id,
    rotulo: ROTULO_CICLO[id],
    status: (etapa === "entregue" || i < idx ? "done" : i === idx ? "now" : "todo") as "done" | "now" | "todo",
  }));

  const progressoPct = etapa === "entregue" ? 100 : Math.round((idx / (ETAPAS_CICLO.length - 1)) * 100);
  return { etapa, rotulo: ROTULO_CICLO[etapa], falta, etapas, progressoPct };
}

// ---------------------------------------------------------------- CHEF-09: Ordem calculada por contratos (`produz`/`consome`)

export interface EsperaContrato {
  contratoId: string;
  produtor: string;
  produtorNome: string;
  antesDe?: string;
  rotulo: string;
}

export interface ResultadoProntas {
  /** Bancadas livres para começar agora (não bloqueadas por contrato). */
  prontas: string[];
  /** Bancadas aguardando contrato de outra bancada ativa. */
  esperandoContrato: Record<string, EsperaContrato>;
  /** Bancadas cujos contratos consumidos mudaram depois do consumo. */
  desatualizadas: Record<string, string[]>;
}

/**
 * Calcula quais bancadas podem rodar agora e quais aguardam um artefato de passagem (CONT-06 + CHEF-09).
 * Regra importante: se `consome.antesDe` especifica uma fase (ex.: `front-end` só precisa do OpenAPI antes de
 * `elementos`, não antes de `layout`), a bancada pode rodar normalmente nas fases anteriores e só espera quando
 * chega em `antesDe`!
 */
export function proximasProntas(
  benches: readonly BenchRow[],
  defs: ReadonlyMap<string, BancadaDef>,
  contratos: readonly ArtefatoPassagem[],
): ResultadoProntas {
  const byContrato = new Map(contratos.map((c) => [c.id, c]));
  const produtorPorContrato = new Map<string, { benchId: string; benchName: string; terminou: boolean }>();

  for (const b of benches) {
    if (b.state === "nao_se_aplica") continue;
    const def = defs.get(b.def ?? b.id);
    for (const prod of def?.produz ?? []) {
      produtorPorContrato.set(prod.id, { benchId: b.id, benchName: b.name, terminou: b.state === "done" });
    }
  }

  const prontas: string[] = [];
  const esperandoContrato: Record<string, EsperaContrato> = {};
  const desatualizadas: Record<string, string[]> = {};

  for (const c of contratos) {
    for (const bid of c.desatualizadas) {
      desatualizadas[bid] = [...(desatualizadas[bid] ?? []), c.id];
    }
  }

  for (const b of benches) {
    if (b.state === "nao_se_aplica" || b.state === "done" || !b.definida) continue;
    const def = defs.get(b.def ?? b.id);
    const faseAtual = b.fase?.atual ?? def?.fases?.[0]?.id ?? "";

    let bloqueio: EsperaContrato | undefined;
    for (const cons of def?.consome ?? []) {
      if (cons.quando === "opcional") continue;
      const produtor = produtorPorContrato.get(cons.id);
      if (!produtor || produtor.benchId === b.id) continue; // produtor não existe ou é nao_se_aplica
      const jaProduzido = byContrato.has(cons.id);
      // quem produziria já terminou sem gravar o contrato: esperar não adianta, segue com o que existe
      if (jaProduzido || produtor.terminou) continue;

      // Se `antesDe` está definido, só bloqueia quando a bancada chegou (ou passou) naquela fase
      if (cons.antesDe && def?.fases?.length) {
        const idxAtual = def.fases.findIndex((f) => f.id === faseAtual);
        const idxAlvo = def.fases.findIndex((f) => f.id === cons.antesDe);
        if (idxAtual >= 0 && idxAlvo >= 0 && idxAtual < idxAlvo) {
          continue; // ainda pode rodar fases anteriores (ex.: layout antes de elementos)
        }
      }

      bloqueio = {
        contratoId: cons.id,
        produtor: produtor.benchId,
        produtorNome: produtor.benchName,
        ...(cons.antesDe ? { antesDe: cons.antesDe } : {}),
        rotulo: `Esperando o contrato de ${produtor.benchName}`,
      };
      break;
    }

    if (bloqueio) {
      esperandoContrato[b.id] = bloqueio;
    } else if (b.state === "idle") {
      prontas.push(b.id);
    }
  }

  return { prontas, esperandoContrato, desatualizadas };
}

/** Verifica se uma bancada está sendo iniciada antes do Produto terminar (CHEF-04). */
export function checarOrdemNoCiclo(
  benches: readonly Pick<BenchRow, "id" | "name" | "state">[],
  benchId: string,
): { aviso?: string } {
  if (benchId === "produto") return {};
  const prod = benches.find((b) => b.id === "produto");
  if (prod && prod.state !== "done" && prod.state !== "nao_se_aplica") {
    return { aviso: "A descoberta do Produto ainda não foi concluída; iniciar uma bancada técnica antes pode gerar retrabalho." };
  }
  return {};
}
