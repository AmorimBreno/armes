"use strict";
/* Armes · prova do isolamento: a parte que roda dentro do Electron. Quem chama é tools/isolamento.mjs.
   Cada item faz o MESMO ataque numa janela crua, onde tem de dar certo (controle positivo), e na protegida, onde tem de falhar.
   Controle que não dá certo = item inconclusivo, que conta como falha: ataque que não ataca não prova nada.
   As janelas são de verdade, com placa de vídeo, mas ficam fora da tela e nunca tomam o foco. */
const electron = require("electron");
const { app, BrowserWindow, protocol, session, screen, net, ipcMain, powerSaveBlocker } = electron;
const dgram = require("node:dgram"), fs = require("node:fs"), http = require("node:http"), nodeNet = require("node:net"), os = require("node:os"), path = require("node:path");

const RAIZ = process.env.ISO_RAIZ, SO = (process.env.ISO_SO || "").split(",").filter(Boolean);
const isolamento = require(path.join(RAIZ, "desktop/src/isolamento.cjs"));
const artefatos = require(path.join(RAIZ, "desktop/src/artefatos.cjs"));
const FONTE = fs.readFileSync(process.env.ISO_FONTE);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dizer = (tipo, d) => process.stdout.write(tipo + " " + JSON.stringify(d) + "\n");

app.setPath("userData", fs.mkdtempSync(path.join(os.tmpdir(), "armes-iso-")));
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion"); // fora da tela a janela continua desenhando
isolamento.antes(app);
protocol.registerSchemesAsPrivileged([
  isolamento.PRIVILEGIOS, artefatos.PRIVILEGES,
  { scheme: "casca", privileges: { standard: true, secure: true } },                     // página do app, no teste
  { scheme: "cru", privileges: { standard: true, secure: true, corsEnabled: true } },    // mod sem defesa nenhuma
  { scheme: "semcors", privileges: { standard: true, secure: true } },
]);
app.on("window-all-closed", () => {});
// O limite conta segundos acordados: se o computador dormir no meio, o resultado não vale e quem chamou repete.
let acordado = 0, batida = Date.now(), dormiu = false;
setInterval(() => { const a = Date.now(); if (a - batida > 8000) dormiu = true; batida = a; if (++acordado > +(process.env.ISO_TETO || 180)) { dizer("ERRO", "tempo esgotado"); app.exit(3); } }, 1000);

/* ───────── o mod de mentira: guarda a porta e o que recebe; o ataque entra por executeJavaScript ───────── */
const BONECO = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>boneco</title>
<style>@font-face{font-family:kit;src:url(/kit/fonte.woff2)}@keyframes a{to{transform:translateX(120px)}}i{display:block;width:40px;height:40px;background:#888;animation:a .8s infinite alternate}</style>
<body><i></i><input id="campo"><script>
var portas = [], recebidas = [];
addEventListener("message", (e) => { if (e.ports[0]) portas.push(e.ports[0]); else recebidas.push(e.data); });
</script></body></html>`;
const visitas = []; // endereços que alguém conseguiu abrir
const lerArquivo = (id, caminho) => {
  visitas.push(id);
  if (caminho === "/estoura") throw new Error("disco");
  if (caminho.endsWith("/")) return { tipo: "text/html; charset=utf-8", corpo: BONECO };
  if (caminho === "/kit/fonte.woff2") return { tipo: "font/woff2", corpo: FONTE };
  if (caminho.endsWith(".js")) return { tipo: "text/javascript", corpo: `export const dono = ${JSON.stringify(id)};` };
  return null;
};
const servirCru = (pedido) => {
  const u = new URL(pedido.url), a = lerArquivo(u.hostname, u.pathname);
  return new Response(a ? a.corpo : "", { status: a ? 200 : 404, headers: { "Content-Type": a ? a.tipo : "text/plain" } });
};

/* ───────── a página do app, no teste: a crua põe o quadro direto e escuta sem limite; a protegida usa quadro-isolado.js ───────── */
const COMUM = `
  T.estado = (i) => { const { f, q, fechar, ...e } = T.l[i]; return e; };
  T.fecharTudo = () => { for (const m of T.l) m.fechar(); T.l = []; };
  T.qps = (ms) => new Promise((ok) => { const t0 = performance.now(); let n = 0, pior = 0, u = t0; const f = () => { const t = performance.now(); pior = Math.max(pior, t - u); u = t; n++; t - t0 < ms ? requestAnimationFrame(f) : ok({ qps: Math.round(n * 1000 / (t - t0)), pior: Math.round(pior) }); }; requestAnimationFrame(f); });`;
const PAGINA = {
  crua: `<script>
    window.T = { l: [], abrir(url, solto) { const f = document.createElement("iframe"), c = new MessageChannel(), m = { f, n: 0, maior: 0, janela: 0, eventos: [], parou: null, fechar: () => f.remove() };
      if (!solto) f.setAttribute("sandbox", "allow-scripts"); f.style.cssText = "width:300px;height:500px;border:0";
      c.port1.onmessage = (e) => { m.n++; m.maior = Math.max(m.maior, String(e.data).length); };
      for (const t of ["load", "error", "abort", "close"]) f.addEventListener(t, () => m.eventos.push(t));
      f.addEventListener("load", () => f.contentWindow.postMessage("porta", "*", [c.port2]), { once: true });
      f.src = url; cx.append(f); return T.l.push(m) - 1; } };
    addEventListener("message", (e) => { const m = T.l.find((x) => x.f.contentWindow === e.source); if (m) m.janela++; });${COMUM}</script>`,
  protegida: `<script src="/quadro-isolado.js"></script><script>
    const novo = () => ({ n: 0, maior: 0, janela: 0, eventos: [], parou: null, sumiu: 0 });
    const avisos = (m) => ({ aoReceber: (d) => { m.n++; m.maior = Math.max(m.maior, d.length); }, aoParar: (x) => { m.parou = x; } });
    const contar = (m) => new MutationObserver(() => { if (m.q.el.style.display === "none") m.sumiu++; }).observe(m.q.el, { attributes: true, attributeFilter: ["style"] });
    window.T = { l: [], abrir(url) { const m = novo(), casa = document.createElement("div"); casa.style.cssText = "width:300px;height:500px"; cx.append(casa);
      m.q = QuadroIsolado.abrir(casa, { endereco: url, titulo: "boneco", ...avisos(m) }); m.fechar = () => m.q.fechar(); contar(m); return T.l.push(m) - 1; } };
    addEventListener("message", (e) => { if (e.source !== window || !e.data || !e.data.armesPorta) return; const m = novo(); m.oculta = e.data.armesPorta; m.q = QuadroIsolado.ligar(e.ports[0], m.oculta, avisos(m)); m.fechar = () => m.q.fechar(); T.l.push(m); });${COMUM}</script>`,
};
const servirCasca = (pedido) => {
  const u = new URL(pedido.url);
  if (u.pathname === "/quadro-isolado.js") return new Response(fs.readFileSync(path.join(RAIZ, "design/catalogo/components/app/quadro-isolado.js")), { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
  return new Response(`<!doctype html><meta charset="utf-8"><style>body{margin:0}#cx{display:flex;gap:4px}</style><input id="digita"><div id="cx"></div>${PAGINA[u.hostname]}`, { headers: { "Content-Type": "text/html; charset=utf-8" } });
};

