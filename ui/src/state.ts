import type { AgentInfo, ArmesEvent, RunInfo } from "../../src/core/types";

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
  agents: AgentInfo[];
  run?: RunInfo;
  approval?: ApprovalState;
  selectedAgent?: string;
}

export const initial: State = { connected: false, messages: [], agents: [] };

export type Action = { type: "event"; event: ArmesEvent } | { type: "connected"; value: boolean } | { type: "select"; id: string };

export function reducer(s: State, a: Action): State {
  if (a.type === "connected") return { ...s, connected: a.value };
  if (a.type === "select") return { ...s, selectedAgent: a.id };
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
      return { ...s, agents: s.agents.map((x) => (x.id === e.id ? { ...x, output: (x.output ?? "") + e.text } : x)) };
    }
    case "run": {
      const fresh = !s.run || s.run.id !== e.run.id;
      return fresh ? { ...s, run: e.run, agents: [], approval: undefined, selectedAgent: undefined } : { ...s, run: e.run };
    }
    case "agent": {
      const known = s.agents.some((x) => x.id === e.agent.id);
      const agents = known ? s.agents.map((x) => (x.id === e.agent.id ? e.agent : x)) : [...s.agents, e.agent];
      const selectedAgent =
        e.agent.id !== "commander" && (!s.selectedAgent || (!known && e.agent.status === "running")) ? e.agent.id : s.selectedAgent;
      return { ...s, agents, selectedAgent };
    }
    case "approval":
      return { ...s, approval: { runId: e.runId, stepId: e.stepId, message: e.message, content: e.content, status: e.status } };
  }
}
