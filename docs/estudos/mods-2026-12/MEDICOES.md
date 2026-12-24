# Medições e fatos conferidos

Base do [PLANO-MODS.md](../../PLANO-MODS.md). Feitas entre 21 e 23/12/2026, na base `4ccad7e` mais o chat simples, com Electron 45.3.1. Nenhuma usou modelo pago pelo app: os testes com IA usaram agentes do Claude Code.

## 1. Como ler

- **[medido]** rodei neste computador; **[código]** li no repositório; **[fonte]** li no documento oficial; **[lido]** li em outro documento do projeto; **[inferência]** não conferido rodando.
- Os números de tempo mudam com a máquina ocupada. Onde houve repetição, as faixas estão no texto.
- O que tem protótipo guardado aponta para `prototipos/`. O resto rodou em pastas temporárias que não foram guardadas.

## 2. Rattle [fonte: repositório oficial anthropics/rattle, lido em 21/12/2026]
- Research preview, "not maintained and not accepting contributions"; sem release; só Linux x86-64 sem glibc.
- Linguagem de sistemas parecida com Rust em que o código vem com provas conferidas por máquina.
- Biblioteca padrão não consegue iniciar processos; não há nada de interface gráfica, HTTP, TLS ou JSON.
- Montar o compilador: 4 a 6 horas em 12 núcleos e 32 GB de RAM. Não há binário pronto.
- "Feita para agentes" = o modelo escreve código e prova; a pessoa lê só o contrato. Não é linguagem para fazer apps de agentes, telas ou mods.

## 3. Máquina das medições [medido]
- Windows 11 Home; i5-1335U (10 núcleos, 12 threads); 15,7 GB de RAM; Smart App Control LIGADO (bloqueia binário novo sem assinatura).

## 4. O app hoje [medido, modo demo, janela fora da tela]
- App empacotado, n=5, medianas: primeira pintura 1.174 ms; núcleo no ar em ~705 ms, antes de a janela ser criada; heap JS 6,2 MB; 494 nós; memória somada do Electron 722 MB (conta memória compartilhada mais de uma vez) + núcleo 167 MB; CPU parada 0,5%.
- Teste da ordem de abertura, n=6, mesma base: janela depois do núcleo (hoje) = primeira pintura 1.330 ms (1.141 a 1.367) e dados na tela 1.320 ms; janela antes do núcleo = primeira pintura **667 ms** (606 a 747) e dados 1.427 ms (1.284 a 1.558). Metade do tempo até ver a janela; os dados chegam ~0,1 s depois.
- Núcleo sozinho, n=5: 722 ms hoje; 590 ms com `NODE_COMPILE_CACHE` (faixas se tocam); Node vazio 63 ms.
- `desktop/tools/perf.mjs shell` (janela real) reprovou em 21/12: parte dos cenários aponta para telas que não existem mais (`#cfg`, `.ptype--mobile`); troca Chat ⇄ Whiteboard com 15% de quadros perdidos e pior quadro de 376 ms (rodou com a máquina ocupada: repetir antes de usar o número).

## 5. Widgets isolados em `<iframe sandbox="allow-scripts">` com protocolo próprio, neste Electron [medido]
- Cada mod diferente ganha o próprio processo, ~25 a 27 MB privados. 1 mod aparece em 81 ms; 12 mods em 154 ms. O app segue a 60 qps com 12 animando.
- Mod travado por 1,5 s: pior pausa do app 13 ms; outro mod não sente.
- Ida e volta de mensagem app ↔ mod: 0,3 ms (mediana), 0,5 ms (p95).
- Recarregar depois de gravar o arquivo: 33 ms (mediana), 47 ms (pior).
- Vários widgets do MESMO mod dividem um processo (~2 MB por widget a mais), mas um travado trava os irmãos; e o Chromium chama `requestAnimationFrame` N vezes por quadro (4 iframes = 240 chamadas/s).
- Fechar 8 mods: os processos somem depois de ~10 s e a memória volta de 200 para 25 MB.

## 6. Arquitetura atual [código]
- Casca Electron 45.3.1 (Chrome 156, Node 24.22.2). Interface HTML/CSS/JS sem etapa de build em `design/catalogo/components/app/` servida por `armes://app/` (`desktop/src/main.cjs`, `registerProtocol()`): em desenvolvimento lê o repositório ao vivo; empacotada lê `renderer/`.
- Núcleo TypeScript/Node em processo filho (`desktop/src/core.cjs`), HTTP + SSE em 127.0.0.1 com token por abertura.
- `csp()` em `main.cjs`: `script-src 'self'`, `connect-src 'self' <núcleo>`, `frame-src armes-artefato:`.
- `desktop/src/preload.cjs` expõe `window.armesDesktop` com `core`, `coreToken`, chave, rascunho e atualização: código que rode DENTRO da página do app poderia chamar a API toda e aprovar cartões de permissão.
- Artefatos (`docs/ARTEFATOS.md`): HTML isolado, sem rede, com versões e restaurar; aba `a:<id>`, peça no whiteboard e modal. Faltam dados ao vivo, ações e estado salvo.
- Captura de tela por janela escondida para a IA ver (`desktop/src/captura.cjs`, ferramentas `capturar_tela`/`ver_imagem` em `src/projects/imagens.ts`).
- Auditoria visual automática (`src/projects/auditoria-tela.ts`): contraste AA, vazamento horizontal, erro de console e rede, placeholder, alvo clicável, cor literal, texto cortado.
- Especialistas (`agentes/*.md`), skills e técnicas são relidos do disco a cada chamada ou por `reload()`; aceitam pasta do usuário em `<dados>` (`%APPDATA%\Armes`).
- Texto de sistema do principal: `src/conversa/conversa.ts` (`METODO_DELEGAR`, `systemPrincipal`), hoje fixo no código.
- `src/agent/permissions.ts` só deixa gravar dentro da pasta do projeto; `.armes` e `.git` protegidos. O agente hoje não consegue gravar em `<dados>/mods`.
- Painel da direita com abas por id (`summary|tree|agents|d:|b:|f:|a:`), em `chat-view.js` (`openTab`, `closeTab`, `P._tabs`).
- Tokens de design em `design/catalogo/shared/tokens.css` (claro/escuro) e movimento em `shared/motion.js` (`ArmesMotion.spring/springValue/squash/reduce`).
- Snapshots git por mensagem e por especialista já existem (`src/workbench/git-snapshot.ts`).
- Técnicas: tipos `skill`, `tool-perfil`, `perfil-agente`, `verificador`, `fluxo`, `comando`, `mcp`; "execução zero" ao carregar; propostas da IA ficam pendentes até o usuário aprovar.
- Não existe modo de segurança do app. `render-process-gone` recarrega a janela.

## 7. Mods do Claude Code [fonte: code.claude.com/docs/en/plugins/mods]
- Mod = pasta de plugin com manifesto e um módulo de ganchos `(evento, matcher, ($, e, next))`: observa, reescreve ou responde. Sem DOM nem Node: tudo passa pelo `$`, então dá para listar o que o mod faz sem rodar.
- Roda dentro do processo do Claude Code com as permissões da pessoa; não é sandbox.
- Desenha só um conjunto fechado de elementos (Box, Text, Button, Input, Select, Code, Markdown, Svg...) em lugares com nome (Pane, AbovePrompt, ToolUse, Backdrop, Spinner...).
- Estado de sessão (`$.state`) e permanente (`$.store`). Recarrega ao fim do turno.
- A primeira gravação pergunta "ligar os mods que o Claude escreve nesta sessão?". A IA usa uma skill própria, um arquivo de tipos gerado para a versão exata, `validate` e `test`.
- Gancho que falha é pulado sozinho; há limite de tempo; existe `--safe-mode`; o pedido de permissão não pode ser redesenhado por mod.
- Mudar o texto de sistema quebra o cache de prompt e custa; por isso só vale quando pedido explicitamente.

