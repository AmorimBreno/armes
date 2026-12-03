import { app, BrowserWindow, shell } from "electron";
import { join } from "node:path";
import { ROOT } from "../src/core/config.js";
import { startServer, type RunningServer } from "../src/server/server.js";

// A chave pode vir de um arquivo .env na raiz (fica fora do git). Variáveis já definidas no
// sistema têm prioridade. É assim que o atalho de um clique enxerga a OPENROUTER_API_KEY.
try {
  process.loadEnvFile(join(ROOT, ".env"));
} catch {
  /* sem .env: tudo bem */
}

let server: RunningServer | undefined;
let win: BrowserWindow | undefined;

async function createWindow() {
  // O núcleo roda dentro do processo principal e fala com a tela por HTTP/SSE em 127.0.0.1.
  server = await startServer({ port: 0, dbPath: join(app.getPath("userData"), "armes.db") });

  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 600,
    title: "Armes",
    icon: join(ROOT, "assets", "armes.png"),
    backgroundColor: "#0b0d11",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const origin = `http://127.0.0.1:${server.port}`;
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(origin)) e.preventDefault();
  });
  await win.loadURL(origin);
}

// Uma janela só: abrir o atalho de novo traz a janela existente para a frente
// (duas instâncias disputariam o mesmo banco).
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.setAppUserModelId("Armes");
  app.whenReady().then(createWindow);
  app.on("window-all-closed", async () => {
    await server?.close();
    app.quit();
  });
}
