# Parecer de viabilidade técnica do PLANO-MESTRE (lente: o Armes real)

Revisor adversarial, 17/12/2026. Conferido no código de `C:/Users/breno/Projects/armes` (HEAD `1405cec`). Nada foi alterado além deste arquivo. "Inferência" marca o que não conferi; "não conferi" diz o que ficou de fora.

## 1. Resumo do parecer

1. O diagnóstico confere: as linhas citadas dos INC centrais (INC-01, 04, 05, 06, 07, 13, 14, 17, 19, 20, 23, 27, 36, 61) batem com o código. Os erros de citação são poucos e estão em P1 (seção 3).
2. O item mais perigoso é INC-07 "direto no app": no código ele é a própria v18 (parar só pelo resultado do teste; recusa e tempo contam como falha), medida pior que a v17 (15/30 contra 21/30), e mexe em `runAgentLoop`, que o bench também usa.
3. Falta um motor genérico de cartões pós-execução para bancadas sem fases. INC-04, INC-21, EXEC-03, CONT-04/05, VERI-07 e DESC-16 dependem dele, e o plano os estima como se ele existisse.
4. Todo campo novo do `bancada.yaml` exige carregador, lista branca do editor e compatibilidade com versões arquivadas; sem isso o editor recusa (400) ou apaga o campo ao salvar. Nenhum item conta esse custo.
5. Há retrabalho de ordem: o que a Onda 1 faz sobre o `benchWorkflow` de nó único (VERI-03, `concluir_bancada`, cartões de parada) vira código morto quando DESC-02 (Onda 2) põe todas as bancadas no motor de tarefas.
6. Brownfield (E0, DESC-15) não é viável como escrito: `create()` sempre cria pasta nova e vazia; falta o item "abrir pasta existente".
7. Veredictos (104 linhas da seção 5 do plano): manter 69, ajustar 34, remover 0, mudar-de-onda 1 (DESC-02, parte estrutural para a Onda 1).

## 2. Tabela de veredictos

Convenção: caminhos relativos à raiz do Armes; `manager.ts` = `src/projects/manager.ts`, `session.ts` = `src/core/session.ts`, `loop.ts` = `src/agent/loop.ts`, `fases.ts` = `src/projects/fases.ts`. "F1", "F2"... remetem à seção 4; "P1", "P2"... à seção 3.

