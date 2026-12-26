"use strict";
/* Armes · processo principal do app de desktop.
   O design inteiro (design/catalogo) é servido pelo protocolo próprio armes://app/, copiado para
   renderer/ por scripts/sync-ui.mjs (com as fontes locais). Nada depende de internet para abrir. */
const { app, BrowserWindow, protocol, net, shell, Menu, nativeTheme, ipcMain, session, screen, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const keystore = require("./keystore.cjs");
const draft = require("./draft.cjs");
const { createCore } = require("./core.cjs");
const updater = require("./updater.cjs"); // atualizações pelo GitHub Releases (confere SHA-256; só instala com o clique do usuário)
const artefatos = require("./artefatos.cjs"); // protocolo armes-artefato:// (artefatos HTML isolados)
const captura = require("./captura.cjs"); // capturar_tela do verificador de design: janela escondida, só para o núcleo

const TEST = process.env.ARMES_TEST === "1";
const ROOT = path.join(__dirname, "..");
// Empacotado: o design vem copiado para renderer/. Em desenvolvimento lê design/catalogo ao vivo (editou, recarregou, viu).
const RENDERER = process.env.ARMES_DESIGN_ROOT
  ? path.resolve(process.env.ARMES_DESIGN_ROOT)
  : app.isPackaged ? path.join(ROOT, "renderer") : path.resolve(ROOT, "..", "design", "catalogo");
const FONTS = path.join(ROOT, "fonts");
const ORIGIN = "armes://app";
const APP_URL = ORIGIN + "/components/app/app.html#/";
const BG = { light: "#f7f7f7", dark: "#0c0c0d" }; // --bg de shared/tokens.css

/* ── Opções de teste (usadas só pelas ferramentas em tools/) ── */
if (TEST) {
  if (process.env.ARMES_USER_DATA) app.setPath("userData", process.env.ARMES_USER_DATA);
  // Sem isso o Windows pausa a pintura de janelas cobertas e as medições de animação mentem.
  app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
  app.commandLine.appendSwitch("disable-renderer-backgrounding");
  app.commandLine.appendSwitch("disable-background-timer-throttling");
  if (process.env.ARMES_DSF) app.commandLine.appendSwitch("force-device-scale-factor", process.env.ARMES_DSF);
}

protocol.registerSchemesAsPrivileged([
  { scheme: "armes", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
  artefatos.PRIVILEGES,
]);

/* ── Estado da janela e do tema (arquivo JSON em userData) ── */
const stateFile = () => path.join(app.getPath("userData"), "window-state.json");
function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), "utf8")); } catch { return {}; }
}
let state = {};
let saveTimer = 0;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.mkdirSync(path.dirname(stateFile()), { recursive: true }); fs.writeFileSync(stateFile(), JSON.stringify(state)); } catch { /* sem permissão: segue sem lembrar */ }
  }, 250);
}

let win = null;
let core = null; // núcleo (servidor do harness) em processo filho: core.cjs
let cap = null; // servidor de captura de tela (captura.cjs), ou null
let saindo = null; // promessa do fechamento do núcleo e da captura; null enquanto o app está aberto
let pageCore = null; // endereço do núcleo que a página aberta recebeu do preload (armes:core:info); muda só ao recarregar

function pickBounds() {
  const wa = screen.getPrimaryDisplay().workArea;
  const size = (process.env.ARMES_WINDOW_SIZE || "").match(/^(\d+)x(\d+)$/);
  if (size) return { width: +size[1], height: +size[2] };
  const b = state.bounds;
  if (b && b.width >= 1100 && b.height >= 700) {
    const d = screen.getDisplayMatching(b).workArea;
    const fits = b.x >= d.x - 40 && b.y >= d.y - 40 && b.x + b.width <= d.x + d.width + 40 && b.y + b.height <= d.y + d.height + 40;
    if (fits) return b;
    return { width: Math.min(b.width, d.width), height: Math.min(b.height, d.height) };
  }
  // Primeira abertura: ~80% da área útil, no máximo 1920x1080 (alvos do design: 1920x1080 e 2560x1440).
  return { width: Math.min(1920, Math.round(wa.width * 0.8)), height: Math.min(1080, Math.round(wa.height * 0.85)) };
}