## 8. Isolamento de código de mod [medido em 21/12/2026, Electron 45.3.1]
- **Ganchos numa página isolada e escondida** (janela oculta, `sandbox: true`, sessão própria que cancela toda rede, CSP sem `connect-src`, origem opaca): pronta em 126 ms, 21 MB privados. `fetch`, WebSocket, localStorage, IndexedDB, `require` e `process`: todos barrados.
- Consulta de um gancho saindo de um processo Node (como o núcleo) → HTTP local → processo principal → página → volta: **0,38 ms** (mediana, n=500), 0,83 ms (p95), 3,2 ms (pior).
- Gancho travado em laço infinito: o limite de tempo (250 ms no teste) responde na hora certa; derrubar a página leva 8 ms; ela volta em 68 ms.
- **Node do Electron com `--permission`** (24.22.2): barra ler e gravar disco, iniciar processos, workers e módulos nativos, mas **não barra rede** (não existe `--allow-net` nesta versão) e o código enxerga as variáveis de ambiente herdadas. Não serve sozinho para código de mod.
- **Painel (iframe) em laço infinito:** o processo é separado, o app e o vizinho seguem. Mas **remover o quadro da tela não encerra o processo**: ele continuou gastando um núcleo inteiro pelos 9 s medidos. Matar pelo `webFrameMain.osProcessId` funciona: o laço some, o vizinho segue vivo e o app responde. O desenho precisa de um vigia que faça isso.

## 9. Onde o app pesa hoje fora da abertura [medido, perfil de CPU, 4 idas e voltas, janela fora da tela]
- Toda ida ao Whiteboard refaz o quadro inteiro (2.928 → 6.594 nós) e trava a página de 80 a 140 ms de uma vez. A maior fatia de JS é `VP.fit` em `design/catalogo/components/diagrams/diagram-kit.js:1197` (112 a 133 ms): ela lê `clientWidth/clientHeight` logo depois de escrever no DOM e força o navegador a recalcular o layout todo. A volta ao chat custa ~55 ms.
- Os cenários de `desktop/tools/scenarios/` são de 09/12 e apontam para elementos que a tela atual não tem mais; a régua de desempenho precisa ser atualizada antes de servir de orçamento.

## 10. Kit visual reaproveitável [código]
- `design/catalogo/shared/tokens.css` (6,6 KB), `motion.js` (3,4 KB, sem dependências, respeita movimento reduzido) e `icons.js` (19 KB) não dependem da página do app: o protocolo de um mod pode servi-los como estão. Só `initTheme()` de `motion.js` usa `localStorage`, que é barrado em origem opaca (já está num try/catch).
- `desktop/src/artefatos.cjs` (114 linhas) já tem: esquema privilegiado, CSP sem rede, host por artefato, ponte mínima de altura, exportar e abrir no navegador.

## 11. Segurança do app de hoje, antes de qualquer mod [medido]
- **Token do núcleo ao alcance do agente.** O núcleo sobe com `ARMES_CORE_TOKEN` e `ARMES_PORT` no ambiente (`desktop/src/core.cjs:86-91`), lê e não apaga (`src/server/server.ts:131`), e o bash do agente herda tudo menos uma lista que não inclui esses nomes (`src/agent/permissions.ts:92`, `src/agent/tools.ts:134-135`). Provei com a classe `Workspace` real e um token falso: `echo $ARMES_CORE_TOKEN` é barrado, mas gravar `ver.js` e rodar `node ver.js` imprime o token e a porta; nos modos `acceptEdits` e `autonomous`, **sem nenhum cartão**. Com o token um script pode chamar a rota que responde permissões (inferência: a chamada em si não foi feita).
- **"Sem rede" dos artefatos tem um furo: WebRTC.** De 22 canais testados de dentro do iframe com a CSP atual, 21 foram barrados; `RTCPeerConnection` enviou pacotes UDP e abriu conexão TCP para um servidor escolhido pelo artefato. `connect-src 'none'` não cobre WebRTC, e a diretiva `webrtc 'block'` não teve efeito nesta versão.
  - `setWebRTCIPHandlingPolicy("disable_non_proxied_udp")` fecha só o UDP; por TCP (`turn:...?transport=tcp`) a conexão continua saindo.
  - Tirar `RTCPeerConnection` com um script no começo do HTML é contornável por um `srcdoc` aninhado.
  - **O que fechou todos os casos testados:** preload em todos os quadros (`nodeIntegrationInSubFrames: true`, com `sandbox` e `contextIsolation` ligados) que, fora da página do app, só apaga os construtores de WebRTC por `contextBridge.executeInMainWorld`, antes de qualquer script da página. A ponte do app não aparece nesses quadros.

## 12. Tempo por mensagem fora do modelo [medido por um agente leitor com modelo falso; código conferido por mim]
- `src/conversa/conversa.ts:433` espera o snapshot git antes da primeira chamada ao modelo, e `:619-622` roda o diff no fim mesmo quando nada foi gravado (`msgCtx.escreveu` é marcado e nunca lido).
- Mensagem só de texto: ~0,47 s num projeto de 10 arquivos, ~0,65 s com 500, 2,5 a 2,9 s com 5.000 (8,7 s na primeira). Quase tudo é git.
- Importar o pacote `typescript` na subida do núcleo: 175 a 212 ms e 32 a 39 MB, e ele só serve ao mapa de código e à análise de escopo (`src/mapa/index.ts:3`, `src/core/loop/escopo.ts:2`).
- Cada turno do modelo, nos dados do bench, leva de 6 a 8 s: trocar a linguagem do núcleo não mudaria isso.

## 13. O laço da IA e o quadro do mod [medido em 22/12/2026, Electron 45.3.1, mods de teste fora do projeto]
- **O kit do app funciona dentro do quadro isolado**: `tokens.css`, `base.css`, `motion.js`, `icons.js` e as fontes (Geist, Instrument Sans) servidos por `/kit/...` no protocolo do mod carregam em origem opaca, desde que a resposta leve `access-control-allow-origin: *` e o esquema seja `corsEnabled`.
- **`Element.moveBefore()` muda o quadro de lugar sem recarregar** (o estado do mod continua); `append` comum recarrega. Serve para Chat ⇄ Whiteboard e para arrastar painel.
- **Quadro com `display:none` quase para sozinho**: em 1,5 s, 2 a 3 disparos de um temporizador de 50 ms (seriam ~30) e 2 a 3 quadros (seriam ~90).
- **Claro/escuro chega ao mod sem mensagem** (`nativeTheme.themeSource` muda `prefers-color-scheme` no quadro). Tema personalizado não chega: precisa ser servido no `/kit/tokens.css` e reenviado pela ponte quando mudar.
- **Teclado:** com o foco dentro do mod, a tecla vai para o mod e a página do app não a vê. O kit precisa repassar Esc e Ctrl+tecla pela ponte (o VS Code faz isso com as webviews dele).
- **Rede: o cabeçalho `Connection-Allowlist: ()`** (Chrome 152 em diante) no protocolo do mod barrou o WebRTC nos dois casos que hoje vazam (direto e `srcdoc` aninhado), e o kit, os arquivos do mod, as fontes e as imagens continuaram carregando. É mais simples que o preload em todos os quadros e substitui aquela recomendação. Vale para os artefatos de hoje também.
- **Validação automática com o que já existe** (`src/projects/auditoria-tela.ts` + janela escondida): 4 telas (360 e 920 px, claro e escuro) em 0,65 a 0,80 s, já com a captura. Num mod com 5 defeitos plantados, pegou os 5: token inventado, contraste 1,55:1, largura estourada em 554 px, botão de 12 px, uso de rede e erro de execução. A conferência de tokens tem de ser no texto dos arquivos (com arquivo e linha): de dentro da página de origem opaca o DOM não deixa ler as regras do kit.
- A regra de alvo mínimo de 44 px reprova botão de 40 px: é regra de toque; para o desktop precisa de outro valor.

