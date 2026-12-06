// Camada 1: texto de log (CLF combinado, JSON por linha, logfmt) → registros normalizados.

export class IngestError extends Error {
  constructor(message) { super(message); this.name = 'IngestError'; }
}
const fail = msg => { throw new IngestError(msg); };

const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const Q = '"((?:[^"\\\\]|\\\\.)*)"';
const CLF = new RegExp(`^(\\S+) (\\S+) (\\S+) \\[([^\\]]+)\\] ${Q} (\\d{3}) (\\d+|-)(?: ${Q} ${Q})?(?: (\\d+(?:\\.\\d+)?))?$`);
const unquote = s => s.replace(/\\(.)/g, '$1');

export function emptyRecord() {
  return { ts: null, ip: null, user: null, method: null, path: null, query: {}, status: null, bytes: 0, durationMs: null, referer: null, ua: null };
}

function decodeLoose(s) {
  try { return decodeURIComponent(s); } catch {
    return s.replace(/%[0-9a-fA-F]{2}/g, m => { try { return decodeURIComponent(m); } catch { return m; } });
  }
}

export function splitTarget(target) {
  let t = String(target);
  const abs = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/?#]*/.exec(t);
  if (abs) t = t.slice(abs[0].length);
  const hash = t.indexOf('#');
  if (hash >= 0) t = t.slice(0, hash);
  const q = t.indexOf('?');
  const rawPath = q >= 0 ? t.slice(0, q) : t;
  const rawQuery = q >= 0 ? t.slice(q + 1) : '';
  const query = {};
  for (const part of rawQuery.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const k = decodeLoose((eq < 0 ? part : part.slice(0, eq)).replace(/\+/g, ' '));
    const v = eq < 0 ? '' : decodeLoose(part.slice(eq + 1).replace(/\+/g, ' '));
    if (k) query[k] = v;
  }
  return { path: decodeLoose(rawPath) || '/', query };
}

const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

function parseClfTime(s) {
  const m = /^(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/.exec(s);
  if (!m || !Object.hasOwn(MONTHS, m[2])) fail('data inválida');
  const [, d, mon, y, H, M, S, sign, oh, om] = m;
  const month = MONTHS[mon];
  if (+d < 1 || +d > daysIn(+y, month) || +H > 23 || +M > 59 || +S > 59 || +om > 59) fail('data inválida');
  const offset = (sign === '+' ? 1 : -1) * (+oh * 60 + +om) * 60000;
  return Date.UTC(+y, month, +d, +H, +M, +S) - offset;
}

function checkStatus(n) {
  if (!Number.isInteger(n) || n < 100 || n > 599) fail('status inválido');
  return n;
}

export function parseCLF(line) {
  const m = CLF.exec(line);
  if (!m) fail('linha CLF inválida');
  const [, ip, , user, time, req, status, bytes, ref, ua, secs] = m;
  const rec = emptyRecord();
  rec.ip = ip === '-' ? null : ip;
  rec.user = user === '-' ? null : user;
  rec.ts = parseClfTime(time);
  const request = unquote(req);
  if (request !== '-') {
    const parts = request.split(' ');
    if (parts.length < 2 || parts.length > 3 || parts.some(p => !p)) fail('requisição inválida');
    if (!/^[A-Za-z]+$/.test(parts[0])) fail('método inválido');
    rec.method = parts[0].toUpperCase();
    Object.assign(rec, splitTarget(parts[1]));
  }
  rec.status = checkStatus(Number(status));
  rec.bytes = bytes === '-' ? 0 : Number(bytes);
  if (ref !== undefined) {
    const r = unquote(ref), u = unquote(ua);
    rec.referer = r === '-' || r === '' ? null : r;
    rec.ua = u === '-' || u === '' ? null : u;
  }
  if (secs !== undefined) rec.durationMs = Math.round(Number(secs) * 1e6) / 1e3;
  return rec;
}

export function parseDurationMs(v) {
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v < 0) fail('duração inválida');
    return v;
  }
  const m = /^(\d+(?:\.\d+)?)(us|µs|ms|s|m)?$/.exec(String(v).trim());
  if (!m) fail('duração inválida');
  const mult = { us: 0.001, 'µs': 0.001, ms: 1, s: 1000, m: 60000 }[m[2] || 'ms'];
  return Math.round(Number(m[1]) * mult * 1000) / 1000;
}

function parseTs(v) {
  if (typeof v === 'number' || (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v))) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) fail('timestamp inválido');
    return Math.round(n < 1e11 ? n * 1000 : n);
  }
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(v)) {
    const ms = Date.parse(v);
    if (!Number.isNaN(ms)) return ms;
  }
  fail('timestamp inválido');
}

