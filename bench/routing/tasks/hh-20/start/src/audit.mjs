export function createAudit() {
  const log = [];
  let current = { tenant: null, requestId: null };

  return {
    begin(tenant, requestId) {
      current = { tenant, requestId };
    },
    record(action) {
      log.push({ tenant: current.tenant, requestId: current.requestId, action });
    },
    entries() {
      return log.map((e) => ({ ...e }));
    },
  };
}
