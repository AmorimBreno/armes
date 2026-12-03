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

const js = rd("script.js");
const tg = allTags(html);
const lists = tg.filter((t) => t.attrs.role === "tablist");
if (lists.length !== 1) fail("esperava um role=tablist");
if (!lists[0].attrs["aria-label"] && !lists[0].attrs["aria-labelledby"]) fail("tablist sem nome acessível");
const tabs = tg.filter((t) => t.attrs.role === "tab");
const panels = tg.filter((t) => t.attrs.role === "tabpanel");
if (tabs.length !== 3 || panels.length !== 3) fail("esperava 3 abas e 3 painéis");
const names = inner(html, "button").join("|");
for (const n of ["Resumo", "Detalhes", "Histórico"]) if (!names.includes(n)) fail("falta aba " + n);
let sel = 0;
for (const t of tabs) {
  const a = t.attrs;
  if (!a.id || !a["aria-controls"]) fail("aba sem id/aria-controls");
  if (!["true", "false"].includes(a["aria-selected"])) fail("aba sem aria-selected");
  const p = panels.find((x) => x.attrs.id === a["aria-controls"]);
  if (!p) fail("aria-controls sem painel: " + a["aria-controls"]);
  if (p.attrs["aria-labelledby"] !== a.id) fail("painel sem aria-labelledby correto");
  if (a["aria-selected"] === "true") { sel++; if (a.tabindex !== "0") fail("aba ativa precisa de tabindex=0"); if ("hidden" in p.attrs) fail("painel ativo está hidden"); }
  else { if (a.tabindex !== "-1") fail("aba inativa precisa de tabindex=-1"); if (!("hidden" in p.attrs)) fail("painel inativo sem hidden"); }
}
if (sel !== 1) fail("exatamente uma aba selecionada");
for (const k of ["keydown", "ArrowRight", "ArrowLeft", "Home", "End", "aria-selected"]) if (!js.includes(k)) fail("script.js sem " + k);
if (!/focus\s*\(/.test(js)) fail("script.js não move o foco");
if (!/(hidden|aria-selected)/.test(js) || !/(tabIndex|tabindex)/.test(js)) fail("script.js não atualiza hidden/tabindex");
if (!/:focus-visible/.test(css)) fail("sem :focus-visible");
if (!/@media[^{]*prefers-reduced-motion/.test(css)) fail("sem prefers-reduced-motion");
if (!/var\(--color-focus\)/.test(css)) fail("foco não usa --color-focus");
const rv = rootVars(css).light;
need(rv, "color-text", "color-bg", 4.5, "texto/fundo");
need(rv, "color-tab-active-text", "color-tab-active-bg", 4.5, "aba ativa");
need(rv, "color-focus", "color-bg", 3, "anel de foco");
noHexOutsideRoot(css);
