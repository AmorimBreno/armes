# Extensões em outros aplicativos de desktop

Relatório de um agente leitor, 21 e 22/12/2026. Os números e caminhos valem para a base `4ccad7e` mais o chat simples. `<rascunho>` é a pasta temporária dos testes, que não foi guardada.

## resumo
Apps maduros não dão a terceiros o mesmo poder em tudo: separam em níveis. Dado (tema, layout, prompts) muda ao vivo sem código; widget comum usa modelos fechados desenhados pelo próprio app (Raycast); painel livre roda em iframe isolado com kit visual do app (VS Code, Figma); acesso total só com confiança explícita (Obsidian). Ser moldável, no sentido do Emacs, vem de pontos de encaixe, recarga ao vivo, introspecção, mudanças rastreadas e partida limpa, não da linguagem.
O Armes já tem a base do painel livre nos artefatos. Medido no Electron 45.3.1, nesta máquina: cada host de iframe vira um processo de cerca de 24 MB privados; 20 widgets somam 497 MB em hosts separados, 77 MB em host único e 34 MB em shadow DOM. Widget travado não congela a tela, mas congela os vizinhos do mesmo host. Montar mais um leva 8 ms em processo vivo e 66 ms em processo novo.
Sem iframe não há atalho seguro: node:vm, Worker, shadow DOM e --permission não barram código malicioso, e o utilityProcess ignorou --permission no teste. Recomendo modelos declarativos por padrão, iframe com host comum para o resto, manifesto que a IA não altera sozinha e modo seguro.

