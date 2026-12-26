# Ponte app de desktop ↔ núcleo (aplicado)

O app de desktop (`desktop/`) sobe o núcleo do Armes (`src/server/main.ts`, docs/API.md) ao abrir, passa a ele a chave do cofre e diz à página onde ele está. Tudo abaixo está aplicado e verificado por `desktop/tools/core-check.mjs` (em desenvolvimento e no `Armes.exe` empacotado).

## O que o núcleo oferece (lado do servidor)

- `startServer({ port, dbPath, projectsDir, openrouterKey, coreToken })` ou as variáveis `ARMES_PORT`, `ARMES_DB`, `ARMES_PROJECTS_DIR`, `ARMES_OPENROUTER_KEY`, `ARMES_CORE_TOKEN`; escuta só em `127.0.0.1`.
- `GET /api/health` → `{ ok, mode, hasKey, ... }` (aberto, sem token: só diz se está no ar).
- `POST /api/config/key { key }` e `DELETE /api/config/key`: só de 127.0.0.1 **sem** `Origin` (a página não consegue; só o processo principal). A chave fica só na memória do núcleo.
- Com `ARMES_CORE_TOKEN` definido, todo `/api/*` (menos `GET /api/health`) e `/events` exigem `x-armes-token` ou `?token=`; sem ele, 401. O CORS de `armes://app` aceita o cabeçalho `x-armes-token`.

## O que o app faz (aplicado)

### 1. Sobe e para o núcleo: `desktop/src/core.cjs`, chamado por `desktop/src/main.cjs`

- **Runtime:** o Node embutido do Electron (`process.execPath` com `ELECTRON_RUN_AS_NODE=1`). Conferido: o Electron 45.3.1 traz o **Node 24.22.2**, com `node:sqlite` (SQLite 3.53.4). Não precisa empacotar outro Node; `ARMES_CORE_NODE=<node.exe>` troca pelo Node do sistema se um dia for preciso.
- **Entrada:** empacotado, `resources/core/dist/src/server/main.js`; em desenvolvimento, `src/server/main.ts` do repositório com `--import <tsx>/dist/loader.mjs` (um processo só, para matar sem deixar filho órfão). `ARMES_CORE_DIST=1` usa `dist/` em dev; `ARMES_CORE_DIR` aponta outra raiz.
- **Ordem no `app.whenReady()`:** registra IPC e protocolo → `core.start()` (porta livre em 127.0.0.1, espera `/api/health` até 20 s, repassa a chave) → só então `createWindow()`. Se o núcleo não subir (arquivos ausentes, erro, sem resposta), a janela abre mesmo assim **em modo demonstração** (sem `core`) e o motivo vai para o log (`[armes][núcleo] ...`, com as últimas linhas do stderr). `ARMES_NO_CORE=1` força esse modo.
- **Ambiente do filho:** `ARMES_PORT`, `ARMES_DB=<userData>/armes.db`, `ARMES_PROJECTS_DIR=<userData>/projetos`, `ARMES_PROJECT=<userData>/projeto` (pasta dos agentes com ferramentas, para nada ser gravado dentro da pasta do app), `ARMES_CORE_TOKEN`. `ARMES_OPENROUTER_KEY` é retirada do ambiente herdado: a chave só vai por POST. O `cwd` do filho é o `userData` (não trava a pasta do executável). `userData` = `%APPDATA%\Armes`. A pasta de dados das Configurações (`config.json` e as `tecnicas/` do usuário) é a mesma do `ARMES_DB`, ou seja, o `userData` (`ARMES_DATA_DIR` sobrepõe; docs/API.md, seção "Configurações"). As técnicas embutidas (`tecnicas/`) vão no pacote por `scripts/stage-core.mjs`.
- **Chave:** `pushKey()` manda `POST /api/config/key` (ou `DELETE`, se não há chave) com `fetch` do Node no processo principal (sem `Origin`) e com o token. Roda na subida e depois de salvar ou remover a chave. Os handlers `armes:key:*` foram registrados no `main.cjs` (mesma guarda de origem do `keystore.register`, que deixou de ser chamado) para chamar `pushKey()` depois de `save` com `ok` e de `clear`. A chave nunca vai para log.
- **Queda:** se o núcleo sair sem ter sido pedido, o app reinicia **uma vez**, na mesma porta e com o mesmo token (a página e a CSP continuam valendo, sem recarregar) e avisa a página (`{ state: "restarted" }`). Se cair de novo, avisa (`{ state: "down" }` para a página e, fora dos testes, um diálogo do Windows) e não insiste.
- **Saída:** `will-quit` fecha o stdin do núcleo e espera ele encerrar sozinho (5 s, depois derruba; prazo geral de 9 s); `process.on("exit")` derruba o que sobrar. Se o app morrer sem passar por aí, `desktop/src/core-watchdog.cjs` (carregado no filho com `--require`) percebe o stdin fechado e encerra o núcleo: nada de processo órfão segurando a porta e o `armes.db`.

### 2. CSP da página

`connect-src 'self' http://127.0.0.1:<porta do núcleo>` (função `csp()` no `protocol.handle`); sem núcleo, só `'self'`. Como a janela só carrega depois de `core.start()`, a CSP já sai com a porta. Conferido: o fetch ao núcleo passa; um fetch a outra porta de 127.0.0.1 é barrado pela CSP. Private Network Access não atrapalha (`armes://app` → `http://127.0.0.1` funciona, inclusive o preflight do CORS).

