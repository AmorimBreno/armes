export function round2(x) {
  return Math.round(x * 100 + (x < 0 ? -1e-9 : 1e-9)) / 100;
}

export function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}
