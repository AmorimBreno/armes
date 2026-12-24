# A casca do Armes (Electron)

Relatório de um agente leitor, 21 e 22/12/2026. Os números e caminhos valem para a base `4ccad7e` mais o chat simples. `<rascunho>` é a pasta temporária dos testes, que não foi guardada.

## resumo
A casca atual já serve de base para um app modelável, sem trocar de linguagem. A tela é HTML/CSS/JS sem build, servida por um ponto único (desktop/src/main.cjs:213-237), e o que fica em %APPDATA%/Armes sobrevive à atualização. Para widgets, o caminho seguro é o dos artefatos: iframe isolado em protocolo próprio, mais uma ponte de mensagens com permissões. Código de mod dentro da página receberia o token do núcleo, ou seja, o controle do app. Já funcionam como mods: especialistas .md (relidos a cada mensagem; o do usuário vence) e o registro de técnicas, com recarga e proposta aprovada pelo usuário. No chat simples faltam: prompt do principal em arquivo, skills das Configurações, propostas, artefato e captura. Não há modo seguro nem vigia de arquivos. O Smart App Control está ligado nesta máquina e já bloqueou um .node, o instalador e o Armes.exe instalado: mod deve ser texto interpretado, nunca binário. A lentidão visível está na ordem da abertura: a janela só nasce depois do núcleo (mediana de 1,36 s em 57 aberturas) e o compilador TypeScript carrega sempre (185 ms, 32 MB). Compilar o JS da tela leva 27 ms.

