// Única coisa que o preload faz: entregar a porta uma vez ao mundo da página.
const { ipcRenderer } = require("electron"); ipcRenderer.once("porta", (e) => { window.postMessage(0, "*", e.ports); });