### Onda 0

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| INC-01 | manter | `manager.ts:1117` refaz o pedido só com `bench` e `pedido`; `src/projects/orquestracao.ts:62` descarta o bloco duplicado sem erro; `iniciarPedidos` já lê `aprovar`/`resposta` (`manager.ts:1149-1176`). Cabe sem mudar protocolo. | No mesmo commit, um teste que trave as frases do contexto que o chefe do demo lê ("Aprovação aberta", "Pergunta aberta", "Ids das bancadas", `src/core/demo.ts:61-64`), porque CHEF-14 e CONT-02 vão reorganizar esse texto (P7). |
| INC-04 | ajustar | `runCheck` esgotado devolve `null` (`session.ts:1190`), confirmado. Mas o veredito precisa atravessar `TaskResult`, `RunInfo` (`src/core/types.ts:67-83`, sem campo de veredito) e a tabela `runs` (`src/core/store.ts:173`); e o cartão "Aceitar / Pedir correção / Parar" numa bancada sem fases não tem onde morar: `decidirDescoberta` recusa bancada sem fases (`manager.ts:1848`) e o `reconcile` fecha todo cartão que não seja pergunta ou fase (`manager.ts:1189-1206`). Não é P. | Esforço M. Guardar o veredito dentro da `Session` (mapa por agente, como `checkRuns`) e lê-lo depois do laço, sem mudar a assinatura `review(): Promise<string \| null>`, que o bench usa (`src/agent/live.ts:91-118`). Coluna nova em `runs` pelo mesmo mecanismo de `src/core/store.ts:170`. O cartão usa o motor F1; fazer INC-21 antes. |
| INC-05 | ajustar | `lerParecer` aprova sem `VEREDITO` quando não há itens (`fases.ts:131`). O plano cita o segundo regex (`manager.ts:1804`), mas há um terceiro em `cartaoDaFase` (`manager.ts:1671`). O "passo curto pedindo o formato" não existe: `Passo` só tem `autor` e `verificar` (`fases.ts:37-54`). | Uma função só para os três pontos. O pedido de formato é um passo `verificar` com nota de formato que NÃO conta em `MAX_RODADAS` (contador próprio, teto 1). Conferir `N/5` e `SLOP` sobre o formato que o prompt do `verificador-design` impõe (`bancadas/front-end/bancada.yaml`). |
| INC-06 | ajustar | `marcarFeita` mesmo reprovada (`fases.ts:175-178`), confirmado; cartão por tarefa cabe no motor de fases. Falta a migração: `TarefaFase.feita` é booleano gravado no JSON de `BenchRow.fase` (`src/projects/store.ts:149`, coluna `payload`). | Ler `estado` com padrão derivado de `feita` (true vira `aprovada`, false vira `aberta`) e continuar gravando `feita` até a UI parar de lê-lo; listar no item os consumidores de `feita` (`resumoDasTarefas` `fases.ts:186-189`, `decidirFase`, checklist da UI). |
| INC-07 | ajustar | O que o item chama de "não é a v18" é a v18 no código: `verifyResult` já faz "parar só pelo resultado do último teste; recusa e tempo contam como falha" (`loop.ts:284-285, 324-330`; definição em `docs/ARQUITETURA-REVISAO.md:198`), medida em 15/30 contra 21/30 da v17 (`README.md:107`). `loop.ts:335` é do `runAgentLoop` que o bench também roda (`src/agent/live.ts:109`): mudar direto altera a v17 medida nos dois lados. E `TEST_CMD` (`loop.ts:152`) casa qualquer `node <arq>` e `python <arq>`, então "verificação" por ele segue frouxa. | Dividir. (a) `classificarComando` como função pura, usada por `runCheck`, evidências (EXEC-06), métricas e `toolOutcome`: direto. (b) A regra de parada nova só como parâmetro de perfil (o tipo `perfil-agente` já aceita `verifyResult`, `docs/TECNICAS.md:50`), técnica nova `ativa: false`, [MEDIR] no bench antes de virar padrão no app. INC-20, EXEC-02, EXEC-03, EXEC-06, EXEC-07 e EXEC-13 passam a depender só de (a). |
| INC-20 | ajustar | `encerrar` sai do laço sem regra de parada (`loop.ts:347-348`), confirmado; o bench nunca usa `encerrar`, então a mudança não toca a v17. Mas aplicar a regra antes de `perguntar` força teste em código pela metade: com `verifyBeforeStop: 4` (`src/agent/profile.ts:21-30`) são até 4 cutucadas antes de a pergunta sair. | Regra só para `concluir_fase` (e depois `concluir_tarefa`); `perguntar` com arquivo alterado encerra, mas marca a tarefa `inconclusiva`. Teste garantindo que `runLive` não muda. |
| INC-13+27+26 | manter | Barato: `workflows/plan-and-build.yaml` já tem `revise: plan`, `maxRevisions: 5` e `{{feedback}}` no Planner; o núcleo já trata `revise` (`session.ts:931-935`); a UI já manda texto livre na resposta do cartão (`desktop/renderer/components/app/global-chat.js:963`). | Dizer que o snapshot antes do Implementer precisa de gancho no `onEvent` do chat, porque o TAREFA não passa por `startBench`. |
| INC-14+15+55 | manter | `remember()` (`session.ts:354-357`) e `resumeSession` (`session.ts:537-553`) existem; restaurar de `project_messages` cabe. | Filtrar ao restaurar (só falas do usuário e respostas do chefe; sem mensagens de bancada, avisos e cartões). Registrar que falas de até 2.000 caracteres encarecem o chefe até CHEF-14, porque o pedido do roteador é remontado e não cacheia (INC-37). |
| INC-21 | ajustar | Cita `StopGuard.check/repeated`; `repeated` não existe, é `record()` (`src/core/guard.ts:65-78`), e o laço tem motivos próprios em `loop.ts`. `RunInfo` não tem `stopKind` (`src/core/types.ts:67-83`). O cartão "Continuar / Ajustar / Parar" para bancada sem fases esbarra no mesmo vazio de INC-04. M é otimista. | Primeiro item da 0A: motor F1 + `stopKind` (tipo, coluna em `runs`, evento, UI). INC-04, INC-06, CONT-05, EXEC-03 e VERI-07 reusam. Esforço G para o conjunto. |
| INC-17+19 | manter | `sucesso: run.status === "done"` (`manager.ts:1424`) e a terceira cláusula de `src/ajustes/index.ts:246` confirmados; `usage.estimated` já existe (`src/core/llm.ts:220`). | — |
| INC-36 | manter | Toda resposta de cartão vira decisão (`manager.ts:1854`), confirmado. | Conferir que as aprovações continuam visíveis na UI da bancada depois de saírem de `b.decisions`. |
| INC-31 | ajustar | O mecanismo já existe: técnica do tipo `tool-perfil` com `descricoes` (`src/projects/bancada-config.ts:108-119`, `session.ts:1082-1083`, `manager.ts:2632`), padrão global quando a bancada não liga outra (`src/ajustes/index.ts:61-63`). Não precisa de código para bancadas. Mas o TAREFA não recebe `descricoes`, e o app passa a rodar, no canal que mediu +13, uma descrição não medida. | Entregar como técnica `tool-perfil` nova (só `write_file`), sem tocar `profile.ts`; manter `test/profile.test.ts:17-21` para o padrão e somar teste do override; o TAREFA precisa receber `descricoes` no nó `build` (o núcleo lê `node.descricoes`, `session.ts:1082`; não conferi se o carregador de workflow aceita o campo no YAML). Levar ao dono "o app diverge do perfil medido" (P8). |
| INC-29+30+32+52 | ajustar | `tipoEntrega` é campo novo de topo: o carregador ignora chave desconhecida, o editor recusa com 400 no modo estrito e apaga no não estrito (`limpar`, `CAMPOS_BANCADA` em `src/workbench/biblioteca.ts`). | Derivar do que já existe (papel e `gravarEm` do agente principal) ou incluir `tipoEntrega` no carregador, em `CAMPOS_BANCADA` e no formulário do editor no mesmo commit, subindo `versao` das definições tocadas (F3). |
| INC-08+54+02 | manter | `src/workbench/bancada.ts:369` promete leitura sem ferramenta; verificador e revisor fora do `benchWorkflow` (`manager.ts:2601-2637`), confirmados. | — |
| INC-24 | manter | O verificador só recebe guias que casam `/verifica/` (`manager.ts:1774`), confirmado. | `criterios` precisa ser lido em `src/workbench/bancada.ts:281-309`: campo de fase fora da lista some em silêncio. |
| INC-53 | manter | Mudança local ao chat global. Não conferi `global.ts:240-251, 390-395`. | — |
| INC-48+51 | manter | Depende da decisão do dono já listada (responsivo). | — |
| INC-58/59/60/61/50/41 | ajustar | INC-61 e INC-58 confirmados (`manager.ts:1004`; `ensureGitignore` em `manager.ts:2585-2595` só põe `.armes/`). INC-50: nenhuma bancada embutida usa `workflow:`, mas `workflow` está em `CAMPOS_BANCADA`; recusar no carregador derruba cópias do usuário que tenham o campo. | INC-50: ignorar com aviso no carregador e tirar `workflow` de `CAMPOS_BANCADA`, em vez de recusar. INC-41: conferir quem lê `routing` antes de apagar (não está em `src/core/config.ts` nem em `src/core/types.ts`; não conferi `src/commander/`). |
| INC-44..64 (docs) | manter | — | Incluir a correção do Apêndice A deste plano (`src/agent/session.ts` deve ser `src/core/session.ts`, P1). |

