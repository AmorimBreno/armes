# A tela do Armes

Relatório de um agente leitor, 21 e 22/12/2026. Os números e caminhos valem para a base `4ccad7e` mais o chat simples. `<rascunho>` é a pasta temporária dos testes, que não foi guardada.

## resumo
A tela do Armes é HTML/CSS/JS sem build: 36 scripts globais (1,74 MB) e 30 CSS (401 KB). Não há registro de extensão: abas, rotas, barra, cartões e peças têm listas fixas no código. A base para mods já existe: as abas do painel da direita são quase genéricas (um tipo novo mexe em 9 pontos; com registro, em 1) e o artefato HTML já roda isolado em iframe, com versões e restauração. O primeiro encaixe deve ser a aba do painel, com widget vivo = artefato + ponte (dados em retrato, eventos filtrados, estado salvo, ações permitidas) + kit com os tokens do app. Script de mod na janela principal não pode: alcançaria o token do núcleo e aprovaria a própria permissão. Faltam duas peças de design: o estilo dos artefatos diverge do app, e a regra "só tokens" não tem teste (há 4 tokens inexistentes em uso). A auditoria de tela já está escrita, mas só testes a usam. Editar o código da tela pela IA sai caro: há funções de 2.473 e 1.257 linhas. Trocar de linguagem dificilmente aceleraria a tela: os scripts compilam em cerca de 38 ms (aproximação).

