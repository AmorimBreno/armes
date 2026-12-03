import test from "node:test";
import assert from "node:assert/strict";
import { parseAll, CsvParser } from "../src/tokenizer.mjs";
import { stringify } from "../src/writer.mjs";
import { parseDate, formatDate } from "../src/dates.mjs";
import { importCsv } from "../src/import.mjs";

test("parse básico", () => {
  assert.deepEqual(parseAll('a,b\n1,"x,y"\n'), [["a", "b"], ["1", "x,y"]]);
  assert.deepEqual(parseAll('a,"he said ""hi"""\r\nz,w'), [["a", 'he said "hi"'], ["z", "w"]]);
});

test("streaming simples", () => {
  const p = new CsvParser();
  const out = [...p.push("a,b\n1,"), ...p.push("2\n"), ...p.end()];
  assert.deepEqual(out, [["a", "b"], ["1", "2"]]);
});

test("stringify", () => {
  assert.equal(stringify([["a", "b,c"], ["1", 'q"']]), 'a,"b,c"\n1,"q"""\n');
});

test("datas", () => {
  assert.equal(formatDate(parseDate("2024-03-10T12:00:00-03:00")), "2024-03-10T15:00:00.000Z");
  assert.equal(formatDate(parseDate("05/02/2024")), "2024-02-05T00:00:00.000Z");
  assert.throws(() => parseDate("hoje"));
});

test("import", () => {
  const { rows, errors } = importCsv(["id,v,d\n1,2.5,2024-01-01\n", "x,1,2024-01-01\n"], { id: "int", v: "decimal", d: "date" });
  assert.equal(rows.length, 1);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].row, 2);
});