### Onda 1

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| ECON-01 | manter | `src/tecnicas/metricas.ts:12-25, 65-71` guarda só custo, sucesso, turnos e status, confirmado; `ALTER` tolerante já é padrão (`src/projects/store.ts:195-201`). | — |
| ECON-03 | manter | Determinístico sobre dados que existem. | — |
| ECON-17 | ajustar | Testes pela porta pública cabem, mas `startBench`/`onBenchEnd` chamam `createSnapshot` (git de verdade) a cada passo (`manager.ts:1970, 2273`), importado direto (`manager.ts:23`), sem ponto de injeção. Um fuzz de sequências com git real fica lento e frágil na CI do Windows (inferência). | Ponto de injeção de snapshot no `ProjectManager` (opção com padrão `git-snapshot`); fuzz com snapshot falso e um teste só com git real. |
| ECON-12 | manter | — | Ver EXEC-18: o ledger vai registrar "v18" como negativo enquanto EXEC-18 cria `perfil-v18`. |
| ECON-15 | manter | — | A lista de permitidos do teste de fiação começa grande (`src/commander/` é biblioteca do bench); dizer isso. |
| ECON-13 | manter | — | — |
| CHEF-03 | manter | — | — |
| ECON-02 | manter | — | — |
| ECON-20 | manter | — | — |
| ECON-19 | ajustar | É G e mede coisas que só existem na Onda 2: a suíte de produto compara "com e sem a bancada `produto`" (DESC-01). | Dividir: ECON-19a (intenção) na Onda 1, antes de DESC-03; ECON-19b (continuidade) no fim da 1C; ECON-19c (produto) na Onda 2, antes de CHEF-04. |
| EXEC-03 | ajustar | Cabe (`Workspace` com política própria, como `runCheck`, `session.ts:1193`). Três buracos: (1) onde fica o hash aprovado não está dito; (2) o hash de `scripts.*` não protege o que `npm test` executa (testes e código que o próprio agente grava), e `node <arq>` já roda sem aprovação (a lista `ask` tem npm/npx/git, não node: `src/agent/permissions.ts:85`), então é controle de atrito, não barreira; (3) os cartões de permissão por hash e de `instalar_dependencia` precisam do motor F1. | Hash em coluna nova de `projects` (com `ALTER`, como `src/projects/store.ts:195`); tratar o `test` padrão do `npm init` como "sem teste"; `instalar_dependencia` num `Workspace` com `network: true` só naquele comando (a recusa de rede é de política, lista em `permissions.ts:374` e recusa em `permissions.ts:586`, não do sistema); escrever no item que o hash é atrito. |
| VERI-03 | ajustar | (1) Bloco `verificacao` novo no YAML: carregador + `CAMPOS_BANCADA` + versões arquivadas (F3). (2) `check` é um comando só (`session.ts:1186`): "converter o funil em `check`" exige EXEC-02 antes. (3) `depoisDoPasso` é síncrono e puro (`fases.ts:147-180`): rodar G0 ali exige tipo de passo novo. (4) "Suposição visível" depende de CONT-03/DESC-04, que ainda não existem nessa altura. | Ordem na 1B: EXEC-02, depois VERI-03, depois EXEC-10/VERI-10/VERI-09. G0 como passo `g0` do motor (sem modelo) entre autor e verificador; até CONT-03, a autodetecção aparece no cartão e no handoff, não como suposição. |
| EXEC-02 | ajustar | `Verifier`/`VerifierResult` não têm `bloqueante` nem `veredito` (`src/core/loop/verifier.ts:8-13`), e `runVerifiers` para no primeiro que reprova (`verifier.ts:18-28`), o que impede aviso não bloqueante. O `review` só existe com `node.check` (`session.ts:1105`). | Estender `VerifierResult` (`bloqueante`, `veredito`); `runVerifiers` segue depois de reprovação não bloqueante; criar o `review` quando houver portões ou `check`; contador por portão na `Session`. Primeiro item da 1B. |
| EXEC-06 | manter | O `case "tool"` do `onEvent` recebe a saída cortada em 4.000 caracteres, com início e fim (`src/core/tool-events.ts:6, 46-50`): o `[exit N]` final sobrevive. | `runCheck` e `verificar` rodam fora do laço, sem evento `tool`: alimentar o livro direto. |
| VERI-04 | manter | `diffSnapshot` existe sem chamador no app (`src/workbench/git-snapshot.ts:339`); `.scratch/` já fica fora do snapshot (`git-snapshot.ts:42`). | Sem `git` no PATH não há pacote (`git-snapshot.ts:88-95`): o verificador cai no pedido atual, nunca em "sem diferenças" (P9). |
| EXEC-10 | ajustar | `detectCheating(solution, visibleTests)` e `snapshotHashes`/`violations` têm a forma do bench, uma solução e um arquivo de teste (`src/core/loop/cheat.ts:32`, `protect.ts:10-15`). A exceção "tarefa `alteracao` que lista o teste" depende do `tipo` de tarefa de DESC-11 (Onda 2). | Regras sobre as linhas adicionadas do pacote (VERI-04), não sobre `solutionSource`; até DESC-11, a exceção é o "Aceitar assim" do cartão. |
| EXEC-13 | manter | `RepetitionDetector`, `NoProgressDetector` e `ErrorRecurrenceDetector` existem sem uso (`src/core/loop/detectors.ts:21, 57, 73`), confirmado. | — |
| VERI-10 | manter | — | — |
| VERI-09 | ajustar | O cerne (arquivos fora de `tarefa.arquivos`) não tem com o que comparar na Onda 1: `arquivos` é opcional (`fases.ts:30`) e só vira obrigatório em DESC-11. `tsc --noUnusedLocals` com lista de arquivos ignora o `tsconfig` do projeto (inferência sobre o `tsc`) e gera falso alarme. | Na 1B só hunks de formatação, comentários apagados, testes apagados e dependência nova; a checagem contra `arquivos` e os símbolos não usados vão com DESC-11 (2A), com `tsconfig` temporário que estende o do projeto. |
| VERI-08 | manter | — | — |
| EXEC-18 | ajustar | Nome em choque: "v18" já é a variante medida como negativa (`README.md:107`, `docs/ARQUITETURA-REVISAO.md:198`), e ECON-12 a põe em `NEGATIVOS.md`. A checagem de `.ts/.tsx` por edição precisa do parser do TypeScript em tempo de execução, mas `typescript` é `devDependency` (`package.json`) e o núcleo empacotado leva só dependências de produção (`desktop/scripts/stage-core.mjs:45-56`); o plano só decide isso em D25, ligada a CONT-17 (Onda 3). | Renomear (ex.: `perfil-ambiente`); antecipar a D25 para a Onda 1 (ida do `typescript` para `dependencies`, ou um parser leve) com o efeito no instalador medido; ECON-10 entra nesta técnica. |
| ECON-10 | ajustar | `read_file` com `offset`/`limit` muda o esquema canônico que o teste de paridade exige igual ao do bench (`test/profile.test.ts:17-21`); estender o corte de `loop.ts:337` a todo resultado muda o laço do bench. Não dá para ser "em todas as ferramentas" sem tocar a v17. | Esquema novo de `read_file` só dentro da técnica de EXEC-18, medido junto; corte e spill dos `extraTools` (MCP, `rodar_comando`) no envoltório do app, sem mexer em `loop.ts`. |
| CONT-03 | ajustar | A tabela cabe no `ProjectStore` (como `artefatos`). O frágil é "o Armes reescreve as seções do plano": os implementadores ainda gravam em `plano/**` (`bancadas/front-end/bancada.yaml:148`) até EXEC-11 (Onda 2), o designer escreve o mesmo arquivo, e a escrita do Armes entra no diff, no `semAlteracoes` e na guarda do plano (CHEF-17). | Seções geradas entre marcadores fixos, escritas só fora de execução e com snapshot próprio; o diff do autor ignora os marcadores; `ResumoEstado.decisoes` (`src/projects/chefe.ts:44`) e o chat global passam a ler o registro. |
| CONT-01 | manter | `loadProjectContext` sem chamador, confirmado (`src/workbench/project-context.ts:186`). | Quem grava o `AGENTS.md` é o código, não o agente (o `gravarEm` do designer não o inclui). |
| CONT-02 | manter | — | Preservar os rótulos de linha que o chefe do demo lê (P7). |
| INC-49 | manter | — | — |
| CONT-04 | ajustar | O esquema `Handoff` e `concluir_fase` estendida cabem. `concluir_bancada` para bancadas finas é escrito sobre o `benchWorkflow` de nó único, que DESC-02 substitui. "Fina sem `concluir_bancada` não fica `done`" quebra o demo: `demoToolTurn` nunca chama ferramenta de conclusão (`src/core/demo.ts:296-319`). | Fazer junto com a parte estrutural de DESC-02 (que muda de onda) e não criar `concluir_bancada`; se ficar, roteiro do demo chamando a ferramenta e teste do modo demo. |
| CONT-05 | ajustar | O chefe do demo acha a bancada que terminou pelo texto "(id X) terminou" (`src/core/demo.ts:68-73`); o aviso novo pode quebrar o encadeamento no demo. | Manter a primeira frase de `avisoDeFim` (`orquestracao.ts:95-97`) idêntica e pôr o handoff depois; teste do demo com duas bancadas. |
| CHEF-17 | manter | `restoreBench` já recusa com trabalho rodando no projeto (`manager.ts:2321-2324`); `.armes/` fica fora do snapshot (`git-snapshot.ts:42`), então o JSON por `snapId` não é sobrescrito pela restauração. | — |
| ECON-05 | manter | `summarize` no fim de `execute` (`session.ts:865`), confirmado. | No demo o resumo vem de `demoReply` (`src/core/demo.ts:266-272`); o modo `template` precisa manter os testes do demo verdes. |
| CHEF-14 | manter | [MEDIR] correto. | — |
| ECON-04 | manter | `PiProvider.options()` não passa nada de sessão (`src/providers/pi.ts:153-176`) e `TurnRequest` não tem o campo (`src/providers/types.ts:49-57`), confirmados. | Não chamar de `sessionId`: o nome já existe em `SessionOptions` com outro sentido, id da conversa (`session.ts:78`). |
| CHEF-13 | manter | — | — |
| ECON-06 | manter | `defaultReasoning` não é lido: o raciocínio vem do tier (`src/core/llm.ts:215-220`), como já diz `docs/TECNICAS.md:50`. | — |

