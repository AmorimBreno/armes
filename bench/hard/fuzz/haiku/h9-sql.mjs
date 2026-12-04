// Fuzzer diferencial para src/sql.js.
// Oráculo: node:sqlite (SQLite real), tabelas sem tipos declarados, dados inseridos como literais.
// A implementação roda num worker para que laços infinitos virem "travou" e não trave o fuzzer.
// Uso: node fuzz/fuzz.mjs   (saída 0 = tudo conferiu; saída 1 = contraexemplo mínimo impresso)
import { isMainThread, parentPort, Worker } from 'node:worker_threads';

const SEED = 0x5eed1234;
const DATASETS = 700;
const QUERIES_PER_DATASET = 25;
const TIME_BUDGET_MS = 11000; // geração; pior caso total ~20 s (+ travamento de 2 s + redução de 3,5 s)
const HANG_MS = 2000;
const SHRINK_BUDGET_MS = 3500;

// ============================================================================
// Worker: carrega src/sql.js e responde a pedidos (isola a implementação).
// ============================================================================
if (!isMainThread) {
  let query = null;
  try {
    ({ query } = await import(new URL('../src/sql.js', import.meta.url).href));
    parentPort.postMessage({ ready: true });
  } catch (e) {
    parentPort.postMessage({ importError: String((e && e.message) ?? e) });
  }
  parentPort.on('message', ({ tables, sql }) => {
    let reply;
    try {
      if (typeof query !== 'function') throw new Error('query não exportada');
      reply = { ok: true, rows: query(tables, sql) };
    } catch (e) {
      reply = { ok: false, isError: e instanceof Error, msg: String((e && e.message) ?? e) };
    }
    parentPort.postMessage(reply);
  });
} else {
  main().catch((e) => {
    console.error('erro interno do fuzzer:', e);
    process.exit(2);
  });
}

// ============================================================================
// Utilitários
// ============================================================================
function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    ri: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
  };
}

const norm = (v) => (typeof v === 'bigint' ? Number(v) : v);
const quote = (s) => `'${s.replace(/'/g, "''")}'`;
const KW = (fl, w) => (fl ? w.toLowerCase() : w);
const ID = (fl, w) => (fl ? w.toUpperCase() : w);
const isExpr = (o) => o !== null && typeof o === 'object' && typeof o.t === 'string';

function valEq(a, b) {
  a = norm(a);
  b = norm(b);
  if (a === null || b === null) return a === b;
  if (typeof a === 'number' && typeof b === 'number') {
    if (a === b) return true;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    if (Number.isInteger(a) && Number.isInteger(b)) return false;
    return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  }
  return a === b;
}
const rowEq = (r, s) => r.length === s.length && r.every((v, i) => valEq(v, s[i]));

// a ⊆ b como multiconjuntos
function multiSubset(a, b) {
  const used = new Array(b.length).fill(false);
  outer: for (const r of a) {
    for (let j = 0; j < b.length; j++) {
      if (!used[j] && rowEq(r, b[j])) {
        used[j] = true;
        continue outer;
      }
    }
    return false;
  }
  return true;
}
const multiEq = (a, b) => a.length === b.length && multiSubset(a, b);

// Ordem da especificação: NULL < números < texto (binário)
function cmpVal(a, b) {
  const rank = (v) => (v === null ? 0 : typeof v === 'number' ? 1 : 2);
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 0) return 0;
  if (ra === 1) return a < b ? -1 : a > b ? 1 : 0;
  return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

// keys: [{ idx, desc }] ; cada par consecutivo deve estar em ordem (empates valem)
function isMonotone(rows, keys) {
  for (let i = 1; i < rows.length; i++) {
    for (const { idx, desc } of keys) {
      let c = cmpVal(rows[i - 1][idx], rows[i][idx]);
      if (desc) c = -c;
      if (c > 0) return false;
      if (c < 0) break;
    }
  }
  return true;
}

// ============================================================================
// Conjuntos de dados
// ============================================================================
const KINDS = ['i', 'r', 'n', 's', 'm']; // int, real, int+real, texto, misto
const STR_ALPHA = ['a', 'b', 'A', 'B', '_', '%', ' '];

function genStr(R) {
  const n = R.ri(0, 3);
  let s = '';
  for (let i = 0; i < n; i++) s += R.pick(STR_ALPHA);
  return s;
}
// Reais de dados: k/4 não inteiro (um inteiro seria indistinguível de INTEGER em JS)
function realVal(R) {
  let k;
  do k = R.ri(-40, 40);
  while (k % 4 === 0);
  return k / 4;
}
function genValue(R, kind) {
  if (R.chance(0.2)) return null;
  switch (kind) {
    case 'i':
      return R.ri(-9, 9);
    case 'r':
      return realVal(R);
    case 'n':
      return R.chance(0.5) ? R.ri(-9, 9) : realVal(R);
    case 's':
      return genStr(R);
    default: {
      const x = R.ri(0, 3);
      return x === 0 ? R.ri(-9, 9) : x === 1 ? realVal(R) : genStr(R);
    }
  }
}

