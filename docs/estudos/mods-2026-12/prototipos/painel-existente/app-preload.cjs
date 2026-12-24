const { ipcRenderer } = require("electron"); ipcRenderer.on("porta-mod", (e, id) => { window.postMessage({ mod: id }, "*", e.ports); });