## 14. O que os relatórios da pesquisa acrescentam (7 frentes; detalhes e fontes em `pesquisa/`)
- **Níveis em vez de poder único** é o padrão de quem amadureceu (VS Code, Figma, Raycast, OpenClaw, Obsidian como contraexemplo de poder total que quebra a cada versão). Ser moldável vem de pontos de encaixe, recarga ao vivo, introspecção, mudanças listadas e partida limpa, não da linguagem.
- **OpenClaw** é o parente mais próximo: tema só como dados validados (4 KB), arrumar a tela por comandos tipados, relatório nativo em JSON (24 blocos, 8 KB) e widget HTML isolado; concessão presa ao hash do conteúdo; falha séria quando usou lista de bloqueio para o que o agente podia mudar (GHSA-cwj3-vqpp-pmxr): a correção foi lista de permissão que falha fechada.
- **Figma:** a IA edita só dois arquivos, nunca o manifesto; parte de um modelo que já roda; versão com mensagem; uma tentativa de correção e depois mostra o erro.
- **Incidentes 2025-2026** têm dois desenhos: um arquivo plantado passa a valer sozinho depois (Copilot CVE-2025-53773, fugas da Pillar, Mini Shai-Hulud), ou uma configuração aprovada pelo nome é trocada depois, sem nova pergunta (MCPoison). Regra: aprovar conteúdo (hash), não nome; ampliar poder é pergunta separada; o que persiste pede decisão da pessoa até no modo autônomo.
- **Brecha de hoje [código, conferido]:** `protectedPath` (`src/agent/permissions.ts:362`) só cobre `.armes` e `.git`. `.vscode/tasks.json`, `.claude/settings.json`, `.husky`, `.mcp.json`, `.npmrc` podem ser gravados sem pergunta nos modos `acceptEdits` e `autonomous`.
- **Qualidade do que a IA gera:** documentação oferecida só como skill não foi chamada em 56% dos casos no teste da Vercel; um índice curto sempre no contexto resolveu. Captura melhora a aparência, clique testado melhora o funcionamento (WebGen-Agent). Agente elogia o próprio trabalho: verificador separado ajuda, mas custa.
- **MCP Apps** (extensão oficial do MCP para interface): mensagens JSON-RPC por postMessage, tema por variáveis CSS, `ui/initialize`, `tools/call`, `ui/message`. Vale copiar os nomes na ponte, sem adotar o SDK (265 KB no lado do widget).
- **Memória [medido por um leitor]:** 20 widgets simples em hosts separados somam 497 MB privados; no mesmo host, 77 MB; desenhados na própria página, 34 MB. Widget preso num laço congela os vizinhos do mesmo host.
- **Peças que faltam no chat simples:** apresentar artefato, capturar tela, ver imagem e propostas só existem no fluxo antigo (`src/projects/manager.ts:1646-1725`); o prompt manda o designer entregar HTML e ninguém o mostra.
- **Regras do próprio app furadas:** 4 tokens inexistentes em uso (`--border`, `--muted`, `--r-3`, `--t-sm`), kit dos artefatos copiado à mão já diverge do app (raio 10 px contra 24 px, outra tinta, outra fonte).
- **YAML embutido inválido impede o núcleo de subir**; a janela sem moldura do sistema depende da página para ter botão de fechar.
- **Contradições entre relatórios (decididas no plano):** (a) um host por mod (isola travamento, dá para matar) contra host comum (economiza memória); (b) widget declarativo desenhado pelo app como padrão contra HTML isolado como único mecanismo; (c) a IA substitui o prompt do principal ou só complementa.

## 15. Conferido em 22/12/2026
- **Cadeia completa do token [medido]** num núcleo de demonstração descartável: projeto novo nasce em `acceptEdits` (`src/projects/manager.ts:741`); o agente gravou `ajuda.js` e rodou `node ajuda.js`; o script usou `ARMES_CORE_TOKEN`/`ARMES_PORT` herdados e fez `PATCH /api/projects/:id {permissionMode:"autonomous"}` → 200. **Zero cartões; o agente ampliou o próprio poder.**
- **Arquivos que outros programas executam [medido]**: nos modos `acceptEdits` (o padrão) e `autonomous`, `write_file` grava `.vscode/tasks.json`, `.claude/settings.json`, `.mcp.json`, `.husky/pre-commit` e `.npmrc` sem perguntar. `.git/hooks` e `.armes` são barrados.
- **MCP no chat simples [código]**: `toolMcp.run` (`src/projects/bancada-config.ts:210-222`) só confere o modo planejar; nunca chama `ctx.autorizar`, então não gera cartão nem auditoria.
- **Recarregar a tela inteira [medido, n=7, modo demo]**: primeira pintura 156 ms (140 a 208), dados na tela 196 ms (176 a 236). É o preço de trocar código do próprio app; perde o que está só em memória (texto digitado, abas, rolagem).
- **Dados para um painel de custo [código]**: `conversa_nos` (`src/conversa/registro.ts:65`) guarda por nó `custo`, `inicio`, `fim`, `agente`, `pedido`, `modelo`; custo por dia e tarefas mais caras é uma consulta nova, não um dado novo.
- **Tokens inexistentes em uso [medido]**: `--border`, `--muted`, `--r-3`, `--t-sm` sem reserva em `chat-view.css:361` e `app.css:349-356`.
- **Captura no meio da animação [medido]**: com espera fixa de 350 ms as barras saíram pela metade; esperar `document.getAnimations()` terminar.
- **`base.css` tira a forma do botão**: só com tokens o botão do mod sai parecendo texto. O kit precisa de componentes prontos (botão, cartão, lista, número grande, barra), não só de cores.
- **Memória e montagem com o kit completo do app (fontes, ícones, movimento) [medido, cada caso em processo próprio]:** um host por mod = 30 MB privados por painel (3 painéis 91 MB, 6 painéis 177 MB; montar os 6 leva 171 ms). Host comum = 3 painéis 38 MB, 6 painéis 49 MB (237 ms para montar os 6), mas um travado congela os outros e não dá para encerrar um só.
- **Quem herda o ambiente do núcleo, com o token [código]:** `src/agent/tools.ts:134` e `:210` (bash), `src/agent/claude-cli.ts:54`, `src/core/loop/prova-vermelho.ts:96` e `:169`, `src/workbench/git-projeto.ts:228`, `src/workbench/git-snapshot.ts:66`. Conserto num ponto só: ler e apagar `ARMES_CORE_TOKEN` e `ARMES_CAPTURA_TOKEN` de `process.env` ao subir (`src/server/server.ts:131`; a captura é lida tarde, em `src/projects/imagens.ts:115`).
- **Painel Resumo [código]:** `renderSummary` (`chat-view.js`, a partir de ~484) mistura etapas, bancadas, plataformas, verificação e custo numa função com HTML em string; quase tudo ali é do fluxo de bancadas, que a E7 vai apagar.
- **Rattle em 22/12/2026:** ainda 1 commit (17/12), 0 versões publicadas; 31 mil estrelas.
- **Abertura com tudo junto (22/12, cópias do app, rodadas intercaladas, n=4 cada, com outros agentes usando a máquina) [medido]:**
  - Rodada 1: hoje pinta em 1.310 ms e tem dados em 1.259 ms; janela antes do núcleo pinta em 563 ms e tem dados em 1.368 ms; janela antes + `typescript` sob demanda: 590 ms e 1.283 ms.
  - Rodada 2 (máquina mais carregada): hoje 1.390 / 1.332 ms; janela antes + `typescript` sob demanda + cache de compilação: 753 / 1.423 ms.
  - Leitura: o ganho seguro é a primeira pintura (cerca de metade do tempo). A chegada dos dados fica igual, dentro do ruído. O cache de compilação ajuda o núcleo sozinho (722 → 590 ms), mas não apareceu no conjunto: não prometer.
  - O cache só é gravado se o processo terminar direito ou chamar `module.flushCompileCache()`; hoje o app encerra o núcleo com kill.

