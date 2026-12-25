/**
 * Processo principal do Electron para a prova: sobe a mesma captura do app (desktop/src/captura.cjs), com janela oculta, e diz
 * onde ela atende. Quem chama é ferramenta.ts, que encerra este processo no fim.
 *
 *   electron janela.cjs <pasta de dados>                                    captura para a ferramenta
 *   electron janela.cjs <pasta de dados> foto <html> <png> <larg> <alt> <escala>   imagem de referência de um caso
 */
const { app, BrowserWindow, session } = require("electron");
const { writeFileSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const captura = require("../../desktop/src/captura.cjs");

const [dados, modo, html, png, largura, altura, escala] = process.argv.slice(process.argv.findIndex((a) => a.endsWith("janela.cjs")) + 1);
app.setPath("userData", join(resolve(dados), "electron"));
// a imagem de referência não pode depender do monitor de quem a gerou: cor ampla e tela em 125% mudam os valores do arquivo
if (modo === "foto") {
  app.commandLine.appendSwitch("force-color-profile", "srgb");
  app.commandLine.appendSwitch("force-device-scale-factor", "1");
}
app.on("window-all-closed", () => {});
app.whenReady().then(async () => {
  if (modo === "foto") {
    const [l, a, e] = [largura, altura, escala].map(Number);
    const w = new BrowserWindow({ show: false, width: l * e, height: a * e, useContentSize: true, paintWhenInitiallyHidden: true, webPreferences: { zoomFactor: e, backgroundThrottling: false } });
    await w.loadURL(pathToFileURL(resolve(html)).href);
    await new Promise((ok) => setTimeout(ok, 400));
    const img = await w.webContents.capturePage();
    if (img.getSize().width !== l * e) throw new Error(`a imagem saiu com ${img.getSize().width} px de largura, e não ${l * e}`);
    writeFileSync(resolve(png), img.toPNG());
    return app.exit(0);
  }
  // sem uma porta do núcleo conhecida, a captura recusa todo endereço local; aqui não há núcleo, e a 9 não é de ninguém
  const cap = await captura.iniciar({ BrowserWindow, session, portaDoNucleo: () => 9, log: (m) => process.stderr.write(`${m}\n`) });
  if (!cap) return app.exit(1);
  process.stdout.write(`${JSON.stringify({ url: cap.url, token: cap.token })}\n`);
  // quem chamou morreu: não fica janela para trás (no Windows, a entrada padrão do Electron já nasce fechada)
  setInterval(() => { try { process.kill(Number(process.env.PROVA_PAI), 0); } catch { app.exit(0); } }, 1000);
}).catch((e) => { process.stderr.write(`${e && e.stack}\n`); app.exit(1); });
