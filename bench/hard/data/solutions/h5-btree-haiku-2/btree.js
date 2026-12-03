// B-tree (CLRS) de grau mínimo t, com rank/select em O(t · log n).
// Cada nó tem keys, vals, children (vazio em folhas) e um contador `count`
// (número de chaves na subárvore). `count` é não enumerável para que a
// forma visível do nó seja apenas { keys, vals, children }.

const defaultCompare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function makeNode() {
  const node = { keys: [], vals: [], children: [] };
  Object.defineProperty(node, 'count', { value: 0, writable: true, enumerable: false });
  return node;
}

function recount(node) {
  let c = node.keys.length;
  for (const ch of node.children) c += ch.count;
  node.count = c;
}

export class BTree {
  constructor(t = 3, compare = defaultCompare) {
    if (!Number.isInteger(t) || t < 2) throw new RangeError('grau mínimo t deve ser inteiro >= 2');
    this.t = t;
    this.compare = compare;
    this.root = makeNode();
  }

  get size() {
    return this.root.count;
  }

  clear() {
    this.root = makeNode();
  }

  // Primeiro índice i com keys[i] >= key (ou keys.length).
  _lowerBound(node, key) {
    let lo = 0, hi = node.keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.compare(node.keys[mid], key) < 0) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  // Retorna { node, i } se a chave existe, senão null.
  _find(key) {
    let node = this.root;
    for (;;) {
      const i = this._lowerBound(node, key);
      if (i < node.keys.length && this.compare(node.keys[i], key) === 0) return { node, i };
      if (node.children.length === 0) return null;
      node = node.children[i];
    }
  }

  has(key) {
    return this._find(key) !== null;
  }

  get(key) {
    const f = this._find(key);
    return f ? f.node.vals[f.i] : undefined;
  }

  insert(key, value) {
    const f = this._find(key);
    if (f) {
      f.node.vals[f.i] = value;
      return false;
    }
    const t = this.t;
    if (this.root.keys.length === 2 * t - 1) {
      const newRoot = makeNode();
      newRoot.children.push(this.root);
      newRoot.count = this.root.count;
      this._splitChild(newRoot, 0);
      this.root = newRoot;
    }
    this._insertNonFull(this.root, key, value);
    return true;
  }

  _splitChild(x, i) {
    const t = this.t;
    const y = x.children[i];
    const z = makeNode();
    const medK = y.keys[t - 1];
    const medV = y.vals[t - 1];
    z.keys = y.keys.splice(t);
    z.vals = y.vals.splice(t);
    y.keys.pop();
    y.vals.pop();
    if (y.children.length) z.children = y.children.splice(t);
    x.keys.splice(i, 0, medK);
    x.vals.splice(i, 0, medV);
    x.children.splice(i + 1, 0, z);
    recount(y);
    recount(z);
  }

  _insertNonFull(start, key, value) {
    const t = this.t;
    let node = start;
    for (;;) {
      node.count++;
      let i = this._lowerBound(node, key);
      if (node.children.length === 0) {
        node.keys.splice(i, 0, key);
        node.vals.splice(i, 0, value);
        return;
      }
      if (node.children[i].keys.length === 2 * t - 1) {
        this._splitChild(node, i);
        if (this.compare(key, node.keys[i]) > 0) i++;
      }
      node = node.children[i];
    }
  }

  delete(key) {
    if (!this._find(key)) return false;
    this._del(this.root, key);
    if (this.root.keys.length === 0 && this.root.children.length > 0) {
      this.root = this.root.children[0];
    }
    return true;
  }

