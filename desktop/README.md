# Armes · app de desktop (Electron)

O app final do Armes (a tela do harness em `design/catalogo/components/app/`) como aplicativo de desktop. O catálogo de componentes e as páginas de estudo ficam só no repositório; não vão no executável. A tela é a do artefato: mesma interface, mesmas animações, mesmo comportamento. Os dados vêm do **núcleo do Armes** (o servidor do harness, `src/server/`), que o app sobe sozinho ao abrir; se o núcleo não subir, o app abre só com o aviso de ligação ("Tentar de novo"). Não há projetos de exemplo no app nem no instalador.

## O núcleo dentro do app
- Ao abrir, `src/main.cjs` (via `src/core.cjs`) sobe o núcleo como processo filho, com o **Node embutido do Electron** (`ELECTRON_RUN_AS_NODE=1`; o Electron 45.3.1 traz o Node 24.22, que tem `node:sqlite`, conferido). Escolhe uma porta livre em `127.0.0.1`, espera `GET /api/health` (até 20 s), repassa a chave do cofre por `POST /api/config/key` (sem `Origin`; nunca por variável de ambiente nem log) e **só então** abre a janela.
- Dados do núcleo em `%APPDATA%\Armes`: `armes.db`, `projetos\` (pastas dos projetos) e `projeto\` (pasta dos agentes com ferramentas).
- Segurança: a cada abertura o app gera um token aleatório, passa ao núcleo em `ARMES_CORE_TOKEN` e à página pelo preload; a página manda `x-armes-token` (ou `?token=` no `EventSource`). A CSP da página libera `connect-src` só para `http://127.0.0.1:<porta do núcleo>`.
- A página recebe `window.armesDesktop.core` (URL, ex.: `http://127.0.0.1:53124`), `window.armesDesktop.coreToken` e `window.armesDesktop.onCoreStatus(fn)` (avisos `{ state: "restarted" | "down" }`). Sem núcleo, `core` e `coreToken` são `null`.
- Salvar ou remover a chave em Configurações avisa o núcleo na hora.
- Se o núcleo cair, o app reinicia **uma vez**, na mesma porta e com o mesmo token (a página não precisa recarregar); se cair de novo, avisa (diálogo e `onCoreStatus`) e não insiste. Ao fechar o app, o núcleo fecha junto; se o app morrer sem avisar, o núcleo percebe o stdin fechado (`src/core-watchdog.cjs`) e sai.
- Variáveis úteis: `ARMES_MODE=demo` (respostas simuladas, nunca gasta API), `ARMES_NO_CORE=1` (abre sem núcleo: só o aviso de ligação e o Rascunho), `ARMES_CORE_NODE=<node.exe>` (usa outro Node), `ARMES_CORE_DIST=1` (em desenvolvimento, usa `dist/` em vez do tsx), `ARMES_CORE_DIR=<pasta>` (outra raiz do núcleo), `ARMES_CORE_TIMEOUT_MS`.
- Em desenvolvimento o núcleo roda de `src/server/main.ts` do repositório pelo tsx (`--import`, um processo só): precisa de `npm install` na raiz. Empacotado, roda `resources/core/dist/src/server/main.js`.
- Mensagens do núcleo aparecem no console do processo principal com o prefixo `[armes][núcleo]`.

## Abrir com um atalho (Windows)

1. Dê dois cliques em **`Criar-atalho.cmd`** (na raiz do repositório; só uma vez). Ele cria o atalho **Armes**, com ícone, na Área de Trabalho e no Menu Iniciar.
2. Abra o Armes pelo atalho. Na primeira vez (e quando o design mudar) aparece uma janela por alguns instantes instalando e empacotando; depois o app abre direto.

O atalho chama `Armes.vbs`, que usa `scripts/launch.mjs`: instala (`npm install` em `desktop/`), empacota em `desktop/dist/Armes-win32-x64/Armes.exe` quando o design ou o código mudou, e abre o executável. Requisito: Node 22.13 ou mais novo. Erros ficam em `.armes/electron.log`.

## Para quem só quer usar: instalador
`npm run installer` gera `desktop/dist-installer/Armes-Setup-<versão>.exe`: um arquivo, dois cliques, sem administrador, com atalho na Área de Trabalho e no Menu Iniciar. Na primeira abertura o app pede a chave do OpenRouter numa janela e guarda tudo sozinho (a chave fica criptografada pelo Windows, só neste computador). Como publicar o instalador para outras pessoas baixarem, o aviso do SmartScreen e onde ficam os dados estão em **[DISTRIBUICAO.md](DISTRIBUICAO.md)**.