## achados
- afirmacao: app.html carrega 36 scripts globais (1.741,7 KB, 18.376 linhas; 1.371,4 KB sem material-map.js, que é só dado) e 30 CSS locais (401,2 KB, 4.608 linhas). | evidencia: design/catalogo/components/app/app.html:11-85 | tipo: medido | confianca: alta
- afirmacao: Compilar (sem executar) os 36 scripts levou mediana de 37,7 ms em 5 medições (36,1 a 44,5 ms) no V8 do Node 24.14.1. É aproximação: não mede execução, CSS nem layout, e não é o V8 do Electron. | evidencia: medição própria sobre os scripts de design/catalogo/components/app/app.html:47-85 | tipo: medido | confianca: media
- afirmacao: Uma aba nova no painel da direita mexe em 9 pontos de um arquivo só (menu, atualizar, fechar, montar, abrir, openTab, mapa do menu, restaurar, destruir), mais 2 linhas em app.html. Conferido com a aba Agentes. | evidencia: design/catalogo/components/app/chat-view.js:92,243,256,348-351,900,907,984,1096,1118; design/catalogo/components/app/app.html:31,75 | tipo: lido | confianca: alta
- afirmacao: addTab, select, closeTab, teclado, menu de abas e animações do painel já são genéricos; só montar, atualizar e destruir são decididos por tipo. | evidencia: design/catalogo/components/app/chat-view.js:204-282,330-365 | tipo: lido | confianca: alta
- afirmacao: Um id de aba desconhecido não quebra: openTab tenta diagrama e bancada e devolve null; ao restaurar, é ignorado. | evidencia: design/catalogo/components/app/chat-view.js:912,1096 | tipo: lido | confianca: alta
- afirmacao: As abas abertas ficam só em memória (P._tabs): sobrevivem à ida ao Whiteboard, não ao fechamento do app. '_tabs' só aparece nesse arquivo. | evidencia: design/catalogo/components/app/chat-view.js:104-111 | tipo: medido | confianca: alta
- afirmacao: O painel só existe na visão Chat do projeto e é destruído ao ir para o Whiteboard; qualquer iframe aberto nele recarrega na volta. | evidencia: design/catalogo/components/app/app.js:800-832; design/catalogo/components/app/chat-view.js:1114-1121 | tipo: lido | confianca: alta
- afirmacao: As rotas são regex fixas e um mapa literal de telas; a barra lateral tem um segundo parser de rota. | evidencia: design/catalogo/components/app/app.js:43-57,119; design/catalogo/components/app/sidebar.js:35-40 | tipo: lido | confianca: alta
- afirmacao: A barra lateral reescreve o innerHTML inteiro a cada evento relevante; por isso só aceita item declarativo (ícone, rótulo, destino), nunca DOM vivo de mod. | evidencia: design/catalogo/components/app/sidebar.js:63-106,166-176 | tipo: lido | confianca: alta
- afirmacao: Um cartão de mod no chat cabe ao lado do cartão de artefato, desde que o campo novo entre também na assinatura sigOf; sem isso a mensagem não redesenha. | evidencia: design/catalogo/components/app/global-chat.js:288,504-549,574-583 | tipo: lido | confianca: alta
- afirmacao: O quadro tem 8 tipos de peça fixos. Tipo desconhecido vira texto ou lança erro em titleOf se não tiver título. O artefato já evitou isso usando kind 'diagram' com spec.artefato. | evidencia: design/catalogo/components/board/board-app.js:31,161-177,441-477,2461-2485 | tipo: lido | confianca: alta
- afirmacao: O calendário do quadro é o único widget vivo nativo: o estado fica em spec e muda por onSpec(patch), com desfazer. É o modelo de estado a copiar. | evidencia: design/catalogo/components/board/board-app.js:160-170,1366-1390 | tipo: lido | confianca: alta
- afirmacao: O artefato roda em iframe sandbox só com allow-scripts, origem opaca, protocolo próprio e CSP sem rede. A única mensagem aceita é a altura; a página principal nunca manda nada para ele. | evidencia: design/catalogo/components/app/artefato-embed.js:70-101; desktop/src/artefatos.cjs:17-24 | tipo: lido | confianca: alta
- afirmacao: Versões e restauração de artefato já existem: 2 MB por página, 50 por projeto, 30 versões; restaurar cria versão nova sem perder nada. | evidencia: src/projects/artefatos.ts:27-38,518-528 | tipo: lido | confianca: alta
- afirmacao: Artefato apresentado abre aba sozinho e vira peça no quadro sozinho. Mod não pode entrar por esse caminho sem uma identidade própria. | evidencia: design/catalogo/components/app/chat-view.js:1053,1084-1090; design/catalogo/components/board/board-app.js:2547-2553 | tipo: lido | confianca: alta
- afirmacao: O estilo padrão dos artefatos tem cores, raio (10 px), fonte (system-ui) e bordas próprios, diferentes dos tokens do app. | evidencia: src/projects/artefatos-libs.ts:14-28; design/catalogo/shared/tokens.css:7-67 | tipo: lido | confianca: alta
- afirmacao: O claro/escuro dos artefatos deve acompanhar o app, porque o processo principal ajusta nativeTheme.themeSource e isso muda prefers-color-scheme em todos os quadros. Não testei na tela. | evidencia: desktop/src/main.cjs:83-89,93; src/projects/artefatos-libs.ts:15 | tipo: inferido | confianca: alta
- afirmacao: Qualquer script na janela principal lê armesDesktop.coreToken e pode chamar AppData.core.decide, isto é, aprovar permissões, excluir projeto e mandar mensagem. Script de mod ali anula o modelo de permissões. | evidencia: desktop/src/preload.cjs:37-40; design/catalogo/components/app/core-link.js:36,51-56,620-677 | tipo: inferido | confianca: alta
- afirmacao: A CSP da janela principal aceita imagem de qualquer https. HTML ou CSS de mod inserido ali poderia vazar dados pela URL de uma imagem; dentro do iframe do artefato não. | evidencia: desktop/src/main.cjs:242; desktop/src/artefatos.cjs:17 | tipo: inferido | confianca: alta
- afirmacao: O app tem 78 tokens de design num arquivo. Um tema por troca de tokens cabe sem mudar a CSP, se o valor for validado (sem url()). O fundo da janela é uma cópia fixa de --bg no processo principal e precisaria acompanhar. | evidencia: design/catalogo/shared/tokens.css:5-133; desktop/src/main.cjs:25,242 | tipo: inferido | confianca: alta
- afirmacao: Não existe teste automático de design. tokens.css cita um 'teste anti-slop' que não achei; o teste da tela só procura jargão em 11 arquivos; slop.ts confere código, não visual. | evidencia: design/catalogo/shared/tokens.css:1; test/fiacao.test.ts:118-138; src/core/loop/slop.ts:7-18 | tipo: medido | confianca: alta
- afirmacao: Sem esse teste, 4 tokens inexistentes estão em uso sem valor de reserva: --border, --muted, --r-3 e --t-sm. Afetam o formulário de abrir pasta e a barra de confiança. | evidencia: design/catalogo/components/app/app.css:349-356; design/catalogo/components/app/chat-view.css:361 | tipo: medido | confianca: alta
- afirmacao: Há 44 cores literais e 40 tamanhos de fonte literais nos CSS carregados, fora de tokens e máscaras. Um validador rígido reprovaria o próprio app hoje. | evidencia: contagem própria nos CSS de design/catalogo/components/app/app.html:11-40 | tipo: medido | confianca: media
- afirmacao: A auditoria de tela já está escrita (contraste AA, overflow, alvo pequeno, texto cortado, cor inline, placeholder; separa duro de aviso), mas só dois testes a importam. A produção nunca a chama. | evidencia: src/projects/auditoria-tela.ts:111,345; test/onda3-verificacao-chefe.test.ts:16; test/portoes-onda1.test.ts:12 | tipo: medido | confianca: alta
- afirmacao: A captura em janela escondida aceita HTML direto e já executa script na página; falta rodar a auditoria. Ela não aplica a CSP do artefato e deixa passar https, então validar um mod exige injetar a CSP antes. | evidencia: desktop/src/captura.cjs:46-60,75-118 | tipo: lido | confianca: alta
- afirmacao: Maiores funções da tela: board-app mount 2.473 linhas (main interno, 2.087), global-chat mount 1.257, chat-view mount 1.050, notion-editor mount 937. | evidencia: design/catalogo/components/board/board-app.js:120,503; design/catalogo/components/app/global-chat.js:137; design/catalogo/components/app/chat-view.js:74 | tipo: medido | confianca: alta
- afirmacao: A tela tem 234 atribuições de innerHTML, 439 addEventListener e linhas de até 1.457 caracteres com HTML dentro de string. | evidencia: design/catalogo/components/app/chat-view.js:92; design/catalogo/components/app/app.js:186; contagem própria nos 36 scripts | tipo: medido | confianca: alta
- afirmacao: A checagem de tipos não cobre a tela: o tsconfig inclui só src e electron. | evidencia: tsconfig.json:14; package.json:22 | tipo: lido | confianca: alta
- afirmacao: O movimento é quase todo CSS (247 transition, 44 keyframes, 13 infinitas) mais 8 chamadas de Web Animations. Molas só no quadro e nos personagens. Nenhuma animação contínua em canvas. | evidencia: contagem própria; design/catalogo/components/app/chat-view.js:275-281; design/catalogo/shared/motion.js:8-30 | tipo: medido | confianca: alta
- afirmacao: Movimento reduzido segue só o sistema: uma regra global em base.css, 45 blocos CSS e 66 checagens em JS. A regra global não alcança o iframe; o kit do mod precisa trazê-la. | evidencia: design/catalogo/shared/base.css:18-20; design/catalogo/shared/motion.js:6,11 | tipo: medido | confianca: alta
- afirmacao: O app fura o próprio contrato: ícones do topo animam por 480 a 620 ms com exagero, e a barra lateral tem ponto pulsante infinito, contra 'sem pontinhos' e 'até 300 ms'. | evidencia: design/catalogo/components/app/app.css:281-291; design/catalogo/components/app/sidebar.css:54-57; design/catalogo/components/app/CONTRATO.md:13 | tipo: lido | confianca: alta
- afirmacao: Todos os personagens dividem um laço de quadros que para quando nada visível precisa dele. É a regra 'parado = CPU perto de 0' que os mods devem herdar. | evidencia: design/catalogo/components/agents/agents-kit.js:6-19 | tipo: lido | confianca: alta
- afirmacao: Recolher a barra lateral anima 'left' da tela inteira por 300 ms, o que refaz o layout a cada quadro. Com iframes de mod vivos tende a pesar mais. | evidencia: design/catalogo/components/app/sidebar.css:8-9 | tipo: inferido | confianca: media
- afirmacao: O barramento AppData tem 26 eventos distintos e chama os ouvintes na hora, em sequência: um ouvinte lento trava a tela. 'versao' e 'board-status' não têm quem os ouça. | evidencia: design/catalogo/components/app/app-data.js:5-8,128; design/catalogo/components/app/core-link.js:560 | tipo: medido | confianca: alta
- afirmacao: O chat já precisou conter os eventos frequentes: texto ao vivo formatado no máximo cerca de 12 vezes por segundo, ferramentas e equipe agrupadas por quadro. | evidencia: design/catalogo/components/app/global-chat.js:1002-1003,1318-1330 | tipo: lido | confianca: alta
- afirmacao: Faltam eventos de turno, tema, rota e Git no barramento. O turno pode ser derivado da virada de equipe.ocupada, sem mudar o núcleo. | evidencia: design/catalogo/components/app/core-link.js:412-510 | tipo: lido | confianca: alta
- afirmacao: Só o projeto aberto recebe SSE, e o histórico chega em rajada ao abrir; os outros são consultados a cada 4 s. Mod que reage a evento precisa saber se ele é ao vivo ou histórico. | evidencia: design/catalogo/components/app/core-link.js:272-310,319-357,496; design/catalogo/components/app/global-chat.js:1318 | tipo: lido | confianca: alta
- afirmacao: O Electron 45.3.1 instalado traz Chromium 156, e a API moveBefore aparece no binário. Ela permitiria mover um iframe vivo entre Chat e Whiteboard sem recarregar. Não testei. | evidencia: desktop/node_modules/electron/dist/version; busca de texto em desktop/node_modules/electron/dist/electron.exe | tipo: medido | confianca: media
- afirmacao: Não há vigia de arquivos em src nem em desktop/src. O modelo de pasta do usuário que vence a embutida já existe nos especialistas, com erros listados em vez de quebrar. | evidencia: src/conversa/especialistas.ts:132-147 | tipo: medido | confianca: alta
- afirmacao: Cada artefato tem host próprio, então cada widget vivo provavelmente custa um processo de renderização a mais. Não medido. | evidencia: desktop/src/artefatos.cjs:7,25-32 | tipo: inferido | confianca: media
- afirmacao: Mod não pode morar em renderer/: essa pasta é a cópia do design feita no empacotamento e uma atualização do app a troca. | evidencia: desktop/src/main.cjs:18-21; desktop/scripts/stage-renderer.mjs:1-34 | tipo: inferido | confianca: media
- afirmacao: As configurações já têm um ponto de extensão declarado: uma entrada em TABS e uma em VIEWS. O que impede é a regex de rota com a lista de abas. | evidencia: design/catalogo/components/app/settings-view.js:7-8,16,223; design/catalogo/components/app/app.js:52 | tipo: lido | confianca: alta
- afirmacao: O material do kit é pequeno: tokens, base, status, motion e icons somam 46 KB; as 16 fontes somam 170 KB. Hoje a CSP do artefato só aceita fonte em data:. | evidencia: design/catalogo/shared/; desktop/fonts/files; desktop/src/artefatos.cjs:17 | tipo: medido | confianca: alta
- afirmacao: Copiar tokens à mão já deu errado: status.css repete valores que divergiram de tokens.css (texto de 'rodando' e 'concluído'). O kit deve ser gerado, não copiado. | evidencia: design/catalogo/shared/status.css:18-19; design/catalogo/shared/tokens.css:105,107 | tipo: lido | confianca: alta
- afirmacao: O contrato da tela está atrasado em relação ao código: diz que o painel cobre o chat abaixo de 1100 px; o código usa 860 px da visão. | evidencia: design/catalogo/components/app/CONTRATO.md:8; design/catalogo/components/app/chat-view.js:115-118 | tipo: lido | confianca: alta
- afirmacao: Já existe o gesto 'criar com a IA': ArmesGlobal.open(elemento, texto) abre o chat do Armes com a frase pronta. Serve para 'Criar painel com a IA'. | evidencia: design/catalogo/components/app/app.js:378; design/catalogo/components/app/global-panel.js:237-254 | tipo: lido | confianca: alta