## achados
- afirmacao: VS Code: a extensão declara no manifesto (package.json) o que acrescenta: comandos, menus, atalhos, views, temas, configurações e, hoje, também itens de IA (chatAgents, chatInstructions, chatPromptFiles, chatSkills, languageModelTools). O editor mostra nome e ícone sem carregar o código. | evidencia: https://code.visualstudio.com/api/references/contribution-points | tipo: lido | confianca: alta
- afirmacao: VS Code: o código da extensão só carrega quando ocorre um evento de ativação (abrir a view, chamar o comando). Desde a 1.74, comandos e linguagens declarados ativam implicitamente. | evidencia: https://code.visualstudio.com/api/references/activation-events | tipo: lido | confianca: alta
- afirmacao: VS Code: extensões rodam no extension host, processo à parte, para não atrasar a abertura nem a interface. Não têm acesso ao DOM nem podem aplicar CSS próprio; o motivo declarado é poder evoluir a interface sem quebrar extensões. | evidencia: https://code.visualstudio.com/api/advanced-topics/extension-host ; https://code.visualstudio.com/api/extension-capabilities/overview | tipo: lido | confianca: alta
- afirmacao: VS Code: o processo separado protege desempenho, não segurança. O extension host tem as mesmas permissões do editor (arquivos, rede, processos). | evidencia: https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security | tipo: lido | confianca: alta
- afirmacao: VS Code: webview é para quando a API nativa não basta, porque pesa. O conteúdo é destruído ao ser escondido e o estado volta por getState/setState; retainContextWhenHidden tem custo alto de memória. O visual segue o tema por variáveis CSS injetadas. | evidencia: https://code.visualstudio.com/api/extension-guides/webview ; https://code.visualstudio.com/api/ux-guidelines/webviews | tipo: lido | confianca: alta
- afirmacao: VS Code: cada webview é um iframe com sandbox e origem única, com checagem de e.origin nas mensagens. Como mudar o iframe de pai no DOM perde o estado, ele fica numa camada fixa por cima, alinhada ao painel. | evidencia: https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/webview/browser/webviewElement.ts (linhas 444 e 569) ; https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/webview/browser/overlayWebview.ts | tipo: lido | confianca: alta
- afirmacao: VS Code migrou de <webview> para iframe, levou o extension host para um utility process que fala por MessagePort direto com a janela, e usa protocolo próprio e cache de código V8. | evidencia: https://code.visualstudio.com/blogs/2022/11/28/vscode-sandbox | tipo: lido | confianca: alta
- afirmacao: VS Code Workspace Trust: pasta não confiável abre em modo restrito, que desliga agentes de IA, terminal, tarefas, depuração e extensões que não optaram por funcionar nele. A página avisa que isso não impede uma extensão maliciosa. | evidencia: https://code.visualstudio.com/docs/editing/workspaces/workspace-trust | tipo: lido | confianca: alta
- afirmacao: VS Code bisect: acha a extensão culpada por divisão ao meio, em cerca de log2(N)+1 passos (24 extensões em 4 a 5), começando por desligar todas. | evidencia: https://code.visualstudio.com/blogs/2021/02/16/extension-bisect | tipo: lido | confianca: alta
- afirmacao: Obsidian: por limitação técnica não consegue restringir plugin a permissões. O plugin alcança arquivos e internet e pode instalar programas. O padrão é o modo restrito (plugins desligados). | evidencia: https://obsidian.md/help/plugin-security | tipo: lido | confianca: alta
- afirmacao: Obsidian, lado bom do acesso total: mais de 4.000 plugins e temas e 120 milhões de downloads. | evidencia: https://obsidian.md/blog/future-of-plugins/ (12/05/2026) | tipo: lido | confianca: alta
- afirmacao: Obsidian, lado ruim: o problema de manutenção mais comum em temas são seletores que param de funcionar quando classes ou aninhamento mudam numa versão nova. A orientação é preferir variáveis CSS e evitar !important. Snippets são arquivos CSS que recarregam ao salvar. | evidencia: https://docs.obsidian.md/themes/guidelines ; https://obsidian.md/help/snippets | tipo: lido | confianca: alta
- afirmacao: Obsidian carrega todos os plugins antes de liberar a interface, o que pesa na abertura. Desde a 1.7.2, views só viram reais quando ficam visíveis. Eventos, timers e listeners registrados pela API são limpos sozinhos ao descarregar. | evidencia: https://docs.obsidian.md/plugins/guides/load-time ; https://docs.obsidian.md/plugins/guides/defer-views ; https://docs.obsidian.md/plugins/guides/lifecycle-management | tipo: lido | confianca: alta
- afirmacao: Figma: a lógica do plugin roda num sandbox de JS sem DOM nem rede, e a interface roda num iframe; os dois conversam por postMessage. A primeira tentativa (só iframe) caiu porque serializar documentos enormes levava até 14 s, não pela mensagem em si, de cerca de 0,1 ms ida e volta. | evidencia: https://www.figma.com/blog/how-we-built-the-figma-plugin-system/ ; https://developers.figma.com/docs/plugins/how-plugins-run/ | tipo: lido | confianca: alta
- afirmacao: Figma trocou o shim de Realms por QuickJS em WASM porque, com o mesmo motor JS dentro e fora do sandbox, objetos dos dois lados se confundiam e permitiam fuga. QuickJS é mais lento para alguns plugins, mas isola por construção. A troca foi rápida porque a interface por handles permitia substituir o sandbox. | evidencia: https://www.figma.com/blog/an-update-on-plugin-security/ | tipo: lido | confianca: alta
- afirmacao: Figma, plugins escritos por IA: o agente parte de um modelo que já roda, só pode trocar code.ts e ui.html (nunca o manifest.json), grava versão com mensagem e, se o build falha, tenta uma correção e depois mostra o erro. Criaram um kit de componentes (PropsKit) porque o layout gerado não saía bom sem ele. | evidencia: https://help.figma.com/hc/en-us/articles/44065274285207-Guide-to-generative-plugins-and-shaders ; https://www.figma.com/blog/how-we-built-generative-plugins-and-shaders/ | tipo: lido | confianca: alta
- afirmacao: Raycast: a extensão em React vira uma árvore JSON, as mudanças viajam como JSON Patch e o app desenha com componentes nativos. O motivo declarado é evitar miniapps de segunda classe num quadro. Rejeitaram sandbox (custo, degradação, fadiga de permissão) e apostam em revisão e código aberto. | evidencia: https://www.raycast.com/blog/how-raycast-api-extensions-work ; https://developers.raycast.com/information/security | tipo: lido | confianca: alta
- afirmacao: Raycast widgets: a extensão devolve um de sete modelos prontos (Charts, Gauges, List, Media, Stats, Status, Timer) e o app faz o layout. Roda só quando visível, para 5 s depois de escondido, tem limite de 30 s por atualização e o último cartão fica salvo para aparecer na hora. | evidencia: https://developers.raycast.com/widgets/getting-started ; https://developers.raycast.com/widgets/lifecycle | tipo: lido | confianca: alta
- afirmacao: Zed: extensão é um repositório com manifesto; a parte com código é Rust compilado para WASM (wasm32-wasip2), e a maioria não precisa de código. A lista oficial cobre linguagens, depuradores, temas, ícones, snippets e servidores MCP. Não há ponto para criar painel ou widget. | evidencia: https://github.com/zed-industries/zed/blob/main/docs/src/extensions/developing-extensions.md | tipo: lido | confianca: alta
- afirmacao: Zed: um sistema de capacidades controla o que a extensão pode pedir (rodar processo, baixar arquivo, instalar pacote npm). O usuário restringe por comando, host ou pacote, e a chamada negada devolve erro. O exemplo da documentação parte de tudo liberado. | evidencia: https://github.com/zed-industries/zed/blob/main/docs/src/extensions/capabilities.md | tipo: lido | confianca: alta
- afirmacao: Zed: temas são JSON com esquema público, trocam ao vivo enquanto se navega no seletor, aceitam ajuste pontual por theme_overrides e podem ficar numa pasta local. | evidencia: https://github.com/zed-industries/zed/blob/main/docs/src/themes.md ; https://zed.dev/schema/themes/v0.2.0.json | tipo: lido | confianca: alta
- afirmacao: Zed testa um modelo de plugin de interface ainda sem suporte oficial. O plugin roda em WASM com orçamento de tempo por turno e teto de memória; a variante em JavaScript usa QuickJS, descreve a tela como árvore de dados e recarrega ao salvar. | evidencia: https://github.com/zed-industries/embedded_gpui | tipo: lido | confianca: alta
- afirmacao: Emacs se define como autodocumentado, personalizável e extensível: comandos existentes podem ser redefinidos no meio da sessão, sem reiniciar, porque a maior parte do editor é feita na mesma linguagem oferecida ao usuário. | evidencia: https://github.com/emacs-mirror/emacs/blob/master/doc/emacs/emacs.texi (nó Intro) | tipo: lido | confianca: alta
- afirmacao: Emacs: a ordem recomendada é gancho (hook) primeiro e alteração de função alheia (advice) só em último caso, porque causa defeitos e confunde a depuração. Advice é melhor que redefinir porque o sistema guarda as mudanças, que podem ser listadas e desfeitas. | evidencia: https://github.com/emacs-mirror/emacs/blob/master/doc/lispref/functions.texi (linha 2139, Advising Named Functions) | tipo: lido | confianca: alta
- afirmacao: Partida limpa é padrão nos sistemas moldáveis: emacs -Q e --debug-init, nvim --clean. O Neovim só executa configuração de pasta marcada como confiável, com a confiança presa ao hash do conteúdo. O Hammerspoon recria o interpretador a cada recarga, que pode disparar ao salvar o arquivo. | evidencia: https://github.com/emacs-mirror/emacs/blob/master/doc/emacs/cmdargs.texi (linhas 392 e 444) ; https://github.com/neovim/neovim/blob/master/runtime/doc/starting.txt (linha 93) ; https://github.com/neovim/neovim/blob/master/runtime/doc/editing.txt (linha 1746) ; https://www.hammerspoon.org/go/ | tipo: lido | confianca: alta
- afirmacao: Electron, linha 45 (texto igual na 46 beta e na main): para conteúdo embutido há iframe (com sandbox e só o necessário liberado), WebContentsView (mais controle, porém fora do DOM, posicionada pelo processo principal) e <webview>, que não é recomendada. | evidencia: https://github.com/electron/electron/blob/v45.3.1/docs/tutorial/web-embeds.md ; https://github.com/electron/electron/blob/v45.3.1/docs/api/webview-tag.md | tipo: lido | confianca: alta
- afirmacao: A documentação do Electron tem uma inconsistência: o guia de segurança ainda cita <webview> como opção para conteúdo não confiável. O guia de sandbox reconhece que mostrar conteúdo não confiável no Electron é terreno pouco mapeado e recomenda ficar na versão estável mais nova. | evidencia: https://github.com/electron/electron/blob/v45.3.1/docs/tutorial/security.md ; https://github.com/electron/electron/blob/v45.3.1/docs/tutorial/sandbox.md | tipo: lido | confianca: alta
- afirmacao: Electron manda validar o remetente de todo IPC pela origem do frame, não pela URL. O Armes valida por URL em dois pontos, e um deles recorre à URL da página quando não há frame. | evidencia: https://github.com/electron/electron/blob/v45.3.1/docs/tutorial/security.md (item 17, linha 743) ; desktop/src/main.cjs:264 ; desktop/src/main.cjs:290 | tipo: lido | confianca: alta
- afirmacao: Chromium 156 (o do Electron 45.3.1): iframe com sandbox e sem allow-same-origin fica em processo separado do pai, e por padrão iframes sandbox de mesma origem na URL dividem um processo. | evidencia: https://github.com/chromium/chromium/blob/156.0.8078.96/docs/process_model_and_site_isolation.md (linha 453) ; https://github.com/chromium/chromium/blob/156.0.8078.96/third_party/blink/common/features.cc (linhas 899 a 910) | tipo: lido | confianca: alta
- afirmacao: Confirmado em teste com esquema próprio: 20 iframes sandbox em 20 hosts criam 21 processos renderer; os mesmos 20 num host só criam 2. | evidencia: <rascunho>/bench/rodar.cjs (dados em saida-hosts-20-*.json e saida-host-unico-20-*.json) | tipo: medido | confianca: alta
- afirmacao: Memória privada somada dos renderers, mediana de 3, widget simples de 60 linhas com um SVG: página vazia 21 MB; 20 em shadow DOM 34 MB; 20 Web Workers 99 MB; 1 iframe 46 MB; 20 iframes no mesmo host 77 MB; 5 hosts 140 MB; 10 hosts 260 MB; 20 hosts 497 MB. Dá cerca de 24 MB por processo, 1,6 MB por iframe extra no mesmo host, 3,9 MB por Worker e 0,65 MB por widget em shadow DOM. | evidencia: <rascunho>/bench/rodar.cjs (Windows 11, i5-1335U, 16 GB, janela oculta) | tipo: medido | confianca: alta
- afirmacao: Em working set cada processo de iframe aparece com cerca de 75 MB, porque páginas compartilhadas contam em todos; a medida variou bastante (5 hosts: 439 a 650 MB). O perf.mjs do Armes soma working set e tem limite de 700 MB para renderers, então poucos hosts separados já o estouram. | evidencia: <rascunho>/bench/rodar.cjs ; desktop/tools/harness.mjs:195 ; desktop/tools/perf.mjs:20 | tipo: medido | confianca: alta
- afirmacao: Número oficial do Chromium sobre isolamento de sites: 10 a 13% a mais de memória no desktop com muitas abas (Chrome 67). Não achei número oficial por processo. | evidencia: https://www.chromium.org/Home/chromium-security/site-isolation/ | tipo: lido | confianca: alta
- afirmacao: Montar mais um widget até ele avisar que está pronto leva cerca de 8 ms quando o processo do host já existe e cerca de 66 ms num host novo (mediana de 15, duas rodadas). | evidencia: <rascunho>/bench/remontar.cjs | tipo: medido | confianca: alta
- afirmacao: Laço de 1.500 ms dentro de um iframe sandbox deixou no máximo 6 a 8 ms de buraco na thread da tela; o mesmo laço na página travou 1.500 ms. Outro widget do mesmo host só respondeu depois de 1.501 ms; um de outro host, em cerca de 1 ms. | evidencia: <rascunho>/bench/comportamento.cjs | tipo: medido | confianca: alta
- afirmacao: Ida e volta por postMessage com iframe em outro processo: mediana de 0,2 ms e p99 de 0,5 ms em 2.000 mensagens pequenas. | evidencia: <rascunho>/bench/comportamento.cjs | tipo: medido | confianca: alta
- afirmacao: O Chromium para requestAnimationFrame, estilo, layout e pintura de iframe de outra origem fora da área visível, mas os scripts continuam rodando e os timers só ficam mais lentos. No teste, iframe fora da tela, com display:none ou dentro de content-visibility:hidden fez 0 quadro por segundo. | evidencia: https://github.com/chromium/chromium/blob/156.0.8078.96/third_party/blink/renderer/core/frame/README.md ; <rascunho>/bench/comportamento.cjs | tipo: medido | confianca: alta
- afirmacao: Element.moveBefore() muda o iframe de lugar no DOM sem recarregar (0 recargas no teste); appendChild recarregou 1 vez. Dá para arrastar widget entre painéis sem o truque de camada fixa do VS Code. | evidencia: https://developer.mozilla.org/en-US/docs/Web/API/Element/moveBefore ; <rascunho>/bench/comportamento.cjs | tipo: medido | confianca: alta
- afirmacao: Shadow DOM isola seletores nos dois sentidos, mas não é mecanismo de segurança. No teste, script dentro da shadow tree leu uma variável global da página. | evidencia: https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_shadow_DOM ; <rascunho>/bench/comportamento.cjs | tipo: medido | confianca: alta
- afirmacao: Custom properties atravessam a fronteira do shadow DOM, mesmo com all: initial no elemento hospedeiro, enquanto classes da página não entram. Nomes de @font-face e @keyframes pertencem à árvore onde foram definidos, e os da página ficam visíveis para as shadow trees internas. | evidencia: https://github.com/w3c/csswg-drafts/blob/main/css-scoping-1/Overview.bs (linhas 784 a 855) ; <rascunho>/bench/comportamento.cjs | tipo: medido | confianca: alta
- afirmacao: @scope limita onde o seletor casa, mas a herança (cor, fonte) passa do limite. Serve para organizar, não para isolar. | evidencia: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@scope ; <rascunho>/bench/comportamento.cjs | tipo: medido | confianca: alta
- afirmacao: @layer só ordena a cascata: entre camadas a última vence, com !important a primeira vence, e CSS fora de camada vence qualquer camada. O CSS do Armes não usa @layer, então um mod colocado em camada perderia para ele. | evidencia: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@layer ; <rascunho>/bench/comportamento.cjs ; design/catalogo (busca por @layer sem resultado) | tipo: medido | confianca: alta
- afirmacao: O CSS do Armes já é guiado por tokens: cerca de 5.758 usos de var(--...) contra 47 cores literais nos componentes, 86 linhas de token em tokens.css e 48 !important. | evidencia: design/catalogo/shared/tokens.css ; contagem por grep em design/catalogo/components | tipo: medido | confianca: alta
- afirmacao: O kit visual dos artefatos é uma cópia escrita à mão e já diverge do app: raio de cartão 10px contra 24px, tinta #16161a contra #0b0b0c, fonte do sistema em vez de Geist, e sem tokens de movimento. | evidencia: src/projects/artefatos-libs.ts:14 ; design/catalogo/shared/tokens.css:8 ; design/catalogo/shared/tokens.css:51 | tipo: lido | confianca: alta
- afirmacao: Claro e escuro já chegam aos iframes sem mensagem: o app muda nativeTheme.themeSource, que controla prefers-color-scheme. Tema personalizado não chega, porque custom property não atravessa iframe. | evidencia: desktop/src/main.cjs:86 ; https://github.com/electron/electron/blob/v45.3.1/docs/api/native-theme.md | tipo: inferido | confianca: alta
- afirmacao: JS de mod dentro da página do Armes equivale a confiança total: o preload expõe o token do núcleo no mundo principal, ao alcance de qualquer script da página. | evidencia: desktop/src/preload.cjs:37 ; desktop/src/preload.cjs:40 | tipo: inferido | confianca: alta
- afirmacao: Node 24: o modelo de permissões (--permission) é estável, mas a documentação diz que ele é um cinto de segurança para código confiável e que código malicioso consegue contorná-lo. Não vale para worker threads, segue links simbólicos e não controla rede. | evidencia: https://github.com/nodejs/node/blob/v24.22.2/doc/api/permissions.md ; https://github.com/nodejs/node/blob/main/SECURITY.md (linhas 508 a 514) | tipo: lido | confianca: alta
- afirmacao: Teste com --permission no Node 24.14.1 e no Node 24.22.2 do Electron 45.3.1: leitura e escrita fora da pasta por fs, processo filho e worker foram negados. Mas node:sqlite criou arquivo fora da pasta liberada, a rede não foi bloqueada e todas as variáveis de ambiente ficaram visíveis. | evidencia: <rascunho>/perm/probe.cjs | tipo: medido | confianca: alta
- afirmacao: --permission passado em execArgv do utilityProcess não teve efeito no Electron 45.3.1: a flag aparece em process.execArgv, mas process.permission não existe, e escrita fora da pasta e processo filho funcionaram. Em processo filho com ELECTRON_RUN_AS_NODE a flag funciona. O utilityProcess custou 21 a 24 MB privados e cerca de 100 a 130 ms até a primeira mensagem. | evidencia: <rascunho>/bench/sonda-util.cjs ; <rascunho>/bench/comportamento.cjs | tipo: medido | confianca: alta
- afirmacao: Bloqueio de rede (--allow-net) só existe a partir do Node 25. O Electron 46 beta usa Node 26.15.1, que também passa a checar permissão nos arquivos abertos por node:sqlite. | evidencia: https://github.com/nodejs/node/blob/v26.15.1/doc/api/cli.md ; https://github.com/nodejs/node/blob/v26.15.1/src/node_sqlite.cc (linhas 1656 a 1721) | tipo: lido | confianca: media
- afirmacao: node:vm não é mecanismo de segurança, segundo a própria documentação. No teste, o código do contexto alcançou o objeto process do hospedeiro por constructor.constructor. | evidencia: https://github.com/nodejs/node/blob/v24.22.2/doc/api/vm.md (linhas 14 e 15) ; <rascunho>/perm/probe.cjs | tipo: medido | confianca: alta
- afirmacao: QuickJS em WASM (quickjs-emscripten): nada do hospedeiro é exposto por padrão, há limite de memória, de pilha e interrupção por tempo, e a instalação mínima tem cerca de 1,3 MB. O projeto avisa que não passou por auditoria. | evidencia: https://github.com/justjake/quickjs-emscripten (README) | tipo: lido | confianca: alta
- afirmacao: Velocidade: num benchmark público de motores JS, V8 marca 77.126, QuickJS nativo 2.268 e quickjs-emscripten 934, ou seja, cerca de 80 vezes mais lento em conta pesada. Serve para lógica curta, não para processar muito dado. | evidencia: https://github.com/ahaoboy/js-engine-benchmark (README, 21/12/2026) | tipo: lido | confianca: media
- afirmacao: SES/Compartments dá a cada programa só o que recebe explicitamente e congela os objetos básicos do JS, mas divide a mesma thread: não protege contra laço infinito nem esgotamento de memória. ShadowRealm segue no estágio 2.7 do TC39. | evidencia: https://github.com/endojs/endo/blob/master/packages/ses/README.md (linha 227) ; https://github.com/tc39/proposal-shadowrealm | tipo: lido | confianca: alta
- afirmacao: Web Worker não acessa o DOM e tira conta pesada da thread da tela, mas faz rede e usa IndexedDB. Sozinho isola travamento, não privilégio. | evidencia: https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers | tipo: lido | confianca: alta
- afirmacao: Cache de código no protocolo do app rende pouco: compilar os 36 scripts da tela (1.742 KB) levou 20 a 24 ms sem cache e 0,2 ms com cache. Não inclui as funções compiladas durante a execução. | evidencia: <rascunho>/bench/compilar.cjs ; desktop/src/main.cjs:38 | tipo: medido | confianca: media
- afirmacao: A prévia de artefato só carrega ao aparecer na tela, mas não descarrega ao sair, e cada artefato tem host próprio. Cada prévia já vista mantém um processo vivo até ser destruída. | evidencia: design/catalogo/components/app/artefato-embed.js:108 ; desktop/src/artefatos.cjs:26 | tipo: inferido | confianca: alta
- afirmacao: Electron 46 remove o safeStorage síncrono, usado pelo cofre de chaves do Armes, e muda a escala do capturePage, usado na captura de tela para o agente. | evidencia: https://github.com/electron/electron/blob/main/docs/breaking-changes.md ; desktop/src/keystore.cjs:59 ; desktop/src/captura.cjs | tipo: lido | confianca: alta