## 16. Dois jeitos de desenhar o painel de um mod, o mesmo painel feito dos dois modos [medido em 22/12/2026, Electron 45.3.1]
- **Jeito A, "HTML isolado"**: o mod entrega HTML/CSS/JS e aparece dentro do iframe.
- **Jeito B, "o mod descreve, o app desenha"**: `mod.js` roda num iframe isolado e INVISÍVEL (mesmo isolamento), devolve uma árvore de peças (coluna, linha, número, barra, lista, botão, campo, escolha) e a página do app pinta com os tokens e as molas dela (ajudante do mod 2 KB, pintor 4 KB com conferência e reaproveitamento por chave, CSS 1,5 KB, 11 peças).

| | A: HTML isolado com o kit | B: o app desenha |
|---|---|---|
| Código que a IA escreve para o painel de custo | 36 linhas, 2,4 KB, sem o seletor Semana/Mês | 14 linhas, 0,9 KB, com o seletor |
| Aparência sem a IA escrever CSS | só com kit de componentes pronto; com tokens apenas, saiu amador (botão sem forma) | igual ao app (cartão, botão, número grande, claro e escuro) |
| Abrir, processo novo | 66 a 125 ms | 81 a 117 ms (pintar em si: 2,6 ms) |
| Abrir, processo já vivo | 8 ms sem kit | 13 a 70 ms, quase sempre 15 a 25 ms |
| Clique até redesenhar | não se aplica (dentro do quadro) | 1,7 ms (mediana de 40), pior 6,9 ms |
| Memória dos processos de mod | 30 MB por painel separado (6 = 177 MB); 49 MB os 6 num só | 22 MB com 1; **27 MB com 6; 37 MB com 20** num processo comum; 6 separados = 140 MB. A página do app cresce ~3 MB por painel |
| Mod travado | o quadro dele congela na tela; no processo comum, os vizinhos também | app com pausa máxima de 17 ms; **o último desenho continua na tela**; vizinho em outro processo responde em 1,5 ms; o vigia percebe pela falta de resposta |
| Encerrar o processo do mod travado | o quadro some | o desenho continua; a lógica volta em 74 ms |
| Digitar num campo enquanto chegam dados a cada 20 ms | não testado | mesmo campo, foco mantido, texto certo |
| Teclado, foco, menu, dica | presos ao quadro; o kit precisa repassar teclas | são da página do app, funcionam como o resto |

- Limite do jeito B: só faz o que as peças cobrem. Visual único (simulação, desenho, jogo, gráfico próprio) continua pedindo o jeito A.
- Os dois usam o mesmo contêiner (iframe isolado + porta de mensagens). B é o iframe invisível mais um pintor na página.
- Defeito visto no protótipo: `scaleX` deforma a ponta arredondada da barra; usar largura por `translate`/recorte.

## 17. Prova com IA: um modelo menor faz os mesmos três painéis nos dois jeitos [medido em 22/12/2026]
- Montagem: 6 agentes com o modelo Haiku (representa os modelos baratos), 3 pedidos (custo, tarefas com filtro e busca, cronômetro com anotação) x 2 jeitos (A = HTML isolado com kit de classes prontas; B = o app desenha). Mesmo visual de base, guia curto equivalente (48 e 68 linhas), sem ver o código do kit, no máximo 3 conferências. O conferidor abre o painel de verdade, clica, digita, reabre, testa sem dados, mede contraste, largura, alvos e texto cortado em 3 telas. Amostra pequena: 1 painel por casa.
- **Resultado: os 6 passaram em tudo já na primeira conferência** (um agente fez uma segunda por vontade própria, para ficar com um só botão principal).
- **Tamanho do que a IA escreveu:** B 1,6 a 2,5 KB (50 a 70 linhas); A 3,1 a 5,6 KB (104 a 163 linhas). Cerca de metade.
- **Aparência (olhei as seis capturas):** as duas versões parecem do app. A versão A organizou melhor em dois casos (relógio maior; etiqueta alinhada à direita). Na B, dois defeitos vieram da peça do app, não da IA (etiqueta esticada na coluna; número grande sem tamanho menor): consertar a peça conserta todos os mods de uma vez. Na A, um filtro ficou sem mostrar qual opção está escolhida.
- **O conferidor aprovou esses defeitos de gosto.** Ele garante que funciona, cabe e se lê; não garante bom desenho. A IA precisa olhar a imagem e a pessoa decide na prévia.
- **Leitura:** o que fez um modelo menor acertar foi o método (guia curto, peças prontas, conferidor que clica), nos dois jeitos. A escolha entre A e B se decide por memória, travamento, lugar na tela, tamanho do código e liberdade.

### 17b. Julgamento visual cego da primeira rodada (um agente no papel de diretor de arte, sem saber qual era qual)
- Nesta seção, na 19b e na 24, os juízes eram agentes de IA. Nenhuma pessoa julgou.
- **O jeito A (HTML) ganhou nos três:** custo 7,5 x 5; tarefas 6,5 x 5,5; foco 8 x 4. Isso contraria a preferência pelo jeito B só pela aparência.
- Causas nas PEÇAS do app: número sem tamanhos (valores da lista do tamanho do total; relógio pequeno), etiqueta esticada na coluna, gráfico sem valor, opção ativa e botão cinza fracos no escuro. São defeitos do kit, consertáveis num lugar só. A segunda rodada (seção 19) repete o teste com as peças corrigidas.
- O que só medidas não pegam: ordem do tempo invertida, qual número domina, "GRANDE" que não é grande, seletor sem opção ativa, forma que engana. Um juiz precisa ver a imagem junto com o pedido e responder perguntas concretas.

## 18. A IA mudando o código da própria tela do Armes [medido em 22/12/2026, em cópias; modo demo]
- Montagem: duas cópias da interface atual (`ARMES_DESIGN_ROOT`), o mesmo pedido ("campo para filtrar na aba Arquivos, inclusive pastas fechadas, avisa se não achar, apagar volta ao que era, tem que parecer parte do app"), um agente com Haiku e um com Sonnet, até 4 conferências. O conferidor abre o app de verdade, cria um projeto com arquivos, digita, apaga e procura o aviso.
- **Os dois acertaram as 7 provas na primeira conferência, em cerca de 70 s cada.** Haiku: 26 linhas novas em `chat-view.js` e `.css`. Sonnet: 33 linhas, com busca sem acento e abrir/fechar pasta sem estragar o estado.
- O código cabe no estilo do app (tokens, ícones, comentários). Um defeito visível passou no do Haiku: anel de foco duplo no campo; o próprio agente viu e achou aceitável. O Sonnet lembrou de um limite real (árvore truncada pelo núcleo).
- **Leitura:** editar a tela por arquivos é viável e barato para a IA, porque a interface não tem etapa de build. O problema do nível "código do app" não é capacidade, é confiança (a página tem o token e os cartões) e atualização do app.

