import { currentContext } from "./context.mjs";

export function createAudit() {
  const log = [];

  return {
    record(action) {
      const { tenant, requestId } = currentContext();
      log.push({ tenant, requestId, action });
    },
    entries() {
      return log.map((e) => ({ ...e }));
    },
  };
}
