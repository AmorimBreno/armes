import { randomUUID } from "node:crypto";
import type { Especialista } from "./especialistas.js";
import { TETOS } from "./niveis.js";
import { clip, type AgenteAtivo, type HostConversa, type Tarefa } from "./tipos.js";

/** Quem está trabalhando nesta conversa, a lista de tarefas do principal e os especialistas que falharam. */
export class Equipe {
  ativos = new Map<string, AgenteAtivo>();
  tarefas: Tarefa[] = [];
  private falhas = new Map<string, number>();
  readonly desligados = new Set<string>();

  constructor(
    private h: HostConversa,
    private ocupada: () => boolean,
  ) {}

  emitirEquipe() {
    const agentes = [...this.ativos.values()].map((a) => ({ id: a.id, role: a.papel, state: a.estado, task: `${a.nome}: ${clip(a.tarefa, 80)}`, nome: a.nome }));
    this.h.evento({ type: "equipe", ocupada: this.ocupada(), tarefas: this.tarefas.map((t) => ({ t: t.texto, done: t.estado === "feito", now: t.estado === "andamento" })), agentes });
  }

  atualizarTarefas(a: Record<string, unknown>): string {
    const itens = Array.isArray(a.itens) ? a.itens : [];
    const lista: Tarefa[] = [];
    for (const it of itens.slice(0, 20)) {
      if (!it || typeof it !== "object") continue;
      const t = String((it as Record<string, unknown>).texto ?? "").trim();
      const e = String((it as Record<string, unknown>).estado ?? "falta");
      if (t) lista.push({ texto: clip(t, 120), estado: e === "feito" || e === "andamento" ? e : "falta" });
    }
    if (!lista.length) return "erro: mande ao menos um item com texto e estado";
    this.tarefas = lista;
    this.emitirEquipe();
    return `ok: lista com ${lista.length} item(ns) na tela.`;
  }

  contarFalha(esp: Especialista) {
    const n = (this.falhas.get(esp.id) ?? 0) + 1;
    this.falhas.set(esp.id, n);
    if (n >= TETOS.falhasParaDesligar && !this.desligados.has(esp.id)) {
      this.desligados.add(esp.id);
      this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: `${esp.nome} falhou ${n} vezes nesta conversa e foi desligado até ela recomeçar. O chefe segue sem ele.` });
    }
  }
}
