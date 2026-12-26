import type { Tool } from "@earendil-works/pi-ai";
import type { ToolOutput } from "../agent/loop.js";
import type { PermissionMode } from "./types.js";

/** Ferramenta que o núcleo oferece ao agente além das de arquivo e comando. Devolve texto (`erro: …` = falha) ou texto e imagens. */
export interface ExtraTool {
  tool: Tool;
  run(args: Record<string, unknown>, ctx: ExtraToolCtx): Promise<string | ToolOutput>;
}

export interface ExtraToolCtx {
  signal?: AbortSignal;
  /** nome do agente que chamou */
  agent: string;
  permissionMode: PermissionMode;
  /** pede a permissão da pessoa quando a decisão é `ask`; `humano` = foi ela quem respondeu. `semCombinar`: não mexe na pasta, e por isso vale antes do contrato e do plano */
  autorizar(args: Record<string, unknown>, d: { action: "allow" | "ask" | "deny"; reason: string; semCombinar?: boolean }): Promise<{ ok: boolean; erro?: string; humano: boolean }>;
}