### Onda 2

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| DESC-03 | manter | Muda `validarPergunta` e o esquema (`fases.ts:337-348`); cabe. | Os testes atuais montam `perguntar` sem `tipo`, `muda` e `tema` (`test/descoberta-fases.test.ts`): atualizar no mesmo commit. |
| DESC-04 | ajustar | "Para o chefe" não cabe antes de CHEF-02 (Onda 3): o chefe não tem ferramentas por desenho (`src/projects/orquestracao.ts:2-4`). | Para o chefe, campo `suposicoes` no bloco `bancada` até CHEF-02; a ferramenta vale para agentes de bancada e para o Planner. |
| DESC-18 | manter | — | — |
| DESC-09 | manter | — | — |
| DESC-06 | ajustar | O `Criterion` citado existe só em documento (`docs/DESENHO-VERIFICADORES.md:55-60`); não há tipo nem executor em `src/` (busca sem resultado). | Somar ao item a implementação do `Criterion` (tipos `test` e `cmd`, executor pelo runner autônomo); esforço M+. |
| DESC-08 | manter | — | `exige` precisa ser lido em `src/workbench/bancada.ts:281-309`. |
| DESC-07 | manter | — | — |
| CONT-11 | manter | — | — |
| DESC-11 | manter | — | — |
| EXEC-05 | manter | — | — |
| EXEC-07 | manter | As ferramentas de fase são montadas uma vez por agente (`manager.ts:1002`); como o implementador só tem fases de implementação, trocar `concluir_fase` por `concluir_tarefa` cabe por agente. | Entregar junto com EXEC-11 (o Armes marca o `- [x]` enquanto o implementador ainda grava em `plano/**`). |
| EXEC-11 | manter | — | — |
| DESC-02 | mudar-de-onda | É o item que mais mexe na arquitetura (G): `fasesBase` com herança no carregador e no editor, `TIPOS_FASE` hoje só `descoberta` e `implementacao` (`src/workbench/bancada.ts`), migração do `b.fase` da Front-end (a fase `resumo` vira D2). Feito na Onda 2, transforma em retrabalho VERI-03, CONT-04 (`concluir_bancada`), VERI-05 (nó `revisar`) e os cartões de parada de bancada sem fases (INC-04, INC-21). | Dividir. Parte estrutural na Onda 1 (1B), antes de VERI-03 e CONT-04: tirar do motor o texto fixo da Front-end (`fases.ts:280, 294, 304, 406`; `manager.ts:1774`), `fasesBase` no carregador e no editor, bancadas finas rodando pelo motor com uma fase `implementacao`. D1 e D2 com as ferramentas novas ficam na Onda 2. |
| DESC-10 | manter | O verificador não recebe ferramentas de fase (`manager.ts:1002`): `listar_duvidas` precisa de conjunto próprio, como `relatar_parecer`. | — |
| DESC-01 | ajustar | Pôr `produto` em `BANCADAS_DO_TIPO` não chega aos projetos que existem: `syncDefinitions` só atualiza instâncias existentes (`manager.ts:354-380`). O usuário já escolhe as bancadas ao criar (`escolhidas`, `manager.ts:530-532`) e pode deixar `produto` de fora. | Cartão "Adicionar a bancada Produto?" para projetos existentes; o chefe só inicia `produto` se ela estiver no projeto; o cartão de nível (VERI-07) tem fallback sem GATE P. |
| DESC-16 | ajustar | `BenchState` é `idle`, `running`, `waiting`, `done` (`src/projects/store.ts:16`): `nao_se_aplica` mexe em tipo, `status()` (`manager.ts:823-831`), visão e UI. Marcar como "não se aplica" uma bancada que o usuário escolheu ao criar contradiz a escolha dele (a D13 não trata disso). | Estado novo com migração e UI; bancada escolhida explicitamente pelo usuário só sai por cartão, nunca sozinha. |
| VERI-13 | manter | — | — |
| VERI-07 | ajustar | `Ask.kind` novo precisa do motor F1. "Sem teto de custo" contradiz o teto por execução que vale hoje nas bancadas: `stop.maxUsd: 0.50` (`armes.config.yaml:96`), mantido por `limitesDaBancada`, que só troca turnos e tempo (`src/core/config.ts:71-77`). Na Forte, verificador mais caro e passadas extras batem nesse teto. | Definir por nível o `maxUsd` por execução, ou declarar que ele fica e como a parada `usd` aparece no cartão de INC-21; levar ao dono (não está na 9.2). |
| VERI-02 | manter | — | — |
| VERI-05 | ajustar | O nó `revisar` no `benchWorkflow` é para bancadas sem fases, que a parte estrutural de DESC-02 elimina. | Só o caminho por fases (passo `verificar` com revisor); nenhum nó novo no `benchWorkflow`. |
| VERI-06 | manter | — | — |
| EXEC-15 | manter | — | — |
| EXEC-08 | ajustar | A Equilibrada cabe. A prova do vermelho na Forte exige checkout do snapshot numa pasta temporária e `node_modules` por junção; o código atual só detecta pontos de nova análise para EXCLUÍ-los (`git-snapshot.ts:132-139`), não cria junções. É G com risco no Windows. | Equilibrada na 2B; a prova da Forte vai para a Onda 3 como técnica `ativa: false`. |
| VERI-11 | ajustar | A captura só existe com o app de desktop (`ARMES_CAPTURA_URL`, `src/projects/imagens.ts:6-7, 115-136`); no modo servidor e nos testes a ferramenta some. axe-core precisa ir no pacote do desktop, não do núcleo, e o protocolo `/captura` muda. | Portão duro vira `inconclusivo` sem a ponte; ponte falsa nos testes; versão no protocolo `/captura`; dependência em `desktop/package.json` (a licença já está na D22). |
| VERI-17 | manter | — | — |
| ECON-14 | manter | — | — |
| ECON-07 | manter | — | O braço D muda descrições de ferramentas no app: entra na mesma decisão de P8. |
| CONT-06+CHEF-09 | ajustar | `produz`/`consome` são campos de topo novos (F3). "Segurar a fase `layout` esperando o contrato" cria uma espera sem cartão e sem estado (`BenchState` não tem "esperando dependência"). API e Banco só ganham fase de contrato depois da parte estrutural de DESC-02. | Estado ou rótulo "esperando o contrato da API" na visão da bancada e no resumo do chefe; dependência explícita da parte estrutural de DESC-02. |
| VERI-14 | manter | — | — |
| CHEF-11 | ajustar | Os `gravarEm` padrão se sobrepõem em `src/**`, `test/**` e `package.json` (Front-end `bancadas/front-end/bancada.yaml:148`, API `bancadas/api/bancada.yaml:30`, Banco `bancadas/banco-de-dados/bancada.yaml:25`): a interseção de globs serializa tudo, sempre. | Até a D18, regra simples "uma bancada que grava código por vez", com fila visível; a interseção de globs só depois do layout por pastas. |
| CONT-10 | manter | A política do `Workspace` é montada por sessão; os globs de exclusão precisam entrar na criação da sessão e ser relidos a cada execução. | — |
| CHEF-04 | manter | — | — |
| CHEF-15 | ajustar | `direto` ("mostra o diff num cartão Aplicar/Ajustar") não diz se o agente grava antes (e o Armes restaura se o usuário recusar) ou numa área de preparo, que o núcleo não tem. `curto` usa o motor de tarefas, que hoje é preso a uma bancada (`BenchRow.fase`). | `direto` = grava com snapshot antes, e "Desfazer" restaura; `curto` roda dentro da bancada dona (tarefa avulsa na instância dela), não fora. Esforço G. |
| CHEF-18 | manter | — | Smoke com `capturar_tela` só existe com a ponte do desktop (ver VERI-11). |
| CHEF-19 | manter | — | — |
| CHEF-16 | manter | — | — |
| CHEF-20 | manter | — | — |

