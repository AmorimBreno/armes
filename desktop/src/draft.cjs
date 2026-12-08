"use strict";
/* Armes · o Rascunho (whiteboard solto, igual ao do Excalidraw): um quadro só, guardado neste computador até a pessoa apagar.
   Fica em %APPDATA%\Armes\rascunho.json (app.getPath("userData")). O caminho é FIXO: a página nunca escolhe arquivo nem pasta.
   A página manda o quadro como objeto; aqui ele é conferido (formato e tamanho) e gravado de forma atômica
   (arquivo temporário + renomear), então uma queda no meio da gravação nunca deixa o rascunho pela metade.
   Arquivo corrompido, grande demais ou fora do formato: é guardado como rascunho.bak.json e o quadro começa vazio. */
const { app, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const MAX_BYTES = 40 * 1024 * 1024; // teto do rascunho inteiro (fotos incluídas)
const file = (name) => path.join(app.getPath("userData"), name);
const FILE = () => file("rascunho.json");
const TMP = () => file("rascunho.json.tmp");

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
/** Só o formato de fora: { v: 1, items: [], folders: [], objs: [] ... }. A conferência detalhada é do renderer. */
const validShape = (b) => isObj(b) && b.v === 1 && Array.isArray(b.items) && Array.isArray(b.folders) && Array.isArray(b.objs);

const sleepSync = (ms) => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { /* sem espera */ } };

/** Grava em arquivo temporário, força para o disco e troca pelo definitivo. No Windows o antivírus pode segurar o arquivo por instantes: tenta de novo. */
function writeAtomic(json) {
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  const fd = fs.openSync(TMP(), "w");
  try { fs.writeFileSync(fd, json); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  for (let i = 0; ; i++) {
    try { fs.renameSync(TMP(), FILE()); return; }
    catch (e) { if (i >= 6 || !/^(EPERM|EBUSY|EACCES)$/.test(e.code || "")) throw e; sleepSync(25 * (i + 1)); }
  }
}

/** Cópias de recuperação: rascunho.bak.json (a mais nova que coube no nome fixo) e rascunho.bak-<número>.json (as seguintes). */
const COPY_RE = /^rascunho\.bak(?:-\d+)?\.json$/;
const KEEP_COPIES = 3;
const copyNames = () => { try { return fs.readdirSync(app.getPath("userData")).filter((n) => COPY_RE.test(n)); } catch { return []; } };

/** Guarda o arquivo ruim como cópia de recuperação e segue com o quadro vazio.
    Regra de ouro: o rascunho.json só sai do lugar DEPOIS de existir uma cópia dele. Se não der para guardar a cópia (arquivo preso por outro programa, disco cheio),
    o arquivo fica onde está e a resposta é { ok:false }: a página então não grava nada por cima. Cópias antigas nunca são sobrescritas; sobram no máximo 3. */
function quarantine(reason) {
  let name = "rascunho.bak.json";
  if (fs.existsSync(file(name))) name = `rascunho.bak-${Date.now()}.json`;
  let kept = false;
  try { fs.renameSync(FILE(), file(name)); kept = true; }
  catch (e) {
    if (e && e.code === "ENOENT") return { ok: true, data: null, recovered: reason };   // já não estava lá
    try { fs.copyFileSync(FILE(), file(name)); kept = true; } catch { /* sem cópia: o arquivo fica onde está */ }
  }
  if (!kept) return { ok: false, reason: "disco" };
  try { fs.rmSync(FILE(), { force: true }); } catch { /* já tem cópia; o próximo salvamento troca o arquivo */ }
  try {
    const old = copyNames().filter((n) => n !== name).map((n) => { let t = 0; try { t = fs.statSync(file(n)).mtimeMs; } catch { /* sem data */ } return { n, t }; }).sort((a, b) => b.t - a.t);
    old.slice(KEEP_COPIES - 1).forEach((c) => { try { fs.rmSync(file(c.n), { force: true }); } catch { /* fica */ } });
  } catch { /* ignora */ }
  return { ok: true, data: null, recovered: reason, copy: name };
}

/** { ok, data: objeto|null, recovered?: "corrompido"|"grande"|"formato", bytes? } ou { ok:false, reason } se o disco não deixou ler. */
function load() {
  try { fs.rmSync(TMP(), { force: true }); } catch { /* sobra de uma queda no meio da gravação */ }
  let st = null;
  for (let i = 0; i < 3; i++) {
    try { st = fs.statSync(FILE()); break; }
    catch (e) { if (e.code === "ENOENT") return { ok: true, data: null }; if (i === 2) return { ok: false, reason: "disco" }; sleepSync(100); }
  }
  if (!st.isFile()) return quarantine("formato");
  if (st.size > MAX_BYTES) return quarantine("grande");
  let raw = null;
  for (let i = 0; i < 3; i++) {
    try { raw = fs.readFileSync(FILE(), "utf8"); break; }
    catch (e) { if (i === 2) return { ok: false, reason: "disco" }; sleepSync(100); }
  }
  let data = null;
  try { data = JSON.parse(raw); } catch { return quarantine("corrompido"); }
  if (!validShape(data)) return quarantine("formato");
  return { ok: true, data, bytes: st.size };
}

/** { ok:true, bytes } ou { ok:false, reason: "formato"|"cheio"|"disco" } */
function save(data) {
  if (!validShape(data)) return { ok: false, reason: "formato" };
  let json;
  try { json = JSON.stringify(data); } catch { return { ok: false, reason: "formato" }; }
  const bytes = Buffer.byteLength(json);
  if (bytes > MAX_BYTES) return { ok: false, reason: "cheio", bytes };
  try { writeAtomic(json); } catch (e) { return { ok: false, reason: "disco", detail: e.code || e.message }; }
  return { ok: true, bytes };
}

/** Apaga o rascunho (e as cópias de recuperação que sobraram de arquivos ruins: apagar é apagar tudo). */
function clear() {
  try { for (const f of [FILE(), TMP(), ...copyNames().map(file)]) fs.rmSync(f, { force: true }); }
  catch (e) { return { ok: false, reason: "disco", detail: e.code || e.message }; }
  return { ok: true };
}

/** trusted(event) deve dizer se a mensagem veio da página do próprio app (armes://app/), como no cofre da chave. */
function register(trusted) {
  const guard = (fn) => (e, ...a) => (trusted(e) ? fn(...a) : { ok: false, reason: "origem" });
  ipcMain.handle("armes:draft:load", guard(() => load()));
  ipcMain.handle("armes:draft:save", guard((data) => save(data)));
  ipcMain.handle("armes:draft:clear", guard(() => clear()));
  ipcMain.handle("armes:draft:quarantine", guard(() => quarantine("formato")));
  // Ao fechar a janela (Alt+F4) a página não espera resposta de um invoke: este canal grava e só então devolve.
  ipcMain.on("armes:draft:flush", (e, data) => { e.returnValue = trusted(e) ? save(data) : { ok: false, reason: "origem" }; });
}

module.exports = { register, load, save, clear, quarantine, MAX_BYTES };
