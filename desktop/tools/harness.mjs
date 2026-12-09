// Armes · ferramenta de teste do app de desktop.
// Abre o Electron de verdade (janela real, GPU real), conecta por CDP (puppeteer-core) e dá ao teste:
//   page (puppeteer), shot(), measure() (RAM + CPU + quadros), audit() (textos sobrepostos/cortados), logs.
// Cada execução usa pasta de dados própria e porta de depuração livre: várias podem rodar ao mesmo tempo.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";

const here = dirname(fileURLToPath(import.meta.url));
export const DESKTOP = resolve(here, "..");
export const SHOTS = join(DESKTOP, ".scratch", "shots");
const require = createRequire(import.meta.url);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); s.on("error", rej); });

/** Sampler de quadros injetado em toda página. O laço de rAF só roda entre reset() e report(), para não falsear a CPU em repouso. */
const SAMPLER = `(() => {
  if (window.__jank) return;
  const J = { on: false, t: [], long: [], loaf: [], last: 0, start: 0 }; let gen = 0;
  const tick = (g) => function f(ts) { if (!J.on || g !== gen) return; if (J.last) J.t.push(ts - J.last); J.last = ts; requestAnimationFrame(f); };
  try { new PerformanceObserver((l) => { if (J.on) for (const e of l.getEntries()) J.long.push(e.duration); }).observe({ entryTypes: ["longtask"] }); } catch (e) {}
  try { new PerformanceObserver((l) => { if (J.on) for (const e of l.getEntries()) J.loaf.push([e.duration, e.blockingDuration]); }).observe({ type: "long-animation-frame", buffered: false }); } catch (e) {}
  J.reset = () => { gen++; J.t = []; J.long = []; J.loaf = []; J.last = 0; J.start = performance.now(); J.on = true; requestAnimationFrame(tick(gen)); };
  J.report = () => {
    J.on = false; const t = J.t.slice().sort((a, b) => a - b), n = t.length, sum = t.reduce((a, b) => a + b, 0);
    const q = (p) => (n ? t[Math.min(n - 1, Math.floor(p * n))] : 0), med = q(0.5) || 16.7;
    let dropped = 0; for (const x of J.t) if (x > med * 1.5) dropped += Math.round(x / med) - 1;
    const r = (x) => Math.round(x * 10) / 10;
    return { frames: n, seconds: r((performance.now() - J.start) / 1000), fps: r(n ? (1000 * n) / sum : 0), medMs: r(med), p95Ms: r(q(0.95)), p99Ms: r(q(0.99)), maxMs: r(t[n - 1] || 0),
      dropped, dropPct: r(n ? (100 * dropped) / (n + dropped) : 0), slow2x: J.t.filter((x) => x > med * 2).length, over50ms: J.t.filter((x) => x > 50).length, over100ms: J.t.filter((x) => x > 100).length,
      longTasks: J.long.length, longTaskMs: r(J.long.reduce((a, b) => a + b, 0)), loaf: J.loaf.length, loafBlockMs: r(J.loaf.reduce((a, b) => a + b[1], 0)),
      heapMB: r(performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0) };
  };
  window.__jank = J;
})();`;

