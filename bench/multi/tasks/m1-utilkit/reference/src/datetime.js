// Formatação de datas (sempre UTC), durações e tempo relativo em português.

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DAY = 86400000;

const pad = (n, w) => String(n).padStart(w, '0');

function toDate(d) {
  const date = d instanceof Date ? new Date(d.getTime()) : typeof d === 'number' ? new Date(d) : null;
  if (!date || Number.isNaN(date.getTime())) throw new RangeError('data inválida');
  return date;
}

function dayOfYear(d) {
  return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY) + 1;
}

// Semana ISO 8601: a semana começa na segunda e a semana 1 contém a primeira quinta-feira do ano.
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dow);
  const year = t.getUTCFullYear();
  const week = Math.ceil(((t - Date.UTC(year, 0, 1)) / DAY + 1) / 7);
  return { week, year };
}

const TOKEN = /\[([^\]]*)]|YYYY|YY|MMMM|MMM|MM|M|DDDD|DDD|DD|D|dddd|ddd|d|HH|H|hh|h|mm|m|ss|s|SSS|A|a|Q|WW|W|GGGG/g;

export function formatDate(date, pattern) {
  const d = toDate(date);
  if (typeof pattern !== 'string') throw new TypeError('pattern deve ser string');
  const Y = d.getUTCFullYear(), Mo = d.getUTCMonth(), D = d.getUTCDate(), H = d.getUTCHours();
  const h12 = H % 12 === 0 ? 12 : H % 12;
  return pattern.replace(TOKEN, (tok, literal) => {
    if (literal !== undefined) return literal;
    switch (tok) {
      case 'YYYY': return Y < 0 ? '-' + pad(-Y, 4) : pad(Y, 4);
      case 'YY': return pad(((Y % 100) + 100) % 100, 2);
      case 'MMMM': return MONTHS[Mo];
      case 'MMM': return MONTHS_SHORT[Mo];
      case 'MM': return pad(Mo + 1, 2);
      case 'M': return String(Mo + 1);
      case 'DDDD': return pad(dayOfYear(d), 3);
      case 'DDD': return String(dayOfYear(d));
      case 'DD': return pad(D, 2);
      case 'D': return String(D);
      case 'dddd': return WEEKDAYS[d.getUTCDay()];
      case 'ddd': return WEEKDAYS_SHORT[d.getUTCDay()];
      case 'd': return String(d.getUTCDay());
      case 'HH': return pad(H, 2);
      case 'H': return String(H);
      case 'hh': return pad(h12, 2);
      case 'h': return String(h12);
      case 'mm': return pad(d.getUTCMinutes(), 2);
      case 'm': return String(d.getUTCMinutes());
      case 'ss': return pad(d.getUTCSeconds(), 2);
      case 's': return String(d.getUTCSeconds());
      case 'SSS': return pad(d.getUTCMilliseconds(), 3);
      case 'A': return H < 12 ? 'AM' : 'PM';
      case 'a': return H < 12 ? 'am' : 'pm';
      case 'Q': return String(Math.floor(Mo / 3) + 1);
      case 'WW': return pad(isoWeek(d).week, 2);
      case 'W': return String(isoWeek(d).week);
      case 'GGGG': return pad(isoWeek(d).year, 4);
    }
    return tok;
  });
}

const UNIT_MS = { w: 7 * DAY, d: DAY, h: 3600000, m: 60000, s: 1000, ms: 1 };
const UNIT_ORDER = ['w', 'd', 'h', 'm', 's', 'ms'];

export function parseDuration(str) {
  if (typeof str !== 'string') throw new TypeError('duração deve ser string');
  let s = str.trim();
  if (!s) throw new SyntaxError('duração vazia');
  let sign = 1;
  if (s[0] === '-') { sign = -1; s = s.slice(1).trimStart(); }
  if (/^(\d+(\.\d+)?|\.\d+)$/.test(s)) return sign * Math.round(Number(s)) || 0;
  const re = /\s*(\d+(?:\.\d+)?|\.\d+)\s*(ms|w|d|h|m|s)(?![a-z])\s*/gy;
  let total = 0, last = -1, pos = 0, m;
  while (pos < s.length) {
    re.lastIndex = pos;
    m = re.exec(s);
    if (!m) throw new SyntaxError(`duração inválida: ${str}`);
    const idx = UNIT_ORDER.indexOf(m[2]);
    if (idx <= last) throw new SyntaxError(`unidades fora de ordem ou repetidas: ${str}`);
    last = idx;
    total += Number(m[1]) * UNIT_MS[m[2]];
    pos = re.lastIndex;
  }
  const r = Math.round(total);
  return sign < 0 && r !== 0 ? -r : r;
}

const FMT_UNITS = [
  ['d', DAY, 'dia', 'dias'],
  ['h', 3600000, 'hora', 'horas'],
  ['m', 60000, 'minuto', 'minutos'],
  ['s', 1000, 'segundo', 'segundos'],
  ['ms', 1, 'milissegundo', 'milissegundos'],
];

export function formatDuration(ms, options = {}) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) throw new TypeError('ms deve ser número finito');
  const style = options.style ?? 'short';
  const largest = options.largest ?? Infinity;
  if (style !== 'short' && style !== 'long') throw new RangeError('style inválido');
  if (!(largest >= 1)) throw new RangeError('largest deve ser >= 1');
  const neg = ms < 0;
  let rest = Math.round(Math.abs(ms));
  const parts = FMT_UNITS.map(([, size]) => { const q = Math.floor(rest / size); rest -= q * size; return q; });
  const first = parts.findIndex(p => p > 0);
  if (first >= 0 && first + largest < parts.length) {
    const lastKept = first + largest - 1;
    let remainder = 0;
    for (let i = lastKept + 1; i < parts.length; i++) { remainder += parts[i] * FMT_UNITS[i][1]; parts[i] = 0; }
    if (remainder * 2 >= FMT_UNITS[lastKept][1]) parts[lastKept]++;
    const limits = [Infinity, 24, 60, 60, 1000];
    for (let i = lastKept; i > 0; i--) if (parts[i] >= limits[i]) { parts[i] -= limits[i]; parts[i - 1]++; }
  }
  const shown = [];
  parts.forEach((p, i) => { if (p > 0) shown.push([p, FMT_UNITS[i]]); });
  if (!shown.length) shown.push([0, FMT_UNITS[4]]);
  let out;
  if (style === 'short') out = shown.map(([p, u]) => `${p}${u[0]}`).join(' ');
  else {
    const words = shown.map(([p, u]) => `${p} ${p === 1 ? u[2] : u[3]}`);
    out = words.length === 1 ? words[0] : words.slice(0, -1).join(', ') + ' e ' + words[words.length - 1];
  }
  return neg && shown[0][0] !== 0 ? '-' + out : out;
}

const REL = [
  [45, 1, null],
  [45 * 60, 60, ['minuto', 'minutos']],
  [22 * 3600, 3600, ['hora', 'horas']],
  [26 * 86400, 86400, ['dia', 'dias']],
  [320 * 86400, 30 * 86400, ['mês', 'meses']],
  [Infinity, 365 * 86400, ['ano', 'anos']],
];

export function relativeTime(date, now = Date.now()) {
  const diff = (toDate(date).getTime() - toDate(now).getTime()) / 1000;
  const a = Math.abs(diff);
  for (const [limit, size, names] of REL) {
    if (a >= limit) continue;
    if (!names) return 'agora';
    const n = Math.max(1, Math.round(a / size));
    const text = `${n} ${n === 1 ? names[0] : names[1]}`;
    return diff < 0 ? `há ${text}` : `em ${text}`;
  }
}