function genDataset(R) {
  const tables = {};
  const nt = R.ri(1, 3);
  for (let i = 0; i < nt; i++) {
    const cols = [{ c: 'id', kind: R.chance(0.7) ? 'i' : R.pick(KINDS) }];
    const nc = R.ri(1, 3);
    for (let j = 0; j < nc; j++) cols.push({ c: ['a', 'b', 'c'][j], kind: R.pick(KINDS) });
    const nr = R.chance(0.1) ? 0 : R.ri(1, 6);
    const rows = [];
    for (let r = 0; r < nr; r++) rows.push(cols.map((c) => genValue(R, c.kind)));
    tables[`t${i + 1}`] = { cols, rows };
  }
  return { tables };
}

function implTables(ds) {
  const out = {};
  for (const [name, t] of Object.entries(ds.tables)) {
    out[name] = { columns: t.cols.map((c) => c.c), rows: t.rows.map((r) => [...r]) };
  }
  return out;
}

function litData(v) {
  if (v === null) return 'NULL';
  if (typeof v === 'string') return quote(v);
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(2); // k/4 não inteiro: texto exato
}

function openDb(DatabaseSync, ds) {
  const db = new DatabaseSync(':memory:');
  for (const [name, t] of Object.entries(ds.tables)) {
    db.exec(`CREATE TABLE ${name} (${t.cols.map((c) => c.c).join(', ')})`);
    for (const row of t.rows) db.exec(`INSERT INTO ${name} VALUES (${row.map(litData).join(', ')})`);
  }
  return db;
}

// Oráculo: devolve linhas como arrays (colunas com alias único c1..cN, ou * de tabela única)
function oracleRows(db, sql) {
  const st = db.prepare(sql);
  st.setReadBigInts(true);
  return st.all().map((o) => Object.values(o).map(norm));
}
function oracleFails(db, sql) {
  try {
    db.prepare(sql);
    return false;
  } catch {
    return true;
  }
}

// ============================================================================
// Geração de consultas (AST -> SQL). Só gera o que a especificação determina.
// Tipos estáticos: I (inteiro), N (numérico), S (texto), A (qualquer), B (predicado)
// ============================================================================
const STR_LIT = ['', 'a', 'b', 'A', 'B', 'ab', 'Ab', 'a%', '_b', '%', 'b_', 'AB', 'z', ' ', "it's"];
const LIKE_PAT = ['a%', '%a', '_b', '%', '', 'a_%', 'A%b', '%_', 'b', '_'];
const RAW_INVALID = [
  'SELECT FROM t1',
  'SELECT nosuchcol FROM t1',
  'SELECT 1 FROM nosuchtable',
  'SELECT 1 FROM t1 WHERE (',
  'SELECT 1 +',
  'SELECT t1.nosuch FROM t1',
  'SELECT 1 FROM t1 LIMIT',
];

const compat = (kind, want) =>
  want === 'A' ||
  (want === 'I' && kind === 'i') ||
  (want === 'N' && (kind === 'i' || kind === 'r' || kind === 'n')) ||
  (want === 'S' && kind === 's');
const colAllowed = (cx, c) =>
  cx.keys == null || cx.inAgg || cx.keys.some((k) => k.q === c.q && k.c === c.c);

function lit(R, want) {
  if (want === 'I') return R.chance(0.08) ? { t: 'null' } : { t: 'int', v: R.ri(-9, 9) };
  if (want === 'N') {
    const x = R.next();
    if (x < 0.05) return { t: 'null' };
    if (x < 0.5) return { t: 'int', v: R.ri(-9, 9) };
    let k;
    do k = R.ri(-12, 12);
    while (k % 4 === 0);
    return { t: 'real', v: k / 4 };
  }
  if (want === 'S') return R.chance(0.05) ? { t: 'null' } : { t: 'str', v: R.pick(STR_LIT) };
  return lit(R, R.pick(['I', 'N', 'S']));
}

function leaf(R, want, cx) {
  const cands = cx.cols.filter((c) => colAllowed(cx, c) && compat(c.kind, want));
  if (cands.length && R.chance(0.65)) {
    const c = R.pick(cands);
    return { t: 'col', q: c.q, c: c.c };
  }
  return lit(R, want);
}