### Onda 3

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| CONT-14 | manter | — | — |
| CONT-15 | manter | Conferi: o `node:sqlite` do Node 24.14.1 desta máquina cria tabela FTS5 com `unicode61 remove_diacritics 2` e acha "decisao" em "decisão". O app roda o núcleo no Node do Electron 45.3.1 (`desktop/src/core.cjs:3-4, 99-103`), que não conferi. | Teste de FTS5 no Node do Electron na CI; manter o fallback `LIKE`. |
| CONT-17 | ajustar | `typescript` em `dependencies` engorda o núcleo empacotado (`stage-core.mjs` copia as dependências de produção); a decisão precisa vir antes, por causa de EXEC-18. | D25 tomada na Onda 1, uma vez para EXEC-18 e CONT-17. |
| CONT-18 | manter | — | — |
| CONT-19 | manter | — | — |
| DESC-15 | ajustar | Não há como abrir pasta existente: `create()` sempre cria pasta nova e vazia na pasta de projetos do Armes (laço de slug com `dirBusy`, `manager.ts:482-579`) e grava `README.md`; o importador `seed:armes` copia dados de semente, não aponta para um repositório (`tools/seed-armes/importar.ts:4-18`). E0 e F0 dependem disso. | Acrescentar o pré-requisito "abrir pasta existente" (F2) e só então DESC-15. |
| CONT-16 | manter | — | — |
| VERI-12 | manter | — | Sem a ponte de captura, `inconclusivo` (ver VERI-11). |
| VERI-15 | manter | — | — |
| VERI-16 | manter | — | — |
| VERI-18 | manter | — | — |
| CHEF-02 | manter | O bloco existe em parte por causa do demo (`orquestracao.ts:2-4`). | Roteiro do demo com chamada de ferramenta do chefe antes do A/B. |
| ECON-16 | manter | — | — |
| ECON-15 (stocktake) | manter | — | — |

