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
   a resposta vira JSON { total, alturaTotal, partes: [{ n, png (base64) }] }. Sem isso, o PNG da primeira tela, como antes.
   O chat usa outras três rotas, com o mesmo token e a mesma fila: /captura-url (foto de um endereço local ou https público, com
   passos), /extrair (o visual do site em números) e /pixels (decodifica uma imagem). Regra de rede própria, mais abaixo. */
const http = require("node:http");
const net = require("node:net");
const dns = require("node:dns");
const { pipeline } = require("node:stream");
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
const PRAZO_MS = 30000;    // /captura-url, /extrair e /pixels: do começo ao fim do pedido
const ESPERA_ALVO_MS = 3000;
const ESPERA_PASSO_MAX_MS = 10000;
const MAX_PASSOS = 10;
const TEMAS = { claro: "light", escuro: "dark" };
const MAX_ERROS = 20;
const MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);
const CORPO_PIXELS_MAX = 16 * 1024 * 1024; // imagem de até ~12 MB em base64
const LADO_MAX = 1600;
const PIXELS_MAX = 100e6;

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };   // link ou junção que sai da pasta não passa
function dentro(raiz, arquivo) {
  const r = path.relative(real(raiz), real(arquivo));
  return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
}

function lerCorpo(req, maximo = CORPO_MAX) {
  return new Promise((ok, falha) => {
    const partes = []; let n = 0, demais = false;
    req.on("data", (c) => { n += c.length; if (n > maximo) demais = true; else partes.push(c); });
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

/* ── Endereço vindo da conversa: /captura-url, /extrair e /pixels (src/conversa/ferramentas/desktop.ts) ──────────────────
   A página é código que o Armes não controla, e o núcleo escuta nesta mesma máquina. Duas barreiras, com a mesma regra
   (enderecoPermitido): webRequest olha cada pedido e sabe qual quadro o fez; e a sessão só sai por um proxy deste processo
   (abrirFiltro), que resolve o nome uma vez e abre a conexão no IP que conferiu. Sem o proxy, o Chromium resolveria o nome
   de novo por conta própria, e um DNS que muda entre a conferência e a conexão levaria a página a um endereço local. */

const LOCAIS = new Map([["localhost", ["127.0.0.1", "::1"]], ["127.0.0.1", ["127.0.0.1"]], ["[::1]", ["::1"]]]);

const rede = (tipo, ...faixas) => { const l = new net.BlockList(); for (const [ip, n] of faixas) l.addSubnet(ip, n, tipo); return l; };
const V4_FORA = rede("ipv4", ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]);
// em IPv6 a lista é do que vale: fora de 2000::/3 é local, mapeado (::ffff:127.0.0.1) ou reservado; dentro dela, túneis levam a um IPv4 qualquer
const V6_INTERNET = rede("ipv6", ["2000::", 3]);
const V6_FORA = rede("ipv6", ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]);

function ipPublico(ip) {
  const v = net.isIP(ip);
  if (v === 4) return !V4_FORA.check(ip, "ipv4");
  return v === 6 && !ip.includes("%") && V6_INTERNET.check(ip, "ipv6") && !V6_FORA.check(ip, "ipv6");
}

const seguro = (u) => u.protocol === "https:" || u.protocol === "wss:";
const portaDe = (u) => (u.port === "" ? (seguro(u) ? 443 : 80) : Number(u.port));
const semColchetes = (h) => h.replace(/^\[|\]$/g, "");
const lerUrl = (t) => { try { return new URL(t); } catch { return null; } };
const paraMostrar = (t) => { const u = lerUrl(t); return (u ? (u.origin === "null" ? u.protocol : u.origin) + u.pathname : String(t)).slice(0, 160); };   // sem a consulta: pode levar segredo

/**
 * A regra de endereço, sem rede e sem Electron. Devolve { ok: true, tipo: "local" | "publico", ips } ou { ok: false, motivo }.
 * - portaDoNucleo: sem ela, nenhum endereço local passa;
 * - portasProibidas: as da própria captura;
 * - pagina: origem de quem pede. Ausente só no endereço que o núcleo mandou abrir; origem opaca ou desconhecida é "null";
 * - ips: para onde o nome resolve (obrigatório quando o host é um nome público); ipsDaMaquina: os desta máquina.
 */
function enderecoPermitido(endereco, { portaDoNucleo, portasProibidas = [], pagina, ips, ipsDaMaquina = [] } = {}) {
  const nao = (motivo) => ({ ok: false, motivo });
  const u = lerUrl(endereco);
  if (!u) return nao("endereço inválido");
  if (!["http:", "https:", "ws:", "wss:"].includes(u.protocol)) return nao(`${u.protocol} não é aceito: só http e https`);
  if (u.username || u.password) return nao("endereço com usuário e senha não é aceito");
  const porta = portaDe(u), nucleo = Number.isInteger(portaDoNucleo) && portaDoNucleo > 0 ? portaDoNucleo : null;
  if (porta === nucleo || portasProibidas.includes(porta)) return nao("essa porta é do próprio Armes");
  if (LOCAIS.has(u.hostname)) {
    if (!nucleo) return nao("endereço local recusado: a porta do núcleo do Armes ainda não é conhecida");
    if (pagina !== undefined) {
      const p = lerUrl(pagina);
      if (!p || !LOCAIS.has(p.hostname)) return nao("página de fora não alcança endereço local");
      if (p.hostname !== u.hostname || portaDe(p) !== porta || seguro(p) !== seguro(u)) return nao("página local só alcança a própria origem e https");
    }
    return { ok: true, tipo: "local", ips: LOCAIS.get(u.hostname) };
  }
  if (!seguro(u)) return nao("sem https, só localhost, 127.0.0.1 e [::1]");
  const destino = net.isIP(semColchetes(u.hostname)) ? [semColchetes(u.hostname)] : ips;
  if (!destino || !destino.length) return nao(`não achei o endereço de ${u.hostname}`);
  if (destino.some((ip) => !ipPublico(ip) || ipsDaMaquina.includes(ip))) return nao(`${u.hostname} leva a um endereço que não é público`);
  return { ok: true, tipo: "publico", ips: destino };
}

const resolverNome = async (host) => (await dns.promises.lookup(host, { all: true, verbatim: true })).map((e) => e.address);

/** O que vale durante um pedido: a origem local aberta (se houver), quem já passou por endereço público e o que foi recusado. */
function criarPolitica({ portaDoNucleo, portasProibidas, resolver = resolverNome, anotar = () => {} }) {
  const nomes = new Map();      // nome → IPs, uma vez só por pedido: o que foi conferido é onde se conecta
  const deFora = new Set();     // "p<pedido>" e "q<quadro>" que já foram a endereço público: dali não se volta para o local
  const ipsDaMaquina = Object.values(os.networkInterfaces()).flat().map((i) => i.address);
  const conferir = async (endereco, pagina) => {
    const u = lerUrl(endereco);
    let ips;
    if (u && seguro(u) && !LOCAIS.has(u.hostname) && !net.isIP(semColchetes(u.hostname))) {
      if (!nomes.has(u.hostname)) nomes.set(u.hostname, Promise.resolve().then(() => resolver(u.hostname)).catch(() => []));
      ips = await nomes.get(u.hostname);
    }
    let porta; try { porta = portaDoNucleo(); } catch { /* sem porta, sem endereço local */ }
    return enderecoPermitido(endereco, { portaDoNucleo: porta, portasProibidas, pagina, ips, ipsDaMaquina });
  };
  const politica = {
    /** origem local aberta na janela; some assim que a janela vai para um endereço público */
    local: null,
    /** por que a navegação da janela foi recusada, para o erro dizer mais que "bloqueado" */
    recusa: null,
    /** "host:porta" → código do erro de conexão, para o erro da página dizer o motivo */
    falhas: new Map(),
    /** o endereço que o núcleo pediu */
    async inicial(endereco) {
      const r = await conferir(endereco);
      if (r.ok && !/^https?:$/.test(lerUrl(endereco).protocol)) return { ok: false, motivo: "só http e https" };
      if (r.ok && r.tipo === "local") politica.local = lerUrl(endereco).origin;
      return r;
    },
    /** o que a janela, por qualquer caminho, pode conectar (abrirFiltro) */
    conexao: (endereco) => conferir(endereco, politica.local ?? "null"),
    /** um pedido visto pelo webRequest: { id, url, resourceType, frame, initiatorOrigin } */
    async pedido(d) {
      const navegaJanela = d.resourceType === "mainFrame", navega = navegaJanela || d.resourceType === "subFrame";
      const quadros = [];
      try { for (let f = d.frame; f; f = f.parent) quadros.push("q" + f.frameTreeNodeId); } catch { quadros.length = 0; }   // o quadro já não existe
      const daPagina = d.initiatorOrigin === politica.local
        || (d.initiatorOrigin === undefined && navegaJanela)                 // aberto pelo app
        || (d.initiatorOrigin === "null" && quadros.length > 0);             // iframe com sandbox da própria página: vale a cadeia de quadros
      const limpo = daPagina && !deFora.has("p" + d.id) && !quadros.some((q) => deFora.has(q));
      let r = await conferir(d.url, (limpo && politica.local) || "null");
      if (r.ok && r.tipo === "publico" && navega) {
        if (navegaJanela) politica.local = null;
        if (quadros.length) deFora.add(quadros[0]);
        else if (!navegaJanela) r = { ok: false, motivo: "quadro desconhecido" };
      }
      if (r.ok && r.tipo === "publico") deFora.add("p" + d.id);
      if (!r.ok) { if (navegaJanela) politica.recusa = r.motivo; anotar(`pedido recusado, ${paraMostrar(d.url)}: ${r.motivo}`); }
      return r;
    },
  };
  return politica;
}

/** O proxy de um pedido: só ele liga a janela à rede. Ouve em 127.0.0.1 e morre com a janela. */
async function abrirFiltro(politica) {
  const abertos = new Set();
  let fechado = false;
  const guardar = (s) => { if (fechado) s.destroy(); abertos.add(s); s.on("error", () => s.destroy()); s.on("close", () => abertos.delete(s)); return s; };
  const ligar = (r, u) => {
    // o nome não importa: quem responde é a lista já conferida; localhost tenta 127.0.0.1 e ::1, como o navegador
    const s = guardar(net.connect({ host: "conferido", port: portaDe(u), autoSelectFamily: true, autoSelectFamilyAttemptTimeout: 1000,
      lookup: (_h, o, cb) => { const l = r.ips.map((ip) => ({ address: ip, family: net.isIP(ip) })); if (o.all) cb(null, l); else cb(null, l[0].address, l[0].family); } }));
    s.on("error", (e) => politica.falhas.set(u.host, e.code || "falhou"));
    return s;
  };
  const srv = http.createServer(async (req, res) => {   // http:// chega com o endereço inteiro na primeira linha
    try {
      const r = await politica.conexao(req.url);
      if (!r.ok) { res.writeHead(403); return res.end(); }
      const u = new URL(req.url), headers = { ...req.headers };
      delete headers["proxy-connection"]; delete headers["proxy-authorization"];
      const ida = http.request({ method: req.method, path: u.pathname + u.search, headers, setHost: false, createConnection: () => ligar(r, u) });
      ida.on("error", () => res.destroy());
      ida.on("response", (volta) => { const h = { ...volta.headers }; delete h.connection; delete h["keep-alive"]; res.writeHead(volta.statusCode, h); pipeline(volta, res, () => {}); });
      res.on("close", () => ida.destroy());
      req.pipe(ida);
    } catch { res.destroy(); }
  });
  srv.on("connect", async (req, sock, head) => {        // https e WebSocket pedem um túnel até host:porta
    try {
      let u = new URL("wss://" + req.url), r = await politica.conexao(u.href);
      if (!r.ok) { u = new URL("ws://" + req.url); r = await politica.conexao(u.href); }   // ws:// só passa na origem local
      if (!r.ok) return sock.end("HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n");
      const fora = ligar(r, u);
      fora.once("connect", () => { sock.write("HTTP/1.1 200 Connection Established\r\n\r\n"); if (head.length) fora.write(head); fora.pipe(sock); sock.pipe(fora); });
      fora.on("close", () => sock.end());
      sock.on("close", () => fora.destroy());
    } catch { sock.destroy(); }
  });
  srv.on("connection", guardar);
  srv.on("clientError", (_e, s) => s.destroy());
  await new Promise((ok, falha) => { srv.once("error", falha); srv.listen(0, "127.0.0.1", ok); });
  return { porta: srv.address().port, fechar() { fechado = true; srv.close(); for (const s of abertos) s.destroy(); } };
}

/* ── Scripts fixos que rodam dentro da página, num mundo isolado (os objetos que a página trocou não chegam aqui). O alvo e o texto
      entram como argumentos de Runtime.callFunctionOn, nunca no código. ── */

/** Acha o alvo (seletor CSS ou texto visível) e faz o que o passo pede dentro da página. Devolve { motivo } quando não dá. */
function agirNaPagina(modo, alvo, texto) {
  const visivel = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== "hidden"; };
  const limpo = (t) => String(t || "").replace(/\s+/g, " ").trim().toLowerCase();
  const nome = (e) => e.tagName.toLowerCase() + (e.id ? "#" + e.id : typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/)[0] : "");
  const achar = () => {
    if (!alvo) return document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    let lista = [];
    try { lista = [...document.querySelectorAll(alvo)]; } catch { /* não é seletor: procura pelo texto */ }
    const porSeletor = lista.find(visivel);
    if (porSeletor) return porSeletor;
    const q = limpo(alvo);
    if (!q) return null;
    const uteis = [...document.querySelectorAll("a,button,input,textarea,select,summary,label,[role],[tabindex],[onclick],[contenteditable]")].filter(visivel);
    const rotulos = (e) => [e.innerText, e.getAttribute("aria-label"), e.getAttribute("placeholder"), e.getAttribute("title"), e.getAttribute("name"),
      /^(button|submit|reset)$/.test(e.type) ? e.value : "", ...(e.labels ? [...e.labels].map((l) => l.innerText) : [])].map(limpo);
    const soltos = [];
    const anda = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (anda.nextNode()) if (limpo(anda.currentNode.data).includes(q) && anda.currentNode.parentElement && visivel(anda.currentNode.parentElement)) soltos.push(anda.currentNode);
    const solto = (serve) => { const n = soltos.find((x) => serve(limpo(x.data))); return n && n.parentElement; };
    const util = (serve) => { const l = uteis.filter((e) => rotulos(e).some(serve)); return l.find((e) => !l.some((o) => o !== e && e.contains(o))); };   // o de dentro: o texto do botão também é texto do menu
    return util((t) => t === q) || solto((t) => t === q) || util((t) => t.includes(q)) || solto(() => true) || null;
  };
  let el = achar();
  if (modo === "rolar" && !alvo) {
    let e = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    while (e && !(e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
    (e || document.scrollingElement || document.documentElement).scrollBy({ top: Math.round(innerHeight * 0.9), behavior: "instant" });
    return {};
  }
  if (!el) return { ausente: true, motivo: alvo ? `não achei "${String(alvo).slice(0, 120)}" na tela` : "nenhum campo está com o foco: diga o alvo" };
  if (modo === "existe") return {};
  if (el.localName === "label" && el.control && modo === "campo") el = el.control;
  el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  if (modo === "rolar") return {};
  if (el.disabled || el.closest("[inert],fieldset:disabled")) return { motivo: `${nome(el)} está desabilitado` };
  if (el.localName === "input" && el.type === "file") return { motivo: "campo de arquivo: não dá para escolher um arquivo por aqui" };
  if (modo === "foco") { el.focus(); return {}; }
  if (modo === "clicar") {
    // o menu do select e o seletor de cor são janelas do sistema, que apareceriam na tela de quem usa o app
    if (el.localName === "select" || (el.localName === "input" && el.type === "color")) return { motivo: `${nome(el)}: use "digitar" com o valor` };
    const r = [...el.getClientRects()].find((x) => x.width > 0 && x.height > 0) || el.getBoundingClientRect();
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    const topo = document.elementFromPoint(x, y);
    if (topo && topo !== el && !el.contains(topo) && !topo.contains(el) && !(el.control && el.control === topo)) return { motivo: `${nome(el)} está coberto por ${nome(topo)}` };
    return { x, y };
  }
  // modo "campo"
  if (!el.matches("input,textarea,select") && !el.isContentEditable) { const dentro = el.querySelector("input,textarea,select,[contenteditable]"); if (dentro) el = dentro; else return { motivo: `${nome(el)} não é um campo` }; }
  if (el.readOnly) return { motivo: `${nome(el)} é só de leitura` };
  const avisar = () => { for (const t of ["input", "change"]) el.dispatchEvent(new Event(t, { bubbles: true })); return { feito: true }; };
  el.focus();
  if (el.localName === "select") {
    const o = [...el.options].find((x) => limpo(x.text) === limpo(texto) || x.value === texto);
    if (!o) return { motivo: `${nome(el)} não tem a opção "${String(texto).slice(0, 80)}"` };
    el.value = o.value; return avisar();
  }
  if (el.localName === "input" && /^(checkbox|radio)$/.test(el.type)) return { motivo: `${nome(el)}: use "clicar"` };
  if (el.localName === "input" && /^(date|time|month|week|datetime-local|color|range)$/.test(el.type)) {
    el.value = texto; return el.value === texto ? avisar() : { motivo: `${nome(el)} não aceitou "${String(texto).slice(0, 80)}"` };
  }
  if (el.isContentEditable) getSelection().selectAllChildren(el); else el.select();
  return {};
}

/** O visual de uma página em números: estilos calculados dos elementos que aparecem. */
function extrairDaPagina() {
  const corta = (t) => String(t).replace(/\s+/g, " ").trim().slice(0, 160), num = (v) => Math.round((parseFloat(v) || 0) * 10) / 10;
  const hex = (c) => { const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(c); return m ? "#" + m.slice(1).map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase() : corta(c); };
  const separa = (t) => t.split(/,\s*(?![^(]*\))/);
  const mapas = {};
  const conta = (onde, dados) => { const m = (mapas[onde] ??= new Map()), k = JSON.stringify(dados), a = m.get(k); if (a) a.usos++; else if (m.size < 2000) m.set(k, { ...dados, usos: 1 }); };
  const tira = (onde, n) => [...(mapas[onde] ?? new Map()).values()].sort((a, b) => b.usos - a.usos).slice(0, n);
  const some = (c) => c === "transparent" || /^rgba\(.*, 0\)$/.test(c);
  const pesos = new Map(), animacoes = new Map(), larguras = new Map(), tela = document.documentElement.clientWidth;
  for (const e of [...document.querySelectorAll("body, body *")].slice(0, 6000)) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const c = getComputedStyle(e);
    if (c.visibility === "hidden") continue;
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) {
      const familia = corta(separa(c.fontFamily)[0].replace(/["']/g, ""));
      conta("fontes", { familia });
      if (!pesos.has(familia)) pesos.set(familia, new Set());
      pesos.get(familia).add(c.fontWeight);
      conta("escala", { px: num(c.fontSize), alturaLinha: c.lineHeight, peso: c.fontWeight });
      conta("cores", { cor: hex(c.color), papel: "texto" });
    }
    if (!some(c.backgroundColor)) conta("cores", { cor: hex(c.backgroundColor), papel: "fundo" });
    if (num(c.borderTopWidth) && c.borderTopStyle !== "none" && !some(c.borderTopColor)) conta("cores", { cor: hex(c.borderTopColor), papel: "borda" });
    for (const v of [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft, c.marginTop, c.marginBottom, c.rowGap, c.columnGap]) if (num(v) > 0) conta("espacos", { px: num(v) });
    if (c.borderTopLeftRadius !== "0px") conta("raios", { px: corta(c.borderTopLeftRadius) });
    const sombra = c.boxShadow === "none" ? [] : separa(c.boxShadow).filter((s) => !/^rgba\(.*?, 0\)/.test(s));
    if (sombra.length) conta("sombras", { valor: corta(sombra.join(", ")) });
    const alvo = corta(e.localName + (e.id ? "#" + e.id : typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/)[0] : ""));
    const anima = (nome, duracao, curva) => { const k = nome + duracao + curva; if (parseFloat(duracao) > 0 && animacoes.size < 30 && !animacoes.has(k)) animacoes.set(k, { nome: corta(nome), duracao, curva: corta(curva), alvo }); };
    if (c.animationName !== "none") anima(separa(c.animationName)[0], separa(c.animationDuration)[0], separa(c.animationTimingFunction)[0]);
    if (c.transitionProperty !== "none") anima("transition: " + c.transitionProperty, separa(c.transitionDuration)[0], separa(c.transitionTimingFunction)[0]);
    const util = Math.round(r.width - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight));
    if (/block|flex|grid/.test(c.display) && util >= 320 && r.width <= tela && util < tela - 32 && Math.abs(r.left - (tela - r.right)) <= 2) larguras.set(util, (larguras.get(util) ?? 0) + 1);
  }
  const variaveis = {};
  let quantas = 0;
  for (const [nome, valor] of document.documentElement.computedStyleMap()) {
    if (!nome.startsWith("--") || nome.startsWith("--tw-")) continue;   // --tw-*: estado interno do Tailwind, não decisão do site
    if (++quantas > 200) break;
    variaveis[nome.slice(0, 80)] = corta([...valor].join(""));
  }
  const enderecos = [...document.querySelectorAll("script[src],link[href]")].map((e) => (e.src || e.href).toLowerCase()).join("\n");
  const marca = (s) => !!document.querySelector(s);
  const pistas = { gsap: /gsap|scrolltrigger/, "three.js": /three(\.module)?(\.min)?\.js|\/three@/, lenis: /lenis/, swiper: /swiper/, jquery: /jquery/, bootstrap: /bootstrap/, tailwind: /tailwind/, "font awesome": /font-?awesome/, "google fonts": /fonts\.googleapis\.com/, lottie: /lottie/, spline: /spline/, "framer motion": /framer-motion/, aos: /\/aos[.@/]/ };
  const bibliotecas = Object.keys(pistas).filter((k) => pistas[k].test(enderecos));
  if (marca("#__next,script[src*='/_next/']")) bibliotecas.push("next.js");
  if (marca("#__nuxt")) bibliotecas.push("nuxt");
  if (marca("[data-v-app]")) bibliotecas.push("vue");
  if (marca("[data-framer-name]")) bibliotecas.push("framer");
  if (marca("[class*='svelte-']")) bibliotecas.push("svelte");
  if (marca("astro-island,[data-astro-cid]")) bibliotecas.push("astro");
  const gerador = document.querySelector("meta[name=generator]");
  if (gerador && gerador.content) bibliotecas.push(corta(gerador.content).slice(0, 60));
  return {
    fontes: tira("fontes", 10).map((f) => ({ familia: f.familia, pesos: [...pesos.get(f.familia)].sort(), usos: f.usos })),
    escala: tira("escala", 20), cores: tira("cores", 24), espacos: tira("espacos", 20), raios: tira("raios", 10), sombras: tira("sombras", 10),
    variaveis, animacoes: [...animacoes.values()], bibliotecas,
    larguraConteudo: ([...larguras].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] ?? [tela])[0],
  };
}

