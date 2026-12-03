export function initialState() {
  return {
    status: "new",
    wf: null,
    input: null,
    outputs: {},
    attempts: {},
    completed: [],
    compensated: [],
    current: null,
    lastFail: null,
    compStarted: null,
    error: null,
  };
}

export function reduce(st, rec) {
  const s = { ...st, outputs: { ...st.outputs }, attempts: { ...st.attempts }, completed: [...st.completed], compensated: [...st.compensated] };
  switch (rec.t) {
    case "run":
      s.status = "running";
      s.wf = rec.wf;
      s.input = rec.input;
      break;
    case "step_start":
      s.current = rec.step;
      s.attempts[rec.step] = rec.attempt;
      s.lastFail = null;
      break;
    case "step_ok":
      s.outputs[rec.step] = rec.output;
      s.completed.push(rec.step);
      s.current = null;
      s.lastFail = null;
      break;
    case "step_fail":
      s.lastFail = { step: rec.step, attempt: rec.attempt, retryAt: rec.retryAt, final: rec.final };
      if (rec.final) {
        s.status = "compensating";
        s.error = rec.error;
      }
      break;
    case "comp_start":
      s.status = "compensating";
      s.compStarted = rec.step;
      break;
    case "comp_ok":
      s.compensated.push(rec.step);
      s.compStarted = null;
      break;
    case "done":
      s.status = "completed";
      break;
    case "rolled_back":
      s.status = "rolled_back";
      break;
    case "stuck":
      s.status = "stuck";
      s.compStarted = null;
      s.error = s.error ?? rec.error;
      break;
    default:
      throw new TypeError("registro desconhecido: " + rec.t);
  }
  return s;
}

export function toView(st) {
  return {
    status: st.status,
    outputs: st.outputs,
    attempts: st.attempts,
    error: st.error,
    compensated: st.compensated,
  };
}
