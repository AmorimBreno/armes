import type { Tool, ToolCall } from "@earendil-works/pi-ai";
import type { ToolOutput } from "../agent/loop.js";
import { policyForMode } from "../agent/permissions.js";
import { profileTools } from "../agent/profile.js";
import { Workspace } from "../agent/tools.js";
import type { ExtraTool } from "../core/session.js";
import type { ToolName } from "../core/types.js";
import type { PapelBancada } from "../workbench/bancada.js";
import type { Cartoes, OpcoesWorkspace } from "./cartoes.js";
import { bashSoLe } from "./conferencia.js";
import type { Especialista } from "./especialistas.js";
import type { ConjuntoDeFerramentas, FeitoPeloAgente, FerramentaDaConversa, HostConversa, MsgCtx } from "./tipos.js";

export const TOOL_PERGUNTAR: Tool = {
  name: "perguntar",
  description:
    "Faz UMA pergunta ao usuário, com 2 a 4 opções curtas e a que você recomenda. Use só para o que só o usuário decide e que muda o resultado. O usuário também pode responder com texto livre.",
  parameters: {
    type: "object",
    properties: {
      pergunta: { type: "string" },
      opcoes: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 4 },
      recomendada: { type: "string", description: "uma das opções" },
      porque: { type: "string", description: "por que você recomenda essa (uma frase)" },
    },
    required: ["pergunta", "opcoes", "recomendada"],
  } as never,
};

export const TOOL_TAREFAS: Tool = {
  name: "tarefas",
  description:
    "Mostra ao usuário a sua lista de tarefas deste pedido (substitui a lista inteira). Use quando o pedido tiver 3 passos ou mais; atualize ao começar e ao terminar cada passo. Estados: falta, andamento, feito.",
  parameters: {
    type: "object",
    properties: { itens: { type: "array", items: { type: "object", properties: { texto: { type: "string" }, estado: { type: "string", enum: ["falta", "andamento", "feito"] } }, required: ["texto", "estado"] } } },
    required: ["itens"],
  } as never,
};

export const TOOL_SKILL = (indice: { name: string; description: string }[]): Tool => ({
  name: "usar_skill",
  description: `Carrega o texto completo de uma skill (guia de como fazer algo bem). Carregue só a que serve para o passo atual.\nSkills:\n${indice.map((s) => `- ${s.name}: ${s.description}`).join("\n")}`,
  parameters: { type: "object", properties: { nome: { type: "string", enum: indice.map((s) => s.name) } }, required: ["nome"] } as never,
});

/** Acesso de um agente à pasta do projeto: política do modo de permissão, áreas de gravação e cartão quando precisa perguntar. */
export function workspace(h: HostConversa, cartoes: Cartoes, signal: AbortSignal, quem: { nome: string; papel?: PapelBancada }, o: OpcoesWorkspace = {}) {
  return new Workspace(h.dir(), {
    policy: { ...policyForMode(h.modoPermissao()), ...(o.writePaths ? { writePaths: [...o.writePaths] } : {}) },
    ...(h.audit ? { audit: h.audit } : {}),
    ...(h.askTimeoutMs !== undefined ? { askTimeoutMs: h.askTimeoutMs } : {}),
    onAsk: (r, sig) => (r.tool === "bash" && o.liberados?.includes(String((r.args as { command?: unknown }).command ?? "")) ? Promise.resolve("allow" as const) : cartoes.pedirPermissao(r, sig, quem, signal)),
  });
}

/** o Chefe grava em qualquer lugar da pasta; as ferramentas de um especialista vêm do arquivo dele */
const PASTA_DO_CHEFE: ToolName[] = ["read_file", "write_file", "edit_file", "list_dir", "bash"];

export const nadaFeito = (): FeitoPeloAgente => ({ rodados: [], lidos: [], capturas: [], rodadosAntesDaUltimaGravacao: 0 });

/** Ferramentas de um agente: monta a lista e executa todas, também as próprias de quem chama. Uma por conversa. */
export class CaixaDeFerramentas {
  constructor(private h: HostConversa) {}

