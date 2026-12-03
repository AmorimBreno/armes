import { app, BrowserWindow, shell } from "electron";
import { join } from "node:path";
import { startServer, type RunningServer } from "../src/server/server.js";

let server: RunningServer | undefined;

async function createWindow() {
  // O núcleo roda dentro do processo principal e fala com a tela por HTTP/SSE em 127.0.0.1.
  server = await startServer({ port: 0, dbPath: join(app.getPath("userData"), "armes.db") });

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 600,
    title: "Armes",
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

app.whenReady().then(createWindow);
app.on("window-all-closed", async () => {
  await server?.close();
  app.quit();
});
