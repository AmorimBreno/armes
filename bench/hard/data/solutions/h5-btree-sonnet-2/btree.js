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
    if (!(t >= 2)) throw new RangeError('t deve ser >= 2');
    this.t = t; this.cmp = compare; this.root = new Node();
  }
  get size() { return this.root.size; }
  clear() { this.root = new Node(); }

  // posição: primeira i com keys[i] >= key; found se igual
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
      if (n.leaf) return null;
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
      const nr = new Node(); nr.children.push(this.root);
      this._split(nr, 0); recalc(nr); this.root = nr;
    }
    let n = this.root;
    for (;;) {
      n.size++;
      let [i] = this._find(n, key);
      if (n.leaf) { n.keys.splice(i, 0, key); n.vals.splice(i, 0, value); return true; }
      if (n.children[i].keys.length === 2 * t - 1) {
        this._split(n, i);
        if (this.cmp(key, n.keys[i]) > 0) i++;
      }
      n = n.children[i];
    }
  }
  _split(p, i) {
    const t = this.t, y = p.children[i], z = new Node();
    z.keys = y.keys.splice(t); z.vals = y.vals.splice(t);
    const mk = y.keys.pop(), mv = y.vals.pop();
    if (!y.leaf) z.children = y.children.splice(t);
    recalc(y); recalc(z);
    p.keys.splice(i, 0, mk); p.vals.splice(i, 0, mv);
    p.children.splice(i + 1, 0, z);
  }

  delete(key) {
    if (!this.has(key)) return false;
    this._del(this.root, key);
    if (this.root.keys.length === 0 && this.root.children.length) this.root = this.root.children[0];
    return true;
  }
  _merge(n, i) {
    const a = n.children[i], b = n.children[i + 1];
    a.keys.push(n.keys[i], ...b.keys); a.vals.push(n.vals[i], ...b.vals);
    a.children.push(...b.children);
    n.keys.splice(i, 1); n.vals.splice(i, 1); n.children.splice(i + 1, 1);
    recalc(a);
  }
  _del(n, key) {
    const t = this.t;
    const [i, f] = this._find(n, key);
    if (f) {
      if (n.leaf) { n.keys.splice(i, 1); n.vals.splice(i, 1); }
      else if (n.children[i].keys.length >= t) {
        let m = n.children[i]; while (!m.leaf) m = m.children[m.children.length - 1];
        const k = m.keys[m.keys.length - 1];
        n.keys[i] = k; n.vals[i] = m.vals[m.vals.length - 1];
        this._del(n.children[i], k);
      } else if (n.children[i + 1].keys.length >= t) {
        let m = n.children[i + 1]; while (!m.leaf) m = m.children[0];
        const k = m.keys[0];
        n.keys[i] = k; n.vals[i] = m.vals[0];
        this._del(n.children[i + 1], k);
      } else { this._merge(n, i); this._del(n.children[i], key); }
    } else {
      let j = i;
      if (n.children[j].keys.length < t) {
        const c = n.children[j], L = n.children[j - 1], R = n.children[j + 1];
        if (L && L.keys.length >= t) {
          c.keys.unshift(n.keys[j - 1]); c.vals.unshift(n.vals[j - 1]);
          n.keys[j - 1] = L.keys.pop(); n.vals[j - 1] = L.vals.pop();
          if (!L.leaf) c.children.unshift(L.children.pop());
          recalc(L); recalc(c);
        } else if (R && R.keys.length >= t) {
          c.keys.push(n.keys[j]); c.vals.push(n.vals[j]);
          n.keys[j] = R.keys.shift(); n.vals[j] = R.vals.shift();
          if (!R.leaf) c.children.push(R.children.shift());
          recalc(R); recalc(c);
        } else if (R) this._merge(n, j);
        else { this._merge(n, j - 1); j--; }
      }
      this._del(n.children[j], key);
    }
    recalc(n);
  }

  _walk(n, lo, hi, out) {
    const k = n.keys;
    let i = 0;
    if (lo !== undefined) i = this._find(n, lo)[0];
    for (; i <= k.length; i++) {
      if (!n.leaf) this._walk(n.children[i], lo, hi, out);
      if (i === k.length) break;
      if (hi !== undefined && this.cmp(k[i], hi) >= 0) return true;
      out.push([k[i], n.vals[i]]);
    }
    return false;
  }
  range(lo, hi) {
    const out = [];
    this._range(this.root, lo, hi, out);
    return out;
  }
  _range(n, lo, hi, out) {
    const k = n.keys;
    let i = lo === undefined ? 0 : this._find(n, lo)[0];
    for (; i <= k.length; i++) {
      if (!n.leaf) { if (this._range(n.children[i], lo, hi, out)) return true; }
      if (i === k.length) break;
      if (hi !== undefined && this.cmp(k[i], hi) >= 0) return true;
      out.push([k[i], n.vals[i]]);
    }
    return false;
  }
  entries() { const o = []; this._range(this.root, undefined, undefined, o); return o; }
  keys() { return this.entries().map((e) => e[0]); }
  values() { return this.entries().map((e) => e[1]); }
  min() {
    if (!this.size) return undefined;
    let n = this.root; while (!n.leaf) n = n.children[0];
    return [n.keys[0], n.vals[0]];
  }
  max() {
    if (!this.size) return undefined;
    let n = this.root; while (!n.leaf) n = n.children[n.children.length - 1];
    const l = n.keys.length - 1;
    return [n.keys[l], n.vals[l]];
  }
  rank(key) {
    let n = this.root, r = 0;
    for (;;) {
      const [i, f] = this._find(n, key);
      if (!n.leaf) for (let j = 0; j < i; j++) r += n.children[j].size;
      r += i;
      if (f || n.leaf) {
        if (f && !n.leaf) r += 0; // filho i fica à esquerda da chave? não: já somado até i-1
        if (f && !n.leaf) r += n.children[i].size;
        return r;
      }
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
