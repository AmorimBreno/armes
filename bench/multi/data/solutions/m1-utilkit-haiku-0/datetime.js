const DAY = 86400000;
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_S = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const DAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const DAYS_S = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

const pad = (n, w = 2) => String(n).padStart(w, '0');

function toTime(date) {
  const t = date instanceof Date ? date.getTime() : date;
  if (typeof t !== 'number' || Number.isNaN(new Date(t).getTime())) throw new RangeError('data inválida');
  return t;
}

function isoWeek(Y, M, D) {
  const t = new Date(Date.UTC(Y, M - 1, D));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7) + 3); // quinta-feira da semana
  const year = t.getUTCFullYear();
  const firstThu = new Date(Date.UTC(year, 0, 4));
  firstThu.setUTCDate(firstThu.getUTCDate() - ((firstThu.getUTCDay() + 6) % 7) + 3);
  const week = 1 + Math.round((t - firstThu) / (7 * DAY));
  return { year, week };
}

const FORMAT_RE = /\[([^\]]*)\]|GGGG|YYYY|YY|MMMM|MMM|MM|M|DDDD|DDD|DD|D|dddd|ddd|d|HH|H|hh|h|mm|m|ss|s|SSS|WW|W|Q|A|a/g;

export function formatDate(date, pattern) {
  const d = new Date(toTime(date));
  const Y = d.getUTCFullYear();
  const M = d.getUTCMonth() + 1;
  const D = d.getUTCDate();
  const W = d.getUTCDay();
  const H = d.getUTCHours();
  const mi = d.getUTCMinutes();
  const s = d.getUTCSeconds();
  const ms = d.getUTCMilliseconds();
  const doy = Math.round((Date.UTC(Y, M - 1, D) - Date.UTC(Y, 0, 1)) / DAY) + 1;
  const iso = isoWeek(Y, M, D);
  const h12 = H % 12 || 12;
  const map = {
    YYYY: pad(Y, 4), YY: pad(Y % 100), MMMM: MONTHS[M - 1], MMM: MONTHS_S[M - 1],
    MM: pad(M), M: String(M), DDDD: pad(doy, 3), DDD: String(doy), DD: pad(D), D: String(D),
    Q: String(Math.floor((M - 1) / 3) + 1), dddd: DAYS[W], ddd: DAYS_S[W], d: String(W),
    HH: pad(H), H: String(H), hh: pad(h12), h: String(h12),
    A: H < 12 ? 'AM' : 'PM', a: H < 12 ? 'am' : 'pm',
    mm: pad(mi), m: String(mi), ss: pad(s), s: String(s), SSS: pad(ms, 3),
    WW: pad(iso.week), W: String(iso.week), GGGG: pad(iso.year, 4),
  };
  return pattern.replace(FORMAT_RE, (match, lit) => (lit !== undefined ? lit : map[match]));
}

const DUR_UNITS = { w: [6, 7 * DAY], d: [5, DAY], h: [4, 3600000], m: [3, 60000], s: [2, 1000], ms: [1, 1] };

export function parseDuration(str) {
  if (typeof str !== 'string') throw new TypeError('duração deve ser string');
  let s = str.trim();
  let sign = 1;
  if (s.startsWith('-')) {
    sign = -1;
    s = s.slice(1).trim();
  }
  if (s === '') throw new SyntaxError('duração vazia');
  const finish = (x) => {
    const r = Math.round(x);
    return r === 0 ? 0 : sign * r;
  };
  if (/^(\d+(\.\d+)?|\.\d+)$/.test(s)) return finish(Number(s));

  const re = /\s*(\d+(?:\.\d+)?|\.\d+)\s*(ms|w|d|h|m|s)(?![a-zA-Z])/y;
  let pos = 0;
  let total = 0;
  let prevRank = Infinity;
  while (pos < s.length) {
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) throw new SyntaxError(`duração inválida: ${str}`);
    const [rank, size] = DUR_UNITS[m[2]];
    if (rank >= prevRank) throw new SyntaxError(`unidades fora de ordem ou repetidas: ${str}`);
    prevRank = rank;
    total += Number(m[1]) * size;
    pos = re.lastIndex;
    while (pos < s.length && /\s/.test(s[pos])) pos++;
  }
  return finish(total);
}

const DUR_PARTS = [
  ['d', 'dia', 'dias', DAY],
  ['h', 'hora', 'horas', 3600000],
  ['m', 'minuto', 'minutos', 60000],
  ['s', 'segundo', 'segundos', 1000],
  ['ms', 'milissegundo', 'milissegundos', 1],
];

export function formatDuration(ms, { style = 'short', largest = Infinity } = {}) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) throw new TypeError('ms deve ser um número finito');
  const neg = ms < 0;
  let a = Math.round(Math.abs(ms));
  const keep = Number.isFinite(largest) ? Math.max(1, Math.floor(largest)) : Infinity;

  if (keep !== Infinity) {
    const first = DUR_PARTS.findIndex((p) => a >= p[3]);
    if (first !== -1 && first + keep - 1 < DUR_PARTS.length - 1) {
      const unit = DUR_PARTS[first + keep - 1][3];
      a = Math.round(a / unit) * unit;
    }
  }

  const parts = [];
  const first = DUR_PARTS.findIndex((p) => a >= p[3]);
  if (first !== -1) {
    const end = keep === Infinity ? DUR_PARTS.length : Math.min(DUR_PARTS.length, first + keep);
    let rem = a;
    for (let k = first; k < end; k++) {
      const size = DUR_PARTS[k][3];
      const c = Math.floor(rem / size);
      rem -= c * size;
      if (c > 0) parts.push([k, c]);
    }
  }

  const long = style === 'long';
  if (parts.length === 0) return long ? '0 milissegundos' : '0ms';
  const items = parts.map(([k, c]) =>
    long ? `${c} ${c === 1 ? DUR_PARTS[k][1] : DUR_PARTS[k][2]}` : `${c}${DUR_PARTS[k][0]}`,
  );
  let body;
  if (!long) body = items.join(' ');
  else if (items.length === 1) body = items[0];
  else if (items.length === 2) body = items.join(' e ');
  else body = `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
  return (neg ? '-' : '') + body;
}

const REL_RANGES = [
  [2700, 60, 'minuto', 'minutos'],
  [79200, 3600, 'hora', 'horas'],
  [26 * 86400, 86400, 'dia', 'dias'],
  [320 * 86400, 30 * 86400, 'mês', 'meses'],
  [Infinity, 365 * 86400, 'ano', 'anos'],
];

export function relativeTime(date, now = Date.now()) {
  const diff = (toTime(date) - toTime(now)) / 1000;
  const a = Math.abs(diff);
  if (a < 45) return 'agora';
  const [, size, sing, plur] = REL_RANGES.find(([limit]) => a < limit);
  const n = Math.max(1, Math.round(a / size));
  return `${diff < 0 ? 'há' : 'em'} ${n} ${n === 1 ? sing : plur}`;
}