## implicacoes
- Mod de tela = página HTML isolada + manifesto + ponte. JavaScript de mod nunca roda na janela principal.
- Começar pelo registro de abas em chat-view.js (P). Ele troca 9 pontos por 1 e simplifica também as abas nativas, então vale mesmo sem mods.
- Um único host de iframe, evoluído de ArtefatoEmbed.mount, serve aba, tela, peça do quadro, cartão e modal. Não fazer um host por lugar.
- Gerar o kit de design a partir de shared/tokens.css e servi-lo pelo protocolo, em vez de embutir em cada mod: assim o widget acompanha o visual do app quando ele muda. Os artefatos de hoje também melhoram.
- Ligar a auditoria de tela que já existe à captura escondida e somar um conferidor de tokens. É a porta de entrada dos mods e serve ao próprio app, com linha de base para não reprovar o que já está lá.
- Estado do mod mora no núcleo, em <dados>/mods/<id>/, nunca em localStorage: a origem do iframe é opaca e o painel é destruído ao trocar de visão.
- Preferir encaixes declarativos (item da barra, botão, comando, tema) a HTML livre sempre que derem conta: não custam processo nem quebram o visual.
- A página Mods, com ligar/desligar, versões e modo seguro, precisa sair na mesma entrega do primeiro mod. Sem ela não há como desfazer um mod ruim.
- Não refatorar as funções gigantes para ter mods. Extrair só os pontos de registro mantém o pedido de simplificar.
- Deixar a IA editar o código da própria tela é outro produto (modo desenvolvedor): fica fora da primeira versão.
- A velocidade da tela não justifica trocar de linguagem. Os custos conhecidos estão em layout, prévias e iframes, não em compilar JS.
- Prompts, skills e especialistas não passam pela tela: já são arquivos .md. Falta só uma ferramenta que grave na pasta do usuário, porque a escrita dos especialistas é limitada à pasta do projeto (src/conversa/especialistas.ts:107).

