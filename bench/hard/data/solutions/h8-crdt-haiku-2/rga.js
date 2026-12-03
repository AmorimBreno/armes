// RGA (Replicated Growable Array): CRDT de sequência com tombstones.
//
// Cada caractere inserido recebe um identificador Lamport [contador, replicaId].
// Um insert referencia o caractere à esquerda no momento da inserção (origem).
// Na integração, a posição é: logo após a origem, pulando elementos com id
// maior que o novo (são descendentes de irmãos concorrentes mais recentes).
// Isso mantém cada digitação sequencial contígua (sem intercalação).
// Deletes apenas marcam tombstones, então nada reaparece.
//
// Operações (JSON puro):
//   { t: 'i', id: [c, r], o: [c, r] | null, ch: 'x' }   inserção
//   { t: 'd', id: [c, r] }                              remoção

const HEAD = null;

function cmpId(x, y) {
  if (x[0] !== y[0]) return x[0] - y[0];
  if (x[1] === y[1]) return 0;
  return x[1] < y[1] ? -1 : 1;
}

function keyOf(id) {
  return JSON.stringify(id);
}

export class Replica {
  constructor(id) {
    if (typeof id !== 'string' || id.length === 0) {
      throw new TypeError('o id da réplica deve ser uma string não vazia');
    }
    this.id = id;
    this.clock = 0;
    this.seq = [];            // elementos em ordem, inclusive tombstones
    this.index = new Map();   // keyOf(id) -> elemento
    this.waiting = new Map(); // keyOf(dependência) -> [ops]
    this.pendingIds = new Set(); // opKey de ops aguardando dependências
  }

  // ---------- consultas ----------

  text() {
    let s = '';
    for (const el of this.seq) if (!el.deleted) s += el.ch;
    return s;
  }

  pending() {
    return this.pendingIds.size;
  }

  // ---------- operações locais ----------

  insert(i, c) {
    this._checkIndex(i, this._visibleLength());
    if (typeof c !== 'string' || c.length !== 1) {
      throw new TypeError('insert recebe exatamente um caractere (um code unit)');
    }
    const originEl = i === 0 ? null : this._visibleAt(i - 1);
    const origin = originEl ? originEl.id : HEAD;
    const id = [++this.clock, this.id];
    const op = { t: 'i', id, o: origin, ch: c };
    this._run([op]);
    return op;
  }

  insertText(i, s) {
    this._checkIndex(i, this._visibleLength());
    if (typeof s !== 'string') throw new TypeError('insertText recebe uma string');
    const ops = [];
    for (let k = 0; k < s.length; k++) ops.push(this.insert(i + k, s[k]));
    return ops;
  }

  delete(i) {
    this._checkIndex(i, this._visibleLength() - 1);
    const el = this._visibleAt(i);
    const op = { t: 'd', id: el.id };
    this._run([op]);
    return op;
  }

  // ---------- operações remotas ----------

  apply(op) {
    this._run([op]);
  }

  // ---------- internos ----------

  _checkIndex(i, max) {
    if (!Number.isInteger(i) || i < 0 || i > max) {
      throw new RangeError(`índice inválido: ${i}`);
    }
  }

  _visibleLength() {
    let n = 0;
    for (const el of this.seq) if (!el.deleted) n++;
    return n;
  }

  _visibleAt(i) {
    let n = 0;
    for (const el of this.seq) {
      if (el.deleted) continue;
      if (n === i) return el;
      n++;
    }
    throw new RangeError(`índice inválido: ${i}`);
  }

  // Processa uma fila de operações; integra o que puder e reinjeta
  // as operações que estavam esperando por elementos recém-integrados.
  _run(queue) {
    while (queue.length > 0) {
      const op = queue.shift();
      const released = this._try(op);
      for (const w of released) queue.push(w);
    }
  }

  // Tenta aplicar uma op. Devolve as ops que estavam esperando por ela.
  _try(op) {
    if (op.t === 'i') {
      if (op.id[0] > this.clock) this.clock = op.id[0];
      const k = keyOf(op.id);
      if (this.index.has(k)) return [];
      if (op.o !== HEAD && !this.index.has(keyOf(op.o))) {
        return this._defer(keyOf(op.o), op);
      }
      this._integrate(op, k);
      return this._release(k);
    }
    if (op.t === 'd') {
      const k = keyOf(op.id);
      const el = this.index.get(k);
      if (!el) return this._defer(k, op);
      el.deleted = true; // idempotente
      return [];
    }
    throw new TypeError(`operação desconhecida: ${JSON.stringify(op)}`);
  }

  _integrate(op, k) {
    let pos = 0;
    if (op.o !== HEAD) {
      const originEl = this.index.get(keyOf(op.o));
      pos = this.seq.indexOf(originEl) + 1;
    }
    while (pos < this.seq.length && cmpId(this.seq[pos].id, op.id) > 0) pos++;
    const el = { id: op.id, ch: op.ch, deleted: false };
    this.seq.splice(pos, 0, el);
    this.index.set(k, el);
  }

  _defer(depKey, op) {
    const opKey = op.t + keyOf(op.id);
    if (this.pendingIds.has(opKey)) return [];
    this.pendingIds.add(opKey);
    if (!this.waiting.has(depKey)) this.waiting.set(depKey, []);
    this.waiting.get(depKey).push(op);
    return [];
  }

  _release(k) {
    const list = this.waiting.get(k);
    if (!list) return [];
    this.waiting.delete(k);
    for (const op of list) this.pendingIds.delete(op.t + keyOf(op.id));
    return list;
  }
}
