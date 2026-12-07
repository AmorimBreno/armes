/**
 * Classe de uma falha, para quem precisa decidir entre repetir, parar tudo ou contar o resultado
 * (laço do agente e lote do benchmark). Ver docs/RESILIENCIA.md.
 */
import { isRetryableAssistantError, type AssistantMessage } from "@earendil-works/pi-ai";

export type FailureClass =
  | "infra" // rede, tempo esgotado, 408/409/429/5xx, stream cortado: repetir
  | "fatal_conta" // 401/402/403, saldo, cota ou chave: repetir não adianta, pare tudo
  | "tarefa" // limite de turnos ou de custo da execução: é resultado do agente e conta
  | "desconhecido"; // erro não reconhecido: não repete e também não conta como falha de tarefa

const TAREFA = /error_max_budget|error_max_turns|max_budget_usd|reached maximum (budget|number of turns)/i;
const CONTA =
  /insufficient.?(credits|quota|funds|balance)|requires more credits|credit balance is too low|quota exceeded|out of budget|billing|usage limit reached|monthly usage limit|key limit exceeded|no api key|invalid.{0,10}api.?key|unauthori[sz]ed|authentication_error|OPENROUTER_(API_)?KEY ausente/i;

export function classifyFailure(message: string, status?: number | null): FailureClass {
  const m = (message ?? "").trim();
  if (TAREFA.test(m)) return "tarefa";
  const lead = /^(?:API Error:\s*|Error:\s*)?(\d{3})\b/i.exec(m) ?? /\b(?:status(?: code)?|HTTP)\s*:?\s*(\d{3})\b/i.exec(m);
  const s = status ?? (lead ? Number(lead[1]) : undefined);
  if (s === 401 || s === 402 || s === 403 || CONTA.test(m)) return "fatal_conta";
  if (s !== undefined && (s === 408 || s === 409 || s === 429 || s >= 500)) return "infra";
  if (isRetryableAssistantError({ stopReason: "error", errorMessage: m } as AssistantMessage)) return "infra";
  return "desconhecido";
}
