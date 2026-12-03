const mk = (leaf = true) => ({ keys: [], vals: [], children: [], size: 0, leaf });

function recompute(n) {
  let s = n.keys.length;
  for (const c of n.children) s += c.size;
  n.size = s;
}

export class BTree {
  constructor(t = 3, compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) {
    if (!Number.isInteger(t) || t < 2) throw new RangeError('t deve ser inteiro >= 2');
    this.t = t;
    this.compare = compare;
    this.root = mk();
  }

  get size() { return this.root.size; }
  clear() { this.root = mk(); }

  // primeiro índice i com keys[i] >= key
  _lb(n, key) {
    let lo = 0, hi = n.keys.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (this.compare(n.keys[m], key) < 0) lo = m + 1; else hi = m;
    }
    return lo;
  }

  _find(key) {
    let n = this.root;
    for (;;) {
      const i = this._lb(n, key);
      if (i < n.keys.length && this.compare(n.keys[i], key) === 0) return [n, i];
      if (n.leaf) return null;
      n = n.children[i];
    }
  }

  get(key) { const f = this._find(key); return f ? f[0].vals[f[1]] : undefined; }
  has(key) { return this._find(key) !== null; }

  _split(x, i) {
    const t = this.t, y = x.children[i], z = mk(y.leaf);
    z.keys = y.keys.splice(t);
    z.vals = y.vals.splice(t);
    if (!y.leaf) z.children = y.children.splice(t);
    const k = y.keys.pop(), v = y.vals.pop();
    x.keys.splice(i, 0, k);
    x.vals.splice(i, 0, v);
    x.children.splice(i + 1, 0, z);
    recompute(y); recompute(z);
  }

  insert(key, value) {
    const f = this._find(key);
    if (f) { f[0].vals[f[1]] = value; return false; }
    const t = this.t;
    let r = this.root;
    if (r.keys.length === 2 * t - 1) {
      const s = mk(false);
      s.children.push(r);
      s.size = r.size;
      this.root = s;
      this._split(s, 0);
      r = s;
    }
    let x = r;
    for (;;) {
      x.size++;
      let i = this._lb(x, key);
      if (x.leaf) { x.keys.splice(i, 0, key); x.vals.splice(i, 0, value); return true; }
      if (x.children[i].keys.length === 2 * t - 1) {
        this._split(x, i);
        if (this.compare(key, x.keys[i]) > 0) i++;
      }
      x = x.children[i];
    }
  }

  // funde children[i], keys[i], children[i+1]
  _merge(x, i) {
    const y = x.children[i], z = x.children[i + 1];
    y.keys.push(x.keys[i], ...z.keys);
    y.vals.push(x.vals[i], ...z.vals);
    if (!y.leaf) y.children.push(...z.children);
    x.keys.splice(i, 1); x.vals.splice(i, 1); x.children.splice(i + 1, 1);
    y.size += 1 + z.size;
  }

  delete(key) {
    if (!this.has(key)) return false;
    this._del(this.root, key);
    const r = this.root;
    if (r.keys.length === 0 && !r.leaf) this.root = r.children[0];
    return true;
  }

  _del(x, key) {
    const t = this.t, cmp = this.compare;
    for (;;) {
      let i = this._lb(x, key);
      const found = i < x.keys.length && cmp(x.keys[i], key) === 0;
      x.size--;
      if (x.leaf) { x.keys.splice(i, 1); x.vals.splice(i, 1); return; }
      if (found) {
        const y = x.children[i], z = x.children[i + 1];
        if (y.keys.length >= t) {
          let p = y; while (!p.leaf) p = p.children[p.children.length - 1];
          const pk = p.keys[p.keys.length - 1], pv = p.vals[p.vals.length - 1];
          x.keys[i] = pk; x.vals[i] = pv; key = pk; x = y; continue;
        }
        if (z.keys.length >= t) {
          let s = z; while (!s.leaf) s = s.children[0];
          const sk = s.keys[0], sv = s.vals[0];
          x.keys[i] = sk; x.vals[i] = sv; key = sk; x = z; continue;
        }
        this._merge(x, i);
        x = y; continue;
      }
      let c = x.children[i];
      if (c.keys.length === t - 1) {
        const l = i > 0 ? x.children[i - 1] : null;
        const r = i < x.children.length - 1 ? x.children[i + 1] : null;
        if (l && l.keys.length >= t) {
          c.keys.unshift(x.keys[i - 1]); c.vals.unshift(x.vals[i - 1]);
          x.keys[i - 1] = l.keys.pop(); x.vals[i - 1] = l.vals.pop();
          if (!c.leaf) c.children.unshift(l.children.pop());
          recompute(l); recompute(c);
        } else if (r && r.keys.length >= t) {
          c.keys.push(x.keys[i]); c.vals.push(x.vals[i]);
          x.keys[i] = r.keys.shift(); x.vals[i] = r.vals.shift();
          if (!c.leaf) c.children.push(r.children.shift());
          recompute(r); recompute(c);
        } else if (r) {
          this._merge(x, i);
        } else {
          this._merge(x, i - 1);
          c = x.children[i - 1];
        }
      }
      x = c;
    }
  }

  _walk(n, out, f) {
    for (let i = 0; i < n.keys.length; i++) {
      if (!n.leaf) this._walk(n.children[i], out, f);
      out.push(f(n.keys[i], n.vals[i]));
    }
    if (!n.leaf) this._walk(n.children[n.keys.length], out, f);
    return out;
  }
  entries() { return this._walk(this.root, [], (k, v) => [k, v]); }
  keys() { return this._walk(this.root, [], (k) => k); }
  values() { return this._walk(this.root, [], (k, v) => v); }

  range(lo, hi) {
    const out = [], cmp = this.compare;
    const rec = (n) => {
      const start = lo === undefined ? 0 : this._lb(n, lo);
      const end = hi === undefined ? n.keys.length : this._lb(n, hi);
      for (let i = start; i < end; i++) {
        if (!n.leaf) rec(n.children[i]);
        out.push([n.keys[i], n.vals[i]]);
      }
      if (!n.leaf) rec(n.children[end]);
    };
    if (this.root.size === 0) return out;
    if (lo !== undefined && hi !== undefined && cmp(lo, hi) >= 0) return out;
    rec(this.root);
    return out;
  }

  min() {
    let n = this.root; if (n.size === 0) return undefined;
    while (!n.leaf) n = n.children[0];
    return [n.keys[0], n.vals[0]];
  }
  max() {
    let n = this.root; if (n.size === 0) return undefined;
    while (!n.leaf) n = n.children[n.children.length - 1];
    const j = n.keys.length - 1;
    return [n.keys[j], n.vals[j]];
  }

  rank(key) {
    let n = this.root, r = 0;
    for (;;) {
      const i = this._lb(n, key);
      if (n.leaf) return r + i;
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
      if (n.leaf) return [n.keys[i], n.vals[i]];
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