## riscos
- Script de mod no mundo principal anula as permissões: lê o token do núcleo e responde o próprio pedido.
- Um mod pode imitar o cartão de permissão ou um pedido de chave dentro do iframe. Mitigação: moldura do app, fora do iframe, com o nome do mod, e nenhum campo de senha aceito na validação.
- Vazamento por ação permitida: link externo com dados na URL, ou mensagem ao agente que funciona como injeção de prompt. Mostrar o texto ou endereço completo e pedir confirmação.
- RAM e CPU por widget vivo não foram medidos. Limitar quantos ficam vivos, avisar quando escondidos e medir antes de liberar o quadro.
- Perda de estado ao ir para o Whiteboard, trocar de projeto ou de versão, se o estado não estiver no núcleo.
- Deriva visual: sem kit gerado e sem validação, cada widget terá uma cara. Já aconteceu dentro do app com status.css.
- Criar um tipo novo de peça no quadro quebraria quadros salvos quando o mod sumir. Usar kind 'diagram' com spec.mod e o aviso 'painel removido'.
- A ponte vira contrato público no dia do primeiro mod. Versionar desde o início (api: 1) e manter pequena.
- A rajada de histórico ao abrir um projeto pode disparar mods como se fosse agora.
- O smoke test cita elementos do modo antigo de bancadas e pode estar desatualizado; não o rodei.
- Mudar a CSP do artefato para aceitar o kit mexe em dois arquivos que um teste compara (test/artefatos.test.ts:378-388). Os três mudam juntos.
- A área da tela tem 41 arquivos modificados sem commit: os números de linha daqui podem andar.

