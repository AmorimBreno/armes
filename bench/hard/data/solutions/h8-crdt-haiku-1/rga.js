// CRDT de sequência estilo RGA (Replicated Growable Array) com tombstones.
//
// Cada caractere inserido vira um nó com identificador [contador Lamport, id da réplica]
// e referencia o caractere à sua esquerda no momento da inserção (origem).
// A ordem é a de uma árvore: filhos de um nó ordenados do maior id para o menor,
// e a DFS da árvore dá o texto. Como insert(i, c) com digitação contínua faz cada
// caractere depender do anterior, trechos concorrentes ficam contíguos (sem intercalação).
// Deletes marcam tombstones, então um caractere removido nunca reaparece.
//
// Operações (objetos JSON puros):
//   { k: 'i', id: [c, r], o: [c, r] | null, ch: 'x' }   inserção
//   { k: 'd', t: [c, r] }                                remoção

const keyOf = (id) => JSON.stringify(id);

// true se id a é maior que id b (contador primeiro, depois id da réplica)
function greater(a, b) {
  return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
}

function checkIndex(i, max, what) {
  if (!Number.isInteger(i) || i < 0 || i > max) {
    throw new RangeError(`índice ${i} fora do intervalo para ${what}`);
  }
}

export class Replica {
  constructor(id) {
    this.id = String(id);
    this.clock = 0;
    this.seq = [];              // todos os nós, inclusive tombstones, na ordem do documento
    this.nodes = new Map();     // keyOf(id) -> nó
    this.length = 0;            // caracteres visíveis
    this.waiting = new Map();   // chave da dependência -> [{ k, op }]
    this.pendingKeys = new Set();
    this.work = [];
    this.busy = false;
  }

  // ---------- operações locais ----------

  insert(i, ch) {
    if (typeof ch !== 'string' || ch.length !== 1) {
      throw new RangeError('insert recebe exatamente um caractere (um code unit)');
    }
    checkIndex(i, this.length, 'insert');
    const origin = i > 0 ? this._visibleNode(i - 1) : null;
    const op = {
      k: 'i',
      id: [++this.clock, this.id],
      o: origin ? origin.id.slice() : null,
      ch,
    };
    this._integrate(op);
    return op;
  }

  insertText(i, s) {
    if (typeof s !== 'string') throw new TypeError('insertText espera uma string');
    checkIndex(i, this.length, 'insertText');
    const ops = [];
    for (let k = 0; k < s.length; k++) ops.push(this.insert(i + k, s[k]));
    return ops;
  }

  delete(i) {
    checkIndex(i, this.length - 1, 'delete');
    const node = this._visibleNode(i);
    node.deleted = true;
    this.length--;
    return { k: 'd', t: node.id.slice() };
  }

  // ---------- operações remotas ----------

  apply(op) {
    this.work.push(op);
    if (this.busy) return;          // já estamos processando (evita recursão profunda)
    this.busy = true;
    try {
      while (this.work.length) this._process(this.work.pop());
    } finally {
      this.busy = false;
    }
  }

  pending() {
    return this.pendingKeys.size;
  }

  text() {
    let out = '';
    for (const node of this.seq) if (!node.deleted) out += node.ch;
    return out;
  }

  // ---------- internos ----------

  _process(op) {
    if (op.k === 'i') {
      const key = keyOf(op.id);
      if (this.nodes.has(key)) return;                  // duplicata
      if (op.o && !this.nodes.has(keyOf(op.o))) {
        return this._defer('i' + keyOf(op.o), 'i' + key, op);
      }
      this._integrate(op);
    } else if (op.k === 'd') {
      const node = this.nodes.get(keyOf(op.t));
      if (!node) return this._defer('i' + keyOf(op.t), 'd' + keyOf(op.t), op);
      if (!node.deleted) {
        node.deleted = true;
        this.length--;
      }
    }
  }

  _defer(depKey, opKey, op) {
    if (this.pendingKeys.has(opKey)) return;
    this.pendingKeys.add(opKey);
    let list = this.waiting.get(depKey);
    if (!list) this.waiting.set(depKey, (list = []));
    list.push({ k: opKey, op });
  }

  _integrate(op) {
    const key = keyOf(op.id);
    const node = { id: op.id.slice(), ch: op.ch, deleted: false };
    if (op.id[0] > this.clock) this.clock = op.id[0];

    let idx = op.o ? this.seq.indexOf(this.nodes.get(keyOf(op.o))) + 1 : 0;
    // pula descendentes da origem com id maior (RGA): garante a mesma ordem em todas as réplicas
    while (idx < this.seq.length && greater(this.seq[idx].id, node.id)) idx++;
    this.seq.splice(idx, 0, node);
    this.nodes.set(key, node);
    this.length++;

    // libera operações que esperavam este nó
    const waiters = this.waiting.get('i' + key);
    if (waiters) {
      this.waiting.delete('i' + key);
      for (const { k, op: w } of waiters) {
        this.pendingKeys.delete(k);
        this.work.push(w);
      }
    }
  }

  _visibleNode(i) {
    let c = -1;
    for (const node of this.seq) {
      if (!node.deleted && ++c === i) return node;
    }
    throw new RangeError(`índice ${i} sem caractere visível`);
  }
}