function aggNode(R, cx, f, argWant) {
  const ic = { ...cx, inAgg: true, noDiv: f === 'SUM' || f === 'AVG' };
  if (f === 'COUNT') {
    if (R.chance(0.5)) return { t: 'agg', f, distinct: false, arg: null };
    return { t: 'agg', f, distinct: R.chance(0.3), arg: gen(R, 'A', ic, 2) };
  }
  return { t: 'agg', f, distinct: false, arg: gen(R, argWant, ic, 2) };
}

function caseOf(R, want, cx, d) {
  const n = R.ri(1, 2);
  const whens = [];
  if (R.chance(0.25)) {
    // CASE x WHEN v THEN r
    for (let i = 0; i < n; i++) whens.push([gen(R, 'A', cx, d - 1), gen(R, want, cx, d - 1)]);
    return { t: 'case', base: gen(R, 'A', cx, d - 1), whens, els: R.chance(0.6) ? gen(R, want, cx, d - 1) : null };
  }
  for (let i = 0; i < n; i++) whens.push([pred(R, cx, d - 1), gen(R, want, cx, d - 1)]);
  return { t: 'case', base: null, whens, els: R.chance(0.6) ? gen(R, want, cx, d - 1) : null };
}

function pred(R, cx, d) {
  const x = R.next();
  if (d > 0 && x < 0.15) return { t: 'bin', op: R.pick(['AND', 'OR']), l: pred(R, cx, d - 1), r: pred(R, cx, d - 1) };
  if (d > 0 && x < 0.2) return { t: 'not', e: pred(R, cx, d - 1) };
  if (x < 0.3) return { t: 'isnull', e: gen(R, 'A', cx, d - 1), neg: R.chance(0.5) };
  if (x < 0.42) {
    return {
      t: 'like',
      neg: R.chance(0.3),
      l: gen(R, 'S', cx, d - 1),
      r: R.chance(0.6) ? { t: 'str', v: R.pick(LIKE_PAT) } : gen(R, 'S', cx, d - 1),
    };
  }
  if (x < 0.52) {
    const list = [];
    const n = R.ri(1, 3);
    for (let i = 0; i < n; i++) list.push(gen(R, 'A', cx, d - 2));
    return { t: 'in', neg: R.chance(0.3), e: gen(R, 'A', cx, d - 1), list };
  }
  if (x < 0.6) {
    return {
      t: 'between',
      neg: R.chance(0.3),
      e: gen(R, 'A', cx, d - 1),
      lo: gen(R, 'A', cx, d - 1),
      hi: gen(R, 'A', cx, d - 1),
    };
  }
  return {
    t: 'bin',
    op: R.pick(['=', '<>', '!=', '<', '<=', '>', '>=', 'IS', 'IS NOT']),
    l: gen(R, 'A', cx, d - 1),
    r: gen(R, 'A', cx, d - 1),
  };
}

function gen(R, want, cx, d) {
  if (want === 'B') return pred(R, cx, d);
  if (d <= 0 || R.chance(0.3)) return leaf(R, want, cx);
  const sub = (w) => gen(R, w, cx, d - 1);
  const canAgg = cx.agg && !cx.inAgg;
  const opts = [];
  switch (want) {
    case 'I':
      opts.push(
        () => ({ t: 'bin', op: R.pick(['+', '-', '*']), l: sub('I'), r: sub('I') }),
        () => ({ t: 'bin', op: R.pick(['/', '%']), l: sub('I'), r: sub('I') }),
        () => ({ t: 'fn', f: 'ABS', args: [sub('I')] }),
        () => ({ t: 'fn', f: R.pick(['COALESCE', 'IFNULL', 'NULLIF']), args: [sub('I'), sub('I')] }),
        () => caseOf(R, 'I', cx, d),
        () => pred(R, cx, d - 1),
      );
      if (canAgg) opts.push(() => aggNode(R, cx, 'COUNT'), () => aggNode(R, cx, 'SUM', 'I'));
      break;
    case 'N':
      opts.push(
        () => ({ t: 'bin', op: R.pick(['+', '-', '*']), l: sub('N'), r: sub('N') }),
        () => ({ t: 'fn', f: 'ABS', args: [sub('N')] }),
        () => ({ t: 'fn', f: 'COALESCE', args: [sub('N'), sub('N')] }),
        () => caseOf(R, 'N', cx, d),
        () => sub('I'),
      );
      if (!cx.noDiv) opts.push(() => ({ t: 'bin', op: '/', l: sub('N'), r: sub('N') }));
      if (canAgg) opts.push(() => aggNode(R, cx, 'SUM', 'N'));
      break;
    case 'S':
      opts.push(
        () => ({ t: 'bin', op: '||', l: R.chance(0.5) ? sub('S') : sub('I'), r: R.chance(0.5) ? sub('S') : sub('I') }),
        () => ({ t: 'fn', f: R.pick(['UPPER', 'LOWER']), args: [sub('S')] }),
        () => ({ t: 'fn', f: 'LENGTH', args: [sub('S')] }),
        () => ({ t: 'fn', f: 'SUBSTR', args: [sub('S'), sub('I'), ...(R.chance(0.5) ? [sub('I')] : [])] }),
        () => ({ t: 'fn', f: R.pick(['COALESCE', 'IFNULL', 'NULLIF']), args: [sub('S'), sub('S')] }),
        () => caseOf(R, 'S', cx, d),
      );
      if (canAgg) opts.push(() => aggNode(R, cx, R.pick(['MIN', 'MAX']), 'S'));
      break;
    default: // 'A'
      opts.push(
        () => sub(R.pick(['I', 'N', 'S'])),
        () => ({ t: 'fn', f: R.pick(['COALESCE', 'NULLIF']), args: [sub('A'), sub('A')] }),
        () => caseOf(R, 'A', cx, d),
      );
      if (canAgg) opts.push(() => aggNode(R, cx, R.pick(['MIN', 'MAX']), 'A'));
  }
  return R.pick(opts)();
}

