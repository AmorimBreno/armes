// RGA (Replicated Growable Array): cada caractere tem id (contador Lamport, réplica)
// e uma âncora (id do caractere à esquerda no momento da inserção, ou null = início).
const key = (id) => (id ? `${id[0]}@${id[1]}` : null);
const gt = (a, b) => a[0] !== b[0] ? a[0] > b[0] : a[1] > b[1];

export class Replica {
  constructor(id) {
    if (typeof id !== 'string' || !id) throw new TypeError('id inválido');
    this.id = id;
    this.clock = 0;
    this.seq = [];            // nós em ordem do documento: {id, k, ch, del}
    this.nodes = new Map();   // k -> nó
    this.waiting = new Map(); // k da dependência -> Map(opKey -> op)
    this.pendingKeys = new Set();
  }

  text() {
    let s = '';
    for (const n of this.seq) if (!n.del) s += n.ch;
    return s;
  }

  get length() {
    let c = 0;
    for (const n of this.seq) if (!n.del) c++;
    return c;
  }

  pending() { return this.pendingKeys.size; }

  // índice em seq do i-ésimo visível (ou seq.length se i == nº visíveis); -1 se fora
  _visibleAt(i) {
    let c = 0;
    for (let k = 0; k < this.seq.length; k++) {
      if (this.seq[k].del) continue;
      if (c === i) return k;
      c++;
    }
    return c === i ? this.seq.length : -1;
  }

  insert(i, ch) {
    if (typeof ch !== 'string' || ch.length !== 1) throw new TypeError('insert espera exatamente um caractere');
    if (!Number.isInteger(i) || i < 0) throw new RangeError('índice fora do intervalo');
    let origin = null;
    if (i > 0) {
      const k = this._visibleAt(i - 1);
      if (k < 0 || k >= this.seq.length) throw new RangeError('índice fora do intervalo');
      origin = this.seq[k].id;
    }
    const op = { type: 'ins', id: [++this.clock, this.id], origin, ch };
    this._apply(op);
    return JSON.parse(JSON.stringify(op));
  }

  insertText(i, str) {
    if (typeof str !== 'string') throw new TypeError('texto inválido');
    if (!Number.isInteger(i) || i < 0 || i > this.length) throw new RangeError('índice fora do intervalo');
    const ops = [];
    for (let j = 0; j < str.length; j++) ops.push(this.insert(i + j, str[j]));
    return ops;
  }

  delete(i) {
    if (!Number.isInteger(i) || i < 0) throw new RangeError('índice fora do intervalo');
    const k = this._visibleAt(i);
    if (k < 0 || k >= this.seq.length) throw new RangeError('índice fora do intervalo');
    const op = { type: 'del', target: [...this.seq[k].id] };
    this._apply(op);
    return JSON.parse(JSON.stringify(op));
  }

  apply(op) {
    if (!op || typeof op !== 'object') throw new TypeError('operação inválida');
    op = JSON.parse(JSON.stringify(op));
    if (op.type !== 'ins' && op.type !== 'del') throw new TypeError('tipo de operação desconhecido');
    this._apply(op);
  }

  _dep(op) { return op.type === 'ins' ? key(op.origin) : key(op.target); }
  _opKey(op) { return op.type === 'ins' ? 'i' + key(op.id) : 'd' + key(op.target); }

  _apply(op) {
    const dep = this._dep(op);
    if (dep !== null && !this.nodes.has(dep)) {
      const ok = this._opKey(op);
      if (this.pendingKeys.has(ok)) return;
      if (op.type === 'ins' && this.nodes.has(key(op.id))) return;
      this.pendingKeys.add(ok);
      if (!this.waiting.has(dep)) this.waiting.set(dep, new Map());
      this.waiting.get(dep).set(ok, op);
      return;
    }
    const queue = [op];
    while (queue.length) {
      const o = queue.shift();
      const added = this._integrate(o);
      if (added) {
        const w = this.waiting.get(added);
        if (w) {
          this.waiting.delete(added);
          for (const [ok, p] of w) { this.pendingKeys.delete(ok); queue.push(p); }
        }
      }
    }
  }

  // devolve a chave do nó criado (se houver)
  _integrate(op) {
    if (op.type === 'del') {
      const n = this.nodes.get(key(op.target));
      n.del = true;
      return null;
    }
    const k = key(op.id);
    if (this.nodes.has(k)) return null;
    if (op.id[0] > this.clock) this.clock = op.id[0];
    let pos = 0;
    if (op.origin) pos = this.seq.indexOf(this.nodes.get(key(op.origin))) + 1;
    while (pos < this.seq.length && gt(this.seq[pos].id, op.id)) pos++;
    const node = { id: op.id, k, ch: op.ch, del: false };
    this.seq.splice(pos, 0, node);
    this.nodes.set(k, node);
    return k;
  }
}
