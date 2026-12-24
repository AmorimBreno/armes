"use strict";
/* Armes · preload da página oculta de um mod. Entrega a porta uma vez e tira a placa de vídeo: lógica não desenha.
   webgl:false não serve aqui: não cobre OffscreenCanvas nem WebGPU. */
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.executeInMainWorld({ func: () => {
  delete Navigator.prototype.gpu;
  delete globalThis.OffscreenCanvas;
  delete HTMLCanvasElement.prototype.getContext;
  delete HTMLCanvasElement.prototype.transferControlToOffscreen;
} });
if (process.isMainFrame) ipcRenderer.once("armes:isolado:porta", (e) => window.postMessage("porta", "*", e.ports));
