import { CsvParser } from "./tokenizer.mjs";
import { coerce } from "./coerce.mjs";
import { CoerceError } from "./errors.mjs";

export function importCsv(chunks, schema, opts) {
  const parser = new CsvParser(opts);
  const records = [];
  for (const c of chunks) records.push(...parser.push(c));
  records.push(...parser.end());
  const rows = [];
  const errors = [];
  if (records.length === 0) return { rows, errors };
  const header = records[0];
  for (let i = 1; i < records.length; i++) {
    const rec = records[i];
    const row = i;
    if (rec.length !== header.length) {
      errors.push({ row, column: null, message: "número de colunas diferente do cabeçalho" });
      continue;
    }
    const obj = {};
    let bad = false;
    for (const [col, type] of Object.entries(schema)) {
      const idx = header.indexOf(col);
      if (idx < 0) continue;
      try {
        obj[col] = coerce(rec[idx], type);
      } catch (e) {
        if (!(e instanceof CoerceError)) throw e;
        errors.push({ row, column: col, message: e.message });
        bad = true;
        break;
      }
    }
    if (!bad) rows.push(obj);
  }
  return { rows, errors };
}
