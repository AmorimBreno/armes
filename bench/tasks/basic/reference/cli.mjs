import { slugify, wordFrequency, wrapText, convertCase, parseDuration, formatDuration } from "./textkit.mjs";
import { readFileSync } from "node:fs";
const fail = (m) => { console.error(m); process.exit(2); };
const a = process.argv.slice(2);
const opt = (n) => { const i = a.indexOf(n); if (i < 0) return undefined; const v = a[i + 1]; if (v === undefined) fail("falta valor de " + n); a.splice(i, 2); return v; };
try {
  const cmd = a.shift();
  if (cmd === "slugify") { const sep = opt("--sep"), max = opt("--max"); if (!a[0]) fail("falta texto"); console.log(slugify(a[0], { ...(sep != null && { separator: sep }), ...(max != null && { maxLength: +max }) })); }
  else if (cmd === "freq") { const top = opt("--top"), stop = opt("--stop"); for (const [w, c] of wordFrequency(readFileSync(0, "utf8"), { ...(top != null && { top: +top }), stopwords: stop ? stop.split(",") : [] })) console.log(`${w}\t${c}`); }
  else if (cmd === "wrap") { if (!a[0]) fail("falta largura"); console.log(wrapText(readFileSync(0, "utf8").replace(/\n$/, ""), +a[0])); }
  else if (cmd === "case") { if (a.length < 2) fail("uso: case <estilo> <texto>"); console.log(convertCase(a[1], a[0])); }
  else if (cmd === "duration") { const f = opt("--format"); if (f != null) console.log(formatDuration(+f)); else { if (!a[0]) fail("falta texto"); console.log(parseDuration(a[0])); } }
  else fail("comando desconhecido: " + cmd);
} catch (e) { fail(e.message); }
