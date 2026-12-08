# Armes · app de desktop (Electron)

O app final do Armes (a tela do harness em `design/catalogo/components/app/`) como aplicativo de desktop. O catálogo de componentes e as páginas de estudo ficam só no repositório; não vão no executável. A tela é a do artefato: mesma interface, mesmas animações, mesmo comportamento. Os dados são de demonstração (mock), como no protótipo.

## Abrir com um atalho (Windows)

1. Dê dois cliques em **`Criar-atalho.cmd`** (na raiz do repositório; só uma vez). Ele cria o atalho **Armes**, com ícone, na Área de Trabalho e no Menu Iniciar.
2. Abra o Armes pelo atalho. Na primeira vez (e quando o design mudar) aparece uma janela por alguns instantes instalando e empacotando; depois o app abre direto.

O atalho chama `Armes.vbs`, que usa `scripts/launch.mjs`: instala (`npm install` em `desktop/`), empacota em `desktop/dist/Armes-win32-x64/Armes.exe` quando o design ou o código mudou, e abre o executável. Requisito: Node 22.13 ou mais novo. Erros ficam em `.armes/electron.log`.

## Para quem só quer usar: instalador
`npm run installer` gera `desktop/dist-installer/Armes-Setup-<versão>.exe`: um arquivo, dois cliques, sem administrador, com atalho na Área de Trabalho e no Menu Iniciar. Na primeira abertura o app pede a chave do OpenRouter numa janela e guarda tudo sozinho (a chave fica criptografada pelo Windows, só neste computador). Como publicar o instalador para outras pessoas baixarem, o aviso do SmartScreen e onde ficam os dados estão em **[DISTRIBUICAO.md](DISTRIBUICAO.md)**.

## Projeto "Armes" dentro do app
O app já abre com um projeto de exemplo real: o próprio Armes (bancadas, etapas, diagramas, estudos de desempenho, referências visuais e o quadro montado). Os dados vêm de `design/catalogo/components/app/seed/` (`armes-estrutura.js`, `armes-arquivos.js`, `armes-estudos.js`, `armes-diagramas.js`, montados por `seed-armes.js`). As imagens ficam em `design/catalogo/assets/armes/referencias/` e entram no executável.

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
- Dados do usuário em `%APPDATA%\Armes`: tema e janela, `armes-secrets.json` (chave, criptografada) e `rascunho.json` (Rascunho).

## Desenvolvimento
```bash
cd desktop
npm install            # instala o Electron e gera desktop/fonts
npx electron .         # abre lendo design/catalogo ao vivo
npm run pack           # gera dist/Armes-win32-x64/Armes.exe
```

### Testes e medição (rode pelo PowerShell: no Bash do Claude Code a GPU fica desligada)
```powershell
node tools\smoke.mjs                 # passa por todas as telas: erro de console, texto sobreposto/cortado, capturas
node tools\perf.mjs                  # RAM, CPU, quadros perdidos e vazamento, por cenário (tools\scenarios\*.mjs)
node tools\perf.mjs --throttle=4     # o mesmo com a CPU 4x mais lenta
node tools\ab.mjs                    # compara pixel a pixel com o artefato original (commit 16712fa) no Edge
```
Detalhes da API de teste em `tools/LEIA-ME.md`.
