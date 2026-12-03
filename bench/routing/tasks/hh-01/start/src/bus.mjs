export function createBus() {
  const handlers = new Map();
  return {
    on(event, handler) {
      if (!handlers.has(event)) handlers.set(event, []);
      handlers.get(event).push(handler);
    },
    async emit(event, payload) {
      for (const handler of handlers.get(event) ?? []) {
        await handler(payload);
      }
    },
  };
}
