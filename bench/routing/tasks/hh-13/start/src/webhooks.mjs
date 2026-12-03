import { subscriptionRepr } from "./serialize.mjs";

export function createWebhooks() {
  const subs = [];
  const outbox = [];
  let seq = 0;
  return {
    outbox,
    subscribe({ url, events }) {
      const s = { id: "s" + ++seq, url, events };
      subs.push(s);
      return subscriptionRepr(s);
    },
    // data: representação pública (v1) do objeto
    emit(event, data) {
      for (const s of subs) {
        if (!s.events.includes(event)) continue;
        outbox.push({ subscriptionId: s.id, url: s.url, event, body: { event, data } });
      }
    },
  };
}
