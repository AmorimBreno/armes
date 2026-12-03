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
if (!hasViewport(html)) fail("sem meta viewport");
const tg = allTags(html);
const bodyIdx = tg.findIndex((t) => t.name === "body");
const firstEl = tg[bodyIdx + 1];
if (!firstEl || firstEl.name !== "a" || !/^#.+/.test(firstEl.attrs.href || "")) fail("primeiro elemento do body deve ser o skip link");
const target = tg.find((t) => t.attrs.id === firstEl.attrs.href.slice(1));
if (!target || target.name !== "main") fail("skip link não aponta para o <main>");
if (!tags(html, "nav").some((n) => n.attrs["aria-label"] || n.attrs["aria-labelledby"])) fail("nav sem aria-label");
const secs = tags(html, "section").filter((s) => s.attrs["aria-labelledby"] && tg.some((t) => t.attrs.id === s.attrs["aria-labelledby"]));
if (secs.length < 3) fail("esperava >= 3 sections com aria-labelledby válido");
if (tags(html, "table").length < 1 || !/<caption[^>]*>[^<]+/i.test(html)) fail("tabela sem caption");
if (tags(html, "th").filter((t) => t.attrs.scope === "col").length < 3) fail("esperava >= 3 th scope=col");
if (!/color-scheme\s*:\s*light\s+dark/.test(css)) fail("sem color-scheme: light dark");
const { light, dark } = rootVars(css);
if (!dark) fail("sem tema escuro em @media (prefers-color-scheme: dark) { :root {...} }");
for (const k of ["color-bg", "color-surface", "color-text", "color-muted", "color-accent"]) if (!light[k]) fail("falta --" + k);
if (!dark["color-bg"] || dark["color-bg"] === light["color-bg"]) fail("tema escuro não redefine --color-bg");
const dm = { ...light, ...dark };
for (const [name, v] of [["claro", light], ["escuro", dm]]) {
  need(v, "color-text", "color-bg", 4.5, name + " text/bg");
  need(v, "color-text", "color-surface", 4.5, name + " text/surface");
  need(v, "color-muted", "color-surface", 4.5, name + " muted/surface");
  need(v, "color-accent", "color-surface", 4.5, name + " accent/surface");
}
noHexOutsideRoot(css);
const mins = new Set([...css.matchAll(/@media[^{]*min-width\s*:\s*([\d.]+)(?:px|r?em)/g)].map((m) => m[1]));
if (mins.size < 2) fail("precisa de >= 2 media queries min-width distintas");
if (!/display\s*:\s*grid/.test(css)) fail("sem display:grid");
if (!/:focus-visible/.test(css)) fail("sem :focus-visible");