## perguntas_abertas
- Quanto custam 1, 3 e 8 widgets vivos em RAM e CPU? Medir com desktop/tools/perf.mjs.
- O mod vale para o app todo ou por projeto? Sugestão: instalado no app, ligado por projeto.
- Mod pode substituir um painel nativo ou só somar? Sugestão: só somar na primeira versão.
- Mod pode mandar mensagem ao agente e, com isso, gastar? Sugestão: só com clique da pessoa e o texto à vista.
- No quadro, o widget é interativo ou só prévia que abre em modal? Sugestão: prévia primeiro.
- O conferidor deve corrigir o app (ícones de 480 a 620 ms, ponto pulsante) ou o contrato deve aceitar essas exceções? É decisão de gosto do dono.
- Um iframe em display:none continua rodando timers no Chromium 156? Não testei; por isso a ponte avisa 'visivel'.
- moveBefore mantém vivo o iframe de protocolo próprio ao trocar de visão? Se sim, some a recarga entre Chat e Whiteboard.
- Os mods devem funcionar no demo do navegador? Hoje o artefato não aparece lá, porque depende do protocolo do desktop.

## detalhes
**Como ler.** `app/` = `design/catalogo/components/app/`, `board/` = `design/catalogo/components/board/`, `shared/` = `design/catalogo/shared/`. Linhas conferidas em 21/12/2026 na cópia de trabalho, que tem mudanças sem commit. Tamanhos: P até 1 dia, M 2 a 4 dias, G 1 a 3 semanas, de uma pessoa; são estimativas minhas. Não abri o app nem rodei testes do projeto.

## 1. Como cada região é montada

| Região | Quem monta | Lista fixa | Menor mudança para aceitar um registro | Tam. |
|---|---|---|---|---|
| Telas (rotas) | `app/app.js` `render()` L107-123 | regex em `parse()` L43-57; mapa de telas L119; segundo parser em `app/sidebar.js` L35-40 | uma linha em `parse()` para `#/m/<id>` e uma entrada no mapa. Tela que quebra já cai em `errorScreen` (L120-122) | P |
| Barra lateral | `app/sidebar.js` `paint()` L63-106 | Conversa e Whiteboard L58-59; atalhos L82-84; abas L78-80; rodapé L89-90 | somar itens do registro com `item()` (L51-53). Só declarativo: `paint()` troca o innerHTML inteiro (L77) a cada evento (L166-176) | P |
| Área principal do projeto | `app/app.js` `projectScreen` L676-714, `projectView` L800-835 | dois modos: regex L54, botões L696, teclado `% 2` L709, CSS de 2 colunas `app/app.css:32` | não criar terceiro modo; tela de mod usa rota própria | - |
| Abas do painel | `app/chat-view.js` `mount` L74-1123 | 9 pontos (seção 2) | registro por tipo | P |
| Cabeçalho | `app/app.js` L684-700, uma string | botões L697-699 | um vão declarativo antes do custo e chamar `fitTop()` (L746-762) quando mudar, porque ele mede a largura da direita | P |
| Caixa de texto | `app/global-chat.js` L144-161 | botões L157-160 | vão entre o modelo e Enviar. `.gc-sugg` (L153) já é um contêiner acima da caixa e no app fica sempre escondido (L966) | P |
| Mensagens e cartões | `app/global-chat.js` `msgInner` L504-539, `askHtml` L420-488 | um `if` por campo: diagrama L532, artefato L536, pergunta L537 | `if (m.mod)` ao lado de L536, o campo em `sigOf` (L288) e a montagem em `afePreviews` (L574-583, só os 3 últimos ficam vivos) | M |
| Configurações | `app/app.js` L449-483; `app/settings-view.js` | regex L52, `TABS` L16, `VIEWS` L223 | ler os ids de `ST_TABS()` (L447) em vez da regex | P |
| Whiteboard | `board/board-app.js` | `KIND` L31, `build()` L162-177, `TOOLS` L399-402, `ACTS` L404 | `spec.mod` como terceira variação da peça `diagram`, nos mesmos 3 desvios do artefato (L453, L470, L2474), e um item em `ACTS` | P prévia, M interativa |
| Início | `app/app.js` `startScreen` L178-252 | string L180-187 | um vão depois da caixa | P |
| Chat do Armes | `app/global-panel.js` L39-89 | `SUGG` L33 | somar frases do registro | P |

## 2. Abas do painel da direita

Vida de uma aba hoje:
1. **Declarar**: `addTab({ id, kind, title, icon, closable, ... }, ativar)`, L204-219. Genérico.
2. **Montar**: na primeira seleção, `select()` chama `build(t)` (L239), um `if` por tipo (L344-365).
3. **Atualizar**: ao voltar à aba, L240-243; por evento, L1046-1069.
4. **Fechar**: `closeTab()` L252-282 destrói por campo (L254-257) e anima: a cópia some em 60 ms, as vizinhas deslizam em 180 ms.
5. **Lembrar**: `save()` L107-111, só em memória. Restaurar é outra cadeia por prefixo (L1096) que repete `openTab` (L901-913).
6. **Destruir**: L1114-1121; acontece também ao ir para o Whiteboard.

Registro mínimo:

