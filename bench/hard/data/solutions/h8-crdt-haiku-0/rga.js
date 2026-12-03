// CRDT de sequência estilo RGA (Replicated Growable Array).
//
// Cada caractere inserido tem um identificador (c, r): c é um contador de Lamport
// e r é o id da réplica. Um insert referencia o caractere âncora (o predecessor
// no momento da inserção). A ordem é total: id maior vem primeiro entre irmãos
// que têm a mesma âncora, e um novo elemento pula os elementos seguintes com id
// maior. Remoções são tombstones: o caractere fica na lista, marcado como apagado.
//
// Operações (objetos JSON puros):
//   { t: 'i', c, r, a: { c, r } | null, ch }   inserção do caractere ch após a âncora a
//   { t: 'd', c, r }                            remoção do caractere (c, r)

const keyOf = (c, r) => JSON.stringify([c, r]);

// Ordem total dos ids: primeiro pelo contador, depois pelo id da réplica.
function cmpId(x, y) {
  if (x.c !== y.c) return x.c < y.c ? -1 : 1;
  if (x.r === y.r) return 0;
  return x.r < y.r ? -1 : 1;
}

export class Replica {
  constructor(id) {
    if (typeof id !== 'string' || id.length === 0) {
      throw new TypeError('o id da réplica deve ser uma string não vazia');
    }
    this.id = id;
    this.clock = 0;
    this.list = [];          // todos os elementos (inclusive tombstones), na ordem do documento
    this.nodes = new Map();  // chave (c, r) -> elemento
    this.visible = 0;        // quantidade de caracteres visíveis
    // Operações que esperam uma dependência: chave da dependência -> (chave da op -> op)
    this.waiting = new Map();
  }

  /** Texto atual (sem tombstones). */
  text() {
    let s = '';
    for (const n of this.list) if (!n.deleted) s += n.ch;
    return s;
  }

  /** Quantidade de operações recebidas aguardando dependências. */
  pending() {
    let total = 0;
    for (const ops of this.waiting.values()) total += ops.size;
    return total;
  }

  /** Insere um caractere na posição visível i e devolve a operação. */
  insert(i, ch) {
    if (typeof ch !== 'string' || ch.length !== 1) {
      throw new TypeError('insert recebe exatamente um caractere (um code unit)');
    }
    if (!Number.isInteger(i) || i < 0 || i > this.visible) {
      throw new RangeError(`índice ${i} fora de [0, ${this.visible}]`);
    }
    let anchor = null;
    if (i > 0) {
      const n = this.list[this._rawIndexOfVisible(i - 1)];
      anchor = { c: n.c, r: n.r };
    }
    this.clock += 1;
    const op = { t: 'i', c: this.clock, r: this.id, a: anchor, ch };
    this._integrate(op);
    return op;
  }

  /** Insere uma string caractere a caractere e devolve as operações, em ordem. */
  insertText(i, s) {
    if (typeof s !== 'string') throw new TypeError('insertText recebe uma string');
    const ops = [];
    for (let k = 0; k < s.length; k++) ops.push(this.insert(i + k, s[k]));
    return ops;
  }

  /** Remove o caractere visível na posição i e devolve a operação. */
  delete(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.visible) {
      throw new RangeError(`índice ${i} fora de [0, ${this.visible})`);
    }
    const n = this.list[this._rawIndexOfVisible(i)];
    const op = { t: 'd', c: n.c, r: n.r };
    this._integrate(op);
    return op;
  }

  /** Aplica uma operação local ou remota. Idempotente; tolera entrega fora de ordem. */
  apply(op) {
    const work = [op];
    while (work.length > 0) {
      const o = work.pop();
      if (o.t === 'i') {
        const k = keyOf(o.c, o.r);
        if (this.nodes.has(k)) continue;
        if (o.a && !this.nodes.has(keyOf(o.a.c, o.a.r))) {
          this._wait(keyOf(o.a.c, o.a.r), 'i' + k, o);
          continue;
        }
        this._integrate(o);
        this._release(k, work);
      } else if (o.t === 'd') {
        const k = keyOf(o.c, o.r);
        if (!this.nodes.has(k)) {
          this._wait(k, 'd' + k, o);
          continue;
        }
        this._integrate(o);
      }
    }
    return this;
  }

  // ---- internos ----

  _integrate(o) {
    if (o.t === 'i') {
      const node = { c: o.c, r: o.r, ch: o.ch, deleted: false };
      let pos = 0;
      if (o.a) pos = this.list.indexOf(this.nodes.get(keyOf(o.a.c, o.a.r))) + 1;
      // Pula os elementos com id maior: são descendentes da âncora, que devem ficar antes.
      while (pos < this.list.length && cmpId(this.list[pos], node) > 0) pos++;
      this.list.splice(pos, 0, node);
      this.nodes.set(keyOf(o.c, o.r), node);
      this.visible += 1;
      if (o.c > this.clock) this.clock = o.c;
    } else {
      const node = this.nodes.get(keyOf(o.c, o.r));
      if (!node.deleted) {
        node.deleted = true;
        this.visible -= 1;
      }
    }
  }

  _rawIndexOfVisible(j) {
    let seen = -1;
    for (let k = 0; k < this.list.length; k++) {
      if (!this.list[k].deleted && ++seen === j) return k;
    }
    throw new RangeError(`índice visível ${j} não encontrado`);
  }

  _wait(depKey, opKey, op) {
    let ops = this.waiting.get(depKey);
    if (!ops) {
      ops = new Map();
      this.waiting.set(depKey, ops);
    }
    ops.set(opKey, op);
  }

  _release(depKey, work) {
    const ops = this.waiting.get(depKey);
    if (!ops) return;
    this.waiting.delete(depKey);
    for (const op of ops.values()) work.push(op);
  }
}
