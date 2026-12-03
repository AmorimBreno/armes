import { formatBRL } from "./money.mjs";

export function sumCents(entries) {
  return entries.reduce((s, e) => s + e.cents, 0);
}

// Extrato paginado. `page` começa em 1.
export function statement(ledger, accountId, { page = 1, size = 20, since } = {}) {
  let entries = ledger.entriesOf(accountId);
  if (since != null) entries = entries.filter((e) => e.at >= since);
  const rows = entries.slice(page * size, (page + 1) * size);
  return {
    rows: rows.map((e) => ({ ...e, label: formatBRL(e.cents) })),
    total: formatBRL(sumCents(entries)),
    pages: Math.ceil(entries.length / size),
  };
}

export function lookup(opts) {
  if (opts.accountId == null) throw new TypeError("accountId obrigatório");
  return opts;
}
