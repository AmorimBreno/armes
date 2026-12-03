// Relógio injetável. `iso()` devolve UTC no formato YYYY-MM-DDTHH:MM:SS.sssZ.
export function createClock(startMs = Date.UTC(2025, 0, 1)) {
  let t = startMs;
  return {
    now: () => t,
    iso: () => new Date(t).toISOString(),
    advance(ms) { t += ms; return t; },
    advanceDays(d) { t += d * 86_400_000; return t; },
  };
}
