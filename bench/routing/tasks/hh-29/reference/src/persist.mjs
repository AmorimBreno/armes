import { config, configure, resetConfig } from "./config.mjs";
import { state } from "./state.mjs";
import { emit } from "./events.mjs";

export function snapshot() {
  return JSON.stringify({
    v: 1,
    seq: state.seq,
    items: [...state.items.entries()],
    lots: [...state.lots.entries()],
    reservations: [...state.reservations.entries()],
    config,
  });
}

export function restore(json) {
  const d = JSON.parse(json);
  if (d.v !== 1) throw new Error("versão de snapshot não suportada");
  state.seq = d.seq;
  state.items = new Map(d.items);
  state.lots = new Map(d.lots);
  state.reservations = new Map(d.reservations);
  state.events = [];
  resetConfig();
  configure(d.config);
  emit("restored", { items: state.items.size });
}
