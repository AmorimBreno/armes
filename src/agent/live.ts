import { type AssistantMessage, type Context, type Message, type Model, type Tool } from "@earendil-works/pi-ai";
import { Workspace } from "./tools.js";
import { dynamicBlock } from "./prefix.js";
import { est } from "./tokens.js";

/**
 * Agente de verdade (loop gather-act-verify) sobre o pi-ai: ferramentas reais, camadas de contexto reais e
 * uso de tokens/custo informado pelo PROVEDOR. Usado por bench/run-live.ts com OPENROUTER_API_KEY.
 * Sem chave, o mesmo código roda contra o provedor falso do pi-ai (teste do loop, sem números de modelo).
 */
export interface LiveOptions {
  system: string;
  task: string;
  maxTurns: number;
  maxUsd: number;
  repeatWindow: number;
  /** trunca saídas de bash maiores que isto (caracteres); 0 = desliga */
  truncateChars: number;
  /** poda resultados de ferramentas mais velhos que N turnos quando o contexto passa de pruneAboveTokens; 0 = desliga */
  pruneKeep: number;
  pruneAboveTokens: number;
  /** coloca o bloco dinâmico no fim (estável para cache) em vez de no início do sistema */
  stablePrefix: boolean;
  reasoning?: "minimal" | "low" | "medium" | "high";
}

export const TOOLS: Tool[] = [
  { name: "read_file", description: "Lê um arquivo de texto.", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "write_file", description: "Grava (cria ou sobrescreve) um arquivo.", parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] } },
  { name: "edit_file", description: "Substitui um trecho único de um arquivo.", parameters: { type: "object", properties: { path: { type: "string" }, old: { type: "string" }, new: { type: "string" } }, required: ["path", "old", "new"] } },
  { name: "list_dir", description: "Lista um diretório.", parameters: { type: "object", properties: { path: { type: "string" } } } },
  { name: "bash", description: "Executa um comando no espaço de trabalho.", parameters: { type: "object", properties: { command: { type: "string" } }, required: ["command"] } },
];

export interface LiveResult {
  turns: number; toolCalls: number; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number;
  stopReason: string; wallMs: number; prunedResults: number; truncatedResults: number;
}

export interface Streamer {
  streamSimple(model: Model<any>, ctx: Context, opts?: Record<string, unknown>): AsyncIterable<unknown> & { result(): Promise<AssistantMessage> };
}

export async function runLive(models: Streamer, model: Model<any>, ws: Workspace, o: LiveOptions): Promise<LiveResult> {
  const msgs: Message[] = [{ role: "user", content: `Tarefa: ${o.task}`, timestamp: Date.now() }];
  const r: LiveResult = { turns: 0, toolCalls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0, stopReason: "", wallMs: 0, prunedResults: 0, truncatedResults: 0 };
  const recent: string[] = [];
  const t0 = Date.now();
  const age = new Map<number, number>();
  for (let turn = 0; ; turn++) {
    if (turn >= o.maxTurns) { r.stopReason = "maxTurns"; break; }
    if (r.costUsd >= o.maxUsd) { r.stopReason = "orçamento"; break; }
    // montagem do pedido: prefixo estável (sistema + ferramentas + histórico), bloco dinâmico no fim
    const dyn = dynamicBlock(turn);
    // Causa raiz do cacheRead=0 (9 execuções reais: cacheWrite alto, cacheRead 0 em todas): o pi-ai põe o
    // breakpoint de cache na ÚLTIMA mensagem. Com o bloco dinâmico como mensagem avulsa só neste pedido, o
    // breakpoint caía num trecho que nunca se repete (só custava escrita). Agora o bloco entra no histórico de
    // forma permanente: o pedido N+1 começa com os mesmos bytes do pedido N e o breakpoint é reaproveitado.
    if (o.stablePrefix) msgs.push({ role: "user", content: dyn, timestamp: Date.now() });
    const ctx: Context = o.stablePrefix
      ? { systemPrompt: o.system, tools: TOOLS, messages: msgs }
      : { systemPrompt: `${dyn}\n${o.system}`, tools: TOOLS, messages: msgs };
    const stream = models.streamSimple(model, ctx, { reasoning: o.reasoning, cacheRetention: "short" });
    for await (const _ of stream) void _;
    const a = await stream.result();
    if (a.stopReason === "error") throw new Error(a.errorMessage ?? "erro do provedor");
    r.turns++; r.input += a.usage.input; r.output += a.usage.output; r.cacheRead += a.usage.cacheRead; r.cacheWrite += a.usage.cacheWrite; r.costUsd += a.usage.cost.total;
    msgs.push(a);
    const calls = a.content.filter((c) => c.type === "toolCall");
    if (!calls.length) { r.stopReason = "concluiu"; break; }
    let failedSig = "";
    for (const c of calls) {
      r.toolCalls++;
      let out = ws.exec(c.name, c.arguments as Record<string, unknown>);
      if (c.name === "bash") failedSig = /\[exit [1-9]/.test(out) ? out.slice(-300).replace(/\d+\.\d+/g, "N") : "";
      if (o.truncateChars && c.name === "bash" && out.length > o.truncateChars) {
        const k = Math.floor(o.truncateChars * 0.45);
        out = `${out.slice(0, k)}\n... [${out.length - 2 * k} caracteres omitidos] ...\n${out.slice(-k)}`;
        r.truncatedResults++;
      }
      msgs.push({ role: "toolResult", toolCallId: c.id, toolName: c.name, content: [{ type: "text", text: out }], isError: false, timestamp: Date.now() });
      age.set(msgs.length - 1, turn);
    }
    if (o.pruneKeep) {
      const tokens = msgs.reduce((s, m) => s + est(JSON.stringify(m)), 0);
      if (tokens > o.pruneAboveTokens) {
        msgs.forEach((m, i) => {
          if (m.role === "toolResult" && turn - (age.get(i) ?? turn) >= o.pruneKeep && !/^\[resultado/.test((m.content[0] as { text: string }).text) && !/TASK|README|SPEC/i.test(m.toolName === "read_file" ? "" : "")) {
            m.content = [{ type: "text", text: `[resultado de ${m.toolName} omitido; reexecute se precisar]` }];
            r.prunedResults++;
          }
        });
      }
    }
    if (failedSig) {
      recent.push(failedSig);
      const w = recent.slice(-o.repeatWindow);
      if (w.length === o.repeatWindow && new Set(w).size === 1) { r.stopReason = "sem progresso (mesma falha repetida)"; break; }
    } else if (calls.some((c) => c.name === "bash")) recent.length = 0;
  }
  r.wallMs = Date.now() - t0;
  return r;
}
