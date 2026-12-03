import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { query } from '../src/sql.js';

let seed = 20240607; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; const ri = n => Math.floor(rnd() * n); const pick = a => a[ri(a.length)];
const words = ['alfa', 'Beta', 'gama', 'DELTA', 'eps', 'a_b', 'ab%', '', 'Zeta', 'alFa'];
const maybe = (p, v) => (rnd() < p ? null : v);
function mkTables() {
  const t1 = { columns: ['id', 'a', 'b', 's'], rows: [] }, t2 = { columns: ['id', 'a', 'c', 's'], rows: [] };
  for (let i = 1; i <= 4 + ri(8); i++) t1.rows.push([i, maybe(0.2, ri(12) - 4), maybe(0.2, ri(7) - 2), maybe(0.2, pick(words))]);
  for (let i = 1; i <= 3 + ri(8); i++) t2.rows.push([i, maybe(0.2, ri(12) - 4), maybe(0.2, ri(5)), maybe(0.2, pick(words))]);
  return { t1, t2 };
}
function oracle(tables, sql) {
  const db = new DatabaseSync(':memory:');
  for (const [n, t] of Object.entries(tables)) { db.exec(`CREATE TABLE ${n}(${t.columns.join(',')})`); const ins = db.prepare(`INSERT INTO ${n} VALUES (${t.columns.map(() => '?').join(',')})`); for (const r of t.rows) ins.run(...r.map(v => (Number.isInteger(v) ? BigInt(v) : v))); }
  const st = db.prepare(sql); st.setReturnArrays(true); st.setReadBigInts(true); return st.all().map(r => [...r].map(v => (typeof v === 'bigint' ? Number(v) : v)));
}
const norm = rows => rows.map(r => r.map(v => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 + 0 : v)));
const key = r => JSON.stringify(r, (k, v) => (v === undefined ? null : v));
function same(got, want, ordered, ctx) {
  assert.ok(Array.isArray(got), 'resultado deve ser array: ' + ctx);
  const g = norm(got), w = norm(want);
  if (!ordered) { g.sort((x, y) => (key(x) < key(y) ? -1 : 1)); w.sort((x, y) => (key(x) < key(y) ? -1 : 1)); }
  assert.deepEqual(g, w, ctx);
}
function run(tables, sql, ordered = false) {
  let want; try { want = oracle(tables, sql); } catch { return false; }
  let got; try { got = query(tables, sql); } catch (e) { assert.fail(`lançou ${e.message} em: ${sql}`); }
  same(got, want, ordered, sql); return true;
}

