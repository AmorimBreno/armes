"use strict";
/* Armes · isolamento do que a IA escreve: mod em quadro, artefato e página oculta (a lógica de um mod, sem tela).
   Par, na página do app: design/catalogo/components/app/quadro-isolado.js.
   Regra da casa: cada defesa tem um ataque em tools/isolamento-app.cjs, e `node tools/isolamento.mjs --provar` desliga uma por
   vez e exige que o teste falhe. Defesa sem ataque não entra. */
const path = require("node:path");

const ESQUEMA = "armes-mod";
const ID = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
const ISOLADO = /^armes-(?:mod|artefato):/;
// corsEnabled: a origem do mod é opaca; sem isto o Chromium recusa a fonte e os módulos do próprio endereço dele.
const PRIVILEGIOS = { scheme: ESQUEMA, privileges: { standard: true, secure: true, corsEnabled: true } };
const SESSAO_OCULTA = "armes-mods"; // em memória, separada dos dados do app
const LIMITES = {
  ritmo: 500,      // ms entre uma volta e outra do vigia
  faltas: 5,       // voltas seguidas sem resposta (2,5 s); conta voltas, não relógio: acordar o computador não acusa ninguém
  paginaMB: 150,   // quanto a página do app pode crescer em 5 s com um mod trabalhando
  modMB: 300,      // memória privada de um mod
  culpado: 0.05,   // uso de um núcleo a partir do qual um mod pode ser o culpado do crescimento da página
};

/** Chamar antes de app.whenReady, junto de registerSchemesAsPrivileged([... PRIVILEGIOS]). */
function antes(app) {
  // Quadro isolado não puxa o foco do teclado sozinho. No Chromium 156 só existe por opção; a previsão é vir ligado no 158.
  app.commandLine.appendSwitch("enable-blink-features", "BlockingFocusWithoutUserActivation");
}

/** Cabeçalhos de TODA resposta de mod, inclusive erro. */
function cabecalhos(id, tipo) {
  const meu = ID.test(id) ? `${ESQUEMA}://${id}` : ""; // só o endereço dele: com CORS ligado, "armes-mod:" deixaria um mod ler o código do outro
  return {
    "Content-Type": tipo,
    "Content-Security-Policy": `default-src 'none'; script-src 'unsafe-inline' ${meu}; style-src 'unsafe-inline' ${meu}; img-src data: blob: ${meu}; font-src data: ${meu}; media-src data: blob:; form-action 'none'; base-uri 'none'; sandbox allow-scripts`,
    "Connection-Allowlist": "()", // fecha o que a CSP não vê: WebRTC
    "Cache-Control": "no-store",
  };
}

/** Depois de app.whenReady, uma vez: atende armes-mod:// na sessão do app e na das páginas ocultas. ler(id, caminho) -> { tipo, corpo } ou null. */
function registrar({ protocol, session }, ler) {
  const atender = async (pedido) => {
    const u = new URL(pedido.url), id = u.hostname;
    let achado = null, status = 404;
    try { if (pedido.method === "GET" && ID.test(id)) achado = await ler(id, u.pathname); } catch { status = 500; }
    // uma saída só, para nenhuma resposta escapar dos cabeçalhos
    return new Response(achado ? achado.corpo : "", { status: achado ? 200 : status, headers: cabecalhos(id, achado ? achado.tipo : "text/plain") });
  };
  const ocultas = session.fromPartition(SESSAO_OCULTA);
  protocol.handle(ESQUEMA, atender); ocultas.protocol.handle(ESQUEMA, atender);
  // Sessão sem tratador concede tudo: microfone, câmera, área de transferência.
  ocultas.setPermissionRequestHandler((_wc, _permissao, responder) => responder(false));
  ocultas.setPermissionCheckHandler(() => false);
}

