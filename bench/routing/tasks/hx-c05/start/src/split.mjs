import { Ledger } from "./ledger.mjs";

// Divide uma conta de restaurante entre pessoas. Cada item é dividido igualmente.
export function splitItems(items, people) {
  const n = people.length;
  if (n === 0) throw new RangeError("sem pessoas");
  const owed = Object.fromEntries(people.map((p) => [p, 0]));
  for (const item of items) {
    const share = Math.round(item.cents / n);
    for (const p of people) owed[p] += share;
  }
  return owed;
}

export function settleSplit(ledger, payer, items, people) {
  const owed = splitItems(items, people);
  for (const [person, cents] of Object.entries(owed)) {
    if (person === payer) continue;
    ledger.post(person, -cents, "divisão de conta");
    ledger.post(payer, cents, "divisão de conta");
  }
  return owed;
}
