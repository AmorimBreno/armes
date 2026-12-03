function makeNode(leaf = true) {
  return { keys: [], vals: [], children: [], size: 0, get leaf() { return this.children.length === 0; } };
}

function recount(n) {
  let s = n.keys.length;
  for (const c of n.children) s += c.size;
  n.size = s;
}

export class BTree {
  constructor(t = 3, compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) {
    if (!Number.isInteger(t) || t < 2) throw new RangeError('t deve ser inteiro >= 2');
    this.t = t;
    this.compare = compare;
    this.root = makeNode();
  }

  get size() { return this.root.size; }

  clear() { this.root = makeNode(); }

  // primeiro índice i com keys[i] >= key
  _lb(node, key) {
    let lo = 0, hi = node.keys.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (this.compare(node.keys[m], key) < 0) lo = m + 1; else hi = m;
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

  insert(key, value) {
    const f = this._find(key);
    if (f) { f[0].vals[f[1]] = value; return false; }
    const t = this.t;
    let r = this.root;
    if (r.keys.length === 2 * t - 1) {
      const s = makeNode();
      s.children.push(r);
      s.size = r.size;
      this.root = s;
      this._split(s, 0);
      r = s;
    }
    let n = r;
    for (;;) {
      n.size++;
      let i = this._lb(n, key);
      if (n.leaf) {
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
    const z = makeNode();
    z.keys = y.keys.splice(t);
    z.vals = y.vals.splice(t);
    const mk = y.keys.pop(), mv = y.vals.pop();
    if (!y.leaf) z.children = y.children.splice(t);
    recount(y); recount(z);
    parent.keys.splice(i, 0, mk);
    parent.vals.splice(i, 0, mv);
    parent.children.splice(i + 1, 0, z);
  }

  delete(key) {
    if (!this._find(key)) return false;
    this._del(this.root, key);
    const r = this.root;
    if (r.keys.length === 0 && !r.leaf) this.root = r.children[0];
    return true;
  }

  // garante que children[i] tenha >= t chaves; retorna índice do filho onde continuar
  _fill(n, i) {
    const t = this.t;
    const c = n.children[i];
    if (c.keys.length >= t) return i;
    const left = i > 0 ? n.children[i - 1] : null;
    const right = i < n.children.length - 1 ? n.children[i + 1] : null;
    if (left && left.keys.length >= t) {
      c.keys.unshift(n.keys[i - 1]); c.vals.unshift(n.vals[i - 1]);
      n.keys[i - 1] = left.keys.pop(); n.vals[i - 1] = left.vals.pop();
      if (!left.leaf) c.children.unshift(left.children.pop());
      recount(left); recount(c);
      return i;
    }
    if (right && right.keys.length >= t) {
      c.keys.push(n.keys[i]); c.vals.push(n.vals[i]);
      n.keys[i] = right.keys.shift(); n.vals[i] = right.vals.shift();
      if (!right.leaf) c.children.push(right.children.shift());
      recount(right); recount(c);
      return i;
    }
    if (right) { this._merge(n, i); return i; }
    this._merge(n, i - 1);
    return i - 1;
  }

  // funde children[i], keys[i], children[i+1]
  _merge(n, i) {
    const a = n.children[i], b = n.children[i + 1];
    a.keys.push(n.keys[i], ...b.keys);
    a.vals.push(n.vals[i], ...b.vals);
    for (const ch of b.children) a.children.push(ch);
    n.keys.splice(i, 1); n.vals.splice(i, 1); n.children.splice(i + 1, 1);
    recount(a);
  }

  _del(n, key) {
    const t = this.t;
    const i = this._lb(n, key);
    const found = i < n.keys.length && this.compare(n.keys[i], key) === 0;
    if (n.leaf) {
      if (found) { n.keys.splice(i, 1); n.vals.splice(i, 1); }
      recount(n);
      return;
    }
    if (found) {
      const y = n.children[i], z = n.children[i + 1];
      if (y.keys.length >= t) {
        let p = y; while (!p.leaf) p = p.children[p.children.length - 1];
        const pk = p.keys[p.keys.length - 1], pv = p.vals[p.vals.length - 1];
        this._del(y, pk);
        n.keys[i] = pk; n.vals[i] = pv;
      } else if (z.keys.length >= t) {
        let s = z; while (!s.leaf) s = s.children[0];
        const sk = s.keys[0], sv = s.vals[0];
        this._del(z, sk);
        n.keys[i] = sk; n.vals[i] = sv;
      } else {
        this._merge(n, i);
        this._del(y, key);
      }
    } else {
      const j = this._fill(n, i);
      this._del(n.children[j], key);
    }
    recount(n);
  }

  _walk(n, out, fn) {
    if (n.leaf) { for (let i = 0; i < n.keys.length; i++) out.push(fn(n.keys[i], n.vals[i])); return; }
    for (let i = 0; i < n.keys.length; i++) {
      this._walk(n.children[i], out, fn);
      out.push(fn(n.keys[i], n.vals[i]));
    }
    this._walk(n.children[n.keys.length], out, fn);
  }

  entries() { const o = []; this._walk(this.root, o, (k, v) => [k, v]); return o; }
  keys() { const o = []; this._walk(this.root, o, (k) => k); return o; }
  values() { const o = []; this._walk(this.root, o, (k, v) => v); return o; }

  range(lo, hi) {
    const out = [];
    const cmp = this.compare;
    const geLo = (k) => lo === undefined || cmp(k, lo) >= 0;
    const ltHi = (k) => hi === undefined || cmp(k, hi) < 0;
    const rec = (n) => {
      const nk = n.keys.length;
      let s = lo === undefined ? 0 : this._lb(n, lo);
      for (let i = s; i <= nk; i++) {
        if (!n.leaf) rec(n.children[i]);
        if (i === nk) break;
        const k = n.keys[i];
        if (!ltHi(k)) return;
        if (geLo(k)) out.push([k, n.vals[i]]);
      }
    };
    rec(this.root);
    return out;
  }

  min() {
    let n = this.root;
    if (n.keys.length === 0) return undefined;
    while (!n.leaf) n = n.children[0];
    return [n.keys[0], n.vals[0]];
  }

  max() {
    let n = this.root;
    if (n.keys.length === 0) return undefined;
    while (!n.leaf) n = n.children[n.children.length - 1];
    const j = n.keys.length - 1;
    return [n.keys[j], n.vals[j]];
  }

  rank(key) {
    let r = 0, n = this.root;
    for (;;) {
      const i = this._lb(n, key);
      r += i;
      if (n.leaf) return r;
      for (let j = 0; j < i; j++) r += n.children[j].size;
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
        if (i === cs) return [n.keys[j], n.vals[j]];
        i -= cs + 1;
      }
      n = n.children[j];
    }
  }
}
