const mkNode = () => ({ keys: [], vals: [], children: [], size: 0 });
const isLeaf = (n) => n.children.length === 0;
const recalc = (n) => {
  let s = n.keys.length;
  for (const c of n.children) s += c.size;
  n.size = s;
};

export class BTree {
  constructor(t = 3, compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) {
    if (!Number.isInteger(t) || t < 2) throw new RangeError('t deve ser inteiro >= 2');
    this.t = t;
    this.compare = compare;
    this.root = mkNode();
  }

  get size() { return this.root.size; }

  clear() { this.root = mkNode(); }

  // primeiro índice i com keys[i] >= key
  _lower(node, key) {
    let lo = 0, hi = node.keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.compare(node.keys[mid], key) < 0) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  _find(key) {
    let n = this.root;
    for (;;) {
      const i = this._lower(n, key);
      if (i < n.keys.length && this.compare(n.keys[i], key) === 0) return [n, i];
      if (isLeaf(n)) return null;
      n = n.children[i];
    }
  }

  get(key) { const r = this._find(key); return r ? r[0].vals[r[1]] : undefined; }
  has(key) { return this._find(key) !== null; }

  insert(key, value) {
    const f = this._find(key);
    if (f) { f[0].vals[f[1]] = value; return false; }
    const t = this.t;
    let r = this.root;
    if (r.keys.length === 2 * t - 1) {
      const s = mkNode();
      s.children.push(r);
      s.size = r.size;
      this._split(s, 0);
      this.root = s;
      r = s;
    }
    let n = r;
    for (;;) {
      n.size++;
      let i = this._lower(n, key);
      if (isLeaf(n)) {
        n.keys.splice(i, 0, key);
        n.vals.splice(i, 0, value);
        return true;
      }
      if (n.children[i].keys.length === 2 * t - 1) {
        this._split(n, i);
        if (this.compare(key, n.keys[i]) > 0) i++;
      }
      n = n.children[i];
    }
  }

  _split(parent, i) {
    const t = this.t;
    const y = parent.children[i];
    const z = mkNode();
    z.keys = y.keys.splice(t);
    z.vals = y.vals.splice(t);
    if (!isLeaf(y)) z.children = y.children.splice(t);
    const k = y.keys.pop(), v = y.vals.pop();
    recalc(y); recalc(z);
    parent.keys.splice(i, 0, k);
    parent.vals.splice(i, 0, v);
    parent.children.splice(i + 1, 0, z);
  }

  delete(key) {
    if (!this._find(key)) return false;
    this._del(this.root, key);
    const r = this.root;
    if (r.keys.length === 0 && !isLeaf(r)) this.root = r.children[0];
    return true;
  }

  // garante que children[i] tenha >= t chaves; retorna o índice do filho a descer
  _fill(n, i) {
    const t = this.t;
    const c = n.children[i];
    if (c.keys.length >= t) return i;
    const left = i > 0 ? n.children[i - 1] : null;
    const right = i < n.children.length - 1 ? n.children[i + 1] : null;
    if (left && left.keys.length >= t) {
      c.keys.unshift(n.keys[i - 1]); c.vals.unshift(n.vals[i - 1]);
      n.keys[i - 1] = left.keys.pop(); n.vals[i - 1] = left.vals.pop();
      if (!isLeaf(left)) c.children.unshift(left.children.pop());
      recalc(left); recalc(c);
      return i;
    }
    if (right && right.keys.length >= t) {
      c.keys.push(n.keys[i]); c.vals.push(n.vals[i]);
      n.keys[i] = right.keys.shift(); n.vals[i] = right.vals.shift();
      if (!isLeaf(right)) c.children.push(right.children.shift());
      recalc(right); recalc(c);
      return i;
    }
    if (left) { this._merge(n, i - 1); return i - 1; }
    this._merge(n, i);
    return i;
  }