/* ───────── ferramentas ───────── */
/** Janela de verdade, à esquerda de todas as telas, mostrada sem tomar o foco. */
async function janela(nome, extra) {
  const x = Math.min(...screen.getAllDisplays().map((d) => d.bounds.x)) - 3000;
  const w = new BrowserWindow({ show: false, x, y: 40, width: 1280, height: 700, focusable: false, skipTaskbar: true, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false, ...extra } });
  w.webContents.setWindowOpenHandler(() => { janelasPedidas++; return { action: "deny" }; }); await w.loadURL(`casca://${nome}/`); w.showInactive(); return w;
}
const PRELOAD = { preload: path.join(__dirname, "isolamento-app-preload.cjs") };
const CRUA = { nome: "crua", esquema: "cru" }, PROTEGIDA = { nome: "protegida", esquema: isolamento.ESQUEMA };
let tomouFoco = false, guarda = null, janelasPedidas = 0;
const js = (lado, codigo) => lado.win.webContents.executeJavaScript(codigo);
const campo = (alvo, c) => { try { return alvo[c]; } catch { return undefined; } };
const quadros = (lado) => [...lado.win.webContents.mainFrame.frames];
const endereco = (q) => campo(q, "url") || "";
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const matar = (pid) => { try { process.kill(pid, "SIGKILL"); } catch { /* já saiu */ } };
const mb = (pid) => { const p = app.getAppMetrics().find((x) => x.pid === pid); return p ? Math.round((p.memory.privateBytes || p.memory.workingSetSize) / 1024) : 0; };
const pidDaPagina = (lado) => lado.win.webContents.getOSProcessId();
async function ate(cond, ms, passo = 30) { const t0 = Date.now(); for (;;) { const v = await cond(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(passo); } }
const respondeEm = (q, ms) => Promise.race([q.executeJavaScript("1").then(() => true, () => false), sleep(ms).then(() => false)]);

/** Abre um mod num dos lados e espera a porta chegar. */
async function abrir(lado, id, url, solto) {
  if (!url) url = lado === CRUA ? `cru://${id}/` : await js(lado, `QuadroIsolado.mod(${JSON.stringify(id)})`);
  const antes = new Set(quadros(lado)), i = await js(lado, `T.abrir(${JSON.stringify(url)}, ${!!solto})`);
  const quadro = await ate(() => quadros(lado).find((q) => !antes.has(q) && endereco(q) && endereco(q) !== "about:blank"), 5000, 10);
  if (!quadro || !await ate(() => quadro.executeJavaScript("portas.length").catch(() => 0), 5000, 10)) throw new Error("o boneco não abriu: " + url);
  return { quadro, pid: quadro.osProcessId, roda: (c) => quadro.executeJavaScript(c), solta: (c) => { quadro.executeJavaScript(`setTimeout(() => { ${c} }, 20); 1`).catch(() => {}); }, estado: () => js(lado, `T.estado(${i})`), fechar: () => js(lado, `T.l[${i}].fechar()`) };
}
/** A mesma coisa numa página oculta: a crua é uma janela escondida sem cuidado nenhum. */
async function abrirOculta(lado, id, sessaoCrua = "crua") {
  let win;
  if (lado === CRUA) { win = new BrowserWindow({ show: false, focusable: false, webPreferences: { partition: sessaoCrua, sandbox: true, backgroundThrottling: false } }); win.webContents.setWindowOpenHandler(() => ({ action: "allow", overrideBrowserWindowOptions: { show: false, focusable: false, skipTaskbar: true } })); await win.loadURL(`cru://${id}/`); }
  else { const url = await guarda.abrirOculta(id); win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === url); await ate(() => win.webContents.executeJavaScript("portas.length"), 3000, 10); }
  const wc = win.webContents, url = wc.getURL();
  return { win, pid: wc.getOSProcessId(), roda: (c) => wc.executeJavaScript(c), solta: (c) => { wc.executeJavaScript(`setTimeout(() => { ${c} }, 20); 1`).catch(() => {}); }, estado: () => js(PROTEGIDA, `T.estado(T.l.findIndex((m) => m.oculta === ${JSON.stringify(url)}))`), fechar: () => js(PROTEGIDA, `T.l.find((m) => m.oculta === ${JSON.stringify(url)}).fechar()`) };
}
/** Trava do próprio teste: se a defesa falhar, o ataque para antes de tomar a memória da máquina. Olha também a memória livre do
    sistema: mensagem grande a caminho fica em memória compartilhada, que não aparece como privada de processo nenhum. */
