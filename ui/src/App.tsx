import { useEffect, useReducer, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import type { AgentInfo, RunInfo, Tier, Usage } from "../../src/core/types";
import { currentRun, initial, isLive, reducer, viewedRun, type State } from "./state";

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
  stopped: "interrompido",
};
const RUN_LABEL: Record<string, string> = {
  running: "em execução",
  waiting_approval: "aguardando aprovação",
  done: "concluída",
  stopped: "parada por limite",
  interrupted: "interrompida",
  rejected: "rejeitada",
  error: "erro",
};

const usd = (n: number, est?: boolean) => `${est ? "~" : ""}US$ ${n.toFixed(n < 0.001 ? 5 : n < 0.1 ? 4 : 3)}`;
const tok = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const secs = (ms: number) => `${Math.round(ms / 1000)}s`;

/** Envia um comando. Devolve false se o núcleo recusou (ex.: 409, nada aguardando). */
async function post(path: string, body: unknown): Promise<boolean> {
  try {
    const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return r.ok;
  } catch {
    return false;
  }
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

  const cur = currentRun(state);
  const running = isLive(cur);
  const streaming = state.messages.some((m) => m.streaming);
  const working = running || streaming;
  const now = useNow(cur?.status === "running" || streaming);

  return (
    <div className="app">
      <Sidebar state={state} info={info} working={working} dispatch={dispatch} now={now} />
      <main className="center">
        <WorkflowStrip state={state} info={info} />
        <Chat state={state} working={working} />
      </main>
      <AgentsPanel state={state} dispatch={dispatch} now={now} />
    </div>
  );
}

function ChatCost({ usage }: { usage?: Usage }) {
  if (!usage || usage.input + usage.output === 0) return null;
  return (
    <div className="muted small mono">
      conversa: {tok(usage.input + usage.output)} tok · {usd(usage.costUsd, usage.estimated)}
    </div>
  );
}

