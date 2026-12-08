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

// Ponte do app de desktop. A página só pergunta "tem chave do OpenRouter?" e manda salvar ou remover:
// a chave fica no cofre do processo principal e nunca volta para a página.
contextBridge.exposeInMainWorld("armesDesktop", {
  platform: process.platform,
  key: {
    status: () => ipcRenderer.invoke("armes:key:status"),
    save: (key, opts) => ipcRenderer.invoke("armes:key:save", String(key == null ? "" : key), { force: !!(opts && opts.force) }),
    clear: () => ipcRenderer.invoke("armes:key:clear"),
  },
  // O Rascunho (rascunho.json em %APPDATA%\Armes). O caminho é fixo no processo principal: a página só manda e recebe o quadro.
  // flush grava de forma síncrona: é o que roda ao fechar a janela, quando um invoke não teria quem esperasse a resposta.
  draft: {
    load: () => ipcRenderer.invoke("armes:draft:load"),
    save: (board) => ipcRenderer.invoke("armes:draft:save", board),
    clear: () => ipcRenderer.invoke("armes:draft:clear"),
    quarantine: () => ipcRenderer.invoke("armes:draft:quarantine"),
    flush: (board) => ipcRenderer.sendSync("armes:draft:flush", board),
  },
});

if (TEST) {
  // Nos testes automáticos o modal da primeira abertura não pode cobrir o app (cenários, medições e capturas).
  // Quem quer testar o próprio modal abre com ARMES_FIRST_RUN=1.
  if (!process.argv.includes("--armes-first-run")) { try { localStorage.setItem("armes-fr-skip", "1"); } catch (e) { /* sem storage ainda */ } }
  contextBridge.exposeInMainWorld("__armes", {
    metrics: () => ipcRenderer.invoke("armes:metrics"),
    gpu: () => ipcRenderer.invoke("armes:gpu"),
  });
}