## implicacoes
- A capacidade de ser moldado não pede troca de linguagem. Nos apps estudados ela veio de pontos de encaixe, recarga ao vivo e regras de permissão. O mais fácil de moldar (Obsidian) usa JS e CSS comuns; o de isolamento mais forte (Zed, Rust em WASM) é o que menos deixa mexer na interface. É inferência desta frente, não avaliação da linguagem nova.
- Dividir o que a IA pode mudar em quatro níveis: (0) dados com recarga ao vivo: tema, layout, prompts, skills, agentes; (1) widget declarativo em modelos fechados, desenhado pelo app; (2) painel livre em iframe sandbox com kit do app; (3) código do próprio app, fora do sistema de mods, com aprovação e git.
- Fazer do nível 1 o padrão para widget: mantém molas e visual, não cria processo e é o mais fácil de validar quando a IA escreve. Usar o nível 2 só quando o modelo fechado não atender.
- O nível 2 é evolução dos artefatos, não sistema novo: protocolo, CSP, sandbox, altura automática, versões e bibliotecas embutidas já existem. Faltam lugar fixo nos painéis, ponte de dados com permissões, kit gerado dos tokens reais, host comum e descarga fora da tela.
- Host comum por padrão para os iframes e host próprio só para mod pesado ou de terceiros. Com 20 widgets simples isso separa 77 MB de 497 MB privados.
- Descarregar o iframe que sai da tela, guardar o estado e mostrar o último quadro. Remontar custou cerca de 8 ms com o processo já vivo. A mesma mudança melhora hoje as prévias de artefato no chat.
- Tema feito pela IA deve ser JSON de tokens validado, não CSS livre. Os componentes já usam tokens em quase tudo, então isso cobre a maior parte do visual sem prometer classes internas.
- Gerar o kit visual dos iframes a partir de tokens.css, com as fontes do app e motion.js (3,4 KB), em vez da cópia escrita à mão que já divergiu.
- Painéis do app precisam de id, propriedades declaradas e lugar nomeado para a IA reordenar, redimensionar, esconder, configurar ou substituir. Ao desligar o mod, volta o painel original.
- A IA não pode alterar sozinha o que define o próprio poder: permissões do manifesto, regras de permissão, chaves, token, atualização e modo seguro.
- Nunca servir mod pelo endereço armes://app/ nem rodar JS de mod na página, porque ali ele alcança o token do núcleo.
- Não contar com --permission no utilityProcess: no teste foi ignorado. Lógica de mod deve pedir ações ao núcleo por uma lista fechada; Node arbitrário só como confiança total.
- Trocar a validação de IPC por URL pela origem do frame antes de abrir a interface a mods.
- Modo seguro desde a primeira versão: abrir sem mods, desligar todos, desligar sozinho após falha e desfazer a última mudança. Bisect pode esperar até haver dezenas de mods.
- Rever a métrica do perf.mjs: somar memória privada, que já vem em armes:metrics, ou aceitar que o limite de 700 MB em working set permite poucos processos de mod.