```js
Painel.tipo("agents", {
  titulo: "Agentes", icone: "agent", menu: true,
  quando: (p) => p.modo === "conversa",
  montar: (el, ctx) => AgentesView.mount(el, ctx)   // { refresh, destroy }
});
```

Montar, atualizar, fechar e destruir passam a chamar `t.inst`. `openTab` e a restauração viram uma função só. O menu (L92, L984) sai do registro. Ids de mod: `m:<mod>/<painel>`, tratados antes da L912.

Modelo a copiar: `app/agentes-view.js` (145 linhas). Tem contrato limpo (L5, L141), junta eventos por 700 ms, só trabalha visível (L115-128) e preserva foco e rolagem (L109-112).

**É o melhor lugar para o painel de mod? Sim.** Já tem abrir, fechar, teclado, largura arrastável, comportamento em janela estreita e iframe funcionando (o arrasto já desliga o ponteiro do iframe, `app/chat-view.css:47`). Limites a planejar:
- só existe na visão Chat e morre ao ir para o Whiteboard;
- abas esquecidas ao fechar o app;
- abaixo de 860 px cobre o chat (L118);
- aba inativa fica em `display:none` (`app/chat-view.css:93`).

## 3. Do artefato ao widget vivo

Aparece hoje em 4 lugares: aba (`app/chat-view.js` L360-364, L887-892), peça do quadro (`board/board-app.js` L441-477, L2461-2471), cartão com prévia (`app/global-chat.js` L536, L574-583) e modal (`app/artefato-embed.js` L171-220, quando ninguém trata `open-artefato`, L271-276).

| Falta | Hoje | O que fazer |
|---|---|---|
| Canal app para widget | só entra a altura (`app/artefato-embed.js` L70-76) | no `load`, mandar `init` com um MessagePort e seguir por ele. O app só reconhece o iframe a partir do `load` (L100): mensagem anterior se perde |
| Visual do app | `armes:lib/estilo.css` tem cores próprias (`src/projects/artefatos-libs.ts` L14-28) | kit gerado de `shared/tokens.css` |
| Dados | nenhum | assinatura com cópia do dado e limite de frequência |
| Ações | nenhuma | lista permitida no manifesto; o que tem efeito passa pela permissão normal |
| Estado | sem armazenamento (origem opaca) | `estado` pela ponte, gravado no núcleo |
| Troca de versão | troca o `src` e perde tudo (L102-103) | pedir `guardar`, receber o estado, recarregar com ele |
| Vida | não sabe se está escondido | `visivel` |
| Identidade | abre aba e cria peça sozinho | registro próprio, fora de `apresentar_artefato` |

Ponte v1 sugerida:

```
app -> mod  init { api:1, mod, painel, tema, tokens, reduzir, projeto, estado, dados }
            tokens | dados { fonte, valor } | evento { nome, detalhe, aoVivo } | visivel | guardar
            resposta { id, ok, valor | erro }
mod -> app  pronto | altura | estado { valor } | acao { id, nome, args } | erro { mensagem }
```

Manifesto sugerido, em `<dados>/mods/<id>/mod.json`, no mesmo modelo dos especialistas (`src/conversa/especialistas.ts` L132-147):

```json
{ "id": "custo-da-semana", "nome": "Custo da semana", "versao": 1, "api": 1,
  "encaixes": [{ "tipo": "painel.aba", "titulo": "Custo", "icone": "clock", "arquivo": "index.html" }],
  "dados": ["uso"], "eventos": ["turno.fim"], "acoes": ["abrir.arquivo", "avisar"] }
```

**Kit: servir, não embutir.** Embutido, o mod congela o visual do dia em que foi criado. Servido por `armes-artefato://.../kit/`, acompanha o app. Exige:
- liberar `armes-artefato:` em `style-src` e `font-src` nas duas cópias da CSP (`desktop/src/artefatos.cjs` L17, `src/projects/artefatos.ts` L49) e no teste que as compara;
- um caminho novo no handler, que hoje só aceita `/` (`desktop/src/artefatos.cjs` L65);
- cabeçalho CORS para as fontes, porque a origem é opaca. Isto é inferência minha, não testei.

## 4. Globais em `window`

| Global (arquivos que usam) | Mod recebe? | Como |
|---|---|---|
| `ArmesIcons.svg` (15) | sim | cópia no kit; nome errado devolve vazio (`shared/icons.js` L223-226), então validar |
| `ArmesMotion` (7): spring, springValue, squash, reduce | sim | cópia no kit, sem `initTheme` (L52-67), que muda o tema e grava preferência |
| `Hz.pill` (`Hz`: 10) | sim | classe `.st` e função pequena |
| `Hz.toast` | só como ação | recebe HTML cru (`components/harness/harness.js` L88-93); expor `avisar` com texto puro |
| `ArmesMarkdown` (3) | sim | cópia; escapa tudo |
| `DiagramEmbed` (3), `ArtefatoEmbed` (4) | como ação "abrir" | `ArtefatoEmbed` é a base do host e o único com número de versão (L287) |
| `AppData` (15) | não direto | objetos vivos, mudados no lugar, com campos internos (`_chat`, `_tabs`, `_remoto`); entregar retratos |
| `AppData.core`, `armesDesktop` | nunca | token, decisões, exclusão, chave, atualização |
| `GlobalChat`, `ChatView`, `ChatEls`, `BoardApp`, `SettingsView`, `BenchConfig`, `ArmesDraft`, `Notion*`, `WCards`, `WStacks`, `WCal` e demais | não | internos, mudam sem aviso |

