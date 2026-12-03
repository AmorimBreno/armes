// B-tree (CLRS) de grau mínimo t, mapeando chaves para valores.
// Cada nó guarda `size` = número de chaves em toda a sua subárvore,
// o que permite rank/select em O(t · log n).

const newNode = () => ({ keys: [], vals: [], children: [], size: 0 });

const recalc = (n) => {
  let s = n.keys.length;
  for (const c of n.children) s += c.size;
  n.size = s;
};

export class BTree {
  constructor(t = 3, compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) {
    if (!Number.isInteger(t) || t < 2) throw new RangeError('grau mínimo t deve ser inteiro >= 2');
    this.t = t;
    this.cmp = compare;
    this.root = newNode();
  }

  get size() {
    return this.root.size;
  }

  // Primeiro índice i com keys[i] >= key (quantas chaves são estritamente menores).
  _lower(keys, key) {
    let lo = 0, hi = keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.cmp(keys[mid], key) < 0) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  _find(key) {
    let n = this.root;
    while (true) {
      const i = this._lower(n.keys, key);
      if (i < n.keys.length && this.cmp(n.keys[i], key) === 0) return { node: n, i };
      if (n.children.length === 0) return null;
      n = n.children[i];
    }
  }

  has(key) {
    return this._find(key) !== null;
  }

  get(key) {
    const f = this._find(key);
    return f ? f.node.vals[f.i] : undefined;
  }

  // ---------- inserção ----------

  insert(key, value) {
    const max = 2 * this.t - 1;
    if (this.root.keys.length === max) {
      const s = newNode();
      s.children.push(this.root);
      this._splitChild(s, 0);
      this.root = s;
    }
    return this._insertNonFull(this.root, key, value);
  }

  _insertNonFull(x, key, value) {
    const i = this._lower(x.keys, key);
    if (i < x.keys.length && this.cmp(x.keys[i], key) === 0) {
      x.vals[i] = value;
      return false;
    }
    if (x.children.length === 0) {
      x.keys.splice(i, 0, key);
      x.vals.splice(i, 0, value);
      recalc(x);
      return true;
    }
    let j = i;
    if (x.children[j].keys.length === 2 * this.t - 1) {
      this._splitChild(x, j);
      const c = this.cmp(key, x.keys[j]);
      if (c === 0) {
        x.vals[j] = value;
        recalc(x);
        return false;
      }
      if (c > 0) j++;
    }
    const added = this._insertNonFull(x.children[j], key, value);
    recalc(x);
    return added;
  }

  // Divide o filho y = x.children[i] (cheio, 2t-1 chaves) ao meio.
  _splitChild(x, i) {
    const t = this.t;
    const y = x.children[i];
    const z = newNode();
    z.keys = y.keys.splice(t);
    z.vals = y.vals.splice(t);
    if (y.children.length) z.children = y.children.splice(t);
    const midKey = y.keys.pop();
    const midVal = y.vals.pop();
    x.keys.splice(i, 0, midKey);
    x.vals.splice(i, 0, midVal);
    x.children.splice(i + 1, 0, z);
    recalc(y);
    recalc(z);
    recalc(x);
  }

  // ---------- remoção ----------

  delete(key) {
    if (!this.has(key)) return false;
    this._delete(this.root, key);
    if (this.root.keys.length === 0 && this.root.children.length > 0) {
      this.root = this.root.children[0];
    }
    return true;
  }

  // Pré-condição: a chave existe na subárvore de x.
  _delete(x, key) {
    const t = this.t;
    const i = this._lower(x.keys, key);
    const found = i < x.keys.length && this.cmp(x.keys[i], key) === 0;

    if (x.children.length === 0) {
      x.keys.splice(i, 1);
      x.vals.splice(i, 1);
      recalc(x);
      return;
    }

    if (found) {
      const left = x.children[i];
      const right = x.children[i + 1];
      if (left.keys.length >= t) {
        // substitui pelo predecessor (máximo da esquerda)
        let p = left;
        while (p.children.length) p = p.children[p.children.length - 1];
        const pk = p.keys[p.keys.length - 1];
        const pv = p.vals[p.vals.length - 1];
        this._delete(left, pk);
        x.keys[i] = pk;
        x.vals[i] = pv;
      } else if (right.keys.length >= t) {
        // substitui pelo sucessor (mínimo da direita)
        let s = right;
        while (s.children.length) s = s.children[0];
        const sk = s.keys[0];
        const sv = s.vals[0];
        this._delete(right, sk);
        x.keys[i] = sk;
        x.vals[i] = sv;
      } else {
        this._merge(x, i);
        this._delete(x.children[i], key);
      }
      recalc(x);
      return;
    }

    const j = this._ensure(x, i);
    this._delete(x.children[j], key);
    recalc(x);
  }

