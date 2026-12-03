import { readFileSync, existsSync } from "node:fs";
const fail = (m) => { console.log(m); process.exit(1); };
const rd = (f) => existsSync(f) ? readFileSync(f, "utf8") : fail("falta " + f);
const lum = (h) => { h = String(h).trim().replace("#", ""); if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h)) return null; if (h.length === 3) h = [...h].map((c) => c + c).join(""); const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); if (x === null || y === null) return 0; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const parseVars = (body) => { const m = {}; for (const x of body.matchAll(/--([\w-]+)\s*:\s*([^;}]+)/g)) m[x[1]] = x[2].trim(); return m; };
const DARK_RE = /@media[^{]*prefers-color-scheme\s*:\s*dark[^{]*\{\s*(?::root|html)[^{]*\{([^}]*)\}\s*\}/;
const rootVars = (css) => {
  const dark = css.match(DARK_RE);
  const stripped = css.replace(new RegExp(DARK_RE.source, "g"), "");
  const light = stripped.match(/:root\s*\{([^}]*)\}/);
  return { light: light ? parseVars(light[1]) : {}, dark: dark ? parseVars(dark[1]) : null };
};
const need = (vars, fg, bg, min, label) => { if (!vars[fg] || !vars[bg]) fail("token ausente: --" + fg + " / --" + bg); const r = ratio(vars[fg], vars[bg]); if (r < min) fail("contraste insuficiente (" + label + "): " + r.toFixed(2) + " < " + min); };
const noHexOutsideRoot = (css) => { const s = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(new RegExp(DARK_RE.source, "g"), "").replace(/:root\s*\{[^}]*\}/g, ""); if (/#[0-9a-fA-F]{3,8}\b/.test(s)) fail("cor hex fora de :root (use var(--...))"); };
const parseAttrs = (s) => { const a = {}; for (const m of s.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) a[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? ""; return a; };
const allTags = (html) => [...html.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)].map((m) => ({ name: m[1].toLowerCase(), attrs: parseAttrs(m[2]), index: m.index, end: m.index + m[0].length }));
const tags = (html, name) => allTags(html).filter((t) => t.name === name);
const inner = (html, name) => [...html.matchAll(new RegExp("<" + name + "\\b[^>]*>([\\s\\S]*?)</" + name + ">", "gi"))].map((m) => m[1].replace(/<[^>]*>/g, "").trim());
const hasViewport = (html) => tags(html, "meta").some((t) => t.attrs.name === "viewport" && /width\s*=\s*device-width/.test(t.attrs.content || ""));

const html = rd("index.html");
const css = rd("styles.css");

if (!/<html[^>]*\blang\s*=\s*["']?pt(-br)?\b/i.test(html)) fail("html sem lang pt-BR");
if (!hasViewport(html)) fail("sem meta viewport width=device-width");
const labels = tags(html, "label").map((t) => t.attrs.for).filter(Boolean);
const fields = allTags(html).filter((t) => ["input", "select", "textarea"].includes(t.name) && !["hidden", "submit", "button"].includes((t.attrs.type || "").toLowerCase()));
if (fields.length < 3) fail("esperava >= 3 campos");
for (const f of fields) {
  const ok = (f.attrs.id && labels.includes(f.attrs.id)) || f.attrs["aria-label"] || f.attrs["aria-labelledby"];
  if (!ok) fail("campo sem label: " + (f.attrs.name || f.name));
}
if (!fields.some((f) => (f.attrs.type || "").toLowerCase() === "email")) fail("campo de e-mail deveria ser type=email");
const btns = tags(html, "button");
if (!btns.length) fail("sem botão");
const btnTexts = inner(html, "button");
if (!btns.some((b) => (b.attrs.type || "").toLowerCase() === "submit")) fail("botão sem type=submit");
if (!btnTexts.some((t) => /[a-zà-ú]{3,}/i.test(t))) fail("botão sem texto visível");
const rv = rootVars(css).light;
need(rv, "color-text", "color-bg", 4.5, "texto/fundo");
need(rv, "color-on-primary", "color-primary", 4.5, "botão");
noHexOutsideRoot(css);
if (!/background(-color)?\s*:\s*var\(--color-primary\)/.test(css) || !/color\s*:\s*var\(--color-text\)/.test(css)) fail("tokens não usados nos estilos");
if (!/@media[^{]*max-width\s*:\s*(5\d\d|6[0-4]\d|600)px[^{]*\{[^]*?width\s*:\s*100%/.test(css)) fail("sem media query <=600px com width:100%");