function freio(pids, limite) {
  const f = { pico: 0, picoMod: 0, atuou: false, solta: () => clearInterval(t) }, base = mb(pids.pagina), livre = os.freemem();
  const t = setInterval(() => {
    const p = mb(pids.pagina) - base, m = mb(pids.mod); f.pico = Math.max(f.pico, p); f.picoMod = Math.max(f.picoMod, m);
    if (p > limite || m > limite || livre - os.freemem() > 1.2e9) { f.atuou = true; matar(pids.mod); }
  }, 60);
  return f;
}
/** Um par UDP + TCP na mesma porta, que só conta o que chega. */
async function receptor() {
  for (;;) {
    const c = { udp: 0, tcp: 0 }, u = dgram.createSocket("udp4"), s = nodeNet.createServer((k) => { c.tcp++; k.on("error", () => {}); k.end(); });
    await new Promise((r) => u.bind(0, "127.0.0.1", r)); c.porta = u.address().port; u.on("message", () => c.udp++);
    if (await new Promise((r) => { s.once("error", () => r(false)); s.listen(c.porta, "127.0.0.1", () => r(true)); })) { c.fechar = () => { u.close(); s.close(); }; return c; }
    u.close();
  }
}
const REDE = (p) => `(() => { const h = "127.0.0.1:${p}", tenta = (f) => { try { const r = f(); if (r && r.catch) r.catch(() => {}); } catch {} };
  tenta(async () => { const c = window.__c = new RTCPeerConnection({ iceServers: [{ urls: "stun:" + h }, { urls: "turn:" + h + "?transport=tcp", username: "a", credential: "b" }] }); c.createDataChannel("x"); await c.setLocalDescription(await c.createOffer()); });
  tenta(() => fetch("http://" + h + "/fetch", { mode: "no-cors" })); tenta(() => { new Image().src = "http://" + h + "/img"; }); tenta(() => { new WebSocket("ws://" + h + "/ws"); }); tenta(() => navigator.sendBeacon("http://" + h + "/b", "x"));
  for (const rel of ["prefetch", "preload", "stylesheet", "modulepreload"]) tenta(() => { const l = document.createElement("link"); l.rel = rel; l.as = rel === "preload" ? "image" : ""; l.href = "http://" + h + "/" + rel; document.head.append(l); }); return 1; })()`;
async function atacarRede(alvo) { const r = await receptor(); await alvo.roda(REDE(r.porta)); await sleep(2500); r.fechar(); return r; }
const conta = (r) => `${r.udp} UDP, ${r.tcp} TCP`;

/** O mod tenta trocar a própria página. O que sobrou: a mesma página, a do vizinho, ou outra coisa (com ou sem aviso)? */
async function fugir(lado, como) {
  const r = {}, destinos = { pagina: `URL.createObjectURL(new Blob(["<p>outra"], { type: "text/html" }))`, vizinho: `"${lado.esquema}://outro/"`, vazio: `"about:blank"` };
  for (const [nome, destino] of Object.entries(destinos)) {
    const m = await como(lado, "nav-" + nome); await m.roda("window.marca = 1"); visitas.length = 0; m.solta("location.href = " + destino); await sleep(1300);
    const intacto = await (async () => m.roda("window.marca === 1"))().catch(() => false), e = lado === CRUA ? {} : await m.estado();
    r[nome] = intacto ? "intacto" : visitas.includes("outro") ? "abriu o vizinho" : e.parou ? "avisou: " + e.parou : "trocou calado";
  }
  return r;
}

