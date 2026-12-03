import { json } from "./http-util.mjs";

const handlers = new Map();

export function onEvent(type, fn) { handlers.set(type, fn); }

onEvent("charge.refunded", (evt) => ({ refunded: evt.data.chargeId }));
onEvent("charge.disputed", (evt) => ({ disputed: evt.data.chargeId }));

export async function handleWebhook(rawBody) {
  const evt = JSON.parse(rawBody);
  const fn = handlers.get(evt.type);
  if (!fn) return json(202, { ignored: evt.type });
  return json(200, await fn(evt));
}
