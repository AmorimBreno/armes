export function parseCsv(t) {
  const rows = []; let row = [], f = "", q = false, i = 0, any = false;
  while (i < t.length) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; } f += c; i++; continue; }
    if (c === '"' && f === "") { q = true; i++; any = true; continue; }
    if (c === ",") { row.push(f); f = ""; i++; any = true; continue; }
    if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; any = false; i++; continue; }
    f += c; i++; any = true;
  }
  if (q) throw new SyntaxError("aspas abertas");
  if (any || f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows;
}
