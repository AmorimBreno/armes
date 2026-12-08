# Ponte app de desktop ↔ núcleo (proposta para aprovar)

Situação hoje: a chave do OpenRouter fica no cofre do Electron (`desktop/src/keystore.cjs`, `safeStorage`) e nunca volta à página; `desktop/src/main.cjs` **não sobe o núcleo**; a página (`armes://app/...`) tem CSP `connect-src 'self'` e o app é 100% mock (`AppData`). Nada abaixo foi aplicado: o Breno pediu para não mexer na interface. O lado do núcleo já está pronto (docs/API.md).

## O que o núcleo já oferece

- `startServer({ port, dbPath, projectsDir, openrouterKey })` (ou as variáveis `ARMES_PORT`, `ARMES_DB`, `ARMES_PROJECTS_DIR`, `ARMES_OPENROUTER_KEY`); escuta só em `127.0.0.1`.
- `GET /api/health` → `{ ok, mode, hasKey }` para saber quando subiu.
- `POST /api/config/key { key }` e `DELETE /api/config/key`: só aceitos de 127.0.0.1 **sem** cabeçalho `Origin` (a página não consegue; só o processo principal). A chave fica só na memória do núcleo, nunca em log.
- A origem `armes://app` já é aceita (CORS com `GET, POST, PATCH, DELETE`, `content-type`, `last-event-id`), inclusive no SSE.

## O que falta (exatamente)

### 1. `desktop/src/main.cjs`: subir e parar o núcleo

No `app.whenReady()`, antes de `createWindow()`:

```js
const { spawn } = require("node:child_process");
const net = require("node:net");

let core = null;          // processo do núcleo
let coreUrl = null;       // http://127.0.0.1:<porta>

function freePort() {
  return new Promise((ok, fail) => {
    const s = net.createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); });
  });
}

async function startCore() {
  const port = await freePort();
  const data = app.getPath("userData");
  // empacotado: dist/src/server/main.js (npm run build:core) com o Node embutido do Electron
  // desenvolvimento: tsx direto do repositório
  const repo = path.resolve(ROOT, "..");
  const entry = app.isPackaged ? path.join(process.resourcesPath, "core", "dist", "src", "server", "main.js") : path.join(repo, "src", "server", "main.ts");
  const args = app.isPackaged ? [entry] : [path.join(repo, "node_modules", "tsx", "dist", "cli.mjs"), entry];
  core = spawn(process.execPath, args, {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      ARMES_PORT: String(port),
      ARMES_DB: path.join(data, "armes.db"),
      ARMES_PROJECTS_DIR: path.join(data, "projetos"),
      // a chave NÃO vai por variável de ambiente: segue por POST depois que o núcleo responder
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  core.stderr.on("data", (d) => console.error("[armes][núcleo]", String(d).trim()));
  core.on("exit", (code) => { core = null; if (code) console.error("[armes][núcleo] saiu com", code); });
  coreUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {           // até ~10 s
    try { if ((await net.fetch(coreUrl + "/api/health")).ok) break; } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  await pushKey();
}

/** Repassa a chave do cofre ao núcleo (ou tira, se a pessoa removeu). Nunca registra a chave. */
async function pushKey() {
  if (!coreUrl) return;
  const key = keystore.getKey();
  await net.fetch(coreUrl + "/api/config/key", key
    ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }) }
    : { method: "DELETE" }).catch(() => {});
}

app.on("before-quit", () => { if (core) core.kill(); });
```

Observações:
- `net.fetch` do processo principal não manda `Origin`, que é o que a rota da chave exige. (`globalThis.fetch` do Node também serve.)
- Empacotar o núcleo: copiar `dist/` (`npm run build:core`), `node_modules` de produção (`@earendil-works/pi-ai`, `yaml`), `armes.config.yaml`, `workflows/` e `bancadas/` para `resources/core` em `desktop/scripts/pack.mjs`. O `ROOT` do núcleo (`src/core/config.ts`) é calculado a partir de `dist`, então a árvore copiada precisa manter `dist/src/...` ao lado desses arquivos.
- Node do Electron: o núcleo usa `node:sqlite` (Node ≥ 22.13). Conferir se a versão do Electron em uso traz um Node com `node:sqlite`; se não, rodar o núcleo com o Node do sistema ou empacotar um Node.

### 2. `keystore.cjs` / registro do IPC: avisar o núcleo quando a chave muda

Depois de `save` com `ok: true` e depois de `clear`, chamar `pushKey()`. O jeito menos invasivo, sem tocar no `keystore.cjs`, é embrulhar no `main.cjs`:

```js
// no lugar de keystore.register(fromApp)
const { ipcMain } = require("electron");
const guard = (fn) => async (e, ...a) => (fromApp(e) ? fn(...a) : { ok: false, reason: "origem" });
ipcMain.handle("armes:key:status", guard(() => keystore.status()));
ipcMain.handle("armes:key:save", guard(async (raw, opts) => { const r = await keystore.save(raw, opts); if (r.ok) await pushKey(); return r; }));
ipcMain.handle("armes:key:clear", guard(async () => { const r = keystore.clear(); if (r.ok) await pushKey(); return r; }));
```

### 3. CSP da página

Hoje: `connect-src 'self'`. Precisa liberar só a porta do núcleo, conhecida depois de `startCore()`. Trocar a constante `CSP` por uma função usada no `protocol.handle`:

```js
const csp = () => `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self'; connect-src 'self'${coreUrl ? " " + coreUrl : ""}; object-src 'none'; base-uri 'self'; form-action 'none'`;
// ...
return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp(), ...noCache } });
```

E garantir que `createWindow()` só carrega a página depois de `startCore()` (senão a CSP sai sem a porta).

### 4. `preload.cjs`: dizer à página onde está o núcleo

Passar a URL por `additionalArguments` (como já é feito com `--armes-test`) e expor no `armesDesktop`, sem nenhum segredo:

```js
// main.cjs, webPreferences.additionalArguments
additionalArguments: [...(TEST ? ["--armes-test"] : []), ...(coreUrl ? ["--armes-core=" + coreUrl] : [])],

// preload.cjs
const coreArg = process.argv.find((a) => a.startsWith("--armes-core="));
contextBridge.exposeInMainWorld("armesDesktop", {
  // ...o que já existe...
  core: coreArg ? coreArg.slice("--armes-core=".length) : null,   // ex.: "http://127.0.0.1:53124"
});
```

### 5. A página (fora deste pedido)

Trocar o mock (`AppData` em memória) por chamadas a `armesDesktop.core + "/api/projects..."` e `EventSource(core + "/api/projects/<id>/events")`. Os formatos já seguem o `AppData` (docs/API.md). Isso é mudança de interface e fica para quando o Breno aprovar.

## Riscos e o que conferir ao aplicar

- **Qualquer processo local fala com o núcleo** (já é assim com a UI antiga). Se quiser fechar: o `main.cjs` gera um token aleatório, passa ao núcleo por variável (`ARMES_CORE_TOKEN`) e à página pelo preload, e o núcleo passa a exigir o cabeçalho. Não implementado ainda.
- **Private Network Access** do Chromium: `armes://app` (seguro) chamando `http://127.0.0.1` costuma ser aceito porque 127.0.0.1 é tratado como confiável; conferir no smoke (`desktop/tools/smoke.mjs`).
- **Fechar o app no meio de uma execução**: o núcleo grava checkpoint; ao abrir de novo, a execução volta pedindo confirmação (docs/RESILIENCIA.md).
