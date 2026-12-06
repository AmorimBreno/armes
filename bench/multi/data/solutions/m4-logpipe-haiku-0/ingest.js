// Camada 1: ingestão. Ver TASK.md, seção 2.
export class IngestError extends Error {}

const fail = (msg) => { throw new IngestError(msg); };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DECIMAL = /^(\d+(\.\d+)?|\.\d+)$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

const setOwn = (obj, k, v) => {
  Object.defineProperty(obj, k, { value: v, enumerable: true, writable: true, configurable: true });
};

function decodeTolerant(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s.replace(/%[0-9A-Fa-f]{2}/g, (m) => {
      try { return decodeURIComponent(m); } catch { return m; }
    });
  }
}

export function splitTarget(target) {
  let s = String(target).replace(/^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^/?#]*/, '');
  const hash = s.indexOf('#');
  if (hash >= 0) s = s.slice(0, hash);
  const q = s.indexOf('?');
  const rawPath = q >= 0 ? s.slice(0, q) : s;
  const rawQuery = q >= 0 ? s.slice(q + 1) : '';
  const path = rawPath === '' ? '/' : decodeTolerant(rawPath);
  const query = {};
  for (const pair of rawQuery.split('&')) {
    if (pair === '') continue;
    const eq = pair.indexOf('=');
    const k = decodeTolerant((eq >= 0 ? pair.slice(0, eq) : pair).replace(/\+/g, ' '));
    const v = eq >= 0 ? decodeTolerant(pair.slice(eq + 1).replace(/\+/g, ' ')) : '';
    if (k === '') continue;
    setOwn(query, k, v);
  }
  return { path, query };
}

export function parseDurationMs(v) {
  if (typeof v === 'number') {
    if (Number.isFinite(v) && v >= 0) return v;
    fail('duração inválida');
  }
  if (typeof v === 'string') {
    const m = /^(\d+(?:\.\d+)?)(us|µs|ms|s|m)?$/.exec(v.trim());
    if (m) {
      const factors = { 'us': 0.001, 'µs': 0.001, 'ms': 1, 's': 1000, 'm': 60000 };
      const x = Number(m[1]) * factors[m[2] ?? 'ms'];
      return Math.round(x * 1000) / 1000;
    }
  }
  fail('duração inválida');
}

// Segundos (número ou string decimal) → ms, como no CLF.
function secondsToMs(v) {
  let n = NaN;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && DECIMAL.test(v.trim())) n = Number(v.trim());
  if (!Number.isFinite(n) || n < 0) fail('duração inválida');
  return Math.round(n * 1e6) / 1e3;
}

function readQuotedClf(s, pos) {
  let out = '';
  let i = pos;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) { out += s[i + 1]; i += 2; continue; }
    if (c === '"') return [out, i + 1];
    out += c;
    i++;
  }
  fail('linha CLF inválida');
}

function parseClfDate(str) {
  const m = /^(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/.exec(str);
  if (!m) fail('data inválida');
  const day = Number(m[1]);
  const mon = MONTHS.indexOf(m[2]);
  if (mon < 0) fail('data inválida');
  const year = Number(m[3]);
  const hh = Number(m[4]), mi = Number(m[5]), ss = Number(m[6]);
  const daysInMonth = new Date(Date.UTC(year, mon + 1, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth || hh > 23 || mi > 59 || ss > 59) fail('data inválida');
  const offMin = (Number(m[8]) * 60 + Number(m[9])) * (m[7] === '-' ? -1 : 1);
  return Date.UTC(year, mon, day, hh, mi, ss) - offMin * 60000;
}

function parseClfRequest(req) {
  if (req === '-') return { method: null, path: null, query: {} };
  const parts = req.split(' ');
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => p === '')) fail('requisição inválida');
  if (!/^[A-Za-z]+$/.test(parts[0])) fail('método inválido');
  const t = splitTarget(parts[1]);
  return { method: parts[0].toUpperCase(), path: t.path, query: t.query };
}