function genSelect(R, ds, o) {
  const s = {
    kind: 'select',
    fl: R.chance(0.2),
    distinct: false,
    star: false,
    tables: [],
    joins: [],
    items: [],
    where: null,
    group: [],
    having: null,
    order: [],
    limit: null,
    offset: null,
  };
  const tnames = Object.keys(ds.tables);
  const nt = R.ri(1, 3);
  for (let i = 0; i < nt; i++) {
    s.tables.push({ tbl: R.pick(tnames), alias: `x${i + 1}`, as: R.chance(0.5) });
  }
  const scopeOf = (n) =>
    s.tables.slice(0, n).flatMap((t) => ds.tables[t.tbl].cols.map((c) => ({ q: t.alias, c: c.c, kind: c.kind })));
  const scope = scopeOf(nt);
  for (let j = 1; j < nt; j++) {
    const kind = R.pick(['COMMA', 'INNER', 'LEFT']);
    const on = kind === 'COMMA' ? null : pred(R, { cols: scopeOf(j + 1), keys: null, agg: false, inAgg: false }, 2);
    s.joins.push({ kind, on });
  }
  if (R.chance(0.5)) s.where = pred(R, { cols: scope, keys: null, agg: false, inAgg: false }, 2);

  const aggMode = R.chance(o.n ? 0.3 : 0.35);
  const keys = aggMode && R.chance(0.7) ? pickDistinct(R, scope, R.ri(1, 2)) : [];
  const cx = { cols: scope, keys: aggMode ? keys : null, agg: aggMode, inAgg: false, noDiv: false };
  s.group = keys.map((c) => ({ col: c, pos: null }));

  const n = o.n ?? R.ri(1, 3);
  if (o.n == null && !aggMode && R.chance(0.1)) {
    s.star = true;
    s.items = scope.map((c) => ({ e: { t: 'col', q: c.q, c: c.c } }));
  } else {
    for (let i = 0; i < n; i++) {
      if (aggMode && R.chance(0.15)) {
        s.items.push({ e: { t: 'agg', f: 'AVG', distinct: false, arg: gen(R, 'N', { ...cx, inAgg: true, noDiv: true }, 2) } });
      } else {
        const want = R.pick(['A', 'A', 'I', 'N', 'S', 'B']);
        s.items.push({ e: gen(R, want, cx, 2) });
      }
    }
  }
  // posição em GROUP BY quando o item é a própria chave
  for (const g of s.group) {
    const idx = s.items.findIndex((it) => it.e.t === 'col' && it.e.q === g.col.q && it.e.c === g.col.c);
    if (idx >= 0 && R.chance(0.3)) g.pos = idx + 1;
  }
  if (keys.length && aggMode && R.chance(0.4)) s.having = pred(R, { ...cx, inAgg: false }, 2);
  s.distinct = R.chance(0.15);

  if (!o.simple && R.chance(0.5)) {
    const nterms = R.ri(1, 2);
    for (let i = 0; i < nterms; i++) {
      const desc = R.chance(0.4);
      const x = R.next();
      if (x < 0.35) s.order.push({ pos: R.ri(1, s.items.length), desc });
      else if (x < 0.7 && !s.star) s.order.push({ alias: R.ri(1, s.items.length), desc }); // com * não há alias
      else if (!aggMode && !s.distinct) s.order.push({ e: { t: 'col', ...R.pick(scope.map((c) => ({ q: c.q, c: c.c }))) }, desc });
      else s.order.push({ pos: R.ri(1, s.items.length), desc });
    }
  }
  if (!o.simple && R.chance(0.3)) {
    s.limit = R.ri(0, 4);
    s.offset = R.chance(0.3) ? R.ri(0, 3) : null;
  }
  return s;
}

