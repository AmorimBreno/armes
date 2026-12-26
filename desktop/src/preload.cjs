"use strict";
/* Armes · ponte mínima entre a página e o processo principal.
   1) Mantém o tema nativo (barra de título, menus) igual ao tema do app.
   2) Diz à página onde está o núcleo (armesDesktop.core) e o token desta abertura (armesDesktop.coreToken).
   3) Só em modo de teste: expõe medições de memória e CPU para tools/. */
const { ipcRenderer, contextBridge } = require("electron");

// Este preload roda em todos os quadros da janela (nodeIntegrationInSubFrames, em main.cjs). Num quadro (artefato, ou o que ele criar) só
// tira o WebRTC, antes dos scripts da página: a CSP não o cobre, e por ele sairiam pacotes. O return não deixa a ponte abaixo aparecer lá.
if (!process.isMainFrame) {
  contextBridge.executeInMainWorld({ func: () => { delete window.RTCPeerConnection; delete window.webkitRTCPeerConnection; } });
  return;
}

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

// Onde está o núcleo (servidor do harness em 127.0.0.1) e o token desta abertura do app, que a página manda
// em x-armes-token (ou ?token= no EventSource). Sem núcleo (falhou ao subir): core e coreToken ficam null e o app
// segue em modo demonstração. O processo principal só responde à página armes://app/.
let coreInfo = { url: null, token: null };
try { coreInfo = ipcRenderer.sendSync("armes:core:info") || coreInfo; } catch (e) { /* sem processo principal: modo demonstração */ }

// Ponte do app de desktop. A página só pergunta "tem chave do OpenRouter?" e manda salvar ou remover:
// a chave fica no cofre do processo principal e nunca volta para a página (o processo principal a repassa ao núcleo).
contextBridge.exposeInMainWorld("armesDesktop", {
  platform: process.platform,
  core: coreInfo.url || null,          // ex.: "http://127.0.0.1:53124"
  coreToken: coreInfo.token || null,   // aleatório, novo a cada abertura do app
  coreState: coreInfo.state || null,   // estado do núcleo quando a página abriu: "up" | "restarted" | "down" (parou de vez) | "off" (não subiu)
  // "Reiniciar o núcleo": { ok, reload } (reload = a janela vai recarregar com o endereço novo). Só faz sentido com o núcleo parado.
  restartCore: () => ipcRenderer.invoke("armes:core:restart"),
  quit: () => ipcRenderer.send("armes:app:quit"),
  // atualizações: status() -> { state, current, version?, notes?, progress?, error? }; check(); install() (baixa, confere o hash, abre o instalador e fecha o app)
  update: {
    status: () => ipcRenderer.invoke("armes:update:status"),
    check: () => ipcRenderer.invoke("armes:update:check"),
    install: () => ipcRenderer.invoke("armes:update:install"),
    onStatus: (fn) => { const h = (_e, s) => { try { fn(s); } catch (err) { /* erro de quem ouve */ } }; ipcRenderer.on("armes:update:status", h); return () => ipcRenderer.removeListener("armes:update:status", h); },
  },
  // botões da janela (sem a barra do sistema): minimize | maximize (alterna) | close
  win: {
    do: (acao) => ipcRenderer.send("armes:win", acao),
    state: () => ipcRenderer.invoke("armes:win:state"),
    onChange: (fn) => { const h = (_e, s) => { try { fn(s); } catch (err) { /* erro de quem ouve */ } }; ipcRenderer.on("armes:win:changed", h); return () => ipcRenderer.removeListener("armes:win:changed", h); },
  },
  // Avisos do núcleo: { state: "restarted" | "down", url }. Devolve a função que para de ouvir.
  onCoreStatus: (fn) => {
    const h = (_e, s) => { try { fn(s); } catch (err) { /* erro de quem ouve */ } };
    ipcRenderer.on("armes:core:status", h);
    return () => ipcRenderer.removeListener("armes:core:status", h);
  },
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
  // Pastas do computador: escolher() abre a janela do sistema e devolve { dir } (null = desistiu); abrir(dir) mostra a pasta no Explorador.
  pasta: {
    escolher: () => ipcRenderer.invoke("armes:pasta:escolher"),
    abrir: (dir) => ipcRenderer.invoke("armes:pasta:abrir", String(dir == null ? "" : dir)),
  },
  // Artefatos HTML (desktop/src/artefatos.cjs): o app mostra em <iframe> pelo protocolo armes-artefato:// (protocol: true).
  // ref = { projeto: id do projeto ou "global", id, versao? }. Abrir no navegador pergunta antes; exportar abre "Salvar como".
  artefato: {
    protocol: true,
    abrirNoNavegador: (ref) => ipcRenderer.invoke("armes:artefato:abrir", ref),
    exportar: (ref) => ipcRenderer.invoke("armes:artefato:exportar", ref),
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
