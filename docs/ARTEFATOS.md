# Artefatos HTML (painéis, tabelas, gráficos e protótipos que os agentes apresentam)

Um artefato é uma página HTML que um agente monta para mostrar algo visual. O app a exibe isolada, sem rede, numa aba do projeto, numa peça do whiteboard, no modal ou no cartão do chat global.

Código:
- Núcleo: `src/projects/artefatos.ts` (registro, versões, empacotador, extração do bloco), `src/projects/artefatos-libs.ts` (bibliotecas embutidas), `src/projects/artefatos-demo.ts` (modo demo) e `src/server/artefatos-api.ts` (rotas).
- App de desktop: `desktop/src/artefatos.cjs` (protocolo `armes-artefato://`, Abrir no navegador, Exportar).
- Front: `design/catalogo/components/app/artefato-embed.js` e `.css`.
- Testes: `test/artefatos.test.ts` e a verificação de isolamento no Electron em `desktop/tools/smoke.mjs`.

## Fluxo

| Quem | Como apresenta | Onde o HTML fica |
|---|---|---|
| Especialista que grava | grava `artefatos/<id>/index.html` (CSS, JS e imagens podem ficar na mesma pasta) e chama a ferramenta `apresentar_artefato(caminho, titulo)` | pasta do projeto, `artefatos/<id>/` |
| Chefe do projeto | escreve um bloco ` ```artefato Título ` com o HTML completo na resposta | o núcleo grava `artefatos/<id>/index.html` na pasta do projeto |
| Chat global | o mesmo bloco | `<dados>/artefatos-globais/<id>/` (não toca pasta de projeto) |
| Especialista `designer` | grava `artefatos/<pasta>/<arquivo>.html` e cita o caminho; a página abre quando a pessoa clica nele | pasta do projeto (veja "Abrir pelo caminho") |

O bloco aceita duas formas:
- HTML cru, com o título na linha da cerca.
- JSON `{ "titulo", "html", "id"? }`.

Até 2 artefatos por resposta. O bloco sai do texto da mensagem, e os `delta` ao vivo nunca o mostram. A mensagem ganha `artefato: { id, projectId, titulo, versao, benchId?, chars? }`, que vira o cartão "Ver artefato". `chars` é o tamanho do HTML embutido na resposta, que conta no contexto da conversa (`ctxParts.conversa`).

**Versão nova:** apresentar de novo com o mesmo título (o id sai do título) ou com o mesmo `id`/caminho cria uma versão nova do mesmo artefato.

**Restaurar** uma versão antiga cria uma versão nova com aquele conteúdo (`restauradaDe`) e não mexe na pasta.

### Abrir pelo caminho

`POST /api/projects/:id/artefatos { caminho }` registra uma página `.html` da pasta do projeto e devolve o artefato. A tela usa isso, se `/api/versao` tem o recurso `artefato-arquivo`:

- clicar numa página de `artefatos/`, com pasta própria ou solta, ou numa de conversa sem pasta, abre a página;
- o resto do HTML do projeto abre no código, porque costuma depender do servidor do site, e o botão "Ver página" mostra a página;
- na página, "Ver código" abre o arquivo;
- a página aberta é relida quando a conversa para, se ela ou um arquivo da pasta dela foi gravado depois da versão guardada.

Só o que está na pasta da página é embutido, e arquivo de senha (`.env`, chaves) nunca é. Não existe no chat global.

- **Id:** `index.html` fica com o id da pasta (`direcoes`), o mesmo de `apresentar_artefato`. Outro arquivo tem id próprio, o caminho sem `artefatos/` e sem extensão (`direcoes-a`, `animacoes-ui`), para `a.html` e `b.html` não virarem versões um do outro. Se esse id já é de outra pasta ou de outro arquivo, ganha 8 letras do hash do caminho no fim. Se a pasta com esse nome só aparece depois, o id passa a ser dela, e a página leva as versões para o id com hash.
- **Título:** o `<title>` da página, ou o nome do arquivo. Página que um agente apresentou mantém o título e a autoria que ele deu.
- **Versão:** só se o conteúdo empacotado mudou. `apresentar_artefato` continua criando versão a cada chamada, com o id da pasta para qualquer arquivo dela.

## Bibliotecas embutidas (sem rede)

Referenciadas por `armes:lib/<nome>` em `<link href>` ou `<script src>`. O empacotador embute o conteúdo.

- `estilo.css`: tipografia, cartões (`.cartoes`/`.cartao`), tabela, etiquetas e números, nos modos claro e escuro (`prefers-color-scheme`).
- `graficos.js`: `ArmesGraficos.barras(el, dados, opções)` e `ArmesGraficos.linhas(...)`, em SVG próprio e pequeno.
- `markdown.js`: `ArmesMarkdown.render(texto)` e `ArmesMarkdown.into(el, texto)`.

## Empacotamento

Ao registrar, o núcleo embute no próprio HTML:
- o CSS e o JS locais (caminho relativo dentro da pasta do artefato);
- as imagens e as fontes locais (`url()` de `@font-face`, relativa ao CSS que a cita), como `data:`;
- a página de um `<iframe src="a.html">` da mesma pasta, como `srcdoc`, empacotada do mesmo jeito;
- as bibliotecas `armes:lib/*`.

Nada é buscado na rede. Uma referência externa (`http:`, `https:`, `//`, CDN) fica como está e vira um **aviso** guardado no artefato: dentro do app ela não carrega.

**Quadros.** É um nível só: o `<iframe>` de dentro da página embutida não entra, e uma página não embute a si mesma. Quadro de subpasta, de outra pasta ou aninhado vira aviso. A página embutida abre sem o que vem depois de `?` ou `#` no endereço, também com aviso.

**Links.** O artefato é uma página só: seguir `<a href="a.html">` trocaria o quadro por "Artefato não encontrado", sem volta. Por isso, na página que tem quadro embutido ou link para outra página local, o empacotador põe um script no fim que trata o clique:
- link para uma página embutida: ela abre por cima, em tamanho real, com "Voltar" (ou Esc);
- link para outra página local: um aviso diz para abrir o arquivo pelo chat;
- dentro da página embutida, `#secao` só rola (no `srcdoc`, a âncora aponta para o endereço de fora e o Chromium a bloquearia), e qualquer outro link mostra o aviso.

O script não trata `location.href = "a.html"` feito pela própria página.

**Fontes.** Além da pasta do artefato, só `artefatos/fontes/` pode ser lida (`../fontes/x.woff2`), e só arquivo `.woff2`, `.woff`, `.ttf` ou `.otf`: é a pasta que as telas do `designer` dividem.

Os caminhos passam pela mesma checagem do `safeResolve`: nada fora da pasta do projeto, sem `..`, sem junção ou link simbólico para fora e sem hardlink. Só são aceitos arquivos `.html`.

## Limites

| Limite | Valor |
|---|---|
| Tamanho depois de empacotar, com as páginas dos quadros | 2 MB (413) |
| Soma dos arquivos e bibliotecas citados, contando cada citação | 2 MB (413), conferida durante a leitura: o mesmo arquivo citado mil vezes não enche a memória |
| Tempo para empacotar | 3 s (413): marcação malfeita de propósito não trava o núcleo |
| HTML num bloco da resposta | 256 KB |
| Artefatos por projeto (e no global) | 50 (409; atualizar um que existe continua valendo) |
| Versões guardadas por artefato | 30 (as mais antigas saem) |
| Título | 120 caracteres |
| Id | `^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$` |

Projeto arquivado não recebe artefato novo (409).

## Segurança (o requisito central)

- O artefato roda num `<iframe sandbox="allow-scripts">` **sem** `allow-same-origin`. A origem é opaca (`null`): o artefato não lê a página do app nem o `localStorage`, e não alcança o token nem a API do núcleo.
- Ele é servido pelo protocolo próprio `armes-artefato://<projeto>.<id>/` (`global.<id>` para o chat global), registrado em `desktop/src/artefatos.cjs`. O processo principal busca o conteúdo no núcleo com o token, e a página nunca vê o token. A resposta leva a CSP abaixo e mais `sandbox allow-scripts`:

  `default-src 'none'; script-src 'unsafe-inline' armes-artefato:; style-src 'unsafe-inline'; img-src data: blob: armes-artefato:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'`

  Sem rede: `fetch`, XHR, WebSocket, imagens e fontes externas e formulários são barrados.
- O WebRTC, que a CSP não cobre, é fechado em dois lugares. O preload da janela roda em todos os quadros (`nodeIntegrationInSubFrames`, com sandbox) e apaga `RTCPeerConnection` antes dos scripts da página; nesses quadros ele não faz mais nada, e a ponte do app não aparece. A resposta leva também `Connection-Allowlist: (response-origin)`, que os quadros criados pela página herdam: segura o `<iframe src="javascript:...">`, onde o preload não roda, e deixa `location.reload()` funcionar. Quem insiste ali perde o processo do quadro (o Electron 45 o encerra), e o app segue.
- `frame-src 'none'` continua: nenhum quadro carrega endereço. O `srcdoc` não é um pedido de endereço, então abre, e herda a CSP e o sandbox do artefato: origem opaca, sem rede e sem armazenamento, e sem alcançar nem a página que o contém.
- A CSP da página principal ganhou `frame-src armes-artefato:`. Ela só enquadra esse protocolo, e os pedidos de permissão vindos desses quadros são negados.
- **Única conversa** com o artefato: o protocolo injeta uma ponte que manda `postMessage({ armesArtefato: 1, tipo: "altura", altura })`. O pai só aceita essa mensagem de um iframe que ele mesmo montou (confere pelo `contentWindow`).
- **Abrir no navegador**: mostra um aviso, grava uma cópia temporária com a CSP numa `<meta>` e abre com o navegador padrão. A `<meta>` é a primeira coisa da página, porque só vale para o que vem depois dela. Ela barra `fetch`, imagem, fonte e script de fora. Não barra WebRTC, janela nova, link nem ir para outro endereço, e não há sandbox: ali o artefato consegue mandar dados para fora, e o aviso diz isso.
- **Exportar**: diálogo de salvar, arquivo `<id>-v<n>.html`, sem CSP. Aberto fora do app, ele é uma página comum, com rede e tudo.
- Fora do app de desktop (página aberta direto no navegador), o artefato não é renderizado e aparece um aviso.
- O teste `test/artefatos.test.ts` confere que a CSP do protocolo é idêntica à do núcleo e que o front não usa `allow-same-origin`.

**Prova no Electron de verdade** (`node desktop/tools/smoke.mjs --artefatos`, em modo demo e sem chaves; com `ARMES_OFFSCREEN=1` não abre janela): o chefe demo apresenta um bloco de teste e o iframe abre na aba. O resultado medido de dentro do quadro foi `{"script":true,"origin":"null","parent":false,"storage":false,"csp":["connect-src"],"fetch":"bloqueado"}`.

A mesma prova abre uma página de comparar pelo caminho e mede de dentro do `srcdoc` (Electron 45.3.1): `{"url":"about:srcdoc","origin":"null","csp":["connect-src","img-src"],"parent":false,"top":false,"storage":false,"idb":false,"fetch":"bloqueado","fonte":1,"clipboard":"bloqueado"}`. `fonte: 1` é o woff2 de `artefatos/fontes/` carregado.

Depois, uma página hostil e outra igual embutida nela em `srcdoc` tentam sair por todo caminho conhecido, para um servidor local que conta o que chega: `fetch`, XHR, beacon, WebSocket, SSE, imagem, CSS, fonte, script, `import()`, worker, `<link>` de todo tipo, mídia, `object`, formulário, janela, `ping`, navegação do quadro e da página do app, `meta refresh`, WebRTC (também num quadro `javascript:`), armazenamento e quadros aninhados com `allow-same-origin`. Nada chega. Os caminhos de arquivo (`..`, junção, link físico, codificado) e as páginas enormes estão em `test/artefatos.test.ts`.

## Rotas

Iguais para `/api/projects/:id/artefatos…` e `/api/global/artefatos…`. Todas exigem o token. Detalhes em `docs/API.md`.

| Rota | O que faz |
|---|---|
| `GET …/artefatos` | lista (resumos, o mais recente primeiro) |
| `POST /api/projects/:id/artefatos` | `{ caminho }` abre como artefato uma página `.html` da pasta (só em projeto; no global, 405) |
| `GET …/artefatos/:aid` | detalhe com `versoes` |
| `GET …/artefatos/:aid/conteudo[?v=n]` | o HTML, com CSP e `sandbox allow-scripts`, `nosniff`, `no-store` e `x-armes-artefato-versao` |
| `POST …/artefatos/:aid/restaurar` | `{ versao }` cria uma versão nova com aquele conteúdo (409 se já é a atual) |
| `GET …/artefatos/:aid/exportar[?v=n]` | o HTML como anexo |

Também:
- `GET /api/projects/:id` traz `artefatos` (resumos).
- O SSE do projeto e o do global mandam `artefato` com `{ projectId, benchId?, artefato }`.

## Front

- `ArtefatoEmbed.mount(el, ref, { interactive, fit })`:
  - a prévia é uma miniatura em escala, sem ponteiro nem foco, e só carrega quando aparece na tela;
  - o modo interativo mostra a página de verdade.
- `ArtefatoEmbed.modal(ref)` abre o modal, com foco preso, Esc, transição de 300 ms e os botões Versões (ver e restaurar), Copiar, Exportar e Abrir no navegador.
- `ArtefatoEmbed.panel(el, ref)` é a aba do projeto, com o id `a:<id>`. Ela fica lembrada entre aberturas, e uma versão nova atualiza a própria aba.
- `ArtefatoEmbed.cardHtml(ref, { preview })` é o cartão "Ver artefato". No chat do chefe, ele abre a aba. No chat global, ele abre o modal e tem uma prévia expansível.
- Whiteboard: um artefato novo vira peça (kind `diagram` com `spec.artefato`, id `art:<id>`) com prévia ao vivo, e o duplo clique abre o modal.
- `core-link.js` repassa o evento SSE como `AppData 'artefato'` e mantém `project.artefatos`.

## Modo demo

No chat do projeto, os pedidos com "dashboard", "painel", "tabela", "gráfico" ou "artefato" recebem um painel montado com o custo do projeto. No chat global, os mesmos pedidos recebem um painel com os projetos.

Se a mensagem já traz um bloco ` ```artefato `, o demo o apresenta como veio. É assim que o harness testa HTML arbitrário sem chave.

## Fase 2 (não implementada)

- **Captura do render em PNG**: `webContents.capturePage` do quadro, no processo principal, para anexar ao contexto do agente ou ao whiteboard como imagem.
- **Selecionar um elemento para comentar**: um modo de seleção injetado pela ponte, que manda só o seletor e o texto do elemento (nunca o DOM inteiro) por `postMessage` com um tipo novo e aceito explicitamente pelo pai. O comentário vira uma mensagem ao agente que fez o artefato.

## Lacunas conhecidas

- Apagar um projeto (`ProjectStore.deleteProject`) não apaga as linhas de `project_artefatos` e de `project_artefato_versoes`.
- Cada página aberta pelo caminho conta nos 50 artefatos do projeto, e não há como apagar um artefato.
- Peças de artefato só nascem para artefatos novos: os que já existiam ao abrir o quadro não viram peça sozinhos.