export function parseCLF(line) {
  const s = String(line);
  let pos = 0;
  const token = () => {
    const end = s.indexOf(' ', pos);
    const stop = end < 0 ? s.length : end;
    const t = s.slice(pos, stop);
    if (t === '') fail('linha CLF inválida');
    pos = stop;
    return t;
  };
  const sep = () => {
    if (s[pos] !== ' ') fail('linha CLF inválida');
    pos++;
  };

  const ip = token(); sep();
  token(); sep(); // ident
  const user = token(); sep();

  if (s[pos] !== '[') fail('linha CLF inválida');
  const close = s.indexOf(']', pos);
  if (close < 0) fail('linha CLF inválida');
  const dateStr = s.slice(pos + 1, close);
  pos = close + 1;
  sep();

  if (s[pos] !== '"') fail('linha CLF inválida');
  let req;
  [req, pos] = readQuotedClf(s, pos + 1);
  sep();

  const statusTok = token(); sep();
  if (!/^\d{3}$/.test(statusTok)) fail('linha CLF inválida');
  const bytesTok = token();
  if (!/^(\d+|-)$/.test(bytesTok)) fail('linha CLF inválida');

  let referer = null, ua = null, durationMs = null;
  if (pos < s.length) {
    sep();
    if (s[pos] !== '"') fail('linha CLF inválida');
    let refRaw, uaRaw;
    [refRaw, pos] = readQuotedClf(s, pos + 1);
    sep();
    if (s[pos] !== '"') fail('linha CLF inválida');
    [uaRaw, pos] = readQuotedClf(s, pos + 1);
    referer = refRaw === '-' || refRaw === '' ? null : refRaw;
    ua = uaRaw === '-' || uaRaw === '' ? null : uaRaw;
    if (pos < s.length) {
      sep();
      const secTok = token();
      if (pos < s.length || !DECIMAL.test(secTok)) fail('linha CLF inválida');
      durationMs = secondsToMs(secTok);
    }
  }

  // validações semânticas, na ordem dos campos
  const ts = parseClfDate(dateStr);
  const reqParsed = parseClfRequest(req);
  const status = Number(statusTok);
  if (status < 100 || status > 599) fail('status inválido');

  return {
    ts,
    ip: ip === '-' ? null : ip,
    user: user === '-' ? null : user,
    method: reqParsed.method,
    path: reqParsed.path,
    referer,
    ua,
    query: reqParsed.query,
    status,
    bytes: bytesTok === '-' ? 0 : Number(bytesTok),
    durationMs,
  };
}

// Valor presente = primeiro não nulo entre os apelidos.
function present(o, keys) {
  for (const k of keys) {
    if (Object.hasOwn(o, k) && o[k] !== null && o[k] !== undefined) return o[k];
  }
  return undefined;
}

const numToMs = (v) => Math.round(v < 1e11 ? v * 1000 : v);

function normalize(o) {
  const tsRaw = present(o, ['time', 'ts', 'timestamp']);
  if (tsRaw === undefined) fail('sem timestamp');
  let ts;
  if (typeof tsRaw === 'number' && Number.isFinite(tsRaw)) ts = numToMs(tsRaw);
  else if (typeof tsRaw === 'string' && /^\d+(\.\d+)?$/.test(tsRaw)) ts = numToMs(Number(tsRaw));
  else if (typeof tsRaw === 'string' && ISO.test(tsRaw)) {
    ts = Date.parse(tsRaw);
    if (Number.isNaN(ts)) fail('timestamp inválido');
  } else fail('timestamp inválido');

  const strOrNull = (keys) => {
    const v = present(o, keys);
    return v === undefined ? null : String(v);
  };
  const ip = strOrNull(['ip', 'remote_addr', 'client']);
  const user = strOrNull(['user']);
  const referer = strOrNull(['referer', 'referrer']);
  const ua = strOrNull(['ua', 'user_agent']);

  let method = null;
  const mv = present(o, ['method']);
  if (mv !== undefined) {
    if (typeof mv !== 'string' || !/^[A-Za-z]+$/.test(mv)) fail('método inválido');
    method = mv.toUpperCase();
  }

  let path = null, query = {};
  const uv = present(o, ['url', 'path', 'uri']);
  if (uv !== undefined) {
    const t = splitTarget(String(uv));
    path = t.path;
    query = t.query;
  }

  let status = null;
  const sv = present(o, ['status', 'code']);
  if (sv !== undefined) {
    let n;
    if (typeof sv === 'number' && Number.isInteger(sv)) n = sv;
    else if (typeof sv === 'string' && /^\d+$/.test(sv)) n = Number(sv);
    else fail('status inválido');
    if (n < 100 || n > 599) fail('status inválido');
    status = n;
  }

  let bytes = 0;
  const bv = present(o, ['bytes', 'size']);
  if (bv !== undefined) {
    if (typeof bv === 'number' && Number.isInteger(bv) && bv >= 0) bytes = bv;
    else if (typeof bv === 'string' && /^\d+$/.test(bv)) bytes = Number(bv);
    else fail('bytes inválido');
  }

  let durationMs = null;
  const dm = present(o, ['duration_ms']);
  if (dm !== undefined) {
    if (typeof dm === 'number' && Number.isFinite(dm) && dm >= 0) durationMs = dm;
    else if (typeof dm === 'string' && DECIMAL.test(dm.trim())) durationMs = Number(dm.trim());
    else fail('duração inválida');
  } else {
    const ds = present(o, ['duration']);
    if (ds !== undefined) durationMs = secondsToMs(ds);
    else {
      const lv = present(o, ['latency', 'dur']);
      if (lv !== undefined) durationMs = parseDurationMs(lv);
    }
  }

  return { ts, ip, user, method, path, referer, ua, query, status, bytes, durationMs };
}

