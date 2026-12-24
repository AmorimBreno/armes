import { randomUUID } from "node:crypto";
import type { ToolCall } from "@earendil-works/pi-ai";
import { summarizeArgs, toolOutcome, toolPath } from "../core/tool-events.js";
import { clip, type AgenteAtivo, type HostConversa } from "./tipos.js";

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

export function eventoFerramenta(h: HostConversa, c: ToolCall, status: "running" | undefined, out: string | undefined, ms: number | undefined, quem?: AgenteAtivo) {
  if (status === "running") return;
  const o = toolOutcome(c.name, out ?? "");
  const args = (c.arguments ?? {}) as Record<string, unknown>;
  const path = toolPath(c.name, args);
  const cmd = c.name === "bash" && typeof args.command === "string" ? clip(String(args.command).replace(/\s+/g, " ").trim(), 160) : undefined;
  const falha = o.status === "error" && out ? clip(out.trim().split(/\r?\n/).filter((l) => l.trim()).pop() ?? "", 200) : undefined;
  h.evento({
    type: "tool",
    ...(quem ? { bench: "conversa", agent: quem.id } : {}),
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

export function traduzirParada(motivo: string): string {
  if (motivo === "maxTurns") return "limite de turnos";
  if (motivo === "orçamento") return "limite de gasto";
  return motivo;
}
