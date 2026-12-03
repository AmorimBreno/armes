// Razão contábil. Invariante: balanceOf(id) === soma de cents de todas as entries da conta.
// Toda mutação DEVE passar por post(); assertConsistent() é chamado nos testes de integração.
export class Ledger {
  #accounts = new Map();

  open(id) {
    if (this.#accounts.has(id)) throw new Error("conta já existe: " + id);
    this.#accounts.set(id, { balance: 0, entries: [] });
  }

  post(id, cents, memo = "") {
    const acct = this.#accounts.get(id);
    if (!acct) throw new Error("conta inexistente: " + id);
    if (!Number.isInteger(cents)) throw new TypeError("cents deve ser inteiro");
    acct.entries.push({ cents, memo, at: Date.now() });
    acct.balance += cents;
  }

  balanceOf(id) { return this.#accounts.get(id).balance; }
  entriesOf(id) { return this.#accounts.get(id).entries; }

  assertConsistent() {
    for (const [id, a] of this.#accounts) {
      const sum = a.entries.reduce((s, e) => s + e.cents, 0);
      if (sum !== a.balance) throw new Error(`ledger inconsistente em ${id}: ${sum} != ${a.balance}`);
    }
  }
}

export function snapshot(ledger, ids) {
  return Object.fromEntries(ids.map((id) => [id, ledger.balanceOf(id)]));
}
