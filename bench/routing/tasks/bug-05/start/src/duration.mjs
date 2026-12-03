const UNITS = { h: 3600, m: 60, s: 1 };

export function parseDuration(str) {
  const m = /(\d+)(h|m|s)/.exec(str);
  if (!m) throw new Error("duração inválida: " + str);
  return Number(m[1]) * UNITS[m[2]] * 1000;
}
