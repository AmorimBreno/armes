export function createStore() {
  return { projects: new Map(), tasks: new Map(), audit: [], seq: { p: 0, t: 0 } };
}
export const nextId = (store, kind) => `${kind}${++store.seq[kind]}`;