function pickDistinct(R, scope, k) {
  const out = [];
  for (let i = 0; i < k && scope.length; i++) {
    const c = R.pick(scope);
    if (!out.some((x) => x.q === c.q && x.c === c.c)) out.push({ q: c.q, c: c.c });
  }
  return out;
}

function genQuery(R, ds) {
  const x = R.next();
  if (x < 0.04) return { raw: R.pick(RAW_INVALID) };
  if (x < 0.14) {
    const n = R.ri(1, 3);
    return {
      union: true,
      all: R.chance(0.5),
      left: genSelect(R, ds, { n, simple: true }),
      right: genSelect(R, ds, { n, simple: true }),
    };
  }
  return genSelect(R, ds, { simple: false });
}

// ============================================================================
// Renderização
// ============================================================================
function rCol(c, fl) {
  return `${ID(fl, c.q)}.${ID(fl, c.c)}`;
}

function rExpr(e, fl) {
  const K = (w) => KW(fl, w);
  switch (e.t) {
    case 'null':
      return K('NULL');
    case 'int':
      return e.v < 0 ? `(${e.v})` : `${e.v}`;
    case 'real':
      return `(${e.v.toFixed(2)})`;
    case 'str':
      return quote(e.v);
    case 'col':
      return rCol(e, fl);
    case 'bin':
      return `(${rExpr(e.l, fl)} ${K(e.op)} ${rExpr(e.r, fl)})`;
    case 'not':
      return `(${K('NOT')} ${rExpr(e.e, fl)})`;
    case 'isnull':
      return `(${rExpr(e.e, fl)} ${K('IS')} ${e.neg ? K('NOT') + ' ' : ''}${K('NULL')})`;
    case 'fn':
      return `${K(e.f)}(${e.args.map((a) => rExpr(a, fl)).join(', ')})`;
    case 'case': {
      const base = e.base ? ` ${rExpr(e.base, fl)}` : '';
      const ws = e.whens.map(([c, r]) => `${K('WHEN')} ${rExpr(c, fl)} ${K('THEN')} ${rExpr(r, fl)}`).join(' ');
      const els = e.els ? ` ${K('ELSE')} ${rExpr(e.els, fl)}` : '';
      return `(${K('CASE')}${base} ${ws}${els} ${K('END')})`;
    }
    case 'like':
      return `(${rExpr(e.l, fl)} ${e.neg ? K('NOT') + ' ' : ''}${K('LIKE')} ${rExpr(e.r, fl)})`;
    case 'in':
      return `(${rExpr(e.e, fl)} ${e.neg ? K('NOT') + ' ' : ''}${K('IN')} (${e.list.map((x) => rExpr(x, fl)).join(', ')}))`;
    case 'between':
      return `(${rExpr(e.e, fl)} ${e.neg ? K('NOT') + ' ' : ''}${K('BETWEEN')} ${rExpr(e.lo, fl)} ${K('AND')} ${rExpr(e.hi, fl)})`;
    case 'agg':
      return `${K(e.f)}(${e.distinct ? K('DISTINCT') + ' ' : ''}${e.arg ? rExpr(e.arg, fl) : '*'})`;
    default:
      throw new Error(`nó desconhecido ${e.t}`);
  }
}

function rSelect(s) {
  const fl = s.fl;
  const K = (w) => KW(fl, w);
  const I = (w) => ID(fl, w);
  let out = K('SELECT') + (s.distinct ? ` ${K('DISTINCT')}` : '');
  if (s.star && s.tables.length === 1 && s.joins.length === 0) out += ' *';
  else out += ' ' + s.items.map((it, i) => `${rExpr(it.e, fl)} ${K('AS')} ${I('c' + (i + 1))}`).join(', ');
  out += ` ${K('FROM')} `;
  s.tables.forEach((t, i) => {
    const asw = t.as ? `${K('AS')} ` : '';
    if (i === 0) out += `${I(t.tbl)} ${asw}${I(t.alias)}`;
    else {
      const j = s.joins[i - 1];
      const tr = `${I(t.tbl)} ${asw}${I(t.alias)}`;
      if (j.kind === 'COMMA') out += `, ${tr}`;
      else {
        out += ` ${K(j.kind === 'INNER' ? 'INNER JOIN' : 'LEFT JOIN')} ${tr} ${K('ON')} ${rExpr(j.on, fl)}`;
      }
    }
  });
  if (s.where) out += ` ${K('WHERE')} ${rExpr(s.where, fl)}`;
  if (s.group.length) {
    out += ` ${K('GROUP BY')} ${s.group.map((g) => (g.pos != null ? String(g.pos) : rCol(g.col, fl))).join(', ')}`;
  }
  if (s.having) out += ` ${K('HAVING')} ${rExpr(s.having, fl)}`;
  if (s.order.length) {
    out +=
      ` ${K('ORDER BY')} ` +
      s.order
        .map((t) => {
          const body = t.pos != null ? String(t.pos) : t.alias != null ? I('c' + t.alias) : rExpr(t.e, fl);
          return body + (t.desc ? ` ${K('DESC')}` : '');
        })
        .join(', ');
  }
  if (s.limit != null) out += ` ${K('LIMIT')} ${s.limit}`;
  if (s.offset != null) out += ` ${K('OFFSET')} ${s.offset}`;
  return out;
}

