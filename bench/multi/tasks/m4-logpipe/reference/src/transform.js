// Camada 2: filtros, rotas normalizadas, baldes de tempo, agregações, ordenação e sessões.

export function getField(rec, path) {
  let cur = rec;
  for (const k of String(path).split('.')) {
    if (cur === null || typeof cur !== 'object' || !Object.hasOwn(cur, k)) return undefined;
    cur = cur[k];
  }
  return cur;
}

const TYPE_RANK = { boolean: 0, number: 1, string: 2 };
export function compareValues(a, b) {
  const ta = typeof a, tb = typeof b;
  if (ta !== tb) return (TYPE_RANK[ta] ?? 3) - (TYPE_RANK[tb] ?? 3);
  if (ta === 'number') return a - b;
  if (ta === 'boolean') return Number(a) - Number(b);
  return a < b ? -1 : a > b ? 1 : 0;
}

const isPrimitive = v => v === null || v === undefined || ['string', 'number', 'boolean'].includes(typeof v);
const eq = (a, b) => (a ?? null) === (b ?? null);
const orderable = (a, b) => (typeof a === 'number' && typeof b === 'number') || (typeof a === 'string' && typeof b === 'string');

function applyOp(op, val, arg) {
  switch (op) {
    case '$eq': return eq(val, arg);
    case '$ne': return !eq(val, arg);
    case '$gt': return orderable(val, arg) && val > arg;
    case '$gte': return orderable(val, arg) && val >= arg;
    case '$lt': return orderable(val, arg) && val < arg;
    case '$lte': return orderable(val, arg) && val <= arg;
    case '$in':
    case '$nin': {
      if (!Array.isArray(arg)) throw new TypeError(`${op} exige array`);
      const found = arg.some(x => eq(val, x));
      return op === '$in' ? found : !found;
    }
    case '$prefix': return typeof val === 'string' && val.startsWith(arg);
    case '$regex': return typeof val === 'string' && new RegExp(arg).test(val);
    case '$exists': return (val !== undefined && val !== null) === Boolean(arg);
  }
  throw new TypeError(`operador desconhecido: ${op}`);
}

export function matches(rec, cond) {
  if (cond === null || typeof cond !== 'object' || Array.isArray(cond)) throw new TypeError('condição inválida');
  for (const [k, v] of Object.entries(cond)) {
    if (k === '$and' || k === '$or') {
      if (!Array.isArray(v)) throw new TypeError(`${k} exige array`);
      const ok = k === '$and' ? v.every(c => matches(rec, c)) : v.some(c => matches(rec, c));
      if (!ok) return false;
      continue;
    }
    if (k === '$not') { if (matches(rec, v)) return false; continue; }
    if (k.startsWith('$')) throw new TypeError(`operador desconhecido: ${k}`);
    const val = getField(rec, k);
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      const ops = Object.keys(v);
      if (!ops.length || !ops.every(o => o.startsWith('$'))) throw new TypeError('condição inválida');
      for (const op of ops) if (!applyOp(op, val, v[op])) return false;
    } else {
      if (!isPrimitive(v)) throw new TypeError('condição inválida');
      if (!eq(val, v)) return false;
    }
  }
  return true;
}

