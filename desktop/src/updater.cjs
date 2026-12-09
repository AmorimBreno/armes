"use strict";
/* Armes · atualizações do app de desktop (sem dependências).
   Fonte: as versões publicadas (Releases) do repositório no GitHub. Para cada versão x.y.z o release traz
   Armes-Setup-x.y.z.exe e o hash (campo digest do GitHub ou o arquivo Armes-Setup-x.y.z.exe.sha256).
   Fluxo: checar -> avisar a página -> o usuário manda baixar -> confere o SHA-256 -> abre o instalador e fecha o app.
   Nada é baixado nem instalado sem o clique do usuário. Só roda no app empacotado (em desenvolvimento fica desligado). */
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const REPO = "AmorimBreno/armes";
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const DOWNLOAD_PREFIX = `https://github.com/${REPO}/releases/download/`;
const CHECK_EVERY_MS = 6 * 3600 * 1000;

/** Compara "1.2.3" com "1.10.0" (só números; sufixos como -beta contam como menor). */
function cmpVersion(a, b) {
  const p = (v) => String(v).replace(/^v/i, "").split("-")[0].split(".").map((n) => parseInt(n, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d < 0 ? -1 : 1; }
  const pre = (v) => /-/.test(String(v));
  if (pre(a) !== pre(b)) return pre(a) ? -1 : 1;
  return 0;
}

/** Do JSON do release escolhe o instalador e o hash esperado. Devolve null se algo não bater (nunca instala sem hash). */
function pickRelease(rel, current) {
  if (!rel || rel.draft || rel.prerelease || typeof rel.tag_name !== "string") return null;
  const version = rel.tag_name.replace(/^v/i, "");
  if (!/^\d+\.\d+\.\d+$/.test(version) || cmpVersion(version, current) <= 0) return null;
  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const exe = assets.find((a) => a && a.name === `Armes-Setup-${version}.exe`);
  if (!exe || typeof exe.browser_download_url !== "string" || !exe.browser_download_url.startsWith(DOWNLOAD_PREFIX)) return null;
  const sha = assets.find((a) => a && a.name === `Armes-Setup-${version}.exe.sha256`);
  const digest = typeof exe.digest === "string" && /^sha256:[0-9a-f]{64}$/i.test(exe.digest) ? exe.digest.slice(7).toLowerCase() : null;
  return {
    version, url: exe.browser_download_url, size: exe.size || 0, digest,
    shaUrl: sha && typeof sha.browser_download_url === "string" && sha.browser_download_url.startsWith(DOWNLOAD_PREFIX) ? sha.browser_download_url : null,
    notes: String(rel.body || "").slice(0, 4000),
  };
}

function register({ app, net, ipcMain, shell, getWindow, fromApp, test }) {
  const enabled = app.isPackaged && !test && process.platform === "win32";
  let st = { state: enabled ? "idle" : "off", current: app.getVersion() }; // off | idle | checking | available | downloading | ready | error | current
  let info = null, timer = null, busy = false;
  const push = (patch) => { st = { ...st, ...patch, current: app.getVersion() }; const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send("armes:update:status", st); return st; };

  async function check(manual) {
    if (!enabled || busy) return st;
    busy = true; push({ state: "checking", error: undefined });
    try {
      const res = await net.fetch(API, { headers: { accept: "application/vnd.github+json", "user-agent": "armes-desktop" } });
      if (!res.ok) throw new Error(res.status === 404 ? "Ainda não há versões publicadas." : `O GitHub respondeu ${res.status}.`);
      info = pickRelease(await res.json(), app.getVersion());
      if (info) push({ state: "available", version: info.version, size: info.size, notes: info.notes });
      else push({ state: "current", version: undefined, size: undefined, notes: undefined });
    } catch (e) {
      push({ state: manual ? "error" : "current", error: manual ? String(e && e.message || e) : undefined });
    } finally { busy = false; }
    return st;
  }

  async function expectedHash() {
    if (info.digest) return info.digest;
    if (!info.shaUrl) throw new Error("Esta versão não traz o hash de conferência; não vou instalar.");
    const r = await net.fetch(info.shaUrl, { headers: { "user-agent": "armes-desktop" } });
    if (!r.ok) throw new Error("Não consegui ler o hash de conferência.");
    const m = (await r.text()).match(/[0-9a-f]{64}/i);
    if (!m) throw new Error("O hash de conferência está ilegível.");
    return m[0].toLowerCase();
  }

  async function install() {
    if (!enabled || !info || busy) return st;
    busy = true;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "armes-update-"));
    const file = path.join(dir, `Armes-Setup-${info.version}.exe`);
    try {
      push({ state: "downloading", progress: 0 });
      const want = await expectedHash();
      const res = await net.fetch(info.url, { headers: { "user-agent": "armes-desktop" } });
      if (!res.ok || !res.body) throw new Error(`Falha ao baixar (${res.status}).`);
      const total = Number(res.headers.get("content-length")) || info.size || 0;
      const hash = crypto.createHash("sha256"); const out = fs.createWriteStream(file); let got = 0, last = 0;
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        hash.update(value); got += value.length;
        if (!out.write(value)) await new Promise((r) => out.once("drain", r));
        if (total && Date.now() - last > 250) { last = Date.now(); push({ progress: Math.min(0.99, got / total) }); }
      }
      await new Promise((r, j) => { out.end(); out.on("finish", r); out.on("error", j); });
      if (hash.digest("hex") !== want) throw new Error("O arquivo baixado não confere com o hash publicado. Nada foi instalado.");
      push({ state: "ready", progress: 1 });
      // o instalador (por usuário, sem administrador) substitui o app e o reabre; o dado do usuário não é tocado
      spawn(file, [], { detached: true, stdio: "ignore" }).unref();
      setTimeout(() => app.quit(), 600);
    } catch (e) {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* limpeza */ }
      push({ state: "error", error: String(e && e.message || e) });
    } finally { busy = false; }
    return st;
  }

  ipcMain.handle("armes:update:status", (e) => (fromApp(e) ? st : null));
  ipcMain.handle("armes:update:check", (e) => (fromApp(e) ? check(true) : null));
  ipcMain.handle("armes:update:install", (e) => (fromApp(e) ? install() : null));
  if (enabled) {
    setTimeout(() => check(false), 15000);
    timer = setInterval(() => check(false), CHECK_EVERY_MS); if (timer.unref) timer.unref();
  }
  return { check, install };
}

module.exports = { register, cmpVersion, pickRelease };
