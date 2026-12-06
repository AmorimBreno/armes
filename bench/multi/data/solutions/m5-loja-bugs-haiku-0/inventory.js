// Estoque físico por depósito e reservas por pedido (com expiração).

export class InventoryError extends Error {
  constructor(message) { super(message); this.name = this.constructor.name; }
}
export class OutOfStockError extends InventoryError {
  constructor(missing) {
    super(`estoque insuficiente: ${missing.map(m => `${m.sku} (faltam ${m.missing})`).join(', ')}`);
    this.missing = missing;
  }
}
export class ReservationError extends InventoryError {}

const DEFAULT_TTL = 15 * 60 * 1000;

export class Inventory {
  #warehouses; // [{ id, priority }] ordenados por prioridade (menor primeiro) e id
  #stock = new Map(); // sku → Map(wh → físico)
  #reserved = new Map(); // sku → Map(wh → reservado)
  #reservations = new Map(); // orderId → { items: [{ sku, wh, qty }], expiresAt, status }

  constructor({ warehouses = [{ id: 'principal', priority: 0 }], clock = () => Date.now() } = {}) {
    if (!warehouses.length) throw new InventoryError('é preciso ao menos um depósito');
    const ids = new Set();
    for (const w of warehouses) {
      if (ids.has(w.id)) throw new InventoryError(`depósito duplicado: ${w.id}`);
      ids.add(w.id);
    }
    this.#warehouses = [...warehouses].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0) || (a.id < b.id ? -1 : 1));
    this.clock = clock;
  }

  get warehouses() { return this.#warehouses.map(w => w.id); }

  #cell(map, sku, wh) {
    return map.get(sku)?.get(wh) ?? 0;
  }

  #add(map, sku, wh, delta) {
    if (!map.has(sku)) map.set(sku, new Map());
    const m = map.get(sku);
    m.set(wh, (m.get(wh) ?? 0) + delta);
  }

  #checkWh(wh) {
    if (!this.#warehouses.some(w => w.id === wh)) throw new InventoryError(`depósito desconhecido: ${wh}`);
  }

  receive(sku, wh, qty) {
    this.#checkWh(wh);
    if (!Number.isInteger(qty) || qty <= 0) throw new InventoryError('quantidade deve ser inteiro positivo');
    this.#add(this.#stock, sku, wh, qty);
    return this.onHand(sku, wh);
  }

  /** Ajuste de inventário (perda, contagem). Não pode deixar o físico abaixo do reservado. */
  adjust(sku, wh, delta) {
    this.#checkWh(wh);
    if (!Number.isInteger(delta)) throw new InventoryError('delta deve ser inteiro');
    const next = this.#cell(this.#stock, sku, wh) + delta;
    if (next < this.#cell(this.#reserved, sku, wh)) throw new InventoryError('ajuste deixaria o físico abaixo do reservado');
    this.#add(this.#stock, sku, wh, delta);
    return next;
  }

  onHand(sku, wh) {
    if (wh !== undefined) return this.#cell(this.#stock, sku, wh);
    return this.#warehouses.reduce((s, w) => s + this.#cell(this.#stock, sku, w.id), 0);
  }

  reserved(sku, wh) {
    if (wh !== undefined) return this.#cell(this.#reserved, sku, wh);
    return this.#warehouses.reduce((s, w) => s + this.#cell(this.#reserved, sku, w.id), 0);
  }

  available(sku, wh) {
    return this.onHand(sku, wh) - this.reserved(sku, wh);
  }

  /**
   * Reserva todos os itens (tudo ou nada), consumindo os depósitos por prioridade.
   * Itens repetidos do mesmo SKU são somados. Uma reserva ativa do mesmo pedido é erro;
   * uma reserva expirada é substituída.
   */
  reserve(orderId, items, { ttlMs = DEFAULT_TTL } = {}) {
    const existing = this.#reservations.get(orderId);
    if (existing && existing.status === 'active') throw new ReservationError(`pedido já tem reserva: ${orderId}`);
    const wanted = new Map();
    for (const { sku, qty } of items) {
      if (!Number.isInteger(qty) || qty <= 0) throw new InventoryError(`quantidade inválida para ${sku}`);
      wanted.set(sku, (wanted.get(sku) ?? 0) + qty);
    }
    const missing = [];
    for (const [sku, qty] of wanted) {
      const av = this.available(sku);
      if (av < qty) missing.push({ sku, missing: qty - av });
    }
    if (missing.length) throw new OutOfStockError(missing);
    const alloc = [];
    for (const [sku, qty] of wanted) {
      let left = qty;
      for (const w of this.#warehouses) {
        if (!left) break;
        const take = Math.min(left, this.available(sku, w.id));
        if (take > 0) {
          alloc.push({ sku, wh: w.id, qty: take });
          this.#add(this.#reserved, sku, w.id, take);
          left -= take;
        }
      }
    }
    const r = { items: alloc, expiresAt: this.clock() + ttlMs, status: 'active' };
    this.#reservations.set(orderId, r);
    return structuredClone(r);
  }

  reservationOf(orderId) {
    const r = this.#reservations.get(orderId);
    return r ? structuredClone(r) : null;
  }

  #unreserve(r) {
    for (const { sku, wh, qty } of r.items) this.#add(this.#reserved, sku, wh, -qty);
  }

  /** Libera a reserva do pedido. Devolve false se não havia reserva ativa. */
  release(orderId) {
    const r = this.#reservations.get(orderId);
    if (!r) return false;
    const wasActive = r.status === 'active';
    if (wasActive) this.#unreserve(r);
    this.#reservations.delete(orderId);
    return wasActive;
  }

  /** Baixa definitiva (expedição): tira do físico o que estava reservado. */
  commit(orderId) {
    const r = this.#reservations.get(orderId);
    if (!r || r.status !== 'active') throw new ReservationError(`sem reserva ativa: ${orderId}`);
    for (const { sku, wh, qty } of r.items) {
      this.#add(this.#reserved, sku, wh, -qty);
      this.#add(this.#stock, sku, wh, -qty);
    }
    r.status = 'committed';
    return structuredClone(r);
  }

  /** Expira as reservas ativas vencidas em `now`; devolve os pedidos afetados em ordem. */
  expire(now = this.clock()) {
    const out = [];
    for (const [orderId, r] of this.#reservations) {
      if (r.status === 'active' && r.expiresAt <= now) {
        this.#unreserve(r);
        r.status = 'expired';
        out.push(orderId);
      }
    }
    return out;
  }

  snapshot() {
    const copy = m => [...m].map(([k, v]) => [k, [...v]]);
    return { stock: copy(this.#stock), reserved: copy(this.#reserved), reservations: structuredClone([...this.#reservations]) };
  }

  restore(s) {
    const back = arr => new Map(arr.map(([k, v]) => [k, new Map(v)]));
    this.#stock = back(s.stock);
    this.#reserved = back(s.reserved);
    this.#reservations = new Map(structuredClone(s.reservations));
  }
}
