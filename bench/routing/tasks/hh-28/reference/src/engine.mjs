import { openJournal } from "./journal.mjs";
import { initialState, reduce, toView } from "./state.mjs";
import { backoffMs } from "./retry.mjs";
import { RunExistsError, UnknownRunError } from "./errors.mjs";

const plain = (v) => JSON.parse(JSON.stringify(v ?? null));
const errOf = (e) => ({ name: String(e?.name ?? "Error"), message: String(e?.message ?? e) });

export function createEngine({ storage, clock, registry }) {
  const inflight = new Map();

  async function load(runId) {
    const j = await openJournal(storage, runId);
    let st = initialState();
    for (const r of j.records) st = reduce(st, r);
    return { j, st, runId };
  }

  async function emit(c, rec) {
    const norm = plain(rec);
    await c.j.append(norm);
    c.st = reduce(c.st, norm);
  }

  async function drive(c) {
    const steps = registry.get(c.st.wf);
    if (c.st.status === "completed" || c.st.status === "rolled_back") return toView(c.st);
    if (c.st.status === "running") {
      while (c.st.completed.length < steps.length) {
        const step = steps[c.st.completed.length];
        const lf = c.st.lastFail;
        let attempt = c.st.attempts[step.name] ?? 1;
        if (lf && lf.step === step.name && !lf.final && lf.attempt === c.st.attempts[step.name]) {
          const wait = lf.retryAt - clock.now();
          if (wait > 0) await clock.sleep(wait);
          attempt = lf.attempt + 1;
          await emit(c, { t: "step_start", step: step.name, attempt });
        } else if (c.st.current !== step.name) {
          await emit(c, { t: "step_start", step: step.name, attempt });
        }
        let out;
        try {
          out = await step.run({ runId: c.runId, input: structuredClone(c.st.input), outputs: structuredClone(c.st.outputs), attempt, key: `${c.runId}:${step.name}` });
        } catch (e) {
          const final = e?.retryable === false || attempt >= step.policy.max;
          await emit(c, { t: "step_fail", step: step.name, attempt, error: errOf(e), retryAt: final ? null : clock.now() + backoffMs(step.policy, attempt), final });
          if (final) break;
          continue;
        }
        await emit(c, { t: "step_ok", step: step.name, output: plain(out) });
      }
      if (c.st.status === "running") {
        await emit(c, { t: "done" });
        return toView(c.st);
      }
    }
    // compensação (status compensating ou stuck)
    const order = [...c.st.completed].reverse().filter((n) => steps.find((s) => s.name === n).compensate);
    for (const name of order) {
      if (c.st.compensated.includes(name)) continue;
      const step = steps.find((s) => s.name === name);
      if (c.st.compStarted !== name) await emit(c, { t: "comp_start", step: name });
      try {
        await step.compensate({ runId: c.runId, input: structuredClone(c.st.input), outputs: structuredClone(c.st.outputs), output: structuredClone(c.st.outputs[name]), attempt: 1, key: `${c.runId}:${name}:comp` });
      } catch (e) {
        await emit(c, { t: "stuck", step: name, error: errOf(e) });
        return toView(c.st);
      }
      await emit(c, { t: "comp_ok", step: name });
    }
    await emit(c, { t: "rolled_back" });
    return toView(c.st);
  }

  function single(runId, fn) {
    const p = (async () => fn())().finally(() => inflight.delete(runId));
    inflight.set(runId, p);
    return p;
  }

  return {
    start(runId, wfName, input) {
      if (inflight.has(runId)) return Promise.reject(new RunExistsError(runId));
      return single(runId, async () => {
        const c = await load(runId);
        if (c.st.status !== "new") throw new RunExistsError(runId);
        registry.get(wfName);
        await emit(c, { t: "run", wf: wfName, input });
        return drive(c);
      });
    },
    resume(runId) {
      if (inflight.has(runId)) return inflight.get(runId);
      return single(runId, async () => {
        const c = await load(runId);
        if (c.st.status === "new") throw new UnknownRunError(runId);
        return drive(c);
      });
    },
    async status(runId) {
      const c = await load(runId);
      if (c.st.status === "new") throw new UnknownRunError(runId);
      return toView(c.st);
    },
  };
}
