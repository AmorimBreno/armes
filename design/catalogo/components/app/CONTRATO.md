# Contrato do app completo (protótipo) · Armes

Decisões do usuário (valem para todos):
- Só UM chat com a IA: o **chat global**. O "chefe do projeto" deixa de existir (sem botão do chefe, sem blob do chefe, sem "conversar com o chefe").
- Só duas telas de projeto, ambas em tela grande (sem telas pequenas, sem responsivo mobile):
  1. **Visão de chat**: 3 colunas. Esquerda = chat global (docado). Meio = coluna MAIOR (~1.5x as outras) com abas no topo: "Resumo" (etapas + bancadas, como a tela atual de components/harness/project.html), uma aba por diagrama que a IA apresentou, e abas de bancada (Plano, Arquivos, Decisões, Agentes, Diagramas da bancada) ao clicar numa bancada. Direita = árvore de arquivos e pastas do projeto (expandir/recolher, teclado).
  2. **Whiteboard**: o canvas completo (components/board/board-flow.*). O chat vira uma coluna flutuante à ESQUERDA, aberta/fechada por um botão sempre no canto superior direito. Diagramas apresentados pela IA aparecem no canvas como peça "vídeo/gif" (renderização ao vivo, sem interação); duplo clique abre um modal 100% interativo.
- Custo e contexto: pílula + popover no topo direito, igual à tela atual (components/harness/project.html: `.usage`).
- Topo do projeto: seta de voltar (todos os projetos), botão com o nome do projeto (abre info/config em modo leitura + Editar), seletor Chat/Whiteboard no centro, e à direita o botão do chat (whiteboard) e o custo.
- Telas fora do projeto: todos os projetos (grade), novo projeto (3 passos), configurações (inclui o tema). Tema também no topo da tela inicial.
- Regras anti-"AI slop" do catálogo: só tokens de shared/tokens.css; sem bordas decorativas; sem pontinhos de status (estado = ícone + texto, `Hz.pill`); ícones preenchidos (ArmesIcons / Hz.ico); mono só para custo e ids; movimento ≤300ms (`--dur-1/2/3`, `--ease-out`) sem overshoot e sem loops (exceto gestos-assinatura com mola e a prévia de diagrama estilo vídeo); respeitar prefers-reduced-motion; tema claro e escuro; teclado e aria; português do Brasil. Tags de página: mock / proposto / real.

Arquivos compartilhados (SOMENTE LEITURA para os agentes; se precisar mudar, peça no relatório): `components/app/app-data.js` (AppData: projetos, bancadas, agentes, diagramas, árvore, mensagens, eventos `on/off/emit`, `create`, `addDiagram`, `setCurrent`), shared/*, components/harness/harness.js (Hz), project-art.*, agents/agents-kit.*.

## Módulos (cada um num agente; só edite os SEUS arquivos)
Todos são scripts globais (sem build), carregados com `<script src>` e expõem um objeto em `window`.

1. `components/diagrams/diagram-embed.js` + `diagram-embed.css` + página `diagram-embed.html`
   `DiagramEmbed.mount(el, diagram, opts) -> { el, destroy() }` — diagram = `{id, title, kind: 'architecture'|'flow'|'graph', data?}`; `opts.interactive` (false = prévia silenciosa estilo vídeo/gif, com um movimento leve contínuo, pointer-events none, sem controles), `opts.fit` (cabe no contêiner).
   `DiagramEmbed.modal(diagram, { onClose }) -> { close() }` — modal 100% interativo (foco preso, Esc fecha, botão fechar, devolve foco).
   `DiagramEmbed.sample(kind)` devolve dados de exemplo (reaproveite os JSON de components/diagrams/*.html e diagram-kit.js).
2. `components/app/global-chat.js` + `global-chat.css` (chat único)
   `GlobalChat.mount(el, { mode: 'docked'|'floating', getContext: () => ({ projectId, benchId, selection: [...] }), onClose }) -> { el, open(), close(), toggle(), focus(), isOpen(), setProject(id), destroy() }`.
   Docado: preenche o contêiner. Flutuante: coluna à esquerda sobre a tela, entra/sai com animação curta. IA mockada por palavras-chave: pode responder, fazer uma pergunta com opções + Confirmar (como components/harness/question-card.html), e APRESENTAR UM DIAGRAMA ("arquitetura", "fluxo", "plano/grafo") chamando `AppData.addDiagram(...)` e mostrando um cartão "Ver diagrama" que dispara `AppData.emit('open-diagram', { projectId, benchId, diagramId })`. Mostra chip "N itens como contexto" quando o whiteboard emite `AppData.emit('board-selection', { projectId, items:[{id,title}] })`. Mensagens persistem em `project.messages`.
3. `components/app/chat-view.js` + `chat-view.css` + página `components/app/project-chat.html`
   `ChatView.mount(el, { projectId, chat }) -> { el, openTab(id), destroy() }` — `chat` é um objeto `GlobalChat` já montado em modo docado dentro da coluna esquerda (o ChatView cria o contêiner e chama `GlobalChat.mount`). Escuta `AppData.on('diagram')` (abre/cria aba) e `AppData.on('open-diagram')`.
4. `components/board/board-app.js` + `board-app.css` (+ `board-flow.html` vira página fina que monta o BoardApp num palco, com a legenda de atalhos)
   `BoardApp.mount(el, { projectId }) -> { el, destroy(), addDiagramTile(diagram) }` — refatoração do board-flow atual em módulo montável (sem guia/legenda; sem IA). Escuta `AppData.on('diagram')` e `AppData.on('open-diagram')` para criar a peça de diagrama (prévia ao vivo via `DiagramEmbed.mount(..., {interactive:false})`); duplo clique abre `DiagramEmbed.modal`. Emite `AppData.emit('board-selection', {...})` ao mudar a seleção. Estado do quadro por projeto fica em memória (`project.board`).
5. `components/app/app.html` + `app.css` + `app.js` (casca do app) — rotas por hash: `#/` todos os projetos, `#/new` novo projeto, `#/p/<id>/chat`, `#/p/<id>/board`, `#/settings`. Monta ChatView / BoardApp / GlobalChat conforme a rota. Em tela cheia (100vw x 100vh), sem cabeçalho do catálogo. Botão de sair do protótipo é responsabilidade do hospedeiro (index.html).

Se um módulo de outro agente ainda não existir quando você testar, crie um stub mínimo no SEU próprio arquivo de página de teste (nunca nos arquivos dele) e siga o contrato; a integração final é feita depois.
