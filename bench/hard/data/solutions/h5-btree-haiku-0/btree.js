// B-tree (CLRS) de grau mínimo t, mapeando chaves para valores.
// Cada nó guarda `count` = número de chaves na sua subárvore, o que permite
// rank/select em O(t · log n).

function newNode() {
  return { keys: [], vals: [], children: [], count: 0 };
}

export class BTree {
  constructor(t = 3, compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) {
    if (!Number.isInteger(t) || t < 2) throw new RangeError('t deve ser inteiro >= 2');
    this.t = t;
    this.compare = compare;
    this.root = newNode();
  }

  // ---- utilitários internos ------------------------------------------------

  // Primeiro índice i com keys[i] >= key.
  _lowerBound(node, key) {
    let lo = 0, hi = node.keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.compare(node.keys[mid], key) < 0) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  // Localiza a chave; retorna { node, i } ou null.
  _find(key) {
    let x = this.root;
    for (;;) {
      const i = this._lowerBound(x, key);
      if (i < x.keys.length && this.compare(x.keys[i], key) === 0) return { node: x, i };
      if (x.children.length === 0) return null;
      x = x.children[i];
    }
  }

  // Recalcula count de um nó a partir dos filhos (contagens dos filhos já corretas).
  _fix(node) {
    let c = node.keys.length;
    for (const ch of node.children) c += ch.count;
    node.count = c;
  }

  // Divide o filho cheio parent.children[i] (2t-1 chaves) em dois de t-1 chaves.
  _splitChild(parent, i) {
    const t = this.t;
    const y = parent.children[i];
    const z = newNode();
    z.keys = y.keys.splice(t);
    z.vals = y.vals.splice(t);
    const midKey = y.keys.pop();
    const midVal = y.vals.pop();
    if (y.children.length > 0) z.children = y.children.splice(t);
    parent.keys.splice(i, 0, midKey);
    parent.vals.splice(i, 0, midVal);
    parent.children.splice(i + 1, 0, z);
    this._fix(y);
    this._fix(z);
  }

  // Insere em nó não cheio. Pré-condição: chave não existe na árvore.
  _insertNonFull(x, key, value) {
    for (;;) {
      x.count++;
      let i = this._lowerBound(x, key);
      if (x.children.length === 0) {
        x.keys.splice(i, 0, key);
        x.vals.splice(i, 0, value);
        return;
      }
      if (x.children[i].keys.length === 2 * this.t - 1) {
        this._splitChild(x, i);
        if (this.compare(key, x.keys[i]) > 0) i++;
      }
      x = x.children[i];
    }
  }

  _maxEntry(node) {
    while (node.children.length > 0) node = node.children[node.children.length - 1];
    const j = node.keys.length - 1;
    return [node.keys[j], node.vals[j]];
  }

  _minEntry(node) {
    while (node.children.length > 0) node = node.children[0];
    return [node.keys[0], node.vals[0]];
  }

  // Funde x.children[i], x.keys[i] e x.children[i+1] em x.children[i].
  _merge(x, i) {
    const left = x.children[i];
    const right = x.children[i + 1];
    left.keys.push(x.keys[i], ...right.keys);
    left.vals.push(x.vals[i], ...right.vals);
    left.children.push(...right.children);
    x.keys.splice(i, 1);
    x.vals.splice(i, 1);
    x.children.splice(i + 1, 1);
    this._fix(left);
  }

  // Move uma chave do irmão esquerdo para x.children[i].
  _rotateRight(x, i) {
    const child = x.children[i];
    const left = x.children[i - 1];
    child.keys.unshift(x.keys[i - 1]);
    child.vals.unshift(x.vals[i - 1]);
    x.keys[i - 1] = left.keys.pop();
    x.vals[i - 1] = left.vals.pop();
    if (left.children.length > 0) child.children.unshift(left.children.pop());
    this._fix(left);
    this._fix(child);
  }

  // Move uma chave do irmão direito para x.children[i].
  _rotateLeft(x, i) {
    const child = x.children[i];
    const right = x.children[i + 1];
    child.keys.push(x.keys[i]);
    child.vals.push(x.vals[i]);
    x.keys[i] = right.keys.shift();
    x.vals[i] = right.vals.shift();
    if (right.children.length > 0) child.children.push(right.children.shift());
    this._fix(right);
    this._fix(child);
  }

