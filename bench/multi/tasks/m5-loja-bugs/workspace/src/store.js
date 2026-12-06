// Coleções em memória com chave primária, índices únicos, índices secundários e transações.

export class StoreError extends Error {
  constructor(message) { super(message); this.name = this.constructor.name; }
}
export class ConflictError extends StoreError {}
export class NotFoundError extends StoreError {}

const clone = v => structuredClone(v);
const keyOf = v => (v === undefined ? null : v);

export class Collection {
  #docs = new Map(); // id → { doc, seq }
  #seq = 0;
  #autoId = 0;
  #unique = new Map(); // campo → Map(valor → id)
  #index = new Map(); // campo → Map(valor → Set(id))

  constructor(name, { key = 'id', unique = [], indexes = [] } = {}) {
    this.name = name;
    this.key = key;
    for (const f of unique) this.#unique.set(f, new Map());
    for (const f of indexes) this.#index.set(f, new Map());
  }

  get size() { return this.#docs.size; }

  #addToIndex(field, value, id) {
    const byValue = this.#index.get(field);
    const k = keyOf(value);
    if (!byValue.has(k)) byValue.set(k, new Set());
    byValue.get(k).add(id);
  }

  #removeFromIndex(field, value, id) {
    const byValue = this.#index.get(field);
    const k = keyOf(value);
    const set = byValue.get(k);
    if (!set) return;
    set.delete(id);
    if (!set.size) byValue.delete(k);
  }

  #checkUnique(doc, id) {
    for (const [field, map] of this.#unique) {
      const v = doc[field];
      if (v === undefined || v === null) continue;
      const owner = map.get(v);
      if (owner !== undefined && owner !== id) throw new ConflictError(`${this.name}: valor duplicado em ${field}: ${v}`);
    }
  }

  insert(doc) {
    if (doc === null || typeof doc !== 'object') throw new TypeError('documento inválido');
    const stored = clone(doc);
    if (stored[this.key] === undefined || stored[this.key] === null) stored[this.key] = `${this.name}-${++this.#autoId}`;
    const id = stored[this.key];
    if (this.#docs.has(id)) throw new ConflictError(`${this.name}: chave duplicada: ${id}`);
    this.#checkUnique(stored, id);
    this.#docs.set(id, { doc: stored, seq: this.#seq++ });
    for (const [field, map] of this.#unique) if (stored[field] !== undefined && stored[field] !== null) map.set(stored[field], id);
    for (const field of this.#index.keys()) this.#addToIndex(field, stored[field], id);
    return clone(stored);
  }

  has(id) { return this.#docs.has(id); }

  get(id) {
    const e = this.#docs.get(id);
    return e ? clone(e.doc) : null;
  }

  mustGet(id) {
    const d = this.get(id);
    if (!d) throw new NotFoundError(`${this.name}: não encontrado: ${id}`);
    return d;
  }

  /** `patch` é um objeto (mesclado raso) ou uma função doc → novo doc. A chave não pode mudar. */
  update(id, patch) {
    const e = this.#docs.get(id);
    if (!e) throw new NotFoundError(`${this.name}: não encontrado: ${id}`);
    const prev = e.doc;
    const next = typeof patch === 'function' ? clone(patch(clone(prev))) : { ...clone(prev), ...clone(patch) };
    if (next[this.key] !== id) throw new StoreError(`${this.name}: a chave não pode mudar`);
    this.#checkUnique(next, id);
    for (const [field, map] of this.#unique) {
      if (prev[field] === next[field]) continue;
      if (prev[field] !== undefined && prev[field] !== null) map.delete(prev[field]);
      if (next[field] !== undefined && next[field] !== null) map.set(next[field], id);
    }
    for (const field of this.#index.keys()) {
      if (keyOf(prev[field]) === keyOf(next[field])) continue;
      this.#removeFromIndex(field, next[field], id);
      this.#addToIndex(field, next[field], id);
    }
    e.doc = next;
    return clone(next);
  }

  remove(id) {
    const e = this.#docs.get(id);
    if (!e) return false;
    for (const [field, map] of this.#unique) if (e.doc[field] !== undefined && e.doc[field] !== null) map.delete(e.doc[field]);
    for (const field of this.#index.keys()) this.#removeFromIndex(field, e.doc[field], id);
    this.#docs.delete(id);
    return true;
  }

  #sorted(ids) {
    return [...ids].map(id => this.#docs.get(id)).filter(Boolean).sort((a, b) => a.seq - b.seq).map(e => clone(e.doc));
  }

  /** Documentos com `field === value`, em ordem de inserção. Usa o índice quando existe. */
  findBy(field, value) {
    if (this.#unique.has(field)) {
      const id = this.#unique.get(field).get(value);
      return id === undefined ? [] : this.#sorted([id]);
    }
    if (this.#index.has(field)) return this.#sorted(this.#index.get(field).get(keyOf(value)) ?? []);
    return this.find(d => keyOf(d[field]) === keyOf(value));
  }

  findOne(field, value) {
    return this.findBy(field, value)[0] ?? null;
  }

  find(predicate = () => true) {
    return [...this.#docs.values()].sort((a, b) => a.seq - b.seq).filter(e => predicate(e.doc)).map(e => clone(e.doc));
  }

  all() { return this.find(); }

  /** Estado interno serializável, usado por transaction(). */
  snapshot() {
    return { docs: [...this.#docs.entries()].map(([id, e]) => [id, clone(e.doc), e.seq]), seq: this.#seq, autoId: this.#autoId };
  }

  restore(snap) {
    this.#docs = new Map(snap.docs.map(([id, doc, seq]) => [id, { doc: clone(doc), seq }]));
    this.#seq = snap.seq;
    this.#autoId = snap.autoId;
    for (const map of this.#unique.values()) map.clear();
    for (const map of this.#index.values()) map.clear();
    for (const [id, { doc }] of this.#docs) {
      for (const [field, map] of this.#unique) if (doc[field] !== undefined && doc[field] !== null) map.set(doc[field], id);
      for (const field of this.#index.keys()) this.#addToIndex(field, doc[field], id);
    }
  }
}

/**
 * Executa `fn` e, se ela lançar, devolve todas as participantes ao estado anterior.
 * Participantes são objetos com snapshot()/restore() (coleções, estoque...).
 */
export function transaction(participants, fn) {
  const snaps = participants.map(p => [p, p.snapshot()]);
  try {
    return fn();
  } catch (err) {
    for (const [p, s] of snaps) p.restore(s);
    throw err;
  }
}
