import type { Nucleo } from "./cartoes.js";
import { pedeRevisao } from "./conferencia.js";
import type { Delegacao } from "./delegacao.js";
import { clip, type HostConversa, type MsgCtx } from "./tipos.js";

/** Revisão por modelo: o Revisor que o app chama sozinho no fim da mensagem, nos níveis que têm revisão. */
export class Revisao {
  private h: HostConversa;

  constructor(
    private n: Nucleo,
    private delegacao: Delegacao,
  ) {
    this.h = n.h;
  }

  /** Devolve o texto que volta ao principal, ou null quando não há o que revisar ou a revisão não aconteceu (`ctx.semRevisao` diz por quê). */
  async revisarMudanca(patch: string | undefined, ctx: MsgCtx, signal: AbortSignal): Promise<string | null> {
    // sem a foto não há diff para listar os arquivos, mas a revisão obrigatória continua valendo se algo foi gravado
    const mudou = patch === undefined ? ctx.escreveu : !!patch.trim();
    if (!pedeRevisao(ctx) || !mudou || ctx.revisado || ctx.devolucoes.get("revisor")) return null;
    const revisores = this.h.especialistas().filter((e) => e.id === "revisor-codigo" && !this.n.equipe.desligados.has(e.id));
    if (!revisores.length) {
      ctx.semRevisao = this.n.equipe.desligados.has("revisor-codigo") ? "o Revisor está desligado nesta conversa porque falhou" : "não há Revisor instalado";
      return null;
    }
    ctx.devolucoes.set("revisor", 1);
    const arquivos = [...new Set([...(patch ?? "").matchAll(/^diff --git a\/.+? b\/(.+)$/gm)].map((x) => x[1]))].slice(0, 30);
    const pedido = { agente: "revisor-codigo", tarefa: "Revise as mudanças feitas para este pedido do usuário e aponte só defeitos reais.", contexto: `Pedido do usuário: ${clip(ctx.pedido, 1500)}`, arquivos, pronto_quando: "lista de defeitos com arquivo e linha, ou 'nenhum defeito'" };
    const r1 = this.delegacao.executar(pedido, ctx, signal, { automatico: true });
    const r2 = this.h.conselho() ? this.delegacao.executar(pedido, ctx, signal, { automatico: true, reserva: true }) : undefined;
    const [a, b] = await Promise.all([r1, r2]);
    if (signal.aborted) return null;
    if (![a, b].some((x) => x && x.estado !== "falhou")) {
      ctx.semRevisao = "o Revisor não conseguiu terminar";
      return null;
    }
    const texto = b ? `Revisão em conselho (nível Forte): dois revisores de modelos diferentes olharam a mesma mudança, sem ver um ao outro.\n\nRevisor 1:\n${a.texto}\n\nRevisor 2:\n${b.texto}\n\nJunte o que os dois acharam e marque o que só um viu.` : `Revisão do nível Forte:\n${a.texto}`;
    return `[Armes] ${texto}\n\nCorrija o que for defeito real, ou explique ao usuário por que não é. Depois responda ao usuário.`;
  }
}