  // funde children[i], keys[i], children[i+1]
  _merge(n, i) {
    const a = n.children[i], b = n.children[i + 1];
    a.keys.push(n.keys[i], ...b.keys);
    a.vals.push(n.vals[i], ...b.vals);
    a.children.push(...b.children);
    n.keys.splice(i, 1); n.vals.splice(i, 1); n.children.splice(i + 1, 1);
    recalc(a);
  }

  // remove key (que existe na subárvore de n)
  _del(n, key) {
    const t = this.t;
    for (;;) {
      const i = this._lower(n, key);
      const found = i < n.keys.length && this.compare(n.keys[i], key) === 0;
      if (isLeaf(n)) {
        n.keys.splice(i, 1); n.vals.splice(i, 1); n.size--;
        return;
      }
      if (found) {
        const y = n.children[i], z = n.children[i + 1];
        if (y.keys.length >= t) {
          const [pk, pv] = this._popExtreme(y, true);
          n.keys[i] = pk; n.vals[i] = pv; n.size--;
          return;
        }
        if (z.keys.length >= t) {
          const [sk, sv] = this._popExtreme(z, false);
          n.keys[i] = sk; n.vals[i] = sv; n.size--;
          return;
        }
        this._merge(n, i);
        n.size--;
        n = n.children[i];
        continue;
      }
      const j = this._fill(n, i);
      n.size--;
      n = n.children[j];
    }
  }

  // remove e retorna o máximo (max=true) ou mínimo da subárvore n (n tem >= t chaves)
  _popExtreme(n, max) {
    for (;;) {
      n.size--;
      if (isLeaf(n)) {
        return max ? [n.keys.pop(), n.vals.pop()] : [n.keys.shift(), n.vals.shift()];
      }
      const j = this._fill(n, max ? n.children.length - 1 : 0);
      n = n.children[j];
    }
  }

  entries() {
    const out = [];
    const walk = (n) => {
      for (let i = 0; i < n.keys.length; i++) {
        if (!isLeaf(n)) walk(n.children[i]);
        out.push([n.keys[i], n.vals[i]]);
      }
      if (!isLeaf(n)) walk(n.children[n.keys.length]);
    };
    walk(this.root);
    return out;
  }
  keys() { return this.entries().map((e) => e[0]); }
  values() { return this.entries().map((e) => e[1]); }

  range(lo, hi) {
    const cmp = this.compare, out = [];
    const walk = (n) => {
      const leaf = isLeaf(n), k = n.keys.length;
      const start = lo === undefined ? 0 : this._lower(n, lo);
      for (let i = start; i <= k; i++) {
        if (!leaf) walk(n.children[i]);
        if (i === k) break;
        if (hi !== undefined && cmp(n.keys[i], hi) >= 0) break;
        out.push([n.keys[i], n.vals[i]]);
      }
    };
    walk(this.root);
    return out;
  }

  min() {
    let n = this.root;
    if (n.keys.length === 0) return undefined;
    while (!isLeaf(n)) n = n.children[0];
    return [n.keys[0], n.vals[0]];
  }

  max() {
    let n = this.root;
    if (n.keys.length === 0) return undefined;
    while (!isLeaf(n)) n = n.children[n.children.length - 1];
    const k = n.keys.length - 1;
    return [n.keys[k], n.vals[k]];
  }

  rank(key) {
    let n = this.root, r = 0;
    for (;;) {
      const i = this._lower(n, key);
      if (isLeaf(n)) return r + i;
      for (let j = 0; j < i; j++) r += n.children[j].size;
      r += i;
      if (i < n.keys.length && this.compare(n.keys[i], key) === 0) return r + n.children[i].size;
      n = n.children[i];
    }
  }

  select(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.size) return undefined;
    let n = this.root;
    for (;;) {
      if (isLeaf(n)) return [n.keys[i], n.vals[i]];
      let j = 0;
      for (; j < n.keys.length; j++) {
        const cs = n.children[j].size;
        if (i < cs) break;
        i -= cs;
        if (i === 0) return [n.keys[j], n.vals[j]];
        i--;
      }
      n = n.children[j];
    }
  }
}
