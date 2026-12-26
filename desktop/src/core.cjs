"use strict";
/* Armes · o núcleo (servidor HTTP do harness, src/server/main.ts) rodando como processo filho do app.
   - Runtime: o Node embutido do Electron (process.execPath com ELECTRON_RUN_AS_NODE=1; o Electron 45 traz o
     Node 24, que tem node:sqlite). ARMES_CORE_NODE=<caminho do node.exe> troca pelo Node do sistema.
   - Onde está o núcleo: empacotado, resources/core/dist/src/server/main.js (scripts/pack.mjs copia);
     em desenvolvimento, src/server/main.ts do repositório via tsx (--import do carregador, um processo só).
     ARMES_CORE_DIR aponta para outra raiz; ARMES_CORE_DIST=1 usa dist/ (npm run build:core) também em dev.
   - Dados: ARMES_DB = <userData>/armes.db e ARMES_PROJECTS_DIR = <userData>/projetos (%APPDATA%\Armes).
   - Segurança: escuta só em 127.0.0.1; um token aleatório por abertura (ARMES_CORE_TOKEN no filho) que a
     página manda em x-armes-token. A chave do OpenRouter NÃO vai por variável: segue por POST /api/config/key
     depois que o núcleo responde (só o processo principal consegue: a rota recusa pedidos com Origin).
   - Fechar: o app fecha o stdin do filho e espera; o core-watchdog.cjs pede o encerramento ao main.ts, que fecha as conversas
     e sai. Prazos: 3 s no main.ts, 4 s no core-watchdog.cjs, 5 s aqui (só então o filho é derrubado).
   - Se o app morrer sem avisar: no Windows o sistema derruba o filho junto, sem encerramento limpo, e o que as conversas tinham
     aberto fica para a limpeza da próxima abertura. Se o filho sobreviver ao app, o stdin fechado leva ao caminho de cima. */
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const HEALTH_TIMEOUT_MS = Number(process.env.ARMES_CORE_TIMEOUT_MS) || 20000;
const PRAZO_SAIDA_MS = 5000; // para o núcleo sair sozinho depois que o stdin fecha
const PRAZO_QUEDA_MS = 2000; // depois de derrubar: só para o app não ficar preso se o sistema não avisar a saída

function freePort() {
  return new Promise((ok, fail) => {
    const s = net.createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); });
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Decide o comando que sobe o núcleo. Devolve null (com o motivo) se não achar os arquivos. */
function locate(app, appRoot) {
  const packaged = app.isPackaged && !process.env.ARMES_CORE_DIR;
  const root = process.env.ARMES_CORE_DIR ? path.resolve(process.env.ARMES_CORE_DIR)
    : packaged ? path.join(process.resourcesPath, "core") : path.resolve(appRoot, "..");
  const dist = path.join(root, "dist", "src", "server", "main.js");
  const ts = path.join(root, "src", "server", "main.ts");
  const useDist = packaged || process.env.ARMES_CORE_DIST === "1" || !fs.existsSync(ts);
  if (useDist) {
    if (!fs.existsSync(dist)) return { error: "não achei " + dist + (packaged ? "" : " (rode npm run build:core na raiz)") };
    return { root, args: [dist] };
  }
  const loader = path.join(root, "node_modules", "tsx", "dist", "loader.mjs");
  if (!fs.existsSync(loader)) return { error: "não achei o tsx em " + loader + " (rode npm install na raiz)" };
  return { root, args: ["--import", pathToFileURL(loader).href, ts] };
}

/**
 * opts: { app, appRoot, keystore, log(level, msg), onStatus(status) }
 * status: { state: "up"|"restarted"|"down"|"off", url, reason? }
 */