`Hz` também carrega dados de exemplo (`components/harness/harness.js` L81-85, L142): não expor inteiro.

## 5. Estado e eventos

Barramento síncrono em `app/app-data.js` L5-8. O SSE do núcleo entra por `handle()` (`app/core-link.js` L412-510): message, delta, bench, project, usage, tool, equipe, narration, artefato, diagram e avisos.

| Nome para o mod | Origem | Observação |
|---|---|---|
| `projeto.aberto`, `projeto.mudou` | `current`, `projects` | retrato: id, nome, estado, ocupado |
| `mensagem.nova`, `mensagem.mudou` | `messages` new/update | sem `tick` (L449), que sai a cada pedaço de texto |
| `turno.inicio`, `turno.fim` | virada de `equipe.ocupada` (L480-487) | dispensa evento novo no núcleo |
| `ferramenta.usada` | `act` | agrupar por quadro |
| `equipe.mudou` | `equipe` | agrupar por quadro |
| `arquivos.mudaram` | `tree` | |
| `uso.mudou`, `saldo.mudou` | `usage`, `saldo` | só leitura |
| `artefato.novo`, `decisao.tomada`, `conexao.mudou`, `aviso` | `artefato`, `decision`, `conn`, `notice` | permissão pedida só como sim/não, sem o conteúdo |
| `quadro.selecao` | `board-selection` | ids e títulos |
| `tema.mudou`, `rota.mudou` | `data-theme`, `hashchange` | hoje não passam pelo barramento |

Não dar: `open-*`, `ask-chat`, `armes`, `board-saved`, `board-status`, `versao`, `health`, `global` (conversa do Armes).

## 6. Movimento

- **CSS**: 247 transition, 44 keyframes, 13 infinitas (8 no diagrama). As entradas são a mesma ideia repetida, opacidade mais subida de 4 a 8 px em 200 a 300 ms: `app/app.css:7`, `app/chat-view.css:68,96`, `app/global-chat.css:51`, `app/global-panel.css:56`, `app/chat-elements.css:10`.
- **Web Animations**: 8 chamadas; a principal é fechar aba (`app/chat-view.js` L275-281).
- **Molas**: `shared/motion.js`, padrão 260/18; por regra só em quadro e personagens (L3-4).
- **Custos já conhecidos no projeto**: barra de rolagem estilizada perde 18% a 22% dos quadros, contra 0% a 2% da nativa (`shared/base.css` L22-28); prévia de diagrama custa cerca de 25 ms (`board/board-app.js` L464).
- **Movimento reduzido**: segue só o sistema (`shared/base.css` L20, `shared/motion.js` L11). No iframe a consulta do sistema funciona, mas a regra global não chega.

O mod recebe: 78 tokens, uma folha base (texto, botão, estado, uma classe de entrada), `motion.js` (3,4 KB), ícones (18,5 KB), fontes, `reduzir` e `visivel`. Regras: parado gasta CPU perto de zero, sem `::-webkit-scrollbar`, e a entrada do painel é do app, não do mod, para não somar dois efeitos.

## 7. Regras que viram validação automática

| Regra | Automática? | Como |
|---|---|---|
| Só tokens | sim | `var()` desconhecida = erro; cor ou tamanho literal = aviso |
| Até 300 ms, sem exagero, sem laço | sim | duração, `infinite`, curva fora de 0 a 1 |
| Não animar largura, altura ou posição | sim | propriedades de `transition` e keyframes |
| Sem rede | sim | `empacotar` já avisa (`src/projects/artefatos.ts` L195-236) |
| Ícones do app, sem emoji | sim | nome inexistente ou emoji = erro |
| Contraste, overflow, alvo pequeno, texto cortado, placeholder | sim | pronto em `src/projects/auditoria-tela.ts` |
| Texto sobreposto ou fora da tela | sim | pronto em `desktop/tools/harness.mjs` L44-70 |
| Claro e escuro, larguras 360, 560 e 920 | sim | repetir a captura |
| Parado = CPU perto de zero | sim | contar quadros e timers depois de `visivel: false` |
| Sem bordas decorativas, sem pontinhos | parcial | aviso |
| Teclado e aria | parcial | botão sem nome, `div` clicável |
| Hierarquia, caráter, português | não | revisão por modelo (`agentes/verificador-design.md`) |

Fluxo: conferência estática, captura escondida com a CSP do artefato injetada, resultado em erro ou aviso devolvido ao agente. Hoje a captura não aplica essa CSP e deixa sair https (`desktop/src/captura.cjs` L49).

## 8. Por que a tela é difícil para uma IA editar