function Sidebar({ state, info, working, dispatch, now }: { state: State; info?: Info; working: boolean; dispatch: (a: any) => void; now: number }) {
  const cur = currentRun(state);
  const run = viewedRun(state);
  const cmd = cur && (state.agentsByRun[cur.id] ?? []).find((a) => a.id === "commander");
  const activeMs = run ? run.activeMs + (run.status === "running" ? Math.max(0, now - (state.seenAt[run.id] ?? now)) : 0) : 0;
  const history = [...state.runs].reverse();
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

      <button className="btn" disabled={working || state.messages.length === 0} onClick={() => post("/api/new", {})} title="Limpa o chat; o histórico das execuções continua abaixo">
        + Nova conversa
      </button>

      <section>
        <h4>Commander</h4>
        <div className="card cmd">
          <div className="row">
            <span className={`dot ${working ? "running" : cmd?.status === "waiting" ? "waiting" : "idle"}`} />
            <strong>Orquestrador</strong>
          </div>
          <div className="muted small">{working ? (cmd?.status === "waiting" ? "aguardando você" : "trabalhando") : "pronto para conversar"}</div>
          <ChatCost usage={state.chat?.usage} />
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
        <h4>{run && run.id !== cur?.id ? "Execução (histórico)" : "Execução atual"}</h4>
        {run ? (
          <div className="card stats">
            <div className="row between">
              <span className="muted">Status</span>
              <span className={`status ${run.status}`}>{RUN_LABEL[run.status]}</span>
            </div>
            <div className="row between">
              <span className="muted">Chamadas</span>
              <span className="mono">
                {run.iterations}
                {info ? ` / ${info.stop.maxIterations}` : ""}
              </span>
            </div>
            <div className="row between">
              <span className="muted">Custo</span>
              <span className="mono">
                {usd(run.totalUsd, run.costEstimated)}
                {info ? ` / ${info.stop.maxUsd.toFixed(2)}` : ""}
              </span>
            </div>
            <div className="row between" title="Só conta enquanto os agentes trabalham; a espera pela sua aprovação não entra">
              <span className="muted">Tempo ativo</span>
              <span className="mono">
                {secs(activeMs)}
                {info ? ` / ${info.stop.maxSeconds}s` : ""}
              </span>
            </div>
            {run.status === "waiting_approval" && <div className="muted small">Relógio pausado enquanto você decide.</div>}
            {run.stopReason && <div className="stop-reason">Motivo: {run.stopReason}</div>}
            {run.costEstimated && <div className="muted small">~ custo estimado (chamada interrompida)</div>}
          </div>
        ) : (
          <div className="muted small">Nenhuma execução ainda.</div>
        )}
      </section>

      {history.length > 0 && (
        <section>
          <h4>Histórico</h4>
          <div className="history">
            {history.map((r) => (
              <button
                key={r.id}
                className={`hist ${r.id === run?.id ? "sel" : ""}`}
                onClick={() => dispatch({ type: "view", runId: r.id === cur?.id ? undefined : r.id })}
                title={r.task}
              >
                <span className="ellipsis">{r.task}</span>
                <span className="row between small muted">
                  <span className={`status ${r.status}`}>{RUN_LABEL[r.status]}</span>
                  <span className="mono">{usd(r.totalUsd, r.costEstimated)}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

    </aside>
  );
}

function WorkflowStrip({ state, info }: { state: State; info?: Info }) {
  if (!info) return <div className="strip" />;
  const run = viewedRun(state);
  const stateOf = (s: Info["steps"][number]) => {
    if (!run) return "todo";
    if (s.type === "approval") {
      const a = state.approvals[run.id];
      if (!a) return "todo";
      if (a.status === "pending") return run.status === "waiting_approval" ? "waiting" : "stopped";
      return a.status === "rejected" ? "error" : "done";
    }
    const ags = (state.agentsByRun[run.id] ?? []).filter((x) => x.stepId === s.id);
    const last = ags[ags.length - 1];
    return last ? (last.status === "running" ? "running" : last.status === "error" ? "error" : last.status === "stopped" ? "stopped" : "done") : "todo";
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

function Chat({ state, working }: { state: State; working: boolean }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const cur = currentRun(state);
  const pending = cur?.status === "waiting_approval" ? state.approvals[cur.id] : undefined;
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [state.messages, pending]);

  const canSend = !!text.trim() && !working;
  const submit = () => {
    if (!canSend) return; // Enter respeita o mesmo bloqueio do botão
    const t = text.trim();
    setText("");
    post("/api/message", { text: t });
  };

  return (
    <div className="chat">
      <div className="messages">
        {state.messages.length === 0 && (
          <div className="empty">
            <div className="empty-title">O que vamos construir?</div>
            <div className="muted">
              Converse com o Commander à vontade (custa pouco). Quando você descrever uma tarefa, ele escolhe o modelo certo para cada etapa e pede sua aprovação antes de implementar.
            </div>
            <div className="examples">
              {["Criar uma CLI de lista de tarefas em TypeScript", "Adicionar rate limit à API de login", "Planejar a bancada de hardware com ESP32"].map((e) => (
                <button key={e} className="example" disabled={working} onClick={() => post("/api/message", { text: e })}>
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
        {pending?.status === "pending" && <ApprovalCard approval={pending} />}
        <div ref={end} />
      </div>

      <div className="composer">
        <textarea
          value={text}
          placeholder={working ? "O Commander está trabalhando…" : "Converse com o Commander ou descreva uma tarefa…"}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={2}
        />
        {working ? (
          <button className="btn danger" onClick={() => post("/api/stop", {})}>
            Parar
          </button>
        ) : (
          <button className="btn primary" onClick={submit} disabled={!canSend}>
            Enviar
          </button>
        )}
      </div>
    </div>
  );
}

function ApprovalCard({ approval }: { approval: NonNullable<State["approvals"][string]> }) {
  const [fb, setFb] = useState("");
  const [open, setOpen] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");

  const decide = async (body: object) => {
    setSending(true);
    setErr("");
    const ok = await post("/api/decision", body);
    setSending(false);
    if (!ok) setErr("Este plano não está mais aguardando resposta (o app pode ter sido reiniciado). Envie a tarefa de novo.");
  };
  const revise = () => (open && fb.trim() ? decide({ kind: "revise", feedback: fb }) : setOpen(true));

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
          onKeyDown={(e) => e.key === "Enter" && fb.trim() && !sending && decide({ kind: "revise", feedback: fb })}
        />
      )}
      {err && <div className="error-box">{err}</div>}
      {confirmReject ? (
        <div className="row gap">
          <span>Rejeitar o plano e encerrar a execução?</span>
          <button className="btn danger" disabled={sending} onClick={() => decide({ kind: "reject" })}>
            Sim, rejeitar
          </button>
          <button className="btn ghost" onClick={() => setConfirmReject(false)}>
            Voltar
          </button>
        </div>
      ) : (
        <div className="row gap">
          <button className="btn primary" disabled={sending} onClick={() => decide({ kind: "approve" })}>
            Aprovar e implementar
          </button>
          <button className="btn" disabled={sending} onClick={revise}>
            Pedir ajustes
          </button>
          <button className="btn ghost" disabled={sending} onClick={() => setConfirmReject(true)}>
            Rejeitar
          </button>
        </div>
      )}
    </div>
  );
}

function AgentsPanel({ state, dispatch, now }: { state: State; dispatch: (a: any) => void; now: number }) {
  const run: RunInfo | undefined = viewedRun(state);
  const list = run ? state.agentsByRun[run.id] ?? [] : [];
  const selected = list.find((a) => a.id === state.selectedAgent);
  const dur = (a: AgentInfo) => {
    if (!a.startedAt) return "";
    const s = ((a.endedAt ?? now) - a.startedAt) / 1000;
    return `${s.toFixed(1)}s`;
  };
  return (
    <aside className="agents">
      <div className="panel-head">
        <h3>Agentes{run && run.id !== currentRun(state)?.id ? " · histórico" : ""}</h3>
        {run && <span className="muted small mono">{usd(run.totalUsd, run.costEstimated)}</span>}
      </div>
      <div className="agent-list">
        {list.length === 0 && <div className="muted small pad">Os agentes aparecem aqui quando uma tarefa começa.</div>}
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
                {a.usage.input + a.usage.output > 0 ? `${tok(a.usage.input + a.usage.output)} tok · ${usd(a.usage.costUsd, a.usage.estimated)}` : dur(a)}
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
          {selected?.status === "stopped" && (
            <div className="warn-box">Interrompido por você. {selected.usage.estimated ? "O custo é uma estimativa (o provedor não informa o uso de chamadas cortadas)." : ""}</div>
          )}
          {selected && (selected.output ? <Md text={selected.output} /> : !selected.error && selected.status === "running" && <span className="cursor" />)}
        </div>
      </div>
    </aside>
  );
}
