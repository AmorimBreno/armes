import type { ProjectRow } from "./store.js";

/**
 * Chefe do projeto (docs/API.md, "Chefe do projeto e chat global"). Cada projeto tem o seu: o orquestrador persistente
 * que conversa no chat do projeto, conhece o estado (bancadas, etapas, decisões, pendências, custo) e coordena as
 * bancadas. Ele NÃO entra como agente de bancada (o validador recusa o papel `chefe`). No núcleo o orquestrador continua
 * sendo a `Session` (id de agente "commander", papel `commander` nos eventos, por compatibilidade); aqui ficam a
 * identidade, as instruções e o texto do resumo de estado que vai no contexto dele e que o chat global consulta.
 */

export const MAX_INSTRUCOES = 4000;

export const nomeDoChefe = (projeto: string) => `Chefe do projeto ${projeto}`;

/** Instruções padrão do chefe (o prompt do roteador do chat do projeto). O usuário pode somar as suas (PATCH `chefe.instrucoes`). */
export function systemDoChefe(r: Pick<ProjectRow, "name" | "chefe">): string {
  const extra = r.chefe?.instrucoes?.trim();
  return [
    `Você é o chefe do projeto “${r.name}” no Armes: o orquestrador persistente deste projeto. Conhece o estado do projeto pelo resumo abaixo (bancadas, etapas, decisões, pendências, custo) e coordena as bancadas. Responda em português, de forma curta e direta.`,
    `REGRA: se a mensagem do usuário pedir um trabalho concreto (criar, implementar, corrigir, planejar ou projetar algo), passe para a bancada que cobre esse trabalho: uma frase curta e o bloco bancada (instrução abaixo). Só quando nenhuma bancada do projeto cobre o pedido, responda SOMENTE com "TAREFA:" seguido de um resumo de uma linha, e nada mais.`,
    `Para qualquer outra coisa (perguntas sobre o estado, dúvidas, ideias, conversa), responda normalmente e NÃO abra tarefa.`,
    `Mensagens que começam com "Aviso do Armes:" são automáticas (uma bancada terminou): você decide e inicia a próxima bancada, sem esperar o usuário.`,
    `Mensagens que começam com "Do chat global:" foram repassadas pelo chat global do Armes depois de o usuário confirmar; trate como um pedido do próprio usuário.`,
    extra ? `Instruções do usuário para este projeto:\n${extra}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export interface ResumoEstado {
  projeto: {
    id: string;
    nome: string;
    tipo: string;
    plataformas?: string[];
    designSystemCompartilhado?: boolean;
    verificacao?: string;
    status: string;
    arquivado: boolean;
    resumo: string;
  };
  chefe: { nome: string; instrucoes?: string };
  etapas: { n: string; s: string; b?: string }[];
  bancadas: {
    id: string;
    nome: string;
    estado: string;
    /** rótulo unificado (CHEF-16a): rodando | esperando você | parada: <motivo> | concluída | não se aplica */
    rotuloEstado?: string;
    progresso: { done: number; total: number };
    definida: boolean;
    agentesTrabalhando: number;
    pendente?: string;
    ultimaEntrega?: string;
    pendenciasBloqueantes?: number;
    ultimaExecucao?: { status: string; motivo?: string; fim?: number };
  }[];
  decisoes: { q: string; a: string; bancada?: string; at: number }[];
  suposicoesNaoRevisadas?: number;
  pendencias: { q: string; opts: string[]; tipo: string; bancada?: string }[];
  custo: { total: number; parts: [string, number][] };
  ultimasExecucoes: { bancada: string; status: string; motivo?: string; fim?: number }[];
  autonomia?: { sigoPara?: string; motivo?: string; pausado?: boolean };
  /** o chefe está respondendo ou executando agora */
  ocupado: boolean;
  atualizadoEm: number;
  /** o mesmo resumo em texto (contexto do chefe e resposta do chat global no modo demo) */
  texto: string;
}

export const ESTADO_BANCADA_TXT: Record<string, string> = {
  idle: "parada",
  running: "rodando",
  waiting: "esperando você",
  done: "concluída",
  nao_se_aplica: "não se aplica",
};
const ESTADO_TXT = ESTADO_BANCADA_TXT;
const STATUS_TXT: Record<string, string> = { draft: "rascunho", running: "em andamento", waiting: "aguardando você", done: "concluído", archived: "arquivado" };
const usd = (n: number) => `US$ ${n.toFixed(n > 0 && n < 0.01 ? 4 : 2)}`;

/** Rótulo unificado da bancada usado pelo painel, pelo contexto do chefe e pelo chat global (CHEF-16a). */
export function rotuloEstadoBancada(b: { state: string; lastRun?: { status?: string; reason?: string; stopKind?: string }; motivoNaoSeAplica?: string }): string {
  if (b.state === "running") return "rodando";
  if (b.state === "waiting") return "esperando você";
  if (b.state === "done") return "concluída";
  if (b.state === "nao_se_aplica") return "não se aplica";
  if (b.lastRun?.stopKind && b.lastRun.status !== "done") {
    return `parada: ${b.lastRun.reason ?? "antes de concluir"}`;
  }
  return "parada";
}

/** Texto do resumo de estado, sem custo de modelo (tudo derivado do que o núcleo já guarda). */
export function textoDoResumo(r: Omit<ResumoEstado, "texto">): string {
  const nome = (id?: string) => (id ? (r.bancadas.find((b) => b.id === id)?.nome ?? id) : "");
  const fim = (t: string) => (/[.?!]$/.test(t) ? t : `${t}.`);
  const linhas = [
    `Estado do projeto ${r.projeto.nome}: ${STATUS_TXT[r.projeto.status] ?? r.projeto.status}${r.projeto.arquivado && r.projeto.status !== "archived" ? " (arquivado)" : ""}${r.ocupado ? "; o chefe está trabalhando agora" : ""}.`,
    `Bancadas: ${r.bancadas.length ? r.bancadas.map((b) => `${b.nome} ${b.rotuloEstado ?? ESTADO_TXT[b.estado] ?? b.estado} (${b.progresso.done} de ${b.progresso.total} passos)${b.definida ? "" : " sem definição"}`).join("; ") : "nenhuma"}.`,
    `Etapas: ${r.etapas.map((e) => `${e.n} ${e.s === "done" ? "feita" : e.s === "now" ? "em andamento" : "a fazer"}`).join(", ")}.`,
    r.pendencias.length ? fim(`Pendências (esperando o usuário): ${r.pendencias.map((p) => `${p.bancada ? `[${nome(p.bancada)}] ` : ""}${p.q}`).join("; ")}`) : "Pendências: nenhuma.",
    r.decisoes.length ? fim(`Decisões recentes: ${r.decisoes.map((d) => `${d.q} → ${d.a}`).join("; ")}`) : "",
    r.ultimasExecucoes.length ? `Últimas execuções: ${r.ultimasExecucoes.map((x) => `${x.bancada} ${x.status}${x.motivo ? ` (${x.motivo})` : ""}`).join("; ")}.` : "",
    `Custo real até agora: ${usd(r.custo.total)}${r.custo.parts.filter((p) => p[1] > 0).length ? ` (${r.custo.parts.filter((p) => p[1] > 0).map((p) => `${p[0]} ${usd(p[1])}`).join(", ")})` : ""}.`,
  ];
  return linhas.filter(Boolean).join("\n");
}
