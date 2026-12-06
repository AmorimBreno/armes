// Única porta para enfileirar notificações.
export function createNotifier({ outbox, now }) {
  return {
    enqueue(to, subject, body) {
      outbox.add({ to, subject, body, at: now() });
    },
  };
}
