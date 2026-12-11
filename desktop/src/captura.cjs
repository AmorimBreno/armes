"use strict";
/* Armes · captura de tela para o verificador de design (src/projects/imagens.ts, ferramenta capturar_tela).
   O núcleo (processo filho) não tem navegador: pede aqui, ao processo principal, o PNG de uma página do projeto ou de um
   artefato. Servidor HTTP só em 127.0.0.1, porta livre, token próprio (ARMES_CAPTURA_URL e ARMES_CAPTURA_TOKEN vão no
   ambiente do núcleo por core.cjs; nunca chegam à página).
   Cada captura abre uma janela escondida numa partição própria, sem nada do app (sem preload, sem node, sandbox), e:
   - rede: só file:// dentro da pasta do projeto (ou o arquivo temporário do artefato), data:, blob: e https: (fontes e
     bibliotecas de CDN). Nada de http:, ws:, 127.0.0.1 ou outra porta local (a API do núcleo fica de fora);
   - navegação, janelas novas, downloads e permissões são recusados;
   - espera carregar (até 15 s) e mais 700 ms (fontes e animações de entrada), captura e fecha a janela.
   Página inteira: com `partes: true` rola a página e captura uma tela por parte (até MAX_PARTES), ou só `parte: n`;
   a resposta vira JSON { total, alturaTotal, partes: [{ n, png (base64) }] }. Sem isso, o PNG da primeira tela, como antes. */
const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL, fileURLToPath } = require("node:url");

const PARTICAO = "armes-captura";
const CORPO_MAX = 6 * 1024 * 1024; // HTML de artefato até ~5 MB
const ESPERA_CARGA_MS = 15000;
const ESPERA_DEPOIS_MS = 700;
const LIMITES = { largura: [320, 2560], altura: [320, 2560] };
const MAX_PARTES = 6;      // por pedido: 6 telas de 900 px cobrem 5400 px; o resto vem com parte: n
const ESPERA_ROLAR_MS = 250;

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };   // link ou junção que sai da pasta não passa
function dentro(raiz, arquivo) {
  const r = path.relative(real(raiz), real(arquivo));
  return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
}

function lerCorpo(req) {
  return new Promise((ok, falha) => {
    const partes = []; let n = 0, demais = false;
    req.on("data", (c) => { n += c.length; if (n > CORPO_MAX) demais = true; else partes.push(c); });
    req.on("end", () => { if (demais) return falha(Object.assign(new Error("corpo grande demais"), { status: 413 })); try { ok(JSON.parse(Buffer.concat(partes).toString("utf8"))); } catch { falha(Object.assign(new Error("JSON inválido"), { status: 400 })); } });
    req.on("error", falha);
  });
}

/** Configura a partição das capturas uma vez: filtro de rede e recusa de permissões e downloads. */
function prepararSessao(session, permitidos) {
  const s = session.fromPartition(PARTICAO, { cache: false });
  s.webRequest.onBeforeRequest((d, cb) => {
    let u; try { u = new URL(d.url); } catch { return cb({ cancel: true }); }
    if (u.protocol === "data:" || u.protocol === "blob:" || u.protocol === "devtools:") return cb({ cancel: false });
    if (u.protocol === "https:") return cb({ cancel: /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/i.test(u.hostname) });
    if (u.protocol === "file:") {
      let f; try { f = fileURLToPath(u); } catch { return cb({ cancel: true }); }
      return cb({ cancel: !permitidos.some((raiz) => dentro(raiz, f)) });
    }
    cb({ cancel: true });
  });
  s.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  s.setPermissionCheckHandler(() => false);
  s.on("will-download", (e) => e.preventDefault());
  return s;
}

/**
 * Sobe o servidor de captura. Devolve { url, token, stop } ou null se não subir.
 * opts: { BrowserWindow, session, log }
 */
