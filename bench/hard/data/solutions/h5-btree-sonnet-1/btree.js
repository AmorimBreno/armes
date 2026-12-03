const mk = () => ({ keys: [], vals: [], children: [], size: 0 });
const recalc = (n) => {
  let s = n.keys.length;
  for (const c of n.children) s += c.size;
  n.size = s;
};

export class BTree {
  constructor(t = 3, compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) {
    this.t = Math.max(2, t | 0);
    this.cmp = compare;
    this.root = mk();
  }
  get size() { return this.root.size; }
  clear() { this.root = mk(); }

  // first index i with keys[i] >= key; found flag
  _find(n, key) {
    let lo = 0, hi = n.keys.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (this.cmp(n.keys[m], key) < 0) lo = m + 1; else hi = m;
    }
    return [lo, lo < n.keys.length && this.cmp(n.keys[lo], key) === 0];
  }
  _node(key) {
    let n = this.root;
    for (;;) {
      const [i, f] = this._find(n, key);
      if (f) return [n, i];
      if (!n.children.length) return null;
      n = n.children[i];
    }
  }
  get(key) { const r = this._node(key); return r ? r[0].vals[r[1]] : undefined; }
  has(key) { return this._node(key) !== null; }

  insert(key, value) {
    const r = this._node(key);
    if (r) { r[0].vals[r[1]] = value; return false; }
    const t = this.t;
    if (this.root.keys.length === 2 * t - 1) {
      const nr = mk();
      nr.children.push(this.root);
      this._split(nr, 0); recalc(nr);
      this.root = nr;
    }
    let n = this.root;
    for (;;) {
      n.size++;
      let [i] = this._find(n, key);
      if (!n.children.length) {
        n.keys.splice(i, 0, key); n.vals.splice(i, 0, value);
        return true;
      }
      if (n.children[i].keys.length === 2 * t - 1) {
        this._split(n, i);
        if (this.cmp(key, n.keys[i]) > 0) i++;
      }
      n = n.children[i];
    }
  }
  _split(p, i) {
    const t = this.t, c = p.children[i], z = mk();
    z.keys = c.keys.splice(t); z.vals = c.vals.splice(t);
    const mk_ = c.keys.pop(), mv = c.vals.pop();
    if (c.children.length) z.children = c.children.splice(t);
    recalc(c); recalc(z);
    p.keys.splice(i, 0, mk_); p.vals.splice(i, 0, mv);
    p.children.splice(i + 1, 0, z);
  }

  delete(key) {
    if (!this.has(key)) return false;
    this._del(this.root, key);
    if (this.root.keys.length === 0 && this.root.children.length) this.root = this.root.children[0];
    return true;
  }
  _merge(n, i) {
    const l = n.children[i], r = n.children[i + 1];
    l.keys.push(n.keys[i], ...r.keys);
    l.vals.push(n.vals[i], ...r.vals);
    l.children.push(...r.children);
    n.keys.splice(i, 1); n.vals.splice(i, 1); n.children.splice(i + 1, 1);
    recalc(l);
  }
  _del(n, key) {
    const t = this.t;
    let [i, f] = this._find(n, key);
    if (f) {
      if (!n.children.length) { n.keys.splice(i, 1); n.vals.splice(i, 1); }
      else if (n.children[i].keys.length >= t) {
        let c = n.children[i];
        while (c.children.length) c = c.children[c.children.length - 1];
        const k = c.keys[c.keys.length - 1];
        n.keys[i] = k; n.vals[i] = c.vals[c.vals.length - 1];
        this._del(n.children[i], k);
      } else if (n.children[i + 1].keys.length >= t) {
        let c = n.children[i + 1];
        while (c.children.length) c = c.children[0];
        const k = c.keys[0];
        n.keys[i] = k; n.vals[i] = c.vals[0];
        this._del(n.children[i + 1], k);
      } else {
        this._merge(n, i);
        this._del(n.children[i], key);
      }
    } else {
      let c = n.children[i];
      if (c.keys.length < t) {
        const L = i > 0 ? n.children[i - 1] : null;
        const R = i < n.children.length - 1 ? n.children[i + 1] : null;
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
        } else if (L) { this._merge(n, i - 1); i--; }
        else this._merge(n, i);
        c = n.children[i];
      }
      this._del(c, key);
    }
    recalc(n);
  }

  _range(n, lo, hi, out) {
    const k = n.keys, leaf = !n.children.length;
    let i = lo !== undefined ? this._find(n, lo)[0] : 0;
    for (; i <= k.length; i++) {
      if (!leaf && this._range(n.children[i], lo, hi, out)) return true;
      if (i === k.length) break;
      if (hi !== undefined && this.cmp(k[i], hi) >= 0) return true;
      out.push([k[i], n.vals[i]]);
    }
    return false;
  }
  range(lo, hi) { const out = []; this._range(this.root, lo, hi, out); return out; }
  entries() { return this.range(); }
  keys() { return this.entries().map((e) => e[0]); }
  values() { return this.entries().map((e) => e[1]); }
  min() {
    if (!this.size) return undefined;
    let n = this.root;
    while (n.children.length) n = n.children[0];
    return [n.keys[0], n.vals[0]];
  }
  max() {
    if (!this.size) return undefined;
    let n = this.root;
    while (n.children.length) n = n.children[n.children.length - 1];
    return [n.keys[n.keys.length - 1], n.vals[n.vals.length - 1]];
  }
  rank(key) {
    let n = this.root, r = 0;
    for (;;) {
      const [i, f] = this._find(n, key);
      if (!n.children.length) return r + i;
      for (let j = 0; j < i; j++) r += n.children[j].size + 1;
      if (f) return r + n.children[i].size;
      n = n.children[i];
    }
  }
  select(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.size) return undefined;
    let n = this.root;
    for (;;) {
      if (!n.children.length) return [n.keys[i], n.vals[i]];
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