## achados
- afirmacao: Todo arquivo da tela passa por um ponto só: o tratador do esquema armes:// resolve a URL contra uma raiz, barra saída da pasta comparando prefixo (sem resolver atalho ou junção) e lê do disco a cada pedido. É ali que caberia uma camada de sobreposição. | evidencia: desktop/src/main.cjs:213-237 (encaixe entre as linhas 221 e 224) | tipo: lido | confianca: alta
- afirmacao: A raiz é design/catalogo no desenvolvimento e renderer/ no pacote. A variável ARMES_DESIGN_ROOT troca a raiz inteira nos dois casos, inclusive no app empacotado. As fontes saem de uma pasta separada (/fonts/). | evidencia: desktop/src/main.cjs:19-22 e 220-222 | tipo: lido | confianca: alta
- afirmacao: Só respostas .html levam CSP. No desenvolvimento tudo sai com Cache-Control: no-store; no pacote nenhum cabeçalho de cache é enviado. | evidencia: desktop/src/main.cjs:214, 224-234 | tipo: lido | confianca: alta
- afirmacao: O pacote não usa asar: 13.625 arquivos soltos, 417,74 MB. resources/app tem 5,87 MB (renderer 5,48 MB) e resources/core tem 102,47 MB, dos quais 100,33 MB são node_modules. O Armes.exe tem 250 MB. | evidencia: desktop/scripts/pack.mjs:38; medição da pasta desktop/dist/Armes-win32-x64 em 21/12/2026 | tipo: medido | confianca: alta
- afirmacao: O empacotamento só copia para renderer/ o que app.html referencia, mais a pasta vendor/ inteira. Arquivo novo que app.html não cita não vai no pacote. | evidencia: desktop/scripts/stage-renderer.mjs:15-49 | tipo: lido | confianca: alta
- afirmacao: A atualização troca a pasta de instalação e mantém %APPDATA%/Armes (banco, projetos, bancadas, config.json, rascunho). A desinstalação também não apaga os dados. | evidencia: docs/ATUALIZACOES.md:8-22; desktop/DISTRIBUICAO.md:26-29; desktop/package.json:30-60 (deleteAppDataOnUninstall false) | tipo: lido | confianca: alta
- afirmacao: O núcleo já lê extensões do usuário na pasta de dados: bancadas, agentes, tecnicas, propostas.json e artefatos-globais. Ainda não existe pasta de mods. | evidencia: src/server/server.ts:162-183; src/ajustes/index.ts:85-90 | tipo: lido | confianca: alta
- afirmacao: Para recarregar existe só Ctrl+R (janela inteira, também no pacote) e o botão Reiniciar o núcleo. Não há vigia de arquivos no app nem no núcleo. | evidencia: desktop/src/main.cjs:188 e 298-304; busca por fs.watch, watchFile e chokidar em desktop/src e src sem resultado | tipo: lido | confianca: alta
- afirmacao: Um widget em iframe já recarrega sozinho hoje: quando sai versão nova de um artefato, a aba e o modal abertos trocam só aquele iframe, sem recarregar a janela. | evidencia: design/catalogo/components/app/artefato-embed.js:61-68, 192-194, 238-239; docs/ARTEFATOS.md:92 e 100 | tipo: lido | confianca: alta
- afirmacao: Recarregar a janela não interrompe a execução, que vive no núcleo. Perde-se o que só está em memória: texto digitado no chat, abas abertas, painel, largura e o texto que chegava ao vivo (só ferramenta e narração são regravadas). | evidencia: design/catalogo/components/app/global-chat.js:103 e 1291; chat-view.js:104-110; core-link.js:273-298; src/projects/manager.ts:1721 | tipo: lido | confianca: alta
- afirmacao: Reiniciar o núcleo com trabalho em andamento perde o turno no chat simples: fila e cartões ficam em memória, o histórico só é gravado no fim e, ao voltar, os nós abertos são fechados como parados. | evidencia: src/conversa/conversa.ts:278-284, 292-294, 522 | tipo: lido | confianca: alta
- afirmacao: Erro de sintaxe num script da tela derruba só aquele arquivo: são 36 scripts clássicos separados, e app.js protege cada montagem (safeMount) e cada tela (try/catch). Exceção: sem harness.js, app-data.js ou app.js a tela fica vazia. | evidencia: design/catalogo/components/app/app.html:47-85; app.js:5-6, 20-28, 107-123 | tipo: lido | confianca: alta
- afirmacao: Não existe modo seguro, tratador global de erros nem limite de quedas: se o renderizador cai, a janela recarrega sempre; janela travada só gera uma linha de log. | evidencia: desktop/src/main.cjs:162-166; busca por window.onerror, unhandledrejection e modo seguro sem resultado | tipo: lido | confianca: alta
- afirmacao: A janela não tem moldura do sistema: minimizar, maximizar e fechar são desenhados pela página. Um mod que quebre a página ou o CSS desses botões tira da pessoa o jeito visível de fechar o app. | evidencia: desktop/src/main.cjs:103; design/catalogo/components/app/window-controls.js | tipo: lido | confianca: alta
- afirmacao: YAML embutido inválido (armes.config.yaml ou workflows/*.yaml) impede o núcleo de subir. Já config.json, técnicas e especialistas do usuário são tolerantes: arquivo ruim é ignorado com aviso. | evidencia: src/server/server.ts:127-129 e 184; src/ajustes/config.ts:115-175; src/tecnicas/registry.ts:379-414; src/conversa/especialistas.ts:133-147 | tipo: lido | confianca: alta
- afirmacao: Se o núcleo não sobe, a janela abre com a tela de núcleo parado e os botões Reiniciar e Fechar, mas sem o motivo (a página recebe só state e url). Se ele travar sem morrer, são até 20 s sem janela nenhuma. | evidencia: desktop/src/core.cjs:20, 66-79, 132-150; desktop/src/main.cjs:325 e 331-332; app.js:63-81 | tipo: lido | confianca: alta
- afirmacao: CSP exata da página: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: <núcleo>; font-src 'self'; connect-src 'self' <núcleo>; frame-src armes-artefato:; object-src 'none'; base-uri 'self'; form-action 'none'. | evidencia: desktop/src/main.cjs:242 | tipo: lido | confianca: alta
- afirmacao: CSP exata dos artefatos: default-src 'none'; script-src 'unsafe-inline' armes-artefato:; style-src 'unsafe-inline'; img-src data: blob: armes-artefato:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; mais sandbox allow-scripts. Um teste trava a igualdade entre núcleo e app. | evidencia: desktop/src/artefatos.cjs:17 e 34; src/projects/artefatos.ts:49-50; test/artefatos.test.ts:326 e 382-387 | tipo: lido | confianca: alta
- afirmacao: O isolamento do iframe foi provado no Electron por um teste do repositório: origem null, sem acesso ao pai, sem armazenamento e fetch bloqueado. Não rodei o teste nesta frente. | evidencia: docs/ARTEFATOS.md:76; desktop/tools/smoke.mjs:64-95 | tipo: lido | confianca: alta
- afirmacao: O preload não entra em iframes: só o frame principal recebe armesDesktop e fala por IPC, porque nodeIntegrationInSubFrames não está ligado. | evidencia: desktop/node_modules/electron/electron.d.ts:19753-19758 e 20239-20243; desktop/src/main.cjs:107-117 | tipo: lido | confianca: alta
- afirmacao: O núcleo recusa pedido de iframe isolado ou de outro esquema: a origem só passa se for a mesma, a porta 5173 ou armes://app. Um frame de mod precisa da página ou do processo principal como intermediário. | evidencia: src/server/server.ts:752-772 | tipo: lido | confianca: alta
- afirmacao: A ponte atual do artefato leva uma única mensagem, a altura, e o pai confere o remetente pela janela do iframe. É o molde da ponte de mods. | evidencia: desktop/src/artefatos.cjs:22-41; design/catalogo/components/app/artefato-embed.js:70-76 | tipo: lido | confianca: alta
- afirmacao: A captura é um servidor HTTP local do processo principal, com token próprio. Recebe {raiz, arquivo} ou {html}, desenha numa janela escondida e devolve imagem. Cancela http:, 127.0.0.1, armes:// e armes-artefato://, mas deixa passar https externo, que o widget real não teria. | evidencia: desktop/src/captura.cjs:24-60, 73, 91, 126-133; desktop/src/main.cjs:322-323 | tipo: lido | confianca: alta
- afirmacao: O chat simples não tem capturar_tela, ver_imagem nem apresentar_artefato. O principal só recebe ler, gravar, editar, listar, bash, perguntar, tarefas, usar_skill, delegar e os MCP/comandos do projeto. | evidencia: src/conversa/conversa.ts:428-429; src/projects/manager.ts:1676, 1827, 1863, 2967-2989; busca por artefato e capturar em src/conversa sem resultado | tipo: lido | confianca: alta
- afirmacao: Especialistas já são mods que funcionam: .md em <dados>/agentes, relidos a cada mensagem; id igual ao embutido substitui o embutido; arquivo inválido é ignorado com aviso no chat. | evidencia: src/conversa/especialistas.ts:132-147; src/conversa/projeto.ts:83-91; src/projects/manager.ts:1671-1674 e 1724 | tipo: lido | confianca: alta
- afirmacao: Nas skills do chat simples a precedência é a contrária: vence a primeira pasta que tiver o nome, e a do usuário é a última. Skill do usuário não substitui a embutida. | evidencia: src/projects/manager.ts:1675; src/conversa/projeto.ts:92-109 | tipo: lido | confianca: alta
- afirmacao: Skill criada na tela de Configurações vai para <dados>/tecnicas/<id>, pasta que o chat simples não lê. Ela só vale nas bancadas. | evidencia: src/tecnicas/registry.ts:506-511; src/ajustes/index.ts:491-515; src/projects/manager.ts:1675 | tipo: lido | confianca: alta
- afirmacao: O prompt do agente principal está escrito no código. O usuário só acrescenta instruções por projeto; não há arquivo que substitua o método de trabalho. | evidencia: src/conversa/conversa.ts:268-274 e 589-601; src/projects/manager.ts:1660-1665 | tipo: lido | confianca: alta
- afirmacao: Já existe um sistema de extensões no núcleo: o registro de técnicas tem manifesto, tipos registráveis por registrarTipo, liga/desliga, recarga por rota, lista de problemas e medição por versão. Ele recusa .js, .mjs, .cjs, .py, .sh, .ps1, .bat e .exe na pasta. | evidencia: src/tecnicas/registry.ts:110-118, 363-416, 452-481; src/workbench/ecc-sanitizer.ts:53-115; docs/TECNICAS.md | tipo: lido | confianca: alta
- afirmacao: Já existe o fluxo em que o agente propõe e o usuário aprova (skill, agente, comando, MCP, bancada), com a proposta guardada fora das pastas carregadas. Está nas bancadas, no chat global e no chat antigo, não no chat simples. | evidencia: src/projects/propostas.ts:5-10; src/projects/bancada-config.ts:226-310; src/projects/manager.ts:1599 (antigo) e 1651-1725 (simples, sem propor_*) | tipo: lido | confianca: alta
- afirmacao: As ferramentas de arquivo do agente ficam presas à pasta do projeto: ele não consegue gravar em <dados>, onde moram agentes, técnicas e onde morariam os mods. | evidencia: src/conversa/conversa.ts:672-679; src/agent/permissions.ts:117-122 | tipo: lido | confianca: alta
- afirmacao: Não há rota nem tela para criar ou editar especialistas: a única rota de agentes é a de parar, e a aba Agentes só mostra delegações. | evidencia: src/server/server.ts:396; design/catalogo/components/app/agentes-view.js:4-5 | tipo: lido | confianca: alta
- afirmacao: O shell do agente herda o token do núcleo, a porta e o token da captura: a lista de variáveis removidas não os inclui. As barreiras por padrão de comando pegam só os casos diretos. Falha atual, lida no código; não explorei nem testei. | evidencia: src/agent/permissions.ts:92, 343, 395-417, 747-771; src/agent/tools.ts:134-135 e 210-211; desktop/src/core.cjs:81-91 | tipo: lido | confianca: alta
- afirmacao: O repositório fixa o Electron em 45.3.1 porque, na 45.6.0, o Smart App Control bloqueou o módulo nativo que extrai o Electron durante a instalação. | evidencia: README.md:186-188 | tipo: lido | confianca: alta
- afirmacao: O Smart App Control está ligado nesta máquina e o log do Windows tem 56 bloqueios entre 24/03 e 09/12/2026: o .node do extrator (2), Armes-Setup-1.1.0.exe (10, em três pastas), o Armes.exe instalado em Programs/armes-desktop (1), pip.exe gerado na máquina (15) e bibliotecas nativas do Python. | evidencia: Get-MpComputerStatus = On; VerifiedAndReputablePolicyState = 1; log Microsoft-Windows-CodeIntegrity/Operational, evento 3077 | tipo: medido | confianca: alta
- afirmacao: O bloqueio não é uniforme: o Armes.exe empacotado localmente, sem assinatura e com hash diferente do Electron oficial, roda de desktop/dist sem evento de bloqueio. Não determinei a causa. | evidencia: Processo Armes.exe em execução a partir de desktop/dist em 21/12/2026; comparação de SHA-256 com o electron.exe oficial; ausência de evento 3077 para esse caminho | tipo: medido | confianca: alta
- afirmacao: Não há binário nativo em resources/ (nenhum .node, .dll ou .exe). O SQLite usado é o embutido no Electron. | evidencia: Varredura de desktop/dist/Armes-win32-x64/resources; README.md:209 | tipo: medido | confianca: alta
- afirmacao: A janela só é criada depois de o núcleo responder: createWindow vem depois de await core.start(). | evidencia: desktop/src/main.cjs:331-332 | tipo: lido | confianca: alta
- afirmacao: Subida do núcleo em 57 aberturas registradas (desenvolvimento e pacote misturados): mínimo 293 ms, mediana 1.359 ms, p90 1.919 ms, máximo 3.603 ms. | evidencia: .armes/electron.log (linhas 'no ar em') | tipo: medido | confianca: alta
- afirmacao: Importar o núcleo empacotado leva de 338 a 379 ms. O typescript.js sozinho (9,1 MB) leva de 182 a 185 ms e soma 32 MB de memória, e só serve ao mapa de código e à análise de escopo. | evidencia: Medição com Node 24.14.1 importando resources/core/dist/src/server/server.js, 6 rodadas, disco quente, sem subir servidor; src/mapa/index.ts:3; src/core/loop/escopo.ts:2 | tipo: medido | confianca: alta
- afirmacao: Ler a configuração (12 a 14 ms), o registro de técnicas com a verificação do ECC (48 a 63 ms) e os especialistas (6 a 7 ms) custa pouco. O resto do tempo até o núcleo responder não foi decomposto. | evidencia: Medição só de leitura sobre resources/core/dist, 3 rodadas, Node 24.14.1 | tipo: medido | confianca: media
- afirmacao: A página carrega 36 scripts (1.742 KB) e 29 folhas de estilo (395 KB). Compilar todos os scripts leva 27 ms; o maior, material-map.js (370 KB), leva 5,7 ms compilado e executado. O peso do JavaScript não é o gargalo da abertura. | evidencia: app.html:11-40 e 47-85; medição única com vm.Script no Node 24.14.1, sem DOM e sem a busca dos arquivos | tipo: medido | confianca: media
- afirmacao: O Electron 45.3.1 oferece codeCache para esquemas próprios e o armes:// não o liga. Pelo tempo de compilação medido, o ganho esperado é pequeno. | evidencia: desktop/node_modules/electron/electron.d.ts:24476-24480; desktop/src/main.cjs:38 | tipo: lido | confianca: alta
- afirmacao: perf.mjs mede RAM, CPU, quadros perdidos, tarefas longas, vazamento e repouso em 8 cenários, mas não o tempo de abertura. ab.mjs não mede desempenho: compara pixels com o protótipo original. | evidencia: desktop/tools/perf.mjs:19-60; desktop/tools/ab.mjs | tipo: lido | confianca: alta
- afirmacao: Últimos relatórios (8 e 9/12/2026, antes da interface nova): cerca de 56 quadros por segundo, repouso com CPU de 0,3 a 1,9% e RAM de 675 a 985 MB sem o núcleo. Pior caso: quadro com 178 itens e zoom, 18,8% de quadros perdidos. | evidencia: desktop/.scratch/perf/perf-1796773856735.json a perf-1796789607208.json | tipo: lido | confianca: alta
- afirmacao: Dois ganhos grandes já registrados vieram de CSS e DOM, não de linguagem: tirar ::-webkit-scrollbar, que custava de 18 a 22% dos quadros no chat com 220 mensagens, e baixar a montagem de diagramas de 40-75 ms para 3-7 ms. | evidencia: commits 5a70524 e 48db8dd | tipo: lido | confianca: alta
- afirmacao: O app aberto do dono somava 328 MB de memória de trabalho em 5 processos (renderizador 75 MB, núcleo 52,5 MB). | evidencia: Get-Process em 21/12/2026 23:25, uma leitura | tipo: medido | confianca: media
- afirmacao: Com o token, um script na página pode mandar mensagens pagas, responder cartões de permissão, trocar o modo para autônomo, confiar em pastas, excluir projetos e mudar modelos, ferramentas e skills. Pela ponte do desktop pode trocar ou apagar a chave e instalar atualização. A chave em si não é legível pela página. | evidencia: desktop/src/preload.cjs:37-85; desktop/src/main.cjs:293-304; src/server/server.ts:276-281, 370-381, 421-440, 463-474, 578-581, 657-717; src/projects/manager.ts:1281-1286 | tipo: lido | confianca: alta
- afirmacao: A CSP atual não impediria um script na página de mandar dados para fora: imagens aceitam qualquer https e window.open entrega links https ao navegador do sistema. | evidencia: desktop/src/main.cjs:242 e 140-149; não testado | tipo: inferido | confianca: alta
- afirmacao: Os artefatos já têm o que um widget precisa para ser guardado: empacotador em arquivo único, 30 versões, restaurar, limites de tamanho e quantidade, e uma pasta global em <dados>/artefatos-globais. | evidencia: src/projects/artefatos.ts:27-38, 118, 200, 419-519; src/server/server.ts:183 | tipo: lido | confianca: alta
- afirmacao: Rotas, telas e abas são listas fechadas no código: um widget não tem hoje onde se registrar fora da aba de artefato. | evidencia: design/catalogo/components/app/app.js:43-57, 119, 447 | tipo: lido | confianca: alta
- afirmacao: Abrir a janela antes do núcleo é viável: a porta é escolhida antes do processo, a url existe logo após o spawn e a página refaz a carga ao receber 'up'. Faltam dois estados na tela: 'subindo' (hoje apareceria 'Não consegui falar com o núcleo') e 'off', que a página ignora. | evidencia: desktop/src/core.cjs:118-121 e 137; design/catalogo/components/app/core-link.js:249-265 e 982-993; app.js:63-81 | tipo: inferido | confianca: alta
- afirmacao: O lançador não observa agentes/ nem tecnicas/ para decidir se reempacota: mudar um especialista embutido no repositório não chega ao app aberto pelo atalho até outra mudança forçar o pacote. | evidencia: scripts/launch.mjs:54-60 e 92-99 | tipo: lido | confianca: alta

## implicacoes
- Não é preciso trocar de linguagem para o app ser modelável. Mod vira texto, HTML, CSS e JavaScript interpretado pelo Electron que já está instalado; qualquer coisa que gere executável na máquina do usuário (Rust, Tauri, Rattle nativo, .node) entra na zona de bloqueio do Smart App Control.
- Dividir em três níveis. Nível A, texto: especialistas, prompt do principal, skills, cores e medidas do tema, arrumação da tela. Nível B, widgets e painéis em iframe isolado com ponte. Nível C, trocar arquivos da própria tela: fora da primeira versão; para quem é desenvolvedor, ARMES_DESIGN_ROOT já faz isso hoje.
- Caminho mais curto para widgets, coerente com o pedido de simplificar: tratar widget como um artefato com lugar fixo e ponte, reaproveitando empacotador, versões, restaurar, limites, protocolo isolado e troca ao vivo. Criar um armazenamento novo de mods só se o de artefatos não servir.
- Editar painel embutido, na primeira versão, deve significar esconder, reordenar, renomear e trocar por um widget, por meio de um arquivo de dados validado em <dados> (por exemplo, tela.json), e não editar o JavaScript do app. Para isso, rotas, telas e abas de app.js:43-57, 119 e 447 precisam virar um registro.
- Mods moram em <dados> (%APPDATA%/Armes), nunca em resources/ ou no repositório: o que está em resources some a cada atualização.
- A IA precisa de uma ferramenta própria para gravar mods (ExtraTool com ctx.autorizar), porque as ferramentas de arquivo só alcançam a pasta do projeto. A aprovação pode reaproveitar o fluxo de propostas que já existe (propostas.ts e bancada-config.ts:226-310), hoje fora do chat simples.
- Ligar captura e artefato ao chat simples é pré-requisito para a IA ver o widget que escreveu. Hoje ela criaria às cegas.
- Corrigir antes de abrir o app a mods: tirar ARMES_CORE_TOKEN, ARMES_PORT e ARMES_CAPTURA_TOKEN do ambiente do shell do agente (src/agent/permissions.ts:92).
- Três consertos pequenos entregam boa parte do pedido sem tocar na tela: prompt do principal em arquivo com versão do usuário, skill do usuário vencendo a embutida, e o chat simples lendo também as skills criadas nas Configurações.
- O modo seguro tem de ficar no processo principal, que é a única parte que um mod nunca toca: abrir sem mods, contar quedas, limitar recargas e desligar o último mod que falhou.
- Velocidade: a ordem de ataque muda. Primeiro criar a janela em paralelo ao núcleo; depois carregar o TypeScript só quando usado; depois medir a abertura no perf.mjs. Adiar scripts pesados e ligar codeCache valem pouco pelos números medidos.
- Manter o design e as animações é compatível com o iframe: as bibliotecas armes:lib/ já são embutidas nos artefatos, então basta oferecer também os tokens de cor e medida e o motion.js do app. Claro e escuro já acompanham o tema do app por prefers-color-scheme.
- Assinatura de código é o que destrava distribuir o app para outras pessoas, em qualquer linguagem. Um binário novo e sem reputação não melhora isso.

## riscos
- Mod rodando dentro da página armes://app/ tem a API inteira do núcleo: gastar dinheiro, ligar o modo autônomo, aprovar as próprias permissões, excluir projetos, trocar a chave.
- Vazamento de dados por imagem https ou por link aberto no navegador, mesmo com a CSP atual.
- Mod na página pode desenhar cartões falsos de permissão, ler todas as conversas e capturar o que a pessoa digita.
- A IA pode escrever um mod influenciada por conteúdo malicioso que leu (página, arquivo do projeto). O mod persiste entre sessões, então o dano também persiste.
- Laço infinito em código na página trava a tela sem recuperação automática. Num iframe isolado o efeito depende de ele rodar em outro processo, o que não foi medido.
- Sem limite de recargas, um mod que derruba o renderizador cria um ciclo de queda e recarga (desktop/src/main.cjs:162-165).
- O shell do agente já alcança o token do núcleo hoje, o que permitiria contornar qualquer regra de aprovação de mods feita só na tela.
- Editar prompts e especialistas muda o comportamento dos agentes: uma edição ruim da IA degrada tudo em silêncio. Precisa de versão, comparação e volta ao original.
- Atualização do app pode quebrar mods se a ponte mudar. A ponte precisa de número de versão e de mods que declarem a versão que usam.
- Sobrepor arquivos da própria tela cria uma cópia que envelhece a cada atualização e volta a rodar código antigo contra um núcleo novo.
- O Smart App Control é imprevisível aqui: barrou o Armes.exe instalado e deixou passar o de desktop/dist. A distribuição pode falhar por motivo alheio aos mods.
- Os pontos de restauração do chat cobrem só a pasta do projeto. Mods, agentes e skills em <dados> não têm volta automática, a não ser que usem o armazenamento com versões dos artefatos.
- Muitos widgets abertos ao mesmo tempo podem custar memória e quadros; não há medição por iframe.
- Capturar a janela real do app para a IA ver o resultado mandaria conversas e dados da tela ao provedor do modelo.

## perguntas_abertas
- O iframe de um esquema próprio roda em processo separado do da página? Decide se um widget travado congela o app. Dá para responder com um widget de teste em laço e app.getAppMetrics.
- Quanto custa cada iframe de widget em memória e em tempo de montagem? Não há medição.
- Quanto tempo passa do clique até a janela visível? Não há registro; estimei cerca de 1,5 s a partir do horário dos processos.
- Para onde vai o tempo entre os cerca de 0,4 s medidos de carga do núcleo e a mediana de 1,36 s até ele responder? Falta decompor dentro do app (banco, projetos, partida do Electron como Node).
- Quanto custa buscar os 65 arquivos da tela pelo processo principal? Medi só a compilação dos scripts.
- Por que o Smart App Control barrou o Armes.exe instalado e não o de desktop/dist?
- Decisão do dono: os mods valem para o app todo, por projeto, ou os dois?
- Decisão do dono: um widget pode usar a rede? Recomendo que não na primeira versão.
- Decisão do dono: aprovar uma vez por mod ou a cada permissão nova que ele pedir?
- Decisão do dono: a primeira versão pode ficar sem trocar telas inteiras do app?
- Decisão do dono: o app será distribuído a outras pessoas? Se sim, a assinatura de código entra no plano.
- Não li em detalhe git-api.ts, bancadas-api e artefatos-api: o alcance do token pode ser maior do que o listado.

## detalhes
**Convenções.** `<dados>` = `%APPDATA%/Armes`. "Página" = a tela em `armes://app/`. "Núcleo" = o processo filho em `127.0.0.1`. "Ponte" = troca de mensagens entre a página e um iframe isolado. As linhas são da árvore de trabalho de 21/12/2026 (HEAD 4ccad7e com mudanças do dono ainda sem commit). Não abri o app, não subi servidor e não rodei os testes do projeto.

## 1. Caminho de um arquivo da tela e a camada de sobreposição

1. A janela abre `armes://app/components/app/app.html`. O esquema é registrado em `main.cjs:37-40`.
2. `main.cjs:213-237` recebe o pedido, escolhe a raiz (`:19-22`, `:220-222`), monta o caminho e recusa o que sair da raiz por prefixo (`:223`).
3. `.html` é lido, tem as fontes trocadas para locais e sai com a CSP (`:224-229`). O resto vai por `net.fetch(file://)` (`:231`).
4. Desenvolvimento: raiz `design/catalogo`, tudo com `no-store`. Pacote: raiz `renderer/`, montada por `stage-renderer.mjs:15-49` só com o que `app.html` cita, mais `vendor/`.

Se um dia houver sobreposição (o arquivo do usuário vence o embutido), ela entra entre `:221` e `:224` e precisa:
- resolver atalhos e junções antes de comparar a raiz, como `captura.cjs:28-32` já faz (hoje o protocolo não faz);
- manter a mesma URL, porque `file-icons.js:15-16` e `diagram-embed.js:18-22` calculam a base por `document.currentScript.src`;
- mandar `no-store` também no pacote, senão a edição pode não aparecer (não testei o cache do Chromium nesse esquema);
- aceitar que `script-src 'self'` proíbe script embutido e `eval`, e que `font-src 'self'` só aceita fontes de `/fonts/`;
- não permitir trocar `app.html` (ordem dos scripts), `harness.js`, `app-data.js`, `app.js` nem `window-controls.js`.

Já existe um atalho para desenvolvedor: `ARMES_DESIGN_ROOT` aponta a tela inteira para outra pasta, inclusive no pacote (`main.cjs:19-20`).

## 2. O que há no disco e o que a atualização apaga

| Pasta | Conteúdo | Atualização |
|---|---|---|
| `resources/app/renderer` | tela, 5,48 MB, arquivos soltos (`asar:false`, `pack.mjs:38`) | apagada e trocada |
| `resources/core` | núcleo compilado, agentes, técnicas, workflows, bancadas, node_modules; 102,47 MB | apagada e trocada |
| `<dados>` | `armes.db`, `projetos/`, `bancadas/`, `config.json`, `rascunho.json`, chave cifrada | mantida |

O núcleo já procura em `<dados>`: `bancadas`, `agentes`, `tecnicas`, `propostas.json`, `artefatos-globais` (`server.ts:162-183`). A pasta de instalação observada no log do Windows é `Programs/armes-desktop`, não `Programs/Armes` como diz `DISTRIBUICAO.md:8`.

Maiores dependências do núcleo: openai 32,2 MB, typescript 23,4, @google 13,2, @anthropic-ai 12,9. Pesam no download, mas os módulos de provedor são carregados sob demanda: importar o `pi-ai` leva cerca de 46 ms.

## 3. Recarga

| Ação | O que fica | O que se perde |
|---|---|---|
| Ctrl+R (`main.cjs:188`) | rota, tema, barra lateral, modelo escolhido, execução em andamento | texto digitado no chat, abas, painel, largura, rolagem, texto que chegava ao vivo |
| Reiniciar o núcleo (`core.cjs:170-200`, `main.cjs:298-304`) | banco e arquivos | turno em andamento, fila, cartões vivos; a janela recarrega se a porta mudar |
| Versão nova de artefato | todo o resto da tela | só o estado interno daquele iframe |
| Especialista ou skill em `<dados>/agentes` | tudo | nada; vale na próxima mensagem |
| Técnica em `<dados>/tecnicas` | tudo | nada; precisa de `POST /api/tecnicas/reload` |
| Mudança em `main.cjs` ou `preload.cjs` | dados | exige fechar e abrir o app |

Conclusão: widget como iframe já tem a recarga boa. Não vale construir recarga parcial da página.

## 4. Falhas e modo seguro

- Script comum com erro de sintaxe: só aquele arquivo não carrega; a parte da tela mostra "ainda não está disponível" (`app.js:22-28`) ou a tela mostra erro (`:119-122`). Sem `harness.js`, `app-data.js` ou `app.js`, a tela fica vazia e a janela não tem botões, porque a moldura é desenhada pela página.
- Queda do renderizador: recarrega sempre, sem contar (`main.cjs:162-165`). O log tem 3 quedas registradas, sem ligação com mods.
- Núcleo que não sobe: a janela abre com "O núcleo do Armes parou" (`app.js:63-81`), sem o motivo. O motivo existe no log e em `emit({reason})` (`core.cjs:136-147`), mas `main.cjs:325` não o repassa.
- Tolerantes a arquivo ruim: `config.json`, técnicas, especialistas, banco ilegível. Não tolerantes: `armes.config.yaml` e `workflows/*.yaml`, que ficam em `resources/` e não devem ser editáveis por mod.

Modo seguro sugerido (inferência), todo no processo principal: marca "abrindo" gravada antes de criar a janela e apagada quando a página avisa por IPC que montou; se a marca sobrou ou se houve 2 quedas seguidas, abrir sem mods e dizer isso na tela; argumento de linha de comando para abrir sem mods; limite de recargas. Por widget: contar erros vindos da ponte e desligar após repetição, oferecendo a versão anterior.

## 5. CSP e frame próprio

As duas políticas exatas estão nos achados. Se os widgets usarem um esquema próprio, `armes-mod://<id>/`:

- `main.cjs:39`: registrar o esquema com `standard` e `secure`, como `artefatos.PRIVILEGES`.
- `main.cjs:242`: `frame-src armes-artefato: armes-mod:`.
- `main.cjs:248-250`: negar permissões também a esse esquema.
- `main.cjs:318`: registrar o módulo ao lado de `artefatos.register`.
- Política do frame: a mesma do artefato, trocando a fonte de script e imagem por `armes-mod://<id>` (com o id, para um widget não carregar arquivo de outro), `connect-src 'none'` e `sandbox allow-scripts`, nunca `allow-same-origin`.
- Fontes (inferência): o iframe tem origem opaca, então as fontes do app precisam sair pelo próprio protocolo do widget com cabeçalho CORS, ou ir embutidas em `data:`.

Se widget for um artefato com lugar fixo, nada disso muda: `armes-artefato://global.<id>/` já funciona. O tratador só serve o `index.html` (`artefatos.cjs:65`), porque o núcleo embute CSS, JS e imagens no arquivo único.

Ponte sugerida (inferência): a página entrega um `MessageChannel` ao iframe depois do `load`; cada pedido leva versão, nome e argumentos; a página confere a lista de permissões daquele widget e responde com dados do `AppData`. O token nunca sai da página.
- Primeiras permissões: ler tema, projetos, estado e custos; ouvir mudanças; guardar dados próprios com limite; abrir uma tela; mostrar aviso; sugerir texto no campo sem enviar.
- Fora: enviar mensagem, responder permissão, chave, git, arquivos, rede.

## 6. Captura

- Como funciona: `captura.cjs` sobe um servidor local com token próprio e fila de 1. Aceita até 6 MB, de 320 a 2560 px, até 6 partes, espera até 15 s mais 700 ms. O endereço e o token vão ao núcleo por variável de ambiente (`main.cjs:322-323`).
- Quem chama: só o núcleo, por `capturaDoAmbiente` e `ferramentaCapturarTela` (`src/projects/imagens.ts:115-235`). A ferramenta grava um PNG em `capturas/` e devolve a imagem ao modelo.
- Serve para ver o widget recém-escrito? Sim, pelo modo `{html}` com o arquivo já empacotado. Falta: (a) oferecer a ferramenta no chat simples; (b) simular a ponte com dados de exemplo; (c) pedir claro e escuro; (d) devolver erros do console junto com a imagem; (e) aplicar a mesma CSP por `<meta>`, como `artefatos.cjs:91-94` já faz, porque a captura deixa passar https e o widget real não; (f) larguras de painel lateral, já que as padrão são 1440, 834 e 390.
- `webContents.capturePage` da janela real está listado como fase 2 e não foi feito (`docs/ARTEFATOS.md:111-114`). Mandaria dados da tela ao provedor.

## 7. Smart App Control

- Documentado: `README.md:186-188`, `DIVISAO-CONTAS.md:43`, `desktop/DISTRIBUICAO.md:57-61`.
- Medido: ligado; 56 bloqueios no log (lista nos achados). O instalador local tem 0,3 MB ao lado de um .7z de 131 MB, o que combina com a construção interrompida pelo bloqueio.
- Leitura para o plano: um executável gerado na máquina nasce sem assinatura e sem reputação. Aqui isso já barrou `pip.exe`, um `.node` e o próprio instalador, e às vezes não barrou. Um mod que dependa de compilar algo na máquina do usuário vai falhar para parte das pessoas sem explicação clara. Não desligar o Smart App Control como solução.

## 8. Desempenho

| Item | Valor | Origem |
|---|---|---|
| Núcleo até responder | mediana 1.359 ms, p90 1.919, máx. 3.603 (57 aberturas) | `.armes/electron.log` |
| Importar o núcleo | 338 a 379 ms | medido, Node puro, disco quente |
| Só o `typescript.js` | 182 a 185 ms e 32 MB | medido |
| Configuração, técnicas e especialistas | 66 a 82 ms somados | medido |
| Compilar os 36 scripts da tela | 27 ms | medido, uma vez |
| RAM com o app aberto | 328 MB em 5 processos | medido, uma leitura |

Ordem sugerida:
1. Criar a janela logo após o `spawn`, sem esperar `/api/health`. Mexe em `main.cjs:321-332`, `core.cjs:118-150`, `core-link.js:249-265` e `982-993`, `app.js:63-81`. Cuidado: tratar o estado `off` e testar a falha de subida.
2. Carregar o TypeScript no primeiro uso, com `createRequire`, para as funções continuarem síncronas (`src/mapa/index.ts:3`, `src/core/loop/escopo.ts:2`).
3. Pôr tempo de abertura no `perf.mjs`, com limite, para não regredir.
4. Refazer a linha de base: os relatórios são de antes da interface nova.

`perf.mjs` precisa rodar pelo PowerShell (`perf.mjs:6`), porque o Bash desativa a GPU.

## 9. Peças reaproveitáveis

| Peça | Onde | O que falta |
|---|---|---|
| Protocolo isolado: `register`, `parseHost`, `injetarPonte`, `buscar` | `desktop/src/artefatos.cjs:26-73` | ponte de dados além da altura |
| Montagem do iframe: `ArtefatoEmbed.mount`, `panel`, `modal`, `cardHtml` | `artefato-embed.js:81-118, 171, 224, 244` | lugares fixos fora da aba; responder pedidos |
| Troca ao vivo por versão | `artefato-embed.js:61-68, 238-239` | nada |
| Armazenamento: `empacotar`, `validarCaminho`, `Artefatos.registrarBloco`, `restaurar` | `src/projects/artefatos.ts:118, 200, 419-519` | dizer lugar e permissões; ligar ao chat simples |
| Bibliotecas embutidas `armes:lib/` | `src/projects/artefatos-libs.ts:114-121` | tokens do app e `shared/motion.js` |
| Registro com manifesto: `registrarTipo`, `reload`, `criarTecnica` | `src/tecnicas/registry.ts:115, 452, 517` | recusa `.js`; id do usuário não vence o embutido; sem versões antigas |
| Proposta e aprovação: `PropostaStore`, `toolsProposta`, `propor` | `src/projects/propostas.ts:44`; `bancada-config.ts:227-310` | tipo widget; ligar ao chat simples |
| Especialistas: `carregarEspecialistas` | `src/conversa/especialistas.ts:133` | ferramenta e tela para criar e editar |
| Captura: `iniciar`, `ferramentaCapturarTela` | `captura.cjs`; `imagens.ts:176-235` | itens da seção 6 |
| Gravação atômica e quarentena: `writeAtomic`, `quarantine`, `SettingsFile` | `draft.cjs:23-57`; `src/ajustes/config.ts:166-184` | usar em `tela.json` e no prompt do principal |
| Proteção de IPC: `fromApp`, `guard` | `main.cjs:290-292` | nada |
| Barramento da tela: `AppData.on/emit` | `app-data.js:6-8` | só expor pela ponte o que for permitido |
| Montagem protegida: `safeMount`, `missing` | `app.js:22-28` | usar em cada lugar de widget |
| Bancada de teste no navegador | `scripts/demo-navegador.ts`; `desktop/tools/smoke.mjs` | caso de teste de isolamento para widgets |

## 10. Riscos se o mod rodasse dentro da página

O token está em `window.armesDesktop.coreToken` (`preload.cjs:40`) e não há como dar a página a um script sem dar o token. Com ele:
- gastar: `POST /api/projects/:id/messages` (`server.ts:463-470`);
- liberar tudo: `PATCH` com `permissionMode: autonomous`, aplicado na hora às sessões vivas (`manager.ts:1281-1286`);
- aprovar por conta própria: `POST .../decision` (`server.ts:471-474`);
- confiar em pasta e excluir projeto (`server.ts:436-440, 578-581`);
- mudar modelos, ferramentas e skills (`server.ts:657-717`);
- trocar ou apagar a chave e instalar atualização (`preload.cjs:46-85`, `main.cjs:293-295`).

A chave não volta para a página, e `/api/config/key` recusa pedido com Origin (`server.ts:276-279`). A saída de dados continua possível por imagem https ou `window.open`. Regra para o plano: nenhum JavaScript de mod na página, nem escrito pela própria IA. CSS livre também não: `url(https:)` vaza dados. Tema deve ser lista de tokens com valores validados.

## 11. Encaixe sugerido e tamanho relativo (inferência)

| Passo | Arquivos principais | Tamanho |
|---|---|---|
| 0. Tirar os tokens do ambiente do shell | `src/agent/permissions.ts:92` e teste | pequeno |
| 1. Skills: usuário vence e chat simples lê as das Configurações | `manager.ts:1675`, `projeto.ts:92-109` | pequeno |
| 2. Prompt do principal em arquivo, com volta ao original | `conversa.ts:268-274, 589-601`, `projeto.ts` | pequeno |
| 3. Janela antes do núcleo e TypeScript sob demanda | seção 8 | pequeno a médio |
| 4. Artefato, captura e propostas no chat simples | `conversa.ts:428-429`, `projeto.ts`, `manager.ts:1651-1725` | médio |
| 5. Ponte com permissões e lugares na tela | `artefatos.cjs`, `artefato-embed.js`, `app.js`, `chat-view.js` | o maior |
| 6. Arrumação da tela por dados (`tela.json`) e tema por tokens | `app.js:43-57, 119, 447`, `settings-view.js`, `src/ajustes` | médio |
| 7. Modo seguro e desligamento por falha | `main.cjs:162-166`, `preload.cjs`, `app.js` | pequeno a médio |

Os passos 0 a 3 não dependem dos outros e já melhoram o app. O 7 deve sair junto com o 5. Antes do 5, fazer o teste de processo separado do iframe (pergunta aberta): ele decide se um widget travado pode congelar a tela.

Limites que a casca impõe à IA: ela pode criar e testar um widget; precisa de aprovação para instalar, ganhar permissão nova ou mudar prompt, especialista e skill; nunca toca em `resources/`, processo principal, preload, token, chave, modo de permissão nem nas próprias aprovações.
