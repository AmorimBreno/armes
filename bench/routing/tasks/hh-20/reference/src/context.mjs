import { AsyncLocalStorage } from "node:async_hooks";

const als = new AsyncLocalStorage();

export function runWithTenant(tenant, fn, requestId = null) {
  return als.run({ tenant, requestId }, fn);
}

export function currentContext() {
  const s = als.getStore();
  if (!s) throw new Error("no tenant in context");
  return s;
}

export function currentTenant() {
  return currentContext().tenant;
}
