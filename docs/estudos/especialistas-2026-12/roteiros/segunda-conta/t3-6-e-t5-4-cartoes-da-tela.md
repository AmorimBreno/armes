# T3.6 e T5.4 cartões da tela

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Suas tarefas são a T3.6 (Peças de tela: contrato e MCP) e a T5.4 (Cartões de plano e de ultracode) do plano, inteiras, como funções puras de HTML, sem ligar no chat. Arquivos só seus, em design/catalogo/components/app/: contrato-card.js/.css, mcp-view.js/.css, plano-card.js/.css, ultracode-card.js/.css; e test/tela-extra.test.ts, test/tela-plano.test.ts. Não mexa em app.html: quem inclui os arquivos é a T4.3. Leia no plano 1059-1092 (tela e botões) e 1277-1337 (Máximo, ultracode, MCP); formas dos dados em src/conversa/tipos.ts (Contrato, CartaoMcp, SituacaoMcp, PlanoMaximo, EstadoUltracode, CartaoUltracode). Cada arquivo expõe um global no jeito dos vizinhos (veja model-menu.js e os cartões em global-chat.js: askHtml): ContratoCard.html(contrato, { podeMudar }), McpView.lista(situacoes), McpView.cartao(cartao), PlanoCard.html(plano, { respondido, restanteUsd, substituido }) e PlanoCard.marcados(el), UltracodeCard.html(cartao, estado). Siga o visual que o app já tem (tokens e componentes), textos em português curto para quem não programa, cada estado com texto e não só cor, teclado e foco, tudo escapado. Os testes rodam o arquivo num contexto node:vm. Para olhar de verdade, monte uma página de exemplo no seu scratchpad que carregue o CSS do app e as suas funções, sirva com um servidor local simples e use o navegador do app (ToolSearch, tools mcp__Claude_Browser__*), sempre numa aba nova sua (tabs_create) e com o tabId dela; confira claro, escuro e 380 px. Pare só o que você subiu.

## Mensagens do coordenador, em ordem

12-24T23:31
O limite de uso que interrompeu você foi liberado: continue a T3.6 e a T5.4 de onde parou. Os quatro pares .js e .css já estão na pasta (contrato-card, mcp-view, plano-card, ultracode-card); faltam os testes. Confira o que está escrito, termine, rode os testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T3.6 e a T5.4 de onde parou. Os quatro pares .js e .css já estão na pasta (contrato-card, mcp-view, plano-card, ultracode-card); faltam os testes. Confira o que está escrito, termine, rode os testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

## Entrega do agente

T3.6 e T5.4 prontas, sem ligar no chat e sem commit. Os 33 testes meus passam e `npm run typecheck` passa.

**Arquivos**
- Em C:/Users/breno/Projects/armes/design/catalogo/components/app/: `contrato-card`, `mcp-view`, `plano-card` e `ultracode-card`, cada um .js e .css.
- C:/Users/breno/Projects/armes/test/tela-extra.test.ts e C:/Users/breno/Projects/armes/test/tela-plano.test.ts.

**Testes**
- `tela-extra` (18): prova de cada tipo; contrato sem itens de tela; botão Mudar; os 7 estados de servidor, cada um com texto e ação; estado desconhecido; link que não é https; ferramenta nova em destaque; HTML escapado; caractere invisível.
- `tela-plano` (15): 27 especialistas à vista com motivo; indisponível sem caixa; Chefe que não explicou; estimativa contra o saldo; crítica ausente, falha, vazia e com achados; plano respondido e substituído; nota longa; dados faltando; fases do ultracode; HTML escapado.
- **No navegador:** a página de exemplo com os quatro cartões, a 800 e 380 px, em claro e escuro (nem toda combinação teve captura). Sem rolagem lateral; menor contraste medido 4,94:1 no claro e 5,36:1 no escuro; Tab e Espaço marcam e desmarcam especialista. Aba fechada e servidor parado.

**Para a T4.3 e a T6.3**
- **CSS:** os cartões usam as classes `.gask` de `global-chat.css`. Incluir os .js e os .css em `app.html`.
- **Botões:** são `[data-act="rótulo"]`, que o `global-chat.js` já trata, mas hoje ele chama `decide(..., null)`. Falta mandar `marcados` (`PlanoCard.marcados(cartao)`, `McpView.marcados(cartao)`) e o recado de `[data-txt]`. Os outros são `[data-contrato-mudar]` e `[data-mcp-acao][data-mcp]`.
- **Rótulos padrão:** "Ligar / Não ligar" e "Continuar / Parar" são escolha minha. Passem `acoes: ask.opts` para a tela usar os do app.
- **Pedir mudança** sem texto e **Ligar** sem nenhuma ferramenta marcada não são barrados pelo cartão.

**Desvios do combinado**
- Opções a mais: `especialistas` (`ContratoCard`, `McpView.lista`, `PlanoCard`), `acoes`, `texto` (`PlanoCard`) e `respondido` também no MCP e no ultracode. `McpView.marcados` também é novo.
- Respondido ou substituído, o plano recolhe em "Ver o plano inteiro".
- Aviso de saldo: "deve parar no meio" se até o mínimo da estimativa passa do que resta; "pode parar" se só o máximo passa.

**Contratos de outros donos**
- `EspecialistaNoPlano` não diz quem está indisponível. Sem `especialistas: project.especialistas`, o cartão mostra caixa para todos.
- `CartaoUltracode.projecaoUsd` não diz se é o total ou o que falta; a tela escreve só "Custo estimado". A T5.2 precisa definir.
- `ask.plano` não terá a `aprovacao` depois do ok, a menos que a T6.1 ou a T6.3 a junte. Sem isso o cartão não mostra "Entrou / Não entrou".

**Não conferi:** os cartões dentro do app de verdade, com dados do núcleo, nem com leitor de tela. Não achei defeito fora da tarefa.
