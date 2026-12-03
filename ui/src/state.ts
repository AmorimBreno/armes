import type { AgentInfo, ArmesEvent, RunInfo, Usage } from "../../src/core/types";

export interface ChatMessage {
  id: string;
  role: "user" | "commander" | "system";
  text: string;
  streaming?: boolean;
}

export interface ApprovalState {
  runId: string;
  stepId: string;
  message: string;
  content?: string;
  status: "pending" | "approved" | "revised" | "rejected";
}

export interface State {
  connected: boolean;
  messages: ChatMessage[];
  /** Todas as execuções (histórico), da mais antiga para a mais nova. A última é a atual. */
  runs: RunInfo[];
  agentsByRun: Record<string, AgentInfo[]>;
  approvals: Record<string, ApprovalState>;
  /** Quando a tela recebeu o último evento de cada execução (para o relógio de tempo ativo). */
  seenAt: Record<string, number>;
  /** Execução que o usuário abriu no histórico (undefined = a atual). */
  viewRunId?: string;
  selectedAgent?: string;
  chat?: { usage: Usage; model: string };
}

export const initial: State = { connected: false, messages: [], runs: [], agentsByRun: {}, approvals: {}, seenAt: {} };

export type Action =
  | { type: "event"; event: ArmesEvent }
  | { type: "connected"; value: boolean }
  | { type: "select"; id: string }
  | { type: "view"; runId?: string };

export const currentRun = (s: State) => s.runs[s.runs.length - 1];
export const viewedRun = (s: State) => s.runs.find((r) => r.id === s.viewRunId) ?? currentRun(s);
export const isLive = (r?: RunInfo) => r?.status === "running" || r?.status === "waiting_approval";

export function reducer(s: State, a: Action): State {
  if (a.type === "connected") return { ...s, connected: a.value };
  if (a.type === "select") return { ...s, selectedAgent: a.id };
  if (a.type === "view") return { ...s, viewRunId: a.runId, selectedAgent: undefined };
  const e = a.event;
  switch (e.type) {
    case "message": {
      const i = s.messages.findIndex((m) => m.id === e.id);
      const msg: ChatMessage = { id: e.id, role: e.role, text: e.text, streaming: e.streaming };
      const messages = i >= 0 ? s.messages.map((m, j) => (j === i ? msg : m)) : [...s.messages, msg];
      return { ...s, messages };
    }
    case "delta": {
      if (e.target === "message")
        return { ...s, messages: s.messages.map((m) => (m.id === e.id ? { ...m, text: m.text + e.text } : m)) };
      const cur = currentRun(s);
      if (!cur) return s;
      const agents = (s.agentsByRun[cur.id] ?? []).map((x) => (x.id === e.id ? { ...x, output: (x.output ?? "") + e.text } : x));
      return { ...s, agentsByRun: { ...s.agentsByRun, [cur.id]: agents } };
    }
    case "run": {
      const known = s.runs.some((r) => r.id === e.run.id);
      const runs = known ? s.runs.map((r) => (r.id === e.run.id ? e.run : r)) : [...s.runs, e.run];
      const seenAt = { ...s.seenAt, [e.run.id]: Date.now() };
      // uma execução nova passa a ser a exibida
      return known ? { ...s, runs, seenAt } : { ...s, runs, seenAt, viewRunId: undefined, selectedAgent: undefined };
    }
    case "agent": {
      const list = s.agentsByRun[e.agent.runId] ?? [];
      const known = list.some((x) => x.id === e.agent.id);
      const agents = known ? list.map((x) => (x.id === e.agent.id ? e.agent : x)) : [...list, e.agent];
      const showing = viewedRun(s)?.id === e.agent.runId;
      const selectedAgent =
        showing && e.agent.id !== "commander" && (!s.selectedAgent || (!known && e.agent.status === "running"))
          ? e.agent.id
          : s.selectedAgent;
      return { ...s, agentsByRun: { ...s.agentsByRun, [e.agent.runId]: agents }, selectedAgent };
    }
    case "approval":
      return { ...s, approvals: { ...s.approvals, [e.runId]: { runId: e.runId, stepId: e.stepId, message: e.message, content: e.content, status: e.status } } };
    case "chat":
      return { ...s, chat: { usage: e.usage, model: e.model } };
    case "conversation":
      return { ...s, messages: [], viewRunId: undefined, selectedAgent: undefined };
    case "node":
      return s; // ciclo de vida dos nós do grafo (T9): a tela de grafo da fase C vai usar
  }
}