/** Bibliotecas empacotadas não aparecem nos endereços; algumas deixam um nome global. Roda no mundo da página: só nomes desta lista valem. */
const GLOBAIS = { gsap: "gsap", THREE: "three.js", Lenis: "lenis", lenis: "lenis", Swiper: "swiper", jQuery: "jquery", React: "react", Vue: "vue", Alpine: "alpine.js", lottie: "lottie", AOS: "aos", barba: "barba.js", Webflow: "webflow" };

/** Decodifica e reduz a imagem. Roda numa janela vazia e sem rede. */
async function decodificarNaPagina(mime, base64, ladoMax, pixelsMax) {
  const img = new Image();
  await new Promise((ok, falha) => { img.onload = ok; img.onerror = () => falha(new Error("não consegui ler a imagem")); img.src = `data:${mime};base64,${base64}`; });
  const larguraOriginal = img.naturalWidth, alturaOriginal = img.naturalHeight;
  if (!larguraOriginal || !alturaOriginal) throw new Error("não consegui ler a imagem");
  if (larguraOriginal * alturaOriginal > pixelsMax) throw new Error(`imagem de ${larguraOriginal} × ${alturaOriginal} é grande demais`);   // antes de pintar: poucos bytes podem virar gigabytes
  const k = Math.min(1, ladoMax / Math.max(larguraOriginal, alturaOriginal));
  const largura = Math.max(1, Math.round(larguraOriginal * k)), altura = Math.max(1, Math.round(alturaOriginal * k));
  const c = new OffscreenCanvas(largura, altura).getContext("2d", { willReadFrequently: true });
  c.imageSmoothingQuality = "high";
  c.drawImage(img, 0, 0, largura, altura);
  return { larguraOriginal, alturaOriginal, largura, altura, rgba: c.getImageData(0, 0, largura, altura).data };
}

