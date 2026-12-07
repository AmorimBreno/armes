// Comparação A/B: o ARTEFATO ORIGINAL (design/catalogo exatamente como foi publicado no commit 16712fa, servido pela
// internet de fontes e renderizado no Edge) contra o app Electron atual. Tira a mesma captura nos dois e calcula
// a diferença de pixels. Diferença pequena e espalhada (serrilhado de fonte) é normal; mancha grande = mudança visual.
// Correção de defeito que muda o visual é permitida, mas precisa ser explicável: abra a imagem de diferença e conte.
//   node tools/ab.mjs                      rotas padrão, tema claro e escuro, 1920x1080
//   node tools/ab.mjs --size=2560x1440
//   node tools/ab.mjs home chat            só as rotas cujo nome contém "home" ou "chat"
// Saída: desktop/.scratch/ab/<rota>-<tema>-{ref,app,diff}.png e uma tabela com a % de pixels diferentes.
import { spawnSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import puppeteer from "puppeteer-core";
import { DESKTOP, launch, sleep } from "./harness.mjs";

const ORIGINAL_COMMIT = "16712fa";
const EDGE = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"].find(existsSync);
const OUT = join(DESKTOP, ".scratch", "ab");
const REF = join(DESKTOP, ".scratch", "reference");
const ROOT = join(REF, "design", "catalogo");

export const ROUTES = [
  ["home", "components/app/app.html#/"],
  ["novo", "components/app/app.html#/new"],
  ["config", "components/app/app.html#/settings"],
  ["chat-loja", "components/app/app.html#/p/loja/chat"],
  ["board-loja", "components/app/app.html#/p/loja/board"],
  ["chat-estufa", "components/app/app.html#/p/estufa/chat"],
  ["chat-diario", "components/app/app.html#/p/diario/chat"],
  ["board-estufa", "components/app/app.html#/p/estufa/board"],
  ["rota-invalida", "components/app/app.html#/xyz"],
];

function ensureReference() {
  if (existsSync(join(ROOT, "index.html"))) return;
  mkdirSync(REF, { recursive: true });
  const repo = join(DESKTOP, "..");
  const ar = spawnSync("git", ["-C", repo, "archive", "--format=tar", "-o", join(REF, "ref.tar"), ORIGINAL_COMMIT, "design/catalogo"], { stdio: "inherit" });
  if (ar.status !== 0) throw new Error("git archive falhou (o commit " + ORIGINAL_COMMIT + " existe neste repositório?)");
  const tar = spawnSync("tar", ["-xf", join(REF, "ref.tar"), "-C", REF], { stdio: "inherit" });
  if (tar.status !== 0) throw new Error("tar falhou");
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2" };
function serveReference() {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0].split("#")[0]); if (p.endsWith("/")) p += "index.html";
    const f = normalize(join(ROOT, p));
    if (!f.startsWith(ROOT + sep) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": MIME[extname(f)] || "application/octet-stream", "Cache-Control": "no-store" });
    createReadStream(f).pipe(res);
  });
  return new Promise((r) => srv.listen(0, "127.0.0.1", () => r({ srv, port: srv.address().port })));
}

function diff(a, b, file) {
  const A = PNG.sync.read(readFileSync(a)), B = PNG.sync.read(readFileSync(b));
  const w = Math.min(A.width, B.width), h = Math.min(A.height, B.height);
  const crop = (img) => { const o = new PNG({ width: w, height: h }); PNG.bitblt(img, o, 0, 0, w, h, 0, 0); return o; };
  const ca = crop(A), cb = crop(B), d = new PNG({ width: w, height: h });
  const n = pixelmatch(ca.data, cb.data, d.data, w, h, { threshold: 0.12, includeAA: false });
  writeFileSync(file, PNG.sync.write(d));
  return { pct: Math.round((10000 * n) / (w * h)) / 100, sizeMismatch: A.width !== B.width || A.height !== B.height };
}

const argv = process.argv.slice(2);
const only = argv.filter((a) => !a.startsWith("--"));
const size = ((argv.find((a) => a.startsWith("--size=")) || "--size=1920x1080").slice(7)).split("x").map(Number);
const themes = argv.includes("--dark") ? ["dark"] : argv.includes("--light") ? ["light"] : ["light", "dark"];
if (!EDGE) { console.error("Não achei o Edge/Chrome para renderizar o artefato original."); process.exit(1); }
ensureReference(); mkdirSync(OUT, { recursive: true });

const { srv, port } = await serveReference();
const edge = await puppeteer.launch({ executablePath: EDGE, headless: true, defaultViewport: { width: size[0], height: size[1], deviceScaleFactor: 1 }, args: ["--force-device-scale-factor=1", "--hide-scrollbars=false"] });
const rows = [];
try {
  for (const theme of themes) {
    const app = await launch({ size, theme, label: "ab-" + theme });
    const ref = await edge.newPage();
    // A janela do Electron é limitada à tela e a área da página pode ser menor que o tamanho pedido (ex.: 1904x1041 num monitor 1920x1080).
    // O Edge precisa ter exatamente a mesma área, senão todo o diff é efeito do tamanho.
    const inner = await app.page.evaluate(() => [innerWidth, innerHeight]);
    await ref.setViewport({ width: inner[0], height: inner[1], deviceScaleFactor: 1 });
    await ref.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
    try {
      for (const [name, route] of ROUTES) {
        if (only.length && !only.some((o) => name.includes(o))) continue;
        const base = join(OUT, `${name}-${theme}`);
        // artefato original
        await ref.goto(`http://127.0.0.1:${port}/${route.split("#")[0]}`, { waitUntil: "load" });
        await ref.evaluate((t) => { localStorage.setItem("armes-theme", t); document.documentElement.dataset.theme = t; }, theme);
        if (route.includes("#")) await ref.evaluate((h) => { location.hash = h; }, "#" + route.split("#")[1]);
        await ref.evaluate(() => document.fonts.ready); await sleep(1400);
        await ref.mouse.move(2, 2); await sleep(150);
        await ref.screenshot({ path: base + "-ref.png" });
        // app atual
        const [path, hash] = route.split("#");
        await app.page.goto(`armes://app/${path}`, { waitUntil: "load" });
        await app.page.evaluate((t) => { localStorage.setItem("armes-theme", t); document.documentElement.dataset.theme = t; }, theme);
        if (hash) await app.page.evaluate((h) => { location.hash = h; }, "#" + hash);
        await app.page.evaluate(() => document.fonts.ready); await sleep(1400);
        await app.page.mouse.move(2, 2); await sleep(150);
        await app.page.screenshot({ path: base + "-app.png" });
        const d = diff(base + "-ref.png", base + "-app.png", base + "-diff.png");
        rows.push({ rota: name, tema: theme, diffPct: d.pct, tamanhoDiferente: d.sizeMismatch });
      }
    } finally { await ref.close(); await app.close(); }
  }
} finally { await edge.close(); srv.close(); }

console.log("\nrota".padEnd(16) + "tema".padEnd(8) + "% pixels diferentes");
for (const r of rows) console.log(r.rota.padEnd(16) + r.tema.padEnd(8) + String(r.diffPct).padStart(7) + (r.diffPct > 1 ? "   <-- olhe a imagem de diferença" : "") + (r.tamanhoDiferente ? "   (tamanho da página mudou)" : ""));
console.log("\nImagens em " + OUT + " (…-ref.png = artefato original, …-app.png = app, …-diff.png = diferença em rosa)");