export function parseJSONLine(line) {
  let obj;
  try {
    obj = JSON.parse(line);
  } catch {
    fail('JSON inválido');
  }
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) fail('JSON não é objeto');
  return normalize(obj);
}

const isWs = (c) => c === ' ' || c === '\t';

export function parseLogfmt(line) {
  const s = String(line);
  const o = {};
  let i = 0;
  while (i < s.length) {
    if (isWs(s[i])) { i++; continue; }
    const start = i;
    while (i < s.length && s[i] !== '=' && !isWs(s[i])) i++;
    const key = s.slice(start, i);
    if (key === '' || key.includes('"')) fail('logfmt inválido');

    let value;
    if (i >= s.length || isWs(s[i])) {
      value = 'true';
    } else {
      i++; // '='
      if (s[i] === '"') {
        i++;
        let out = '';
        let closed = false;
        while (i < s.length) {
          const c = s[i];
          if (c === '\\' && i + 1 < s.length) {
            const n = s[i + 1];
            if (n === '"') out += '"';
            else if (n === '\\') out += '\\';
            else if (n === 'n') out += '\n';
            else out += '\\' + n;
            i += 2;
            continue;
          }
          if (c === '"') { closed = true; i++; break; }
          out += c;
          i++;
        }
        if (!closed) fail('aspas não fechadas');
        if (i < s.length && !isWs(s[i])) fail('logfmt inválido');
        value = out;
      } else {
        const vs = i;
        while (i < s.length && !isWs(s[i])) i++;
        value = s.slice(vs, i);
        if (value.includes('"')) fail('logfmt inválido');
      }
    }
    setOwn(o, key, value);
  }
  return normalize(o);
}

const CLF_SHAPE = /^\S+ \S+ \S+ \[[^\]]*\] "(?:[^"\\]|\\.)*" \d{3} (?:\d+|-)(?: "(?:[^"\\]|\\.)*" "(?:[^"\\]|\\.)*"(?: (?:\d+(?:\.\d+)?|\.\d+))?)?$/;

export function detectFormat(line) {
  const s = String(line).trim();
  if (s.startsWith('{')) return 'json';
  if (CLF_SHAPE.test(s)) return 'clf';
  if (/^[^\s="]+=/.test(s)) return 'logfmt';
  return null;
}

const PARSERS = { clf: parseCLF, json: parseJSONLine, logfmt: parseLogfmt };

export function ingest(text, options = {}) {
  const { format = 'auto' } = options;
  if (format !== 'auto' && !Object.hasOwn(PARSERS, format)) {
    throw new RangeError(`formato desconhecido: ${format}`);
  }
  const records = [];
  const errors = [];
  String(text).split('\n').forEach((raw, idx) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const lineNo = idx + 1;
    try {
      const fmt = format === 'auto' ? detectFormat(line) : format;
      if (fmt === null) fail('formato desconhecido');
      const rec = PARSERS[fmt](line);
      records.push({ ...rec, line: lineNo });
    } catch (e) {
      if (e instanceof IngestError) errors.push({ line: lineNo, reason: e.message });
      else throw e;
    }
  });
  return { records, errors };
}