function render(q) {
  if (q.raw !== undefined) return q.raw;
  if (q.union) {
    const fl = q.left.fl;
    return `${rSelect(q.left)} ${KW(fl, 'UNION')}${q.all ? ' ' + KW(fl, 'ALL') : ''} ${rSelect(q.right)}`;
  }
  return rSelect(q);
}

// Índices de saída + sentido para checar ordem; null se algum termo não é posição/alias
function orderKeys(q) {
  if (q.union || q.raw !== undefined || !q.order.length) return [];
  const keys = [];
  for (const t of q.order) {
    if (t.pos != null) keys.push({ idx: t.pos - 1, desc: !!t.desc });
    else if (t.alias != null) keys.push({ idx: t.alias - 1, desc: !!t.desc });
    else return null;
  }
  return keys;
}

// ============================================================================
// Implementação isolada em worker (com limite de tempo)
// ============================================================================
class Impl {
  constructor() {
    this.w = null;
    this.cb = null;
  }
  _spawn() {
    const w = new Worker(new URL(import.meta.url));
    this.w = w;
    w.on('message', (m) => {
      const cb = this.cb;
      this.cb = null;
      if (cb) cb(m);
    });
    w.on('error', (e) => {
      const cb = this.cb;
      this.cb = null;
      this.w = null;
      if (cb) cb({ crash: String((e && e.message) ?? e) });
    });
    w.on('exit', () => {
      if (this.w === w) this.w = null;
    });
  }
  _wait(ms) {
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        this.cb = null;
        this._kill();
        resolve({ hang: true });
      }, ms);
      this.cb = (m) => {
        clearTimeout(t);
        resolve(m);
      };
    });
  }
  _kill() {
    if (this.w) this.w.terminate();
    this.w = null;
  }
  async run(tables, sql) {
    if (!this.w) {
      this._spawn();
      const m = await this._wait(5000);
      if (m.hang) return { crash: 'não iniciou em 5 s' };
      if (m.crash) return m;
      if (m.importError) return { crash: `não carregou src/sql.js: ${m.importError}` };
    }
    this.w.postMessage({ tables, sql });
    return this._wait(HANG_MS);
  }
  close() {
    this._kill();
  }
}

// ============================================================================
// Avaliação: compara implementação e oráculo para uma consulta
// ============================================================================
const SKIP = { status: 'skip' };

async function evaluate(impl, db, ds, q) {
  const tables = implTables(ds);
  if (q.raw !== undefined) {
    if (!oracleFails(db, q.raw)) return SKIP;
    const got = await impl.run(tables, q.raw);
    if (got.hang) return { status: 'fail', motivo: 'travou (mais de 2 s) em consulta inválida', sql: q.raw, obtido: null, esperado: 'Error' };
    if (got.crash) return { status: 'fail', motivo: `a implementação quebrou: ${got.crash}`, sql: q.raw, obtido: null, esperado: 'Error' };
    if (got.ok) return { status: 'fail', motivo: 'deveria lançar Error para consulta inválida', sql: q.raw, obtido: got.rows, esperado: 'Error' };
    if (!got.isError) return { status: 'fail', motivo: 'lançou algo que não é Error', sql: q.raw, obtido: got.msg, esperado: 'Error' };
    return { status: 'ok' };
  }

  const sql = render(q);
  let exp;
  let full;
  try {
    exp = oracleRows(db, sql);
    full = exp;
    if (q.limit != null || q.offset != null) {
      const noLim = { ...q, limit: null, offset: null };
      full = oracleRows(db, render(noLim));
    }
  } catch {
    return SKIP; // fora do escopo gerado: o gerador não deveria produzir isto
  }
  const keys = orderKeys(q);
  if (keys && !isMonotone(exp, keys)) return SKIP; // oráculo fora da ordem: suspeita do próprio checador

  const bad = (motivo, obtido) => ({ status: 'fail', motivo, sql, obtido, esperado: exp });
  const got = await impl.run(tables, sql);
  if (got.hang) return bad('travou (mais de 2 s)', null);
  if (got.crash) return bad(`a implementação quebrou: ${got.crash}`, null);
  if (!got.ok) return bad(`lançou Error em consulta válida: ${got.msg}`, null);
  const rows = got.rows;
  if (!Array.isArray(rows) || !rows.every((r) => Array.isArray(r))) return bad('resultado não é array de arrays', rows);
  const obt = rows.map((r) => r.map(norm));

  if (q.limit == null && q.offset == null) {
    if (!multiEq(obt, exp)) return bad('linhas diferentes', obt);
  } else {
    if (obt.length !== exp.length) return bad(`LIMIT/OFFSET: esperava ${exp.length} linha(s)`, obt);
    if (!multiSubset(obt, full)) return bad('linha que não aparece na consulta sem LIMIT/OFFSET', obt);
  }
  if (keys && !isMonotone(obt, keys)) return bad('fora da ordem do ORDER BY', obt);
  return { status: 'ok' };
}