## Projeto "Armes" dentro do app
O app abre vazio (só o que está no banco). O projeto "Armes" (o próprio harness: bancadas, etapas, decisões, diagramas, estudos, referências visuais e o quadro montado) é **opcional** e entra por um importador que não roda na abertura: feche o app e rode, na raiz do repositório, `npm run seed:armes` (banco padrão `%APPDATA%\Armes\armes.db`; `--dry-run` mostra sem gravar, `--force` recria). Dados e imagens ficam em `tools/seed-armes/` (fora de `design/` e de `desktop/`, não entram no executável). Ver `tools/seed-armes/LEIA-ME.md`. Os testes (`tools/`) importam o Armes no perfil temporário de cada execução (`harness.mjs`, `ARMES_ID = "p-armes"`) e sempre rodam com `ARMES_MODE=demo`, sem chave no ambiente.

## Rascunho
O botão **Rascunho** na página inicial (ou Arquivo → Rascunho) abre um quadro avulso que **fica salvo neste computador até a pessoa apagar**, em `%APPDATA%\Armes\rascunho.json` (instalar por cima ou atualizar não apaga). Não é um projeto: não aparece na lista nem nas contagens. Detalhes (limite de 40 MB, fotos reduzidas a 1600 px, arquivo ilegível vira `rascunho.bak.json`, como apagar) em **[DISTRIBUICAO.md](DISTRIBUICAO.md#o-rascunho-quadro-avulso)**. O código: `src/draft.cjs` (arquivo e IPC `armes:draft:*`, só aceita a página `armes://app/`) e `design/catalogo/components/app/draft-store.js` (gravação com atraso curto e descarga ao sair; fora do Electron usa o `localStorage` como reserva).

## Atalhos dentro do app
`Ctrl+N` novo projeto · `Ctrl+,` configurações · `Ctrl+Shift+H` todos os projetos · `F11` tela cheia · `Ctrl+R` recarregar. O zoom da página é fixo (o app já se adapta à janela). `F12` (ferramentas de desenvolvedor) só existe ao rodar do código-fonte. A barra de menus aparece com `Alt`.

## Como funciona
- `src/main.cjs` serve o design pelo protocolo `armes://app/`. Em desenvolvimento lê `design/catalogo/` ao vivo (editou, recarregou, viu); empacotado, lê a cópia em `renderer/`.
- Fontes (Geist, Geist Mono e Instrument Sans) vêm de `@fontsource` e ficam em `desktop/fonts/`: o app abre sem internet. O link do Google Fonts nos HTML é trocado na hora de servir; os arquivos em `design/` não mudam.
- Código na tela de arquivos: colorido por um tokenizador próprio (`components/app/code-view.js`). O botão "Formatar" usa o Prettier standalone (MIT), guardado em `design/catalogo/vendor/prettier/` e carregado só no primeiro clique (nunca na abertura); o empacotamento copia `vendor/` inteira.
- Tema: o app guarda o tema em `localStorage` (`armes-theme`) e a barra de título nativa acompanha.
- Janela: lembra tamanho, posição e se estava maximizada; abrir o atalho de novo traz a janela existente.
- Dados do usuário em `%APPDATA%\Armes`: tema e janela, `armes-secrets.json` (chave, criptografada), `rascunho.json` (Rascunho) e os dados do núcleo (`armes.db`, `projetos\`, `projeto\`).

## Desenvolvimento
```bash
cd desktop
npm install            # instala o Electron e gera desktop/fonts (e npm install na raiz, para o núcleo)
npx electron .         # abre lendo design/catalogo ao vivo e sobe o núcleo do repositório (tsx)
npm run pack           # gera dist/Armes-win32-x64/Armes.exe, com o núcleo em resources/core
```
`npm run pack` compila o núcleo (`npm run build:core` na raiz) e `scripts/stage-core.mjs` copia para `resources/core`: `dist/src`, `package.json` (`"type": "module"`), `armes.config.yaml`, `workflows/`, `bancadas/`, `src/providers/pricing.yaml` e só as dependências de produção (pela `package-lock.json` da raiz, sem rede; ~78 MB, quase tudo do `@earendil-works/pi-ai` e dos SDKs que ele traz). A árvore mantém `dist/src` ao lado dos arquivos de dados porque o `ROOT` do núcleo (`src/core/config.ts`) é `dist/src/core/../../..`. `node scripts\pack.mjs --no-core-build` reaproveita o `dist/` da raiz.

### Testes e medição (rode pelo PowerShell: no Bash do Claude Code a GPU fica desligada)
```powershell
node tools\smoke.mjs                 # passa por todas as telas: erro de console, texto sobreposto/cortado, capturas
node tools\core-check.mjs            # ponte com o núcleo: armesDesktop.core/coreToken, health com token (200) e sem (401), CSP, queda e reinício
$env:ARMES_EXE="dist\Armes-win32-x64\Armes.exe"; node tools\core-check.mjs   # o mesmo no executável empacotado
node tools\perf.mjs                  # RAM, CPU, quadros perdidos e vazamento, por cenário (tools\scenarios\*.mjs)
node tools\perf.mjs --throttle=4     # o mesmo com a CPU 4x mais lenta
node tools\ab.mjs                    # compara pixel a pixel com o artefato original (commit 16712fa) no Edge
```
Detalhes da API de teste em `tools/LEIA-ME.md`.
