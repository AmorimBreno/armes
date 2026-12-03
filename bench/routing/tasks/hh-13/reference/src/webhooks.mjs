import { subscriptionRepr } from "./serialize.mjs";

export function createWebhooks() {
  const subs = [];
  const outbox = [];
  let seq = 0;
  return {
    outbox,
    subscribe({ url, events, version }, apiVersion = 1) {
      const s = { id: "s" + ++seq, url, events, version };
      subs.push(s);
      return subscriptionRepr(s, apiVersion);
    },
    // render(version) -> representação pública do objeto naquela versão
    emit(event, render) {
      for (const s of subs) {
        if (!s.events.includes(event)) continue;
        const data = render(s.version);
        const body = s.version === 1 ? { event, data } : { event, version: s.version, data };
        outbox.push({ subscriptionId: s.id, url: s.url, event, body });
      }
    },
  };
}