function toInt(v, name) {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0) return v;
  if (typeof v === 'string' && /^\d+$/.test(v)) return Number(v);
  fail(`${name} inválido`);
}

function toNumber(v, name) {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v)) return Number(v);
  fail(`${name} inválida`);
}

const pick = (o, keys) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};
const str = v => (v === undefined ? null : String(v));

// Normaliza um objeto de campos (JSON ou logfmt) no registro padrão.
export function normalizeFields(o) {
  const rec = emptyRecord();
  const t = pick(o, ['time', 'ts', 'timestamp']);
  if (t === undefined) fail('sem timestamp');
  rec.ts = parseTs(t);
  rec.ip = str(pick(o, ['ip', 'remote_addr', 'client']));
  rec.user = str(pick(o, ['user']));
  const method = pick(o, ['method']);
  if (method !== undefined) {
    if (typeof method !== 'string' || !/^[A-Za-z]+$/.test(method)) fail('método inválido');
    rec.method = method.toUpperCase();
  }
  const target = pick(o, ['url', 'path', 'uri']);
  if (target !== undefined) Object.assign(rec, splitTarget(String(target)));
  const status = pick(o, ['status', 'code']);
  if (status !== undefined) {
    if (!(typeof status === 'number' || (typeof status === 'string' && /^\d+$/.test(status)))) fail('status inválido');
    rec.status = checkStatus(Number(status));
  }
  const bytes = pick(o, ['bytes', 'size']);
  if (bytes !== undefined) rec.bytes = toInt(bytes, 'bytes');
  if (pick(o, ['duration_ms']) !== undefined) rec.durationMs = toNumber(o.duration_ms, 'duração');
  else if (pick(o, ['duration']) !== undefined) rec.durationMs = Math.round(toNumber(o.duration, 'duração') * 1e6) / 1e3;
  else {
    const d = pick(o, ['latency', 'dur']);
    if (d !== undefined) rec.durationMs = parseDurationMs(d);
  }
  rec.referer = str(pick(o, ['referer', 'referrer']));
  rec.ua = str(pick(o, ['ua', 'user_agent']));
  return rec;
}

export function parseJSONLine(line) {
  let o;
  try { o = JSON.parse(line); } catch { fail('JSON inválido'); }
  if (o === null || typeof o !== 'object' || Array.isArray(o)) fail('JSON não é objeto');
  return normalizeFields(o);
}

export function parseLogfmt(line) {
  const o = Object.create(null);
  const s = line;
  let i = 0;
  const ws = c => c === ' ' || c === '\t';
  while (i < s.length) {
    if (ws(s[i])) { i++; continue; }
    let j = i;
    while (j < s.length && s[j] !== '=' && !ws(s[j])) j++;
    const key = s.slice(i, j);
    if (!key || key.includes('"')) fail('logfmt inválido');
    if (s[j] !== '=') { o[key] = 'true'; i = j; continue; }
    j++;
    let val = '';
    if (s[j] === '"') {
      j++;
      for (;;) {
        if (j >= s.length) fail('aspas não fechadas');
        if (s[j] === '\\' && j + 1 < s.length) { val += s[j + 1] === 'n' ? '\n' : s[j + 1]; j += 2; continue; }
        if (s[j] === '"') { j++; break; }
        val += s[j++];
      }
      if (j < s.length && !ws(s[j])) fail('logfmt inválido');
    } else {
      while (j < s.length && !ws(s[j])) {
        if (s[j] === '"') fail('logfmt inválido');
        val += s[j++];
      }
    }
    o[key] = val;
    i = j;
  }
  return normalizeFields(o);
}

export function detectFormat(line) {
  const t = line.trim();
  if (t.startsWith('{')) return 'json';
  if (CLF.test(t)) return 'clf';
  if (/^[^\s="]+=/.test(t)) return 'logfmt';
  return null;
}

const PARSERS = { clf: parseCLF, json: parseJSONLine, logfmt: parseLogfmt };

export function ingest(text, { format = 'auto' } = {}) {
  if (typeof text !== 'string') throw new TypeError('texto deve ser string');
  if (format !== 'auto' && !Object.hasOwn(PARSERS, format)) throw new RangeError(`formato inválido: ${format}`);
  const records = [], errors = [];
  text.split(/\r?\n/).forEach((raw, idx) => {
    const t = raw.trim();
    if (!t || t.startsWith('#')) return;
    try {
      const f = format === 'auto' ? detectFormat(t) : format;
      if (!f) fail('formato desconhecido');
      records.push({ line: idx + 1, ...PARSERS[f](t) });
    } catch (e) {
      if (!(e instanceof IngestError)) throw e;
      errors.push({ line: idx + 1, reason: e.message });
    }
  });
  return { records, errors };
}