  // Remove `key` da subárvore de x; a chave existe e x tem >= t chaves (ou é a raiz).
  _del(x, key) {
    const t = this.t;
    let i = this._lowerBound(x, key);
    if (i < x.keys.length && this.compare(x.keys[i], key) === 0) {
      if (x.children.length === 0) {
        x.keys.splice(i, 1);
        x.vals.splice(i, 1);
      } else if (x.children[i].keys.length >= t) {
        const [pk, pv] = this._edge(x.children[i], 'max');
        x.keys[i] = pk;
        x.vals[i] = pv;
        this._del(x.children[i], pk);
      } else if (x.children[i + 1].keys.length >= t) {
        const [sk, sv] = this._edge(x.children[i + 1], 'min');
        x.keys[i] = sk;
        x.vals[i] = sv;
        this._del(x.children[i + 1], sk);
      } else {
        this._merge(x, i);
        this._del(x.children[i], key);
      }
    } else {
      if (x.children[i].keys.length === t - 1) {
        if (i > 0 && x.children[i - 1].keys.length >= t) {
          this._borrowLeft(x, i);
        } else if (i < x.keys.length && x.children[i + 1].keys.length >= t) {
          this._borrowRight(x, i);
        } else if (i < x.keys.length) {
          this._merge(x, i);
        } else {
          this._merge(x, i - 1);
          i = i - 1;
        }
      }
      this._del(x.children[i], key);
    }
    x.count--;
  }

  _edge(node, which) {
    let n = node;
    while (n.children.length) n = which === 'min' ? n.children[0] : n.children[n.children.length - 1];
    const j = which === 'min' ? 0 : n.keys.length - 1;
    return [n.keys[j], n.vals[j]];
  }

  _merge(x, i) {
    const c = x.children[i];
    const s = x.children[i + 1];
    c.keys.push(x.keys[i], ...s.keys);
    c.vals.push(x.vals[i], ...s.vals);
    c.children.push(...s.children);
    x.keys.splice(i, 1);
    x.vals.splice(i, 1);
    x.children.splice(i + 1, 1);
    recount(c);
  }

  _borrowLeft(x, i) {
    const child = x.children[i];
    const left = x.children[i - 1];
    child.keys.unshift(x.keys[i - 1]);
    child.vals.unshift(x.vals[i - 1]);
    if (child.children.length) child.children.unshift(left.children.pop());
    x.keys[i - 1] = left.keys.pop();
    x.vals[i - 1] = left.vals.pop();
    recount(left);
    recount(child);
  }

  _borrowRight(x, i) {
    const child = x.children[i];
    const right = x.children[i + 1];
    child.keys.push(x.keys[i]);
    child.vals.push(x.vals[i]);
    if (child.children.length) child.children.push(right.children.shift());
    x.keys[i] = right.keys.shift();
    x.vals[i] = right.vals.shift();
    recount(right);
    recount(child);
  }

  entries() {
    return this.range();
  }

  keys() {
    return this.entries().map(([k]) => k);
  }

  values() {
    return this.entries().map(([, v]) => v);
  }

  range(lo, hi) {
    const out = [];
    const cmp = this.compare;
    const walk = (node) => {
      const leaf = node.children.length === 0;
      for (let i = 0; i < node.keys.length; i++) {
        const k = node.keys[i];
        if (!leaf && (lo === undefined || cmp(k, lo) > 0)) {
          if (!walk(node.children[i])) return false;
        }
        if (hi !== undefined && cmp(k, hi) >= 0) return false;
        if (lo === undefined || cmp(k, lo) >= 0) out.push([k, node.vals[i]]);
      }
      if (!leaf) return walk(node.children[node.keys.length]);
      return true;
    };
    walk(this.root);
    return out;
  }

  min() {
    if (this.root.keys.length === 0) return undefined;
    return this._edge(this.root, 'min');
  }

  max() {
    if (this.root.keys.length === 0) return undefined;
    return this._edge(this.root, 'max');
  }

  // Número de chaves estritamente menores que key.
  rank(key) {
    let node = this.root;
    let r = 0;
    for (;;) {
      const i = this._lowerBound(node, key);
      if (node.children.length === 0) return r + i;
      for (let j = 0; j < i; j++) r += node.children[j].count;
      r += i;
      node = node.children[i];
    }
  }

  // i-ésima menor chave (0-based), ou undefined.
  select(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.size) return undefined;
    let node = this.root;
    let idx = i;
    for (;;) {
      if (node.children.length === 0) return [node.keys[idx], node.vals[idx]];
      let j = 0;
      for (;; j++) {
        const c = node.children[j].count;
        if (idx < c) break;
        idx -= c;
        if (idx === 0) return [node.keys[j], node.vals[j]];
        idx--;
      }
      node = node.children[j];
    }
  }
}