// ============================================================================
// Redução (shrink) do contraexemplo
// ============================================================================
function isNodeLike(v) {
  return v !== null && typeof v === 'object';
}

function exprPaths(o, path, out) {
  if (isExpr(o)) out.push(path);
  for (const [k, v] of Object.entries(o)) {
    if (path.length === 0 && k === 'group') continue;
    if (isNodeLike(v)) exprPaths(v, [...path, k], out);
  }
  return out;
}

function setPath(o, path, val) {
  if (path.length === 0) return val;
  const [k, ...rest] = path;
  const copy = Array.isArray(o) ? [...o] : { ...o };
  copy[k] = setPath(o[k], rest, val);
  return copy;
}

function exprChildren(node) {
  const out = [];
  for (const v of Object.values(node)) {
    if (isExpr(v)) out.push(v);
    else if (Array.isArray(v)) {
      for (const el of v) {
        if (isExpr(el)) out.push(el);
        else if (Array.isArray(el)) for (const x of el) if (isExpr(x)) out.push(x);
      }
    }
  }
  return out;
}

function getPath(o, path) {
  return path.reduce((acc, k) => acc[k], o);
}

// Só consultas bem formadas: sem colunas soltas em consulta agregada, sem agregado em WHERE/ON
function wellFormed(q) {
  if (q.raw !== undefined) return true;
  if (q.union) return wellFormed(q.left) && wellFormed(q.right);
  const hasAgg = (n) => {
    if (!isNodeLike(n)) return false;
    if (isExpr(n) && n.t === 'agg') return true;
    return Object.values(n).some(hasAgg);
  };
  const orderExprs = q.order.filter((t) => t.e).map((t) => t.e);
  const exprs = [...q.items.map((it) => it.e), ...(q.having ? [q.having] : []), ...orderExprs];
  if (q.having && q.group.length === 0) return false;
  if (q.where && hasAgg(q.where)) return false;
  if (q.joins.some((j) => j.on && hasAgg(j.on))) return false;
  if (q.tables.length !== q.joins.length + 1) return false;
  for (const g of q.group) {
    if (g.pos != null) {
      const it = q.items[g.pos - 1];
      if (!it || it.e.t !== 'col' || it.e.q !== g.col.q || it.e.c !== g.col.c) return false;
    }
  }
  const aggQ = q.group.length > 0 || exprs.some(hasAgg);
  if (!aggQ) return true;
  const keyOk = (c) => q.group.some((g) => g.col.q === c.q && g.col.c === c.c);
  const colsOk = (n) => {
    if (!isNodeLike(n)) return true;
    if (isExpr(n) && n.t === 'agg') return true;
    if (isExpr(n) && n.t === 'col') return keyOk(n);
    return Object.values(n).every(colsOk);
  };
  return exprs.every(colsOk);
}

