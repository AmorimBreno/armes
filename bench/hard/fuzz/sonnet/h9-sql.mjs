// Fuzzer diferencial: implementação em src/sql.js vs SQLite real (node:sqlite, só aqui).
// Roda em worker; o thread principal vigia travamentos. Semente fixa.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IMPL = process.env.FUZZ_IMPL || path.join(HERE, '..', 'src', 'sql.js');
const TOTAL_MS = 18000, STALL_MS = 3000;

if (isMainThread) {
  const w = new Worker(fileURLToPath(import.meta.url), { workerData: { impl: IMPL } });
  let cur = null, last = Date.now(), done = false;
  const finish = (code, msg) => { if (done) return; done = true; if (msg) console.log(msg); w.terminate().then(() => process.exit(code)); setTimeout(() => process.exit(code), 500).unref(); };
  w.on('message', (m) => {
    last = Date.now();
    if (m.cur !== undefined) cur = m.cur;
    if (m.fail) finish(1, m.fail);
    if (m.ok) finish(0, m.ok);
  });
  w.on('error', (e) => finish(1, 'ERRO INTERNO do fuzzer/worker: ' + (e && e.stack || e)));
  w.on('exit', () => finish(1, 'worker terminou sem resultado'));
  setInterval(() => {
    if (Date.now() - last > STALL_MS) finish(1, 'TRAVAMENTO da implementação (>' + STALL_MS + 'ms) em:\n' + cur);
  }, 200);
} else {
  const { DatabaseSync } = await import('node:sqlite');
  const { query } = await import(pathToFileURL(workerData.impl).href);
  run(DatabaseSync, query);
}