  // Remove a chave de uma subárvore que a contém. Pré-condição: a chave existe em x.
  // Garante que todo nó visitado (exceto a raiz) tenha >= t chaves.
  _delete(x, key) {
    const t = this.t;
    x.count--;
    let i = this._lowerBound(x, key);
    const n = x.keys.length;

    if (i < n && this.compare(x.keys[i], key) === 0) {
      if (x.children.length === 0) {
        x.keys.splice(i, 1);
        x.vals.splice(i, 1);
        return;
      }
      const left = x.children[i];
      const right = x.children[i + 1];
      if (left.keys.length >= t) {
        const [k, v] = this._maxEntry(left);
        x.keys[i] = k;
        x.vals[i] = v;
        this._delete(left, k);
        return;
      }
      if (right.keys.length >= t) {
        const [k, v] = this._minEntry(right);
        x.keys[i] = k;
        x.vals[i] = v;
        this._delete(right, k);
        return;
      }
      this._merge(x, i);
      this._delete(x.children[i], key);
      return;
    }

    // A chave está na subárvore x.children[i].
    if (x.children[i].keys.length < t) {
      if (i > 0 && x.children[i - 1].keys.length >= t) {
        this._rotateRight(x, i);
      } else if (i < n && x.children[i + 1].keys.length >= t) {
        this._rotateLeft(x, i);
      } else if (i > 0) {
        this._merge(x, i - 1);
        i--;
      } else {
        this._merge(x, i);
      }
    }
    this._delete(x.children[i], key);
  }

  // Percorre a árvore em ordem, coletando entradas em [lo, hi).
  _collect(lo, hi) {
    const out = [];
    const cmp = this.compare;
    const walk = (node) => {
      const n = node.keys.length;
      const leaf = node.children.length === 0;
      for (let i = 0; i <= n; i++) {
        // Filho i só contém chaves < keys[i]; se keys[i] <= lo, está fora.
        if (!leaf && (i === n || lo === undefined || cmp(node.keys[i], lo) > 0)) {
          if (walk(node.children[i])) return true;
        }
        if (i < n) {
          const k = node.keys[i];
          if (hi !== undefined && cmp(k, hi) >= 0) return true; // tudo daqui em diante é >= hi
          if (lo === undefined || cmp(k, lo) >= 0) out.push([k, node.vals[i]]);
        }
      }
      return false;
    };
    walk(this.root);
    return out;
  }

  // ---- API pública ---------------------------------------------------------

  get size() {
    return this.root.count;
  }

  insert(key, value) {
    const found = this._find(key);
    if (found) {
      found.node.vals[found.i] = value;
      return false;
    }
    if (this.root.keys.length === 2 * this.t - 1) {
      const newRoot = newNode();
      newRoot.children.push(this.root);
      this._fix(newRoot);
      this._splitChild(newRoot, 0);
      this.root = newRoot;
    }
    this._insertNonFull(this.root, key, value);
    return true;
  }

  get(key) {
    const f = this._find(key);
    return f ? f.node.vals[f.i] : undefined;
  }

  has(key) {
    return this._find(key) !== null;
  }

  delete(key) {
    if (!this._find(key)) return false;
    this._delete(this.root, key);
    if (this.root.keys.length === 0 && this.root.children.length > 0) {
      this.root = this.root.children[0];
    }
    return true;
  }

  entries() {
    return this._collect(undefined, undefined);
  }

  keys() {
    return this._collect(undefined, undefined).map(([k]) => k);
  }

  values() {
    return this._collect(undefined, undefined).map(([, v]) => v);
  }

  range(lo, hi) {
    return this._collect(lo, hi);
  }

  min() {
    return this.root.count === 0 ? undefined : this._minEntry(this.root);
  }

  max() {
    return this.root.count === 0 ? undefined : this._maxEntry(this.root);
  }

  // Número de chaves estritamente menores que key.
  rank(key) {
    let r = 0;
    let x = this.root;
    for (;;) {
      const i = this._lowerBound(x, key);
      if (x.children.length === 0) return r + i;
      for (let j = 0; j < i; j++) r += x.children[j].count;
      r += i;
      x = x.children[i];
    }
  }

  // i-ésima menor chave (0-based).
  select(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.root.count) return undefined;
    let x = this.root;
    let idx = i;
    for (;;) {
      if (x.children.length === 0) return [x.keys[idx], x.vals[idx]];
      let j = 0;
      for (;;) {
        const c = x.children[j].count;
        if (idx < c) break;
        idx -= c;
        if (idx === 0) return [x.keys[j], x.vals[j]];
        idx -= 1;
        j++;
      }
      x = x.children[j];
    }
  }

  clear() {
    this.root = newNode();
  }
}