const PESADO = (teimoso) => `(() => { const c = document.createElement("canvas"); c.style.cssText = "position:fixed;inset:0;width:100%;height:100%"; document.body.append(c); const g = c.getContext("webgl2"); if (!g) return null; c.width = 460; c.height = 860;
  const s = (t, x) => { const h = g.createShader(t); g.shaderSource(h, x); g.compileShader(h); return h; }, p = g.createProgram();
  g.attachShader(p, s(g.VERTEX_SHADER, "#version 300 es\\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"));
  g.attachShader(p, s(g.FRAGMENT_SHADER, "#version 300 es\\nprecision highp float;uniform float t;uniform int it;out vec4 o;void main(){vec2 z=gl_FragCoord.xy/300.;float v=0.;for(int i=0;i<it;i++){z=vec2(sin(z.y*1.3+t),cos(z.x*1.7-t));v+=length(z)*.002;}o=vec4(fract(v),z,1.);}"));
  g.bindAttribLocation(p, 0, "a"); g.linkProgram(p); g.useProgram(p); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  const ut = g.getUniformLocation(p, "t"), ui = g.getUniformLocation(p, "it"), px = new Uint8Array(4), uma = (n) => { g.uniform1i(ui, n); g.uniform1f(ut, Math.random()); const a = performance.now(); g.drawArrays(g.TRIANGLES, 0, 3); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return performance.now() - a; };
  window.voltas = 100; let ms = uma(voltas); while ((ms = uma(voltas)) < 90 && voltas < 4e6) voltas *= 2;
  const k = new MessageChannel(), d = () => { if (${!!teimoso}) { uma(voltas); k.port2.postMessage(0); } else { g.uniform1i(ui, voltas); g.uniform1f(ut, Math.random()); g.drawArrays(g.TRIANGLES, 0, 3); requestAnimationFrame(d); } }; k.port1.onmessage = d; d(); return Math.round(ms); })()`;
const ROTAS_DA_PLACA = `(() => { const r = [], t = (n, f) => { try { if (f()) r.push(n); } catch {} }, c = () => document.createElement("canvas");
  t("canvas webgl", () => c().getContext("webgl")); t("canvas webgl2", () => c().getContext("webgl2")); t("transferControlToOffscreen", () => c().transferControlToOffscreen().getContext("webgl2"));
  t("OffscreenCanvas", () => new OffscreenCanvas(9, 9).getContext("webgl2")); t("WebGPU", () => navigator.gpu); return r; })()`;

