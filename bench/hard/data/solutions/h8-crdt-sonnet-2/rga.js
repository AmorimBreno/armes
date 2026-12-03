export class Replica {
  constructor(id) {
    this.id = String(id);
    this.clock = 0;
    this.nodes = [];          // sequência RGA, inclui tombstones
    this.byId = new Map();    // id -> nó
    this.waiting = new Map(); // id dependência -> ops
    this.npending = 0;
    this.seenDel = new Set();
  }
  static _gt(a, b) { return a.c !== b.c ? a.c > b.c : a.r > b.r; }
  _visibleIndexToPos(i) { // posição no array do i-ésimo visível
    let k = -1;
    for (let p = 0; p < this.nodes.length; p++) {
      if (!this.nodes[p].del && ++k === i) return p;
    }
    return -1;
  }
  length() { let n = 0; for (const x of this.nodes) if (!x.del) n++; return n; }
  insert(i, ch) {
    if (!Number.isInteger(i) || i < 0 || i > this.length()) throw new RangeError('índice inválido');
    if (typeof ch !== 'string' || ch.length !== 1) throw new RangeError('um caractere por insert');
    const after = i === 0 ? null : this.nodes[this._visibleIndexToPos(i - 1)].key;
    const c = ++this.clock;
    const op = { type: 'insert', id: `${c}@${this.id}`, after, ch };
    this.apply(op);
    return op;
  }
  insertText(i, s) {
    const ops = [];
    let k = i;
    for (const ch of String(s)) { // por code unit
      void ch;
    }
    for (let j = 0; j < s.length; j++) ops.push(this.insert(k++, s[j]));
    return ops;
  }
  delete(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.length()) throw new RangeError('índice inválido');
    const node = this.nodes[this._visibleIndexToPos(i)];
    const op = { type: 'delete', id: node.key };
    this.apply(op);
    return op;
  }
  _parse(key) {
    const k = key.indexOf('@');
    return { c: Number(key.slice(0, k)), r: key.slice(k + 1) };
  }
  apply(op) {
    if (!op || typeof op !== 'object') return;
    if (op.type === 'insert') {
      if (this.byId.has(op.id)) return;
      if (op.after !== null && !this.byId.has(op.after)) return this._wait(op.after, op);
      this._integrate(op);
    } else if (op.type === 'delete') {
      const n = this.byId.get(op.id);
      if (!n) { if (!this.seenDel.has(op)) return this._wait(op.id, op); return; }
      n.del = true;
    }
  }
  _wait(dep, op) {
    let l = this.waiting.get(dep);
    if (!l) this.waiting.set(dep, l = []);
    l.push(op); this.npending++;
  }
  _integrate(op) {
    const stack = [op];
    while (stack.length) {
      const o = stack.pop();
      if (o.type === 'delete') {
        const n = this.byId.get(o.id); if (n) n.del = true; continue;
      }
      if (this.byId.has(o.id)) continue;
      const { c, r } = this._parse(o.id);
      const me = { c, r };
      if (c > this.clock) this.clock = c;
      let p = 0;
      if (o.after !== null) p = this.nodes.indexOf(this.byId.get(o.after)) + 1;
      while (p < this.nodes.length && Replica._gt(this.nodes[p], me)) p++;
      const node = { key: o.id, c, r, ch: o.ch, del: false };
      this.nodes.splice(p, 0, node);
      this.byId.set(o.id, node);
      const w = this.waiting.get(o.id);
      if (w) { this.waiting.delete(o.id); this.npending -= w.length; stack.push(...w); }
    }
  }
  text() { let s = ''; for (const n of this.nodes) if (!n.del) s += n.ch; return s; }
  pending() { return this.npending; }
}
