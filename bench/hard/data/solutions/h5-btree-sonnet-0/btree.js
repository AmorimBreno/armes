class Node {
  constructor() { this.keys = []; this.vals = []; this.children = []; this.size = 0; }
  get leaf() { return this.children.length === 0; }
}
const recalc = (n) => {
  let s = n.keys.length;
  for (const c of n.children) s += c.size;
  n.size = s;
};

export class BTree {
  constructor(t = 3, compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) {
    this.t = Math.max(2, t | 0);
    this.cmp = compare;
    this.root = new Node();
  }
  get size() { return this.root.size; }
  clear() { this.root = new Node(); }

  _find(key) {
    let n = this.root;
    while (n) {
      const { i, eq } = this._pos(n, key);
      if (eq) return [n, i];
      if (n.leaf) return null;
      n = n.children[i];
    }
    return null;
  }
  _pos(n, key) {
    let lo = 0, hi = n.keys.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      const c = this.cmp(n.keys[m], key);
      if (c < 0) lo = m + 1; else hi = m;
    }
    return { i: lo, eq: lo < n.keys.length && this.cmp(n.keys[lo], key) === 0 };
  }
  get(key) { const r = this._find(key); return r ? r[0].vals[r[1]] : undefined; }
  has(key) { return this._find(key) !== null; }

  insert(key, value) {
    const r = this._find(key);
    if (r) { r[0].vals[r[1]] = value; return false; }
    const t = this.t;
    if (this.root.keys.length === 2 * t - 1) {
      const nr = new Node();
      nr.children.push(this.root);
      this._split(nr, 0);
      this.root = nr;
    }
    this._insertNonFull(this.root, key, value);
    return true;
  }
  _split(p, i) {
    const t = this.t, y = p.children[i], z = new Node();
    z.keys = y.keys.splice(t);
    z.vals = y.vals.splice(t);
    if (!y.leaf) z.children = y.children.splice(t);
    const mk = y.keys.pop(), mv = y.vals.pop();
    recalc(y); recalc(z);
    p.keys.splice(i, 0, mk); p.vals.splice(i, 0, mv);
    p.children.splice(i + 1, 0, z);
    recalc(p);
  }
  _insertNonFull(n, key, value) {
    const { i } = this._pos(n, key);
    if (n.leaf) {
      n.keys.splice(i, 0, key); n.vals.splice(i, 0, value); n.size++;
      return;
    }
    let j = i;
    if (n.children[j].keys.length === 2 * this.t - 1) {
      this._split(n, j);
      if (this.cmp(key, n.keys[j]) > 0) j++;
    }
    this._insertNonFull(n.children[j], key, value);
    n.size++;
  }

  delete(key) {
    if (!this.has(key)) return false;
    this._delete(this.root, key);
    if (this.root.keys.length === 0 && this.root.children.length) this.root = this.root.children[0];
    return true;
  }
  _merge(n, i) {
    const a = n.children[i], b = n.children[i + 1];
    a.keys.push(n.keys[i], ...b.keys);
    a.vals.push(n.vals[i], ...b.vals);
    a.children.push(...b.children);
    n.keys.splice(i, 1); n.vals.splice(i, 1); n.children.splice(i + 1, 1);
    recalc(a);
  }
  _ensure(n, i) {
    const t = this.t, c = n.children[i];
    if (c.keys.length >= t) return i;
    const L = i > 0 ? n.children[i - 1] : null, R = i < n.children.length - 1 ? n.children[i + 1] : null;
    if (L && L.keys.length >= t) {
      c.keys.unshift(n.keys[i - 1]); c.vals.unshift(n.vals[i - 1]);
      n.keys[i - 1] = L.keys.pop(); n.vals[i - 1] = L.vals.pop();
      if (!L.leaf) c.children.unshift(L.children.pop());
      recalc(L); recalc(c);
      return i;
    }
    if (R && R.keys.length >= t) {
      c.keys.push(n.keys[i]); c.vals.push(n.vals[i]);
      n.keys[i] = R.keys.shift(); n.vals[i] = R.vals.shift();
      if (!R.leaf) c.children.push(R.children.shift());
      recalc(R); recalc(c);
      return i;
    }
    if (R) { this._merge(n, i); return i; }
    this._merge(n, i - 1); return i - 1;
  }
  _delete(n, key) {
    const t = this.t;
    const { i, eq } = this._pos(n, key);
    if (eq) {
      if (n.leaf) { n.keys.splice(i, 1); n.vals.splice(i, 1); n.size--; return; }
      if (n.children[i].keys.length >= t) {
        let m = n.children[i]; while (!m.leaf) m = m.children[m.children.length - 1];
        const k = m.keys[m.keys.length - 1];
        n.keys[i] = k; n.vals[i] = m.vals[m.vals.length - 1];
        this._delete(n.children[i], k);
      } else if (n.children[i + 1].keys.length >= t) {
        let m = n.children[i + 1]; while (!m.leaf) m = m.children[0];
        const k = m.keys[0];
        n.keys[i] = k; n.vals[i] = m.vals[0];
        this._delete(n.children[i + 1], k);
      } else {
        this._merge(n, i);
        this._delete(n.children[i], key);
      }
      recalc(n);
      return;
    }
    const j = this._ensure(n, i);
    this._delete(n.children[j], key);
    recalc(n);
  }

  _walk(n, out, f) {
    for (let i = 0; i < n.keys.length; i++) {
      if (!n.leaf) this._walk(n.children[i], out, f);
      out.push(f(n, i));
    }
    if (!n.leaf) this._walk(n.children[n.keys.length], out, f);
    return out;
  }
  entries() { return this._walk(this.root, [], (n, i) => [n.keys[i], n.vals[i]]); }
  keys() { return this._walk(this.root, [], (n, i) => n.keys[i]); }
  values() { return this._walk(this.root, [], (n, i) => n.vals[i]); }

  range(lo, hi) {
    const out = [];
    const rec = (n) => {
      const len = n.keys.length;
      let i = lo === undefined ? 0 : this._pos(n, lo).i;
      for (; i < len; i++) {
        if (!n.leaf) rec(n.children[i]);
        if (hi !== undefined && this.cmp(n.keys[i], hi) >= 0) return;
        out.push([n.keys[i], n.vals[i]]);
      }
      if (!n.leaf) rec(n.children[len]);
    };
    rec(this.root);
    return out;
  }
  min() {
    if (!this.size) return undefined;
    let n = this.root; while (!n.leaf) n = n.children[0];
    return [n.keys[0], n.vals[0]];
  }
  max() {
    if (!this.size) return undefined;
    let n = this.root; while (!n.leaf) n = n.children[n.children.length - 1];
    const k = n.keys.length - 1;
    return [n.keys[k], n.vals[k]];
  }
  rank(key) {
    let n = this.root, r = 0;
    while (n) {
      const { i } = this._pos(n, key);
      r += i;
      if (n.leaf) break;
      for (let j = 0; j < i; j++) r += n.children[j].size;
      n = n.children[i];
    }
    return r;
  }
  select(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.size) return undefined;
    let n = this.root;
    for (;;) {
      if (n.leaf) return [n.keys[i], n.vals[i]];
      let j = 0;
      for (; j < n.keys.length; j++) {
        const s = n.children[j].size;
        if (i < s) break;
        i -= s;
        if (i === 0) return [n.keys[j], n.vals[j]];
        i--;
      }
      n = n.children[j];
    }
  }
}
