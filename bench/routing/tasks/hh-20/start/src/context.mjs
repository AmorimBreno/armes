import { AsyncLocalStorage } from "node:async_hooks";

const als = new AsyncLocalStorage();

export function runWithTenant(tenant, fn) {
  return als.run({ tenant }, fn);
}

export function currentTenant() {
  const s = als.getStore();
  if (!s) throw new Error("no tenant in context");
  return s.tenant;
}
