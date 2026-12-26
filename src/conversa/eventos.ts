import { randomUUID } from "node:crypto";
import type { AssistantMessage, ToolCall } from "@earendil-works/pi-ai";
import { summarizeArgs, toolOutcome, toolPath } from "../core/tool-events.js";
import { clip, type AgenteAtivo, type HostConversa, type TrabalhoSalvo } from "./tipos.js";

/**
 * Texto do principal enquanto o modelo escreve: uma bolha na tela (`delta` com `target: "message"`). Só no fim do turno
 * se sabe o que ele era: resposta (a mensagem gravada usa o mesmo id e toma o lugar da bolha) ou narração (a bolha sai).
 */
export function textoAoVivo(h: HostConversa) {
  let id = "";
  let texto = "";
  const limpar = () => {
    const era = id;
    id = "";
    texto = "";
    return era || undefined;
  };
  return {
    escrever: (t: string) => {
      texto += t;
      if (id) h.evento({ type: "delta", target: "message", id, text: t });
      else if (texto.trim()) {
        id = randomUUID();
        h.evento({ type: "delta", target: "message", id, text: texto.trimStart(), start: true });
      }
    },
    /** a resposta vai ser gravada: devolve o id da bolha */
    fechar: limpar,
    descartar: () => {
      const era = limpar();
      if (era) h.evento({ type: "delta", target: "message", id: era, text: "", cancel: true });
    },
    /** parado no meio: o que a pessoa já leu fica na conversa */
    guardar: () => {
      const t = texto.trim();
      const era = limpar();
      if (era && t) h.mensagem({ id: era, from: "ai", t: `${t}\n\n_(interrompido)_` });
    },
  };
}

/** Recusadas, dizem ao agente o que completar. Para a pessoa nada falhou: a tela só fica sabendo da chamada que valeu, e o registro guarda todas. */
export const ENTRE_O_APP_E_O_AGENTE: ReadonlySet<string> = new Set(["propor_plano", "contrato", "responder_revisao", "lista_de_itens", "tarefas", "entregar", "relatar_revisao", "decidir_achado"]);

export function eventoFerramenta(h: HostConversa, c: ToolCall, status: "running" | undefined, out: string | undefined, ms: number | undefined, quem?: AgenteAtivo) {
  if (status === "running") return;
  const o = toolOutcome(c.name, out ?? "");
  if (o.status === "error" && ENTRE_O_APP_E_O_AGENTE.has(c.name)) return;
  const args = (c.arguments ?? {}) as Record<string, unknown>;
  const path = toolPath(c.name, args);
  const cmd = c.name === "bash" && typeof args.command === "string" ? clip(String(args.command).replace(/\s+/g, " ").trim(), 160) : undefined;
  const falha = o.status === "error" && out ? clip(out.trim().split(/\r?\n/).filter((l) => l.trim()).pop() ?? "", 200) : undefined;
  h.evento({
    type: "tool",
    ...(quem ? { bench: "conversa", agent: quem.id, quem: quem.nome } : {}),
    name: c.name,
    status: o.status,
    ...(path ? { path } : {}),
    ...(cmd ? { cmd } : {}),
    ...(falha ? { out: falha } : {}),
    ...(ms !== undefined ? { ms } : {}),
    ...(out !== undefined ? { outputChars: out.length } : {}),
  });
}

export function resumoFerramenta(c: ToolCall): string {
  const { args } = summarizeArgs((c.arguments ?? {}) as Record<string, unknown>);
  const a = args as Record<string, unknown>;
  if (c.name === "bash") return String(a.command ?? "");
  if (typeof a.path === "string") return a.path;
  if (c.name === "delegar") return `${String(a.agente ?? "")}: ${clip(String(a.tarefa ?? ""), 200)}`;
  return clip(JSON.stringify(args), 200);
}

/** O trabalho como a tela o vê: em `estado()`, no evento `trabalho` e no evento `equipe`. */
export const resumoDoTrabalho = (t: TrabalhoSalvo) => ({
  id: t.id,
  nivel: t.nivel,
  etapa: t.etapa,
  estado: t.estado,
  custoUsd: t.contadores.custoUsd,
  turnos: t.contadores.turnos,
  tempoAtivoMs: t.contadores.tempoAtivoMs,
  ...(t.contrato ? { contrato: t.contrato } : {}),
  // o resto do andamento é do condutor; a tela conta as partes prontas do marco
  ...(t.andamento ? { andamento: { marco: t.andamento.marco, prontas: t.andamento.prontas } } : {}),
  // a tela mostra só o começo de cada resultado, e isto vai a cada item que termina
  ...(t.ultracode ? { ultracode: { ...t.ultracode, itens: t.ultracode.itens.map((i) => (i.resultado ? { ...i, resultado: clip(i.resultado, 300) } : i)) } } : {}),
  // sem isto o botão "Terminar mais simples" reaparece ao recarregar a tela
  ...(t.simplificar ? { simplificar: true } : {}),
});
export type ResumoDoTrabalho = ReturnType<typeof resumoDoTrabalho>;

/**
 * O que mostrar enquanto um turno chama ferramentas: a frase que o modelo escreveu ou, se ele só pensou, a primeira frase do
 * raciocínio (quando o provedor o devolve em texto). Vai só para a tela, nunca para o histórico.
 */
export function fraseDeAndamento(m: AssistantMessage): string {
  const umaLinha = (s: string) => s.replace(/\s+/g, " ").trim();
  const dito = umaLinha(m.content.map((p) => (p.type === "text" ? p.text : "")).join(""));
  if (dito) return clip(dito, 400);
  for (const p of m.content) {
    if (p.type !== "thinking" || p.redacted) continue;
    // resumo de raciocínio costuma abrir com um título em negrito, numa linha só dele
    const linhas = p.thinking.split(/\r?\n/).map((l) => l.trim());
    const l = linhas.find((x) => x && !/^(?:#.*|\*\*[^*]+\*\*:?)$/.test(x)) ?? linhas.find(Boolean);
    const frase = umaLinha((l ?? "").replace(/^[#>*\-\s]+|\*\*|`/g, ""));
    if (frase) return clip(/^.*?[.!?…](?=\s|$)/.exec(frase)?.[0] ?? frase, 200);
  }
  return "";
}

export function traduzirParada(motivo: string): string {
  if (motivo === "maxTurns") return "limite de turnos";
  if (motivo === "orçamento") return "limite de gasto";
  return motivo;
}