/* tecla do passo → o que o navegador espera. Letras e números saem de teclaDoPasso. */
const TECLAS = { enter: ["Enter", 13, "\r"], tab: ["Tab", 9], escape: ["Escape", 27], esc: ["Escape", 27], backspace: ["Backspace", 8], delete: ["Delete", 46], space: [" ", 32, " "], "espaço": [" ", 32, " "],
  arrowup: ["ArrowUp", 38], arrowdown: ["ArrowDown", 40], arrowleft: ["ArrowLeft", 37], arrowright: ["ArrowRight", 39], home: ["Home", 36], end: ["End", 35], pageup: ["PageUp", 33], pagedown: ["PageDown", 34] };
const MODIFICADORES = { alt: 1, ctrl: 2, control: 2, meta: 4, shift: 8 };
function teclaDoPasso(texto) {
  const partes = texto === "+" ? ["+"] : texto.split("+").map((x) => x.trim()), ultima = partes.pop();
  let modifiers = 0;
  for (const m of partes) { const b = MODIFICADORES[m.toLowerCase()]; if (!b) return null; modifiers |= b; }
  const t = Object.hasOwn(TECLAS, ultima.toLowerCase()) ? TECLAS[ultima.toLowerCase()] : null;
  if (!t && [...ultima].length !== 1) return null;
  const [key, vk, text] = t ?? [ultima, /[a-z0-9]/i.test(ultima) ? ultima.toUpperCase().charCodeAt(0) : 0, ultima];
  const code = t ? (key === " " ? "Space" : key) : /[a-z]/i.test(ultima) ? "Key" + ultima.toUpperCase() : /[0-9]/.test(ultima) ? "Digit" + ultima : "";
  const digita = text && !(modifiers & ~MODIFICADORES.shift);   // com Ctrl, Alt ou Meta é atalho, não texto
  return { key, code, windowsVirtualKeyCode: vk, modifiers, ...(digita ? { text } : {}) };
}

