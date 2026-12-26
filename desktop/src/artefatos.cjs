"use strict";
/* Armes · protocolo dos artefatos HTML (docs/ARTEFATOS.md, docs/PONTE-DESKTOP.md "Artefatos").
   armes-artefato://<projeto>.<id>/?v=<versão>  (projeto = id do projeto, ou "global" para o chat global)
   - O handler roda no processo principal: busca o HTML empacotado no núcleo (net.fetch com o token, que nunca chega à
     página nem ao artefato) e responde com a CSP do artefato (sem rede, sem frames, sem formulários), conexão só com o próprio endereço e nosniff, sem cookies.
   - A página mostra o artefato num <iframe sandbox="allow-scripts"> SEM allow-same-origin: origem opaca, sem acesso à
     página do app, ao localStorage, à API do núcleo nem ao token. Cada artefato tem um host próprio.
   - Ponte mínima: um script curto inserido no fim do HTML só manda a altura ao pai (postMessage). Nada vai para o chat.
   - IPC (só a página armes://app/): "Abrir no navegador" (com aviso; arquivo temporário com a CSP em <meta>) e "Exportar"
     (salvar .html com o diálogo do sistema). */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SCHEME = "armes-artefato";
/** Mesma política de src/projects/artefatos.ts (CSP_ARTEFATO); test/artefatos.test.ts confere que são iguais. */
const CSP = "default-src 'none'; script-src 'unsafe-inline' armes-artefato:; style-src 'unsafe-inline'; img-src data: blob: armes-artefato:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
/** Fecha as conexões que a CSP não vê, como as do WebRTC, também nos quadros que a página criar (o Chromium conhece desde o 152). O preload tira o
    construtor do WebRTC, mas não roda em <iframe src="javascript:...">: ali só isto segura. Vale o próprio endereço, senão location.reload() daria erro. */
const CONEXOES = "(response-origin)";
const PRIVILEGES = { scheme: SCHEME, privileges: { standard: true, secure: true } };
const ID = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
const PROJ = /^[a-z0-9][a-z0-9-]{0,63}$/;

/* só a altura do conteúdo, para o iframe crescer junto; o pai confere que a mensagem veio do próprio iframe */
const PONTE = '<script>(function(){var u=0;function m(){var d=document.documentElement,b=document.body;var h=Math.ceil(Math.max(d.getBoundingClientRect().height,b?b.getBoundingClientRect().bottom+(parseFloat(getComputedStyle(b).marginBottom)||0):0));if(h&&h!==u){u=h;try{parent.postMessage({armesArtefato:1,tipo:"altura",altura:h},"*");}catch(e){}}}addEventListener("load",m);if(window.ResizeObserver){var r=new ResizeObserver(m);r.observe(document.documentElement);if(document.body)r.observe(document.body);}setTimeout(m,30);})();</script>';