/** Roda no navegador: acha textos que se sobrepõem ou ficam cortados. Devolve a lista de suspeitos. */
const AUDIT = `(() => {
  // Recorta cada retângulo de texto pelos ancestrais com overflow: o que rola para fora de uma lista/aba não está visível e não conta.
  const clipOf = (el, r) => { let x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflowX !== "visible" || cs.overflowY !== "visible") { const b = e.getBoundingClientRect(); if (cs.overflowX !== "visible") { x0 = Math.max(x0, b.left); x1 = Math.min(x1, b.right); } if (cs.overflowY !== "visible") { y0 = Math.max(y0, b.top); y1 = Math.min(y1, b.bottom); } } } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
  const path = (el) => { const p = []; for (let e = el; e && e.nodeType === 1 && p.length < 4; e = e.parentElement) p.push(e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\\s+/)[0] : "")); return p.join("<"); };
  const hidden = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05 || e.hidden || e.inert) return true; } return false; };
  const items = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode()); ) {
    const txt = n.nodeValue.trim(); if (!txt) continue; const el = n.parentElement; if (!el || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName) || hidden(el)) continue;
    if (el.closest(".hz-sr, [aria-hidden='true'], svg")) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    for (const r of rg.getClientRects()) { if (r.width < 2 || r.height < 2) continue; if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue; const c = clipOf(el, r); if (c.w < 2 || c.h < 2) continue; items.push({ el, txt: txt.slice(0, 40), x: c.x, y: c.y, w: c.w, h: c.h }); }
  }
  const out = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j]; if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    // camadas opacas que cobrem o que está embaixo (painel do chat global; aba Resumo fixa): o texto coberto não está visível, não conta como sobreposição
    const cobre = (e) => !!e.closest("[aria-labelledby=gp-t], .cv-tab[data-wrap=summary]"); if (cobre(a.el) !== cobre(b.el)) continue;
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > 3 && oy > 3 && ox * oy > 0.25 * Math.min(a.w * a.h, b.w * b.h)) out.push({ kind: "sobreposto", a: a.txt + " @" + path(a.el), b: b.txt + " @" + path(b.el), px: Math.round(ox) + "x" + Math.round(oy) });
  }
  const seen = new Set(); const clipped = [];
  for (const it of items) { const el = it.el; if (seen.has(el)) continue; seen.add(el); const cs = getComputedStyle(el);
    if (cs.overflow !== "visible" && cs.textOverflow !== "ellipsis" && !/auto|scroll/.test(cs.overflow) && (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0)) clipped.push({ kind: "cortado", txt: it.txt, el: path(el), scrollW: el.scrollWidth, clientW: el.clientWidth }); }
  const off = items.filter((it) => it.x + it.w > innerWidth + 2 || it.y + it.h > innerHeight + 2 || it.x < -2).slice(0, 10).map((it) => ({ kind: "fora-da-tela", txt: it.txt, el: path(it.el) }));
  return { overlaps: out.slice(0, 40), clipped: clipped.slice(0, 20), offscreen: off, textCount: items.length };
})()`;

/** id do projeto "Armes" que o importador (tools/seed-armes/importar.ts) grava no perfil de teste */
export const ARMES_ID = "p-armes";
const ROOT = resolve(DESKTOP, "..");
/** Roda o importador do Armes contra <userData>/armes.db (idempotente). Usa o tsx da raiz, como o núcleo em desenvolvimento. */
export function seedArmes(userData) {
  const loader = join(ROOT, "node_modules", "tsx", "dist", "loader.mjs");
  const script = join(ROOT, "tools", "seed-armes", "importar.ts");
  const r = spawnSync(process.execPath, ["--no-warnings", "--import", pathToFileURL(loader).href, script, "--db", join(userData, "armes.db"), "--json"], { cwd: ROOT, encoding: "utf8", env: { ...process.env, ARMES_MODE: "demo" } });
  if (r.status !== 0) throw new Error("O importador do Armes falhou no perfil de teste:\n" + (r.stderr || r.stdout || "").slice(-2000));
  const line = String(r.stdout).trim().split(/\r?\n/).pop();
  return JSON.parse(line);
}