function createCore(opts) {
  const { app, appRoot, keystore } = opts;
  const log = opts.log || ((lvl, m) => (lvl === "error" ? console.error : console.log)("[armes][núcleo] " + m));
  const token = crypto.randomBytes(32).toString("base64url"); // novo a cada abertura do app
  let child = null;
  const vivos = new Set(); // todo filho que ainda não saiu, inclusive o que já deixou de ser o `child` e está fechando
  let fechando = Promise.resolve(); // a saída do último filho que mandamos fechar
  let port = 0;
  let url = null;
  let stopping = false;
  let restarts = 0;
  let manual = null; // reinício pedido pela pessoa (botão "Reiniciar o núcleo"): enquanto corre, uma saída do filho não dispara o reinício automático
  let tail = []; // últimas linhas do stderr, para explicar uma falha

  const headers = (extra) => Object.assign({ "x-armes-token": token }, extra || {});

  async function health(timeoutMs) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      if (!child) return false; // o processo já saiu
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 1500);
        const r = await fetch(`http://127.0.0.1:${port}/api/health`, { headers: headers(), signal: ctl.signal }).finally(() => clearTimeout(timer));
        if (r.ok) return true;
      } catch { /* ainda subindo */ }
      await sleep(120);
    }
    return false;
  }

  function spawnChild(loc) {
    const data = app.getPath("userData");
    fs.mkdirSync(path.join(data, "projetos"), { recursive: true });
    const custom = process.env.ARMES_CORE_NODE;
    const env = Object.assign({}, process.env, {
      ARMES_PORT: String(port),
      ARMES_DB: path.join(data, "armes.db"),
      ARMES_PROJECTS_DIR: path.join(data, "projetos"),
      ARMES_PROJECT: process.env.ARMES_PROJECT || path.join(data, "projeto"), // pasta dos agentes com ferramentas (fora da pasta do app)
      ARMES_CORE_TOKEN: token,
    }, typeof opts.env === "function" ? opts.env() : {});   // ex.: ARMES_CAPTURA_URL e ARMES_CAPTURA_TOKEN (captura.cjs)
    // a chave só segue por POST, nunca por variável herdada do app: "remover a chave" desliga de fato o modo real.
    // Tira também as chaves de provedores e ferramentas herdadas do ambiente do usuário (o núcleo ainda as ignora
    // quando recebe ARMES_CORE_TOKEN; ver src/server/server.ts, providerEnv).
    for (const k of Object.keys(env)) {
      if (k === "ARMES_CORE_TOKEN") continue;
      if (/^(ARMES_OPENROUTER_KEY|OPENROUTER_API_KEY|ANTHROPIC_API_KEY|OPENAI_API_KEY|GEMINI_API_KEY|GOOGLE_API_KEY|GROQ_API_KEY|MISTRAL_API_KEY|DEEPSEEK_API_KEY|XAI_API_KEY|TAVILY_API_KEY|EXA_API_KEY|SERPER_API_KEY|BRAVE_API_KEY|PERPLEXITY_API_KEY|COHERE_API_KEY|TOGETHER_API_KEY|FIREWORKS_API_KEY|HF_TOKEN|HUGGINGFACE_API_KEY)$/i.test(k) || /_API_KEY$/i.test(k)) delete env[k];
    }
    if (custom) delete env.ELECTRON_RUN_AS_NODE; else env.ELECTRON_RUN_AS_NODE = "1";
    const watchdog = path.join(__dirname, "core-watchdog.cjs");
    // sem isto, um script do projeto abre o depurador do núcleo (process._debugProcess) e lê o token na memória dele
    const args = [...(custom ? [] : ["--disable-sigusr1"]), "--require", watchdog, ...loc.args];
    tail = [];
    const proc = spawn(custom || process.execPath, args, { cwd: data, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    const grab = (lvl) => (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => {
      if (lvl === "error") { tail.push(l); if (tail.length > 20) tail.shift(); }
      log(lvl, l);
    });
    proc.stdout.on("data", grab("info"));
    proc.stderr.on("data", grab("error"));
    proc.stdin.on("error", () => {});
    proc.on("error", (e) => log("error", "não consegui iniciar: " + e.message));
    if (proc.pid) vivos.add(proc);
    proc.on("exit", (code, signal) => { vivos.delete(proc); onExit(proc, code, signal); });
    return proc;
  }

  let loc = null;

  async function boot() {
    if (stopping) return false; // o app fechou enquanto esperávamos: um filho novo agora ficaria sem dono
    child = spawnChild(loc);
    url = `http://127.0.0.1:${port}`;
    const ok = await health(HEALTH_TIMEOUT_MS);
    if (!ok) {
      url = null; // antes de esperar: um reinício pedido nesse meio tempo já grava o endereço dele
      await killChild();
      return false;
    }
    await pushKey();
    return true;
  }

  /** Sobe o núcleo e espera /api/health. Devolve true se subiu. Nunca lança. */
  async function start() {
    if (process.env.ARMES_NO_CORE === "1") { log("info", "desligado (ARMES_NO_CORE=1): app abre sem o núcleo (só o aviso de ligação)"); emit({ state: "off", url: null }); return false; }
    try {
      loc = locate(app, appRoot);
      if (loc.error) { log("error", "não vou subir o núcleo: " + loc.error + ". O app abre só com o aviso de ligação."); emit({ state: "off", url: null, reason: loc.error }); return false; }
      port = await freePort();
      const t0 = Date.now();
      const ok = await boot();
      if (ok) { log("info", `no ar em ${url} (pid ${child && child.pid}, ${Date.now() - t0} ms)`); emit({ state: "up", url }); return true; }
      if (stopping) return false;
      log("error", "o núcleo não respondeu em /api/health; o app abre sem núcleo (só o aviso de ligação)." + (tail.length ? " Últimas linhas: " + tail.slice(-5).join(" | ") : ""));
      emit({ state: "off", url: null, reason: "sem resposta" });
      return false;
    } catch (e) {
      log("error", "falha ao subir o núcleo: " + (e && e.message) + ". O app abre só com o aviso de ligação.");
      await killChild(); url = null;
      emit({ state: "off", url: null, reason: String(e && e.message) });
      return false;
    }
  }

  async function onExit(proc, code, signal) {
    if (proc !== child) return; // um processo antigo (já substituído)
    child = null;
    if (stopping || !url || manual) return; // saída pedida, ainda subindo (start() trata) ou reinício pedido pela pessoa (restart() trata)
    log("error", `caiu (código ${code}${signal ? ", sinal " + signal : ""}).` + (tail.length ? " Últimas linhas: " + tail.slice(-5).join(" | ") : ""));
    if (restarts >= 1) { emit({ state: "down", url, reason: "caiu de novo" }); return; }
    restarts++;
    log("info", "reiniciando (1 vez) na mesma porta…");
    // mesma porta e mesmo token: a página e a CSP continuam valendo sem recarregar
    const ok = await boot().catch(() => false);
    if (stopping || manual) return; // o app fechou, ou a pessoa pediu outro reinício, no meio deste: não é queda
    if (ok) { url = `http://127.0.0.1:${port}`; log("info", `reiniciado em ${url} (pid ${child && child.pid})`); emit({ state: "restarted", url }); }
    else { url = `http://127.0.0.1:${port}`; log("error", "não voltou depois de reiniciar."); emit({ state: "down", url, reason: "não reiniciou" }); }
  }

  /** Reinício pedido pela pessoa (o núcleo parou de vez ou nunca subiu). Tenta a mesma porta e o mesmo token (a página e a CSP
      continuam valendo); se a porta estiver ocupada, sobe em outra e devolve moved: true (quem chamou recarrega a janela para a
      CSP e o preload pegarem a porta nova). Repassa a chave do cofre (boot() chama pushKey). Zera a contagem do reinício automático.
      Devolve { ok, url, moved, reason? }. Nunca lança. */
  function restart() {
    if (manual) return manual;
    manual = (async () => {
      const before = url;
      try {
        if (process.env.ARMES_NO_CORE === "1") return { ok: false, url, moved: false, reason: "desligado (ARMES_NO_CORE=1)" };
        if (!loc || loc.error) loc = locate(app, appRoot);
        if (loc.error) { emit({ state: last.state === "off" ? "off" : "down", url, reason: loc.error }); return { ok: false, url, moved: false, reason: loc.error }; }
        stopping = false;
        await killChild(); // a mesma porta e o mesmo armes.db: o anterior tem de sair antes
        if (!port) port = await freePort();
        let ok = await boot().catch(() => false);
        if (!ok && !stopping) { port = await freePort(); ok = await boot().catch(() => false); }
        if (ok) {
          restarts = 0;
          log("info", `reiniciado a pedido em ${url} (pid ${child && child.pid})`);
          emit({ state: "restarted", url });
          return { ok: true, url, moved: url !== before };
        }
        url = before;
        if (stopping) return { ok: false, url, moved: false, reason: "o app está fechando" };
        log("error", "não voltou depois do reinício pedido." + (tail.length ? " Últimas linhas: " + tail.slice(-5).join(" | ") : ""));
        emit({ state: before ? "down" : "off", url, reason: "não reiniciou" });
        return { ok: false, url, moved: false, reason: "não reiniciou" };
      } catch (e) {
        await killChild(); url = before;
        emit({ state: before ? "down" : "off", url, reason: String(e && e.message) });
        return { ok: false, url, moved: false, reason: String(e && e.message) };
      } finally { manual = null; }
    })();
    return manual;
  }

  /** Repassa a chave do cofre ao núcleo (ou tira, se a pessoa removeu). Nunca registra a chave. */
  async function pushKey() {
    if (!child || !port) return false;
    let key = null;
    try { key = keystore.getKey(); } catch (e) { key = null; log("error", "keystore.getKey falhou: " + (e && e.message)); }
    log("info", "chave do cofre: " + (key ? "lida" : "nenhuma") + "; arquivo: " + (function(){ try { return require("node:fs").existsSync(require("node:path").join(app.getPath("userData"), "armes-secrets.json")); } catch (e) { return "?"; } })() + "; userData: " + app.getPath("userData"));
    /* até 3 tentativas: o núcleo recém-aberto às vezes ainda não aceita a chave, e sem ela a IA ficaria recusando até a pessoa digitar de novo */
    for (let i = 0; i < 3; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/config/key`, key
          ? { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify({ key }) }
          : { method: "DELETE", headers: headers() });
        if (r.ok) return true;
        log("error", `o núcleo recusou a ${key ? "chave" : "remoção da chave"} (HTTP ${r.status}), tentativa ${i + 1}`);
      } catch (e) { log("error", "não consegui repassar a chave: " + (e && e.message)); }
      await new Promise((ok) => setTimeout(ok, 400));
    }
    return false;
  }

  /** Fecha o stdin do filho e espera a saída; passou do prazo, derruba. Sem filho, devolve a espera que já corre. Nunca rejeita. */
  function killChild() {
    const p = child; child = null;
    if (p) fechando = sair(p);
    return fechando;
  }

  function sair(p) {
    if (!vivos.has(p)) return Promise.resolve(); // já saiu, ou nem chegou a abrir
    return new Promise((ok) => {
      let prazo = setTimeout(() => {
        log("error", `o núcleo (pid ${p.pid}) não saiu em ${PRAZO_SAIDA_MS / 1000} s; derrubando.`);
        derrubar(p);
        prazo = setTimeout(ok, PRAZO_QUEDA_MS);
      }, PRAZO_SAIDA_MS);
      p.once("exit", () => { clearTimeout(prazo); ok(); });
      try { p.stdin.end(); } catch { /* já fechado */ }
    });
  }

  function derrubar(p) { try { p.kill("SIGKILL"); } catch { /* já saiu */ } }

  /** Fecha o núcleo e só resolve quando ele saiu. Pode ser chamado mais de uma vez. */
  function stop() { stopping = true; return killChild(); }

  /** Para o process.on("exit"), que não espera promessa: derruba na hora o que ainda estiver aberto. */
  function matarJa() { stopping = true; for (const p of vivos) derrubar(p); }

  let listeners = [];
  let last = { state: "starting", url: null };
  function emit(s) { last = s; for (const fn of listeners) try { fn(s); } catch { /* quem ouve não derruba o núcleo */ } }

  return {
    start, stop, matarJa, restart, pushKey, token,
    get url() { return url; },
    get status() { return last; },
    get pid() { return child ? child.pid : null; },
    onStatus(fn) { listeners.push(fn); return () => { listeners = listeners.filter((f) => f !== fn); }; },
  };
}

module.exports = { createCore };