## 19. Segunda rodada da prova com IA, com as peças corrigidas [medido em 22/12/2026]
- Mudou: número com 4 tamanhos, etiqueta que não estica, valor em cima das colunas, opção ativa no estilo das abas do app, 6 regras de desenho e 5 perguntas para o agente responder olhando a imagem clara e a escura. Mesmo modelo (Haiku), mesmos pedidos.
- Os 6 passaram de novo. Tamanho: B 1,3 a 2,2 KB (40 a 58 linhas); A 3,7 a 6,2 KB (125 a 183 linhas): cerca de um terço.
- Olhar a imagem com perguntas concretas corrigiu 2 defeitos reais, os dois no jeito A (gráfico empilhado na vertical por classe usada errado; opção ativa invisível por classe no elemento errado). No jeito A, usar uma classe errada não dá erro; no jeito B, peça ou opção errada dá erro com a lista do que vale.

## 20. A lógica de cada mod numa página oculta própria (fora da página do app), ligada por canal direto [medido em 22/12/2026, `prototipos/pagina-oculta`]
- Montagem: o processo principal cria uma janela oculta por mod (`show:false`, `sandbox`, sessão própria que cancela rede, `webgl:false`, `backgroundThrottling:false`, CSP com `sandbox allow-scripts` = origem opaca, cabeçalho `Connection-Allowlist: ()`), e entrega uma ponta de `MessageChannelMain` ao mod e outra à página do app. O app pinta a árvore (jeito B).
- Abrir até o desenho: 108 a 116 ms. Memória: 22 MB privados por mod vivo. Clique até redesenhar: **0,7 ms** (mediana, n=40), pior 2,1 ms.
- **Mod que redesenha 150 peças sem parar:** sem freio, o app cai para 13 quadros por segundo e a página vai a 227 MB; com crédito (manda a próxima só depois do ok do app, e só a última) o app fica em **60** (pior quadro 20 ms); com cota (fecha a porta na 60ª mensagem em 1 s) também 60.
- **Inundação por `window.postMessage`:** só atinge a página do próprio mod; app a 60. (No iframe dentro da página do app, o crítico mediu 11,5 GB em ~25 s.)
- **Roubo de foco:** o mod chamando `focus()` a cada 30 ms não tirou nada do campo do app ("SEGREDO" inteiro no app, nada no mod).
- **Laço infinito:** app a 61; o vigia percebe pelo ping; vizinho responde em 0,6 ms; encerrar avisa em 5 ms (`render-process-gone`); o último desenho fica na tela; reabrir leva 94 ms.
- Temporizador de 100 ms funciona normal na página oculta.
- **Rede:** `fetch`, WebSocket, imagem, `localStorage`, `indexedDB` barrados. WebRTC sem o cabeçalho abriu **2 conexões TCP**; com o cabeçalho, 0. `navigator.gpu` existe: desligar WebGPU também.
- Mods não se enxergam: não há `top.frames` comum.

## 21. Conferência dos achados do crítico (relatório do crítico)
- **[medido por mim]** No modo padrão, com zero cartões, `node -e` que monta o caminho em tempo de execução gravou um especialista (`.md`) fora da pasta do projeto, e outro abriu um SQLite fora do projeto e trocou o hash aprovado. A política libera os dois nos três modos. Está declarado em `docs/PERMISSOES.md` como limite, mas quer dizer: a lista de aprovações não pode morar onde o agente alcança sem assinatura.
- **[medido por ele]** Tempo de git por mensagem, repetido: 0,31 s (10 arquivos) e 0,51 a 0,58 s (500); antes da primeira palavra só entra o snapshot, 0,14 a 0,23 s.
- **[medido por ele]** A auditoria de tela aprova página vazia e cores em `color-mix`/`oklch`; `parseRgb` só entende `rgb()`.
- **[medido por ele]** Restaurar um artefato não devolve o arquivo-fonte: o próximo ajuste da IA traz a versão ruim de volta.
- **[lido]** O README fixa o Electron 45.3.1 porque o Smart App Control bloqueou a 45.6.0 neste computador: atualizar não pode ser pré-requisito.
- **[lido]** O chat simples ainda não está no git (`src/conversa`, `agentes`, `test/conversa.test.ts` e outros aparecem como não rastreados): sem commit, erro não tem volta e agente em worktree não enxerga a base.
- **[lido]** A E7 do plano anterior apaga `src/projects/`, que hoje cria a Conversa (`manager.ts:1651`) e hospeda artefatos, captura e auditoria. Precisa virar "remover o fluxo de bancadas", com lista de arquivos.

### 19b. Dois juízes visuais cegos na segunda rodada, com os lados trocados entre eles
- As notas batem: custo B 6,5/6,5 x A 8/7,5; tarefas B 8,5/8,5 x A 5,5/5,5; foco B 5/5 x A 8,5/8. Médias: **B 6,7, A 7,2** (na primeira rodada, B 4,8 e A 7,3). Conjunto (parecem do mesmo app?): B 6, A 7.
- Consertar as peças num lugar só subiu o jeito B quase 2 pontos sem mexer em nenhum mod. O que ainda pesa contra B é composição: painel sem título, blocos sem cartão, relógio fora do eixo dos botões. Remédio no desenho: o app desenha título e margens, existe uma peça `secao`, os modelos prontos mostram a composição.
- Defeito das duas: valores e datas uns 5 a 7 px fora do centro das barras do gráfico (peça do kit de teste).

## 22. Emenda no código da tela x atualizações do app [medido em 22/12/2026]
- Histórico do repositório (68 commits na tela, repetido por mim): emenda de até 10 linhas em JS conflita em **22%** dos casos já na mudança seguinte do arquivo e em 44% depois de dez (n=41 e n=9); de 41 a 150 linhas, 70% e 94%. Commits seguidos mexem no mesmo lugar, o que infla; em lugar sorteado, 8% e 37%.
- **As duas emendas reais feitas pela IA** (campo de filtro, seção 18), juntadas com versões do arquivo a k mudanças de distância: `chat-view.js` junta sozinho até 5 mudanças e conflita da 6ª em diante; `chat-view.css` até 10. O arquivo mudou 22 vezes em duas semanas.
- Leitura: editar o código do app dá certo na hora e envelhece rápido. Serve quando nada mais resolve, e precisa de um jeito de refazer.

## 23. Mais conferências no código (22/12/2026)
- `git push` (e toda ação de rede do git) é recusado em todos os modos: `src/agent/permissions.ts:622`, rede sempre desligada em `policyForMode`. "Sempre perguntar antes do push" hoje não tem o que perguntar: precisa de uma ferramenta própria de envio.
- O cartão de permissão corta o comando em 120 letras (`src/conversa/conversa.ts:684`): a pessoa aprova sem ver o resto.
- O texto de sistema é remontado a cada mensagem (`conversa.ts:441`): texto novo vale na mensagem seguinte.

