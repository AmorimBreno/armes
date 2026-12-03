function quote(f, delimiter) {
  const s = String(f);
  if (s.includes(delimiter) || /["\n]/.test(s)) return '"' + s.replaceAll('"', '""') + '"';
  return s;
}

export function stringify(records, { delimiter = ",", eol = "\n" } = {}) {
  return records.map((r) => r.map((f) => quote(f, delimiter)).join(delimiter) + eol).join("");
}