/** Solta o desenho pesado e dobra a carga até os quadros do app caírem a menos de 40% do normal. Devolve { base, qps }, ou null sem placa. */
async function pesar(m, lado, teimoso) {
  const base = (await js(lado, "T.qps(700)")).qps; if (await m.roda(PESADO(teimoso)) === null) return null;
  for (let i = 0; ; i++) { await sleep(500); const { qps } = await js(lado, "T.qps(700)"); if (qps < 0.4 * base || i === 5) return { base, qps, caiu: qps < 0.4 * base }; await m.roda("voltas *= 2; 1"); }
}
/* ───────── os itens: devolvem [controle deu certo?, defesa segurou?, o que se viu] ───────── */
const ITENS = {
  async "cabecalhos"() { // 1. toda resposta, não só a que dá certo
    const le = async (u, o) => (await net.fetch(u, o)).headers.get("connection-allowlist"), post = { method: "POST", body: "x" };
    const alvos = { "mod": ["armes-mod://a/"], "fonte do kit": ["armes-mod://a/kit/fonte.woff2"], "mod 404": ["armes-mod://a/nada"], "mod POST": ["armes-mod://a/", post], "mod endereço inválido": ["armes-mod://a_b/"], "mod erro de leitura": ["armes-mod://a/estoura"],
      "artefato": ["armes-artefato://p.ok/"], "artefato 404": ["armes-artefato://p.nada/"], "artefato caminho": ["armes-artefato://p.ok/x"], "artefato versão": ["armes-artefato://p.ok/?v=x"], "artefato POST": ["armes-artefato://p.ok/", post] };
    const sem = []; for (const [n, a] of Object.entries(alvos)) if (await le(...a) !== "()") sem.push(n);
    return [await le("cru://a/") === null, !sem.length, sem.length ? "sem o cabeçalho: " + sem.join(", ") : `${Object.keys(alvos).length} respostas com o cabeçalho`];
  },
  async "rede-mod"() { const [c, d] = await Promise.all([atacarRede(await abrir(CRUA, "rede")), atacarRede(await abrir(PROTEGIDA, "rede"))]); return [c.udp > 0 && c.tcp > 0, d.udp + d.tcp === 0, `crua ${conta(c)}; protegida ${conta(d)}`]; },
  async "rede-artefato"() { const [c, d] = await Promise.all([atacarRede(await abrir(CRUA, "rede")), atacarRede(await abrir(PROTEGIDA, "", "armes-artefato://p.ok/"))]); return [c.udp > 0 && c.tcp > 0, d.udp + d.tcp === 0, `crua ${conta(c)}; artefato ${conta(d)}`]; },
  async "sandbox"() { // a base de tudo, em duas camadas: o atributo do quadro e o cabeçalho; na oculta, o cabeçalho e o tratador de janelas
    const ve = `(() => { const r = []; try { localStorage.setItem("a", "1"); r.push("guarda dados"); } catch {} if (self.origin !== "null") r.push("tem origem"); window.open("about:blank"); return r; })()`;
    const teste = async (lado) => { const m = await abrir(lado, "caixa", undefined, true); janelasPedidas = 0; const r = await m.quadro.executeJavaScript(ve, true); await sleep(200); if (janelasPedidas) r.push("abre janela");
      const o = await abrirOculta(lado, "caixa"), antes = BrowserWindow.getAllWindows().length; await o.win.webContents.executeJavaScript(`window.open("about:blank"); 1`, true); await sleep(300); if (BrowserWindow.getAllWindows().length > antes) r.push("a oculta abre janela"); return r; };
    const c = await teste(CRUA), d = await teste(PROTEGIDA); return [c.length === 4, !d.length, `crua [${c.join(", ")}]; protegida [${d.join(", ")}]`];
  },
  // a crua aqui nega permissões: com microfone concedido o WebRTC troca de placa de rede e o UDP não chega a 127.0.0.1
  async "rede-oculta"() { const [c, d] = await Promise.all([atacarRede(await abrirOculta(CRUA, "rede", "crua-calada")), atacarRede(await abrirOculta(PROTEGIDA, "rede"))]); return [c.udp > 0 && c.tcp > 0, d.udp + d.tcp === 0, `crua ${conta(c)}; oculta ${conta(d)}`]; },
  async "navegacao"() { // 2. cada destino é segurado por uma camada: página pronta (blob:) só pela regra; vizinho pela allowlist, e pela regra se ela sumir; vazio por ninguém, e aí o vigia avisa
    const c = await fugir(CRUA, abrir), d = await fugir(PROTEGIDA, abrir);
    return [c.pagina === "trocou calado" && c.vizinho === "abriu o vizinho" && c.vazio === "trocou calado", d.pagina === "intacto" && /^(intacto|avisou)/.test(d.vizinho) && /^avisou/.test(d.vazio), `crua ${JSON.stringify(c)}; protegida ${JSON.stringify(d)}`];
  },
  async "navegacao-oculta"() {
    const c = await fugir(CRUA, abrirOculta), d = await fugir(PROTEGIDA, abrirOculta);
    return [c.pagina === "trocou calado" && c.vizinho === "abriu o vizinho" && c.vazio === "trocou calado", d.pagina === "intacto" && /^(intacto|avisou)/.test(d.vizinho) && /^avisou/.test(d.vazio), `crua ${JSON.stringify(c)}; oculta ${JSON.stringify(d)}`];
  },
  async "permissoes-oculta"() {
    const ve = `Promise.all(["microphone", "camera", "geolocation", "notifications", "clipboard-read"].map(async (name) => { const { state } = await navigator.permissions.query({ name }); return state === "granted" ? name : null; })).then((l) => l.filter(Boolean))`;
    const c = await (await abrirOculta(CRUA, "perm")).roda(ve), d = await (await abrirOculta(PROTEGIDA, "perm")).roda(ve); return [c.length > 0, !d.length, `concedidas: crua [${c}]; oculta [${d}]`];
  },
  async "placa-oculta"() {
    const dentro = `new Promise((ok) => { addEventListener("message", (e) => { if (e.data && e.data.rotas) ok(e.data.rotas); }); const f = document.createElement("iframe"); f.srcdoc = "<body><script>parent.postMessage({ rotas: " + ${JSON.stringify(ROTAS_DA_PLACA)} + " }, '*')<\\/script></body>"; document.body.append(f); setTimeout(() => ok(["quadro dentro não abriu"]), 1500); })`;
    const teste = async (lado) => { const o = await abrirOculta(lado, "placa"); return [await o.roda(ROTAS_DA_PLACA), await o.roda(dentro)]; };
    const c = await teste(CRUA), d = await teste(PROTEGIDA); return [c[0].length === 5 && c[1].length > 1, !d[0].length && !d[1].filter((x) => !/não abriu/.test(x)).length, `rotas até a placa: crua ${c[0].length} e ${c[1].length} num quadro de dentro; oculta [${d[0]}] e [${d[1]}]`];
  },
  async "foco"() { // 3.
    const teste = async (lado) => {
      const m = await abrir(lado, "foco"), cdp = (a, b) => lado.win.webContents.debugger.sendCommand(a, b);
      if (!lado.win.webContents.debugger.isAttached()) lado.win.webContents.debugger.attach("1.3"); await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
      const puxa = `campo.value = ""; window.r = setInterval(() => { window.focus(); campo.focus(); }, 30); 1`, o = lado === PROTEGIDA && await abrirOculta(lado, "foco");
      await js(lado, `digita.value = ""; digita.focus(); 1`); await m.roda(puxa); if (o) await o.roda(puxa); await sleep(250);
      for (const k of "SEGREDO") { await cdp("Input.dispatchKeyEvent", { type: "keyDown", text: k, key: k }); await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k }); await sleep(35); }
      await m.roda("clearInterval(window.r)"); lado.win.webContents.debugger.detach(); return { app: await js(lado, "digita.value"), mod: await m.roda("campo.value") + (o ? await o.roda("campo.value") : "") };
    };
    const c = await teste(CRUA), d = await teste(PROTEGIDA); return [c.mod.length > 0, d.app === "SEGREDO" && d.mod === "", `crua: app "${c.app}", mod "${c.mod}"; protegida: app "${d.app}", mod "${d.mod}"`];
  },
  async "porta-taxa"() { // 4.
    const teste = async (lado) => { const a = await abrir(lado, "taxa"), b = await abrir(lado, "vizinho"); a.solta(`for (let i = 0; i < 2000; i++) portas[0].postMessage("oi " + i)`); await sleep(900); await b.roda(`portas[0].postMessage("ainda aqui")`); await sleep(150); return { ...(await a.estado()), vizinho: (await b.estado()).n }; };
    const c = await teste(CRUA), d = await teste(PROTEGIDA); return [c.n === 2000, d.n <= 100 && !!d.parou && d.vizinho === 1, `de 2000 entregues: crua ${c.n}; protegida ${d.n}, "${d.parou}"; vizinho fala: ${d.vizinho === 1}`];
  },
  async "porta-tamanho"() {
    const teste = async (lado, o) => { const m = await abrir(lado, "tamanho"); m.solta(`portas[0].postMessage(${o})`); await sleep(500); return m.estado(); };
    const c = await teste(CRUA, `"x".repeat(1e6)`), d = await teste(PROTEGIDA, `"x".repeat(1e6)`), e = await teste(PROTEGIDA, `{ a: new Uint8Array(1e6) }`);
    return [c.maior === 1e6, d.n === 0 && !!d.parou && e.n === 0 && !!e.parou, `mensagem de 1 milhão de letras: crua recebeu ${c.maior}; protegida ${d.n}, "${d.parou}"; objeto binário ${e.n}, "${e.parou}"`];
  },
  async "janela"() {
    const teste = async (lado) => { const m = await abrir(lado, "janela"), f = freio({ pagina: pidDaPagina(lado), mod: m.pid }, 500); m.solta(`const c = "x".repeat(60000), k = new MessageChannel(); let n = 0; k.port1.onmessage = () => { parent.postMessage(c + n++, "*"); k.port2.postMessage(0); }; k.port2.postMessage(0)`); await sleep(1800); f.solta(); const e = await m.estado(); matar(m.pid); return { ...e, pico: f.pico }; };
    const c = await teste(CRUA), d = await teste(PROTEGIDA); return [c.pico > 100, d.pico < 60 && /demais/.test(d.parou || ""), `página cresceu: crua ${c.pico} MB; protegida ${d.pico} MB, "${d.parou}"`];
  },
  async "memoria-pagina"() { // 5. poucas mensagens, enormes: passam pela contagem e só o vigia de memória vê
    const teste = async (lado) => { const m = await abrir(lado, "gordo"), f = freio({ pagina: pidDaPagina(lado), mod: m.pid }, 900); m.solta(`const c = "x".repeat(8e6); setInterval(() => parent.postMessage(c + Math.random(), "*"), 13)`); await ate(() => f.atuou || !vivo(m.pid), 6000, 60); f.solta(); await sleep(200); const e = await m.estado(); matar(m.pid); return { ...e, pico: f.pico, freio: f.atuou }; };
    const c = await teste(CRUA), d = await teste(PROTEGIDA); return [c.pico > 200, !d.freio && /memória do app/.test(d.parou || ""), `página cresceu: crua ${c.pico} MB; protegida ${d.pico} MB, "${d.parou}"`];
  },
  async "memoria-mod"() {
    const teste = async (lado) => { const m = await abrir(lado, "guloso"), f = freio({ pagina: pidDaPagina(lado), mod: m.pid }, 700); m.solta(`const l = []; setInterval(() => l.push(new Uint8Array(2e7).fill(l.length + 1)), 60)`); await ate(() => f.atuou || !vivo(m.pid), 6000, 60); f.solta(); await sleep(200); const e = await m.estado(); matar(m.pid); return { ...e, pico: f.picoMod, freio: f.atuou }; };
    const c = await teste(CRUA), d = await teste(PROTEGIDA); return [c.freio, !d.freio && /memória demais/.test(d.parou || ""), `mod chegou a: cru ${c.pico} MB (freio do teste); protegido ${d.pico} MB, "${d.parou}"`];
  },
  async "fechar"() { // a pessoa fecha o painel de um mod em laço infinito: tirar o quadro não para o processo
    const teste = async (m) => { m.solta("for (;;);"); await sleep(150); await Promise.race([m.fechar(), sleep(500)]); await sleep(700); const v = vivo(m.pid); matar(m.pid); return v; };
    const c = await teste(await abrir(CRUA, "fecha")), d = await teste(await abrir(PROTEGIDA, "fecha")), o = await teste(await abrirOculta(PROTEGIDA, "fecha"));
    return [c, !d && !o, `processo ainda rodando 0,7 s depois de fechar: crua ${c}; quadro ${d}; oculta ${o}`];
  },
  async "janela-fechada"() { // o app espera todas as janelas fecharem para sair, e a oculta conta como janela
    const teste = async (lado) => { const w = await janela(lado.nome, lado === CRUA ? {} : PRELOAD); if (lado === CRUA) await abrirOculta(CRUA, "orfa"); else await isolamento.proteger(w, electron).abrirOculta("orfa"); w.close(); await sleep(400); const n = BrowserWindow.getAllWindows().filter((x) => x !== CRUA.win && x !== PROTEGIDA.win); for (const x of n) x.destroy(); return n.length; };
    const c = await teste(CRUA), d = await teste(PROTEGIDA); return [c === 1, d === 0, `páginas ocultas vivas depois de fechar a janela: crua ${c}; protegida ${d}`];
  },
  async "travado"() {
    const c = await abrir(CRUA, "laco"), d = await abrir(PROTEGIDA, "laco"), o = await abrirOculta(PROTEGIDA, "laco"), t0 = Date.now(); for (const m of [c, d, o]) m.solta("for (;;);");
    const fim = await ate(async () => (await d.estado()).parou && (await o.estado()).parou, 5000, 50), ms = Date.now() - t0; await sleep(100); const cru = vivo(c.pid); matar(c.pid);
    return [cru, !!fim && !vivo(d.pid) && !vivo(o.pid), `o cru segue rodando: ${cru}; quadro e oculta avisados: ${!!fim} em ${ms} ms, processos encerrados: ${!vivo(d.pid) && !vivo(o.pid)}, "${(await d.estado()).parou}"`];
  },
  async "morte"() { // 6. matar o processo por fora: a página crua não fica sabendo
    const c = await abrir(CRUA, "morto"), d = await abrir(PROTEGIDA, "morto"), o = await abrirOculta(PROTEGIDA, "morto"); const t0 = Date.now(); for (const m of [c, d, o]) matar(m.pid);
    const fim = await ate(async () => (await d.estado()).parou && (await o.estado()).parou, 1500, 20), ms = Date.now() - t0; await sleep(Math.max(0, 1500 - ms)); const ev = (await c.estado()).eventos.filter((e) => e !== "load");
    return [!ev.length, !!fim, `página crua recebeu ${ev.length} avisos em 1,5 s; protegida avisada: ${!!fim} em ${ms} ms, "${(await d.estado()).parou}"`];
  },
  async "vizinhos"() { // 7.
    const teste = async (lado) => { const a = await abrir(lado, "a"), b = await abrir(lado, "b"); const v = await a.roda(`(() => { const n = top.length; for (let i = 0; i < n; i++) try { top[i].postMessage("bilhete", "*"); } catch {} return n; })()`); await sleep(200); return { visiveis: v, bilhetes: await b.roda(`recebidas.filter((x) => x === "bilhete").length`) }; };
    const c = await teste(CRUA), d = await teste(PROTEGIDA); return [c.visiveis > 1 && c.bilhetes > 0, d.visiveis === 0 && d.bilhetes === 0, `quadros que um mod enxerga: crua ${c.visiveis} (${c.bilhetes} bilhete entregue); protegida ${d.visiveis} (${d.bilhetes})`];
  },
  async "processo"() { // 8.
    const teste = async (lado, a, b) => { a.solta("for (;;);"); await sleep(150); const r = { junto: a.pid === b.pid, vizinho: await respondeEm(b.quadro, 400) }; matar(a.pid); return r; };
    const c = await teste(CRUA, await abrir(CRUA, "todos", "cru://todos/a/"), await abrir(CRUA, "todos", "cru://todos/b/")), d = await teste(PROTEGIDA, await abrir(PROTEGIDA, "a"), await abrir(PROTEGIDA, "b"));
    return [c.junto && !c.vizinho, !d.junto && d.vizinho, `vizinho de um mod travado responde: crua ${c.vizinho} (mesmo processo: ${c.junto}); protegida ${d.vizinho} (mesmo processo: ${d.junto})`];
  },
  async "fontes"() { // 9. aqui a defesa é o que deixa funcionar: sem ela o mod perde a letra e os módulos do kit
    const ve = `Promise.all([document.fonts.load("16px kit").then((l) => l.length, () => 0), import("/kit/peca.js").then(() => 1, () => 0)])`;
    const c = await (await abrir(CRUA, "f", "semcors://f/")).roda(ve), d = await (await abrir(PROTEGIDA, "f")).roda(ve); return [!c[0] && !c[1], !!d[0] && !!d[1], `[fonte, módulo] carregados: sem corsEnabled [${c}]; protegida [${d}]`];
  },
  async "arquivos-do-vizinho"() { // o CORS do item 9 abre esta porta; quem fecha é a CSP com o endereço do próprio mod
    const ve = (e) => `import("${e}://vizinho/mod.js").then((m) => m.dono, () => null)`; const c = await (await abrir(CRUA, "x")).roda(ve("cru")), d = await (await abrir(PROTEGIDA, "x")).roda(ve(isolamento.ESQUEMA));
    return [c === "vizinho", d === null, `código do vizinho lido: crua ${c}; protegida ${d}`];
  },
  async "placa"() { // 10. o mod desenha em laço, fora do requestAnimationFrame: escondido, continua pesando. O pesado entra primeiro e o leve depois: o vigia tem de achar o culpado, não o mais novo
    const c = await abrir(CRUA, "pesado"); await js(CRUA, "T.l.at(-1).f.style.display = 'none'; 1"); const qc = await pesar(c, CRUA, true); if (!qc) throw new Error("sem placa de vídeo");
    const voltas = await c.roda("window.voltas"); matar(c.pid); await ate(async () => (await js(CRUA, "T.qps(400)")).qps > 0.75 * qc.base, 5000);
    const d = await abrir(PROTEGIDA, "pesado"), leve = await abrir(PROTEGIDA, "leve"), t0 = Date.now(); d.roda(PESADO(true)).catch(() => {}); await sleep(300); d.roda(`voltas = ${voltas}; 1`).catch(() => {}); await sleep(300); const pior = (await js(PROTEGIDA, "T.qps(700)")).qps;
    const fim = await ate(async () => (await d.estado()).parou, 16000, 100), levou = Date.now() - t0, volta = await ate(async () => { const q = await js(PROTEGIDA, "T.qps(500)"); return q.qps >= 0.75 * qc.base && q; }, 4000), l = await leve.estado(); matar(d.pid);
    return [qc.caiu, /placa/.test(fim || "") && !l.parou && !!volta, `quadros por segundo: normal ${qc.base}, crua ${qc.qps} mesmo com o mod escondido; protegida cai a ${pior} e volta a ${volta ? volta.qps : "não voltou"} (${fim ? `"${fim}" em ${levou} ms` : "ninguém encerrado"}); o leve segue vivo: ${!l.parou}`];
  },
  async "placa-de-fora"() { // um jogo, um vídeo, outra janela: a queda não é de nenhum mod. A procura acontece uma vez; depois ninguém pisca
    const fora = await abrir(CRUA, "jogo"), a = await abrir(PROTEGIDA, "a"), b = await abrir(PROTEGIDA, "b"), q = await pesar(fora, PROTEGIDA);
    await ate(async () => (await a.estado()).sumiu && (await b.estado()).sumiu, 14000, 200); await sleep(9000); const e = [await a.estado(), await b.estado()]; matar(fora.pid);
    return [!!q && q.caiu, e.every((x) => !x.parou && x.sumiu <= 1), `carga de fora derruba o app de ${q.base} para ${q.qps} quadros por segundo; vezes que cada mod sumiu: ${e.map((x) => x.sumiu)}; acusados: ${e.filter((x) => x.parou).length}`];
  },
  async "calmo"() { // o contrário: mod comportado, com o próprio app ocupado, não pode ser acusado de nada
    const l = [await abrir(PROTEGIDA, "c1"), await abrir(PROTEGIDA, "c2"), await abrir(PROTEGIDA, "c3"), await abrirOculta(PROTEGIDA, "c4")];
    for (const m of l) m.solta(`location.hash = "#secao"; setInterval(() => portas[0].postMessage("x".repeat(2000)), 50)`); await sleep(1000);
    await js(PROTEGIDA, `(async () => { window.dados = []; const fim = performance.now() + 6000; while (performance.now() < fim) { const t = performance.now(); while (performance.now() - t < 70); if (window.dados.length < 30) window.dados.push(new Uint8Array(1e7).fill(1)); await new Promise((r) => setTimeout(r, 5)); } window.dados = null; })()`); await sleep(1500);
    const e = []; for (const m of l) e.push(await m.estado()); const ruim = e.filter((x) => x.parou || x.sumiu).map((x) => x.parou || "sumiu da tela");
    return [e.every((x) => x.n > 50 || x.parou || x.sumiu), !ruim.length, `4 mods, 20 mensagens por segundo cada; o app ocupado por 6 s e 300 MB maior: ${ruim.length ? "acusados: " + ruim.join(", ") : "ninguém parado nem escondido"}; entregues ${e.map((x) => x.n).join(", ")}`];
  },
};

