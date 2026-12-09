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
| Agente principal de uma bancada (com permissão de gravar) | grava `artefatos/<id>/index.html` (CSS, JS e imagens podem ficar na mesma pasta) e chama a ferramenta `apresentar_artefato(caminho, titulo)` | pasta do projeto, `artefatos/<id>/` (o caminho `artefatos/**` entra nos `writePaths` do workflow da bancada) |
| Chefe do projeto | escreve um bloco ` ```artefato Título ` com o HTML completo na resposta | o núcleo grava `artefatos/<id>/index.html` na pasta do projeto |
| Chat global | o mesmo bloco | `<dados>/artefatos-globais/<id>/` (não toca pasta de projeto) |

O bloco aceita duas formas:
- HTML cru, com o título na linha da cerca.
- JSON `{ "titulo", "html", "id"? }`.

Até 2 artefatos por resposta. O bloco sai do texto da mensagem, e os `delta` ao vivo nunca o mostram. A mensagem ganha `artefato: { id, projectId, titulo, versao, benchId?, chars? }`, que vira o cartão "Ver artefato". `chars` é o tamanho do HTML embutido na resposta, que conta no contexto da conversa (`ctxParts.conversa`).

**Versão nova:** apresentar de novo com o mesmo título (o id sai do título) ou com o mesmo `id`/caminho cria uma versão nova do mesmo artefato.

**Restaurar** uma versão antiga cria uma versão nova com aquele conteúdo (`restauradaDe`) e não mexe na pasta.

## Bibliotecas embutidas (sem rede)

Referenciadas por `armes:lib/<nome>` em `<link href>` ou `<script src>`. O empacotador embute o conteúdo.

- `estilo.css`: tipografia, cartões (`.cartoes`/`.cartao`), tabela, etiquetas e números, nos modos claro e escuro (`prefers-color-scheme`).
- `graficos.js`: `ArmesGraficos.barras(el, dados, opções)` e `ArmesGraficos.linhas(...)`, em SVG próprio e pequeno.
- `markdown.js`: `ArmesMarkdown.render(texto)` e `ArmesMarkdown.into(el, texto)`.

## Empacotamento

Ao registrar, o núcleo embute no próprio HTML:
- o CSS e o JS locais (caminho relativo dentro da pasta do artefato);
- as imagens locais, como `data:`;
- as bibliotecas `armes:lib/*`.

Nada é buscado na rede. Uma referência externa (`http:`, `https:`, `//`, CDN) fica como está e vira um **aviso** guardado no artefato: dentro do app ela não carrega.

Os caminhos passam pela mesma checagem do `safeResolve`: nada fora da pasta do projeto, sem `..`, sem junção ou link simbólico para fora e sem hardlink. Só são aceitos arquivos `.html`.

## Limites

| Limite | Valor |
|---|---|
| Tamanho depois de empacotar | 2 MB (413) |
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
- A CSP da página principal ganhou `frame-src armes-artefato:`. Ela só enquadra esse protocolo, e os pedidos de permissão vindos desses quadros são negados.
- **Única conversa** com o artefato: o protocolo injeta uma ponte que manda `postMessage({ armesArtefato: 1, tipo: "altura", altura })`. O pai só aceita essa mensagem de um iframe que ele mesmo montou (confere pelo `contentWindow`).
- **Abrir no navegador**: mostra um aviso, grava uma cópia temporária com a CSP numa `<meta>` e abre com o navegador padrão.
- **Exportar**: diálogo de salvar, arquivo `<id>-v<n>.html`.
- Fora do app de desktop (página aberta direto no navegador), o artefato não é renderizado e aparece um aviso.
- O teste `test/artefatos.test.ts` confere que a CSP do protocolo é idêntica à do núcleo e que o front não usa `allow-same-origin`.

**Prova no Electron de verdade** (`node desktop/tools/smoke.mjs`, em modo demo e sem chaves): o chefe demo apresenta um bloco de teste e o iframe abre na aba. O resultado medido de dentro do quadro foi `{"script":true,"origin":"null","parent":false,"storage":false,"csp":["connect-src"],"fetch":"bloqueado"}`.

## Rotas

Iguais para `/api/projects/:id/artefatos…` e `/api/global/artefatos…`. Todas exigem o token. Detalhes em `docs/API.md`.

| Rota | O que faz |
|---|---|
| `GET …/artefatos` | lista (resumos, o mais recente primeiro) |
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

No chat do projeto, os pedidos com "dashboard", "painel", "tabela", "gráfico" ou "artefato" recebem um painel montado com as bancadas e o custo do projeto. No chat global, os mesmos pedidos recebem um painel com os projetos.

Se a mensagem já traz um bloco ` ```artefato `, o demo o apresenta como veio. É assim que o harness testa HTML arbitrário sem chave.

## Fase 2 (não implementada)

- **Captura do render em PNG**: `webContents.capturePage` do quadro, no processo principal, para anexar ao contexto do agente ou ao whiteboard como imagem.
- **Selecionar um elemento para comentar**: um modo de seleção injetado pela ponte, que manda só o seletor e o texto do elemento (nunca o DOM inteiro) por `postMessage` com um tipo novo e aceito explicitamente pelo pai. O comentário vira uma mensagem ao agente que fez o artefato.

## Lacunas conhecidas

- Apagar um projeto (`ProjectStore.deleteProject`) não apaga as linhas de `project_artefatos` e de `project_artefato_versoes`.
- Peças de artefato só nascem para artefatos novos: os que já existiam ao abrir o quadro não viram peça sozinhos.
