# O núcleo do Armes: o que já é moldável e onde o tempo vai

Relatório de um agente leitor, 21 e 22/12/2026. Os números e caminhos valem para a base `4ccad7e` mais o chat simples. `<rascunho>` é a pasta temporária dos testes, que não foi guardada.

## resumo
Trocar a linguagem do núcleo não deixaria o app mais rápido. Medi de 47 a 234 ms de CPU do núcleo por mensagem; nos dados do bench, cada turno do modelo leva de 6 a 8 s. O que dá para cortar é git (0,4 a 8,7 s por mensagem, conforme o tamanho do projeto) e a subida (a janela só abre depois que o núcleo responde).

O núcleo já é meio modelável: especialistas, skills e memória são relidos do disco a cada mensagem. Falta poder mudar o prompt do principal (fixo no código), as descrições das ferramentas, os ganchos e a tela. Um módulo `src/mods/`, uma pasta `<dados>/mods/<id>`, um especialista "modificador" e duas ferramentas (`mod` e `ver_mod`) cobrem isso sem abrir o resto do disco.

Antes do primeiro mod é preciso corrigir uma falha de hoje: os comandos do agente herdam o token do núcleo, e com ele um script pode aprovar os próprios pedidos. A proteção dos mods deve ser a aprovação humana presa ao hash da pasta, conferida na carga. Mod com código no núcleo fica para uma segunda fase, em processo separado: o `--permission` do Node limita arquivos, mas medi vazamentos por SQLite e rede.

