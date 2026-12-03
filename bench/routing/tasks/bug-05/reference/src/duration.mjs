const UNITS = { h: 3600000, m: 60000, s: 1000, ms: 1 };

export function parseDuration(str) {
  if (typeof str !== "string" || !str.trim()) throw new Error("duração inválida: " + str);
  const s = str.trim();
  const whole = /^(\s*\d+(?:\.\d+)?\s*(?:ms|h|m|s))+$/;
  if (!whole.test(s)) throw new Error("duração inválida: " + str);
  let total = 0;
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(ms|h|m|s)/g)) {
    total += Number(m[1]) * UNITS[m[2]];
  }
  return Math.round(total);
}
