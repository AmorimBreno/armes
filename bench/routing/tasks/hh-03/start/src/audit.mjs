export function createAudit({ store, clock }) {
  function log(actor, action, entity, id, meta = {}) {
    const entry = { seq: store.audit.length + 1, at: clock.iso(), actor: actor.id, action, entity, id, meta };
    store.audit.push(entry);
    return entry;
  }
  function list({ entity, id } = {}) {
    return store.audit.filter((e) => (!entity || e.entity === entity) && (!id || e.id === id)).map((e) => ({ ...e, meta: { ...e.meta } }));
  }
  return { log, list };
}