// ---------- geradores de expressão tipados
const COLS = { t1: { i: ['id', 'a', 'b'], s: ['s'] }, t2: { i: ['id', 'a', 'c'], s: ['s'] } };
function iexp(d, sc) {
  const r = rnd();
  if (d <= 0 || r < 0.3) return pick([...sc.flatMap(q => COLS[q.t].i.map(c => `${q.al}.${c}`)), 'NULL', '0', '1', '2', '3', '-1', '7', '2.5', '-0.5']);
  if (r < 0.6) return `(${iexp(d - 1, sc)} ${pick(['+', '-', '*', '/', '/', '%'])} ${iexp(d - 1, sc)})`;
  if (r < 0.65) return `ABS(${iexp(d - 1, sc)})`;
  if (r < 0.7) return `COALESCE(${iexp(d - 1, sc)}, ${iexp(d - 1, sc)})`;
  if (r < 0.75) return `NULLIF(${iexp(d - 1, sc)}, ${iexp(d - 1, sc)})`;
  if (r < 0.8) return `IFNULL(${iexp(d - 1, sc)}, ${iexp(d - 1, sc)})`;
  if (r < 0.86) return `CASE WHEN ${bexp(d - 1, sc)} THEN ${iexp(d - 1, sc)} ELSE ${iexp(d - 1, sc)} END`;
  if (r < 0.9) return `CASE ${iexp(d - 1, sc)} WHEN ${pick(['0', '1', '2', 'NULL'])} THEN ${iexp(d - 1, sc)} WHEN 3 THEN 10 END`;
  if (r < 0.95) return `LENGTH(${sexp(d - 1, sc)})`;
  return `(${bexp(d - 1, sc)})`;
}
function sexp(d, sc) {
  const r = rnd();
  if (d <= 0 || r < 0.4) return pick([...sc.flatMap(q => COLS[q.t].s.map(c => `${q.al}.${c}`)), "'abc'", "'Alfa'", "''", 'NULL', "'a%'"]);
  if (r < 0.55) return `UPPER(${sexp(d - 1, sc)})`; if (r < 0.65) return `LOWER(${sexp(d - 1, sc)})`;
  if (r < 0.8) return `(${sexp(d - 1, sc)} || ${rnd() < 0.5 ? sexp(d - 1, sc) : iexp(d - 1, sc)})`;
  if (r < 0.9) return `SUBSTR(${sexp(d - 1, sc)}, ${pick(['0', '1', '2', '-1', '-2', '3', '10'])})`;
  return `SUBSTR(${sexp(d - 1, sc)}, ${pick(['0', '1', '2', '-1', '-2'])}, ${pick(['0', '1', '2', '3', '-1'])})`;
}
function bexp(d, sc) {
  const r = rnd();
  if (d <= 0 || r < 0.2) return `${iexp(0, sc)} ${pick(['<', '<=', '>', '>=', '=', '!=', '<>', '==', 'IS', 'IS NOT'])} ${iexp(0, sc)}`;
  if (r < 0.32) return `${iexp(d - 1, sc)} ${pick(['<', '<=', '>', '>=', '=', '<>', 'IS', 'IS NOT'])} ${iexp(d - 1, sc)}`;
  if (r < 0.4) return `${sexp(d - 1, sc)} ${pick(['<', '=', '>=', '<>', 'IS'])} ${sexp(d - 1, sc)}`;
  if (r < 0.46) return `${iexp(d - 1, sc)} ${pick(['<', '=', '>'])} ${sexp(d - 1, sc)}`;
  if (r < 0.58) return `(${bexp(d - 1, sc)} ${pick(['AND', 'OR'])} ${bexp(d - 1, sc)})`;
  if (r < 0.64) return `NOT (${bexp(d - 1, sc)})`;
  if (r < 0.72) return `${iexp(d - 1, sc)} IS ${pick(['', 'NOT '])}NULL`;
  if (r < 0.78) return `${iexp(d - 1, sc)} ${pick(['', 'NOT '])}IN (${Array.from({ length: 1 + ri(3) }, () => pick([iexp(0, sc), iexp(0, sc), 'NULL'])).join(', ')})`;
  if (r < 0.84) return `${iexp(d - 1, sc)} ${pick(['', 'NOT '])}BETWEEN ${iexp(0, sc)} AND ${iexp(0, sc)}`;
  if (r < 0.94) return `${sexp(d - 1, sc)} ${pick(['', 'NOT '])}LIKE ${pick(["'a%'", "'%a'", "'_eta'", "'%'", "'a_b'", "'ab\\%'", "'%L%'", "'alfa'", 'NULL', "''"])}`;
  return `${sexp(d - 1, sc)} ${pick(['', 'NOT '])}IN ('alfa', 'Beta', ${pick(['NULL', "'zz'"])})`;
}
const AGG = sc => pick(['COUNT(*)', `COUNT(${iexp(1, sc)})`, `COUNT(DISTINCT ${iexp(0, sc)})`, `SUM(${iexp(1, sc)})`, `AVG(${iexp(1, sc)})`, `MIN(${iexp(1, sc)})`, `MAX(${iexp(1, sc)})`, `MIN(${sexp(0, sc)})`, `MAX(${sexp(0, sc)})`, `SUM(${iexp(0, sc)})`]);

function genQuery(tables) {
  const mode = rnd();
  const t1 = { t: 't1', al: pick(['t1', 'x']) }, t2 = { t: 't2', al: pick(['t2', 'y']) };
  const useJoin = rnd() < 0.4; const sc = useJoin ? [t1, t2] : [rnd() < 0.5 ? t1 : t2];
  let from = `${sc[0].t} ${sc[0].al}`;
  if (useJoin) {
    const kind = pick(['JOIN', 'INNER JOIN', 'LEFT JOIN', 'LEFT OUTER JOIN', ',']);
    if (kind === ',') from += `, ${t2.t} ${t2.al}`; else from += ` ${kind} ${t2.t} AS ${t2.al} ON ${pick([`${t1.al}.a = ${t2.al}.a`, `${t1.al}.id = ${t2.al}.id`, bexp(1, sc), `${t1.al}.a < ${t2.al}.a AND ${t1.al}.id <> ${t2.al}.id`])}`;
  }
  const where = rnd() < 0.55 ? ` WHERE ${bexp(2, sc)}` : '';
  let sql, ordered = false;
  if (mode < 0.45) { // projeção simples
    const n = 1 + ri(3); const items = Array.from({ length: n }, (_, i) => `${rnd() < 0.7 ? iexp(2, sc) : sexp(2, sc)} AS c${i + 1}`);
    const dist = rnd() < 0.2 ? 'DISTINCT ' : '';
    sql = `SELECT ${dist}${items.join(', ')} FROM ${from}${where}`;
    if (rnd() < 0.5) { sql += ` ORDER BY ${Array.from({ length: n }, (_, i) => `${i + 1} ${pick(['', 'ASC', 'DESC'])}`).join(', ')}`; ordered = true; if (rnd() < 0.5) sql += ` LIMIT ${ri(6)}${rnd() < 0.5 ? ` OFFSET ${ri(4)}` : ''}`; }
  } else if (mode < 0.55) { // estrela
    sql = `SELECT ${pick(['*', `${sc[0].al}.*`])} FROM ${from}${where}`;
    if (rnd() < 0.5) { sql += ' ORDER BY 1, 2, 3, 4'; ordered = false; }
  } else if (mode < 0.8) { // agregação com group by
    const g = pick([`${sc[0].al}.a`, `${sc[0].al}.s`, `(${sc[0].al}.a % 3)`, `${sc[0].al}.b`.replace('.b', sc[0].t === 't1' ? '.b' : '.c')]);
    const aggs = Array.from({ length: 1 + ri(2) }, () => AGG(sc));
    sql = `SELECT ${g} AS g, ${aggs.map((a, i) => `${a} AS v${i}`).join(', ')} FROM ${from}${where} GROUP BY ${rnd() < 0.8 ? g : '1'}`;
    if (rnd() < 0.5) sql += ` HAVING ${pick([`COUNT(*) > ${ri(3)}`, `${AGG(sc)} IS NOT NULL`, `${pick(['SUM', 'MAX', 'MIN'])}(${iexp(0, sc)}) ${pick(['>', '<', '='])} ${ri(5)}`])}`;
    if (rnd() < 0.5) { sql += ` ORDER BY ${Array.from({ length: aggs.length + 1 }, (_, i) => `${i + 1} ${pick(['', 'DESC'])}`).join(', ')}`; ordered = true; if (rnd() < 0.4) sql += ` LIMIT ${1 + ri(4)}`; }
  } else if (mode < 0.92) { // agregação global
    const aggs = Array.from({ length: 1 + ri(4) }, () => AGG(sc));
    sql = `SELECT ${aggs.join(', ')} FROM ${from}${where}`;
  } else { // union
    const a = `SELECT ${iexp(1, [sc[0]])} FROM ${sc[0].t} ${sc[0].al}`, b = `SELECT ${iexp(1, [sc[0]])} FROM ${sc[0].t} ${sc[0].al}`;
    sql = `${a} ${pick(['UNION', 'UNION ALL'])} ${b}`;
  }
  return { sql, ordered };
}