## riscos
- Host comum economiza memória, mas um mod em laço infinito congela todos os outros do mesmo host. Precisa de vigia que derrube e remonte o iframe e desligue o mod reincidente.
- Muitos hosts separados estouram o limite de RAM do próprio projeto: cada processo aparece com cerca de 75 MB em working set.
- As medições são piso: widget simples, janela oculta (pouca pintura), uma máquina Windows. Gráfico pesado, canvas ou WebGL custam mais.
- Prometer CSS livre sobre as classes do app repete o problema do Obsidian: cada atualização quebra mods.
- Animar a largura ou a altura de um iframe em outro processo tende a ficar fora de sincronia com a página. Animar transform e opacity do contêiner e ajustar o tamanho no fim.
- Iframe é uma caixa: menu, dica e modal não saem dele. Sem mensagens para o app desenhar esses elementos, o mod parece peça de segunda classe.
- Confundir processo separado com segurança. utilityProcess, Worker e extension host isolam travamento, não acesso a arquivos e rede.
- Um processo Node com --permission ainda pode, segundo a documentação do Node, forçar outro processo Node do mesmo usuário a abrir o inspetor (process._debugProcess). O núcleo do Armes é um processo Node.
- Conteúdo lido por um mod (página, arquivo, resposta de ferramenta) pode trazer instruções para a IA interna. Se ela edita o app, isso vira caminho de ataque. A aprovação precisa mostrar o que muda e quais permissões entram.
- Pôr o CSS atual em @layer para aceitar snippets inverte a precedência dos 48 !important. Exige revisão visual completa.
- Electron 46 quebra o cofre de chaves (safeStorage síncrono) e muda a escala da captura de tela. Adiar a atualização deixa conteúdo não confiável rodando num Chromium defasado.
- Superdimensionar: loja, assinatura, bisect e sandbox QuickJS não são necessários enquanto o autor dos mods for a IA do próprio usuário.

