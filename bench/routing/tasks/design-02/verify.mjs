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

if (!hasViewport(html)) fail("sem meta viewport");
for (const n of ["header", "main", "footer"]) if (tags(html, n).length !== 1) fail("esperava exatamente 1 <" + n + ">");
const hs = allTags(html).filter((t) => /^h[1-6]$/.test(t.name)).map((t) => +t.name[1]);
if (hs.filter((x) => x === 1).length !== 1) fail("precisa de exatamente um h1");
if (hs[0] !== 1) fail("primeiro heading deve ser h1");
for (let i = 1; i < hs.length; i++) if (hs[i] > hs[i - 1] + 1) fail("heading pula nível: h" + hs[i - 1] + " -> h" + hs[i]);
const imgs = tags(html, "img");
if (imgs.length < 3) fail("imagens removidas");
for (const i of imgs) if (!("alt" in i.attrs)) fail("img sem alt: " + i.attrs.src);
if (!imgs.some((i) => (i.attrs.alt || "").trim().length >= 5)) fail("nenhum alt descritivo");
for (const p of ["kettle", "pan", "whisk"]) { const im = imgs.find((i) => (i.attrs.src || "").includes(p)); if (!im || (im.attrs.alt || "").trim().length < 5) fail("foto de produto sem alt descritivo: " + p); }
const aTexts = inner(html, "a");
if (aTexts.length < 5) fail("links removidos");
for (const t of aTexts) if (t.replace(/\s+/g, " ").length < 4 || /^(click here|here|read more|more|link)$/i.test(t)) fail("texto de link vago: " + t);
const rv = rootVars(css).light;
need(rv, "color-text", "color-bg", 4.5, "texto/fundo");
need(rv, "color-link", "color-bg", 4.5, "link/fundo");
noHexOutsideRoot(css);
if ((css.match(/var\(--/g) || []).length < 4) fail("tokens pouco usados");
if (!/@media[^{]*max-width[^{]*\{[^]*?grid-template-columns\s*:\s*(1fr|minmax\([^)]*\)|none)\s*;/.test(css)) fail("grid não colapsa em coluna única na media query");
