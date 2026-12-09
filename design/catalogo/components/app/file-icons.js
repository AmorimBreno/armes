/* Armes · ícones de arquivo e de pasta (árvore, lista de arquivos da bancada, abas).
   Usa o Material Icon Theme (https://github.com/material-extensions/vscode-material-icon-theme, MIT), vendorizado em
   design/catalogo/vendor/material-icons (veja o LEIA-ME de lá). O mapa extensão/nome → ícone é material-map.js, gerado por
   tools/material-icons/gerar.mjs. Mesma ordem de busca do tema: nome exato do arquivo, depois a extensão mais longa
   ("a.test.ts" tenta "test.ts" e depois "ts"), senão o ícone de arquivo padrão. Pastas: nome exato (src, test, docs...) ou a pasta padrão.
   API:
     FileIcons.html(caminho, tamanho = 18)  → <img> do arquivo (decorativo; o nome do arquivo continua ao lado)
     FileIcons.folder(nome, tamanho = 18)   → par de <img> da pasta (fechada e aberta); o CSS mostra o certo pela classe .is-open do item
     FileIcons.kind(caminho)                → { icone } nome do ícone do Material (para testes)
     FileIcons.folderKind(nome)             → { fechada, aberta }
   Sem material-map.js carregado, devolve um ícone neutro em vez de quebrar. */
(function (g) {
  "use strict";

  const script = document.currentScript;
  const BASE = script && script.src ? new URL("../../vendor/material-icons/icons/", script.src).href : "../../vendor/material-icons/icons/";
  const M = () => g.MaterialMap || null;

  const arquivoDe = (id) => { const m = M(); return (m && m.arquivos && m.arquivos[id]) || id; };
  const url = (id) => BASE + encodeURIComponent(arquivoDe(id)) + ".svg";
  const escAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function kind(caminho) {
    const m = M();
    if (!m) return { icone: "file" };
    const nome = String(caminho || "").split(/[\\/]/).pop().toLowerCase();
    if (m.fileNames[nome]) return { icone: m.fileNames[nome] };
    const partes = nome.split(".");
    for (let i = 1; i < partes.length; i++) {
      const ext = partes.slice(i).join(".");
      if (m.fileExtensions[ext]) return { icone: m.fileExtensions[ext] };
    }
    return { icone: m.file };
  }

  function folderKind(nome) {
    const m = M();
    if (!m) return { fechada: "folder", aberta: "folder-open" };
    const n = String(nome || "").toLowerCase();
    return { fechada: m.folderNames[n] || m.folder, aberta: m.folderNamesOpen[n] || m.folderOpen };
  }

  const img = (id, s, cls) => '<img class="fi ' + cls + '" src="' + escAttr(url(id)) + '" width="' + s + '" height="' + s + '" alt="" decoding="async" draggable="false">';

  function html(caminho, tamanho) {
    const s = tamanho || 18, k = kind(caminho);
    return img(k.icone, s, "fi--arquivo");
  }

  function folder(nome, tamanho) {
    const s = tamanho || 18, k = folderKind(nome);
    return img(k.fechada, s, "fi--pasta-fechada") + img(k.aberta, s, "fi--pasta-aberta");
  }

  g.FileIcons = { html, folder, kind, folderKind, url };
})(window);
