// Utilidades de fuso horário baseadas em Intl (sem dependências).
const cache = new Map();
function formatter(tz) {
  let f = cache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    cache.set(tz, f);
  }
  return f;
}

export function partsAt(ms, tz) {
  const o = {};
  for (const p of formatter(tz).formatToParts(new Date(ms))) if (p.type !== "literal") o[p.type] = +p.value;
  return { y: o.year, m: o.month, d: o.day, h: o.hour, mi: o.minute, s: o.second };
}

// deslocamento (minutos) do fuso em relação a UTC no instante `ms`
export function offsetMinutes(ms, tz) {
  const p = partsAt(ms, tz);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

// data local (YYYY-MM-DD) no instante `ms`
export function localDate(ms, tz) {
  const p = partsAt(ms, tz);
  return `${String(p.y).padStart(4, "0")}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

// primeiro instante (ms desde epoch) da data local `dateStr` no fuso `tz`
export function startOfLocalDay(dateStr, tz) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const g = Date.UTC(y, m - 1, d);
  let lo = g - 50 * 3600000, hi = g + 50 * 3600000; // localDate(lo) < dateStr <= localDate(hi)
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (localDate(mid, tz) >= dateStr) hi = mid; else lo = mid;
  }
  return hi;
}
