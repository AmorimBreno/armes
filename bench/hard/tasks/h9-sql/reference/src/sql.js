// Referência: delega ao SQLite (node:sqlite). Serve para provar que o harness de testes é consistente.
import { DatabaseSync } from 'node:sqlite';
export function query(tables, sql) {
  const db = new DatabaseSync(':memory:');
  for (const [n, t] of Object.entries(tables)) {
    db.exec(`CREATE TABLE ${n}(${t.columns.join(',')})`);
    const ins = db.prepare(`INSERT INTO ${n} VALUES (${t.columns.map(() => '?').join(',')})`);
    for (const r of t.rows) ins.run(...r.map(v => (Number.isInteger(v) ? BigInt(v) : v)));
  }
  const st = db.prepare(sql); st.setReturnArrays(true); st.setReadBigInts(true);
  return st.all().map(r => [...r].map(v => (typeof v === 'bigint' ? Number(v) : v)));
}