const falhaHttp = (status, m) => Object.assign(new Error(m), { status });

function conferirPassos(passos) {
  if (passos === undefined || passos === null) return [];
  if (!Array.isArray(passos) || passos.length > MAX_PASSOS) throw falhaHttp(400, `passos: até ${MAX_PASSOS}, numa lista`);
  return passos.map((p, i) => {
    const ruim = (m) => falhaHttp(400, `passo ${i + 1}: ${m}`);
    if (!p || !["clicar", "digitar", "tecla", "rolar", "esperar", "voltar", "recarregar"].includes(p.acao)) throw ruim("ação desconhecida");
    for (const k of ["alvo", "texto"]) if (p[k] !== undefined && (typeof p[k] !== "string" || p[k].length > 5000)) throw ruim(`${k} inválido`);
    if (p.acao === "clicar" && !p.alvo) throw ruim("clicar precisa de um alvo");
    if (p.acao === "digitar" && p.texto === undefined) throw ruim("digitar precisa de um texto");
    if (p.acao === "tecla" && !(p.texto && teclaDoPasso(p.texto))) throw ruim(`tecla desconhecida: ${String(p.texto).slice(0, 40)}`);
    return { acao: p.acao, alvo: p.alvo, texto: p.texto, ms: Math.min(ESPERA_PASSO_MAX_MS, Math.max(0, Number(p.ms) || 0)) };
  });
}

