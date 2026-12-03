const key = (id) => id[0] + '@' + id[1];
const gt = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);

export class Replica {
  constructor(id) {
    this.id = String(id);
    this.clock = 0;
    this.nodes = [];          // sequência com tombstones
    this.map = new Map();     // key -> node
    this.waiting = new Map(); // key da op -> op
  }
  _visible() { return this.nodes.filter((n) => !n.del); }
  text() { let s = ''; for (const n of this.nodes) if (!n.del) s += n.ch; return s; }
  pending() { return this.waiting.size; }
  _nth(i) {
    let k = -1;
    for (let j = 0; j < this.nodes.length; j++) if (!this.nodes[j].del && ++k === i) return j;
    return -1;
  }
  _len() { let k = 0; for (const n of this.nodes) if (!n.del) k++; return k; }
  insert(i, ch) {
    if (!Number.isInteger(i) || i < 0 || i > this._len()) throw new RangeError('índice inválido');
    ch = String(ch);
    if (ch.length !== 1) throw new RangeError('um caractere por insert');
    let after = null;
    if (i > 0) after = this.nodes[this._nth(i - 1)].id;
    const op = { t: 'i', id: [++this.clock, this.id], after, ch };
    this.apply(op);
    return op;
  }
  insertText(i, s) {
    const ops = [];
    let k = i;
    for (const ch of String(s)) {
      // um code unit por vez
      for (let u = 0; u < ch.length; u++) ops.push(this.insert(k++, ch[u]));
    }
    return ops;
  }
  delete(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this._len()) throw new RangeError('índice inválido');
    const op = { t: 'd', id: this.nodes[this._nth(i)].id };
    this.apply(op);
    return op;
  }
  apply(op) {
    const o = JSON.parse(JSON.stringify(op));
    if (this._try(o)) {
      let progress = true;
      while (progress && this.waiting.size) {
        progress = false;
        for (const [k, p] of [...this.waiting]) {
          if (this._try(p)) { this.waiting.delete(k); progress = true; }
        }
      }
    } else {
      this.waiting.set(o.t + key(o.id), o);
    }
  }
  // true se aplicada (ou duplicada); false se faltam dependências
  _try(op) {
    const k = key(op.id);
    if (op.t === 'd') {
      const n = this.map.get(k);
      if (!n) return false;
      n.del = true;
      return true;
    }
    if (this.map.has(k)) return true;
    let pos = 0;
    if (op.after) {
      const p = this.map.get(key(op.after));
      if (!p) return false;
      pos = this.nodes.indexOf(p) + 1;
    }
    while (pos < this.nodes.length && gt(this.nodes[pos].id, op.id)) pos++;
    const node = { id: op.id, ch: op.ch, del: false };
    this.nodes.splice(pos, 0, node);
    this.map.set(k, node);
    if (op.id[0] > this.clock) this.clock = op.id[0];
    return true;
  }
}
