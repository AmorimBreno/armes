function fresh() {
  return { seq: {}, items: new Map(), lots: new Map(), reservations: new Map(), events: [], listeners: new Map() };
}

export const state = fresh();

export function resetState() {
  Object.assign(state, fresh());
}

export function nextId(prefix) {
  state.seq[prefix] = (state.seq[prefix] ?? 0) + 1;
  return `${prefix}-${String(state.seq[prefix]).padStart(4, "0")}`;
}