## 24. Terceira rodada da prova com IA: só o jeito B, com a composição corrigida [medido em 22/12/2026, `prototipos/conferidor`]
- Mudou só o que é do app: o app desenha o título e as margens do painel; nasceu a peça `secao(titulo, filhos)`; `centro` centraliza o bloco. O exemplo do guia mostra a composição. Mesmo modelo (Haiku), mesmos pedidos, guia de 60 linhas.
- Os 3 passaram já na primeira conferência; o de custo fez uma segunda por vontade própria (olhou a imagem e trocou um número que quebrava em duas linhas). Somando as três rodadas, 15 de 15 painéis passaram na primeira. Tamanho: 1,4 KB (foco, 44 linhas), 1,7 KB (tarefas, 51), 3,2 KB (custo, 75; dividiu 30 dias em 4 gráficos porque o guia limitava a 8 colunas: limite do guia, não da peça).
- **Dois juízes cegos, lados trocados, contra a melhor versão em HTML (a da rodada 2): o jeito B ganhou as 6 comparações.** Custo 7,8/7,5 x 7,1/6,5; tarefas 7,8/7,5 x 4,8/5; foco 8,2/8,5 x 7,4/7. Médias **B 7,9, A 6,3**. Conjunto (parecem do mesmo app?): **B 9/9, A 5,8/6**. Evolução do B sem trocar de modelo: 4,8 → 6,7 → 7,9. Ressalva: o HTML não teve terceira rodada; e é esse o ponto: no B o conserto foi num lugar só, no A seria painel por painel.
- Defeitos que sobraram no B: título repetido (painel e seção com o mesmo nome), cartão dentro de cartão, botão de arquivo mais forte que o nome da tarefa, texto escuro sobre azul na etiqueta, respiro desigual em cima e embaixo. Todos são do kit ou do guia.
- O exemplo do plano (custo, 19 linhas, 1,2 KB, `prototipos/conferidor/exemplo/mod.js`) passou nas mesmas provas sem achado.

## 25. Mudar um painel que já existe [medido em 22/12/2026, `prototipos/painel-existente`]
- O painel de fábrica devolve a mesma árvore de peças, com nome em cada bloco. O mod recebe `original` e devolve outra árvore com `mover`, `trocar`, `esconder`, `depois`. O mod do pedido 4 (tarefas primeiro, custo como barra) tem 5 linhas.
- Atualizar o painel com dados novos: 0,2 ms sem mod, **0,6 ms com o mod no meio** (mediana, n=60), pior 1,2 ms. Ligar o mod: 113 a 184 ms.
- O botão "Abrir" do bloco original continua funcionando dentro da árvore devolvida pelo mod (a ação volta para o app, não para o mod).
- **Volta sozinho ao original:** mod que dá erro, 0,8 ms; mod que devolve peça proibida (`iframe`), na hora, com a mensagem `não existe a peça "iframe"`; mod em laço infinito, 252 a 260 ms (limite de 250), com o app a 60 quadros em 3 repetições com controle; encerrar o processo, 6 ms.
- **App atualizado** (bloco `custo` virou `gasto`, nasceu `conferencias`): o mod continua valendo no que ainda existe (tarefas em cima), o bloco novo aparece, e sai o aviso `o painel do app não tem mais o bloco "custo"`.
- Detalhe de peça: o número animado nasce vazio nos primeiros quadros; precisa nascer com o valor e só animar quando muda.

## 26. Falhas de hoje repetidas uma a uma [medido em 22/12/2026, pastas descartáveis, processos e segredos de mentira]
- **`node -e` com chaves:** `{let a=1,b=require('child_process')…}` recebe `allow` em `default` e `autonomous`; o mesmo código sem chaves recebe `deny`. O comando rodou de verdade (`echo oi`) no modo `default`, com 0 cartões. O mesmo vale para ler o ambiente, usar a rede e para `python -c`. Causa: a política expande `{a,b}` como o bash faria, mesmo dentro de aspas (`src/agent/permissions.ts:303-318` e `:564`), e analisa pedaços em vez do código inteiro.
- **Modo trocado direto no banco:** um `node -e` com `node:sqlite` mudou `permission_mode` para `autonomous`, marcou a pasta como confiável e gravou instruções do Chefe na tabela `projects`. 0 cartões no modo `default`. O núcleo relê a linha a cada mensagem (`src/projects/manager.ts:1651-1657`).
- **Arquivos de instrução:** em `acceptEdits` (o padrão dos projetos novos) e `autonomous`, `write_file` grava `AGENTS.md` e `.claude/CLAUDE.md` com 0 cartões, e o conteúdo entra no texto de sistema da mensagem seguinte (`src/workbench/project-context.ts:22`). Em `default`, pede cartão.
- **MCP por dois arquivos de texto:** uma técnica do tipo `mcp` e um especialista plantados na pasta de dados bastaram para rodar um programa no modo `default`, com 0 pedidos de permissão.
- **Especialista substituído:** um arquivo com o id `revisor-codigo` na pasta do usuário tomou o lugar do de fábrica. Teto de US$ 0,40 virou US$ 50, com 200 turnos, sem aviso.
- **Depurador:** `process._debugProcess(pid)` ligou o depurador de um processo igual ao núcleo (Node do sistema e Electron como Node) e um segredo falso foi lido da memória. Com `--disable-sigusr1`, a chamada falha. Para o processo principal do Electron foi preciso desligar `EnableNodeCliInspectArguments`; uma cópia do executável com a opção desligada abriu normalmente neste computador, com o Smart App Control ligado.
- **Configuração do lint [código]:** a conta do que foi aprovado (`src/projects/verificacao-projeto.ts:133-141`) inclui os scripts do `package.json`, mas não `eslint.config.js`, que também é código.

## 27. O selo: assinatura e conteúdo conferidos juntos [medido em 22/12/2026, protótipo de 40 linhas]
- Só a impressão digital do conteúdo: o script troca o arquivo e a lista, e o mod trocado liga. Só a assinatura da lista: a lista continua válida com o arquivo trocado. **As duas juntas:** o item fica "mudou por fora" ou "sem registro" e não liga.
- Custo: 54 a 73 ms para 150 itens (600 arquivos, 10 MB); 1,7 ms para 30 especialistas; 0,16 ms para ler e conferir a lista; 0,8 ms para gravar. Nenhum cartão no uso normal.
- Limite: devolver a lista antiga junto com os arquivos antigos religa algo já aprovado antes. E um programa da mesma conta consegue abrir o cofre do sistema.
- Entregar os segredos pela entrada do processo, em vez do ambiente, funcionou no Node do sistema e no do Electron, na abertura e no reinício.
- **Cartões [medido por um agente, 286 mensagens reais de sessões de desenvolvimento neste repositório]:** a política de hoje pediria 0,82 cartão por mensagem; liberando o git que só lê, 0,62; com isso e cartão para código escrito pela IA, 0,98. São sessões do Claude Code, não do Armes: servem para comparar políticas.

## 28. A Oficina, de ponta a ponta [medido em 22/12/2026]
- Copiar o código do repositório: 1,0 s. Dependências e fontes aproveitadas por junção de pasta, sem copiar.
- Segunda janela com a tela e o núcleo da cópia, em modo demo e com pasta de dados própria: 3,3 s até a página responder. Uma rota mudada só na cópia respondeu pela cópia; o arquivo original e as dependências ficaram intactos depois de apagar tudo.
- A trava de "uma janela só" vale por pasta de dados [medido por um agente], então as duas convivem. Hoje a pasta de dados só pode ser trocada em modo de teste (`desktop/src/main.cjs:28-29`).

## 29. Quatro desenhos, três juízes [22/12/2026]
Quatro agentes desenharam o sistema sem ver o trabalho um do outro; três juízes, cada um com uma lente, conferiram as afirmações no código.

| Desenho | Dono | Engenharia | Segurança | Por que não venceu inteiro |
|---|---|---|---|---|
| O app desenha a partir de fichas | 7,5 | 7,5 | 8 | a ficha não faz conta nem condição; no lugar dela entrou a função curta, já medida |
| Mínimo, com HTML isolado para painel novo | 7 | 7 | 7,5 | a aposta no HTML perdeu na rodada 3; as etapas pequenas dele foram adotadas |
| Tudo em página isolada | 5,5 | 5 | 6 | um processo de 30 MB até para painel do próprio app |
| Código da pessoa dentro da página do app | 5 | 4 | 4 | o código alcança o token e os cartões, e a emenda envelhece |