## perguntas_abertas
- Os mods serão feitos só pela IA do próprio usuário ou haverá troca entre pessoas? Se houver troca, host próprio, confiança por autor e revisão de permissões deixam de ser opcionais.
- Um mod poderá acessar a internet? Hoje a CSP dos artefatos bloqueia tudo. Se sim, a saída mais segura é o núcleo buscar, com lista de domínios no manifesto.
- Quantos widgets ficarão visíveis ao mesmo tempo na tela mais cheia? Isso define se o host comum basta e onde pôr o teto.
- O limite de RAM do perf.mjs continua em working set ou passa a memória privada?
- Por que o utilityProcess ignora --permission? Não achei isso na documentação do Electron; pode ser defeito ou decisão de projeto.
- Quanto custa um widget com gráfico grande, canvas ou WebGL, e como ficam os números em macOS e Linux? Não medi.
- Qual é a RAM atual dos renderers do app em uso normal? Não abri o app, então falta esse número para calcular a folga real para mods.
- Vale oferecer CSS livre como opção avançada, com aviso de que pode quebrar, ou só tema por tokens?

## detalhes
## Como as medições foram feitas

Rodei o `electron.exe` 45.3.1 que está no `node_modules` do projeto com scripts meus, em janela oculta, sem servidor, sem rede e com `userData` no scratchpad (já apagado). Não abri o app nem alterei o repositório. Máquina: i5-1335U, 16 GB, Windows 11. Scripts e dados brutos: `<rascunho>/bench` e `<rascunho>/perm`.