## 3. Problemas gerais

**P1. Citações erradas.** Poucas, mas levam quem implementa ao lugar errado.
- O Apêndice A (`PLANO-MESTRE.md:1129, 1172`) aponta `src/agent/session.ts` para `runCheck` e `handle`; os dois estão em `src/core/session.ts` (`1186-1198` e `700-751`). `src/agent/session.ts` é outro arquivo.
- INC-21 cita `StopGuard.repeated`, que não existe; o método é `record()` (`src/core/guard.ts:65-78`).
- INC-07 cita `tools.ts:213-216` para `[exit null]`, que é o caminho síncrono. O laço usa `execAsync` (`src/agent/live.ts:83`), cujo fim está em `src/agent/tools.ts:177`; ali `[exit null]` também sai quando a saída passa do limite e o processo é morto (`[saída cortada]`, `tools.ts:162, 176`). O classificador precisa de um resultado próprio para "cortado", que hoje conta como falha.
- DESC-06 trata o `Criterion` como existente; ele só está em `docs/DESENHO-VERIFICADORES.md:55-60`.
- INC-05 não cita o terceiro regex de veredito (`manager.ts:1671`).

**P2. O laço é compartilhado com o bench.** `runAgentLoop` roda o app e o bench (`src/agent/live.ts:78-118`). INC-07, ECON-10 (corte geral), CONT-16 e EXEC-02 (gancho `review`) mexem nele. Regra que falta no plano: toda mudança em `loop.ts` entra como opção de `AgentLoopOptions` desligada por padrão, ligada por técnica (`perfil-agente`), com teste de que `runLive` na v17 não muda. INC-07, como escrito, é a v18 medida como pior (seção 2).