export async function launch(opts = {}) {
  const { size = [1920, 1080], route = "components/app/app.html#/", theme, dsf = 1, label = "run", visible = true, extraArgs = [] } = opts;
  const port = await freePort();
  // opts.userData = pasta de dados fixa (para fechar o app e abrir de novo com os mesmos dados; não é apagada no close()). Sem ela, pasta nova a cada execução.
  const ownData = !opts.userData;
  const userData = opts.userData ? resolve(opts.userData) : mkdtempSync(join(tmpdir(), "armes-test-"));
  mkdirSync(userData, { recursive: true });
  // O app não tem projetos de exemplo: o perfil de teste recebe o projeto "Armes" pelo importador opcional (id ARMES_ID). opts.seed === false pula.
  if (opts.seed !== false) seedArmes(userData);
  const exe = opts.exe || process.env.ARMES_EXE; // ARMES_EXE aponta para o Armes.exe empacotado: testa o executável de verdade
  const electron = exe || require("electron"); // caminho do binário
  const env = { ...process.env, ARMES_TEST: "1", ARMES_USER_DATA: userData, ARMES_WINDOW_SIZE: `${size[0]}x${size[1]}`, ARMES_ROUTE: route, ARMES_DSF: String(dsf) };
  // Teste nunca gasta API: o núcleo roda em modo demonstração e não herda chave nenhuma do ambiente.
  env.ARMES_MODE = "demo";
  for (const k of ["OPENROUTER_API_KEY", "ARMES_OPENROUTER_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"]) delete env[k];
  // opts.offscreen (ou ARMES_OFFSCREEN=1 no ambiente): renderiza fora da tela, sem janela de verdade. Para testes de lógica/layout quando outro programa (um jogo em tela cheia) minimiza as janelas;
  // NÃO serve para medir desempenho (sem GPU/composição reais).
  if (opts.offscreen) env.ARMES_OFFSCREEN = "1";
  delete env.ELECTRON_RUN_AS_NODE;
  const proc = spawn(electron, [...(exe ? [] : [DESKTOP]), `--remote-debugging-port=${port}`, ...extraArgs], { cwd: DESKTOP, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: !visible });
  const mainLog = [];
  const grab = (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => mainLog.push(l));
  proc.stdout.on("data", grab); proc.stderr.on("data", grab);
  let exited = false; proc.on("exit", () => { exited = true; });

  let browser;
  for (let i = 0; i < 80 && !exited; i++) {
    try { browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null }); break; } catch { await sleep(250); }
  }
  if (!browser) { kill(proc); throw new Error("Não consegui conectar ao Electron.\n" + mainLog.slice(-20).join("\n")); }
  let page;
  for (let i = 0; i < 60 && !page; i++) { page = (await browser.pages()).find((p) => p.url().startsWith("armes://")); if (!page) await sleep(200); }
  if (!page) { kill(proc); throw new Error("A janela do app não abriu."); }
  // A janela de teste abre com showInactive(). De vez em quando o Windows a deixa "hidden" (nenhum quadro, rAF parado) e settle() nunca volta.
  // Espera ficar visível; se não ficar, fecha e abre de novo (até 3 vezes).
  let vis = env.ARMES_OFFSCREEN === "1" ? "visible" : "";
  for (let i = 0; i < 40 && vis !== "visible"; i++) { vis = await page.evaluate(() => document.visibilityState).catch(() => ""); if (vis === "visible") break; await sleep(150); }
  if (vis !== "visible") {
    try { await browser.disconnect(); } catch {}
    kill(proc); await sleep(600);
    if (ownData) try { rmSync(userData, { recursive: true, force: true }); } catch {}
    const tries = (opts._tries || 0) + 1;
    if (tries >= 3) throw new Error(`A janela do app não ficou visível (visibilityState=${vis || "?"}) em 3 tentativas.`);
    console.warn(`[harness] AVISO: a janela abriu escondida; abrindo de novo (${tries}/3).`);
    return launch({ ...opts, _tries: tries });
  }

  const errors = [], warnings = [], failed = [];
  page.on("console", (m) => { const t = m.type(); if (t === "error") errors.push(m.text()); else if (t === "warning") warnings.push(m.text()); });
  page.on("pageerror", (e) => errors.push("EXCEÇÃO: " + (e.stack || e.message)));
  page.on("requestfailed", (r) => failed.push(r.url() + " " + (r.failure() || {}).errorText));
  page.on("response", (r) => { if (r.status() >= 400) failed.push(r.status() + " " + r.url()); });
  await page.evaluateOnNewDocument(SAMPLER);
  await page.evaluate(SAMPLER); // a página atual já carregou
  if (theme) { await page.evaluate((t) => { localStorage.setItem("armes-theme", t); document.documentElement.dataset.theme = t; }, theme); await sleep(150); }

  const gpuStatus = await page.evaluate(() => window.__armes.gpu()).catch(() => ({}));
  const gpuOk = gpuStatus.gpu_compositing === "enabled";
  if (!gpuOk) console.warn("[harness] AVISO: GPU desativada (" + gpuStatus.gpu_compositing + "): quadros e CPU medidos assim não valem. Rode pelo PowerShell, não pelo Bash.");
  const shotDir = join(SHOTS, label); mkdirSync(shotDir, { recursive: true });
  let shotN = 0;
  const cdp = await page.createCDPSession();
  const cores = Number(require("node:os").cpus().length);

  const api = {
    gpuOk, gpuStatus, page, browser, proc, errors, warnings, failed, mainLog, cdp, cores, userData, shotDir,
    /** Captura a janela inteira. Devolve o caminho do PNG (abra com a ferramenta Read para ver). */
    async shot(name, o = {}) {
      const file = join(shotDir, `${String(++shotN).padStart(2, "0")}-${name.replace(/[^\w.-]+/g, "_")}.png`);
      // janela minimizada (por exemplo, por um jogo em tela cheia): a captura nunca volta; em vez de travar o teste, avisa
      const done = page.screenshot({ path: file, ...o }).then(() => file); done.catch(() => {});
      return Promise.race([done, sleep(10000).then(() => "(sem captura: a janela está minimizada ou escondida)")]);
    },
    /** Espera as animações CSS/WAAPI acabarem e a tela ficar parada por `quiet` ms (estima por mudança no DOM + rAF). */
    async settle(quiet = 250, max = 4000) {
      await page.evaluate((quiet, max) => new Promise((res) => {
        let last = performance.now(); const t0 = last;
        const mo = new MutationObserver(() => { last = performance.now(); });
        mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
        (function loop() {
          const now = performance.now();
          const busy = document.getAnimations().some((a) => a.playState === "running" && a.effect && a.effect.getComputedTiming().iterations !== Infinity);
          if (busy) last = now;
          if (now - last >= quiet || now - t0 > max) { mo.disconnect(); res(); } else requestAnimationFrame(loop);
        })();
        setTimeout(() => { mo.disconnect(); res(); }, max + 1500);   // rede de segurança: com a janela escondida o rAF para e o laço acima nunca terminaria
      }), quiet, max);
    },
    /** Câmera lenta para animações CSS/WAAPI (transições, keyframes): rate 0.1 = 10x mais devagar. Não afeta molas em JS (rAF). rate 1 volta ao normal. */
    async slowmo(rate) { await cdp.send("Animation.enable"); await cdp.send("Animation.setPlaybackRate", { playbackRate: rate }); },
    /** Tira `n` capturas seguidas (uma a cada ~`gap` ms) para ver o meio de uma animação. Use junto com slowmo(). Devolve os caminhos. */
    async filmstrip(name, n = 6, gap = 60, o = {}) {
      const files = [];
      for (let i = 0; i < n; i++) { files.push(await api.shot(`${name}-f${i}`, o)); if (gap) await sleep(gap); }
      return files;
    },
    async metrics() { return page.evaluate(() => window.__armes.metrics()); },
    async gpu() { return page.evaluate(() => window.__armes.gpu()); },
    async audit() { return page.evaluate(AUDIT); },
    /** Mede RAM, CPU e quadros durante `fn`. Chame com a ação a medir (mouse, teclado, rotas...). */
    async measure(name, fn) {
      await api.metrics(); // zera o contador de CPU
      await page.evaluate(() => window.__jank.reset());
      const t0 = Date.now();
      let thrown = null;
      try { await fn(api); } catch (e) { thrown = e; }
      const frames = await page.evaluate(() => window.__jank.report());
      const ms = Date.now() - t0;
      const m = await api.metrics();
      const sum = (f) => Math.round(m.filter(f).reduce((a, p) => a + p.ws, 0) / 1024);
      const cpu = (f) => Math.round(m.filter(f).reduce((a, p) => a + p.cpu, 0) * 10) / 10;
      const res = { name, ms, frames, ramMB: { total: sum(() => true), renderer: sum((p) => p.type === "Tab"), gpu: sum((p) => p.type === "GPU"), main: sum((p) => p.type === "Browser") }, cpuPct: { total: cpu(() => true), renderer: cpu((p) => p.type === "Tab"), gpu: cpu((p) => p.type === "GPU"), main: cpu((p) => p.type === "Browser") }, cores };
      if (thrown) res.error = String(thrown.stack || thrown);
      return res;
    },
    /** CPU e RAM em repouso: não roda nenhum laço de rAF do sampler. */
    async idle(seconds = 5) {
      await api.metrics(); await sleep(seconds * 1000); const m = await api.metrics();
      const mb = (f) => Math.round(m.filter(f).reduce((a, p) => a + p.ws, 0) / 1024);
      const cpu = (f) => Math.round(m.filter(f).reduce((a, p) => a + p.cpu, 0) * 10) / 10;
      return { seconds, ramMB: mb(() => true), rendererMB: mb((p) => p.type === "Tab"), cpuPct: cpu(() => true), rendererCpuPct: cpu((p) => p.type === "Tab"), gpuCpuPct: cpu((p) => p.type === "GPU") };
    },
    /** Força o coletor de lixo e devolve o heap JS usado (MB). Para achar vazamento: compare antes e depois de repetir uma ação. */
    async heapMB() {
      try { await cdp.send("HeapProfiler.collectGarbage"); } catch {}
      return Math.round((await page.evaluate(() => performance.memory.usedJSHeapSize)) / 1048576 * 10) / 10;
    },
    async nodeCount() { return page.evaluate(() => document.getElementsByTagName("*").length); },
    /** Relê erros acumulados e zera a lista. */
    takeErrors() { const e = errors.splice(0); return e; },
    async go(hash) { await page.evaluate((h) => { location.hash = h; }, hash); await sleep(60); await api.settle(); },
    async close() {
      try { await browser.disconnect(); } catch {}
      kill(proc);
      await sleep(400);
      if (ownData) try { rmSync(userData, { recursive: true, force: true }); } catch {}
    },
    /** Fecha como a pessoa fecha (Alt+F4 / botão X): pede à janela que feche (WM_CLOSE) e espera o app sair sozinho; só força se travar.
        Devolve true se saiu sozinho. Serve para testar o que o app faz ao fechar (descarregar o que estava pendente). */
    async closeGraceful(timeoutMs = 8000) {
      try { await browser.disconnect(); } catch {}
      try { spawnSync("taskkill", ["/PID", String(proc.pid)], { stdio: "ignore" }); } catch {}
      const t0 = Date.now(); while (!exited && Date.now() - t0 < timeoutMs) await sleep(100);
      const ok = exited; if (!exited) kill(proc);
      await sleep(400);
      if (ownData) try { rmSync(userData, { recursive: true, force: true }); } catch {}
      return ok;
    },
  };
  return api;
}

function kill(proc) {
  try { if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" }); else proc.kill("SIGKILL"); } catch {}
}

/** Imprime uma medição em uma linha legível. */
export function line(r) {
  const f = r.frames;
  return `${r.name.padEnd(34)} ${String(f.fps).padStart(5)}fps  med ${f.medMs}ms  p99 ${f.p99Ms}ms  max ${f.maxMs}ms  perdidos ${f.dropped} (${f.dropPct}%)  >50ms ${f.over50ms}  tarefas longas ${f.longTasks} (${f.longTaskMs}ms)  | CPU ${r.cpuPct.total}% (rend ${r.cpuPct.renderer}, gpu ${r.cpuPct.gpu})  RAM ${r.ramMB.total}MB (rend ${r.ramMB.renderer}, gpu ${r.ramMB.gpu})  heap ${f.heapMB}MB`;
}
