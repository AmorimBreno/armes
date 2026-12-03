// Estorno de um lançamento: cria o lançamento inverso com a mesma memo.
export function reverseEntry(ledger, accountId, index) {
  const entries = ledger.entriesOf(accountId);
  const original = entries[index];
  if (!original) throw new RangeError("lançamento inexistente");
  if (original.reversed) throw new Error("já estornado");

  original.reversed = true;
  entries.push({ cents: -original.cents, memo: "estorno: " + original.memo, at: Date.now() });
  return entries.length - 1;
}