| Arquivo | KB | Linhas acima de 400 caracteres (maior) | Maior função |
|---|---|---|---|
| `board/board-app.js` | 207,1 | 8 (806) | `mount`, 2.473 linhas |
| `app/global-chat.js` | 107,8 | 4 (656) | `mount`, 1.257 linhas |
| `app/chat-view.js` | 95,4 | 17 (1.457) | `mount`, 1.050 linhas |
| `app/app.js` | 91,4 | 12 (1.198) | `newScreen`, 163 linhas |

- **Leitura**: só esses 4 somam cerca de 502 KB, perto de 150 mil tokens (estimativa a 3,3 caracteres por token).
- **Closures**: o módulo inteiro é uma função; o estado vive em variáveis locais, sem como testar uma parte.
- **HTML em string**: 234 innerHTML; trocar um trecho exige casar linhas enormes.
- **CSS por especificidade**: 1.655 classes, 48 `!important`, 88 `z-index`, sem camadas, e reset global de `button` (`shared/base.css` L16).
- **Repetição**: `esc` em mais de 7 arquivos, formato de dólar em 7, dois parsers de rota.
- **Sem rede de proteção**: a tela fica fora da checagem de tipos (`tsconfig.json` L14) e sem teste de design.
- **Contrato atrasado**: `app/CONTRATO.md` L8 diz 1100 px, o código usa 860.

## 9. Encaixes, em ordem de valor e custo

| # | Encaixe | Onde | O mod recebe | Tam. |
|---|---|---|---|---|
| 1 | `painel.aba` | painel da direita | página própria, ponte completa | P registro + M host, ponte e kit |
| 2 | página Mods, versões, modo seguro | Configurações | não é encaixe; é pré-requisito | M |
| 3 | validação | núcleo e captura | relatório de erros e avisos | M |
| 4 | `tema` | tokens da raiz | só mapa de tokens validado | P |
| 5 | `barra.item` | barra lateral | ícone, rótulo, destino, estado | P |
| 6 | `tela` | `#/m/<id>` | a mesma ponte, tela cheia | P depois do host |
| 7 | `comando` | "/" na caixa e paleta (não existe hoje) | nome, texto, ação permitida | M |
| 8 | `caixa.acao`, `caixa.acima` | caixa de texto | botão ou faixa curta | P |
| 9 | `chat.cartao` | mensagem | página pequena, até 3 vivas | M |
| 10 | `quadro.peca` | whiteboard | prévia; interativa depois | P e depois M |
| 11 | `topo.projeto` | cabeçalho | ícone e valor curto | P |
| 12 | `config.aba` | Configurações | formulário declarativo do mod | P |
| 13 | `ferramenta.rotulo` | linhas de ação (`app/chat-elements.js` L349-363) | verbo e ícone | P |
| 14 | `inicio.widget` | tela inicial | página pequena | P |
| 15 | `substitui` | aba nativa, com volta ao original | a mesma ponte | M |
| 16 | `fonte` | cópia do código da tela em modo desenvolvedor | tudo | G, fora da primeira versão |

Sobre o 16: o protocolo resolve arquivos num ponto só (`desktop/src/main.cjs` L221-222), então sobrepor uma pasta do usuário é fácil. O caro é o resto: modo seguro, conflito a cada atualização e o fato de esse código ter o token.

**Primeira versão sugerida**: itens 1 a 5, mais corrigir os 4 tokens inexistentes. Somando as faixas, cerca de 10 a 16 dias úteis de uma pessoa.

## 10. O que um mod não pode mudar

| Área | Onde | Por quê |
|---|---|---|
| Cartão de permissão | `app/global-chat.js` L306-320, L1175-1181 | é o controle sobre o agente; quem muda o cartão aprova por você |
| Chave do OpenRouter | `app/app.js` L442-444, L560-586; `app/first-run.js` | segredo |
| Atualizações | `app/app.js` L440-441, L545-558 | instala programa na máquina |
| Custo, saldo e tetos | `app/app.js` L843-863; `app/global-chat.js` L217-238; `app/settings-view.js` L140-143 | dinheiro: o mod pode ler, não esconder nem alterar |
| Botão Parar | `app/global-chat.js` L147, L159 | é a saída de emergência |
| Barra de confiança da pasta | `app/chat-view.js` L88, L1071-1080 | libera escrita e comandos |
| Aviso de núcleo parado | `app/app.js` L63-105 | sem ele a pessoa acha que está funcionando |
| Arquivar e excluir | `app/app.js` L689-691, L506-529, L913-941 | não tem volta |
| Git | `app/git-view.js` L1-3, L279 | regra do produto: só a pessoa usa |
| Permissões de ferramentas | `app/settings-view.js` L180-190 | amplia o poder do agente |
| Botões da janela, página Mods e modo seguro | casca do app | é por onde se desliga um mod ruim |
| Sandbox e CSP do artefato | `desktop/src/artefatos.cjs` L17-34 | é o que segura todo o resto |

O núcleo deve recusar essas mudanças no registro. Esconder na tela não basta.
