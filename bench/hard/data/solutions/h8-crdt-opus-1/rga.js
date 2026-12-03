// RGA (Replicated Growable Array) com relógio de Lamport.
// Cada caractere tem id [contador, réplica]; inserção referencia o caractere âncora
// (à esquerda). Irmãos com a mesma âncora são ordenados por id decrescente, o que
// garante convergência e evita intercalação de trechos digitados em sequência.

const key = (id) => id[0] + ':' + id[1];
const gt = (a, b) => a[0] !== b[0] ? a[0] > b[0] : a[1] > b[1];

export class Replica {
  constructor(id) {
    if (typeof id !== 'string' || !id) throw new TypeError('id da réplica deve ser string não vazia');
    this.id = id;
    this.clock = 0;
    this.nodes = [];            // ordem do documento (inclui tombstones)
    this.byId = new Map();      // key -> node
    this.waiting = new Map();   // key da dependência -> [ops]
    this.pendingKeys = new Set();
  }

  _visibleIndexToPos(i) {
    let seen = 0;
    for (let p = 0; p < this.nodes.length; p++) {
      if (!this.nodes[p].deleted) { if (seen === i) return p; seen++; }
    }
    return -1;
  }

  _length() {
    let n = 0; for (const x of this.nodes) if (!x.deleted) n++; return n;
  }

  insert(i, ch) {
    if (typeof ch !== 'string' || ch.length !== 1) throw new TypeError('insert recebe exatamente um caractere');
    if (!Number.isInteger(i) || i < 0 || i > this._length()) throw new RangeError('índice fora do intervalo');
    let after = null;
    if (i > 0) after = this.nodes[this._visibleIndexToPos(i - 1)].id;
    const op = { type: 'ins', id: [++this.clock, this.id], after, ch };
    this.apply(op);
    return JSON.parse(JSON.stringify(op));
  }

  insertText(i, str) {
    if (typeof str !== 'string') throw new TypeError('texto deve ser string');
    if (!Number.isInteger(i) || i < 0 || i > this._length()) throw new RangeError('índice fora do intervalo');
    const ops = [];
    for (let k = 0; k < str.length; k++) ops.push(this.insert(i + k, str[k]));
    return ops;
  }

  delete(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this._length()) throw new RangeError('índice fora do intervalo');
    const node = this.nodes[this._visibleIndexToPos(i)];
    const op = { type: 'del', target: [node.id[0], node.id[1]] };
    this.apply(op);
    return JSON.parse(JSON.stringify(op));
  }

  apply(op) {
    if (!op || typeof op !== 'object') throw new TypeError('operação inválida');
    if (op.type === 'ins') {
      const k = key(op.id);
      if (this.byId.has(k) || this.pendingKeys.has('i' + k)) return;
      if (op.after && !this.byId.has(key(op.after))) {
        this._wait(key(op.after), 'i' + k, op);
        return;
      }
      this._integrate(op);
    } else if (op.type === 'del') {
      const tk = key(op.target);
      const node = this.byId.get(tk);
      if (!node) { if (!this.pendingKeys.has('d' + tk)) this._wait(tk, 'd' + tk, op); return; }
      node.deleted = true;
    } else {
      throw new TypeError('tipo de operação desconhecido');
    }
  }

  _wait(depKey, pk, op) {
    this.pendingKeys.add(pk);
    let list = this.waiting.get(depKey);
    if (!list) this.waiting.set(depKey, list = []);
    list.push({ pk, op });
  }

  _integrate(op) {
    const stack = [op];
    while (stack.length) {
      const o = stack.pop();
      const id = [o.id[0], String(o.id[1])];
      const k = key(id);
      if (this.byId.has(k)) continue;
      if (id[0] > this.clock) this.clock = id[0];
      let p = 0;
      if (o.after) p = this.nodes.indexOf(this.byId.get(key(o.after))) + 1;
      while (p < this.nodes.length && gt(this.nodes[p].id, id)) p++;
      const node = { id, ch: o.ch, deleted: false };
      this.nodes.splice(p, 0, node);
      this.byId.set(k, node);
      const list = this.waiting.get(k);
      if (list) {
        this.waiting.delete(k);
        for (const { pk, op: w } of list) {
          this.pendingKeys.delete(pk);
          if (w.type === 'del') node.deleted = true;
          else stack.push(w);
        }
      }
    }
  }

  text() {
    let s = ''; for (const x of this.nodes) if (!x.deleted) s += x.ch; return s;
  }

  pending() { return this.pendingKeys.size; }
}