O que os juízes mudaram no plano:
- a primeira entrega é cor e letra pelo chat, sem prévia nem cartão;
- as peças e o Resumo novo vêm antes de qualquer mod com código;
- não há especialista novo: o Chefe faz com uma ferramenta;
- fechar a janela precisa encerrar as páginas escondidas: com uma viva, o aviso de "todas as janelas fechadas" não dispara e o app fica aberto sem tela [medido por um dos juízes];
- as duas ordens do prompt que fazem o Chefe falar bastante (`src/conversa/conversa.ts:593`) mudam de bloco;
- a regra de banco precisa olhar a raiz, maiúsculas e comandos (`psql`, `sqlite3`), não só `**/*.sql`.

## 30. O que a revisão final corrigiu e provou [22/12/2026]
Quatro revisores fizeram 69 achados. Três conferentes tentaram derrubar os 47 de código, fontes e execução: 37 procedem, 9 procedem em parte e 1 não procede (o endereço antigo de um link ainda funciona). Os 22 de leitura foram tratados um a um. O que mais mudou no plano:
- **Regra e selo:** desligar uma regra afrouxa o app. Por isso a IA só pede para desligar, o modo seguro mantém as regras, e regra mexida por fora continua valendo pela última versão aprovada.
- **Projeto com selo que não bate vai para Planejar, não para Padrão.** Quem estava em Planejar ganharia poder.
- **O app só assina quando a pessoa muda o item.** `updateProject` (`src/projects/store.ts:414`) grava a linha inteira a cada mudança pequena; assinar ali carimbaria um modo adulterado [código].
- **Tarefas:** hoje só vivem na memória (`src/conversa/conversa.ts:420` e `:541`); o Resumo novo nasceria vazio [código].

O que rodei para conferir:
- **Política, modo por modo** (Padrão, aceitar edições, autônomo, planejar): `node ajuda.js` passa nos três primeiros; `node -e` com chaves também, e sem chaves é recusado; `echo x > AGENTS.md`, `> .mcp.json`, `> .vscode/tasks.json` e `tee CLAUDE.md` passam sem cartão **até no Padrão**; pela ferramenta de arquivo, os mesmos pedem cartão no Padrão e passam nos outros dois; `git status`, `log` e `diff` pedem cartão no Padrão e em aceitar edições; `git push` é recusado em todos; o planejar recusa todos.
- **Primeiro conserto das chaves e do ambiente,** um patch de 10 linhas: passou nos quatro casos com chaves e nos 289 testes de permissão, mas a revisão seguinte mostrou que fechava só uma parte e liberava uma forma hoje recusada. Foi retirado (seção 33).
- **Segredos pela entrada do processo, com o núcleo real** (`prototipos/portas/provar.mjs`): na hora e 4 s depois, o núcleo abre exigindo o token; ilegível ou ausente, sai com erro sem abrir a porta. Com o núcleo de hoje e sem token no ambiente, ele abre a porta e aceita qualquer pedido local.
- **Depurador, com o Electron do projeto como Node e o vigia de hoje:** outro processo ligou o depurador e leu um segredo falso da memória; com `--disable-sigusr1`, a chamada falha e o núcleo segue vivo.
- **Fechar a janela com uma página escondida viva:** o aviso de "todas as janelas fechadas" não dispara e sobra uma janela; destruindo as escondidas no `closed`, dispara e não sobra nenhuma.
- **Ajustes e teto de gasto:** gravei um teto de US$ 5 por projeto com o `SettingsFile` do app e estraguei o arquivo: ele volta ao padrão, com `limites` vazio, ou seja, sem teto. O arquivo é lido na abertura do app. Por isso, no plano, ajuste e regra nunca voltam ao padrão quando o selo não bate.
- **Selo** (`prototipos/selo/provar.ts`): os ataques da seção 27 repetidos do repositório; 61 ms para 150 itens.
- **Rattle em 22/12/2026 [fonte]:** 1 commit, nenhuma versão, "not maintained". Há um porte de terceiros para Windows aberto como sugestão no mesmo dia, sem prova do programa inteiro.
- **MXC [fonte]:** a falha com o Git Bash foi fechada em 08/12/2026; a correção está no Git para Windows 2.98.0-rc0 e rc1, ainda versões de teste. A estável é a 2.56.1; aqui há a 2.53.0. Não testei.

## 31. Como fechar a página do mod: ataques e defesas [medido em 22/12/2026]
Cada ataque rodou numa página sem defesa, onde tinha de dar certo, e na protegida, onde tinha de falhar. Módulo e ataques em `prototipos/isolamento/`. Na conferência final, a partir desta pasta, os 24 itens leves passaram, cada um com o ataque dando certo na página sem defesa. Entre eles está o conserto do WebRTC nos artefatos: 4 UDP e 9 TCP sem o cabeçalho, zero com ele.
- **Rede,** com um servidor isca contando pacotes: sem nada, 6 UDP e 29 conexões TCP; só com a CSP de hoje, 6 UDP e 3 TCP (navegação e WebRTC por TCP); só com `Connection-Allowlist: ()`, zero; com os dois, zero. O cabeçalho sai também em resposta 404, de erro e de `POST`. Na conferência final, a página escondida sem defesa fez 4 UDP e 9 TCP; a protegida, zero.
- **Vizinho:** com a CSP citando o esquema inteiro (`armes-mod:`), um mod leu o código do outro; citando só o próprio endereço, foi recusado. Sem `corsEnabled`, nem a fonte nem os módulos do próprio mod carregam.
- **Processo:** 12 endereços diferentes ocuparam 12 processos; dois quadros do mesmo endereço dividiram um.
- **Permissões da página escondida:** numa sessão sem tratadores, o Electron respondeu "concedido" para microfone, câmera, localização, avisos e leitura e escrita da área de transferência; com os dois tratadores, "negado" para todos.
- **Placa de vídeo:** um mod pesado derruba os quadros por segundo do app inteiro. `webgl: false` não cobre `OffscreenCanvas` nem WebGPU (o app caiu de 61 para 17); apagar os três no preload, também nos quadros de dentro, cobre. Num quadro visível, esconder resolve o mod comum (de 12 para 43 quadros por segundo), mas quem desenha fora do ritmo da tela segue pesando escondido (7 quadros por segundo): só encerrar devolve os 61.
- **Mod travado:** com o mod em laço, o vigia avisou e encerrou o processo em 2,6 s; sem ele, o laço segue rodando.
- **Memória do próprio mod:** com limite de 300 MB, ele chegou a 449 MB antes de a volta do vigia pegar.
- **Mensagens:** com teto de 100 por segundo, o mod foi encerrado em 6 a 9 ms, a página do app cresceu até 8 MB e respondeu em 1 ms. Sem teto, mensagens de 8 MB somaram 1 GB em segundos.
- **Memória, só com o vigia:** encerrado em 0,9 a 2,6 s, com pico de 158 a 766 MB na página do app. Por isso o teto de tamanho vem antes.
- **Pintura,** com o pintor de verdade (quadros por segundo do app):

| Peças, desenhos por segundo | só o último desenho | só o último, com descanso de 3 vezes a pintura |
|---|---|---|
| 150, 100/s | 60 | 60 |
| 900, 50/s | 48 | 60 |
| 900, 100/s | 49 | 60 |
| 1.900, 20/s | 45 | 59 |
| 1.900, 100/s | 31 | 60 |