/** Liga as defesas numa janela do app. Devolve { abrirOculta(id) -> endereço }: a lógica de um mod numa janela que nunca aparece. */
function proteger(win, { app, BrowserWindow, MessageChannelMain }, limites) {
  const wc = win.webContents, L = { ...LIMITES, ...limites };
  const vivos = new Map(), ocultas = new Set(); // vivos: endereço (único por abertura) -> { quadro, pid, ... }
  let historico = [], serie = Date.now();
  const ler = (alvo, campo) => { try { return alvo[campo]; } catch { return undefined; } }; // quadro de processo morto lança erro em qualquer leitura

  // Só a página do app navega um quadro. A allowlist já barra endereço de rede e de vizinho; esta regra segura data: e blob:, e tudo se a allowlist sumir.
  wc.on("will-frame-navigate", (e) => { if (e.initiator !== wc.mainFrame) e.preventDefault(); });

  // Chamada quando um quadro abre, não na volta do vigia: quem foge ou cai no primeiro meio segundo também precisa ser notado.
  function descobrir() {
    const pagina = ler(wc, "mainFrame"), quadros = pagina ? [...pagina.frames] : [];
    for (const o of ocultas) { if (o.isDestroyed()) ocultas.delete(o); else quadros.push(o.webContents.mainFrame); }
    for (const quadro of quadros) {
      const url = ler(quadro, "url"), pid = ler(quadro, "osProcessId");
      if (pid && ISOLADO.test(url || "") && !vivos.has(url)) vivos.set(url, { quadro, pid, faltas: 0, esperando: false, cpu: null, gasto: 0 });
    }
  }
  wc.on("did-frame-navigate", descobrir);
  function encerrar(url, motivo) {
    const m = vivos.get(url); if (!m) return;
    vivos.delete(url);
    // Tirar o quadro da tela não para um laço infinito: é preciso encerrar o processo. Só processo filho deste app, nunca o da página.
    const filho = app.getAppMetrics().some((p) => p.pid === m.pid && p.type === "Tab");
    if (filho && m.pid !== wc.getOSProcessId()) { try { process.kill(m.pid, "SIGKILL"); } catch { /* já saiu */ } }
    for (const o of ocultas) if (!o.isDestroyed() && o.webContents.getURL() === url) o.destroy();
    if (motivo && !wc.isDestroyed()) wc.send("armes:isolado:parou", { url, motivo });
  }
  wc.ipc.on("armes:isolado:encerrar", (_e, url) => encerrar(String(url)));

  function volta() {
    if (!vivos.size || wc.isDevToolsOpened()) return; // depurando, um ponto de parada não é travamento
    const uso = new Map(app.getAppMetrics().map((p) => [p.pid, { mb: (p.memory.privateBytes || p.memory.workingSetSize) / 1024, cpu: p.cpu.cumulativeCPUUsage || 0 }]));
    let suspeito = null;
    for (const [url, m] of [...vivos]) {
      // Nem a morte do processo de um quadro nem a ida para about:blank geram evento. Âncora (#) é uso normal.
      const onde = ler(m.quadro, "url");
      if (onde === undefined || onde.split("#")[0] !== url) { encerrar(url, onde === undefined ? "caiu" : "saiu do lugar"); continue; }
      if (m.esperando) { if (++m.faltas >= L.faltas) { encerrar(url, "parou de responder"); continue; } }
      else { m.esperando = true; m.faltas = 0; m.quadro.executeJavaScript("1").then(() => { m.esperando = false; }, () => {}); }
      const u = uso.get(m.pid); if (!u) continue;
      if (u.mb > L.modMB) { encerrar(url, "usou memória demais"); continue; }
      m.gasto = m.cpu === null ? 0 : u.cpu - m.cpu; m.cpu = u.cpu;
      if (!suspeito || m.gasto > suspeito.gasto) suspeito = { url, gasto: m.gasto };
    }
    const pagina = uso.get(wc.getOSProcessId()); if (!pagina) return;
    historico.push(pagina.mb); if (historico.length > 5000 / L.ritmo) historico.shift();
    if (suspeito && suspeito.gasto > L.culpado * L.ritmo / 1000 && pagina.mb - Math.min(...historico) > L.paginaMB) { encerrar(suspeito.url, "encheu a memória do app"); historico = []; }
  }
  const relogio = setInterval(() => { try { volta(); } catch { /* página recarregando: a próxima volta confere de novo */ } }, L.ritmo);
  win.once("closed", () => { clearInterval(relogio); for (const o of ocultas) { if (!o.isDestroyed()) o.destroy(); } }); // página oculta também é janela: sem isto o app fica aberto sem tela

  async function abrirOculta(id) {
    const oculta = new BrowserWindow({ show: false, focusable: false, webPreferences: {
      partition: SESSAO_OCULTA, sandbox: true, contextIsolation: true, backgroundThrottling: false,
      preload: path.join(__dirname, "isolamento-oculta.cjs"), nodeIntegrationInSubFrames: true, // o preload vale também em quadro criado lá dentro
    } });
    oculta.webContents.on("will-frame-navigate", (e) => e.preventDefault()); // loadURL não passa por aqui; o resto partiu do mod
    oculta.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    oculta.webContents.on("did-navigate", descobrir); ocultas.add(oculta);
    const url = `${ESQUEMA}://${id}/?i=${++serie}`, { port1, port2 } = new MessageChannelMain();
    await oculta.loadURL(url);
    oculta.webContents.postMessage("armes:isolado:porta", null, [port2]);
    wc.postMessage("armes:isolado:porta", url, [port1]); // a página recebe e chama QuadroIsolado.ligar
    return url;
  }
  return { abrirOculta };
}

module.exports = { ESQUEMA, PRIVILEGIOS, SESSAO_OCULTA, LIMITES, antes, cabecalhos, registrar, proteger };
