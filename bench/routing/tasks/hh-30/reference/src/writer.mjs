function quote(f, delimiter) {
  const s = String(f);
  if (s.includes(delimiter) || /["\n\r]/.test(s) || /^[ \t]|[ \t]$/.test(s)) return '"' + s.replaceAll('"', '""') + '"';
  return s;
}

export function stringify(records, { delimiter = ",", eol = "\n" } = {}) {
  return records
    .map((r) => (r.length === 1 && String(r[0]) === "" ? '""' : r.map((f) => quote(f, delimiter)).join(delimiter)) + eol)
    .join("");
}
