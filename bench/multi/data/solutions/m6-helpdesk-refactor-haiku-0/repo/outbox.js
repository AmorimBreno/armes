// Caixa de saída das notificações (somente leitura para fora, cópias rasas).
export function createOutboxRepo(db) {
  return {
    add(message) {
      db.outbox.push({ id: db.nextId('n'), ...message });
    },
    list: () => db.outbox.map(m => ({ ...m })),
  };
}