| Cenário (mediana de 3) | Processos renderer | Memória privada | Working set |
|---|---|---|---|
| Página vazia | 1 | 21 MB | 83 MB |
| 20 widgets em shadow DOM | 1 | 34 MB | 77 MB |
| 20 Web Workers | 1 | 99 MB | 110 MB |
| 1 iframe sandbox | 2 | 46 MB | 139 MB |
| 20 iframes, mesmo host | 2 | 77 MB | 169 MB |
| 5 iframes, hosts diferentes | 6 | 140 MB | 537 MB |
| 10 iframes, hosts diferentes | 11 | 260 MB | 1.205 MB |
| 20 iframes, hosts diferentes | 21 | 497 MB | 1.572 MB |

A memória privada foi estável entre rodadas. O working set oscilou muito, porque conta páginas compartilhadas em cada processo.

## O que cada app ensina

- **VS Code:** declarar no manifesto e carregar o código só no uso. Interface própria do mod é exceção, em iframe, com o tema injetado por variáveis.
- **Obsidian:** poder total gera comunidade grande e também quebra a cada versão, sem segurança real. O que envelhece bem são as variáveis CSS.
- **Figma:** lógica e interface separadas. Para a IA escrever bem: modelo inicial que já roda, poucos arquivos editáveis, kit de componentes, uma tentativa de correção e versões com mensagem.
- **Raycast:** conjunto fechado de modelos é o que mantém a consistência. Último cartão salvo faz o widget parecer instantâneo.
- **Zed:** dado (tema, snippet) não precisa de código, e capacidade negada devolve erro claro. O experimento de interface deles também usa árvore de dados com limite de tempo e memória.
- **Emacs, Neovim e Hammerspoon:** seis condições para ser moldável de verdade: as peças do próprio app usam a mesma API dada ao usuário; tudo tem nome e descrição consultáveis; a mudança vale na hora; há ganchos antes de precisar alterar código alheio; toda alteração é listada e desfeita; existe partida limpa.

