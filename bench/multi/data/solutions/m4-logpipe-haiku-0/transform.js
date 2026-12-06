// Camada 2: transformação. Ver TASK.md, seção 3.
const isObj = (x) => x !== null && typeof x === 'object';
const isNil = (x) => x === null || x === undefined;

export function getField(rec, path) {
  let cur = rec;
  for (const part of String(path).split('.')) {
    if (!isObj(cur) || !Object.prototype.hasOwnProperty.call(cur, part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

// Ordem: boolean < number < string; depois valor.
const rank = (v) => (typeof v === 'boolean' ? 0 : typeof v === 'number' ? 1 : typeof v === 'string' ? 2 : 3);
function compareValues(a, b) {
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 0) return Number(a) - Number(b);
  if (ra === 3) return 0;
  return a < b ? -1 : a > b ? 1 : 0;
}

const comparable = (a, b) =>
  (typeof a === 'number' && typeof b === 'number') || (typeof a === 'string' && typeof b === 'string');

const fieldOf = (rec, key) => {
  const v = getField(rec, key);
  return v === undefined ? null : v;
};

function compileOp(op, arg) {
  switch (op) {
    case '$eq': return (f) => f === arg;
    case '$ne': return (f) => f !== arg;
    case '$gt': return (f) => comparable(f, arg) && f > arg;
    case '$gte': return (f) => comparable(f, arg) && f >= arg;
    case '$lt': return (f) => comparable(f, arg) && f < arg;
    case '$lte': return (f) => comparable(f, arg) && f <= arg;
    case '$in':
      if (!Array.isArray(arg)) throw new TypeError('$in espera array');
      return (f) => arg.some((x) => x === f);
    case '$nin':
      if (!Array.isArray(arg)) throw new TypeError('$nin espera array');
      return (f) => !arg.some((x) => x === f);
    case '$prefix': return (f) => typeof f === 'string' && f.startsWith(arg);
    case '$regex': return (f) => typeof f === 'string' && new RegExp(arg).test(f);
    case '$exists': {
      const want = Boolean(arg);
      return (f) => (f !== null) === want;
    }
    default:
      throw new TypeError(`operador desconhecido: ${op}`);
  }
}

// Valida a condição uma vez e devolve um predicado.
function compileCond(cond) {
  if (!isObj(cond) || Array.isArray(cond)) throw new TypeError('condição deve ser objeto');
  const preds = [];
  for (const key of Object.keys(cond)) {
    const val = cond[key];
    if (key === '$and' || key === '$or') {
      if (!Array.isArray(val)) throw new TypeError(`${key} espera array`);
      const subs = val.map(compileCond);
      preds.push(key === '$and'
        ? (r) => subs.every((p) => p(r))
        : (r) => subs.some((p) => p(r)));
    } else if (key === '$not') {
      const sub = compileCond(val);
      preds.push((r) => !sub(r));
    } else if (key.startsWith('$')) {
      throw new TypeError(`operador desconhecido: ${key}`);
    } else if (Array.isArray(val)) {
      throw new TypeError('valor de campo não pode ser array');
    } else if (isObj(val)) {
      const ops = Object.keys(val);
      const opKeys = ops.filter((o) => o.startsWith('$'));
      if (ops.length === 0 || opKeys.length !== ops.length) {
        throw new TypeError(`objeto de operadores inválido em ${key}`);
      }
      const checks = ops.map((op) => compileOp(op, val[op]));
      preds.push((r) => {
        const f = fieldOf(r, key);
        return checks.every((c) => c(f));
      });
    } else {
      const expected = val === undefined ? null : val;
      preds.push((r) => fieldOf(r, key) === expected);
    }
  }
  return (r) => preds.every((p) => p(r));
}

export function matches(rec, cond) {
  return compileCond(cond)(rec);
}

export function where(records, cond) {
  if (cond === undefined) return [...records];
  const pred = compileCond(cond);
  return records.filter((r) => pred(r));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX16 = /^[0-9a-f]{16,}$/i;

export function normalizePath(path) {
  if (isNil(path)) return null;
  const segs = String(path).split('/').filter((s) => s !== '').map((s) => {
    if (/^\d+$/.test(s)) return ':id';
    if (UUID.test(s)) return ':uuid';
    if (HEX16.test(s) && /\d/.test(s)) return ':hash';
    return s;
  });
  return '/' + segs.join('/');
}

const DAY_MS = 86400000;
const SIZE_NAMES = ['minute', 'hour', 'day', 'week', 'month'];
const isValidSize = (size) =>
  SIZE_NAMES.includes(size) || (typeof size === 'number' && Number.isInteger(size) && size > 0);

export function bucket(ts, size) {
  if (!isValidSize(size)) throw new RangeError(`tamanho de balde inválido: ${size}`);
  if (typeof ts !== 'number' || !Number.isFinite(ts)) return null;
  if (typeof size === 'number') return Math.floor(ts / size) * size;
  switch (size) {
    case 'minute': return Math.floor(ts / 60000) * 60000;
    case 'hour': return Math.floor(ts / 3600000) * 3600000;
    case 'day': return Math.floor(ts / DAY_MS) * DAY_MS;
    case 'week': {
      const day = Math.floor(ts / DAY_MS);
      const wd = (((day + 3) % 7) + 7) % 7; // 0 = segunda (1970-01-01 foi quinta)
      return (day - wd) * DAY_MS;
    }
    case 'month': {
      const d = new Date(ts);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    }
  }
}

function compileGroup(item) {
  const i = item.indexOf(':');
  if (i < 0) {
    return { name: item, value: (rec) => fieldOf(rec, item) };
  }
  const field = item.slice(0, i);
  let size = item.slice(i + 1);
  if (/^\d+$/.test(size)) size = Number(size);
  if (!isValidSize(size)) throw new RangeError(`tamanho inválido: ${size}`);
  return { name: field, value: (rec) => bucket(getField(rec, field), size) };
}

function compileMetric(spec) {
  if (spec === 'count') return (recs) => recs.length;
  if (typeof spec === 'string') {
    const i = spec.indexOf(':');
    if (i < 0) throw new TypeError(`métrica desconhecida: ${spec}`);
    const op = spec.slice(0, i);
    const field = spec.slice(i + 1);
    const nums = (recs) => recs
      .map((r) => getField(r, field))
      .filter((v) => typeof v === 'number' && Number.isFinite(v));
    switch (op) {
      case 'sum': return (recs) => nums(recs).reduce((a, b) => a + b, 0);
      case 'avg': return (recs) => {
        const xs = nums(recs);
        return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
      };
      case 'min': return (recs) => {
        const xs = nums(recs);
        return xs.length ? xs.reduce((a, b) => (b < a ? b : a)) : null;
      };
      case 'max': return (recs) => {
        const xs = nums(recs);
        return xs.length ? xs.reduce((a, b) => (b > a ? b : a)) : null;
      };
      case 'distinct': return (recs) => {
        const seen = new Set();
        for (const r of recs) {
          const v = getField(r, field);
          if (!isNil(v)) seen.add(v);
        }
        return seen.size;
      };
    }
    const m = /^p(\d+(?:\.\d+)?|\.\d+)$/.exec(op);
    if (m) {
      const N = Number(m[1]);
      if (!(N > 0 && N <= 100)) throw new RangeError(`percentil fora de (0, 100]: ${op}`);
      return (recs) => {
        const xs = nums(recs).sort((a, b) => a - b);
        const n = xs.length;
        if (n === 0) return null;
        const rank = Math.max(1, Math.ceil((N * n) / 100));
        return xs[rank - 1];
      };
    }
    throw new TypeError(`métrica desconhecida: ${spec}`);
  }
  if (isObj(spec) && !Array.isArray(spec) && Object.hasOwn(spec, 'rate')) {
    const pred = compileCond(spec.rate);
    return (recs) => (recs.length === 0 ? null : recs.filter((r) => pred(r)).length / recs.length);
  }
  throw new TypeError('spec de métrica inválida');
}

export function aggregate(records, options = {}) {
  const { groupBy = [], metrics = {} } = options;
  const groups = groupBy.map(compileGroup);
  const mNames = Object.keys(metrics);
  const mFns = mNames.map((n) => compileMetric(metrics[n]));

  let entries;
  if (groups.length === 0) {
    entries = [{ vals: [], recs: records }];
  } else {
    const map = new Map();
    for (const rec of records) {
      const vals = groups.map((g) => g.value(rec));
      const k = JSON.stringify(vals);
      let e = map.get(k);
      if (!e) {
        e = { vals, recs: [] };
        map.set(k, e);
      }
      e.recs.push(rec);
    }
    entries = [...map.values()];
  }

  const names = groups.map((g) => g.name);
  const rows = entries.map(({ vals, recs }) => {
    const row = {};
    names.forEach((n, i) => { row[n] = vals[i]; });
    mNames.forEach((n, i) => { row[n] = mFns[i](recs); });
    return row;
  });
  return sortRows(rows, names);
}

export function sortRows(rows, spec = []) {
  const keys = spec.map((s) => {
    if (s.startsWith('-')) return { field: s.slice(1), dir: -1 };
    if (s.startsWith('+')) return { field: s.slice(1), dir: 1 };
    return { field: s, dir: 1 };
  });
  return rows
    .map((row, i) => ({ row, i, vals: keys.map((k) => getField(row, k.field)) }))
    .sort((a, b) => {
      for (let k = 0; k < keys.length; k++) {
        const va = a.vals[k], vb = b.vals[k];
        const na = isNil(va), nb = isNil(vb);
        if (na && nb) continue;
        if (na) return 1;
        if (nb) return -1;
        const c = compareValues(va, vb) * keys[k].dir;
        if (c !== 0) return c;
      }
      return a.i - b.i;
    })
    .map((x) => x.row);
}

export function sessionize(records, options = {}) {
  const { key = 'ip', gapMs = 1800000 } = options;
  const groups = new Map();
  for (const rec of records) {
    const k = getField(rec, key);
    if (isNil(k)) continue;
    const ts = rec.ts;
    if (typeof ts !== 'number' || !Number.isFinite(ts)) continue;
    let g = groups.get(k);
    if (!g) {
      g = [];
      groups.set(k, g);
    }
    g.push({ rec, ts });
  }

  const sessions = [];
  for (const [k, items] of groups) {
    items.sort((a, b) => a.ts - b.ts); // estável
    let cur = null;
    let seen = null;
    for (const { rec, ts } of items) {
      if (!cur || ts - cur.end > gapMs) {
        cur = { key: k, start: ts, end: ts, count: 0, paths: [], durationMs: 0 };
        seen = new Set();
        sessions.push(cur);
      }
      cur.end = ts;
      cur.count++;
      if (!isNil(rec.path) && !seen.has(rec.path)) {
        seen.add(rec.path);
        cur.paths.push(rec.path);
      }
    }
  }
  for (const s of sessions) s.durationMs = s.end - s.start;
  sessions.sort((a, b) => (a.start - b.start) || compareValues(a.key, b.key));
  return sessions;
}

export function classifyUA(ua) {
  if (!ua) return null;
  const s = String(ua);
  if (/bot|crawler|spider|curl|wget|python-requests|httpclient/i.test(s)) return 'bot';
  if (/Mobile|Android|iPhone|iPad/.test(s)) return 'mobile';
  if (/Windows|Macintosh|X11|Linux/.test(s)) return 'desktop';
  return 'outro';
}

export function detectSpikes(rows, field, options = {}) {
  const { window = 3, factor = 2 } = options;
  if (!Number.isInteger(window) || window < 1) throw new RangeError('window deve ser inteiro ≥ 1');
  if (!(typeof factor === 'number' && factor > 0)) throw new RangeError('factor deve ser > 0');
  const history = [];
  return rows.map((row) => {
    const v = getField(row, field);
    const numeric = typeof v === 'number' && Number.isFinite(v);
    let baseline = null;
    if (history.length >= window) {
      const last = history.slice(-window);
      baseline = last.reduce((a, b) => a + b, 0) / window;
    }
    const spike = baseline !== null && numeric && v > baseline * factor;
    if (numeric) history.push(v);
    return { ...row, baseline, spike };
  });
}
