export function wrap(texto, largura) {
  if (typeof texto !== "string") throw new TypeError("texto");
  if (!Number.isInteger(largura) || largura < 1) throw new RangeError("largura");
  const out = [];
  for (const par of texto.split(/\n[ \t]*\n(?:[ \t]*\n)*/)) {
    const words = par.split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const lines = []; let cur = "";
    for (let w of words) {
      while (w.length > largura) {
        if (cur) { lines.push(cur); cur = ""; }
        lines.push(w.slice(0, largura)); w = w.slice(largura);
        if (w.length <= largura) break;
      }
      if (!cur) cur = w;
      else if (cur.length + 1 + w.length <= largura) cur += " " + w;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    out.push(lines.join("\n"));
  }
  return out.join("\n\n");
}