**P3. Não há motor de cartões pós-execução fora das fases.** `decidirDescoberta` lança erro para bancada sem fases (`manager.ts:1848`); `cartaoAberto` só olha bancadas com fases (`manager.ts:1637-1646`); o `reconcile` fecha cartões `approval` e `permission` quando o app reabre e só reabre `question` e `phase` de bancada com `b.fase` (`manager.ts:1189-1206`). O plano cria pelo menos nove cartões novos (check reprovado, parada, tarefa reprovada, permissão por hash, instalar dependência, encadeamento, nível, "terminou sem relatório", "adicionar bancada"), e cada um precisa de tipo em `Ask.kind` (`src/projects/store.ts:50`), ramo em `decide`, regra no `reconcile`, `pending` na bancada e campos na tela. A tela de cartão é genérica (`opts`, `livre`, `multipla`: `desktop/renderer/components/app/global-chat.js:963-965`), o que ajuda; o custo está no manager.

**P4. Evolução do esquema do `bancada.yaml` subestimada.** O carregador ignora chave de topo desconhecida e descarta campo de fase fora da lista (`src/workbench/bancada.ts:281-309`). O editor tem lista branca (`CAMPOS_BANCADA`, `CAMPOS_AGENTE` em `src/workbench/biblioteca.ts`): `validar` recusa com 400, `lerBancada` apaga ao abrir, e a gravação é o `stringify` do objeto limpo. Bancada presa a versão arquivada (`versaoFixa`, `src/projects/bancada-config.ts:641-644`) continua com o YAML antigo, então o código novo tem de funcionar sem os campos novos. Campos novos pedidos pelo plano: `tipoEntrega`, `verificacao`, `fasesBase`, `checklist`, `produz`, `consome` (topo); `criterios`, `exige`, `checar`, `leiaNoPlano`, `nomeDoVerificador`, `registraTarefas` (fase).

**P5. Ordem com retrabalho.** A Onda 1 constrói sobre o `benchWorkflow` de nó único (`manager.ts:2601-2637`) e o ramo "sem fases" do `onBenchEnd` (`manager.ts:2025-2029`); DESC-02, na Onda 2, põe todas as bancadas no motor de tarefas. O contexto do chefe também é refeito três vezes (INC-14, CONT-02, CHEF-14). Recomendação: parte estrutural de DESC-02 na 1B (seção 2) e INC-14 restrito à restauração da conversa.

**P6. Protocolo e persistência fora da conta.** `RunInfo` e `RunStatus` (`src/core/types.ts:63-83`) e a tabela `runs` (`src/core/store.ts:173`) não têm veredito nem `stopKind`; a UI protótipo trata `ArmesEvent` com `switch` exaustivo (`src/core/types.ts:85-89`); `BenchState` (`src/projects/store.ts:16`) não tem "não se aplica" nem "esperando dependência"; `Ask.kind` é união fechada. Cada item que acrescenta um desses toca núcleo, SSE, `desktop/renderer` e `ui/`.

