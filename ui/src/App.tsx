import { useEffect, useReducer, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import type { AgentInfo, Tier } from "../../src/core/types";
import { initial, reducer, type State } from "./state";

interface Info {
  mode: "demo" | "live";
  workflow: string;
  steps: { id: string; type: "agent" | "approval"; label: string; tier?: Tier }[];
  tiers: Record<Tier, string>;
  stop: { maxIterations: number; maxUsd: number; maxSeconds: number; repeatWindow: number };
}

const TIER_LABEL: Record<Tier, string> = { heavy: "Pesado", medium: "Médio", light: "Leve" };
const STATUS_LABEL: Record<string, string> = {
  idle: "ocioso",
  running: "trabalhando",
  waiting: "aguardando você",
  done: "concluído",
  error: "erro",
};
const RUN_LABEL: Record<string, string> = {
  running: "em execução",
  waiting_approval: "aguardando aprovação",
  done: "concluída",
  stopped: "parada",
  rejected: "rejeitada",
  error: "erro",
};

const usd = (n: number) => `US$ ${n.toFixed(n < 0.001 ? 5 : n < 0.1 ? 4 : 3)}`;
const tok = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

async function post(path: string, body: unknown) {
  await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

function Md({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown>{text}</ReactMarkdown>
    </div>
  );
}

export function App() {
  const [state, dispatch] = useReducer(reducer, initial);
  const [info, setInfo] = useState<Info>();

  useEffect(() => {
    fetch("/api/info").then((r) => r.json()).then(setInfo).catch(() => {});
    const es = new EventSource("/events");
    es.onopen = () => dispatch({ type: "connected", value: true });
    es.onerror = () => dispatch({ type: "connected", value: false });
    es.onmessage = (m) => dispatch({ type: "event", event: JSON.parse(m.data) });
    return () => es.close();
  }, []);

  const running = state.run?.status === "running" || state.run?.status === "waiting_approval";
  const now = useNow(!!state.agents.some((a) => a.status === "running"));

  return (
    <div className="app">
      <Sidebar state={state} info={info} running={!!running} />
      <main className="center">
        <WorkflowStrip state={state} info={info} />
        <Chat state={state} running={!!running} />
      </main>
      <AgentsPanel state={state} dispatch={dispatch} now={now} />
    </div>
  );
}

function Sidebar({ state, info, running }: { state: State; info?: Info; running: boolean }) {
  const cmd = state.agents.find((a) => a.id === "commander");
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="logo">A</div>
        <div>
          <div className="brand-name">Armes</div>
          <div className="brand-sub">harness multimodelo</div>
        </div>
      </div>

      <div className="badges">
        <span className={`badge ${info?.mode === "live" ? "live" : "demo"}`}>
          {info?.mode === "live" ? "Modelos reais · OpenRouter" : "Modo demonstração"}
        </span>
        <span className={`dot ${state.connected ? "ok" : "off"}`} title={state.connected ? "conectado" : "desconectado"} />
      </div>

      <section>
        <h4>Commander</h4>
        <div className="card cmd">
          <div className="row">
            <span className={`dot ${cmd?.status ?? "idle"}`} />
            <strong>Orquestrador</strong>
          </div>
          <div className="muted small">{STATUS_LABEL[cmd?.status ?? "idle"]}</div>
          {cmd && (
            <div className="muted small mono">
              {tok(cmd.usage.input + cmd.usage.output)} tok · {usd(cmd.usage.costUsd)}
            </div>
          )}
        </div>
      </section>

      <section>
        <h4>Níveis de modelo</h4>
        {(["heavy", "medium", "light"] as Tier[]).map((t) => (
          <div className="tier-row" key={t}>
            <span className={`chip ${t}`}>{TIER_LABEL[t]}</span>
            <span className="mono small model">{info?.tiers[t] ?? "…"}</span>
          </div>
        ))}
      </section>

      <section>
        <h4>Execução atual</h4>
        {state.run ? (
          <div className="card stats">
            <div className="row between">
              <span className="muted">Status</span>
              <span className={`status ${state.run.status}`}>{RUN_LABEL[state.run.status]}</span>
            </div>
            <div className="row between">
              <span className="muted">Chamadas</span>
              <span className="mono">
                {state.run.iterations}
                {info ? ` / ${info.stop.maxIterations}` : ""}
              </span>
            </div>
            <div className="row between">
              <span className="muted">Custo</span>
              <span className="mono">
                {usd(state.run.totalUsd)}
                {info ? ` / ${info.stop.maxUsd.toFixed(2)}` : ""}
              </span>
            </div>
            {state.run.stopReason && <div className="stop-reason">Motivo: {state.run.stopReason}</div>}
          </div>
        ) : (
          <div className="muted small">Nenhuma execução ainda.</div>
        )}
      </section>

      <div className="spacer" />
      {running && (
        <button className="btn danger" onClick={() => post("/api/stop", {})}>
          Parar execução
        </button>
      )}
    </aside>
  );
}

function WorkflowStrip({ state, info }: { state: State; info?: Info }) {
  if (!info) return <div className="strip" />;
  const stateOf = (s: Info["steps"][number]) => {
    if (s.type === "approval") {
      const a = state.approval;
      if (!a) return "todo";
      return a.status === "pending" ? "waiting" : a.status === "rejected" ? "error" : "done";
    }
    const ags = state.agents.filter((x) => x.stepId === s.id);
    const last = ags[ags.length - 1];
    return last ? (last.status === "running" ? "running" : last.status === "error" ? "error" : "done") : "todo";
  };
  return (
    <div className="strip">
      <span className="strip-title">{info.workflow}</span>
      {info.steps.map((s, i) => (
        <div className="strip-item" key={s.id}>
          {i > 0 && <span className="arrow">→</span>}
          <span className={`pill ${stateOf(s)}`}>
            <span className={`dot ${stateOf(s)}`} />
            {s.label}
            {s.tier && <span className={`chip mini ${s.tier}`}>{TIER_LABEL[s.tier]}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

function Chat({ state, running }: { state: State; running: boolean }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [state.messages, state.approval]);

  const submit = () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    post("/api/message", { text: t });
  };

  return (
    <div className="chat">
      <div className="messages">
        {state.messages.length === 0 && (
          <div className="empty">
            <div className="empty-title">O que vamos construir?</div>
            <div className="muted">Descreva a tarefa. O Commander escolhe o modelo certo para cada etapa e pede sua aprovação antes de implementar.</div>
            <div className="examples">
              {["Criar uma CLI de lista de tarefas em TypeScript", "Adicionar rate limit à API de login", "Planejar a bancada de hardware com ESP32"].map((e) => (
                <button key={e} className="example" onClick={() => post("/api/message", { text: e })}>
                  {e}
                </button>
              ))}
            </div>
          </div>
        )}
        {state.messages.map((m) => (
          <div className={`msg ${m.role}`} key={m.id}>
            {m.role === "commander" && <div className="avatar">C</div>}
            <div className="bubble">
              {m.role === "commander" && <div className="who">Commander</div>}
              {m.role === "user" ? <div className="plain">{m.text}</div> : <Md text={m.text || "…"} />}
              {m.streaming && !m.text && <span className="cursor" />}
            </div>
          </div>
        ))}
        {state.approval?.status === "pending" && <ApprovalCard approval={state.approval} />}
        <div ref={end} />
      </div>

      <div className="composer">
        <textarea
          value={text}
          placeholder={running ? "Execução em andamento…" : "Descreva a tarefa para o Commander…"}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={2}
        />
        <button className="btn primary" onClick={submit} disabled={!text.trim() || running}>
          Enviar
        </button>
      </div>
    </div>
  );
}

function ApprovalCard({ approval }: { approval: NonNullable<State["approval"]> }) {
  const [fb, setFb] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <div className="approval">
      <div className="approval-head">
        <span className="dot waiting" /> <strong>{approval.message}</strong>
      </div>
      {approval.content && (
        <div className="approval-body">
          <Md text={approval.content} />
        </div>
      )}
      {open && (
        <input
          className="fb"
          autoFocus
          placeholder="O que ajustar no plano? (Enter para enviar)"
          value={fb}
          onChange={(e) => setFb(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && fb.trim() && post("/api/decision", { kind: "revise", feedback: fb })}
        />
      )}
      <div className="row gap">
        <button className="btn primary" onClick={() => post("/api/decision", { kind: "approve" })}>
          Aprovar e implementar
        </button>
        <button className="btn" onClick={() => (open && fb.trim() ? post("/api/decision", { kind: "revise", feedback: fb }) : setOpen(true))}>
          Pedir ajustes
        </button>
        <button className="btn ghost" onClick={() => post("/api/decision", { kind: "reject" })}>
          Rejeitar
        </button>
      </div>
    </div>
  );
}

function AgentsPanel({ state, dispatch, now }: { state: State; dispatch: (a: any) => void; now: number }) {
  const list = state.agents;
  const selected = list.find((a) => a.id === state.selectedAgent);
  const dur = (a: AgentInfo) => {
    if (!a.startedAt) return "";
    const s = ((a.endedAt ?? now) - a.startedAt) / 1000;
    return `${s.toFixed(1)}s`;
  };
  return (
    <aside className="agents">
      <div className="panel-head">
        <h3>Agentes</h3>
        {state.run && <span className="muted small mono">{usd(state.run.totalUsd)}</span>}
      </div>
      <div className="agent-list">
        {list.length === 0 && <div className="muted small pad">Os agentes aparecem aqui quando a execução começa.</div>}
        {list.map((a) => (
          <button
            key={a.id}
            className={`agent ${a.id === state.selectedAgent ? "sel" : ""} ${a.id === "commander" ? "disabled" : ""}`}
            onClick={() => a.id !== "commander" && dispatch({ type: "select", id: a.id })}
          >
            <div className="row between">
              <span className="row">
                <span className={`dot ${a.status}`} />
                <strong>{a.name}</strong>
              </span>
              <span className={`chip mini ${a.tier}`}>{TIER_LABEL[a.tier]}</span>
            </div>
            <div className="mono small muted ellipsis">{a.model}</div>
            <div className="row between small muted">
              <span>{STATUS_LABEL[a.status]}</span>
              <span className="mono">
                {a.usage.input + a.usage.output > 0 ? `${tok(a.usage.input + a.usage.output)} tok · ${usd(a.usage.costUsd)}` : dur(a)}
              </span>
            </div>
          </button>
        ))}
      </div>

      <div className="result">
        <div className="panel-head">
          <h3>Resultado</h3>
          {selected && <span className="muted small">{selected.name} · {dur(selected)}</span>}
        </div>
        <div className="result-body">
          {!selected && <div className="muted small pad">Selecione um agente para ver o que ele produziu.</div>}
          {selected?.error && <div className="error-box">{selected.error}</div>}
          {selected && (selected.output ? <Md text={selected.output} /> : !selected.error && <span className="cursor" />)}
        </div>
      </div>
    </aside>
  );
}
