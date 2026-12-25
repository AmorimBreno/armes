# T2.4 tela de Baixo e Médio

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Sua tarefa é a T2.4 do plano (Tela), inteira. Arquivos só seus, em design/catalogo/components/app/: nivel-menu.js, nivel-menu.css, recibo.js, recibo.css, uso-mes.js, uso-mes.css, global-chat.js, core-link.js, settings-view.js, app.js, app.html, chat-view.js; e test/tela-niveis.test.ts. Leia no plano 1012-1092 (rotas, eventos, tela, botões por situação) e 1137-1196 (limites e ações). O núcleo com as rotas novas (T2.3) ainda não existe: escreva contra as formas da seção 4 e dos tipos em src/conversa/tipos.ts (NivelNaTela, Recibo, BotaoTrabalho, CartaoConversa, UsoDoMes), testando com dados de exemplo; a tela com núcleo antigo (sem "niveis" em /api/versao) continua igual à de hoje, e é assim que você confere que nada quebrou. Siga o visual que o app já tem (tokens, componentes e tom dos vizinhos; veja settings-view.js e model-menu.js): nada de estilo novo inventado, textos em português curto para quem não programa. Acessibilidade: teclado, foco visível, aria no menu, cada situação com texto e não só cor. Outro agente escreve contrato-card, mcp-view, plano-card e ultracode-card agora: não crie esses arquivos nem os inclua em app.html. Para olhar de verdade: suba `npx tsx scripts/demo-navegador.ts 5190` em segundo plano e use o navegador do app (ToolSearch, tools mcp__Claude_Browser__*), abrindo uma aba nova sua com tabs_create e usando sempre o tabId dela; injete dados de exemplo se precisar ver o seletor ligado; confira tema claro e escuro e 380 px. Pare o que você subiu, só o que você subiu.

## Mensagens do coordenador, em ordem

12-24T23:31
O limite de uso que interrompeu você foi liberado: continue a T2.4 (tela de Baixo e Médio) de onde parou. Já estão na pasta nivel-menu, recibo e uso-mes (.js e .css); faltam global-chat.js, core-link.js, settings-view.js, app.js, app.html, chat-view.js e o teste. Confira o que está escrito, termine, rode os seus testes e os antigos da tela, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T2.4 (tela de Baixo e Médio) de onde parou. Já estão na pasta nivel-menu, recibo e uso-mes (.js e .css); faltam global-chat.js, core-link.js, settings-view.js, app.js, app.html, chat-view.js e o teste. Confira o que está escrito, termine, rode os seus testes e os antigos da tela, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---

12-25T04:32
O limite de uso renovou: feche a T2.4. Os arquivos da tela estão mudados na pasta, mas não vi test/tela-niveis.test.ts. Você estava conferindo no navegador que o núcleo antigo continua igual a hoje: termine isso, escreva o teste pela lista do plano, feche as abas e servidores que abriu e entregue o relatório final curto. Os cartões contrato-card, mcp-view, plano-card e ultracode-card já estão em commit e são ligados noutra onda.

---


O limite de uso renovou: feche a T2.4. Os arquivos da tela estão mudados na pasta, mas não vi test/tela-niveis.test.ts. Você estava conferindo no navegador que o núcleo antigo continua igual a hoje: termine isso, escreva o teste pela lista do plano, feche as abas e servidores que abriu e entregue o relatório final curto. Os cartões contrato-card, mcp-view, plano-card e ultracode-card já estão em commit e são ligados noutra onda.

## Entrega do agente

T2.4 (tela dos níveis) pronta na pasta, sem commit. Só foi testada com um núcleo de exemplo, porque as rotas da T2.3 ainda não existem.

**Pronto** (em C:/Users/breno/Projects/armes/design/catalogo/components/app/)
- Novos: nivel-menu, recibo e uso-mes (.js e .css). Mudados: global-chat.js, core-link.js, settings-view.js, app.js, chat-view.js, app.html.
- Feito: seletor de nível com "Só nesta mensagem" e Ajustar; recibo com botões; etapa e gasto durante o trabalho; "Terminar mais simples"; cartão `limite`; uso do mês; `@` com lista; Modelo do Chefe e limite do mês em Configurações; barra Nível no Resumo. Parar é o botão que já existia.
- Tudo depende de `"niveis"` em `/api/versao`.

**Testes**
- C:/Users/breno/Projects/armes/test/tela-niveis.test.ts: 15 passam em 0,5 s. Cobrem a lista do plano e a ligação com o núcleo: corpo do POST, erro com código, troca de nível recusada que volta atrás, evento `uso-mes` velho ignorado, núcleo antigo sem pedido nem campo novo. Numa cópia, 9 defeitos postos de propósito fizeram os testes falhar.
- 81 testes antigos (9 arquivos, entre eles os que cobrem esta tela) e o typecheck passam.

**Visto no navegador**
- Núcleo antigo: chat, tela inicial, Novo projeto, Configurações > Modelos e Resumo com os controles de antes, sem erro no console.
- Com níveis: teclado, Esc e foco no menu, limite do mês atingido, troca recusada, `@`. Chat e Configurações > Modelos vistos em claro, escuro e 380 px; Resumo e Novo projeto só no claro, em tela larga.
- Corrigi nesta volta: select do Chefe por cima do Esforço e gasto do mês cortado em 380 px.

**Não conferido**
- Núcleo real. No navegador, não cliquei até o fim nos botões do recibo, nas respostas do cartão `limite`, em salvar Chefe e limites, nem em criar projeto com nível. Também não vi o uso do mês em Geral > Uso e no popover.

**Para a T2.3**
- Repassar `ask.limite` e, na mensagem, `nivel, soNesta, trabalho, recibo, acoes`; tirar `acoes` quando a ação for aceita, senão os botões religam.
- Eventos `trabalho`, `uso-mes` e `mcp` com os campos soltos ao lado de `type` e `ts`.
- `trabalho` não diz se já foi simplificado: ao recarregar, "Terminar mais simples" reaparece. Falta um campo no evento.

**Desvios do plano:** ficaram de fora "Muitos itens iguais" (T6.3), o segundo revisor em Ajustar (T4.3) e os quatro cartões das outras ondas.

**Fora da tarefa:** em 380 px a conversa rola uns 50 px para o lado, por causa dos blocos `ce-trail` e `ce-files`, que não mudei. Os campos de Configurações também passam um pouco da borda; não comparei com a versão anterior.

Fechei as minhas abas e parei os meus dois servidores (5190 e 5191).

