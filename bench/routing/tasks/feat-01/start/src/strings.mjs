export function capitalize(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export function truncate(s, max) {
  if (s.length <= max) return s;
  return s.slice(0, Math.max(0, max - 1)) + "…";
}
