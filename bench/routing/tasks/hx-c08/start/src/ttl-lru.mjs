// Cache LRU com expiração (TTL) e relógio injetável.
//
// - max: capacidade (inteiro >= 1). ttlMs: 0 = sem expiração; > 0 = a entrada expira quando
//   now - setAt >= ttlMs (ou seja, EXATAMENTE no instante ttlMs já está expirada).
// - get() promove a entrada a "mais recente" mas NÃO renova o prazo de expiração.
// - set() de chave existente substitui o valor, renova o prazo, promove, e não despeja ninguém.
// - set() de chave nova com o cache cheio: primeiro descarta as entradas expiradas; se ainda
//   estiver cheio, despeja a menos recentemente usada.
// - has() respeita a expiração mas NÃO altera a ordem de uso.
// - delete() devolve true somente se a chave existia e ainda estava válida.
// - size e keys() nunca contam entradas expiradas; keys() vai da menos para a mais recente.

export class TtlLru {
  #max;
  #ttl;
  #now;
  #map = new Map();

  constructor({ max, ttlMs = 0, now = Date.now } = {}) {
    if (!Number.isInteger(max) || max < 1) throw new RangeError("max deve ser inteiro >= 1");
    if (!(ttlMs >= 0)) throw new RangeError("ttlMs deve ser >= 0");
    this.#max = max;
    this.#ttl = ttlMs;
    this.#now = now;
  }

  #expired(e) {
    return this.#ttl > 0 && this.#now() - e.at >= this.#ttl;
  }

  #live(key) {
    const e = this.#map.get(key);
    if (!e) return undefined;
    if (this.#expired(e)) {
      this.#map.delete(key);
      return undefined;
    }
    return e;
  }

  #purge() {
    for (const [k, e] of this.#map) if (this.#expired(e)) this.#map.delete(k);
  }

  get(key) {
    const e = this.#live(key);
    if (!e) return undefined;
    this.#map.delete(key);
    this.#map.set(key, e);
    return e.value;
  }

  has(key) {
    return this.#live(key) !== undefined;
  }

  set(key, value) {
    if (this.#map.has(key)) this.#map.delete(key);
    else {
      this.#purge();
      if (this.#map.size >= this.#max) this.#map.delete(this.#map.keys().next().value);
    }
    this.#map.set(key, { value, at: this.#now() });
    return this;
  }

  delete(key) {
    return this.#live(key) !== undefined && this.#map.delete(key);
  }

  get size() {
    this.#purge();
    return this.#map.size;
  }

  keys() {
    this.#purge();
    return [...this.#map.keys()];
  }

  clear() {
    this.#map.clear();
  }
}