## Desenho sugerido (inferência a partir do que foi lido e medido)

### Níveis

| Nível | O que a IA muda | Como | Base no Armes | Tamanho relativo |
|---|---|---|---|---|
| 0. Dados | tema, layout, prompts, skills, agentes | JSON ou MD validado, recarga ao vivo | agentes e skills já são arquivos; tokens cobrem o visual | pequeno (tema) a médio (layout) |
| 1. Widget declarativo | cartões novos nos painéis | JSON: modelo + consulta + ações; o app desenha | motion.js e tokens prontos; falta o catálogo | médio |
| 2. Painel livre | telas e visualizações próprias | HTML em iframe sandbox + kit + ponte | artefatos cobrem boa parte | médio |
| 3. Código do app | qualquer coisa | cópia de trabalho, testes, aprovação, git | fora do sistema de mods | caso a caso |

Os tamanhos são comparação entre itens, não prazo.

### Peças comuns aos níveis 1 e 2

1. **Lugares nomeados:** cada painel do app ganha id, propriedades e lugar (por exemplo barra lateral, topo do projeto, painel direito). Um JSON do usuário guarda ordem, visibilidade, tamanho e propriedades.
2. **Contrato de dados:** lista curta de consultas (projeto, tarefas, uso, git, agentes) e de ações (abrir tela, mandar mensagem, iniciar agente). O mod declara quais usa. O app faz a chamada; o mod nunca vê o token.
3. **Manifesto:** id, nome, versão, versão da API, tipo, lugar, permissões e gatilho de ativação. Mudança em permissões sempre pede aprovação.
4. **Histórico:** toda mudança com mensagem, comparação e desfazer. Os artefatos já guardam versões.

### Ciclo da IA

1. Definir o contrato do widget: ação principal, dados, estados (vazio, carregando, erro), tamanho.
2. Criar a partir de um modelo que já roda.
3. Trocar arquivos inteiros, nunca o manifesto de permissões.
4. Validar esquema, CSP e tamanho.
5. Renderizar em janela oculta em claro e escuro e olhar a imagem. O `captura.cjs` já faz a captura.
6. Se falhar, uma correção. Se falhar de novo, mostrar o erro.
7. Mostrar antes e depois; o usuário aplica.

### Regras de desempenho

- Nenhum mod roda antes de o app estar interativo.
- Host comum por padrão; host próprio para mod pesado ou de terceiros, com teto de processos vivos.
- Fora da tela: avisar o mod para pausar timers (o Chromium já para os quadros), guardar estado, descarregar depois de alguns segundos e mostrar o último quadro.
- Mover widget com `moveBefore()`, que não recarrega.
- Widget do nível 1 em shadow root com uma folha de estilo compartilhada e `content-visibility: auto`.
- `codeCache: true` no esquema `armes` é barato, mas rende dezenas de ms no máximo. Não é prioridade.

### Visual e animação