function themeBg() {
  const t = state.theme;
  if (t === "dark") return BG.dark;
  if (t === "light") return BG.light;
  return nativeTheme.shouldUseDarkColors ? BG.dark : BG.light;
}

function applyTheme(t) {
  const v = t === "dark" || t === "light" ? t : "auto";
  state.theme = v;
  nativeTheme.themeSource = v === "auto" ? "system" : v; // barra de título e menus acompanham o tema do app
  if (win && !win.isDestroyed()) win.setBackgroundColor(themeBg());
  saveState();
}

function createWindow() {
  state = loadState();
  nativeTheme.themeSource = state.theme === "dark" || state.theme === "light" ? state.theme : "system";
  const bounds = pickBounds();
  win = new BrowserWindow({
    ...bounds,
    useContentSize: !!process.env.ARMES_WINDOW_SIZE, // nos testes, 1920x1080 é a área da página
    // abaixo de 1100x700 a visão do projeto (3 colunas, régua de etapas, topo com nome e seletor) deixa de caber; nos testes, o tamanho pedido manda
    minWidth: process.env.ARMES_WINDOW_SIZE ? 400 : 1100,
    minHeight: process.env.ARMES_WINDOW_SIZE ? 300 : 700,
    show: false,
    title: "Armes",
    frame: false, // sem a barra do sistema: o app desenha os próprios botões (minimizar, maximizar, fechar)
    icon: path.join(ROOT, "build", "armes.png"),
    backgroundColor: themeBg(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      nodeIntegrationInSubFrames: true, // o preload roda também nos quadros, só para tirar o WebRTC, que a CSP do artefato não cobre; com sandbox, ninguém ganha Node
      spellcheck: false,
      backgroundThrottling: !TEST, // só nos testes: se um jogo/outro app em tela cheia minimizar a janela, a página segue "visível" (rAF rodando) e a medição não trava
      offscreen: TEST && process.env.ARMES_OFFSCREEN === "1", // só nos testes, opt-in (launch({ offscreen: true })): renderiza fora da tela, sem janela de verdade; imune a minimizar/cobrir e não aparece por cima do que a pessoa estiver fazendo
      // A URL e o token do núcleo NÃO vão por aqui (a linha de comando do renderizador é visível a outros processos): o preload pede por IPC.
      additionalArguments: TEST ? ["--armes-test", ...(process.env.ARMES_FIRST_RUN === "1" ? ["--armes-first-run"] : [])] : [],
    },
  });
  if (state.maximized && !process.env.ARMES_WINDOW_SIZE) win.maximize();

  // O zoom de página fica fixo: pinça e ctrl+roda são do whiteboard, não do navegador.
  // setZoomLevel(0) também desfaz um zoom que o Chromium tenha gravado por host em execuções anteriores.
  const lockZoom = () => { try { win.webContents.setZoomLevel(0); Promise.resolve(win.webContents.setVisualZoomLevelLimits(1, 1)).catch(() => {}); } catch { /* sem quadro ainda */ } };
  win.webContents.on("did-finish-load", lockZoom);

  win.once("ready-to-show", () => { if (win.isDestroyed()) return; if (TEST) win.showInactive(); else win.show(); });

  const remember = () => {
    if (!win || win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    state.maximized = win.isMaximized();
    if (!win.isMaximized()) state.bounds = win.getBounds();
    saveState();
  };
  win.on("maximize", () => { if (!win.isDestroyed()) win.webContents.send("armes:win:changed", { maximized: true }); });
  win.on("unmaximize", () => { if (!win.isDestroyed()) win.webContents.send("armes:win:changed", { maximized: false }); });
  win.on("resize", remember); win.on("move", remember); win.on("maximize", remember); win.on("unmaximize", remember);
  win.on("closed", () => { win = null; });

  // Links externos abrem no navegador; a navegação interna fica dentro do app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(ORIGIN + "/")) { win.loadURL(url); return { action: "deny" }; }
    if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (url.startsWith(ORIGIN + "/")) return;
    e.preventDefault();
    if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
  });

  // Menu de contexto nativo só nos campos de texto (recortar, copiar, colar); no resto, o app tem os seus.
  win.webContents.on("context-menu", (_e, p) => {
    if (!p.isEditable && !p.selectionText) return;
    const items = [];
    if (p.isEditable) items.push({ role: "undo", label: "Desfazer" }, { role: "redo", label: "Refazer" }, { type: "separator" }, { role: "cut", label: "Recortar" });
    items.push({ role: "copy", label: "Copiar" });
    if (p.isEditable) items.push({ role: "paste", label: "Colar" }, { role: "selectAll", label: "Selecionar tudo" });
    Menu.buildFromTemplate(items).popup({ window: win });
  });

  // Se o renderizador morrer ou travar, recarrega em vez de deixar a janela branca.
  win.webContents.on("render-process-gone", (_e, d) => {
    console.error("[armes] renderizador caiu:", d.reason);
    if (d.reason !== "clean-exit" && win && !win.isDestroyed()) win.webContents.reload();
  });
  win.on("unresponsive", () => console.error("[armes] janela sem resposta"));

  win.loadURL(process.env.ARMES_ROUTE ? ORIGIN + "/" + process.env.ARMES_ROUTE.replace(/^\//, "") : APP_URL)
    .catch((e) => console.error("[armes] falha ao abrir a página:", e.message));
}

function buildMenu() {
  const hash = (h, js) => () => {
    if (!win || win.isDestroyed()) return;
    if (!win.webContents.getURL().includes("/components/app/app.html")) win.loadURL(APP_URL.replace(/#.*$/, "") + "#" + h);
    else win.webContents.executeJavaScript(js || `location.hash=${JSON.stringify("#" + h)}`).catch(() => {});
  };
  const tpl = [
    { label: "Arquivo", submenu: [
      { label: "Todos os projetos", accelerator: "CmdOrCtrl+Shift+H", click: hash("/") },
      { label: "Novo projeto", accelerator: "CmdOrCtrl+N", click: hash("/inicio/novo", "ArmesInicio.novo()") },
      { label: "Rascunho", click: hash("/rascunho") },
      { label: "Configurações", accelerator: "CmdOrCtrl+,", click: hash("/settings") },
      { type: "separator" },
      { label: "Sair", accelerator: "CmdOrCtrl+Q", role: "quit" },
    ] },
    { label: "Exibir", submenu: [
      { label: "Recarregar", accelerator: "CmdOrCtrl+R", role: "reload" },
      { label: "Tela cheia", accelerator: "F11", role: "togglefullscreen" },
      // O zoom da página é fixo (o quadro usa Ctrl+roda e +/- para o zoom dele): sem itens de zoom no menu.
      // As ferramentas de desenvolvedor só existem fora do executável de entrega (ou com ARMES_DEVTOOLS=1).
      ...(!app.isPackaged || process.env.ARMES_DEVTOOLS === "1"
        ? [{ type: "separator" }, { label: "Ferramentas de desenvolvedor", accelerator: "F12", role: "toggleDevTools" }]
        : []),
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

/* O HTML do design pede as fontes ao Google Fonts. Aqui o link vira fonte local (sem internet, sem
   trocar de fonte no meio da animação) e as fontes principais são pré-carregadas. O arquivo em design/ não muda. */
const PRELOAD = ["geist-latin-400-normal", "geist-latin-500-normal", "geist-latin-600-normal", "instrument-sans-latin-500-normal", "instrument-sans-latin-600-normal", "instrument-sans-latin-700-normal", "geist-mono-latin-400-normal", "geist-mono-latin-500-normal"]
  .map((n) => '<link rel="preload" href="/fonts/files/' + n + '.woff2" as="font" type="font/woff2" crossorigin>').join("\n");
const hasFonts = fs.existsSync(path.join(FONTS, "fonts.css"));
function localFonts(html) {
  html = html.replace(/<html\b(?![^>]*\sdata-sb=)/i, '<html data-sb="native"');
  if (!hasFonts) return html;
  return html
    .replace(/[ \t]*<link[^>]+rel="preconnect"[^>]+fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*\n?/g, "")
    .replace(/<link[^>]+href="https:\/\/fonts\.googleapis\.com\/css2[^"]*"[^>]*>/g, PRELOAD + '\n<link rel="stylesheet" href="/fonts/fonts.css">');
}

function registerProtocol() {
  const noCache = app.isPackaged ? {} : { "Cache-Control": "no-store" };
  protocol.handle("armes", async (request) => {
    const u = new URL(request.url);
    if (u.host !== "app") return new Response("Not found", { status: 404 });
    let rel = decodeURIComponent(u.pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const inFonts = rel.startsWith("/fonts/");
    const root = inFonts ? FONTS : RENDERER;
    const file = path.normalize(path.join(root, inFonts ? rel.slice("/fonts".length) : rel));
    if (file !== root && !file.startsWith(root + path.sep)) return new Response("Forbidden", { status: 403 });
    if (file.endsWith(".html")) {
      try {
        const html = localFonts(await fs.promises.readFile(file, "utf8"));
        return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp(), ...noCache } });
      } catch { return new Response("Not found", { status: 404 }); }
    }
    try {
      const res = await net.fetch(pathToFileURL(file).toString());
      if (app.isPackaged) return res;
      const h = new Headers(res.headers); h.set("Cache-Control", "no-store");
      return new Response(res.body, { status: res.status, headers: h });
    } catch { return new Response("Not found", { status: 404 }); } // arquivo ausente ou pasta: 404 de verdade, não "Failed to fetch"
  });
}

/* Política de conteúdo: só o que é do app. Imagens podem vir de https (o usuário cola imagens por URL no editor) e do núcleo
   (GET /api/projects/:id/asset: imagens da pasta do projeto no quadro).
   connect-src libera só o núcleo (http://127.0.0.1:<porta>), conhecido depois de core.start(): a janela só carrega depois disso. */
const csp = () => "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:" + (core && core.url ? " " + core.url : "") + "; font-src 'self'; connect-src 'self'" + (core && core.url ? " " + core.url : "") + "; frame-src armes-artefato:; object-src 'none'; base-uri 'self'; form-action 'none'"; // frame-src: só os artefatos isolados (artefatos.cjs)

function setupSession() {
  const ses = session.defaultSession;
  // Só o que o app realmente usa: tela cheia (catálogo) e a área de transferência (colar no editor).
  // Artefatos (armes-artefato://, iframe isolado) não recebem permissão nenhuma.
  const deArtefato = (u) => String(u || "").startsWith(artefatos.SCHEME + ":");
  ses.setPermissionRequestHandler((_wc, permission, cb, d) => cb(!deArtefato(d && d.requestingUrl) && ["fullscreen", "clipboard-sanitized-write", "clipboard-read"].includes(permission)));
  ses.setPermissionCheckHandler((_wc, permission, origin, d) => origin !== "null" && !deArtefato(origin) && !deArtefato(d && d.requestingUrl) && ["fullscreen", "clipboard-sanitized-write", "clipboard-read"].includes(permission));
  if (TEST) {
    // Registra tudo que sair do app: o design é offline, só imagens que o usuário cola por URL podem sair.
    ses.webRequest.onBeforeRequest((d, cb) => {
      if (!/^(armes|devtools|file|data|blob|chrome-extension):/.test(d.url)) console.log("[armes][rede] " + d.method + " " + d.url);
      cb({});
    });
  }
}

/* ── IPC ── */
ipcMain.on("armes:theme", (_e, t) => applyTheme(t));
// O preload pergunta (síncrono, ao carregar) onde está o núcleo e qual o token desta abertura. Só a página armes://app/ recebe.
const fromAppFrame = (e) => {
  const u = (e.senderFrame && typeof e.senderFrame.url === "string" && e.senderFrame.url) || (e.sender && e.sender.getURL && e.sender.getURL()) || "";
  return u.startsWith(ORIGIN + "/");
};
ipcMain.on("armes:core:info", (e) => {
  const app_ = fromAppFrame(e), ok = app_ && core && core.url;
  if (app_) pageCore = ok ? core.url : null;
  e.returnValue = ok ? { url: core.url, token: core.token, state: core.status.state } : { url: null, token: null, state: core ? core.status.state : "off" };
});
if (TEST) {
  ipcMain.handle("armes:metrics", () => app.getAppMetrics().map((m) => ({ pid: m.pid, type: m.type, name: m.name, cpu: m.cpu.percentCPUUsage, idle: m.cpu.idleWakeupsPerSecond, ws: m.memory.workingSetSize, priv: m.memory.privateBytes || 0, peak: m.memory.peakWorkingSetSize })));
  ipcMain.handle("armes:gpu", () => app.getGPUFeatureStatus());
}

/* ── Ciclo de vida ── */
if (!TEST && !app.requestSingleInstanceLock()) {
  app.quit(); // uma janela só: abrir o atalho de novo traz a existente para a frente
} else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.setAppUserModelId("br.com.armes.desktop");
  app.whenReady().then(async () => {
    // Programas que o app abrir (o navegador, ao clicar num link) não devem herdar a pasta do executável: ela ficaria travada.
    try { process.chdir(app.getPath("home")); } catch { /* segue na pasta atual */ }
    const fromApp = (e) => !!(e.senderFrame && typeof e.senderFrame.url === "string" && e.senderFrame.url.startsWith(ORIGIN + "/"));
    // Cofre da chave (keystore.cjs) com um passo a mais: salvou ou removeu, o núcleo fica sabendo na hora.
    const guard = (fn) => async (e, ...a) => (fromApp(e) ? fn(...a) : { ok: false, reason: "origem" });
    ipcMain.handle("armes:key:status", guard(() => keystore.status()));
    ipcMain.handle("armes:key:save", guard(async (raw, opts) => { const r = await keystore.save(raw, opts); if (r && r.ok && core) await core.pushKey(); return r; }));
    ipcMain.handle("armes:key:clear", guard(async () => { const r = keystore.clear(); if (r && r.ok && core) await core.pushKey(); return r; }));
    // "Reiniciar o núcleo" (o núcleo parou de vez ou não subiu): mesmo token; se a porta mudou (ou não havia núcleo quando a página
    // abriu), recarrega a janela para a CSP (connect-src) e o preload (armesDesktop.core) pegarem o endereço novo. A chave segue por pushKey.
    ipcMain.handle("armes:core:restart", guard(async () => {
      if (!core) return { ok: false, reason: "sem núcleo" };
      const shown = win && !win.isDestroyed() ? pageCore : null;
      const r = await core.restart();
      if (r && r.ok && win && !win.isDestroyed() && r.url !== shown) setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.reload(); }, 50);
      return { ok: !!(r && r.ok), reload: !!(r && r.ok && r.url !== shown), reason: r && r.reason ? String(r.reason) : undefined };
    }));
    // "Fechar o Armes" na tela do núcleo parado
    ipcMain.on("armes:app:quit", (e) => { if (fromApp(e)) app.quit(); });
    // botões da janela desenhados pela página (a janela não tem a barra do sistema)
    ipcMain.on("armes:win", (e, acao) => {
      if (!fromApp(e) || !win || win.isDestroyed()) return;
      if (acao === "minimize") win.minimize();
      else if (acao === "maximize") { if (win.isMaximized()) win.unmaximize(); else win.maximize(); }
      else if (acao === "close") win.close();
    });
    // Conversa numa pasta do computador: a janela do sistema escolhe; abrir só aceita pasta (openPath rodaria um arquivo).
    ipcMain.handle("armes:pasta:escolher", guard(async () => {
      const r = await dialog.showOpenDialog(win, { title: "Escolher uma pasta", buttonLabel: "Usar esta pasta", properties: ["openDirectory"] });
      return { ok: true, dir: r.canceled ? null : r.filePaths[0] || null };
    }));
    ipcMain.handle("armes:pasta:abrir", guard(async (dir) => {
      try { if (typeof dir !== "string" || !path.isAbsolute(dir) || !fs.statSync(dir).isDirectory()) return { ok: false }; } catch { return { ok: false }; }
      return { ok: !(await shell.openPath(dir)) };
    }));
    ipcMain.handle("armes:win:state", (e) => (fromApp(e) && win && !win.isDestroyed() ? { maximized: win.isMaximized() } : { maximized: false }));
    draft.register(fromApp); // o Rascunho (rascunho.json em userData): só a página armes://app/ fala com ele
    registerProtocol();
    updater.register({ app, net, ipcMain, shell, getWindow: () => win, fromApp, test: TEST });
    artefatos.register({ protocol, net, ipcMain, shell, dialog, getCore: () => core, getWindow: () => win, fromApp });
    setupSession();
    buildMenu();
    // O núcleo sobe antes da janela: a CSP (connect-src) e o preload precisam da porta. Se falhar, a janela abre só com o aviso de ligação (sem dados de exemplo).
    // A porta do núcleo é lida a cada pedido de captura: ele sobe depois dela e pode trocar de porta num reinício.
    const portaDoNucleo = () => (core && core.url ? Number(new URL(core.url).port) : undefined);
    cap = await captura.iniciar({ BrowserWindow, session, portaDoNucleo }).catch(() => null);
    core = createCore({ app, appRoot: ROOT, keystore, env: () => (cap ? { ARMES_CAPTURA_URL: cap.url, ARMES_CAPTURA_TOKEN: cap.token } : {}) });
    core.onStatus((s) => {
      if (win && !win.isDestroyed()) win.webContents.send("armes:core:status", { state: s.state, url: s.url });
      // com a janela aberta, a própria página mostra o aviso com "Reiniciar o núcleo" e "Fechar o Armes" (core-link.js + app.js)
      if (s.state === "down" && !TEST && (!win || win.isDestroyed())) {
        dialog.showMessageBox({ type: "warning", title: "Armes", message: "O núcleo do Armes parou.", detail: "Ele caiu, foi reiniciado uma vez e caiu de novo. Feche e abra o Armes: os projetos e o histórico ficam salvos." }).catch(() => {});
      }
    });
    await core.start();
    if (saindo) return; // fecharam o app enquanto o núcleo subia
    createWindow();
    app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on("window-all-closed", () => app.quit());
  // Fechou o app: o núcleo vai junto (se o app morrer sem passar aqui, o core-watchdog.cjs fecha o núcleo pelo stdin).
  // A saída espera o núcleo fechar as conversas e os processos delas; o prazo geral evita um app sem janela preso na memória.
  let podeSair = false;
  app.on("will-quit", (e) => {
    if (podeSair) return;
    e.preventDefault();
    if (saindo) return;
    const fechar = async () => { try { if (core) await core.stop(); } finally { if (cap) await cap.stop(); } };
    saindo = Promise.race([fechar().catch((err) => console.error("[armes] falha ao fechar:", err && err.message)), new Promise((ok) => setTimeout(ok, 9000))])
      .then(() => { podeSair = true; app.quit(); });
  });
  process.on("exit", () => { if (core) core.matarJa(); });
}
