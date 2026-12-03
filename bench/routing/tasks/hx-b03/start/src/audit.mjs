// Auditoria em memória. Negações (403) também devem ser registradas: ver README.
export function createAudit() {
  const list = [];
  return {
    record(entry) {
      list.push({ user: entry.user, method: entry.method, path: entry.path, permission: entry.permission ?? null, outcome: entry.outcome });
    },
    entries: () => list.map((e) => ({ ...e })),
  };
}