function run(DatabaseSync, query) {
  const start = Date.now();
  let seed = 0xC0FFEE;
  const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const chance = (p) => rnd() < p;

  // ---------- dados ----------
  const STR = ['', 'a', 'A', 'ab', 'Ab', 'b', 'aB_', 'a%b', 'abc', 'zz', 'B', ' ', '1', '10', '2', 'x_y', 'Ba'];
  const UNI = [...STR, 'é', 'éa', 'aé', '日本', 'ñandú'];
  const SCHEMA = { t1: ['id', 'a', 'b', 's', 'u'], t2: ['k', 'x', 'y', 't'] };
  function genData(real) {
    const num = () => chance(0.2) ? null : ri(-3, 4);
    const numR = () => chance(0.2) ? null : real && chance(0.5) ? pick([0.5, -1.5, 2.25, 1.75, -0.25, 3.5]) : ri(-3, 4);
    const str = (src) => chance(0.15) ? null : pick(src);
    const mk = (n, f) => Array.from({ length: n }, f);
    const n1 = chance(0.08) ? 0 : ri(1, 7), n2 = chance(0.08) ? 0 : ri(1, 6);
    return {
      t1: { columns: SCHEMA.t1.slice(), rows: mk(n1, (_, i) => [chance(0.8) ? i + 1 : ri(1, 4), num(), numR(), str(STR), str(UNI)]) },
      t2: { columns: SCHEMA.t2.slice(), rows: mk(n2, () => [chance(0.9) ? ri(1, 5) : null, num(), numR(), str(STR)]) },
    };
  }
  const lit = (v) => v === null ? 'NULL' : typeof v === 'string' ? "'" + v.replace(/'/g, "''") + "'" : String(v);
  function mkDb(tables) {
    const db = new DatabaseSync(':memory:');
    for (const [n, t] of Object.entries(tables)) {
      db.exec(`CREATE TABLE ${n}(${t.columns.join(',')})`);
      for (const r of t.rows) db.exec(`INSERT INTO ${n} VALUES(${r.map(lit).join(',')})`);
    }
    return db;
  }
  function oracle(tables, sql) {
    const db = mkDb(tables);
    try { const st = db.prepare(sql); st.setReturnArrays(true); return { rows: st.all().map((r) => Array.from(r)) }; }
    catch (e) { return { err: e }; }
    finally { db.close(); }
  }

  // ---------- gerador ----------
  let real = false;
  // fonte: {ref, cols:[{n, k}]} k: i inteiro, n numérico (talvez real), s ascii, u unicode
  const KINDS = { t1: { id: 'i', a: 'i', b: 'n', s: 's', u: 'u' }, t2: { k: 'i', x: 'i', y: 'n', t: 's' } };
  const kw = (s) => chance(0.15) ? s.toLowerCase() : s;
  const id = (s) => chance(0.1) ? s.toUpperCase() : s;
  function colsOf(sc, kinds, noBare) {
    const out = [];
    for (const s of sc) for (const [n, k] of Object.entries(KINDS[s.tab])) if (kinds.includes(k)) out.push(`${id(s.ref)}.${id(n)}`);
    return out;
  }
  function bareCol(sc, kinds) { const c = colsOf(sc, kinds); return c.length ? pick(c) : null; }
  const intCols = (sc) => colsOf(sc, ['i']);
  function intE(sc, d) {
    if (d <= 0 || chance(0.25)) return chance(0.6) ? pick(intCols(sc)) : String(pick([0, 1, 2, 3, -1, 5, 0, 7]));
    const r = rnd();
    if (r < 0.45) return `(${intE(sc, d - 1)} ${pick(['+', '-', '*', '/', '%'])} ${intE(sc, d - 1)})`;
    if (r < 0.55) return `ABS(${intE(sc, d - 1)})`;
    if (r < 0.65) return `LENGTH(${strE(sc, d - 1)})`;
    if (r < 0.75) return `COALESCE(${intE(sc, d - 1)}, ${intE(sc, d - 1)})`;
    if (r < 0.8) return `IFNULL(${intE(sc, d - 1)}, ${intE(sc, d - 1)})`;
    if (r < 0.85) return `NULLIF(${intE(sc, d - 1)}, ${intE(sc, d - 1)})`;
    if (r < 0.92) return `CASE WHEN ${boolE(sc, d - 1)} THEN ${intE(sc, d - 1)} ${chance(0.7) ? 'ELSE ' + intE(sc, d - 1) + ' ' : ''}END`;
    if (r < 0.96) return `CASE ${intE(sc, d - 1)} WHEN ${intE(sc, d - 1)} THEN ${intE(sc, d - 1)} WHEN ${intE(sc, d - 1)} THEN ${intE(sc, d - 1)} END`;
    return boolE(sc, d - 1);
  }
  function divOperand(sc, d) {
    // só operandos cujo "tipo inteiro/real" é inequívoco em JS
    const r = rnd();
    if (r < 0.5) return intE(sc, d);
    if (r < 0.8) return bareCol(sc, ['i', 'n']);
    return real ? pick(['2.0', '0.5', '4.0', '1.5']) : String(pick([2, 3, 0, -2]));
  }
  function numE(sc, d) {
    if (d <= 0 || chance(0.25)) {
      const r = rnd();
      if (r < 0.45) return bareCol(sc, ['i', 'n']);
      if (r < 0.75 || !real) return String(pick([0, 1, 2, 3, -1, 5, 10]));
      return pick(['0.5', '2.5', '1.0', '2.0', '1.25']);
    }
    const r = rnd();
    if (r < 0.2) return `(${numE(sc, d - 1)} ${pick(['+', '-', '*'])} ${numE(sc, d - 1)})`;
    if (r < 0.32) return `(${divOperand(sc, d - 1)} / ${divOperand(sc, d - 1)})`;
    if (r < 0.4) return real ? numE(sc, d - 1) : `(${intE(sc, d - 1)} % ${intE(sc, d - 1)})`;
    if (r < 0.5) return `ABS(${numE(sc, d - 1)})`;
    if (r < 0.58) return `COALESCE(${numE(sc, d - 1)}, ${numE(sc, d - 1)})`;
    if (r < 0.63) return `IFNULL(${numE(sc, d - 1)}, ${numE(sc, d - 1)})`;
    if (r < 0.68) return `NULLIF(${numE(sc, d - 1)}, ${numE(sc, d - 1)})`;
    if (r < 0.78) return `CASE WHEN ${boolE(sc, d - 1)} THEN ${numE(sc, d - 1)} ${chance(0.7) ? 'ELSE ' + numE(sc, d - 1) + ' ' : ''}END`;
    if (r < 0.83) return `CASE ${numE(sc, d - 1)} WHEN ${numE(sc, d - 1)} THEN ${numE(sc, d - 1)} ELSE ${numE(sc, d - 1)} END`;
    return intE(sc, d - 1);
  }
  function strLit() { return lit(pick(chance(0.2) ? ['', 'a', "it's"] : STR)); }
  function strE(sc, d, ascii) {
    const kinds = ascii ? ['s'] : ['s', 'u'];
    if (d <= 0 || chance(0.3)) return chance(0.7) ? bareCol(sc, kinds) : strLit();
    const r = rnd();
    if (r < 0.2) return `(${strE(sc, d - 1)} || ${chance(0.7) ? strE(sc, d - 1) : intE(sc, d - 1)})`;
    if (r < 0.3) return `UPPER(${strE(sc, d - 1, true)})`;
    if (r < 0.4) return `LOWER(${strE(sc, d - 1, true)})`;
    if (r < 0.65) { const i = intE(sc, 1); return chance(0.4) ? `SUBSTR(${strE(sc, d - 1)}, ${i})` : `SUBSTR(${strE(sc, d - 1)}, ${i}, ${intE(sc, 1)})`; }
    if (r < 0.75) return `COALESCE(${strE(sc, d - 1, ascii)}, ${strE(sc, d - 1, ascii)})`;
    if (r < 0.8) return `NULLIF(${strE(sc, d - 1, ascii)}, ${strE(sc, d - 1, ascii)})`;
    if (r < 0.9) return `CASE WHEN ${boolE(sc, d - 1)} THEN ${strE(sc, d - 1, ascii)} ELSE ${strE(sc, d - 1, ascii)} END`;
    return `CASE ${strE(sc, d - 1, ascii)} WHEN ${strE(sc, d - 1, ascii)} THEN ${strE(sc, d - 1, ascii)} END`;
  }
  const CMP = ['=', '<>', '!=', '<', '<=', '>', '>='];
  function boolE(sc, d) {
    if (d <= 0) return `${numE(sc, 0)} ${pick(CMP)} ${numE(sc, 0)}`;
    const r = rnd();
    if (r < 0.2) return `${numE(sc, d - 1)} ${pick(CMP)} ${numE(sc, d - 1)}`;
    if (r < 0.3) return `${strE(sc, d - 1)} ${pick(CMP)} ${strE(sc, d - 1)}`;
    if (r < 0.34) return `${numE(sc, d - 1)} ${pick(CMP)} ${strE(sc, d - 1)}`;
    if (r < 0.4) return `${numE(sc, d - 1)} ${pick(['IS', 'IS NOT'])} ${numE(sc, d - 1)}`;
    if (r < 0.44) return `${strE(sc, d - 1)} ${pick(['IS', 'IS NOT'])} ${strE(sc, d - 1)}`;
    if (r < 0.5) return `${chance(0.5) ? numE(sc, d - 1) : strE(sc, d - 1)} IS ${chance(0.5) ? 'NOT ' : ''}NULL`;
    if (r < 0.6) return `(${boolE(sc, d - 1)} ${pick(['AND', 'OR'])} ${boolE(sc, d - 1)})`;
    if (r < 0.65) return `NOT ${boolE(sc, d - 1)}`;
    if (r < 0.73) {
      const pat = chance(0.7) ? lit(pick(['a%', '%b', '_a%', '%', 'A_', '', 'a_c', '%B%', 'ab', '___', '_', '%a%b%', '1%', 'x_y', 'É%'])) : strE(sc, 1);
      return `${strE(sc, d - 1)} ${chance(0.3) ? 'NOT ' : ''}LIKE ${pat}`;
    }
    if (r < 0.84) {
      const items = Array.from({ length: ri(1, 4) }, () => chance(0.15) ? 'NULL' : numE(sc, 1));
      return `${numE(sc, d - 1)} ${chance(0.3) ? 'NOT ' : ''}IN (${items.join(', ')})`;
    }
    if (r < 0.88) {
      const items = Array.from({ length: ri(1, 3) }, () => chance(0.15) ? 'NULL' : strE(sc, 1));
      return `${strE(sc, d - 1)} ${chance(0.3) ? 'NOT ' : ''}IN (${items.join(', ')})`;
    }
    if (r < 0.95) return `${numE(sc, d - 1)} BETWEEN ${numE(sc, d - 1)} AND ${numE(sc, d - 1)}`;
    return chance(0.5) ? numE(sc, d - 1) : `(${boolE(sc, d - 1)})`;
  }
  const anyE = (sc, d) => { const r = rnd(); return r < 0.55 ? numE(sc, d) : r < 0.85 ? strE(sc, d) : boolE(sc, d); };

  function genFrom() {
    const nt = chance(0.5) ? 1 : chance(0.7) ? 2 : 3;
    const tabs = Array.from({ length: nt }, () => pick(['t1', 't2']));
    const sc = [];
    let from = '';
    const cnt = {};
    for (let i = 0; i < nt; i++) {
      const tab = tabs[i];
      cnt[tab] = (cnt[tab] || 0) + 1;
      const dup = tabs.filter((x) => x === tab).length > 1;
      const aliased = dup || chance(0.3);
      const ref = aliased ? pick(['p', 'q', 'r', 'z']) + i : tab;
      const cur = { tab, ref };
      const tn = id(tab);
      const tdecl = aliased ? `${tn} ${chance(0.5) ? kw('AS') + ' ' : ''}${id(ref)}` : tn;
      if (i === 0) from = tdecl;
      else {
        const j = rnd();
        if (j < 0.2) from += `, ${tdecl}`;
        else {
          const jt = pick(['JOIN', 'INNER JOIN', 'LEFT JOIN', 'LEFT OUTER JOIN', 'LEFT JOIN']);
          sc.push(cur);
          const on = chance(0.7) ? `${bareCol(sc, ['i'])} = ${bareCol(sc, ['i'])}` : boolE(sc, 2);
          sc.pop();
          from += ` ${kw(jt)} ${tdecl} ${kw('ON')} ${on}`;
        }
      }
      sc.push(cur);
    }
    return { sc, from };
  }
  const where = (sc) => chance(0.6) ? ` ${kw('WHERE')} ${boolE(sc, ri(1, 3))}` : '';

  function aggE(sc) {
    const r = rnd();
    const dist = !real && chance(0.25) ? 'DISTINCT ' : '';
    if (r < 0.15) return 'COUNT(*)';
    if (r < 0.3) return `COUNT(${dist}${anyE(sc, 1)})`;
    if (r < 0.45) return `SUM(${numE(sc, 1)})`;
    if (r < 0.55) return `AVG(${numE(sc, 1)})`;
    if (r < 0.7) return `MIN(${anyE(sc, 1)})`;
    if (r < 0.85) return `MAX(${anyE(sc, 1)})`;
    if (r < 0.9) return `SUM(${dist}${intE(sc, 1)})`;
    return `COUNT(${dist}${bareCol(sc, ['i', 'n', 's'])})`;
  }
  function aggItem(sc) {
    const r = rnd();
    if (r < 0.6) return aggE(sc);
    if (r < 0.75) return `COALESCE(${aggE(sc)}, ${pick(['0', '-1', "'z'"])})`;
    if (r < 0.9) return `(${aggE(sc)} ${pick(['+', '-', '*'])} ${chance(0.5) ? aggE(sc) : '1'})`;
    return `CASE WHEN ${aggE(sc)} ${pick(CMP)} ${ri(0, 3)} THEN ${aggE(sc)} ELSE ${aggE(sc)} END`;
  }

  // retorna {sql, ncols, orderable}
  function genSelect(opts = {}) {
    const { sc, from } = genFrom();
    const wh = where(sc);
    let items = [], tail = '', ncols;
    const agg = !opts.noAgg && chance(0.35);
    let distinct = '';
    let gb = '';
    if (agg) {
      const keys = [];
      const nk = chance(0.3) ? 0 : ri(1, 2);
      for (let i = 0; i < nk; i++) keys.push(chance(0.6) ? (chance(0.6) ? bareCol(sc, ['i', 's']) : strE(sc, 1)) : intE(sc, 1));
      const na = ri(1, 3);
      const aggs = Array.from({ length: na }, () => aggItem(sc));
      items = [...keys, ...aggs];
      if (nk) {
        gb = ` ${kw('GROUP BY')} ` + keys.map((k, i) => (i === 0 && chance(0.3)) ? '1' : k).join(', ');
        if (chance(0.5)) gb += ` ${kw('HAVING')} ` + pick([
          () => `${aggE(sc)} ${pick(CMP)} ${ri(0, 3)}`,
          () => `COUNT(*) > ${ri(0, 2)}`,
          () => `${aggE(sc)} IS NOT NULL`,
          () => `(${aggE(sc)} ${pick(CMP)} ${ri(0, 3)} OR ${keys[0]} IS NULL)`,
        ])();
      }
      ncols = items.length;
    } else {
      if (!opts.ncols && chance(0.15)) {
        const si = ri(-1, sc.length - 1);
        const star = si < 0 ? '*' : `${id(sc[si].ref)}.*`;
        items = [star];
        ncols = si < 0 ? sc.reduce((n, s) => n + SCHEMA[s.tab].length, 0) : SCHEMA[sc[si].tab].length;
      } else {
        const n = opts.ncols || ri(1, 4);
        items = Array.from({ length: n }, () => anyE(sc, ri(0, 3)));
        ncols = n;
      }
      if (!opts.noDistinct && !real && chance(0.2)) distinct = kw('DISTINCT') + ' ';
    }
    const aliasSel = !opts.ncols && items.length && !items[0].includes('*');
    const names = [];
    const itemSql = items.map((it, i) => {
      if (aliasSel && chance(0.3)) { const a = 'c' + i; names[i] = a; return `${it} ${chance(0.5) ? kw('AS') + ' ' : ''}${a}`; }
      return it;
    });
    const sql = `${kw('SELECT')} ${distinct}${itemSql.join(', ')} ${kw('FROM')} ${from}${wh}${gb}`;
    return { sql, ncols, names, agg };
  }

  function genQuery() {
    const kind = rnd();
    let sql, ncols, names = [], isUnion = false;
    if (kind < 0.12) {
      // UNION
      const n = ri(1, 3);
      const op = real ? 'UNION ALL' : pick(['UNION', 'UNION ALL']);
      const a = genSelect({ ncols: n, noDistinct: true, noAgg: true }), b = genSelect({ ncols: n, noDistinct: true, noAgg: true });
      sql = `${a.sql} ${kw(op)} ${b.sql}`; ncols = n; isUnion = true;
    } else if (kind < 0.16) {
      // sem FROM
      const sc = [];
      const n = ri(1, 3);
      const it = Array.from({ length: n }, () => chance(0.5) ? numE0() : strE0());
      sql = `SELECT ${it.join(', ')}`; ncols = n;
      return { sql, ncols, order: [], total: false, noFrom: true };
    } else { const s = genSelect(); sql = s.sql; ncols = s.ncols; names = s.names; }
    // ORDER BY / LIMIT
    let order = [], total = false;
    if (chance(0.65)) {
      const cols = Array.from({ length: ncols }, (_, i) => i);
      for (let i = cols.length - 1; i > 0; i--) { const j = ri(0, i); [cols[i], cols[j]] = [cols[j], cols[i]]; }
      const full = chance(0.6);
      const sel = full ? cols : cols.slice(0, ri(1, ncols));
      order = sel.map((c) => ({ c, desc: chance(0.4) }));
      total = sel.length === ncols;
      sql += ` ${kw('ORDER BY')} ` + order.map((o) => `${(names[o.c] && chance(0.5)) ? names[o.c] : o.c + 1}${o.desc ? ' ' + kw('DESC') : chance(0.3) ? ' ASC' : ''}`).join(', ');
      if (total && !real && chance(0.4)) sql += ` ${kw('LIMIT')} ${ri(0, 4)}` + (chance(0.5) ? ` ${kw('OFFSET')} ${ri(0, 3)}` : '');
    }
    return { sql, ncols, order, total };
  }
  function numE0() { return pick(['1 + 2', '7/2', '-7/2', '7/2.0', '7 % 3', '-7 % 3', '1/0', '5 % 0', 'NULL + 1', '1 < 2', "'a' || 1", '1 = NULL', 'NULL IS NULL', 'NOT NULL', 'NULL AND 0', 'NULL OR 1', "1 IN (2, NULL)", "'1' = 1", "1 < 'a'", 'ABS(-3)', 'COALESCE(NULL, 4)', '(0.5 + 1)', "LENGTH('abc')", "7/0.0", '1.5 * 2', '3 BETWEEN 1 AND 5', "'a' IS NULL"]); }
  function strE0() { return pick(["SUBSTR('hello', 2)", "SUBSTR('hello', 0, 2)", "SUBSTR('hello', -2)", "SUBSTR('hello', -2, 1)", "SUBSTR('hello', 2, -1)", "SUBSTR('hello', 10)", "SUBSTR('hello', 1, 0)", "SUBSTR('hello', -10, 7)", "UPPER('abC')", "LOWER('AbC')", "'it''s'", "'a' || 'b' || 1", "'ABC' LIKE 'a_c'", "'abc' NOT LIKE 'A%'", "NULLIF(1, 1)", "CASE 1 WHEN 2 THEN 'x' ELSE 'y' END", "'' || NULL", "SUBSTR('héllo', 2, 2)", "LENGTH('日本')"]); }

  // ---------- comparação ----------
  const norm = (v) => {
    if (v === null) return 'N';
    if (typeof v === 'string') return 'S' + JSON.stringify(v);
    if (typeof v === 'number') { if (Object.is(v, -0)) v = 0; return 'D' + (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(9)))); }
    return 'X' + typeof v + String(v);
  };
  const rowKey = (r) => Array.isArray(r) ? r.map(norm).join('|') : 'NOTARRAY';
  const show = (rows) => JSON.stringify(rows);
  function sameRows(got, exp, q) {
    if (!Array.isArray(got)) return 'resultado não é array';
    if (got.length !== exp.length) return `número de linhas ${got.length} != ${exp.length}`;
    const g = got.map(rowKey), e = exp.map(rowKey);
    if (g.some((k) => k === 'NOTARRAY')) return 'linha não é array';
    if (got.some((r, i) => r.length !== exp[i].length && true) && got.map((r) => r.length).sort().join() !== exp.map((r) => r.length).sort().join()) return 'número de colunas';
    const gs = [...g].sort(), es = [...e].sort();
    for (let i = 0; i < gs.length; i++) if (gs[i] !== es[i]) return 'conjunto de linhas difere';
    if (q.order && q.order.length) {
      const proj = (k) => k.split('|');
      // k pode conter '|' dentro de strings; reprojetar a partir das linhas
      const pr = (rows) => rows.map((r) => q.order.map((o) => norm(r[o.c])).join('\u0001'));
      const pg = pr(got), pe = pr(exp);
      for (let i = 0; i < pg.length; i++) if (pg[i] !== pe[i]) return 'ordem difere (colunas do ORDER BY)';
    }
    return null;
  }

  // ---------- verificação ----------
  function callImpl(tables, sql) {
    const copy = JSON.parse(JSON.stringify(tables));
    try { return { rows: query(copy, sql) }; } catch (e) { return { err: e }; }
  }
  function check(tables, q) {
    const o = oracle(tables, q.sql);
    if (o.err) return { skip: true };
    parentPort.postMessage({ cur: `sql: ${q.sql}\ntables: ${JSON.stringify(tables)}` });
    const m = callImpl(tables, q.sql);
    if (m.err) return { bad: `implementação lançou: ${m.err && m.err.message}`, exp: o.rows };
    const why = sameRows(m.rows, o.rows, q);
    if (why) return { bad: why, got: m.rows, exp: o.rows };
    return { ok: true };
  }
  function shrink(tables, q) {
    let t = JSON.parse(JSON.stringify(tables));
    let progress = true;
    while (progress) {
      progress = false;
      for (const n of Object.keys(t)) {
        for (let i = t[n].rows.length - 1; i >= 0; i--) {
          const t2 = JSON.parse(JSON.stringify(t));
          t2[n].rows.splice(i, 1);
          const r = check(t2, q);
          if (r.bad) { t = t2; progress = true; }
        }
      }
    }
    return t;
  }
  function report(tables, q, title) {
    const t = shrink(tables, q);
    const r = check(t, q);
    const lines = [`FALHA (${title || r.bad})`, `SQL: ${q.sql}`, `tabelas: ${JSON.stringify(t)}`, `motivo: ${r.bad}`, `obtido:   ${r.got === undefined ? '(exceção)' : show(r.got)}`, `esperado: ${show(r.exp)}`];
    parentPort.postMessage({ fail: lines.join('\n') });
  }

  // erros que devem lançar
  const ERRQ = ['SELEC a FROM t1', 'SELECT FROM t1', 'SELECT a FROM', 'SELECT nope FROM t1', 'SELECT a FROM nope', 'SELECT t1.nope FROM t1', 'SELECT a FROM t1 WHERE', 'SELECT (a FROM t1', "SELECT 'abc FROM t1", 'SELECT a FROM t1 ORDER', 'SELECT a, FROM t1', 'SELECT a FROM t1 JOIN t2', 'SELECT a FROM t1 WHERE nope = 1', 'SELECT a FROM t1 GROUP BY nope', 'SELECT zz.a FROM t1', 'SELECT a FROM t1 LIMIT'];
  {
    const data = genData(false);
    for (const q of ERRQ) {
      parentPort.postMessage({ cur: `sql(erro esperado): ${q}` });
      const o = oracle(data, q);
      if (!o.err) continue;
      const m = callImpl(data, q);
      if (!m.err) { parentPort.postMessage({ fail: `FALHA (deveria lançar Error)\nSQL: ${q}\ntabelas: ${JSON.stringify(data)}\nobtido: ${show(m.rows)}\nesperado: Error` }); return; }
    }
  }

  let n = 0, skipped = 0;
  while (Date.now() - start < TOTAL_MS) {
    real = chance(0.35);
    const data = genData(real);
    for (let k = 0; k < 12; k++) {
      let q;
      try { q = genQuery(); } catch (e) { parentPort.postMessage({ fail: 'ERRO INTERNO do gerador: ' + e.stack }); return; }
      const r = check(data, q);
      n++;
      if (r.skip) { skipped++; continue; }
      if (r.bad) { report(data, q); return; }
    }
  }
  parentPort.postMessage({ ok: `OK: ${n} consultas conferidas (${skipped} ignoradas por erro do oráculo)` });
}
