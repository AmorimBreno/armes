"use strict";
/* O mesmo que desktop/src/preload.cjs expõe em armesDesktop.isolado (as três linhas têm de ser iguais). */
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("armesDesktop", { isolado: {
  encerrar: (url) => ipcRenderer.send("armes:isolado:encerrar", url),
  aoParar: (fn) => { ipcRenderer.on("armes:isolado:parou", (_e, d) => fn(d)); },
} });
ipcRenderer.on("armes:isolado:porta", (e, url) => window.postMessage({ armesPorta: url }, "*", e.ports));
