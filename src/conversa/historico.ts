import type { AssistantMessage, Message } from "@earendil-works/pi-ai";
import { ehLembrete } from "./demo.js";
import { clip, textOfMsg } from "./tipos.js";

/** Corta o histórico: resultados antigos de ferramentas viram nota curta; rodadas antigas viram um resumo. */
export function podarHistorico(msgs: Message[], maxChars = 240_000): Message[] {
  const out = msgs.map((m) => ({ ...m })) as Message[];
  const tam = () => out.reduce((s, m) => s + JSON.stringify(m).length, 0);
  const recentes = 30;
  for (let i = 0; i < out.length - recentes; i++) {
    const m = out[i];
    if (m.role === "toolResult" && !/^\[resultado/.test(textOfMsg(m))) out[i] = { ...m, content: [{ type: "text", text: `[resultado de ${m.toolName} omitido do histórico]` }] };
  }
  if (tam() <= maxChars) return out;
  // rodadas: de uma fala da pessoa até antes da próxima
  const inicios = out.map((m, i) => (m.role === "user" && !ehLembrete(textOfMsg(m)) && !textOfMsg(m).startsWith("[Resumo") ? i : -1)).filter((i) => i >= 0);
  let corte = 0;
  const resumo: string[] = [];
  const tamDesde = (i: number) => out.slice(i).reduce((s, m) => s + JSON.stringify(m).length, 0);
  // um resumo anterior (do corte passado) entra no resumo novo
  if (textOfMsg(out[0] ?? ({ content: "" } as Message)).startsWith("[Resumo")) resumo.push(textOfMsg(out[0]).replace(/^\[Resumo[^\n]*\n/, ""));
  for (let k = 0; k < inicios.length - 1; k++) {
    const ini = inicios[k];
    const fim = inicios[k + 1];
    const pedido = textOfMsg(out[ini]);
    const ultimaResposta = [...out.slice(ini, fim)].reverse().find((m) => m.role === "assistant" && textOfMsg(m).trim());
    resumo.push(`- Pedido: ${clip(pedido.replace(/\s+/g, " "), 300)}${ultimaResposta ? `\n  Resposta: ${clip(textOfMsg(ultimaResposta).replace(/\s+/g, " "), 400)}` : ""}`);
    corte = fim;
    if (tamDesde(corte) <= maxChars * 0.8) break;
  }
  if (!corte) return out;
  const nota: Message = { role: "user", content: `[Resumo das mensagens anteriores, feito pelo Armes]\n${resumo.join("\n")}`, timestamp: Date.now() };
  const ok: Message = { role: "assistant", content: [{ type: "text", text: "Certo, sigo a partir daqui." }], api: "faux", provider: "armes", model: "resumo", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason: "stop", timestamp: Date.now() } as AssistantMessage;
  return [nota, ok, ...out.slice(corte)];
}