test('exemplos fixos de armadilhas do SQLite', () => {
  const tables = mkTables(); const T = { t1: tables.t1, t2: tables.t2 };
  const sqls = ['SELECT 7/2, -7/2, 7/2.0, 7%3, -7%3, 5/0, 5%0, 1/0.0', 'SELECT NULL AND 0, NULL OR 1, NOT NULL, NULL IS NULL, 1 IS NULL, NULL = NULL', "SELECT 1 < 'a', 'a' < 'b', 1 = '1', 2 > 1, NULL < 1", "SELECT 'abc' LIKE 'ABC', 'a_c' LIKE 'a\\_c', 'abc' LIKE 'a%', 'abc' NOT LIKE 'x%'",
    'SELECT 1 IN (2, NULL), 1 IN (1, NULL), 1 NOT IN (2, NULL), NULL IN (1)', "SELECT SUBSTR('hello', 2), SUBSTR('hello', -3), SUBSTR('hello', 0, 2), SUBSTR('hello', 2, 100), SUBSTR('hello', -3, 2), SUBSTR('hello', 3, -1)", "SELECT 1 || 2, 'a' || NULL, 1.5 || 'x'",
    'SELECT COUNT(*), SUM(a), AVG(a), MIN(a), MAX(a), COUNT(a), COUNT(DISTINCT a) FROM t1 WHERE 1 = 0', 'SELECT COUNT(*), SUM(a), AVG(a), MIN(a), MAX(a), COUNT(a), COUNT(DISTINCT a), SUM(a * 1.5) FROM t1', 'SELECT a, COUNT(*) FROM t1 GROUP BY a ORDER BY a',
    'SELECT CASE WHEN a > 3 THEN 1 WHEN a IS NULL THEN 2 END FROM t1', 'SELECT t1.id, t2.id FROM t1 LEFT JOIN t2 ON t1.a = t2.a ORDER BY 1, 2', 'SELECT x.id FROM t1 AS x, t2 y WHERE x.a = y.a ORDER BY 1', 'SELECT id, a FROM t1 ORDER BY a DESC, id', 'SELECT id, a FROM t1 ORDER BY a, id LIMIT 3 OFFSET 1', 'SELECT DISTINCT a FROM t1 ORDER BY a', 'select ID, A from T1 order by id'];
  for (const sql of sqls) assert.ok(run(T, sql, /ORDER BY/i.test(sql)), sql);
});
test('erros', () => {
  const T = mkTables();
  for (const sql of ['SELEC 1', 'SELECT nope FROM t1', 'SELECT 1 FROM nope', 'SELECT a FROM t1 WHERE', 'SELECT a, FROM t1', "SELECT 'abc FROM t1", 'SELECT a FROM t1 t2 JOIN']) assert.throws(() => query(T, sql), Error, sql);
});
test('fuzz diferencial contra o SQLite: 1500 consultas em vários bancos', () => {
  let ok = 0, tot = 0;
  for (let b = 0; b < 30; b++) {
    const T = mkTables();
    for (let k = 0; k < 120; k++) { const { sql, ordered } = genQuery(T); tot++; if (run(T, sql, ordered)) ok++; }
  }
  assert.ok(ok > 2500, `poucas consultas válidas: ${ok}/${tot}`);
});