- Kit do iframe gerado de `tokens.css`, com Geist e Instrument Sans e com `motion.js`. A CSP atual só aceita fonte em `data:`; precisa liberar o esquema do mod.
- Claro e escuro já funcionam por `prefers-color-scheme`. Tema personalizado precisa ser injetado no HTML ao servir e reenviado quando mudar.
- Entrada, saída e arraste são do app, no contêiner, com `transform` e `opacity`.
- Menu, dica, aviso e diálogo são pedidos por mensagem e desenhados pelo app.
- CSS livre fica fora da primeira versão.

### Segurança

- iframe com `allow-scripts` apenas, CSP sem rede e sem frames, como os artefatos já fazem.
- Identificar o mod pela porta (MessagePort) ou por `contentWindow`, já que a origem é sempre `null`.
- Em host comum, o servidor do protocolo não deve entregar arquivos de um mod a outro.
- IPC validado por `frame.origin`.
- Vigia: sem resposta ao ping em alguns segundos, derrubar e remontar; na reincidência, desligar o mod e avisar.

### Modo seguro

Abrir sem mods por argumento ou tecla, botão de desligar todos, desligamento automático se o app cair logo após aplicar um mod, e erro contido no cartão do widget. Se um mod substitui um painel, a falha traz o painel original de volta.

### Electron

- Atualizar de 45.3.1 para 45.8.2, a estável mais nova em 21/12/2026.
- Antes do 46: migrar `safeStorage` para a versão assíncrona e rever `captura.cjs`. O 46 traz Node 26, com `--allow-net`.
- `WebContentsView` serve para um navegador embutido, não para widget: fica fora do DOM e não acompanha animação nem canto arredondado.

## O que não achei

- Número oficial do Chromium para memória por processo; por isso a medição.
- Explicação da documentação do Electron para `--permission` sem efeito no `utilityProcess`.
- Comparação oficial de velocidade do QuickJS contra o V8; o número citado é de benchmark público de terceiros.

## Tabela comparativa

| Abordagem | Velocidade | Fidelidade visual e animação | Segurança | Facilidade para uma IA escrever | Risco de quebrar com atualização |
|---|---|---|---|---|---|
| Dados: tokens, layout, prompts, skills | Máxima, custo quase zero | Total, é o próprio app | Alta: sem código | Muito alta, validável por esquema | Baixo |
| Widget declarativo em modelos fechados | Muito alta; até 0,65 MB por widget (medido em shadow DOM) | Total, com as molas do app; limitado aos modelos | Alta: sem código, dados por lista fechada | Muito alta | Baixo, o app migra os modelos |
| CSS livre sobre o app | Alta | Alta, mas pode desfigurar a tela | Média: sem JS, mas pode esconder ou imitar elementos | Alta | Muito alto (classes internas) |
| JS direto na página (Obsidian) | Alta, mas um laço trava tudo (1.500 ms medidos) | Total | Nenhuma: alcança o token do núcleo | Alta para começar, difícil de manter | Muito alto |
| Web component com shadow DOM | Alta; 0,65 MB por widget; trava junto com a página | Muito alta; tokens atravessam | Nenhuma contra JS | Alta | Médio |
| Iframe sandbox, um host por mod | Não trava nada; cerca de 24 MB privados e 66 ms por mod | Alta com o kit; preso à caixa | A melhor entre as opções com HTML livre | Alta: HTML comum | Baixo, se a ponte for versionada |
| Iframe sandbox, host comum | Cerca de 1,6 MB e 8 ms por widget extra; vizinhos travam juntos | Alta com o kit; preso à caixa | Boa: origem opaca por iframe, processo dividido | Alta: HTML comum | Baixo, se a ponte for versionada |
| Worker + árvore desenhada pelo app (Raycast) | Alta; cerca de 3,9 MB por Worker; não trava a tela | Total dentro dos componentes oferecidos | Baixa a média: sem DOM, mas com rede e armazenamento da origem | Média | Baixo |
| QuickJS em WASM + árvore desenhada pelo app (Figma) | Abre rápido; cerca de 80 vezes mais lento em conta pesada; roda na thread que o chama | Total dentro dos componentes oferecidos | Muito alta por construção, com limite de memória e tempo; biblioteca sem auditoria | Média: sem DOM e sem bibliotecas da web | Baixo |
| SES/Compartments | Velocidade do V8; trava junto com a página | Depende do que o app expõe | Média: limita poderes, não protege contra travamento nem memória | Baixa a média: regras incomuns | Médio |
| Extensão WASM compilada (Zed) | Alta | Baixa hoje: sem painel ou widget próprio | Muito alta, com capacidades | Baixa: Rust e compilação | Baixo a médio (versão da API) |
| Processo Node (utilityProcess ou filho) | Não trava a tela; cerca de 21 MB e 100 ms | Não desenha interface | Baixa: acesso total; `--permission` é só cinto de segurança e não pega no utilityProcess | Alta | Médio |
| WebContentsView | Alta, com processo próprio | Baixa para widget: fora do DOM | Alta, se bem configurada | Média: exige o processo principal | Médio |
| Editar o código do app (estilo Emacs) | Máxima | Total | Nenhuma: depende de revisão e testes | Média: precisa conhecer o app todo | Muito alto: conflita a cada versão |

Escolha sugerida: as duas primeiras linhas como padrão, iframe com host comum para o que não couber, host próprio como exceção e edição do código fora do sistema de mods.