export function where(records, cond) {
  if (cond === undefined) return [...records];
  return records.filter(r => matches(r, cond));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function normalizePath(path) {
  if (path === null || path === undefined) return null;
  const segs = String(path).split('/').filter(Boolean).map(s => {
    if (/^\d+$/.test(s)) return ':id';
    if (UUID.test(s)) return ':uuid';
    if (s.length >= 16 && /^[0-9a-f]+$/i.test(s) && /\d/.test(s)) return ':hash';
    return s;
  });
  return '/' + segs.join('/');
}

const SIZES = { minute: 60000, hour: 3600000, day: 86400000 };
export function bucket(ts, size) {
  checkSize(size);
  if (typeof ts !== 'number' || !Number.isFinite(ts)) return null;
  if (typeof size === 'number') return Math.floor(ts / size) * size;
  if (Object.hasOwn(SIZES, size)) return Math.floor(ts / SIZES[size]) * SIZES[size];
  if (size === 'week') {
    const day = Math.floor(ts / 86400000) * 86400000;
    return day - ((new Date(day).getUTCDay() + 6) % 7) * 86400000;
  }
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}
function checkSize(size) {
  if (typeof size === 'number' ? Number.isInteger(size) && size > 0 : Object.hasOwn(SIZES, size) || size === 'week' || size === 'month') return;
  throw new RangeError(`tamanho de balde inválido: ${size}`);
}

function parseGroup(g) {
  if (typeof g !== 'string' || !g) throw new TypeError('groupBy inválido');
  const i = g.indexOf(':');
  if (i < 0) return { name: g, get: r => getField(r, g) ?? null };
  const field = g.slice(0, i), raw = g.slice(i + 1);
  const size = /^\d+$/.test(raw) ? Number(raw) : raw;
  checkSize(size);
  return { name: field, get: r => { const v = getField(r, field); return typeof v === 'number' ? bucket(v, size) : null; } };
}

function parseMetric(spec) {
  if (spec !== null && typeof spec === 'object' && !Array.isArray(spec) && Object.hasOwn(spec, 'rate')) return { kind: 'rate', cond: spec.rate };
  if (spec === 'count') return { kind: 'count' };
  const m = typeof spec === 'string' && /^(sum|avg|min|max|distinct|p(\d+(?:\.\d+)?)):(.+)$/.exec(spec);
  if (!m) throw new TypeError(`métrica inválida: ${JSON.stringify(spec)}`);
  if (m[2] !== undefined) {
    const p = Number(m[2]);
    if (!(p > 0 && p <= 100)) throw new RangeError(`percentil inválido: ${p}`);
    return { kind: 'pct', p, field: m[3] };
  }
  return { kind: m[1], field: m[3] };
}

function computeMetric(m, recs) {
  if (m.kind === 'count') return recs.length;
  if (m.kind === 'rate') return recs.length ? recs.filter(r => matches(r, m.cond)).length / recs.length : null;
  const raw = recs.map(r => getField(r, m.field));
  if (m.kind === 'distinct') return new Set(raw.filter(v => v !== undefined && v !== null)).size;
  const nums = raw.filter(v => typeof v === 'number' && Number.isFinite(v));
  if (m.kind === 'sum') return nums.reduce((a, b) => a + b, 0);
  if (!nums.length) return null;
  if (m.kind === 'avg') return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (m.kind === 'min') return Math.min(...nums);
  if (m.kind === 'max') return Math.max(...nums);
  const sorted = [...nums].sort((a, b) => a - b);
  return sorted[Math.max(1, Math.ceil((m.p / 100) * sorted.length)) - 1];
}

export function aggregate(records, { groupBy = [], metrics = {} } = {}) {
  const groups = groupBy.map(parseGroup);
  const mets = Object.entries(metrics).map(([name, spec]) => [name, parseMetric(spec)]);
  const buckets = new Map();
  for (const r of records) {
    const keyVals = groups.map(g => g.get(r));
    const key = JSON.stringify(keyVals);
    let b = buckets.get(key);
    if (!b) { b = { keyVals, recs: [] }; buckets.set(key, b); }
    b.recs.push(r);
  }
  if (!groups.length && !buckets.size) buckets.set('[]', { keyVals: [], recs: [] });
  const rows = [...buckets.values()].map(({ keyVals, recs }) => {
    const row = {};
    groups.forEach((g, i) => { row[g.name] = keyVals[i]; });
    for (const [name, m] of mets) row[name] = computeMetric(m, recs);
    return row;
  });
  return sortRows(rows, groups.map(g => g.name));
}

export function sortRows(rows, spec = []) {
  const keys = spec.map(s => (s.startsWith('-') ? { f: s.slice(1), d: -1 } : { f: s.startsWith('+') ? s.slice(1) : s, d: 1 }));
  return rows.map((r, i) => [r, i]).sort(([a, ia], [b, ib]) => {
    for (const { f, d } of keys) {
      const x = getField(a, f) ?? null, y = getField(b, f) ?? null;
      if (x === null && y === null) continue;
      if (x === null) return 1;
      if (y === null) return -1;
      const c = compareValues(x, y);
      if (c) return c * d;
    }
    return ia - ib;
  }).map(([r]) => r);
}

export function sessionize(records, { key = 'ip', gapMs = 1800000 } = {}) {
  const groups = new Map();
  records.forEach((r, i) => {
    const k = getField(r, key);
    if (k === undefined || k === null || typeof r.ts !== 'number') return;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push([r, i]);
  });
  const sessions = [];
  for (const [k, list] of groups) {
    list.sort((a, b) => a[0].ts - b[0].ts || a[1] - b[1]);
    let cur = null;
    for (const [r] of list) {
      if (!cur || r.ts - cur.end > gapMs) { cur = { key: k, start: r.ts, end: r.ts, count: 0, paths: [] }; sessions.push(cur); }
      cur.end = r.ts;
      cur.count++;
      if (r.path !== null && r.path !== undefined && !cur.paths.includes(r.path)) cur.paths.push(r.path);
    }
  }
  for (const s of sessions) s.durationMs = s.end - s.start;
  return sessions.sort((a, b) => a.start - b.start || compareValues(a.key, b.key));
}

export function classifyUA(ua) {
  if (ua === null || ua === undefined || ua === '') return null;
  const s = String(ua);
  if (/bot|crawler|spider|curl|wget|python-requests|httpclient/i.test(s)) return 'bot';
  if (/Mobile|Android|iPhone|iPad/.test(s)) return 'mobile';
  if (/Windows|Macintosh|X11|Linux/.test(s)) return 'desktop';
  return 'outro';
}

// Marca picos: valor maior que `factor` vezes a média dos `window` valores numéricos anteriores.
export function detectSpikes(rows, field, { window = 3, factor = 2 } = {}) {
  if (!Number.isInteger(window) || window < 1) throw new RangeError('window inválido');
  if (typeof factor !== 'number' || !(factor > 0)) throw new RangeError('factor inválido');
  const history = [];
  return rows.map(row => {
    const v = getField(row, field);
    let baseline = null, spike = false;
    if (history.length >= window) {
      const last = history.slice(-window);
      baseline = last.reduce((a, b) => a + b, 0) / window;
      spike = typeof v === 'number' && Number.isFinite(v) && v > baseline * factor;
    }
    if (typeof v === 'number' && Number.isFinite(v)) history.push(v);
    return { ...row, baseline, spike };
  });
}