### 3. Preload: `window.armesDesktop`

- `armesDesktop.core`: URL do núcleo (`"http://127.0.0.1:53124"`) ou `null` em modo demonstração.
- `armesDesktop.coreToken`: string aleatória (32 bytes, base64url) gerada no processo principal a cada abertura; `null` sem núcleo.
- `armesDesktop.onCoreStatus(fn)`: avisos `{ state: "restarted" | "down", url }`; devolve a função que para de ouvir.
- Diferente da proposta, URL e token **não** vão por `additionalArguments` (a linha de comando do renderizador é visível a outros processos): o preload pede por IPC síncrono (`armes:core:info`), e o processo principal só responde à página `armes://app/`.

### 4. Empacotamento: `desktop/scripts/stage-core.mjs`, chamado por `scripts/pack.mjs`

`npm run pack` (e portanto `npm run installer`) roda `npm run build:core` na raiz e copia para `dist/Armes-win32-x64/resources/core`: `dist/src/**` (sem `.map`/`.d.ts`), `package.json` (`"type": "module"`), `armes.config.yaml`, `agentes/`, `skills-ecc/`, `src/providers/pricing.yaml` (lido em tempo de execução a partir do ROOT) e as dependências de produção (entradas da `package-lock.json` da raiz sem `dev`, copiadas de `node_modules`, sem rede): 91 pacotes, ~78 MB. O `ROOT` do núcleo (`src/core/config.ts`, `dist/src/core/../../..`) cai em `resources/core`: conferido no `Armes.exe` (o núcleo carrega config e agentes e não cria nada em `resources/core`).

### 5. A página

Já consome `armesDesktop.core` / `coreToken` (trabalho do front: `design/catalogo/components/app/core-link.js`).

### 6. Artefatos HTML: protocolo `armes-artefato://` (`desktop/src/artefatos.cjs`)

Desenho completo: `docs/ARTEFATOS.md`.

- **Registro**: `armes-artefato` é registrado como esquema privilegiado (`standard`, `secure`) no mesmo `registerSchemesAsPrivileged` do `armes`. O `protocol.handle` é ligado depois do `armes`.
- **Endereço**: `armes-artefato://<projeto>.<id>/[?v=n]`, ou `global.<id>` para os artefatos do antigo chat global.
- **Caminho do conteúdo**: o processo principal busca `GET /api/(projects/<projeto>|global)/artefatos/<id>/conteudo` no núcleo com `x-armes-token`. A página e o artefato nunca veem o token.
- **Resposta do protocolo**: CSP sem rede (idêntica a `CSP_ARTEFATO` do núcleo, conferido por teste) mais `sandbox allow-scripts`, `nosniff`, `no-referrer` e `no-store`. O protocolo injeta a ponte de altura, que manda só `postMessage({ armesArtefato: 1, tipo: "altura", altura })`.
- **CSP da página principal**: ganhou `frame-src armes-artefato:`. Os pedidos de permissão (câmera, notificações...) vindos desses quadros, inclusive de origem `null`, são negados.
- **Preload**: `armesDesktop.artefato = { protocol: true, abrirNoNavegador(ref), exportar(ref) }`, com `ref = { projeto, id, versao? }`.
  - IPC `armes:artefato:abrir`: aviso, cópia temporária com a CSP numa `<meta>`, `shell.openPath`.
  - IPC `armes:artefato:exportar`: diálogo de salvar.
  - Os dois só respondem à página `armes://app/`.
- **No front**: o `<iframe sandbox="allow-scripts">` fica sem `allow-same-origin`, logo com origem opaca (`artefato-embed.js`).
- **Verificação**: `node tools\smoke.mjs` (demo, sem chaves) apresenta um artefato de teste e mede de dentro do quadro: o script roda, a origem é `null`, `parent.document` e `localStorage` falham, e o `fetch` externo é barrado pela CSP (`connect-src`).

## Como verificar

```powershell
cd desktop
$env:ARMES_MODE="demo"            # nunca gasta API
node tools\core-check.mjs         # dev: núcleo sobe, core/coreToken na página, health 200 com token, /api/projects 401 sem token e com token errado, CSP, SSE com ?token=, queda e reinício
npm run pack
$env:ARMES_EXE="$PWD\dist\Armes-win32-x64\Armes.exe"; node tools\core-check.mjs   # o mesmo no executável
node tools\core-check.mjs --no-crash   # confere também que fechar o app fecha o núcleo
```

## Riscos que continuam

- O token protege contra páginas e processos que não o conhecem, mas qualquer processo do mesmo usuário Windows pode ler o ambiente do processo do núcleo. É o mesmo nível de confiança do cofre (`safeStorage`, por usuário).
- O `/events` antigo (UI antiga) só manda os cabeçalhos no primeiro evento: um `EventSource` nele fica "conectando" até haver evento. O SSE dos projetos (`/api/projects/<id>/events`) não tem esse problema.
- Fechar o app no meio de uma execução: o núcleo é encerrado na hora; ele grava checkpoint e, ao abrir de novo, a execução volta pedindo confirmação (docs/RESILIENCIA.md).
