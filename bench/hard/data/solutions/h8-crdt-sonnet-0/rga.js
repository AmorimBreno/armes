export class Replica {
  constructor(id) {
    this.id = String(id);
    this.clock = 0;
    this.nodes = [];          // ordem do documento (inclui removidos)
    this.map = new Map();     // key -> nó
    this.wait = new Map();    // key da op -> op pendente
  }
  static key(c, r) { return c + '@' + r; }
  static cmp(c1, r1, c2, r2) { return c1 !== c2 ? c1 - c2 : (r1 < r2 ? -1 : r1 > r2 ? 1 : 0); }
  text() { let s = ''; for (const n of this.nodes) if (!n.del) s += n.ch; return s; }
  pending() { return this.wait.size; }
  _visibleLen() { let k = 0; for (const n of this.nodes) if (!n.del) k++; return k; }
  _nth(i) { let k = 0; for (let p = 0; p < this.nodes.length; p++) if (!this.nodes[p].del) { if (k === i) return p; k++; } return -1; }
  insert(i, ch) {
    if (typeof ch !== 'string' || ch.length !== 1) throw new TypeError('um caractere');
    const len = this._visibleLen();
    if (!Number.isInteger(i) || i < 0 || i > len) throw new RangeError('índice fora do intervalo');
    let origin = null;
    if (i > 0) { const n = this.nodes[this._nth(i - 1)]; origin = { c: n.c, r: n.r }; }
    const op = { t: 'i', c: ++this.clock, r: this.id, o: origin, ch };
    this.apply(op);
    return op;
  }
  insertText(i, s) {
    const ops = [];
    for (let k = 0; k < s.length; k++) ops.push(this.insert(i + k, s[k]));
    return ops;
  }
  delete(i) {
    const len = this._visibleLen();
    if (!Number.isInteger(i) || i < 0 || i >= len) throw new RangeError('índice fora do intervalo');
    const n = this.nodes[this._nth(i)];
    const op = { t: 'd', c: n.c, r: n.r };
    this.apply(op);
    return op;
  }
  apply(op) {
    if (!this._try(op)) {
      const k = (op.t === 'i' ? 'i' : 'd') + Replica.key(op.c, op.r);
      this.wait.set(k, op);
      return;
    }
    let progress = true;
    while (progress && this.wait.size) {
      progress = false;
      for (const [k, p] of [...this.wait]) {
        if (this._try(p)) { this.wait.delete(k); progress = true; }
      }
    }
  }
  _try(op) {
    const key = Replica.key(op.c, op.r);
    if (op.t === 'd') {
      const n = this.map.get(key);
      if (!n) return false;
      n.del = true;
      return true;
    }
    if (this.map.has(key)) return true;
    let pos = 0;
    if (op.o) {
      const on = this.map.get(Replica.key(op.o.c, op.o.r));
      if (!on) return false;
      pos = this.nodes.indexOf(on) + 1;
    }
    while (pos < this.nodes.length) {
      const m = this.nodes[pos];
      if (Replica.cmp(m.c, m.r, op.c, op.r) > 0) pos++; else break;
    }
    const node = { c: op.c, r: op.r, ch: op.ch, del: false };
    this.nodes.splice(pos, 0, node);
    this.map.set(key, node);
    if (op.c > this.clock) this.clock = op.c;
    return true;
  }
}
