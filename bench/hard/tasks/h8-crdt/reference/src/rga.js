const gt = (a, b) => a[0] !== b[0] ? a[0] > b[0] : a[1] > b[1];
const eq = (a, b) => a[0] === b[0] && a[1] === b[1];
const key = id => id[0] + '@' + id[1];
export class Replica {
  constructor(id) { this.id = id; this.counter = 0; this.elems = []; this.pos = new Map(); this.byId = new Map(); this.buf = []; this.seen = new Set(); this.deleted = new Set(); }
  _index(id) { return this.elems.findIndex(e => eq(e.id, id)); }
  _integrate(op) {
    const id = op.id; let i = op.after ? this._index(op.after) + 1 : 0;
    while (i < this.elems.length && gt(this.elems[i].id, id)) i++;
    this.elems.splice(i, 0, { id, ch: op.ch, del: this.deleted.has(key(id)) });
    this.byId.set(key(id), true);
  }
  _ready(op) { return op.type === 'insert' ? (!op.after || this.byId.has(key(op.after))) : this.byId.has(key(op.target)); }
  _do(op) {
    if (op.type === 'insert') { if (this.byId.has(key(op.id))) return; this._integrate(op); this.counter = Math.max(this.counter, op.id[0]); }
    else { const i = this._index(op.target); this.elems[i].del = true; this.deleted.add(key(op.target)); }
  }
  apply(op) {
    op = JSON.parse(JSON.stringify(op));
    const k = op.type + ':' + key(op.type === 'insert' ? op.id : op.target);
    if (this.seen.has(k)) return; 
    if (!this._ready(op)) { if (!this.buf.some(b => b.k === k)) this.buf.push({ k, op }); return; }
    this.seen.add(k); this._do(op);
    for (let progress = true; progress;) { progress = false; for (let j = 0; j < this.buf.length; j++) { const b = this.buf[j]; if (this._ready(b.op)) { this.buf.splice(j, 1); this.seen.add(b.k); this._do(b.op); progress = true; break; } } }
  }
  pending() { return this.buf.length; }
  _visible() { return this.elems.filter(e => !e.del); }
  text() { return this._visible().map(e => e.ch).join(''); }
  insert(index, ch) {
    const vis = this._visible(); if (!Number.isInteger(index) || index < 0 || index > vis.length) throw new RangeError('índice');
    if (typeof ch !== 'string' || ch.length !== 1) throw new TypeError('um caractere');
    const op = { type: 'insert', id: [this.counter + 1, this.id], after: index ? vis[index - 1].id : null, ch };
    this.apply(op); return op;
  }
  insertText(index, s) { const ops = []; for (let i = 0; i < s.length; i++) ops.push(this.insert(index + i, s[i])); return ops; }
  delete(index) {
    const vis = this._visible(); if (!Number.isInteger(index) || index < 0 || index >= vis.length) throw new RangeError('índice');
    const op = { type: 'delete', target: vis[index].id }; this.apply(op); return op;
  }
}
