import { matchWritePath } from "../agent/permissions.js";
import { classificarComando } from "../core/loop/comando.js";
import { verificarIntegridadeDiff } from "../core/loop/integridade.js";
import { tocouSeguranca } from "../core/loop/seguranca.js";
import { detectarSlopNoDiff } from "../core/loop/slop.js";
import type { Nucleo } from "./cartoes.js";
import type { HostConversa, MsgCtx } from "./tipos.js";

/** marca de "conferido sem foto" em MsgCtx.conferido */
const SEM_FOTO = "sem foto";

/** Só as partes do diff que estão nas áreas dadas (padrões de gravação). */
export function diffNasAreas(patch: string, areas: readonly string[]): string {
  if (!areas.length) return "";
  const blocos = patch.split(/(?=^diff --git )/m);
  return blocos
    .filter((b) => {
      const m = /^diff --git a\/(.+?) b\/(.+)$/m.exec(b);
      return m ? matchWritePath(m[2], areas) || matchWritePath(m[1], areas) : false;
    })
    .join("");
}

/**
 * Comando de bash que reconhecidamente só lê. Só importa sem a foto, quando não há diff para dizer o que mudou:
 * na dúvida, conta como gravação e as conferências rodam.
 */
export function bashSoLe(comando: string): boolean {
  const c = comando.replace(/\d?>\s*&\d|\d?>\s*\/dev\/null/g, "");
  if (/[>`]|\$\(|-delete\b|-exec|-fprint/.test(c)) return false;
  return c.split(/&&|\|\||[;|&\n]/).every((p) => !p.trim() || /^\s*(ls|dir|cat|head|tail|grep|rg|find|pwd|cd|wc|which|type|stat|file|du|tree|echo|sort|uniq|cut|true|git\s+(status|log|diff|show|ls-files|rev-parse|blame))(\s|$)/.test(p));
}

/** Lista do que não passou ou não foi conferido, para juntar à resposta. */
export const emAberto = (notas: string[]) => (notas.length ? `**Ficou em aberto:**\n${notas.map((n) => `- ${n}`).join("\n")}` : "");

/** Portões do diff (seção 3.6): segredo, integridade dos testes e slop duro. Devolve o motivo ou null. */
export function portoesDoDiff(patch: string): string | null {
  const seg = tocouSeguranca(patch);
  if (seg.bloqueia) return `Portão de segurança: segredo no que foi gravado (${seg.segredos.map((x) => x.arquivo).join(", ")}). Tire o segredo do arquivo e use uma variável de ambiente.`;
  const integ = verificarIntegridadeDiff(patch);
  if (integ.bloqueia) return `Portão de integridade dos testes: ${integ.duros.map((x) => x.mensagem).join("; ")}. Desfaça isso.`;
  const slop = detectarSlopNoDiff(patch).filter((a) => a.severidade === "duro");
  if (slop.length) return `Portão de qualidade: ${slop.slice(0, 5).map((a) => `${a.arquivo}:${a.linha} ${a.mensagem}`).join("; ")}. Corrija.`;
  return null;
}

/** O que o código confere sem chamar modelo, e as notas do que ficou em aberto. */
export class Conferencia {
  private h: HostConversa;

  constructor(private n: Nucleo) {
    this.h = n.h;
  }

  /**
   * Conferências sobre o que mudou desde a foto: portões do diff e testes do projeto. Não chama modelo. O que ficou em
   * aberto fica em `ctx.pendencias`, para o usuário saber mesmo quando nada volta ao agente.
   */
  async conferir(snapshot: string | undefined, ctx: MsgCtx, signal: AbortSignal, o: { semComandos?: boolean } = {}): Promise<{ patch?: string; portao?: string; testes?: string }> {
    ctx.pendencias = [];
    ctx.conferido = undefined;
    const patch = snapshot ? await this.h.diff(snapshot) : undefined;
    if (patch === undefined ? !ctx.escreveu : !patch.trim()) {
      ctx.conferido = patch ?? SEM_FOTO;
      return { patch };
    }
    if (patch === undefined) ctx.pendencias.push("Não conferido: sem a foto de antes, não deu para olhar o que mudou (segredo no código e testes adulterados).");
    const portao = patch ? portoesDoDiff(patch) : null;
    if (portao) ctx.pendencias.push(`Não concluído. ${portao}`);
    let testes: string | undefined;
    const querTestes = this.h.nivel() !== "economica" && this.h.comandosDeTeste().length > 0;
    if (querTestes && !o.semComandos && !signal.aborted) {
      const t = await this.rodarTestes(ctx, signal);
      if (t.falha) {
        testes = `Os testes do projeto falharam (\`${t.falha.comando}\`). Corrija a causa e confira de novo.\n\n${t.falha.saida.slice(-3000)}`;
        ctx.pendencias.push(`Testes falhando: \`${t.falha.comando}\`.`);
      }
      for (const c of t.naoRodaram) ctx.pendencias.push(`Testes não conferidos: \`${c}\` não rodou (sem aprovação, ou bloqueado pelo modo de permissão).`);
    }
    if (querTestes && (o.semComandos || signal.aborted)) ctx.pendencias.push("Testes não conferidos: você parou antes de terminarem.");
    // os testes podem gravar arquivos: o que vale como conferido é o estado depois deles
    if (!o.semComandos && !signal.aborted) ctx.conferido = (snapshot ? await this.h.diff(snapshot) : undefined) ?? patch ?? SEM_FOTO;
    return { patch, ...(portao ? { portao } : {}), ...(testes ? { testes } : {}) };
  }

  /**
   * O laço pode sair sem passar pelas conferências (teto, pergunta, erro, Parar): confere o que faltou e devolve o que
   * ficou em aberto. Parado pelo usuário, não roda comandos nem chama modelo.
   */
  async fecharConferencias(snapshot: string | undefined, ctx: MsgCtx, signal: AbortSignal, o: { parado?: boolean; perguntou?: boolean; antesDoFim?: boolean }): Promise<string[]> {
    const atual = snapshot ? await this.h.diff(snapshot) : undefined;
    if (ctx.conferido !== (atual ?? SEM_FOTO)) await this.conferir(snapshot, ctx, signal, { semComandos: !!o.parado });
    const notas = [...ctx.pendencias];
    const mudou = atual === undefined ? ctx.escreveu : !!atual.trim();
    if (this.h.nivel() !== "forte") return notas;
    if (ctx.ficouSemRevisao) notas.push("Não revisado: o que foi feito antes da pergunta ficou fora, porque a pasta mudou enquanto ela esperava.");
    if (!mudou) return notas;
    if (ctx.semRevisao) notas.push(`Não revisado: ${ctx.semRevisao}.`);
    else if (!ctx.houveRevisao)
      notas.push(o.perguntou ? "Ainda não revisado: a revisão vem quando o trabalho terminar, depois da sua resposta." : `Não revisado: ${signal.aborted ? "você parou antes" : "parei antes de chamar o Revisor"}.`);
    else if ((o.antesDoFim || signal.aborted) && !o.perguntou && !ctx.revisado) notas.push("O que mudou depois da revisão não foi revisado.");
    else if (ctx.revisaoParcial) notas.push("Revisão incompleta: o Revisor parou antes de terminar.");
    return notas;
  }

  private async rodarTestes(ctx: MsgCtx, signal: AbortSignal): Promise<{ falha?: { comando: string; saida: string }; naoRodaram: string[] }> {
    // quem chama vê `signal.aborted` e diz que os testes não foram conferidos
    const ws = this.n.workspace(signal, { nome: "Armes (conferência)" });
    const naoRodaram: string[] = [];
    for (const comando of this.h.comandosDeTeste()) {
      if (!ctx.recusados.has(comando)) {
        const saida = await ws.execAsync("bash", { command: comando, timeout_ms: 300_000 }, { signal });
        if (signal.aborted) break;
        const cls = classificarComando("bash", { command: comando }, saida, { forcarVerificacao: true });
        if (cls.resultado === "falhou" || cls.resultado === "tempo") return { falha: { comando, saida }, naoRodaram };
        if (cls.resultado !== "recusado") continue;
        ctx.recusados.add(comando);
      }
      naoRodaram.push(comando);
    }
    return { naoRodaram };
  }
}
