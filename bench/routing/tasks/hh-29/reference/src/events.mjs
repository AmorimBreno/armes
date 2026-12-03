import { state, nextId } from "./state.mjs";
import { config } from "./config.mjs";

export function on(type, fn) {
  state.listeners.set(type, [...(state.listeners.get(type) ?? []), fn]);
  return () => {
    state.listeners.set(type, (state.listeners.get(type) ?? []).filter((f) => f !== fn));
  };
}

export function emit(type, payload) {
  const ev = { id: nextId("ev"), type, payload: structuredClone(payload) };
  state.events.push(ev);
  while (state.events.length > config.maxEvents) state.events.shift();
  for (const fn of [...(state.listeners.get(type) ?? []), ...(state.listeners.get("*") ?? [])]) {
    try {
      fn(structuredClone(ev));
    } catch {
      /* listeners não derrubam o chamador */
    }
  }
  return ev.id;
}

export function history(type) {
  return state.events.filter((e) => !type || e.type === type).map((e) => structuredClone(e));
}
