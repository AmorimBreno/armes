"use strict";
/* Armes · ponte mínima entre a página e o processo principal.
   1) Mantém o tema nativo (barra de título, menus) igual ao tema do app.
   2) Só em modo de teste: expõe medições de memória e CPU para tools/. */
const { ipcRenderer, contextBridge } = require("electron");

const TEST = process.argv.includes("--armes-test");

function themeOf() {
  const t = document.documentElement.dataset.theme;
  return t === "dark" || t === "light" ? t : "auto";
}
let last = null;
function sync() {
  const t = themeOf();
  if (t === last) return;
  last = t;
  ipcRenderer.send("armes:theme", t);
}

// Só depois do DOMContentLoaded: até lá o script do app ainda não aplicou o tema salvo e
// avisar "auto" faria a janela piscar entre o tema do sistema e o do app.
document.addEventListener("DOMContentLoaded", () => {
  sync();
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
}, { once: true });

if (TEST) {
  contextBridge.exposeInMainWorld("__armes", {
    metrics: () => ipcRenderer.invoke("armes:metrics"),
    gpu: () => ipcRenderer.invoke("armes:gpu"),
  });
}