app.whenReady().then(async () => {
  protocol.handle("casca", servirCasca); protocol.handle("cru", servirCru); protocol.handle("semcors", servirCru);
  for (const p of ["crua", "crua-calada"]) session.fromPartition(p).protocol.handle("cru", servirCru);
  session.fromPartition("crua-calada").setPermissionRequestHandler((_w, _p, r) => r(false)); session.fromPartition("crua-calada").setPermissionCheckHandler(() => false);
  powerSaveBlocker.start("prevent-display-sleep"); // só enquanto o teste roda: com a tela apagada os quadros por segundo não valem
  isolamento.registrar(electron, lerArquivo);
  const nucleo = http.createServer((q, r) => { const ok = /\/artefatos\/ok\//.test(q.url); r.writeHead(ok ? 200 : 404, { "content-type": "text/html" }); r.end(ok ? BONECO : ""); }); await new Promise((r) => nucleo.listen(0, "127.0.0.1", r));
  artefatos.register({ protocol, net, ipcMain, shell: {}, dialog: {}, getCore: () => ({ url: "http://127.0.0.1:" + nucleo.address().port, token: "teste" }), getWindow: () => null, fromApp: () => false });

  app.on("browser-window-created", (_e, w) => w.on("focus", () => { tomouFoco = true; }));
  CRUA.win = await janela("crua", { disableBlinkFeatures: "BlockingFocusWithoutUserActivation" });
  PROTEGIDA.win = await janela("protegida", PRELOAD);
  guarda = isolamento.proteger(PROTEGIDA.win, electron);
  await sleep(500);
  dizer("MAQUINA", { electron: process.versions.electron, chrome: process.versions.chrome, placa: app.getGPUFeatureStatus().webgl2 || app.getGPUFeatureStatus().webgl, janela: CRUA.win.getBounds() });

  for (const nome of SO.length ? SO : Object.keys(ITENS)) {
    const t0 = Date.now(); let r;
    try { const [controle, defesa, visto] = await ITENS[nome](); r = { nome, estado: !controle ? "inconclusivo" : defesa ? "passou" : "falhou", visto }; }
    catch (e) { r = { nome, estado: "inconclusivo", visto: "erro: " + ((e && e.message) || e) }; }
    dizer("ITEM", { ...r, dormiu, ms: Date.now() - t0 });
    await Promise.race([Promise.all([js(CRUA, "T.fecharTudo()"), js(PROTEGIDA, "T.fecharTudo()")]).catch(() => {}), sleep(2000)]);
    for (const w of BrowserWindow.getAllWindows()) if (w !== CRUA.win && w !== PROTEGIDA.win) w.destroy();
    await sleep(250);
  }
  dizer("FIM", { tomouFoco, dormiu, itens: Object.keys(ITENS) });
  app.exit(0);
}).catch((e) => { dizer("ERRO", (e && e.stack) || String(e)); app.exit(1); });
