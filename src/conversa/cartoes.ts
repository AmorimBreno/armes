import { randomUUID } from "node:crypto";
import type { AskRequest } from "../agent/permissions.js";
import type { Workspace } from "../agent/tools.js";
import type { PapelBancada } from "../workbench/bancada.js";
import type { Equipe } from "./equipe.js";
import type { Especialista } from "./especialistas.js";
import type { CaixaDeFerramentas } from "./ferramentas.js";
import { clip, DEVOLVER, type AgenteAtivo, type HostConversa } from "./tipos.js";

/** O que as classes da conversa recebem para falar umas com as outras. Fica aqui, e não em `tipos.ts`, para ele não importar classes. */
export interface Nucleo {
  h: HostConversa;
  cartoes: Cartoes;
  equipe: Equipe;
  /** uma foto por vez */
  foto<T>(fn: () => Promise<T>): Promise<T>;
  workspace(signal: AbortSignal, quem: { nome: string; papel?: PapelBancada }, o?: OpcoesWorkspace): Workspace;
  caixa: CaixaDeFerramentas;
}

export interface OpcoesWorkspace {
  /** áreas de gravação; ausente = a pasta inteira */
  writePaths?: readonly string[];
  /** comando de rede ou de instalação no bash; ausente = "negar", que é o que a conferência usa */
  rede?: "negar" | "perguntar";
  /** comandos exatos que o usuário já liberou para a conferência: rodam sem cartão */
  liberados?: readonly string[];
}

/** Cartões abertos no chat (pergunta ou permissão) e quem espera pela resposta deles. */
export class Cartoes {
  readonly abertos = new Map<string, { resolver: (r: { escolha: string; texto: string }) => void; tipo: "permissao" | "especialista" | "principal"; q: string }>();

  constructor(
    private h: HostConversa,
    private equipe: Equipe,
    /** a resposta à pergunta do principal vira a próxima mensagem, que continua o trabalho do cartão */
    private enviar: (texto: string, extra: { continua: string }) => void,
  ) {}

  /** Resposta a um cartão aberto pela conversa. Devolve false se o cartão não é desta conversa. */
  responder(id: string, escolhas: string[], texto: string): boolean {
    const c = this.abertos.get(id);
    if (!c) return false;
    this.abertos.delete(id);
    const escolha = escolhas[0] ?? "";
    // só texto escrito: fecha como "Outra resposta" e guarda o que a pessoa escreveu (a tela mostra entre aspas)
    this.h.fecharCartao(id, escolha || (texto ? "Outra resposta" : "—"), undefined, texto || undefined);
    c.resolver({ escolha, texto });
    return true;
  }

  /** Responder este cartão começa uma execução nova, paga? (pergunta do chefe, ou cartão de uma execução que já acabou) */
  abreExecucao(id: string, tipo: string | undefined): boolean {
    const c = this.abertos.get(id);
    return c ? c.tipo === "principal" : tipo === "question";
  }

  /** Cartão de pergunta do principal: a resposta vira a próxima mensagem. */
  abrirPerguntaDoPrincipal(q: string, opts: string[], recomendada: string, porque: string): string {
    const id = `cq-${randomUUID()}`;
    this.abertos.set(id, {
      tipo: "principal",
      q,
      resolver: ({ escolha, texto }) => {
        const resp = [escolha, texto].filter(Boolean).join(". ");
        this.enviar(`Resposta à pergunta “${q}”: ${resp || "(sem resposta)"}`, { continua: id });
      },
    });
    this.h.mensagem({ id, from: "ai", t: porque ? `${q}\n\n_Recomendo “${recomendada}”: ${porque}_` : q, ask: { id, q, opts, recomendada, kind: "question", livre: true, texto: q } });
    return id;
  }

  pedirPermissao(r: AskRequest, sig: AbortSignal, quem: { nome: string; papel?: PapelBancada }, execSignal: AbortSignal): Promise<"allow" | "deny"> {
    const id = `perm-${r.id}`;
    const a = r.args as { path?: unknown; command?: unknown };
    const what = a.path ? `${r.tool} em ${String(a.path)}` : a.command ? `${r.tool}: ${clip(String(a.command), 120)}` : r.tool;
    return new Promise((ok) => {
      const fim = (v: "allow" | "deny", nota?: string) => {
        if (!this.abertos.delete(id)) return;
        this.h.fecharCartao(id, v === "allow" ? "Permitir" : "Negar", nota);
        ok(v);
      };
      this.abertos.set(id, { tipo: "permissao", q: what, resolver: ({ escolha }) => ok(escolha === "Permitir" ? "allow" : "deny") });
      this.h.mensagem({ id, from: "ai", t: `${quem.nome} pede permissão (${r.reason}).`, ...(quem.papel ? { quem: { nome: quem.nome, papel: quem.papel } } : {}), ask: { id, q: `Permitir ${what}?`, opts: ["Permitir", "Negar"], kind: "permission", texto: what } });
      sig.addEventListener("abort", () => fim("deny", "sem resposta a tempo: negado"), { once: true });
      execSignal.addEventListener("abort", () => fim("deny", "parado"), { once: true });
    });
  }

  /** Pergunta de um especialista em conversa direta: abre o cartão e espera a resposta (ou o "Devolver ao chefe"). */
  perguntaDireta(esp: Especialista, ativo: AgenteAtivo, a: Record<string, unknown>, sig?: AbortSignal): Promise<string> {
    const opts = Array.isArray(a.opcoes) ? a.opcoes.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 4) : [];
    if (typeof a.pergunta !== "string" || !a.pergunta.trim() || opts.length < 2) return Promise.resolve("erro: perguntar precisa de pergunta e de 2 a 4 opções");
    const q = a.pergunta.trim();
    const rec = typeof a.recomendada === "string" && opts.includes(a.recomendada) ? a.recomendada : opts[0];
    const id = `ce-${randomUUID()}`;
    ativo.estado = "waiting";
    this.equipe.emitirEquipe();
    const porque = typeof a.porque === "string" && a.porque.trim() ? `\n\n_Recomendo “${rec}”: ${a.porque.trim()}_` : "";
    return new Promise<string>((ok) => {
      const fim = (r: { escolha: string; texto: string }) => {
        ativo.estado = "working";
        this.equipe.emitirEquipe();
        if (r.escolha === DEVOLVER) ok("O usuário devolveu a conversa ao chefe. Chame entregar agora, com estado \"parcial\" e o que você tem.");
        else ok(`Resposta do usuário: ${[r.escolha, r.texto].filter(Boolean).join(". ") || "(vazia)"}`);
      };
      this.abertos.set(id, { tipo: "especialista", q, resolver: fim });
      this.h.mensagem({ id, from: "ai", t: `**${esp.nome}** está conversando com você.\n\n${q}${porque}`, quem: { nome: esp.nome, papel: esp.papel }, ask: { id, q, opts: [...opts, DEVOLVER], recomendada: rec, kind: "question", livre: true, texto: q } });
      sig?.addEventListener(
        "abort",
        () => {
          if (!this.abertos.delete(id)) return;
          this.h.fecharCartao(id, "parado");
          ok("Parado pelo usuário.");
        },
        { once: true },
      );
    });
  }
}
