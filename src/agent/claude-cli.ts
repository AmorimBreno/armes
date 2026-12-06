import * as fs from "node:fs";
import { spawn } from "node:child_process";
import type { AssistantMessage, Context, Message, Model, ToolCall } from "@earendil-works/pi-ai";
import type { Streamer } from "./live.js";

/**
 * Provedor do Armes que fala com modelos Claude pela CLI `claude -p` (sem ferramentas nativas).
 * Existe porque a nuvem não tem OPENROUTER_API_KEY nem ANTHROPIC_API_KEY, só a CLI autenticada.
 * Protocolo: as ferramentas do Armes são descritas no prompt de sistema e o modelo as chama com blocos
 * <tool_call>{"name":..,"arguments":{..}}</tool_call>. Ameaça à validade: isto NÃO é tool use nativo
 * (o modelo foi treinado para o nativo) e o cache fica a cargo do prefixo da CLI.
 */
const ALIAS: Record<string, string> = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5" };

const CALL_RE = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g;

export function renderTools(ctx: Context): string {
  const tools = (ctx.tools ?? []).map((t) => `- ${t.name}: ${t.description} Parâmetros (JSON Schema): ${JSON.stringify(t.parameters)}`).join("\n");
  return `\n\n# Ferramentas\nPara agir, responda com um ou mais blocos exatamente neste formato (JSON válido em uma única linha cada):\n<tool_call>{"name":"NOME","arguments":{...}}</tool_call>\nVocê pode escrever uma frase curta antes dos blocos. Depois de chamar ferramentas, PARE e espere os resultados (eles chegam como <tool_result>). Quando terminar a tarefa, responda só com texto, SEM nenhum bloco <tool_call>.\nFerramentas disponíveis:\n${tools}`;
}

export function renderBlocks(msgs: Message[]): string[] {
  const out: string[] = [];
  for (const m of msgs) {
    if (m.role === "user") out.push(`[usuário]\n${typeof m.content === "string" ? m.content : m.content.map((c) => (c.type === "text" ? c.text : "")).join("")}`);
    else if (m.role === "assistant") {
      out.push("[assistente]\n" + m.content.map((c) => (c.type === "text" ? c.text : c.type === "toolCall" ? `<tool_call>${JSON.stringify({ name: c.name, arguments: c.arguments })}</tool_call>` : "")).join("\n"));
    } else if (m.role === "toolResult") {
      out.push(`<tool_result name="${m.toolName}" id="${m.toolCallId}">\n${m.content.map((c) => (c.type === "text" ? c.text : "")).join("")}\n</tool_result>`);
    }
  }
  return out;
}
export const renderMessages = (msgs: Message[]): string => renderBlocks(msgs).join("\n\n");

export function parseReply(text: string): { text: string; calls: { name: string; arguments: Record<string, unknown> }[]; bad: number } {
  const calls: { name: string; arguments: Record<string, unknown> }[] = [];
  let bad = 0;
  for (const m of text.matchAll(CALL_RE)) {
    try { const j = JSON.parse(m[1]); if (typeof j.name === "string") calls.push({ name: j.name, arguments: j.arguments ?? {} }); else bad++; } catch { bad++; }
  }
  return { text: text.replace(CALL_RE, "").trim(), calls, bad };
}

export interface ClaudeCliOptions { bin?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number; extraArgs?: string[] }

export function claudeCliStreamer(o: ClaudeCliOptions = {}): Streamer {
  return {
    streamSimple(model: Model<any>, ctx: Context) {
      const run = new Promise<AssistantMessage>((resolve) => {
        const alias = ALIAS[model.id] ?? model.id;
        const args = ["-p", "--model", alias, "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--tools", "", "--system-prompt", (ctx.systemPrompt ?? "") + renderTools(ctx),
          "--no-session-persistence", "--disable-slash-commands", "--strict-mcp-config", "--setting-sources", "", ...(o.extraArgs ?? [])];
        const p = spawn(o.bin ?? "claude", args, { env: o.env ?? { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" }, stdio: ["pipe", "pipe", "pipe"] });
        let so = "", se = "";
        p.stdout.on("data", (d) => (so += d)); p.stderr.on("data", (d) => (se += d));
        const kill = setTimeout(() => p.kill("SIGKILL"), o.timeoutMs ?? 900000);
        const fail = (msg: string) => resolve(mk([], 0, 0, 0, 0, 0, "error", msg));
        const mk = (content: AssistantMessage["content"], input: number, output: number, cr: number, cw: number, cost: number, stop: AssistantMessage["stopReason"], err?: string): AssistantMessage => ({
          role: "assistant", content, api: "claude-cli" as never, provider: "claude-cli" as never, model: model.id, timestamp: Date.now(),
          usage: { input, output, cacheRead: cr, cacheWrite: cw, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: cost } } as never, stopReason: stop, ...(err ? { errorMessage: err } : {}),
        });
        p.on("close", () => {
          clearTimeout(kill);
          let j: any; for (const l of so.split("\n")) { if (l.includes('"total_cost_usd"')) { try { const x = JSON.parse(l); if (x.type === "result") j = x; } catch { /* ignora */ } } }
          if (!j) return fail(`saída inválida da CLI: ${(so || se).slice(-200)}`);
          if (j.is_error) return fail(String(j.result ?? "erro da CLI").slice(0, 200));
          const u = j.usage ?? {};
          if (process.env.ARMES_TRACE) process.stderr.write(`turn in=${u.input_tokens} out=${u.output_tokens} cr=${u.cache_read_input_tokens} cw=${u.cache_creation_input_tokens} promptChars=${JSON.stringify(ctx.messages).length}\n`);
          const r = parseReply(String(j.result ?? ""));
          if (process.env.ARMES_DUMP) { try { fs.appendFileSync(process.env.ARMES_DUMP, `\n=== RESPOSTA ===\n${j.result}\n`); } catch { /* ignora */ } }
          const content: AssistantMessage["content"] = [];
          if (r.text) content.push({ type: "text", text: r.text });
          r.calls.forEach((c, i) => content.push({ type: "toolCall", id: `cli_${Date.now()}_${i}`, name: c.name, arguments: c.arguments } as ToolCall));
          resolve(mk(content, u.input_tokens ?? 0, u.output_tokens ?? 0, u.cache_read_input_tokens ?? 0, u.cache_creation_input_tokens ?? 0, j.total_cost_usd ?? 0, r.calls.length ? "toolUse" : "stop"));
        });
        // um bloco de texto por mensagem: o cache da API só reaproveita prefixos que terminam em limite de bloco
        const content = renderBlocks(ctx.messages as Message[]).map((text) => ({ type: "text", text }));
        p.stdin.end(JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n");
      });
      return { async *[Symbol.asyncIterator]() { /* sem streaming parcial */ }, result: () => run } as never;
    },
  };
}