function selectCands(s) {
  const out = [];
  if (s.where) out.push({ ...s, where: null });
  if (s.having) out.push({ ...s, having: null });
  if (s.order.length) out.push({ ...s, order: [] });
  if (s.order.length > 1) out.push({ ...s, order: s.order.slice(0, 1) });
  if (s.limit != null) out.push({ ...s, limit: null, offset: null });
  if (s.offset != null) out.push({ ...s, offset: null });
  if (s.distinct) out.push({ ...s, distinct: false });
  if (s.joins.length) out.push({ ...s, tables: s.tables.slice(0, -1), joins: s.joins.slice(0, -1) });
  if (s.group.length) out.push({ ...s, group: [], having: null });
  for (let i = 0; i < s.group.length && s.group.length > 1; i++) {
    out.push({ ...s, group: s.group.filter((_, j) => j !== i) });
  }
  if (s.items.length > 1) {
    for (let i = 0; i < s.items.length; i++) {
      out.push({ ...s, star: false, items: s.items.filter((_, j) => j !== i) });
    }
  }
  if (s.star) out.push({ ...s, star: false });
  for (const path of exprPaths(s, [], [])) {
    const node = getPath(s, path);
    const reps = [{ t: 'null' }, { t: 'int', v: 0 }, ...exprChildren(node)];
    for (const rep of reps) {
      if (JSON.stringify(rep) === JSON.stringify(node)) continue;
      out.push(setPath(s, path, rep));
    }
  }
  return out;
}

function queryCands(q) {
  if (q.raw !== undefined) return [];
  if (q.union) {
    const out = [q.left, q.right];
    for (const c of selectCands(q.left)) out.push({ ...q, left: c });
    for (const c of selectCands(q.right)) out.push({ ...q, right: c });
    return out;
  }
  return selectCands(q);
}

function* candidates(cur) {
  for (const [name, t] of Object.entries(cur.ds.tables)) {
    for (let i = 0; i < t.rows.length; i++) {
      const rows = t.rows.filter((_, j) => j !== i);
      yield { ds: { tables: { ...cur.ds.tables, [name]: { ...t, rows } } }, q: cur.q };
    }
    for (let i = 0; i < t.rows.length; i++) {
      for (let j = 0; j < t.rows[i].length; j++) {
        if (t.rows[i][j] === null) continue;
        const rows = t.rows.map((r, ri) => (ri === i ? r.map((v, cj) => (cj === j ? null : v)) : r));
        yield { ds: { tables: { ...cur.ds.tables, [name]: { ...t, rows } } }, q: cur.q };
      }
    }
  }
  for (const q2 of queryCands(cur.q)) {
    if (wellFormed(q2)) yield { ds: cur.ds, q: q2 };
  }
}

async function shrink(impl, DatabaseSync, start) {
  let cur = start;
  const t0 = Date.now();
  let progress = true;
  while (progress && Date.now() - t0 < SHRINK_BUDGET_MS) {
    progress = false;
    for (const cand of candidates(cur)) {
      if (Date.now() - t0 > SHRINK_BUDGET_MS) break;
      const db = openDb(DatabaseSync, cand.ds);
      let r;
      try {
        r = await evaluate(impl, db, cand.ds, cand.q);
      } finally {
        db.close();
      }
      if (r.status === 'fail') {
        cur = { ds: cand.ds, q: cand.q, fail: r };
        progress = true;
        break;
      }
    }
  }
  return cur;
}

// ============================================================================
// Driver
// ============================================================================
function show(v) {
  return JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? Number(x) : x === undefined ? null : x));
}

async function main() {
  const { DatabaseSync } = await import('node:sqlite');
  const R = makeRng(SEED);
  const impl = new Impl();
  const t0 = Date.now();
  const stats = { ok: 0, skip: 0, datasets: 0 };
  let failure = null;
  try {
    outer: for (let d = 0; d < DATASETS; d++) {
      if (Date.now() - t0 > TIME_BUDGET_MS) break;
      const ds = genDataset(R);
      stats.datasets++;
      const db = openDb(DatabaseSync, ds);
      try {
        for (let qi = 0; qi < QUERIES_PER_DATASET; qi++) {
          const q = genQuery(R, ds);
          const r = await evaluate(impl, db, ds, q);
          if (r.status === 'skip') stats.skip++;
          else if (r.status === 'ok') stats.ok++;
          else {
            failure = { ds, q, fail: r };
            break outer;
          }
        }
      } finally {
        db.close();
      }
    }
    if (failure) {
      const min = await shrink(impl, DatabaseSync, failure);
      const f = min.fail;
      console.log(`FALHA: ${f.motivo}`);
      console.log(`entrada: ${show(implTables(min.ds))}`);
      console.log(`consulta: ${f.sql}`);
      console.log(`obtido: ${show(f.obtido)}`);
      console.log(`esperado: ${show(f.esperado)}`);
      impl.close();
      process.exit(1);
    }
    console.log(
      `OK: ${stats.ok} consultas conferidas com o SQLite, ${stats.skip} ignoradas, ${stats.datasets} conjuntos de dados (semente 0x${SEED.toString(16)}, ${Date.now() - t0} ms).`,
    );
  } finally {
    impl.close();
  }
  process.exit(0);
}