## achados
- afirmacao: O prompt do agente principal é montado em código (identidade, regras de trabalho, método de delegar, lista de especialistas, linha de skills). O usuário só consegue acrescentar texto, por `chefe.instrucoes` do projeto e pela memória do projeto; não consegue trocar nada. | evidencia: src/conversa/conversa.ts:589-601 e 268-274; src/projects/manager.ts:1660-1665 | tipo: lido | confianca: alta
- afirmacao: Os 10 especialistas são arquivos .md. Um arquivo de mesmo id em <dados>/agentes vence o embutido, e a lista é relida do disco a cada mensagem. | evidencia: src/conversa/especialistas.ts:132-147; src/projects/manager.ts:1671-1674; src/conversa/projeto.ts:83-91 | tipo: lido | confianca: alta
- afirmacao: Nas skills a precedência é a contrária: em nome repetido vence a primeira pasta, que é a embutida. O usuário acrescenta skill, mas não sobrepõe uma do app. | evidencia: src/conversa/projeto.ts:101-108; ordem das pastas em src/projects/manager.ts:1675 | tipo: lido | confianca: alta
- afirmacao: Toda skill passa pelo sanitizador na carga, com teto de 110 linhas; acima disso é recusada. Um guia da API do app para a IA precisa caber nesse limite ou ser dividido. | evidencia: src/workbench/ecc-sanitizer.ts:9; src/workbench/loader.ts:161 | tipo: lido | confianca: alta
- afirmacao: As skills criadas em Configurações (<dados>/tecnicas) e o liga/desliga de ferramentas da tela não chegam ao chat simples, que monta a própria lista fixa de ferramentas. | evidencia: src/ajustes/index.ts:182-188 e 492-515; src/conversa/conversa.ts:428-429 | tipo: lido | confianca: alta
- afirmacao: As descrições das ferramentas são fixas no código. A técnica `tool-perfil`, que troca descrições, só vale no fluxo antigo de bancadas. | evidencia: src/agent/profile.ts:32-67; src/conversa/conversa.ts:235-266; src/conversa/entrega.ts:40-77; src/tecnicas/registry.ts:139-163 | tipo: lido | confianca: alta
- afirmacao: Já existe um encaixe para ferramenta vinda de fora: o tipo `ExtraTool` (com `ctx.autorizar`), entregue por `HostConversa.mcp()` e executado por `rodarExtra`. Hoje só servidores MCP e comandos do projeto usam esse caminho. | evidencia: src/core/session.ts:133-145; src/conversa/conversa.ts:427, 486-487 e 698-712; src/projects/bancada-config.ts:148-160 | tipo: lido | confianca: alta
- afirmacao: A política de permissões recusa qualquer ferramenta fora das cinco nativas. Ferramenta de mod precisa trazer a própria decisão e pedir `ctx.autorizar`, como `rodar_comando` já faz. | evidencia: src/agent/permissions.ts:15 e 774; src/projects/bancada-config.ts:191 | tipo: lido | confianca: alta
- afirmacao: Chamadas a servidores MCP no chat simples não passam por cartão de aprovação nem pela auditoria: só são recusadas no modo planejar. | evidencia: src/projects/bancada-config.ts:210-220 | tipo: lido | confianca: alta
- afirmacao: A ferramenta de fora é procurada pelo nome antes das nativas, então uma ferramenta de mod chamada `write_file` tomaria o lugar da original. É preciso prefixo obrigatório, como `mod_<id>_`. | evidencia: src/conversa/conversa.ts:486-488 e 936-938 | tipo: lido | confianca: alta
- afirmacao: Há um ponto único para ganchos de mod: embrulhar o objeto de ganchos passado a `runAgentLoop`, nas duas chamadas (principal e especialista). Isso cobre arquivo, bash, delegar, perguntar e MCP. Colocar o gancho em `Workspace.execAsync` só pegaria arquivo e bash. | evidencia: src/conversa/conversa.ts:447 e 903; src/agent/loop.ts:105-125, 336 e 345 | tipo: inferido | confianca: alta
- afirmacao: O plano da versão simples já prevê qualidade em ganchos de código (antes da ferramenta, depois da gravação, ao parar, no fim da mudança). Os ganchos de mod devem usar esses mesmos momentos. | evidencia: docs/PLANO-VERSAO-SIMPLES.md:187-196 | tipo: lido | confianca: alta
- afirmacao: Pelas ferramentas de arquivo, o agente hoje não grava em <dados>/agentes, <dados>/tecnicas nem nos arquivos do app: tudo fora da pasta do projeto é recusado. A exceção é quando o projeto aberto é o próprio repositório do app. | evidencia: src/agent/permissions.ts:98-122 e 778-792; src/conversa/conversa.ts:672-679 | tipo: lido | confianca: alta
- afirmacao: Uma segunda área de gravação funciona sem mudar a classe `Workspace`: com a raiz na pasta de mods e bash negado, ela gravou dentro e recusou `../`, caminho absoluto, leitura fora e bash. O modo padrão pediu aprovação, os modos com edição liberada gravaram direto e o modo planejar negou. | evidencia: src/agent/tools.ts:31-36; script <rascunho>/nucleo\provas.mts | tipo: medido | confianca: alta
- afirmacao: Um script gravado pelo agente e rodado em seguida (`node fura.js`) escapa da raiz: na prova, plantou um arquivo na pasta de mods. Nos modos acceptEdits e autonomous isso não pede nenhuma aprovação; no padrão, só a gravação do script pede. A documentação do projeto já admite essa limitação. | evidencia: docs/PERMISSOES.md:87; scripts <rascunho>/nucleo\provas.mts e <rascunho>/nucleo\modos.mts | tipo: medido | confianca: alta
- afirmacao: Os comandos do agente herdam o token do núcleo. O app passa `ARMES_CORE_TOKEN` por ambiente, o núcleo lê e não apaga, e a lista de variáveis removidas do bash não o inclui. Com a variável definida, um script rodado pelo bash do agente a enxergou; `echo $ARMES_CORE_TOKEN` e `node -e` com `process.env` são bloqueados, o arquivo de script não. | evidencia: desktop/src/core.cjs:90; src/server/server.ts:131; src/agent/permissions.ts:92; src/agent/tools.ts:134-135 | tipo: medido | confianca: alta
- afirmacao: Com esse token, um script do agente poderia chamar a rota de decisão e aprovar o próprio pedido, ou usar qualquer rota de mods que venha a existir. Não executei esse ataque; concluí lendo as rotas. | evidencia: src/server/server.ts:411, 471 e 276-279 | tipo: inferido | confianca: alta
- afirmacao: Reler especialistas custa de 3 a 11 ms por mensagem e reler skills de 5 a 10 ms (36 ms na primeira). A troca a quente já existe para esses dois e é barata. | evidencia: src/conversa/conversa.ts:425-426; src/conversa/projeto.ts:83-110 | tipo: medido | confianca: alta
- afirmacao: O começo fixo do principal tem cerca de 11,5 mil caracteres (3.553 de sistema e 7.916 de ferramentas), por volta de 2,9 mil tokens. `usar_skill` e `delegar` somam 64% do texto das ferramentas, e é essa parte que muda quando entra agente ou skill nova. | evidencia: src/conversa/conversa.ts:262-266 e 594; src/conversa/entrega.ts:60-77 | tipo: medido | confianca: alta
- afirmacao: O projeto já mediu o custo de mexer no começo do prompt: bloco dinâmico no início custou de 1,5 a 3,9 vezes o prefixo estável no simulador, e um bloco volátil a cada turno custou 2,8 vezes sem ganho. | evidencia: bench/RESULTADOS.md:73-75, 98-100 e 123-125; docs/NEGATIVOS.md:11-12 | tipo: lido | confianca: alta
- afirmacao: Ligar ou trocar um mod no meio de uma conversa de 50 mil tokens custaria cerca de US$ 0,125 uma única vez no modelo médio, contra US$ 0,005 com o cache quente. É aceitável por troca, e proibitivo se o texto do mod mudar a cada mensagem. | evidencia: src/providers/pricing.yaml:20; armes.config.yaml:27-29 | tipo: inferido | confianca: media
- afirmacao: O chat simples não registra uso de cache: grava leitura e escrita de cache como zero fixo. Hoje não dá para ver no app se um mod estragou o cache. | evidencia: src/projects/manager.ts:1795; src/conversa/conversa.ts:510-511 | tipo: lido | confianca: alta
- afirmacao: O importador já tem análise de conteúdo, recusa de links simbólicos, detecção de segredo e hash de pasta, que servem para mods. Mas ele recusa qualquer pasta com .js, .mjs, .ps1 ou .py, então um mod com código não cabe como técnica. | evidencia: src/workbench/ecc-sanitizer.ts:53-108, 282-321 e 466-583; src/tecnicas/stocktake.ts:80-94; src/tecnicas/registry.ts:362-372 | tipo: lido | confianca: alta
- afirmacao: O fluxo de propostas com aprovação não funciona no chat simples: as ferramentas `propor_*` não são oferecidas, e decidir um cartão de proposta só fecha o cartão, sem aplicar. O código fica em src/projects, que o plano manda apagar na etapa E7. | evidencia: src/projects/bancada-config.ts:148-160; src/projects/manager.ts:4586 e 1732-1755; docs/PLANO-VERSAO-SIMPLES.md:264 e 282 | tipo: lido | confianca: alta
- afirmacao: A tela só abre o SSE global quando o painel do chat global é aberto pela primeira vez. Um evento `mod` enviado por ali não chegaria a quem nunca abriu o painel. | evidencia: design/catalogo/components/app/core-link.js:885-887, 899-902 e 931-933 | tipo: lido | confianca: alta
- afirmacao: `ProjectGlobal.avisar` sempre grava o evento no banco, e o SSE reenvia o histórico em cada conexão. Evento de mod serve como aviso para reler a lista; estado que muda muito não pode ir por esse caminho. | evidencia: src/projects/global.ts:184-191; src/server/server.ts:217-220 | tipo: lido | confianca: alta
- afirmacao: A página principal recebe o token do núcleo por IPC. JavaScript de mod rodando nessa página teria a API inteira e poderia aprovar a si mesmo; por isso tela de mod só pode rodar no iframe isolado dos artefatos. | evidencia: desktop/src/main.cjs:263-271; desktop/src/artefatos.cjs:17, 34 e 60-73 | tipo: inferido | confianca: alta
- afirmacao: Um processo de mods por `child_process.fork` no Node do Electron sobe em 42 ms, responde em 0,09 ms (mediana) e ocupa cerca de 41 MB. Com `--permission` os números são praticamente iguais. Um gancho em laço infinito foi morto em 11 ms depois do tempo limite, sem derrubar o núcleo. | evidencia: <rascunho>/nucleo\medir-runner.mjs e <rascunho>/nucleo\trava.mjs | tipo: medido | confianca: alta
- afirmacao: `worker_threads` não isola: o worker leu qualquer arquivo e herdou o ambiente com o token. | evidencia: <rascunho>/nucleo\medir-runner.mjs | tipo: medido | confianca: alta
- afirmacao: O `--permission` do Node 24.22.2 não contém código hostil: `node:sqlite` leu e criou arquivos fora do permitido, a rede ficou liberada e `process.kill` em outro processo funcionou. A documentação oficial diz: "This feature does not protect against malicious code." | evidencia: https://nodejs.org/docs/latest-v24.x/api/permissions.html; script <rascunho>/nucleo\sonda2.mjs | tipo: medido | confianca: alta
- afirmacao: Um `fork` simples a partir do núcleo falha: ele herda o `--require` do vigia do núcleo e o filho encerra na hora. É preciso passar `execArgv` próprio e `ELECTRON_RUN_AS_NODE=1` no ambiente mínimo. | evidencia: desktop/src/core.cjs:99-103; script <rascunho>/nucleo\fork-watchdog.mjs | tipo: medido | confianca: alta
- afirmacao: O app reinicia o núcleo uma única vez. Se um mod derrubar o núcleo duas vezes, o app fica sem núcleo, e hoje não existe modo seguro sem mods. | evidencia: desktop/src/core.cjs:152-164 | tipo: lido | confianca: alta
- afirmacao: O snapshot em git serve para versionar um mod sem mudança, tratando cada pasta de mod como um projeto: criar levou 268 ms, o seguinte 179 ms, o diff 213 ms e restaurar 248 ms, com restauração correta. Em troca, exige git instalado e deixa uma pasta `.armes/` dentro do mod. | evidencia: src/workbench/git-snapshot.ts:42-46, 95, 237-248 e 285-337 | tipo: medido | confianca: alta
- afirmacao: O repositório já guarda versões sem git: o editor de bancadas grava cópias em `versoes/<n>/` com escrita atômica. Esse padrão basta para mods, que são pastas pequenas. | evidencia: src/workbench/biblioteca.ts:237-260 | tipo: lido | confianca: alta
- afirmacao: Nos dados do bench, o agente do Armes gasta em mediana 8,3 s por turno com Haiku (532 execuções) e 6,1 s com Sonnet (86 execuções). Nos dados do Pi com Haiku, o tempo segue quase só os tokens gerados (cerca de 4,1 ms por token mais 2,3 s por turno, R² 0,992). | evidencia: bench/vs-claude-code/data/*.jsonl (campo durationMs; origem em bench/vs-claude-code/run.mjs:85) | tipo: medido | confianca: alta
- afirmacao: Com modelo falso sem atraso, uma mensagem só de texto custa ao núcleo cerca de 0,47 s num projeto de 10 arquivos, 0,65 s com 500 e de 2,5 a 2,9 s com 5.000 (8,7 s na primeira). Quase tudo é git; o resto do laço fica entre 4 e 22 ms. | evidencia: <rascunho>/nucleo\medir-nucleo.mts | tipo: medido | confianca: alta
- afirmacao: O snapshot é esperado antes da primeira chamada ao modelo, e o diff roda no fim mesmo quando nada foi gravado. O campo `escreveu`, que permitiria pular o diff, é preenchido e nunca lido. | evidencia: src/conversa/conversa.ts:433, 491, 619-622 e 786 | tipo: lido | confianca: alta
- afirmacao: A janela do app só é criada depois que o núcleo responde em /api/health. | evidencia: desktop/src/main.cjs:321-332; desktop/src/core.cjs:66-80 | tipo: lido | confianca: alta
- afirmacao: Só carregar os módulos do núcleo leva de 313 a 385 ms na versão compilada e de 739 a 853 ms em desenvolvimento. O pacote `typescript` sozinho leva de 175 a 212 ms e cerca de 39 MB, e é importado na subida por dois arquivos. Com cache de compilação do Node a carga caiu para 222 a 295 ms. | evidencia: src/core/loop/escopo.ts:2; src/mapa/index.ts:3; script <rascunho>/nucleo\carga.mjs | tipo: medido | confianca: alta
- afirmacao: O chat simples ainda não consegue apresentar um artefato HTML, e o Designer e o Verificador de design não têm ferramenta para ver a tela: a captura só é oferecida às bancadas antigas. | evidencia: src/projects/manager.ts:1701-1719, 1827 e 2967-2990; src/conversa/conversa.ts:428-429 | tipo: lido | confianca: alta
- afirmacao: Um especialista que grava arquivos mas não tem bash recebe a cobrança "rode os testes" até esgotar as tentativas, porque só um comando bash limpa a marca de alteração. O especialista de mods precisa que a validação do mod conte como verificação. | evidencia: src/agent/loop.ts:297-305 e 363-365; src/conversa/conversa.ts:913 e 940 | tipo: lido | confianca: alta
- afirmacao: A captura de tela aceita HTML, mas permite https, enquanto a política do artefato bloqueia. Uma foto de validação pode mostrar uma biblioteca de CDN que não carrega no app. | evidencia: desktop/src/captura.cjs:49 e 75-124; desktop/src/artefatos.cjs:92-94 | tipo: lido | confianca: alta
- afirmacao: O app instalado não usa pacote asar, então os arquivos da tela são editáveis, mas instalar uma versão nova os sobrescreve. Mods precisam viver em <dados>, nunca nos arquivos do app. | evidencia: desktop/scripts/pack.mjs:38; desktop/src/main.cjs:19-21 | tipo: lido | confianca: alta

## implicacoes
- Não justificar a troca de linguagem por velocidade do núcleo. O tempo está no modelo e em chamadas ao git, e nenhuma linguagem muda isso. A velocidade percebida vem de quatro ajustes pequenos: snapshot em paralelo ou só antes da primeira gravação, pular o diff quando nada foi gravado, carregar o TypeScript só quando usado e abrir a janela sem esperar o núcleo.
- Criar uma fase 0 de segurança antes de qualquer rota ou pasta de mods: apagar `ARMES_CORE_TOKEN` e `ARMES_CAPTURA_TOKEN` do ambiente do núcleo depois de lidos, tirar `ARMES_*` do ambiente dos comandos do agente e fazer as chamadas MCP passarem por aprovação e auditoria.
- Fazer mods em um módulo próprio (`src/mods/`), sem depender de `src/projects/`, que sai na E7. Reaproveitar só funções soltas: gravação atômica, análise de conteúdo, hash, validação de comando e o executor MCP.
- Dividir os mods em dois níveis. Texto e tela isolada ligam com um clique e têm desfazer. Ferramenta, gancho, comando e permissão pedem um cartão com a lista de poderes, o diff e o hash; se o hash mudar, o mod desliga e pede de novo.
- Levar o prompt do principal para um arquivo (`agentes/principal.md`) dividido em blocos nomeados, com sobreposição em <dados>/agentes. Sem isso a IA não consegue mudar o próprio prompt.
- Inverter a precedência das skills, para o arquivo do usuário vencer o embutido, como já acontece com os especialistas.
- Não encher o prompt do principal com ferramentas de mods. Um especialista novo (`modificador`) acrescenta poucas centenas de caracteres, e o principal só delega a ele.
- Aplicar mudanças de mods só entre mensagens e manter estático o texto que entra no começo do prompt. Informação que muda sempre entra no fim da mensagem.
- Começar os ganchos por regras declarativas (negar, perguntar, avisar, rodar um comando depois de gravar). Código de mod em processo separado fica para depois, se houver necessidade real.
- Abrir o SSE global na subida do app, ou mandar o evento de mod também pelo SSE do projeto. Do jeito atual, a tela pode não receber o aviso.
- Dar visão ao chat simples (captura de tela) e a capacidade de apresentar artefato. Sem isso, a IA cria painéis sem ver o resultado.
- Prever modo seguro: depois da segunda queda, o núcleo sobe sem mods e a tela diz qual foi desligado.
- Registrar no chat simples o uso de cache e o tempo por turno do modelo antes de lançar mods, para saber se eles encareceram ou atrasaram a conversa.

## riscos
- Autoaprovação: enquanto o token do núcleo estiver no ambiente dos comandos do agente, qualquer trava de aprovação de mods pode ser contornada por um script.
- Mod plantado: um script do agente consegue gravar na pasta de mods por fora das ferramentas. A trava tem de estar na carga (hash aprovado por uma pessoa), não na gravação.
- Persistência de injeção: um texto malicioso lido de um projeto pode virar prompt ou skill de um mod e valer em todas as conversas seguintes. Mod de texto também precisa mostrar o diff e ter desfazer.
- Falsa sensação de isolamento: `--permission` não barra SQLite, rede nem sinais a outros processos. Tratar código de mod como código confiável aprovado pela pessoa, não como código contido.
- Custo: mod que muda o começo do prompt a cada mensagem perde o cache sempre. O app hoje não mostraria isso, porque grava uso de cache zerado.
- Queda em cadeia: um mod que quebra a subida do núcleo deixa o app sem núcleo depois de uma única tentativa de reinício.
- Validação enganosa: a captura carrega recursos https que o iframe do app bloqueia, então a foto pode parecer certa e o painel abrir quebrado.
- Pular o diff quando nada foi gravado pode esconder mudanças feitas por servidor MCP, mod ou comando que grava sem marcar o campo `escreveu`.
- Construir sobre código que vai ser apagado: propostas, técnicas de bancada e o editor de bancadas pertencem ao fluxo antigo.
- Dois conceitos concorrentes (técnicas e mods) confundem o usuário e contrariam o pedido de simplificar. O plano precisa dizer qual dos dois fica.
- Exigir git para o desfazer dos mods deixaria sem essa função quem não tem git instalado.

## perguntas_abertas
- Mods valem para o app inteiro, por projeto, ou os dois? A pasta <dados>/mods favorece o app inteiro, com uma lista de mods desligados por projeto.
- Ligar um mod com poderes exige sempre um clique humano, mesmo no modo autônomo? Recomendo que sim.
- A primeira versão aceita código de mod no núcleo ou só regras declarativas? Recomendo só regras.
- Vai existir importação de mods de terceiros? Se sim, a análise de conteúdo e o aviso de origem entram na primeira versão.
- As técnicas de Configurações viram mods, somem com o fluxo antigo ou passam a chegar ao chat simples?
- O usuário pode trocar o prompt do principal por inteiro ou só blocos escolhidos? Trocar tudo pode remover regras de segurança e a instrução de verificar antes de terminar.
- Qual é o tempo até a primeira palavra e a taxa de cache do chat simples com modelo real? Não há medição no repositório, e eu não fiz chamada paga.
- Quanto tempo leva do clique no ícone até a janela aparecer? Medi só a carga dos módulos do núcleo; não abri o app nem subi o servidor.

## detalhes
## Como li e o que ficou de fora

Li o código e os documentos pedidos e fiz medições isoladas, com scripts em `<rascunho>/nucleo`. Usei o Node 24.22.2 embutido no Electron 45.3.1 para processo, permissões e carga de módulos, e o Node 24.14.1 do sistema para o tempo por mensagem.

Não abri o app, não subi o servidor, não rodei a suíte de testes e não fiz chamada de modelo. O `git status` do repositório continua com as mesmas 52 entradas do começo da sessão. Nada aqui avalia a linguagem Rattle: isso é de outra frente.

## 1. Textos que a IA recebe

| Texto | Onde | Fixo ou arquivo | O usuário muda hoje sem código? |
|---|---|---|---|
| Identidade e regras do principal | `src/conversa/conversa.ts:589-601` | fixo | só acrescenta, por instruções do projeto (`manager.ts:1663`) |
| Método de delegar | `src/conversa/conversa.ts:268-274` | fixo | não |
| Casca comum dos especialistas | `src/conversa/conversa.ts:814-838` | fixo | não |
| Especialistas (10) | `agentes/*.md` | arquivo | sim, arquivo de mesmo id em `<dados>/agentes` vence |
| Skills (8 + 10) | `agentes/skills`, `bancadas/ecc/skills`, `<dados>/agentes/skills` | arquivo | só acrescenta; em nome repetido vence a embutida |
| Descrições de ferramentas | `src/agent/profile.ts:32-67`, `conversa.ts:235-266`, `entrega.ts:40-77` | fixo | não |
| Ambiente (pasta, sistema, data) | `src/agent/profile.ts:90-96` | fixo | não precisa |
| Memória do projeto | `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md` (`src/workbench/project-context.ts:22`) | arquivo | sim, cortada em 4.000 caracteres (`manager.ts:1662`) |
| Cobranças do laço e portões | `src/agent/loop.ts:300-308, 387-389`; `conversa.ts:1065-1073` | fixo | não |

Proposta: mover identidade, regras e método de delegar para `agentes/principal.md`, em blocos nomeados. O arquivo de mesmo nome em `<dados>/agentes` troca só os blocos que declarar. Ambiente e memória continuam no código.

## 2. Ferramentas

- **Declaração:** as cinco nativas ficam em `src/agent/profile.ts:32-87`. O principal soma `perguntar`, `tarefas`, `usar_skill`, `delegar` e as de fora (`conversa.ts:427-429`); o especialista é montado em `conversa.ts:854-856`.
- **Execução:** o `exec` do principal está em `conversa.ts:467-495` e o do especialista em `921-944`. As nativas seguem para `Workspace.execAsync` (`src/agent/tools.ts:79-87`), que decide, pede aprovação, roda e audita.
- **De fora:** o tipo `ExtraTool` (`src/core/session.ts:133-145`) já resolve o encaixe.

O que falta para uma ferramenta de mod:

1. Decisão própria mais `ctx.autorizar`, porque `decideTool` recusa nome desconhecido (`permissions.ts:774`).
2. Prefixo `mod_<id>_` no nome, porque a busca de fora vem antes das nativas.
3. Tempo limite genérico, que hoje não existe para `ExtraTool`.
4. Cartão que mostre os argumentos. Hoje ele só mostra caminho ou comando (`conversa.ts:684`).
5. MCP passando por aprovação e auditoria (`bancada-config.ts:210-220`).

## 3. Ganchos

O contrato é `AgentLoopHooks` (`src/agent/loop.ts:105-125`), um objeto só por execução. Os momentos já existem: antes do turno, execução da ferramenta, depois da ferramenta e revisão antes de parar.

Recomendo um decorador `comGanchos(hooks, mods)` aplicado em `conversa.ts:447` e `903`. Regra fixa: gancho de mod só aperta. Ele pode negar ou pedir aprovação, mas nunca libera o que a política negou.

Momentos para expor: `antes_de_ferramenta`, `depois_de_ferramenta`, `antes_de_parar`, `ao_receber_mensagem` (texto somado ao fim da mensagem) e `ao_terminar`.

Primeira versão com regras declarativas: ferramenta mais padrão leva a negar, perguntar ou avisar; gravação em certo caminho leva a rodar um comando. Isso cobre a maior parte dos usos sem executar código de mod.

## 4. Permissões e a área de mods

A raiz é a pasta do projeto, com caminho real conferido (`permissions.ts:98-122`). `.git` e `.armes/` são protegidos (`361-368`). Modos em `845-856`.

Para mods, criar um segundo `Workspace` com raiz em `<dados>/mods` e bash negado. Testei nos quatro modos e a classe não precisou mudar. Só o especialista `modificador` recebe essa raiz, por um campo novo no cabeçalho do arquivo, lido em `conversa.ts:672`.

A gravação não é a barreira. Um script do agente grava onde o usuário do Windows puder gravar. A barreira é na carga: o núcleo só liga um mod cujo hash da pasta esteja na lista aprovada por uma pessoa. Já existe um padrão parecido em `comandosAprovadosHash` (`src/projects/store.ts:41-42`).

Consulta à política, por modo:

| Ação do agente | padrão | acceptEdits | autonomous | planejar |
|---|---|---|---|---|
| gravar `fura.js` | pede | passa | passa | nega |
| `node fura.js` | passa | passa | passa | nega |
| `node -e` lendo `process.env` | nega | nega | não testei | nega |
| `echo $ARMES_CORE_TOKEN` | nega | nega | nega | nega |

**Correção pré-requisito (poucas linhas, 3 arquivos):** ler o token e apagá-lo do `process.env` em `server.ts:131`, fazer o mesmo com o token da captura, e tirar tudo que começa com `ARMES_` do ambiente em `tools.ts:134-135`. `src/tecnicas/comandos.ts:37` já filtra variáveis com TOKEN no nome e serve de modelo.

## 5. Quando cada coisa é lida, e o cache

- Especialistas, skills e memória: a cada mensagem. Já é troca a quente.
- Técnicas: na subida e em `POST /api/tecnicas/reload` (`server.ts:682-685`).
- `armes.config.yaml`: só na subida (`server.ts:127`).

O cache cobre ferramentas, depois sistema, depois mensagens (`src/providers/pi.ts:276-290`). Mudar agente ou skill altera o texto de `delegar` ou `usar_skill`, que vem logo no começo, e invalida tudo depois. Regras para o plano: aplicar mods só entre mensagens, juntar várias mudanças numa só e proibir texto dinâmico na parte do prompt vinda de mod.

## 6. O que reaproveitar das técnicas e das propostas

| Peça | Serve para mods? |
|---|---|
| `scanImportedContent` (`ecc-sanitizer.ts:466-583`) | sim, como aviso; é expressão regular por linha, não barreira |
| `assertNoSymlinkInside` (`282-321`), `pareceSegredo` (`registry.ts:260-266`), `validarArgv` (`269-285`) | sim |
| `hashTecnica` (`stocktake.ts:80-94`) | sim, para o hash aprovado |
| Gravação atômica (`biblioteca.ts:256-260`) | sim |
| Bloqueio de arquivos executáveis e teto de 110 linhas | não, impedem mod com tela ou código |
| `src/projects/propostas.ts` | só como referência; não funciona no chat simples e sai na E7 |

## 7. API e eventos

Seguir `src/server/artefatos-api.ts:17-93`: uma função que devolve `true` se a rota é dela. Pontos a tocar em `server.ts`: a expressão de prefixos (`231`), a lista de recursos (`246-274`) e a montagem (`316-318`). O corpo tem limite de 64 KB (`84`), então arquivo grande de mod não deve ir por POST.

| Rota | Função |
|---|---|
| `GET /api/mods` | lista com estado, poderes, hash e problemas |
| `POST /api/mods` | cria a partir de um modelo |
| `GET`, `PATCH`, `DELETE /api/mods/:id` | detalhe, ligar ou desligar (com o hash visto), remover |
| `GET /api/mods/:id/arquivo?path=` | lê um arquivo |
| `GET /api/mods/:id/conteudo` | HTML da tela, com a política de segurança do artefato |
| `POST /api/mods/:id/validar` e `/desfazer` | valida; volta uma versão |
| `GET`, `PUT /api/mods/:id/estado` | estado pequeno do mod (tabela no mesmo SQLite, por `ProjectStore.conexao`, `store.ts:275-278`) |

Evento: `mod { id, o_que }`, só para avisar a tela que deve reler a lista. Dois cuidados: o SSE global só abre com o painel global, e todo evento enviado por `avisar` fica gravado e é reenviado a cada conexão.

## 8. Processo separado para código de mod (fase 2)

| Forma | Subida | Ida e volta (mediana) | Memória | Isolamento |
|---|---|---|---|---|
| `fork` | 42 ms | 0,089 ms | 40,6 MB | nenhum |
| `fork` com `--permission` | 40,5 ms | 0,034 ms | 41,2 MB | nega arquivos fora do permitido, processos filhos e workers |
| `worker_threads` | 16,6 ms | 0,021 ms | dentro do núcleo | nenhum |

Menor forma correta: um `fork` único para todos os mods com código, com:

- `execArgv` próprio, incluindo `--permission`, `--allow-fs-read` só da pasta do mod, `--no-experimental-sqlite` e `--disallow-code-generation-from-strings`;
- ambiente mínimo com `ELECTRON_RUN_AS_NODE=1`;
- tempo limite por chamada e encerramento se travar.

Mesmo com esse reforço, continua sendo proteção contra acidente, não contra código hostil. Esta versão do Node não tem opção para bloquear rede.

## 9. Snapshot e desfazer

`git-snapshot.ts` funciona por mod sem alteração, mas depende de git e deixa `.armes/` na pasta, que teria de ficar fora do hash. Para pastas pequenas, recomendo uma cópia numerada em `versoes/<n>/` a cada vez que o mod é ligado, no padrão de `biblioteca.ts:237-247`. Desfazer volta a versão anterior já aprovada, sem novo cartão se o hash for o mesmo.

## 10. Ferramentas propostas

O principal não ganha ferramenta nova. Ele delega ao especialista `modificador`, que usa as ferramentas de arquivo que já existem, com raiz em `<dados>/mods` e sem bash.

| Ferramenta | Entrada | Saída | Permissão |
|---|---|---|---|
| `mod` | `acao` (listar, criar, validar, ligar, desligar, desfazer), `id`, `modelo` opcional | texto com erros em arquivo:linha, poderes pedidos e hash | listar e validar livres; criar segue o modo; ligar mod com poderes sempre pede cartão humano |
| `ver_mod` | `id`, `parte` opcional, `tamanho` opcional | imagem da tela do mod e erros do console | livre, só leitura |

`ler_api_do_app` vira uma skill (`guia-mods`), não uma ferramenta: só entra no contexto quando for usada. `validar_mod` vira uma ação de `mod`.

Ajustes necessários no que existe:

- `mod validar` precisa contar como verificação, senão o laço cobra testes que não existem (`loop.ts:297-305`).
- A captura já aceita HTML (`src/projects/imagens.ts:133-146`), mas o HTML deve levar a mesma política de segurança do iframe.

Exemplo de pasta de mod (proposta minha):

```
<dados>/mods/painel-custos/
  mod.yaml          id, nome, versão, partes e poderes pedidos
  prompt.md         texto estático somado ao principal
  agentes/*.md      mesmo formato de hoje
  skills/*.md
  regras.yaml       ganchos declarativos
  tela/index.html   painel no iframe isolado
```

Até onde a IA pode ir: tudo que está dentro da pasta do mod. O que fica fora do alcance dela: os arquivos do app, a política de permissões, as rotas de aprovação e a página principal.

## 11. Desempenho

Não achei medição do tempo por mensagem do chat simples com modelo real; a etapa E6 só rodou no simulador (`docs/PLANO-VERSAO-SIMPLES.md:363`).

Minha medição do núcleo, com modelo falso sem atraso:

| Projeto | Caso | Total | CPU | Snapshot antes | Diff no fim | Resto |
|---|---|---|---|---|---|---|
| 10 arquivos | só texto | 474 a 477 ms | 62 a 125 ms | 202 a 222 | 219 a 244 | ~10 |
| 10 arquivos | 5 gravações | 506 ms | 94 ms | 195 | 248 | 43 |
| 10 arquivos | 5 comandos bash | 979 ms | 93 ms | 241 | 258 | 461 |
| 500 arquivos | só texto | 646 ms | 47 a 63 ms | 221 a 263 | 361 a 406 | 4 a 11 |
| 5.000 arquivos | primeira mensagem | 8.726 ms | 234 ms | 6.582 | 2.108 | 22 |
| 5.000 arquivos | só texto | 2.504 a 2.902 ms | 140 ms | 409 a 432 | 2.071 a 2.446 | 6 a 7 |

Ganhos possíveis, do maior para o menor:

1. Não esperar o snapshot antes de chamar o modelo (`conversa.ts:433`).
2. Não rodar o diff quando nada foi gravado (`conversa.ts:619-622`).
3. Criar a janela antes de o núcleo responder (`main.cjs:331-332`). Um comentário em `main.cjs:321` explica a ordem atual: a política de segurança da página e o preload precisam da porta. Dá para reservar a porta antes de subir o núcleo.
4. Importar `typescript` só quando usado (175 a 212 ms e cerca de 39 MB).

## Tamanho estimado

Estimativa minha, por comparação com arquivos parecidos (`artefatos-api.ts` tem 93 linhas, `especialistas.ts` 147, `propostas.ts` 92, `artefatos.test.ts` 388). Só o lado do núcleo, sem a tela.

| Parte | Arquivos | Linhas aproximadas |
|---|---|---|
| Fase 0: token, MCP com aprovação | `server.ts`, `tools.ts`, `permissions.ts`, `bancada-config.ts` | 40 a 60 |
| Ganhos de velocidade 1, 2 e 4 | `conversa.ts`, `escopo.ts`, `mapa/index.ts` | 40 a 80 |
| Principal em arquivo e precedência de skills | `conversa.ts`, `projeto.ts`, `agentes/principal.md` | 80 a 120 |
| Registro de mods (manifesto, hash, versões, ligar) | `src/mods/registro.ts` | 250 a 350 |
| Aplicar mods e regras de gancho | `src/mods/aplicar.ts`, `conversa.ts`, `manager.ts` | 180 a 260 |
| Rotas e evento | `src/server/mods-api.ts`, `server.ts` | 110 a 150 |
| Ferramentas `mod` e `ver_mod`, especialista e guia | `src/mods/ferramentas.ts`, 2 arquivos .md | 250 a 330 |
| Modo seguro | `core.cjs`, `server.ts` | 30 a 50 |
| Testes | `test/mods.test.ts` | 350 a 500 |
| Fase 2: processo de código | `src/mods/processo.ts` e o executor | 200 a 300 |

Ordem sugerida: fase 0, velocidade, principal em arquivo, registro com mods de texto, tela isolada, regras de gancho e, só se fizer falta, código em processo separado.