  // Garante que x.children[i] tenha pelo menos t chaves; devolve o índice do filho onde seguir.
  _ensure(x, i) {
    const t = this.t;
    const child = x.children[i];
    if (child.keys.length >= t) return i;

    const left = i > 0 ? x.children[i - 1] : null;
    const right = i < x.children.length - 1 ? x.children[i + 1] : null;

    if (left && left.keys.length >= t) {
      child.keys.unshift(x.keys[i - 1]);
      child.vals.unshift(x.vals[i - 1]);
      if (left.children.length) child.children.unshift(left.children.pop());
      x.keys[i - 1] = left.keys.pop();
      x.vals[i - 1] = left.vals.pop();
      recalc(left);
      recalc(child);
      recalc(x);
      return i;
    }
    if (right && right.keys.length >= t) {
      child.keys.push(x.keys[i]);
      child.vals.push(x.vals[i]);
      if (right.children.length) child.children.push(right.children.shift());
      x.keys[i] = right.keys.shift();
      x.vals[i] = right.vals.shift();
      recalc(right);
      recalc(child);
      recalc(x);
      return i;
    }
    if (right) {
      this._merge(x, i);
      return i;
    }
    this._merge(x, i - 1);
    return i - 1;
  }

  // Funde x.children[i], x.keys[i] e x.children[i+1] em x.children[i].
  _merge(x, i) {
    const a = x.children[i];
    const b = x.children[i + 1];
    a.keys.push(x.keys[i], ...b.keys);
    a.vals.push(x.vals[i], ...b.vals);
    if (b.children.length) a.children.push(...b.children);
    x.keys.splice(i, 1);
    x.vals.splice(i, 1);
    x.children.splice(i + 1, 1);
    recalc(a);
    recalc(x);
  }

  clear() {
    this.root = newNode();
  }

  // ---------- percursos e intervalos ----------

  _walk(n, out) {
    const leaf = n.children.length === 0;
    for (let i = 0; i < n.keys.length; i++) {
      if (!leaf) this._walk(n.children[i], out);
      out.push([n.keys[i], n.vals[i]]);
    }
    if (!leaf) this._walk(n.children[n.keys.length], out);
    return out;
  }

  entries() {
    return this._walk(this.root, []);
  }

  keys() {
    return this.entries().map(([k]) => k);
  }

  values() {
    return this.entries().map(([, v]) => v);
  }

  range(lo, hi) {
    const cmp = this.cmp;
    const out = [];
    const walk = (n) => {
      const leaf = n.children.length === 0;
      for (let i = 0; i <= n.keys.length; i++) {
        if (!leaf) {
          // filho i tem chaves em (keys[i-1], keys[i]); pula se fora do intervalo
          const upper = i < n.keys.length ? n.keys[i] : undefined;
          const lower = i > 0 ? n.keys[i - 1] : undefined;
          const belowLo = lo !== undefined && upper !== undefined && cmp(upper, lo) <= 0;
          const aboveHi = hi !== undefined && lower !== undefined && cmp(lower, hi) >= 0;
          if (!belowLo && !aboveHi) walk(n.children[i]);
        }
        if (i === n.keys.length) break;
        const k = n.keys[i];
        if (hi !== undefined && cmp(k, hi) >= 0) return;
        if (lo === undefined || cmp(k, lo) >= 0) out.push([k, n.vals[i]]);
      }
    };
    walk(this.root);
    return out;
  }

  min() {
    let n = this.root;
    while (n.children.length) n = n.children[0];
    return n.keys.length ? [n.keys[0], n.vals[0]] : undefined;
  }

  max() {
    let n = this.root;
    while (n.children.length) n = n.children[n.children.length - 1];
    const last = n.keys.length - 1;
    return last >= 0 ? [n.keys[last], n.vals[last]] : undefined;
  }

  // Quantas chaves são estritamente menores que key.
  rank(key) {
    let r = 0;
    let n = this.root;
    while (true) {
      const i = this._lower(n.keys, key);
      if (n.children.length === 0) return r + i;
      for (let j = 0; j < i; j++) r += n.children[j].size;
      r += i;
      n = n.children[i];
    }
  }

  // i-ésima menor chave (0-based).
  select(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.size) return undefined;
    let idx = i;
    let n = this.root;
    while (true) {
      if (n.children.length === 0) return [n.keys[idx], n.vals[idx]];
      let j = 0;
      for (; j < n.keys.length; j++) {
        const ls = n.children[j].size;
        if (idx < ls) break;
        idx -= ls;
        if (idx === 0) return [n.keys[j], n.vals[j]];
        idx -= 1;
      }
      n = n.children[j];
    }
  }
}