async function iniciar(opts) {
  const { BrowserWindow, session } = opts;
  const log = opts.log || ((m) => console.log("[armes][captura] " + m));
  const token = crypto.randomBytes(32).toString("base64url");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "armes-captura-"));
  const permitidos = [tmp]; // + a pasta do projeto de cada pedido (só enquanto ele roda)
  prepararSessao(session, permitidos);
  let fila = Promise.resolve(); // uma captura por vez: janelas escondidas não se acumulam

  async function capturar(p) {
    const largura = Math.round(Number(p.largura) || 1440), altura = Math.round(Number(p.altura) || 900);
    if (largura < LIMITES.largura[0] || largura > LIMITES.largura[1] || altura < LIMITES.altura[0] || altura > LIMITES.altura[1]) throw Object.assign(new Error("tamanho fora dos limites"), { status: 400 });
    if (typeof p.raiz !== "string" || !path.isAbsolute(p.raiz) || !fs.existsSync(p.raiz)) throw Object.assign(new Error("raiz inválida"), { status: 400 });
    let alvo, temp = null;
    if (typeof p.arquivo === "string") {
      if (!path.isAbsolute(p.arquivo) || !dentro(p.raiz, p.arquivo) || !/\.html?$/i.test(p.arquivo) || !fs.existsSync(p.arquivo)) throw Object.assign(new Error("arquivo inválido"), { status: 400 });
      alvo = p.arquivo;
      permitidos.push(p.raiz);
    } else if (typeof p.html === "string") {
      temp = path.join(tmp, crypto.randomBytes(8).toString("hex") + ".html");
      fs.writeFileSync(temp, p.html, "utf8");
      alvo = temp;
    } else throw Object.assign(new Error("informe arquivo ou html"), { status: 400 });
    const w = new BrowserWindow({
      show: false, width: largura, height: altura, useContentSize: true, paintWhenInitiallyHidden: true,
      webPreferences: { partition: PARTICAO, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, offscreen: false, backgroundThrottling: false, spellcheck: false },
    });
    try {
      w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      w.webContents.on("will-navigate", (e) => e.preventDefault());
      w.webContents.on("will-redirect", (e) => e.preventDefault());
      const carregou = w.loadURL(pathToFileURL(alvo).href);
      await Promise.race([carregou.catch(() => {}), new Promise((ok) => setTimeout(ok, ESPERA_CARGA_MS))]);
      await new Promise((ok) => setTimeout(ok, ESPERA_DEPOIS_MS));
      const tela = async () => {
        const img = await w.webContents.capturePage({ x: 0, y: 0, width: largura, height: altura });
        // tela com escala (125%, 150%): volta ao tamanho em pixels CSS, menos tokens para o modelo
        const png = (img.getSize().width > largura ? img.resize({ width: largura, quality: "good" }) : img).toPNG();
        if (!png || !png.length) throw new Error("a captura saiu vazia");
        return png;
      };
      if (!p.partes && !p.parte) return tela();
      const alturaTotal = Math.max(altura, Number(await w.webContents.executeJavaScript("Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)", true).catch(() => altura)) || altura);
      const total = Math.max(1, Math.ceil(alturaTotal / altura));
      const pedido = Number.isInteger(p.parte) ? [Math.min(Math.max(1, p.parte), total)] : Array.from({ length: Math.min(total, MAX_PARTES) }, (_, i) => i + 1);
      const partes = [];
      for (const n of pedido) {
        const y = Math.min((n - 1) * altura, alturaTotal - altura);   // a última parte encosta no fim, sem faixa vazia
        await w.webContents.executeJavaScript(`window.scrollTo(0, ${Math.max(0, y)})`, true).catch(() => {});
        await new Promise((ok) => setTimeout(ok, ESPERA_ROLAR_MS));
        partes.push({ n, png: (await tela()).toString("base64") });
      }
      return { json: { total, alturaTotal, partes } };
    } finally {
      if (!w.isDestroyed()) w.destroy();
      if (temp) fs.rmSync(temp, { force: true });
      if (typeof p.arquivo === "string") { const i = permitidos.lastIndexOf(p.raiz); if (i > 0) permitidos.splice(i, 1); }
    }
  }

  const srv = http.createServer(async (req, res) => {
    const erro = (st, m) => { if (!res.headersSent) res.writeHead(st, { "content-type": "text/plain; charset=utf-8" }); res.end(m); };
    try {
      // só o núcleo: sem Origin (página nenhuma), com o token, só POST /captura
      if (req.headers.origin) return erro(403, "origem recusada");
      const t = String(req.headers["x-armes-captura"] || "");
      if (t.length !== token.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(token))) return erro(401, "token inválido");
      if (req.method !== "POST" || req.url !== "/captura") return erro(404, "rota não encontrada");
      const p = await lerCorpo(req);
      const out = await (fila = fila.catch(() => {}).then(() => capturar(p)));
      if (out && out.json) { const b = Buffer.from(JSON.stringify(out.json)); res.writeHead(200, { "content-type": "application/json", "content-length": String(b.length) }); res.end(b); return; }
      res.writeHead(200, { "content-type": "image/png", "content-length": String(out.length) });
      res.end(out);
    } catch (e) {
      log("falhou: " + (e && e.message));
      erro((e && e.status) || 500, (e && e.message) || "falhou");
    }
  });
  const porta = await new Promise((ok) => {
    srv.once("error", () => ok(0));
    srv.listen(0, "127.0.0.1", () => ok(srv.address().port));
  });
  if (!porta) { log("não consegui abrir a porta: sem captura de tela"); return null; }
  return {
    url: `http://127.0.0.1:${porta}`,
    token,
    stop() { try { srv.close(); } catch { /* já fechado */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* segue */ } },
  };
}

module.exports = { iniciar, PARTICAO };
