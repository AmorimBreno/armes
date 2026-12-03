const DAY = 86400000;

export function toDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return NaN;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(t);
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return NaN;
  return Math.floor(t / DAY);
}

export const fromDay = (n) => new Date(n * DAY).toISOString().slice(0, 10);

// 0 = domingo ... 6 = sábado
export const weekday = (day) => (((day + 4) % 7) + 7) % 7;

// Primeiro e último dia do mês "YYYY-MM"
export function monthDays(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  const first = Date.UTC(+m[1], +m[2] - 1, 1) / DAY;
  const last = Date.UTC(+m[1], +m[2], 0) / DAY;
  return { first, last };
}
