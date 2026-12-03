export function slugify(str, { separator = "-", maxLength } = {}) {
  if (typeof str !== "string") throw new TypeError("str must be a string");
  let s = str.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, separator);
  const esc = separator.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  s = s.replace(new RegExp(`^(?:${esc})+|(?:${esc})+$`, "g"), "");
  if (maxLength != null) {
    s = s.slice(0, maxLength).replace(new RegExp(`(?:${esc})+$`), "");
  }
  return s;
}
export function wordFrequency(text, { top, stopwords = [] } = {}) {
  const stop = new Set(stopwords.map((w) => w.toLowerCase()));
  const m = new Map();
  for (const w of (text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [])) if (!stop.has(w)) m.set(w, (m.get(w) ?? 0) + 1);
  const arr = [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return top == null ? arr : arr.slice(0, top);
}
export function wrapText(text, width) {
  if (!Number.isInteger(width) || width < 1) throw new RangeError("width");
  return text.split(/\n\s*\n/).map((p) => {
    const lines = []; let cur = "";
    for (let w of p.split(/\s+/).filter(Boolean)) {
      while (w.length > width) { if (cur) { lines.push(cur); cur = ""; } lines.push(w.slice(0, width)); w = w.slice(width); }
      if (!w) continue;
      if (!cur) cur = w; else if (cur.length + 1 + w.length <= width) cur += " " + w; else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return lines.join("\n");
  }).join("\n\n");
}
function words(str) {
  return str.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w.toLowerCase());
}
export function convertCase(str, style) {
  const w = words(str);
  const cap = (x) => x[0].toUpperCase() + x.slice(1);
  switch (style) {
    case "camel": return w.map((x, i) => (i ? cap(x) : x)).join("");
    case "pascal": return w.map(cap).join("");
    case "snake": return w.join("_");
    case "kebab": return w.join("-");
    case "constant": return w.join("_").toUpperCase();
    default: throw new TypeError("unknown style " + style);
  }
}
const U = { d: 86400, h: 3600, m: 60, s: 1 };
export function parseDuration(str) {
  if (typeof str !== "string" || !str.trim()) throw new RangeError("empty");
  const re = /\s*(\d+(?:\.\d+)?)\s*([a-z]+)\s*/gy; let total = 0, pos = 0; const seen = new Set(); let m;
  while (pos < str.length && (m = (re.lastIndex = pos, re.exec(str)))) {
    const u = m[2]; if (!(u in U) || seen.has(u)) throw new RangeError("unit " + u);
    seen.add(u); total += parseFloat(m[1]) * U[u]; pos = re.lastIndex;
  }
  if (pos !== str.length || !seen.size) throw new RangeError("invalid");
  return Math.round(total * 1e6) / 1e6;
}
export function formatDuration(s) {
  if (!Number.isInteger(s) || s < 0) throw new RangeError("seconds");
  if (s === 0) return "0s";
  const out = [];
  for (const [u, v] of Object.entries(U)) { const n = Math.floor(s / v); if (n) out.push(n + u); s -= n * v; }
  return out.join(" ");
}