  /**
   * `proprias`: as que quem chama executa (perguntar, tarefas, delegar, entregar…); a caixa acrescenta as demais. A ordem
   * faz parte do começo do pedido (cache): pasta, próprias, MCP; no Chefe, `usar_skill` vem logo antes de `delegar`.
   */
  async montar(o: { quem: string; esp?: Especialista; ctx: MsgCtx; ws: Workspace; signal: AbortSignal; modelo: string; proprias: FerramentaDaConversa[] }): Promise<ConjuntoDeFerramentas> {
    const nomes = o.esp ? (o.esp.ferramentas as ToolName[]) : PASTA_DO_CHEFE;
    const mcp = o.esp ? (o.esp.mcp.length ? this.h.mcp(o.esp.mcp) : []) : this.h.mcp();
    const proprias = [...o.proprias];
    const skills = o.esp ? [] : this.h.skills().indice();
    if (skills.length) {
      const i = proprias.findIndex((p) => p.tool.name === "delegar");
      proprias.splice(i < 0 ? proprias.length : i, 0, {
        tool: TOOL_SKILL(skills),
        run: async (a) => {
          try {
            return this.h.skills().carregar(String(a.nome ?? ""));
          } catch (e) {
            return `erro: ${(e as Error).message}`;
          }
        },
      });
    }
    const feito = nadaFeito();
    const tools: Tool[] = [...profileTools(nomes, { richTools: true, parity: true }), ...proprias.map((p) => p.tool), ...mcp.map((x) => x.tool)];
    const exec: ConjuntoDeFerramentas["exec"] = async (c, sig) => {
      const args = (c.arguments ?? {}) as Record<string, unknown>;
      const propria = proprias.find((p) => p.tool.name === c.name);
      if (propria) return propria.run(args, { dir: this.h.dir(), ws: o.ws, ...(sig ? { signal: sig } : {}), quem: o.quem, modo: this.h.modoPermissao(), dominios: o.ctx.dominios ?? new Set(), veImagem: this.h.veImagem?.(o.modelo) ?? true });
      const x = mcp.find((e) => e.tool.name === c.name);
      if (x) return this.rodarExtra(x, c, o.ws, o.quem, sig);
      if (!nomes.includes(c.name as ToolName)) return undefined;
      const out = await o.ws.execAsync(c.name, args, { signal: sig });
      const gravou = c.name === "write_file" || c.name === "edit_file";
      if (c.name === "bash") feito.rodados.push({ comando: String(args.command ?? ""), saida: out, ok: !/^erro: (bloqueado|requer aprovação)/.test(out) && !/\[interrompido\]/.test(out) });
      else if (gravou && /^ok/.test(out)) feito.rodadosAntesDaUltimaGravacao = feito.rodados.length;
      // o que o especialista gravou, quem anota no trabalho é a delegação, quando ele entrega
      if (!o.esp && (gravou || c.name === "bash") && !/^erro/.test(out)) {
        if (gravou || !bashSoLe(String(args.command ?? ""))) o.ctx.escreveu = true;
        o.ctx.revisado = false;
      }
      return out;
    };
    return { tools, exec, feito };
  }

  /** processos em segundo plano desta conversa; ainda não há nenhum */
  processos(): { id: string; comando: string }[] {
    return [];
  }

  /** encerra o que ficou aberto (processos, servidores MCP) e espera sair */
  async fechar(): Promise<void> {}

  private async rodarExtra(x: ExtraTool, c: ToolCall, ws: Workspace, quem: string, sig?: AbortSignal): Promise<string | ToolOutput> {
    try {
      return await x.run((c.arguments ?? {}) as Record<string, unknown>, {
        ...(sig ? { signal: sig } : {}),
        agent: quem,
        permissionMode: this.h.modoPermissao(),
        autorizar: async (a, d) => {
          const r = await ws.autorizar(c.name, a, d, sig);
          return { ok: r.ok, humano: r.by === "human", ...(r.erro ? { erro: r.erro } : {}) };
        },
      });
    } catch (e) {
      return `erro: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
}
