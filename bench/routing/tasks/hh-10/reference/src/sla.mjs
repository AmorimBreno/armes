import { parseIso, floorMinute, toIso, MINUTE } from "./time.mjs";

const FORWARD_LIMIT = 366 * 24 * 60;

export function computeSla(ticket, config, now) {
  const nowMs = typeof now === "number" ? now : parseIso(now);
  if (Number.isNaN(nowMs)) throw new RangeError("now inválido");
  const nowMin = floorMinute(nowMs);
  const startMin = floorMinute(ticket.createdAt);
  if (nowMin < startMin) throw new RangeError("now anterior à criação do ticket");

  const st = { priority: null, status: "open", frStopped: false, frTarget: null, resStopped: false, resTarget: null };
  const pol = () => config.policies[st.priority];
  const stopFr = () => { if (!st.frStopped) { st.frStopped = true; st.frTarget = pol().firstResponse; } };
  const apply = (e) => {
    if (e.type === "created" || e.type === "priority") st.priority = e.priority;
    else if (e.type === "reply") { if (e.by === "agent") stopFr(); }
    else if (e.type === "status") {
      const was = st.status;
      st.status = e.status;
      if (e.status === "resolved") {
        if (was !== "resolved") { st.resStopped = true; st.resTarget = pol().resolution; }
        stopFr();
      } else if (was === "resolved") st.resStopped = false;
    }
  };

  let p = 0, frEl = 0, resEl = 0;
  const ev = ticket.events;
  for (let m = startMin; m < nowMin; m += MINUTE) {
    while (p < ev.length && floorMinute(ev[p].at) <= m) apply(ev[p++]);
    if (st.status !== "pending_customer" && pol().calendar.isOpen(m)) {
      if (!st.frStopped) frEl++;
      if (!st.resStopped) resEl++;
    }
  }
  while (p < ev.length && floorMinute(ev[p].at) <= nowMin) apply(ev[p++]);

  const clock = (stopped, elapsed, stoppedTarget, key) => {
    const target = stopped ? stoppedTarget : pol()[key];
    let state, dueAt = null;
    if (stopped) state = elapsed <= target ? "met" : "breached";
    else if (elapsed > target) state = "breached";
    else if (st.status === "pending_customer") state = "paused";
    else {
      state = "running";
      if (elapsed === target) dueAt = toIso(nowMin);
      else {
        let need = target - elapsed, m = nowMin;
        for (let i = 0; i < FORWARD_LIMIT; i++, m += MINUTE) {
          if (pol().calendar.isOpen(m) && --need === 0) { dueAt = toIso(m + MINUTE); break; }
        }
      }
    }
    return { state, target, elapsed, remaining: target - elapsed, dueAt, stopped };
  };
  return {
    firstResponse: clock(st.frStopped, frEl, st.frTarget, "firstResponse"),
    resolution: clock(st.resStopped, resEl, st.resTarget, "resolution"),
  };
}
