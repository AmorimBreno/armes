const mk = leaf => ({ keys: [], vals: [], children: [], size: 0 });
const recalc = n => { let s = n.keys.length; for (const c of n.children) s += c.size; n.size = s; };
export class BTree {
  constructor(t = 3, compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) { this.t = t; this.cmp = compare; this.root = mk(); }
  get size() { return this.root.size; }
  clear() { this.root = mk(); }
  _find(n, k) { let lo = 0, hi = n.keys.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.cmp(n.keys[m], k) < 0) lo = m + 1; else hi = m; } return lo; }
  _locate(k) {
    let n = this.root;
    for (;;) { const i = this._find(n, k); if (i < n.keys.length && this.cmp(n.keys[i], k) === 0) return [n, i]; if (!n.children.length) return null; n = n.children[i]; }
  }
  get(k) { const r = this._locate(k); return r ? r[0].vals[r[1]] : undefined; }
  has(k) { return this._locate(k) !== null; }
  _split(p, i) {
    const t = this.t, y = p.children[i], z = mk();
    z.keys = y.keys.splice(t); z.vals = y.vals.splice(t);
    const mk_ = y.keys.pop(), mv = y.vals.pop();
    if (y.children.length) z.children = y.children.splice(t);
    recalc(y); recalc(z);
    p.keys.splice(i, 0, mk_); p.vals.splice(i, 0, mv); p.children.splice(i + 1, 0, z);
  }
  insert(k, v) {
    const r = this._locate(k);
    if (r) { r[0].vals[r[1]] = v; return false; }
    if (this.root.keys.length === 2 * this.t - 1) { const nr = mk(); nr.children.push(this.root); recalc(nr); this.root = nr; this._split(nr, 0); }
    let n = this.root;
    for (;;) {
      n.size++;
      let i = this._find(n, k);
      if (!n.children.length) { n.keys.splice(i, 0, k); n.vals.splice(i, 0, v); return true; }
      if (n.children[i].keys.length === 2 * this.t - 1) { this._split(n, i); if (this.cmp(k, n.keys[i]) > 0) i++; }
      n = n.children[i];
    }
  }
  delete(k) {
    if (!this.has(k)) return false;
    this._del(this.root, k);
    if (!this.root.keys.length && this.root.children.length) this.root = this.root.children[0];
    return true;
  }
  _max(n) { while (n.children.length) n = n.children[n.children.length - 1]; return [n.keys[n.keys.length - 1], n.vals[n.vals.length - 1]]; }
  _min(n) { while (n.children.length) n = n.children[0]; return [n.keys[0], n.vals[0]]; }
  _merge(n, i) { // junta children[i], keys[i], children[i+1]
    const a = n.children[i], b = n.children[i + 1];
    a.keys.push(n.keys[i], ...b.keys); a.vals.push(n.vals[i], ...b.vals); a.children.push(...b.children);
    n.keys.splice(i, 1); n.vals.splice(i, 1); n.children.splice(i + 1, 1); recalc(a);
  }
  _del(n, k) {
    const t = this.t; let i = this._find(n, k);
    const found = i < n.keys.length && this.cmp(n.keys[i], k) === 0;
    if (found) {
      if (!n.children.length) { n.keys.splice(i, 1); n.vals.splice(i, 1); }
      else if (n.children[i].keys.length >= t) { const [pk, pv] = this._max(n.children[i]); n.keys[i] = pk; n.vals[i] = pv; this._del(n.children[i], pk); }
      else if (n.children[i + 1].keys.length >= t) { const [sk, sv] = this._min(n.children[i + 1]); n.keys[i] = sk; n.vals[i] = sv; this._del(n.children[i + 1], sk); }
      else { this._merge(n, i); this._del(n.children[i], k); }
    } else {
      if (n.children[i].keys.length === t - 1) {
        const c = n.children[i], L = i > 0 ? n.children[i - 1] : null, R = i < n.children.length - 1 ? n.children[i + 1] : null;
        if (L && L.keys.length >= t) {
          c.keys.unshift(n.keys[i - 1]); c.vals.unshift(n.vals[i - 1]);
          n.keys[i - 1] = L.keys.pop(); n.vals[i - 1] = L.vals.pop();
          if (L.children.length) c.children.unshift(L.children.pop());
          recalc(L); recalc(c);
        } else if (R && R.keys.length >= t) {
          c.keys.push(n.keys[i]); c.vals.push(n.vals[i]);
          n.keys[i] = R.keys.shift(); n.vals[i] = R.vals.shift();
          if (R.children.length) c.children.push(R.children.shift());
          recalc(R); recalc(c);
        } else if (R) this._merge(n, i);
        else { this._merge(n, i - 1); i--; }
      }
      this._del(n.children[i], k);
    }
    recalc(n);
  }
  rank(k) {
    let n = this.root, r = 0;
    for (;;) {
      const i = this._find(n, k);
      for (let j = 0; j < i; j++) r += 1 + (n.children.length ? n.children[j].size : 0);
      if (i < n.keys.length && this.cmp(n.keys[i], k) === 0) return r + (n.children.length ? n.children[i].size : 0);
      if (!n.children.length) return r;
      n = n.children[i];
    }
  }
  select(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.size) return undefined;
    let n = this.root;
    for (;;) {
      if (!n.children.length) return [n.keys[i], n.vals[i]];
      let j = 0, moved = false;
      for (; j < n.keys.length; j++) {
        const cs = n.children[j].size;
        if (i < cs) { n = n.children[j]; moved = true; break; }
        i -= cs;
        if (i === 0) return [n.keys[j], n.vals[j]];
        i--;
      }
      if (!moved) n = n.children[j];
    }
  }
  entries() { const out = []; const w = n => { for (let i = 0; i < n.keys.length; i++) { if (n.children.length) w(n.children[i]); out.push([n.keys[i], n.vals[i]]); } if (n.children.length) w(n.children[n.keys.length]); }; w(this.root); return out; }
  keys() { return this.entries().map(e => e[0]); }
  values() { return this.entries().map(e => e[1]); }
  range(lo, hi) {
    const out = [], c = this.cmp;
    const w = n => {
      for (let i = 0; i <= n.keys.length; i++) {
        const skipLeft = lo !== undefined && i < n.keys.length && c(n.keys[i], lo) < 0;
        if (n.children.length && !skipLeft) w(n.children[i]);
        if (i === n.keys.length) break;
        if (hi !== undefined && c(n.keys[i], hi) >= 0) return;
        if (lo === undefined || c(n.keys[i], lo) >= 0) out.push([n.keys[i], n.vals[i]]);
      }
    };
    w(this.root); return out;
  }
  min() { return this.size ? this._min(this.root) : undefined; }
  max() { return this.size ? this._max(this.root) : undefined; }
}