const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Espera a janela parar de carregar, até o prazo: página com conexão aberta para sempre não segura a foto. */
async function quieta(wc, ms) { const fim = Date.now() + ms; while (!wc.isDestroyed() && wc.isLoading() && Date.now() < fim) await dormir(50); }

/**
 * Sobe o servidor de captura. Devolve { url, token, stop } ou null se não subir.
 * opts: { BrowserWindow, session, log, portaDoNucleo, resolver }. portaDoNucleo() é lida a cada pedido, inclusive os da página: o
 * núcleo sobe depois da captura e pode trocar de porta; sem ela, ou enquanto não souber, nenhum endereço local abre.
 */
async function iniciar(opts) {
  const { BrowserWindow, session } = opts;
  const portaDoNucleo = opts.portaDoNucleo || (() => undefined);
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

  // ── /captura-url, /extrair e /pixels ──

  /** Janela escondida com sessão, proxy e prazo só dela. Acabou, falhou, cancelou ou passou do prazo: tudo é destruído. */
  async function naJanela({ url, soLocal, largura, altura, tema }, sinal, fazer) {
    const limpar = [];
    let fim = false;
    const aoFim = (f) => { if (fim) { f(); throw falhaHttp(499, "cancelado"); } limpar.push(f); };
    const trabalho = async () => {
      const erros = [];
      const anotar = (t) => { t = String(t).replace(/\s+/g, " ").trim().slice(0, 300); if (t && erros.length < MAX_ERROS && !erros.includes(t)) erros.push(t); };
      const s = session.fromPartition(`${PARTICAO}-${crypto.randomBytes(8).toString("hex")}`, { cache: false });   // sem "persist:": nada vai para o disco
      aoFim(() => { s.closeAllConnections().catch(() => {}); s.clearStorageData().catch(() => {}); });
      s.setPermissionRequestHandler((_w, _p, cb) => cb(false));
      s.setPermissionCheckHandler(() => false);
      s.on("will-download", (e) => e.preventDefault());
      let politica = null;
      if (url !== undefined) {
        const proibidas = [porta];
        politica = criarPolitica({ portaDoNucleo, portasProibidas: proibidas, resolver: opts.resolver, anotar });
        const r = await politica.inicial(url);
        if (!r.ok) throw falhaHttp(403, `endereço recusado: ${r.motivo}`);
        if (soLocal && r.tipo !== "local") throw falhaHttp(400, "passos só em endereço local");
        const filtro = await abrirFiltro(politica);
        aoFim(() => filtro.fechar());
        proibidas.push(filtro.porta);
        // sem "<-loopback>" o Chromium iria direto a localhost, sem passar pelo proxy
        await s.setProxy({ mode: "fixed_servers", proxyRules: `127.0.0.1:${filtro.porta}`, proxyBypassRules: "<-loopback>" });
        // certificado feito em casa só é aceito no servidor local do projeto
        s.setCertificateVerifyProc((q, cb) => cb(politica.local && [...LOCAIS.keys()].map(semColchetes).includes(semColchetes(q.hostname)) ? 0 : -3));
      }
      s.webRequest.onBeforeRequest((d, cb) => {
        if (/^(data|blob):/i.test(d.url)) return cb({ cancel: false });
        if (!politica) return cb({ cancel: true });
        politica.pedido(d).then((r) => cb({ cancel: !r.ok }), () => cb({ cancel: true }));
      });
      // o que não carregou não aparece no console-message; a janela em si é assunto de abrir()
      s.webRequest.onCompleted((d) => { if (d.statusCode >= 400 && d.resourceType !== "mainFrame") anotar(`${paraMostrar(d.url)} respondeu ${d.statusCode}`); });
      s.webRequest.onErrorOccurred((d) => { if (d.resourceType !== "mainFrame" && !/ERR_(ABORTED|BLOCKED_BY_CLIENT)/.test(d.error)) anotar(`${paraMostrar(d.url)} não carregou: ${d.error}`); });
      if (fim) throw falhaHttp(499, "cancelado");
      const w = new BrowserWindow({
        show: false, width: largura, height: altura, useContentSize: true, paintWhenInitiallyHidden: true, skipTaskbar: true,
        webPreferences: { session: s, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, backgroundThrottling: false, spellcheck: false, disableDialogs: true, webviewTag: false },
      });
      aoFim(() => { if (!w.isDestroyed()) w.destroy(); });
      const wc = w.webContents;
      w.removeMenu();                          // atalho digitado num passo não aciona o menu do app
      wc.setAudioMuted(true);
      wc.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");   // WebRTC não passa por webRequest nem pelo proxy
      wc.setWindowOpenHandler((d) => { anotar(`a página quis abrir outra janela: ${paraMostrar(d.url)}`); return { action: "deny" }; });
      const soWeb = (e) => { if (!/^(https?|about|blob|data):/i.test(e.url)) { anotar(`navegação recusada: ${paraMostrar(e.url)}`); e.preventDefault(); } };   // mailto:, ms-settings:, armes:
      wc.on("will-navigate", soWeb); wc.on("will-frame-navigate", soWeb); wc.on("will-redirect", soWeb);
      wc.on("select-client-certificate", (e, _u, _l, cb) => { e.preventDefault(); cb(); });   // sem isto o Electron entrega o primeiro certificado da máquina
      wc.on("console-message", (e) => { if (e.level === "error" && !e.message.includes("ERR_BLOCKED_BY_CLIENT")) anotar(e.message + (e.sourceId ? ` (${paraMostrar(e.sourceId)}${e.lineNumber ? ":" + e.lineNumber : ""})` : "")); });
      const caiu = new Promise((_ok, falha) => {
        wc.once("render-process-gone", (_e, d) => falha(falhaHttp(502, `a página derrubou o navegador (${d.reason})`)));
        w.once("closed", () => falha(falhaHttp(502, "a página fechou a janela")));
      });
      caiu.catch(() => {});
      return Promise.race([caiu, (async () => {
        await wc.loadURL("about:blank");       // os comandos abaixo só respondem com uma página aberta
        // com alguém recebendo os quadros a janela escondida continua desenhando; sem isto a animação para e a foto pode sair com a tela de antes
        wc.beginFrameSubscription(true, () => {});
        const cdp = wc.debugger;
        cdp.attach("1.3");
        await cdp.sendCommand("Page.enable");
        // tamanho exato mesmo quando a tela da máquina é menor; :focus e teclado valem numa janela que nunca tem o foco
        await cdp.sendCommand("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: 1, mobile: false });
        await cdp.sendCommand("Emulation.setScrollbarsHidden", { hidden: largura < 600 });
        await cdp.sendCommand("Emulation.setFocusEmulationEnabled", { enabled: true });
        // vale só para esta janela, que morre no fim do pedido: a captura seguinte volta ao tema da máquina
        if (tema) await cdp.sendCommand("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: TEMAS[tema] }] });
        // nada de janela do sistema aparecendo na tela de quem usa o app; e window.close() destruiria esta janela no meio da foto
        await cdp.sendCommand("Page.setInterceptFileChooserDialog", { enabled: true });
        await cdp.sendCommand("Page.addScriptToEvaluateOnNewDocument", { source: "window.print=window.close=()=>{};for(const n of ['showOpenFilePicker','showSaveFilePicker','showDirectoryPicker'])if(n in window)window[n]=()=>Promise.reject(new DOMException('','AbortError'));" });
        const chamar = async (fn, ...dados) => {
          const { frameTree } = await cdp.sendCommand("Page.getFrameTree");
          const { executionContextId } = await cdp.sendCommand("Page.createIsolatedWorld", { frameId: frameTree.frame.id, worldName: "armes" });
          const r = await cdp.sendCommand("Runtime.callFunctionOn", { executionContextId, functionDeclaration: String(fn), arguments: dados.map((value) => ({ value })), returnByValue: true, awaitPromise: true });
          if (r.exceptionDetails) throw new Error(`o script de leitura falhou: ${String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split("\n")[0].slice(0, 200)}`);
          return r.result.value;
        };
        return fazer({ w, wc, cdp, politica, erros, anotar, chamar, largura, altura });
      })()]);
    };
    try {
      return await new Promise((ok, falha) => {
        const parar = () => falha(sinal.reason?.name === "TimeoutError" ? falhaHttp(504, `passou de ${Math.round(PRAZO_MS / 1000)} s`) : falhaHttp(499, "cancelado"));
        if (sinal.aborted) return parar();
        sinal.addEventListener("abort", parar, { once: true });
        trabalho().then(ok, falha);
      });
    } finally {
      fim = true;
      while (limpar.length) try { limpar.pop()(); } catch (e) { log("limpeza: " + (e && e.message)); }
    }
  }

  /** Abre o endereço e espera assentar. Página que não abriu é erro, nunca uma foto em branco. Devolve o código HTTP. */
  async function abrir({ wc, politica, anotar }, url) {
    let falha = null, codigo = null;
    wc.on("did-fail-load", (_e, cod, desc, _u, janela) => { if (janela && cod !== -3) falha = desc || String(cod); });   // -3: uma navegação tomou o lugar da outra
    wc.on("did-navigate", (_e, _u, http) => { codigo = http; if (http >= 400) anotar(`a página respondeu ${http}`); });
    const fim = Date.now() + ESPERA_CARGA_MS;
    await Promise.race([wc.loadURL(url).catch(() => {}), dormir(ESPERA_CARGA_MS)]);
    await quieta(wc, fim - Date.now());
    if (politica.recusa) throw falhaHttp(403, `endereço recusado: ${politica.recusa}`);
    const conexao = politica.falhas.get(new URL(url).host);
    if (falha || (codigo === null && conexao)) throw falhaHttp(502, `a página não abriu: ${conexao === "ECONNREFUSED" ? `nada responde em ${new URL(url).host}` : conexao || falha}`);
    if (codigo === null) throw falhaHttp(502, wc.isLoading() ? `a página não respondeu em ${ESPERA_CARGA_MS / 1000} s` : "a página não abriu: resposta vazia ou arquivo para baixar");
    await dormir(ESPERA_DEPOIS_MS);
    return codigo;
  }

  /** Voltar e recarregar trocam a página: o que não abriu é passo que falhou, nunca uma foto em branco. Devolve o motivo quando não deu. */
  async function navegar({ wc, politica }, acao) {
    const historico = wc.navigationHistory;
    if (acao === "voltar" && !historico.canGoBack()) return "não há página anterior";
    let comecou = false, segurou = false, falha = null;
    const ouvir = {
      "did-start-navigation": (e) => { if (e.isMainFrame) comecou = true; },
      "will-prevent-unload": () => { segurou = true; },
      "did-fail-load": (_e, cod, desc, _u, janela) => { if (janela && cod !== -3) falha = desc || String(cod); },
    };
    for (const [evento, f] of Object.entries(ouvir)) wc.on(evento, f);
    try {
      const fim = Date.now() + ESPERA_ALVO_MS;
      if (acao === "voltar") historico.goBack(); else wc.reload();
      while (!comecou && !segurou && Date.now() < fim) await dormir(50);
      if (segurou) return "a página pediu para confirmar a saída (beforeunload), e continua aberta";
      if (!comecou) return acao === "voltar" ? "a página não voltou" : "a página não recarregou: se ela veio do envio de um formulário, o navegador pede confirmação";
      await quieta(wc, ESPERA_CARGA_MS);
      return falha ? `a página não abriu: ${politica.falhas.has(lerUrl(wc.getURL())?.host) ? `nada responde em ${lerUrl(wc.getURL()).host}` : falha}` : undefined;
    } finally {
      for (const [evento, f] of Object.entries(ouvir)) wc.off(evento, f);
    }
  }

  /** Roda um passo. Devolve o motivo quando não deu. */
  async function rodarPasso(j, p) {
    const { wc, cdp, politica, chamar } = j;
    const naPropriaPagina = () => politica.local && lerUrl(wc.getURL())?.origin === politica.local;
    if (!naPropriaPagina()) return "a página saiu do endereço local";
    const tentar = async (modo, ms, texto) => {   // tela que ainda está montando: insiste até o prazo
      const fim = Date.now() + ms;
      for (;;) {
        const r = await chamar(agirNaPagina, modo, p.alvo ?? "", texto ?? "").catch((e) => ({ ausente: true, motivo: e.message }));   // navegou no meio: o mundo isolado morre junto
        if (!(r.ausente || r.motivo) || Date.now() >= fim) return r;
        await dormir(100);
        if (!naPropriaPagina()) return { motivo: "a página saiu do endereço local" };
      }
    };
    const apertar = async (t) => { await cdp.sendCommand("Input.dispatchKeyEvent", { type: t.text ? "keyDown" : "rawKeyDown", ...t }); await cdp.sendCommand("Input.dispatchKeyEvent", { type: "keyUp", ...t, text: undefined }); };
    let r = {};
    if (p.acao === "esperar") {
      if (p.alvo) r = await tentar("existe", p.ms || ESPERA_ALVO_MS); else await dormir(p.ms || 500);
      return r.motivo;
    }
    if (p.acao === "voltar" || p.acao === "recarregar") return navegar(j, p.acao);
    if (p.acao === "clicar") {
      r = await tentar("clicar", ESPERA_ALVO_MS);
      if (r.motivo) return r.motivo;
      const em = { x: r.x, y: r.y };
      await cdp.sendCommand("Input.dispatchMouseEvent", { type: "mouseMoved", ...em });
      await cdp.sendCommand("Input.dispatchMouseEvent", { type: "mousePressed", ...em, button: "left", clickCount: 1 });
      await cdp.sendCommand("Input.dispatchMouseEvent", { type: "mouseReleased", ...em, button: "left", clickCount: 1 });
    } else if (p.acao === "digitar") {
      r = await tentar("campo", ESPERA_ALVO_MS, p.texto);
      if (r.motivo) return r.motivo;
      if (!r.feito) { if (p.texto) await cdp.sendCommand("Input.insertText", { text: p.texto }); else await apertar(teclaDoPasso("Backspace")); }
    } else if (p.acao === "tecla") {
      if (p.alvo) r = await tentar("foco", ESPERA_ALVO_MS);
      if (r.motivo) return r.motivo;
      await apertar(teclaDoPasso(p.texto));
    } else {
      r = await tentar("rolar", ESPERA_ALVO_MS);
      if (r.motivo) return r.motivo;
    }
    await dormir(ESPERA_ROLAR_MS);
    await quieta(wc, ESPERA_ALVO_MS);
    return undefined;
  }

  async function foto({ wc, largura, altura }) {
    // a primeira foto de um processo recém-aberto às vezes falha (VizSentEmptyBitmap); a segunda sai
    const img = await wc.capturePage().catch(() => dormir(300).then(() => wc.capturePage())), t = img.getSize();
    if (!t.width || !t.height) throw new Error("a captura saiu vazia");
    return (t.width === largura && t.height === altura ? img : img.resize({ width: largura, height: altura, quality: "good" })).toPNG().toString("base64");
  }

  async function capturarUrl(p, sinal) {
    const largura = Math.round(Number(p.largura) || 1440), altura = Math.round(Number(p.altura) || 900), url = String(p.url ?? "");
    if (largura < LIMITES.largura[0] || largura > LIMITES.largura[1] || altura < LIMITES.altura[0] || altura > LIMITES.altura[1]) throw falhaHttp(400, "tamanho fora dos limites");
    if (p.tema !== undefined && !Object.hasOwn(TEMAS, p.tema)) throw falhaHttp(400, "tema é claro ou escuro");
    const passos = conferirPassos(p.passos);
    return naJanela({ url, soLocal: passos.length > 0, largura, altura, tema: p.tema }, sinal, async (j) => {
      await abrir(j, url);
      j.wc.navigationHistory.clear();   // a janela nasceu em about:blank, e voltar não pode levar para lá
      let passoQueFalhou;
      for (const [i, passo] of passos.entries()) {
        const motivo = await rodarPasso(j, passo);
        if (motivo) { passoQueFalhou = { n: i + 1, motivo }; break; }
      }
      if (passos.length) await dormir(ESPERA_DEPOIS_MS);
      const alturaTotal = Math.max(altura, Math.min(1e6, Number(await j.chamar(function () { return Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0); })) || 0));
      const partes = [];
      if (!p.paginaInteira) partes.push({ n: 1, png: await foto(j) });
      else for (let n = 1; n <= Math.min(MAX_PARTES, Math.ceil(alturaTotal / altura)); n++) {
        // a última parte encosta no fim, sem faixa vazia
        await j.chamar(function (y) { scrollTo({ top: y, behavior: "instant" }); }, Math.min((n - 1) * altura, alturaTotal - altura));
        await dormir(ESPERA_ROLAR_MS);
        partes.push({ n, png: await foto(j) });
      }
      return { url: j.wc.getURL(), titulo: j.wc.getTitle().slice(0, 300), alturaTotal, partes, erros: j.erros, ...(passoQueFalhou ? { passoQueFalhou } : {}) };
    });
  }

  async function extrair(p, sinal) {
    const url = String(p.url ?? "");
    return naJanela({ url, largura: 1440, altura: 900 }, sinal, async (j) => {
      const codigo = await abrir(j, url);
      if (codigo >= 400) throw falhaHttp(502, `o site respondeu ${codigo}`);   // o visual de uma página de erro não serve de referência
      const dados = await j.chamar(extrairDaPagina);
      const nomes = await j.cdp.sendCommand("Runtime.evaluate", { expression: `${JSON.stringify(Object.keys(GLOBAIS))}.filter((n) => { try { return typeof window[n] !== "undefined" && !(window[n] instanceof Element); } catch { return false; } })`, returnByValue: true }).then((r) => r.result.value, () => []);
      const globais = Array.isArray(nomes) ? nomes.filter((n) => Object.hasOwn(GLOBAIS, n)).map((n) => GLOBAIS[n]) : [];
      return { url: j.wc.getURL(), titulo: j.wc.getTitle().slice(0, 300), ...dados, bibliotecas: [...new Set([...dados.bibliotecas, ...globais])] };
    });
  }

  async function pixels(p, sinal) {
    if (!MIMES.has(p.mime)) throw falhaHttp(415, "só png, jpeg, webp, gif ou avif");
    if (typeof p.base64 !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(p.base64)) throw falhaHttp(400, "a imagem precisa vir em base64");
    return naJanela({ largura: 320, altura: 320 }, sinal, async ({ wc }) => {
      const dados = [p.mime, p.base64, LADO_MAX, PIXELS_MAX];
      const r = await wc.executeJavaScript(`(${decodificarNaPagina})(...${JSON.stringify(dados)})`).catch((e) => { throw falhaHttp(422, String(e && e.message).slice(0, 200)); });
      const { rgba, ...medidas } = r;
      return { binario: Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), medidas };
    });
  }
  const ROTAS = new Map([["/captura-url", { fazer: capturarUrl, corpo: CORPO_MAX }], ["/extrair", { fazer: extrair, corpo: CORPO_MAX }], ["/pixels", { fazer: pixels, corpo: CORPO_PIXELS_MAX }]]);
  const parou = new AbortController();   // stop(): solta quem estiver no meio

  let porta = 0;
  const srv = http.createServer(async (req, res) => {
    const erro = (st, m) => { if (!res.headersSent) res.writeHead(st, { "content-type": "text/plain; charset=utf-8" }); res.end(m); };
    try {
      // só o núcleo: sem Origin (página nenhuma), com o token, só POST nas rotas conhecidas
      if (req.headers.origin) return erro(403, "origem recusada");
      const t = String(req.headers["x-armes-captura"] || "");
      if (t.length !== token.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(token))) return erro(401, "token inválido");
      const rota = ROTAS.get(req.url);
      if (req.method === "POST" && rota) {
        const desistiu = new AbortController();   // quem pediu foi embora: não segura a fila
        res.on("close", () => { if (!res.writableFinished) desistiu.abort(); });
        const corpo = await lerCorpo(req, rota.corpo);
        if (!corpo || typeof corpo !== "object") return erro(400, "JSON inválido");
        const feito = await (fila = fila.catch(() => {}).then(() => rota.fazer(corpo, AbortSignal.any([parou.signal, desistiu.signal, AbortSignal.timeout(PRAZO_MS)]))));
        const b = feito.binario ?? Buffer.from(JSON.stringify(feito));
        res.writeHead(200, { "content-type": feito.binario ? "application/octet-stream" : "application/json", "content-length": String(b.length), ...(feito.medidas ? { "x-armes-imagem": JSON.stringify(feito.medidas) } : {}) });
        return res.end(b);
      }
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
  porta = await new Promise((ok) => {
    srv.once("error", () => ok(0));
    srv.listen(0, "127.0.0.1", () => ok(srv.address().port));
  });
  if (!porta) { log("não consegui abrir a porta: sem captura de tela"); return null; }
  return {
    url: `http://127.0.0.1:${porta}`,
    token,
    stop() { parou.abort(); try { srv.close(); } catch { /* já fechado */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* segue */ } },
  };
}

module.exports = { iniciar, PARTICAO, enderecoPermitido, criarPolitica, abrirFiltro };