/** "<projeto>.<id>" → { projeto, id } (projeto "global" = chat global). */
function parseHost(host) {
  const i = String(host || "").indexOf(".");
  if (i <= 0) return null;
  const projeto = host.slice(0, i), id = host.slice(i + 1);
  if (!PROJ.test(projeto) || !ID.test(id)) return null;
  return { projeto, id };
}
const apiPath = (projeto, id, rota) => (projeto === "global" ? "/api/global/artefatos/" : "/api/projects/" + encodeURIComponent(projeto) + "/artefatos/") + encodeURIComponent(id) + "/" + rota;
const headers = (extra) => Object.assign({ "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": CSP + "; sandbox allow-scripts", "Connection-Allowlist": CONEXOES, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" }, extra || {});
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const aviso = (status, msg) => new Response('<!doctype html><meta charset="utf-8"><body style="font:14px system-ui;color:#777;padding:16px">' + esc(msg) + "</body>", { status, headers: headers() });

function injetarPonte(html) {
  const i = html.toLowerCase().lastIndexOf("</body");
  return i >= 0 ? html.slice(0, i) + PONTE + html.slice(i) : html + PONTE;
}

/** A cópia que abre no navegador. A <meta> de CSP só vale dentro do <head> e só para o que vem depois dela, então é a primeira coisa da página: procurar
    "<head" no texto acertaria <header>, um comentário ou um título, e a política não valeria. O charset vai junto, como no cabeçalho do app. */
function comPolitica(html) {
  const metas = '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + CSP + '">';
  const doctype = /^[\t\n\f\r ]*<!doctype\b[^>]*>/i.exec(html);
  if (doctype) return doctype[0] + metas + html.slice(doctype[0].length);
  return (/<!doctype\b/i.test(html) ? "<!doctype html>" : "") + metas + html;
}

async function buscar(net, core, projeto, id, rota, v) {
  if (!core || !core.url) throw Object.assign(new Error("O núcleo do Armes não está ligado."), { status: 503 });
  const q = v ? "?v=" + encodeURIComponent(v) : "";
  const r = await net.fetch(core.url + apiPath(projeto, id, rota) + q, { headers: { "x-armes-token": core.token } });
  if (!r.ok) {
    let msg = "Não consegui carregar o artefato.";
    try { const j = await r.json(); if (j && j.error) msg = String(j.error); } catch { /* sem corpo */ }
    throw Object.assign(new Error(msg), { status: r.status });
  }
  return { html: await r.text(), versao: r.headers.get("x-armes-artefato-versao") || v || "" };
}

/**
 * opts: { protocol, net, ipcMain, shell, dialog, getCore: () => core, getWindow: () => win, fromApp: (e) => bool }
 */
function register(opts) {
  const { protocol, net, ipcMain, shell, dialog, getCore, getWindow, fromApp } = opts;
  protocol.handle(SCHEME, async (request) => {
    try {
      if (request.method !== "GET") return aviso(405, "Método não permitido.");
      const u = new URL(request.url);
      const ref = parseHost(u.hostname);
      if (!ref || (u.pathname !== "/" && u.pathname !== "/index.html")) return aviso(404, "Artefato não encontrado.");
      const v = u.searchParams.get("v");
      if (v && !/^\d{1,6}$/.test(v)) return aviso(400, "Versão inválida.");
      const r = await buscar(net, getCore(), ref.projeto, ref.id, "conteudo", v);
      return new Response(injetarPonte(r.html), { status: 200, headers: headers() });
    } catch (e) {
      return aviso(e && e.status >= 400 && e.status < 600 ? e.status : 500, (e && e.message) || "Erro ao carregar o artefato.");
    }
  });

  const okRef = (r) => r && typeof r === "object" && (r.projeto === "global" || PROJ.test(String(r.projeto || ""))) && ID.test(String(r.id || "")) && (r.versao == null || /^\d{1,6}$/.test(String(r.versao)));
  const guard = (fn) => async (e, r) => {
    if (!fromApp(e)) return { ok: false, reason: "origem" };
    if (!okRef(r)) return { ok: false, reason: "artefato inválido" };
    try { return await fn(r); } catch (err) { return { ok: false, reason: (err && err.message) || String(err) }; }
  };

  // Abrir no navegador: avisa, grava um .html temporário com a CSP em <meta> e abre com o navegador padrão. A <meta> barra fetch, imagem e script de
  // fora, mas não WebRTC, janela nova nem ir para outro endereço: por isso o aviso não promete que ele fica sem internet
  ipcMain.handle("armes:artefato:abrir", guard(async (r) => {
    const win = getWindow();
    const box = await dialog.showMessageBox(win && !win.isDestroyed() ? win : undefined, {
      type: "warning", buttons: ["Abrir no navegador", "Cancelar"], defaultId: 1, cancelId: 1, noLink: true, title: "Abrir artefato no navegador",
      message: "Abrir este artefato no navegador?",
      detail: "Ele foi escrito por um agente. No navegador ele sai do isolamento do Armes e consegue usar a internet. Abra só se confiar no conteúdo.",
    });
    if (box.response !== 0) return { ok: false, reason: "cancelado" };
    const c = await buscar(net, getCore(), r.projeto, r.id, "exportar", r.versao);
    const dir = path.join(os.tmpdir(), "armes-artefatos");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, r.projeto + "-" + r.id + "-v" + (c.versao || "atual") + ".html");
    fs.writeFileSync(file, comPolitica(c.html));
    const err = await shell.openPath(file);
    return err ? { ok: false, reason: err } : { ok: true };
  }));

  // Exportar: diálogo "Salvar como" do sistema e grava o HTML empacotado (arquivo único)
  ipcMain.handle("armes:artefato:exportar", guard(async (r) => {
    const c = await buscar(net, getCore(), r.projeto, r.id, "exportar", r.versao);
    const win = getWindow();
    const s = await dialog.showSaveDialog(win && !win.isDestroyed() ? win : undefined, { title: "Exportar artefato", defaultPath: r.id + "-v" + (c.versao || "atual") + ".html", filters: [{ name: "Página HTML", extensions: ["html"] }] });
    if (s.canceled || !s.filePath) return { ok: false, reason: "cancelado" };
    fs.writeFileSync(s.filePath, c.html);
    return { ok: true, nome: path.basename(s.filePath) };
  }));
}

module.exports = { SCHEME, CSP, PRIVILEGES, register, parseHost, injetarPonte, comPolitica };
