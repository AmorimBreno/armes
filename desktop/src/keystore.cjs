"use strict";
/* Armes · cofre da chave do OpenRouter.
   A chave é digitada no modal de primeira abertura (ou em Configurações) e fica só neste computador,
   criptografada pelo cofre do sistema (safeStorage: no Windows, DPAPI, ligada à conta do usuário).
   A página NUNCA lê a chave de volta: ela só pergunta "tem chave?" e manda salvar ou remover.
   Quem precisa da chave de verdade (o núcleo do harness, quando for ligado) é o processo principal:
   require("./keystore.cjs").getKey(). */
const { app, ipcMain, safeStorage, net } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const FILE = () => path.join(app.getPath("userData"), "armes-secrets.json");
const ENDPOINTS = ["https://openrouter.ai/api/v1/key", "https://openrouter.ai/api/v1/auth/key"];
const FORMAT = /^sk-or-[A-Za-z0-9_-]{16,}$/;

function readFile() {
  try { return JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch { return {}; }
}
function writeFile(data) {
  const f = FILE();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
  fs.renameSync(tmp, f);
}

/** Tira aspas, espaços, "Bearer " e quebras de linha que vêm junto quando se copia a chave de um painel. */
function clean(raw) {
  return String(raw == null ? "" : raw).trim().replace(/^bearer\s+/i, "").replace(/^["'`]+|["'`]+$/g, "").replace(/\s+/g, "");
}

/** Chave decifrada, ou null. Só para uso do processo principal. */
function getKey() {
  const rec = readFile().openrouter;
  if (!rec || !rec.enc || !safeStorage.isEncryptionAvailable()) return null;
  try { return safeStorage.decryptString(Buffer.from(rec.enc, "base64")); } catch { return null; }
}

function status() {
  const rec = readFile().openrouter;
  const available = safeStorage.isEncryptionAvailable();
  const has = !!(rec && rec.enc && getKey());
  return { available, hasKey: has, last4: has ? rec.last4 : null, verified: has ? !!rec.verified : false, label: has ? rec.label || null : null, savedAt: has ? rec.savedAt : null };
}

/** Pergunta ao OpenRouter se a chave vale. Devolve { state: "ok"|"rejected"|"offline", label? }. */
async function verify(key) {
  for (const url of ENDPOINTS) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await net.fetch(url, { headers: { Authorization: "Bearer " + key, Accept: "application/json" }, signal: ctl.signal });
      if (res.status === 401 || res.status === 403) return { state: "rejected" };
      if (res.status === 404) continue; // endpoint antigo/novo: tenta o outro
      if (!res.ok) return { state: "offline" };
      const body = await res.json().catch(() => null);
      return { state: "ok", label: body && body.data && typeof body.data.label === "string" ? body.data.label.slice(0, 40) : null };
    } catch { return { state: "offline" }; } finally { clearTimeout(timer); }
  }
  return { state: "offline" };
}

/** Salva a chave. opts.force = salvar mesmo sem conseguir verificar (sem internet). */
async function save(raw, opts) {
  const key = clean(raw);
  if (!key) return { ok: false, reason: "vazia" };
  if (!FORMAT.test(key)) return { ok: false, reason: "formato" };
  if (!safeStorage.isEncryptionAvailable()) return { ok: false, reason: "sem-cofre" };
  const v = await verify(key);
  if (v.state === "rejected") return { ok: false, reason: "recusada" };
  if (v.state === "offline" && !(opts && opts.force)) return { ok: false, reason: "offline" };
  const data = readFile();
  data.openrouter = { enc: safeStorage.encryptString(key).toString("base64"), last4: key.slice(-4), verified: v.state === "ok", label: v.label || null, savedAt: Date.now() };
  try { writeFile(data); } catch (e) { return { ok: false, reason: "disco", detail: e.message }; }
  return Object.assign({ ok: true }, status());
}

function clear() {
  const data = readFile();
  delete data.openrouter;
  try { writeFile(data); } catch (e) { return { ok: false, reason: "disco", detail: e.message }; }
  return { ok: true, hasKey: false };
}

/** trusted(event) deve dizer se a mensagem veio da página do próprio app (armes://app/). */
function register(trusted) {
  const guard = (fn) => async (e, ...a) => (trusted(e) ? fn(...a) : { ok: false, reason: "origem" });
  ipcMain.handle("armes:key:status", guard(() => status()));
  ipcMain.handle("armes:key:save", guard((raw, opts) => save(raw, opts)));
  ipcMain.handle("armes:key:clear", guard(() => clear()));
}

module.exports = { register, getKey, status, save, clear, clean, FORMAT };