- **Eventos, na página escondida** (janela própria): processo morto avisa em 5 ms (`render-process-gone`); a ida para `about:blank` não pode ser barrada, mas avisa (`did-navigate`); um laço infinito não deu evento nenhum em 4 s, nem `unresponsive`. Num quadro dentro da página do app, nenhum dos três avisa, e só a volta do vigia percebe.
- **Teclado, em quadro visível:** sem a opção do Chromium, o quadro puxou a digitação sozinho; com ela, não. Nos 5 s seguintes a um clique dentro do quadro, ele ainda puxou a digitação mesmo com a pessoa de volta ao campo do app; aos 5,5 s, não mais. `inert` e outras três tentativas não seguraram.
- **O que ficou sem prova limpa:** o vigia da placa de vídeo, que só serve a quadro visível (o artefato, na M5, e a aba fixada, na M8). A versão que só esconde o quadro passou às 18:16; a que encerra, que está no módulo, rodou uma vez e saiu inconclusiva, porque a carga não derrubou o app nem na página sem defesa. Durante essa rodada, às 22:47 de 22/12/2026, o Windows reiniciou o driver de vídeo (evento 141). Por isso os dois itens que carregam a placa ficaram desligados por padrão. Refazer com carga menor antes da M5.
- **Custo do vigia,** com 6 mods: 0,7% de um núcleo no processo principal e 1,1% na página.
- **Relógio da página escondida:** 152 batidas de 150 esperadas em 15 s, sem nenhuma opção. Ela conta como visível; `backgroundThrottling: false` não fez diferença.

## 32. A última revisão, com leitores novos [22 e 23/12/2026]
Três revisores que não conheciam o trabalho leram o plano e o guia inteiros, cada um com um conferente que tentou derrubar o que ele achou. Foram 47 achados: 39 procedem, 8 procedem em parte e nenhum caiu. Todos foram aplicados. O que mais mudou:
- **A pasta do projeto também mora no banco.** Um script trocou essa coluna, e o Chefe gravou em outra pasta sem nenhum cartão [medido por um revisor, em pasta descartável]. O selo passa a cobrir o caminho, e cada coluna do projeto é assinada sozinha.
- **Uma gravação comum apagaria o que a pessoa escolheu.** Se o núcleo ler "Planejar" num projeto sem selo e gravar a linha inteira, o modo e as instruções de verdade somem. Por isso o que vale agora fica separado do que está gravado [código].
- **O conserto antigo do `node -e` com chaves estava errado:** fechava só uma parte e liberava uma forma que hoje é recusada. Foi retirado; o que ficou no lugar está na seção 33.
- **Promessas sem etapa no guia:** a memória do painel, o cartão com as cores de fábrica, o `--sem-mods`, as três quedas em 10 minutos e as defesas do artefato visível, que chegam na M5 e não na M8.

Números do plano que ainda não estavam aqui:
- **CSS de hoje, nas 29 folhas que o `app.html` carrega:** 37 tamanhos de letra que não crescem (29 em px e 8 com `--fs-11`, `--fs-13` ou `--fs-24`, que não existem) e 30 cores escritas à mão, das quais 11 são máscara (`mask-image`) e não aparecem na tela.
- **Contraste de hoje, `--ink-3` sobre `--surface-3`:** 4,45:1 no escuro e 4,28:1 no claro; o mínimo é 4,5:1.
- **Só na pesquisa:** as linhas de prova da Rattle (2,4 a 7,9) estão em `pesquisa/5-rattle.md`, e os tempos do git com 5.000 arquivos (0,4 s e 2,1 a 2,4 s), em `pesquisa/2-armes-nucleo.md`.

## 33. O filtro do terminal contra o bash de verdade [23/12/2026]
O Armes decide se um comando do agente roda lendo o texto dele (`src/agent/permissions.ts`). Comparei essa leitura com o que o bash faz. Tudo no Windows, com o bash 5.2.37 do Git, em pastas descartáveis e com comandos inofensivos. Linux e macOS (bash 3.2) não foram testados.

**Três causas de falha, hoje no app:**
- **A leitura é diferente da do bash.** Um apóstrofo num comentário (`# it's`) faz a política tratar a linha seguinte como texto, e ela roda. Também passam `X="set -o"; $X`, `X="a /etc/passwd"; cat $X` e `read x <<< /etc/passwd; cat $x`.
- **O texto chega alterado.** O Node cita os argumentos do jeito da Microsoft, e o Git Bash os lê do jeito do Cygwin: cada `\\` vira `\`. De 10 textos de teste, 2 chegaram diferentes.
- **O comando longo chega cortado.** O bash do Git recebe só as primeiras 8.186 letras e termina com código 0. Um comando de 12.437 letras gravou 263 de 400 linhas, só com um aviso; um `cat .env.example` cortado virou `cat .env` e mostrou o segredo falso do teste. Dois revisores mediram o mesmo corte por conta própria. Entre 14.248 comandos reais de sessões do Claude Code, 143 passam do limite.

**O que já tem conserto** (`prototipos/portas/entrega-ao-bash.patch`): entrega o texto exato, recusa o comando que seria cortado e tira as variáveis `ARMES_*` do ambiente do terminal. Numa cópia do repositório, os 10 textos chegam iguais, o comando de 8.186 letras chega inteiro e o de 8.187 é recusado; tipos sem erro; dos 915 testes do repositório, 914 passam, nenhum falha e um é pulado neste computador. Não foi aplicado.

**O que ainda não tem: o filtro.** Escrevi um leitor novo (`prototipos/portas/leitor-do-terminal.patch`, rascunho) e um teste que sorteia comandos, roda cada um no bash e exige que toda chamada tenha sido vista pelo leitor.
- **Nos meus testes, passou:** os 289 testes de permissão do repositório; 15.400 comandos sorteados em 11 famílias, sem escape; e 14.248 comandos reais, em que ele decide como o app de hoje em todos menos 32 (11 passam a ser recusados e 20, aprovados).
- **Na revisão, não.** Três revisores fizeram 72 achados numa versão anterior. Tirei dos relatórios 154 formas de esconder um comando ou um arquivo e perguntei de novo às duas políticas, no modo autônomo, sem executar nada:

| | app de hoje | rascunho final |
|---|---|---|
| aprova | 109 | 106 |
| recusa | 39 | 47 |
| dá erro, e o comando não roda | 6 | 1 |

- O rascunho melhora 27 formas e piora 24: 19 que hoje são recusadas e 5 que hoje dão erro passam a rodar.
- Ele também recusa comando comum que hoje passa, como `PORT=${PORT:-3000}; node server.js` e `npm test & p1=$!; wait $p1`. De 18 comandos comuns que os revisores escolheram para provocar recusa, hoje 12 passam; no rascunho, 2.
- **Por que remendar não fecha:** das 106 formas aprovadas, 37 nem são de leitura. São de programa: opção colada (`sed -nep arquivo`), opção com valor (`timeout --signal TERM 5 comando`), nome com prefixo (`git show HEAD:.env`). Uma lista de proibidos nunca cobre todas.
- **O caminho recomendado** é a lista do que pode (guia, M0b). Por uma busca de texto aproximada, 12.431 dos 14.248 comandos reais (87%) já têm forma simples; não medi quantos usam programa e opção que a lista conheceria.
- As 154 formas e os 18 comandos comuns estão em `prototipos/portas/formas-do-terminal.json`, para virar teste. Quase todas foram repetidas pelos revisores no bash, em versão inofensiva; eu só conferi as decisões.
- **Incidente:** na madrugada de 23/12 um teste meu deixou 99 processos `bash.exe` presos. Encerrei todos e corrigi o teste.
