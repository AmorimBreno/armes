// Trilha de auditoria: registra todos os eventos do barramento.

export class AuditLog {
  #entries = [];
  #seq = 0;

  constructor(bus, { clock = () => Date.now(), maxEntries = 10000 } = {}) {
    this.clock = clock;
    this.maxEntries = maxEntries;
    this.unsubscribe = bus.on('*', (event, payload) => this.record(event, payload), { priority: -100 });
  }

  record(event, payload = {}) {
    const entry = { seq: ++this.#seq, event, ref: payload?.id ?? null, at: this.clock(), payload: structuredClone(payload) };
    this.#entries.push(entry);
    if (this.#entries.length > this.maxEntries) this.#entries.shift();
    return entry;
  }

  /** Eventos de uma entidade (pelo id do payload), em ordem. */
  trail(ref) {
    return this.#entries.filter(e => e.ref === ref).map(e => ({ ...e }));
  }

  /** Eventos cujo nome começa com o prefixo (ex.: "order."). */
  byPrefix(prefix) {
    return this.#entries.filter(e => e.event.startsWith(prefix)).map(e => ({ ...e }));
  }

  count(event) {
    return this.#entries.filter(e => !event || e.event === event).length;
  }

  /** Contagem por nome de evento, com as chaves em ordem alfabética. */
  summary() {
    const out = {};
    for (const e of this.#entries) out[e.event] = (out[e.event] ?? 0) + 1;
    return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
  }

  get size() { return this.#entries.length; }
}