**P7. Modo demo.** O chefe do demo lê por regex o texto do contexto e do aviso de fim (`src/core/demo.ts:60-84, 101-111`), e o agente do demo só grava, relê e roda `cat` (`demo.ts:296-319`). INC-01, CONT-02, CONT-04, CONT-05, CHEF-14, EXEC-07 e VERI-02 mudam esses textos ou exigem ferramentas de conclusão, e nenhum item diz como o demo continua de pé. Sem isso, o demo para de encadear bancadas ou nunca conclui uma.

**P8. Paridade app × bench.** Hoje o app oferece os mesmos esquemas do bench, com teste (`test/profile.test.ts:17-21`). INC-31, ECON-10 e o braço D de ECON-07 mudam descrições ou esquemas no app. Pode ser o certo, mas quebra a premissa de levar ao app o que o bench mediu (`README.md:140`), e a 9.2 não tem decisão sobre isso.

**P9. Dependência de `git`.** Snapshot e diff usam o `git` do PATH (`src/workbench/git-snapshot.ts:88-95`); sem ele o manager só avisa "snapshot indisponível" (`manager.ts:2307`). VERI-04, VERI-09, CONT-04 (arquivos do handoff), EXEC-05, EXEC-08, CHEF-17, CONT-17 (gatilhos do mapa) e ECON-03 (retrabalho por arquivo) supõem snapshot. Cada portão precisa cair em `inconclusivo` sem git, nunca em "passou" ou "sem mudança". O bash do agente já procura o Git for Windows (`src/agent/bash-path.ts:4-17`), então o risco é baixo, mas o código precisa tratar.

**P10. Teto de custo por execução.** `stop.maxUsd: 0.50` (`armes.config.yaml:96`) vale em cada passo de bancada, porque `limitesDaBancada` só troca turnos e tempo (`src/core/config.ts:71-77`). Os níveis "sem teto de custo" (decisão 2 do dono) e a Forte com passadas extras não dizem o que acontece com esse teto.

**P11. TypeScript em tempo de execução.** EXEC-18 (Onda 1) precisa do parser; a D25 só decide na Onda 3, e o núcleo empacotado leva só dependências de produção (`desktop/scripts/stage-core.mjs:45-56`).

**P12. Captura só no desktop.** VERI-11, VERI-12 e o smoke de CHEF-18 dependem da ponte `ARMES_CAPTURA_URL` (`src/projects/imagens.ts:6-7`); no modo servidor e nos testes não há captura.

**P13. Esforço.** Com P3, P4 e P6, a Onda 0 dificilmente cabe em "1 a 2 semanas" (`PLANO-MESTRE.md:295`); inferência: INC-04 e INC-21 sozinhos tocam núcleo, manager, store e telas.

## 4. O que falta no plano

**F1. Item "motor de cartões pós-execução"**, antes de INC-04 e INC-21: `Ask.kind` novos, `decide` genérico por tipo, `reconcile` que reabre cartão de bancada parada (com ou sem fases), `pending` e testes pela porta pública. Esforço M.

**F2. Item "abrir pasta existente"**, antes de E0 e DESC-15: seletor de pasta no desktop, confiança explícita do usuário, `.armes/` e `.gitignore` num repositório que não é do Armes (hoje `ensureGitignore` só acrescenta `.armes/`), snapshot de repositório grande, `create()` sem pasta nova e sem `README.md`, e permissões. Hoje `create()` sempre cria pasta vazia (`manager.ts:482-579`).

**F3. Item "evolução do esquema do `bancada.yaml`"**: lista dos campos novos com carregador, `CAMPOS_BANCADA`/`CAMPOS_AGENTE`, formulário do editor, `versao` e compatibilidade com `versaoFixa`, e um teste que falhe quando um campo do carregador faltar no editor.

**F4. Migrações de estado gravado**: `TarefaFase.feita` para `estado`; ids de fase da Front-end (DESC-02); `b.decisions` para `project_decisions` (CONT-03); colunas novas em `projects` (`verificacao`, `ciclo`, hash de comandos) e em `runs` (veredito, `stopKind`); `produto` em projetos existentes (DESC-01). Cada uma com leitura tolerante do formato antigo, como `src/projects/store.ts:195-201` já faz.

**F5. Plano do modo demo**: para cada protocolo novo (`aprovar`/`resposta`, `concluir_tarefa`, `verificar`, `relatar_parecer`, handoff, cartão de nível), o roteiro do demo e um teste de ponta a ponta no demo.

**F6. Política do `maxUsd` por execução diante dos níveis** (P10), como decisão do dono na 9.2.

**F7. Decisão do dono sobre a divergência app × perfil medido** (P8), e uma medição do app com a descrição nova contra a v17 antes de chamá-la de padrão.

**F8. Contrato de versão entre núcleo e telas**: `RunInfo`, eventos e `Ask` novos chegam a `desktop/renderer` (`core-link.js:92`; `global-chat.js:336, 466, 854`) e a `ui/`; o plano não diz quem atualiza as telas nem como a tela antiga reage a `kind` desconhecido.

**F9. Escolha de bancadas na criação**: o usuário já escolhe as bancadas (`escolhidas`, `manager.ts:530-532`); DESC-01 e DESC-16 decidem bancadas sozinhos sem dizer o que vale quando a escolha do usuário foi outra.

**F10. Pontos de injeção para teste** no `ProjectManager`: snapshot (ECON-17) e captura (VERI-11), sem os quais os testes de fluxo dependem de git real e do Electron.
