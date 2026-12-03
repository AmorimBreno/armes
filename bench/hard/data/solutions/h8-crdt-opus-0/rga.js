// RGA (Replicated Growable Array) com relógio de Lamport.
// insert: { type: 'ins', id: [counter, replica], after: id|null, ch }
// delete: { type: 'del', id: [counter, replica] }

const key = (id) => (id ? id[0] + '@' + id[1] : 'root');
const cmp = (a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);

export class Replica {
  constructor(id) {
    if (typeof id !== 'string' || !id) throw new TypeError('id da réplica inválido');
    this.id = id;
    this.clock = 0;
    this.seq = [];            // nós em ordem do documento (inclui lápides)
    this.nodes = new Map();   // key -> nó
    this.deleted = new Set(); // keys removidas (mesmo antes do insert chegar não conta; delete espera)
    this.waiting = new Map(); // key da dependência -> Map(opKey -> op)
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

  // índice no seq do i-ésimo visível (i em [0, len)); -1 se não existir
  _visibleAt(i) {
    let c = 0;
    for (let k = 0; k < this.seq.length; k++) {
      if (!this.seq[k].del) { if (c === i) return k; c++; }
    }
    return -1;
  }

  insert(index, ch) {
    if (typeof ch !== 'string' || ch.length !== 1) throw new TypeError('insert recebe exatamente um caractere');
    if (!Number.isInteger(index) || index < 0 || index > this.length) throw new RangeError('índice fora do intervalo');
    let after = null;
    if (index > 0) after = this.seq[this._visibleAt(index - 1)].id;
    const op = { type: 'ins', id: [this.clock + 1, this.id], after, ch };
    this.apply(op);
    return JSON.parse(JSON.stringify(op));
  }

  insertText(index, str) {
    if (typeof str !== 'string') throw new TypeError('texto inválido');
    if (!Number.isInteger(index) || index < 0 || index > this.length) throw new RangeError('índice fora do intervalo');
    const ops = [];
    for (let i = 0; i < str.length; i++) ops.push(this.insert(index + i, str[i]));
    return ops;
  }

  delete(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.length) throw new RangeError('índice fora do intervalo');
    const n = this.seq[this._visibleAt(index)];
    const op = { type: 'del', id: [n.id[0], n.id[1]] };
    this.apply(op);
    return op;
  }

  apply(op) {
    if (!op || typeof op !== 'object') throw new TypeError('operação inválida');
    if (!this._tryApply(op)) return;
    // aplica em cascata o que dependia
    const queue = [op];
    while (queue.length) {
      const done = queue.pop();
      if (done.type !== 'ins') continue;
      const k = key(done.id);
      const w = this.waiting.get(k);
      if (!w) continue;
      this.waiting.delete(k);
      for (const [ok, o] of w) {
        this.pendingKeys.delete(ok);
        if (this._tryApply(o)) queue.push(o);
      }
    }
  }

  _opKey(op) { return op.type + ':' + key(op.id); }

  _park(dep, op) {
    const ok = this._opKey(op);
    if (this.pendingKeys.has(ok)) return;
    this.pendingKeys.add(ok);
    let w = this.waiting.get(dep);
    if (!w) this.waiting.set(dep, (w = new Map()));
    w.set(ok, op);
  }

  // true se aplicou agora (efeito novo)
  _tryApply(op) {
    if (op.type === 'ins') {
      const k = key(op.id);
      if (this.nodes.has(k)) return false;
      if (op.after && !this.nodes.has(key(op.after))) { this._park(key(op.after), op); return false; }
      const id = [op.id[0], op.id[1]];
      const node = { id, ch: op.ch, del: false };
      let pos = 0;
      if (op.after) pos = this.seq.indexOf(this.nodes.get(key(op.after))) + 1;
      while (pos < this.seq.length && cmp(this.seq[pos].id, id) > 0) pos++;
      this.seq.splice(pos, 0, node);
      this.nodes.set(k, node);
      if (id[0] > this.clock) this.clock = id[0];
      return true;
    }
    if (op.type === 'del') {
      const k = key(op.id);
      const n = this.nodes.get(k);
      if (!n) { this._park(k, op); return false; }
      if (n.del) return false;
      n.del = true;
      return true;
    }
    throw new TypeError('tipo de operação desconhecido');
  }
}
