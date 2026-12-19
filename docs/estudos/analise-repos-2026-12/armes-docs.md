# Armes: documentação x código e decisões do projeto

Escopo: README.md, HANDOFF.md, HANDOFF-PROGRESSO.md, HANDOFF-ANTIGRAVITY.md, DIVISAO-CONTAS.md, todos os `docs/*.md`, `docs/pesquisa/areas-restantes-do-harness.md`, `docs/ui/*`, `bench/README.md`, `bench/RESULTADOS.md`, `desktop/README.md` e as memórias do projeto (`C:/Users/breno/.claude/projects/C--Users-breno-Projects-armes/memory/*.md`). Cada afirmação de comportamento importante foi conferida no código com grep/leitura (`src/`, `bancadas/`, `tecnicas/`, `workflows/`, `armes.config.yaml`, `test/`). Estado do repositório: branch `main` em `1405cec` (14/12/2026), igual a `origin/main`; `base-harness` parada em `52ae2f7` (08/12).

Marcas: **[conferido]** = li no código; **[inferência]** = conclusão minha, não testada.

---

## 1. Resumo do escopo: o que existe e como funciona de ponta a ponta

### 1.1 A documentação, por geração

A documentação tem três "camadas de tempo" que nunca foram reconciliadas:

1. **03/12 a 07/12, fase de núcleo e bench** (conta A na nuvem): `HANDOFF.md` (v3, plano T7 a T28 e as 10 decisões do Breno), `HANDOFF-PROGRESSO.md`, `DIVISAO-CONTAS.md` (duas contas, contrato da UI antiga `ui/`), `docs/PARIDADE.md` (25 recursos do Claude Code, lacunas L1 a L12), `docs/IMPLEMENTACAO.md`, `docs/RELATORIO-TCC.md` (gerado em 03/12), `docs/GRAFO.md`, `docs/PROVEDORES.md`, `docs/PERMISSOES.md`, `docs/NUCLEO.md` (06/12), `docs/CLAUDE-CODE-POR-DENTRO.md`, `docs/ESTUDOS-ANALISE.md`, `docs/ARQUITETURA-REVISAO.md` (07/12), `docs/RESILIENCIA.md`, `docs/pesquisa/areas-restantes-do-harness.md`, `docs/ui/PESQUISA-STACK.md`.
2. **07/12 a 08/12, virada para v17 e bancadas**: `README.md` reescrito (9e066d3), `HANDOFF-ANTIGRAVITY.md`, `docs/DESENHO-VERIFICADORES.md` (proposta sem código), merge da `base-harness` na `main` (bc6eaf3).
3. **08/12 a 14/12, produto** (projetos, chefe, bancadas, fases, app de desktop): `docs/API.md`, `docs/BANCADAS.md`, `docs/TECNICAS.md`, `docs/ARTEFATOS.md`, `docs/ATUALIZACOES.md`, `docs/PONTE-DESKTOP.md`, `desktop/README.md`. Esses são os mais fiéis ao código atual; os da camada 1 e o README descrevem um Armes que já não existe em vários pontos.

O índice `docs/README.md` só conhece a camada 1 (não lista API, BANCADAS, TECNICAS, ARTEFATOS, NUCLEO, GRAFO, PROVEDORES, RESILIENCIA, DESENHO-VERIFICADORES etc.) e aponta para arquivos de `docs/ui/` que nunca foram criados (ROTEIRO-ENTREVISTA, DESCOBERTA, MAPA-DE-TELAS).

### 1.2 O fluxo real de ponta a ponta (como o código faz hoje)

1. **App**: `desktop/` (Electron 45.3.1) serve o design de `design/catalogo/components/app/` e sobe o núcleo (`src/server/main.ts`) como processo filho com token local (`docs/PONTE-DESKTOP.md`, `desktop/README.md`). A UI antiga `ui/` + `electron/main.ts` ainda existe e é o que `npm run app` abre.
2. **Chat global** (`src/projects/global.ts`): fora de projetos, só ferramentas de leitura (`listar_projetos`, `consultar_chefe`, `consultar_custos`) e `repassar_ao_chefe` com Confirmar. Bate com a memória "chat global consulta os chefes".
3. **Chefe do projeto** (`src/projects/chefe.ts`, `orquestracao.ts`, `manager.ts`): cada mensagem do usuário vira **uma chamada de texto única** (`Session.send`, `src/core/session.ts:702-735`) com `system` = `systemDoChefe` + `prompt` = resumo de estado (bancadas, decisões, pendências, custo) + as últimas 8 falas (cada uma cortada em 600 caracteres, `session.ts:354-357`) + a mensagem. Sem ferramentas. A resposta pode trazer blocos ```bancada (até 3) que o manager transforma em `startBench`; ou começar com `TAREFA:`, que abre `workflows/plan-and-build.yaml`. Quando uma bancada iniciada pelo chefe termina `done`, o chefe recebe `avisoDeFim` e decide a próxima (até 6 avisos seguidos).
4. **TAREFA** (`workflows/plan-and-build.yaml`): Planner (heavy, `tools: read`, 6 turnos, plano de no máximo 6 passos, sem perguntas ao usuário) → aprovação humana → Implementer (light, `tools: true`, **12 turnos**, sem `check`, sem revisor) → fim.
5. **Bancada** (`benchWorkflow`, `src/projects/manager.ts:2601-2637`): um grafo de **um nó só**, com o agente principal (ou o agente do passo da fase), `writePaths` = `gravarEm`, `check` só se uma técnica `verificador` com `comando` estiver ligada. Snapshot git da pasta antes e depois (`src/workbench/git-snapshot.ts`). Ao terminar `done`, todas as etapas viram feitas (`manager.ts:2027`) e o chefe é avisado.
6. **Bancada com fases** (só Front-end, `bancadas/front-end/bancada.yaml`, `src/projects/fases.ts`): designer (papel planejador = heavy) conduz Referências, Design system, Animações, Fluxo; infra-front a Infraestrutura; designer o Resumo e `definir_tarefas`; implementador as 4 fases de implementação, uma tarefa por execução. Ferramentas `perguntar`/`concluir_fase`/`definir_tarefas`. Depois de cada entrega com `verificar: true`, o `verificador-design` (outro fabricante, `outroProvedorQue`) responde `VEREDITO: aprovado | corrigir`; até `MAX_RODADAS = 2` correções (`fases.ts:19,172`); depois disso o cartão vai ao usuário mesmo sem aprovação. O plano `plano/front-end.md` é a memória entre execuções.
7. **Laço do agente** (`src/agent/loop.ts`, `runAgentLoop`), chamado por `Session.toolTask` (`session.ts:~1015-1180`): perfil `AGENT_PROFILE_V17` (`src/agent/profile.ts`) com ferramentas ricas e de paridade, corte em 30 mil caracteres com spill em `.scratch/`, bloco `<ambiente>`, `verifyBeforeStop: 4` (só em nós que gravam), prefixo estável, repetição de turno em falha de infraestrutura, timeout de stream, checkpoint por turno, fila offline. `runCheck` (`session.ts:1187-1198`) roda o `check` do nó fora do controle do agente, até `maxAttempts`; esgotado, **o nó termina `ok` mesmo com o check falhando** (fixado em teste, `test/nucleo-tools.test.ts:433`).
8. **Técnicas** (`src/tecnicas/registry.ts`, `tecnicas/*/tecnica.yaml`): quatro embutidas (`perfil-v17`, `ferramentas-ricas`, `verificar-antes-de-parar`, `plano-e-execucao`), mais o ECC curado (`bancadas/ecc/` com `manifest.json`). Medição por execução em `metricas_execucoes`/`metricas_tecnicas`, com `sucesso = run.status === "done"` (`manager.ts:1424`). Promoção manual.

---

## 2. Pontos fortes (preservar)

1. **Cultura de medição honesta e registrada**: real × simulado × estimado em toda tabela, IC, ameaças à validade, "pós-hoc" declarado, e registro do que não funcionou (v7, v8, v10, v13 a v16, v18, v19) no README e em `bench/vs-claude-code/RODADAS.md`. Isso é raro e é o ativo mais valioso do projeto.
2. **Lições medidas viraram código, não prosa**: v17 corrigiu o ambiente (timeout 120 s em `src/agent/permissions.ts:88`, `timeout_ms`, `replace_all`, spill em `.scratch/`, `<ambiente>`), e o `test/profile.test.ts` amarra o perfil do app ao `armesOptions("v17")` do bench (parcialmente, ver I-03).
3. **Execução zero para conteúdo importado** implementada de ponta a ponta: `src/workbench/ecc-sanitizer.ts`, manifesto sha256 em `bancadas/ecc/manifest.json`, técnicas lidas como dados, MCP de proposta nasce desligado e exige confirmação explícita (`docs/TECNICAS.md`, `docs/API.md`).
4. **Promoção sempre humana**: propostas `propor_skill/agente/comando/mcp` ficam pendentes em `propostas.json`; versionamento de bancada com `versaoFixa`; técnica nova entra como outro id para comparar.
5. **Modelo de bancada respeita a decisão do dono**: definição fora do projeto (`bancadas/` + `<dados>/bancadas`), instância em `project_benches`, `chefe` recusado dentro de bancada (`src/workbench/bancada.ts`). Chat global só lê e repassa com confirmação.
6. **Grafo declarativo com validador forte** (`src/core/graph/validate.ts`, ciclos sempre limitados, `rota-sem-else`, `chave-dupla`), checkpoint e retomada; resiliência P0 a P3 implementada e testada com caos (`docs/RESILIENCIA.md` §6, `test/resiliencia.test.ts`).
7. **Descoberta em fases do Front-end** já materializa boa parte do que o dono quer: uma pergunta por vez, opções com recomendação, plano como memória, aprovação por fase, verificador de outro fabricante com lista explícita de AI slop (`bancadas/front-end/guias/design-verificacao.md`), capturas de tela da página inteira.
8. **Permissões sérias e documentadas como "não é sandbox"** (`docs/PERMISSOES.md`), snapshots git em repositório sombra sem hooks executáveis.
9. **Documentos de diagnóstico de alta qualidade**: `docs/ARQUITETURA-REVISAO.md` e `docs/DESENHO-VERIFICADORES.md` já contêm o desenho certo de verificação (critério executável como porteiro, juiz só como desempate, `onFail: fail`, replay grátis sobre as 96 soluções gravadas).

---

## 3. Inconsistências encontradas

Formato: **ID. Título** (tipo, severidade). Descrição. Evidência. Sugestão.

### I-01. O check de nó "aprova em silêncio" e alimenta o chefe e as métricas como sucesso (bug provável / lacuna de fluxo, ALTA)
Quando o `check` esgota as tentativas, `runCheck` devolve `null` e o nó termina `ok`; a execução vira `done`; o manager marca todas as etapas como feitas, avisa o chefe para seguir para a próxima bancada e grava `sucesso = true` na métrica da técnica. O próprio `docs/DESENHO-VERIFICADORES.md` §1 aponta isso como defeito, mas o desenho (contrato, `gate`, `onFail`) não foi implementado.
Evidência: `src/core/session.ts:1190` (`if (n >= max) return null;`); `test/nucleo-tools.test.ts:433` (teste "o agente encerra mesmo com a conferência falhando"); `src/projects/manager.ts:2027` (`b.steps = b.steps.map((s) => ({ ...s, done: true }))`), `:2029` (aviso ao chefe em `done`), `:1424` (`sucesso: run.status === "done"`); `docs/GRAFO.md` última seção ("o agente encerra mesmo assim").
Sugestão: implementar os passos 1 a 4 do `DESENHO-VERIFICADORES.md` §4 (custo de API zero): veredito `pass|fail|inconclusive` gravado na execução; `onFail: fail` como padrão para `contract`; aviso ao chefe só em `pass`; `sucesso` da métrica = `done && veredito != fail`.

### I-02. Skills do ECC nunca chegam com o corpo ao agente; o prompt manda "pedir pelo nome" sem ferramenta para isso (prompt-vs-código, ALTA)
`promptDoAgente` põe só nome e descrição das skills e escreve que o agente pode pedir o conteúdo pelo nome. Não existe ferramenta para isso; `SkillLoader.load()` nunca é chamado no código; e o `read_file` do agente é confinado à pasta do projeto, enquanto as skills ficam em `bancadas/ecc/skills/` (fora dela). Na prática, as 10 skills curadas são uma linha de descrição cada.
Evidência: `src/workbench/bancada.ts:369` ("peça o conteúdo pelo nome quando precisar"); grep por `.load(` em `src/` sem resultado; ferramentas extras existentes: `apresentar_artefato, capturar_tela, concluir_fase, definir_tarefas, perguntar, rodar_comando, ver_imagem` (nenhuma de skill); `src/workbench/loader.ts:150` define `load` com orçamento.
Sugestão: ferramenta `ler_skill(nome)` que chama `loader.load` (com orçamento fixo e o sanitizador), ou carregar o corpo das skills do agente da vez no `system` (estável, entra no prefixo em cache). Medir antes/depois em uma bancada.

### I-03. "v17 portada para o app" só em parte: raciocínio medium e 80 turnos não valem no app; light do app nem é Haiku (doc-vs-código, ALTA)
O README §"O que o app ainda não faz" diz que o app não usa a v17; o código já usa o perfil (ferramentas, corte, verificação), então o texto está desatualizado. Mas a porta está incompleta de um jeito que os docs não dizem: (a) `AGENT_PROFILE_V17.defaultReasoning = "medium"` nunca é aplicado; o raciocínio vem do `tier` em `armes.config.yaml` (`light: minimal`, `medium: low`), e a v6/v12 mediu +17 pontos justamente com medium; (b) o perfil tem 30 turnos, a v17 do bench tem 80, e o teste de paridade não compara turnos; (c) o `plan-and-build.yaml` fixa `maxTurns: 12` no Implementer, sobrepondo o perfil; (d) o nível `light` do app é `deepseek/deepseek-v4.1-flash`, enquanto todos os números do README são com Haiku 5.5.
Evidência: `src/agent/profile.ts:27` (`defaultReasoning: "medium"`); grep `defaultReasoning` só em `profile.ts` e `tecnicas/registry.ts:148`; `src/core/llm.ts:270` (`reasoning = ... this.cfg.tiers[tier].reasoning`); `armes.config.yaml:20-28`; `bench/vs-claude-code/armes-config.ts:16` (`maxTurns: 80`); `test/profile.test.ts` (sem `maxTurns`); `workflows/plan-and-build.yaml:44` (`maxTurns: 12`); `README.md:45` e `:49` ("Todos os números abaixo são com o Haiku 5.5").
Há ainda duas diferenças que nenhum doc cita: (e) a v17 do bench herda da v1 uma frase no `system` mandando rodar os testes depois de editar e ler esqueleto e testes antes de implementar, e herda da v5 a regra "não encerrar sem ter gravado arquivo"; no app o `system` é o do nó e o `toolTask` passa `requireWrite: false`; (f) o `test/profile.test.ts` afirma que `defaultReasoning` bate com o bench, o que dá falsa segurança, já que esse campo não é usado em tempo de execução. Na rodada 10 (`bench/vs-claude-code/RODADAS.md`, 08/12) a v17 foi remedida só pelo caminho do bench (`live.ts`): o próprio texto diz que o `toolTask` do app não foi medido com modelo real.
Evidência adicional: `bench/vs-claude-code/armes-config.ts:19` (v1 acrescenta a frase ao `BASE_SYSTEM`) e comentário da v5; `src/core/session.ts:1092` (`requireWrite: false`); `test/profile.test.ts:13`.
Sugestão: aplicar `reasoning` do perfil no `agentDriver` quando o nó tem ferramentas (ou documentar que o tier manda e mudar o tier), alinhar turnos e acrescentar ao `test/profile.test.ts` (turnos, `requireWrite`, texto de sistema); registrar que o perfil foi medido só com Haiku e medir o app com o modelo light real antes de chamar de "padrão medido".

### I-04. `defaultReasoning` aceito e validado na técnica `perfil-agente`, mas ignorado (config morta, MÉDIA)
A técnica `perfil-v17` declara `defaultReasoning: medium`, o registro valida o valor, e o núcleo não usa. `docs/TECNICAS.md` e `docs/API.md` admitem "é ignorado", mas o manifesto da técnica diz que ela espelha o perfil "usado hoje por todo agente com ferramentas".
Evidência: `tecnicas/perfil-v17/tecnica.yaml:2` e `parametros.defaultReasoning`; `src/tecnicas/registry.ts:148`; `docs/TECNICAS.md:50`.
Sugestão: ou ligar (ver I-03) ou remover o parâmetro do esquema e do manifesto, para a técnica medida ser exatamente o que roda.

### I-05. `routing.policy: light-first` na config não é lido por nada; o app não usa o roteador nem a cascata (config morta / doc-vs-código, MÉDIA)
`armes.config.yaml` descreve o "nível inicial do Commander: light-first ... escala quando o verificador falha". `ArmesConfig` não tem `routing`; nenhum arquivo de `src/` fora de `src/commander/` lê isso; o app importa só `runCascade`, usado apenas no workflow opt-in `plan-implement-cascade.yaml`. O README admite que o roteador não é chamado, mas a config e `HANDOFF-PROGRESSO.md` (T2: "ArmesConfig ganhou o bloco routing.policy") dizem o contrário. Pior para a economia: o papel define o nível nas bancadas (planejador = heavy = Opus com raciocínio high), então a descoberta do Front-end roda no modelo mais caro.
Evidência: `armes.config.yaml:104-109`; `src/core/types.ts:~318-330` (sem `routing`); imports de `commander/` só em `src/agent/router.ts:2` e `src/core/session.ts:10`; `src/workbench/bancada.ts:24` (`planejador: { tier: "heavy" ...}`).
Sugestão: remover o bloco da config ou ligá-lo de verdade; decidir com o dono qual nível cada papel usa por padrão (a lição "barato primeiro" foi medida em tarefas de código, não em descoberta de design).

### I-06. Agentes não principais (verificador, revisor) estão nas definições e nunca rodam; a skill anti-slop de código fica só neles (config morta, ALTA)
Nas bancadas finas só o agente principal roda (`benchWorkflow` escolhe o principal). `docs/API.md` §"O que ainda não existe" admite, mas `docs/BANCADAS.md` afirma que "o verificador entra onde há contrato... (API, Firmware)". Consequência direta para o objetivo do dono: a skill `08-code-review-anti-slop` só está nos revisores (API, Front-end), e a `04-api-security-owasp` só no verificador/revisor da API: nenhuma delas chega a um agente que executa. No Front-end, o agente `revisor` também nunca é chamado pelas fases.
Evidência: `src/projects/manager.ts:2602` (`|| def.agentes.find((x) => x.principal)`); `bancadas/api/bancada.yaml:34-45`; `docs/BANCADAS.md:41`; `docs/API.md` "O que ainda não existe", item 1.
Sugestão: ou rodar o verificador/revisor como segundo nó do grafo da bancada (com orçamento e só leitura), ou tirá-los das definições até existirem; enquanto isso, mover a skill 08 para o principal.

### I-07. Nenhuma bancada embutida tem verificação executável; a técnica `verificar-antes-de-parar` é só prosa (lacuna de fluxo, ALTA)
Nenhum `bancada.yaml` liga `tecnicas:`; a técnica `verificador` embutida não tem `comando`, então nunca vira `check`, só uma frase no `system` ("Antes de encerrar (verificador da bancada): ..."). O bench mostrou que regra em prosa no prompt não move o ruído (4 tentativas). A verificação real de toda bancada é o `verifyBeforeStop` (qualquer bash conta) mais, no Front-end, o juiz de design.
Evidência: grep `tecnicas` em `bancadas/*/bancada.yaml` vazio; `tecnicas/verificar-antes-de-parar/tecnica.yaml` (só `regra` e `maxTentativas`); `src/projects/bancada-config.ts:114-121` (só vira `check` se houver `comando`); `src/projects/manager.ts:2606`.
Sugestão: contrato padrão por bancada no YAML (`test`, `cmd`, `files.unchanged: [test/]`) como no §3 do `DESENHO-VERIFICADORES.md`; build + testes no Front-end; `tsc`/testes na API.

### I-08. A regra `verifyBeforeStop` padrão ainda tem os furos apontados em 07/12 (bug provável, MÉDIA)
No modo padrão (sem `verifyResult`), qualquer bash zera `dirty` (até `ls`), um bash recusado ("erro: bloqueado...") não conta como falha e o tempo esgotado (`[exit null]`) também não. `testPassed`, mais estrito, só é usado no `verifyResult` (v18, não adotada) e no `runCheck`. Como a v18 não ganhou no bench, a decisão de manter é medida, mas nenhum doc atual diz que os furos continuam no app.
Evidência: `src/agent/loop.ts:335` (`if (c.name === "bash") { dirty = false; lastBashFailed = /\[exit [1-9]/ ...`); `docs/ARQUITETURA-REVISAO.md` §2.3.
Sugestão: corrigir só os dois casos de falso positivo (recusa e tempo esgotado contam como falha) sem trocar o critério inteiro, e medir com o replay barato.

### I-09. Memória do projeto (CLAUDE.md/AGENTS.md): código existe, não está ligado (doc-vs-código, ALTA)
`src/workbench/project-context.ts` (`loadProjectContext`, com lista de bloqueio) nunca é importado. `docs/PARIDADE.md` linha 2 diz "NÃO TEM, grep vazio" (evidência velha, conclusão ainda verdadeira na prática). A decisão de 16/12 (memória nativa em TS) ainda não tem implementação; o que faz o papel de memória hoje é o `plano/front-end.md` (só Front-end) e o resumo de estado do chefe.
Evidência: grep `loadProjectContext` só em `src/workbench/project-context.ts`; `docs/PARIDADE.md:20`; `memory/armes-decisoes-fluxo-dev.md`.
Sugestão: ligar `loadProjectContext` no prefixo estável dos agentes e do chefe (teste em `test/cache-prefix.test.ts`), e criar a memória de projeto (índice curto + arquivos) seguindo a decisão de 16/12.

### I-10. O chefe esquece: 8 falas de 600 caracteres e prefixo que muda a cada mensagem (lacuna de fluxo / economia, MÉDIA)
O chefe recebe só as últimas 8 falas, cada uma cortada em 600 caracteres. O `prompt` começa com o resumo de estado (que inclui o custo, que muda sempre) antes do histórico, então nada além do `system` é reaproveitado do cache entre mensagens [inferência sobre o efeito no custo; a estrutura está conferida]. O bench mostrou que injetar orçamento a cada turno quebrou o cache (2,8x o custo).
Evidência: `src/core/session.ts:354-357` (`clip(text, 600)`, `length > 8`), `:702` e `:724` (`prompt: \`${context}...${history}...\``); `src/projects/chefe.ts` `textoDoResumo` (linha "Custo real até agora").
Sugestão: histórico como mensagens reais em ordem estável e o estado dinâmico no fim (como a correção de T1); decisões e pendências persistidas numa memória do projeto em vez de depender da janela de 8 falas.

### I-11. `README.md` descreve a interface e o estado antigos (doc-vs-código, MÉDIA)
O README diz que a tela é `electron/` + `ui/` "feita em paralelo", e a linha do tempo termina em 08/12. O app real é `desktop/` + `design/catalogo/components/app/` (projetos, chefe, bancadas, fases, artefatos, atualizações), com 92 commits desde então. "Próximos passos" item 1 (portar v17) está quase feito e item 6 (lacunas) parcialmente resolvido (snapshots, MCP, skills), sem registro.
Evidência: `README.md:29`, `:31-39`, `:45`, `:138-147`, `:159`; `scripts/launch.mjs:2` ("app de desktop do design novo, pasta desktop/"); `git log --oneline base-harness..main | wc -l` = 92.
Sugestão: reescrever o README em torno do produto atual (projeto → chefe → bancadas → verificação), mantendo a seção de técnicas medidas.

### I-12. `docs/PARIDADE.md` está desatualizado em pelo menos 7 linhas (doc-vs-código, MÉDIA)
Linhas 5 e 6 (permissões "não ligado ao app", "sem troca em tempo de execução"): hoje há `policyForMode` com 4 modos trocáveis. Linha 13 (MCP "NÃO TEM, grep vazio"): existe `src/tecnicas/mcp.ts` e o tipo de técnica `mcp`. Linha 14 (skills "só sintético"): há `loader.ts`, ECC e skills do usuário. Linha 19 (checkpoints "NÃO TEM"): há `git-snapshot.ts` com restaurar por bancada. Linha 7/8 (retomada, fila): sessões e fila existem desde 06/12. Linha 1 (plano às cegas): o Planner do `plan-and-build` lê a pasta. Continuam verdadeiras: hooks (12), compactação no laço real (17), memória (2 e 3).
Evidência: `docs/PARIDADE.md:20-37`; `src/core/session.ts:561,1202` (`policyForMode`); `src/tecnicas/mcp.ts`; `src/workbench/git-snapshot.ts`.
Sugestão: refazer a tabela com a coluna "estado em 16/12" e manter só L2, L6, L9, L10, L11 e L12 como lacunas.

### I-13. `docs/NUCLEO.md` e `docs/PERMISSOES.md` com números velhos (doc-vs-código, BAIXA)
NUCLEO diz `maxTurns` padrão 12, corte de 12.000 caracteres e que a retomada refaz o nó inteiro; hoje são 30 turnos (perfil), 30 mil caracteres e checkpoint por turno (RESILIENCIA P2). PERMISSOES diz bash com padrão de 25 s; hoje é 120 s.
Evidência: `docs/NUCLEO.md:92`, `:138`, `:140`; `docs/PERMISSOES.md:25`; `src/agent/permissions.ts:88` (`timeoutMs: 120_000`).
Sugestão: corrigir os números e apontar para `src/agent/profile.ts` como fonte única.

### I-14. `docs/IMPLEMENTACAO.md` diz que grafo e provedores "não estão implementados" (doc-vs-código, BAIXA)
A tabela de componentes marca "Motor de grafo com paralelismo e junção" e "Perfis de provedor" como não implementados, e a seção 8 lista o runner real como pendente; os três existem (T9, T12, rodadas no PC).
Evidência: `docs/IMPLEMENTACAO.md:55-56` e seção 8; `src/core/graph/`, `src/providers/`.
Sugestão: atualizar ou marcar o documento como histórico (03/12).

### I-15. `HANDOFF-ANTIGRAVITY.md` lista como "faltando" o que já foi feito (doc-vs-código, BAIXA)
Diz que nenhum arquivo do Antigravity é importado, e que faltam `writePaths`, `loader.ts`, `manifest.json` e `git-snapshot.ts`. Todos existem e estão em uso desde 746ec0c; o que falta de verdade é `src/workbench/verificadores/` (não existe).
Evidência: `HANDOFF-ANTIGRAVITY.md:7-15,19-23`; `ls src/workbench` (bancada, biblioteca, ecc-sanitizer, git-snapshot, loader, project-context).
Sugestão: fechar o arquivo com uma seção "estado em 16/12" ou movê-lo para `docs/historico/`.

### I-16. Regras de git dos docs e da memória contradizem a prática (doc-vs-código / decisão pendente, MÉDIA)
`HANDOFF.md` §2.2, `HANDOFF-PROGRESSO.md:3`, `DIVISAO-CONTAS.md` §5 e a memória `armes-fluxo-git-resiliencia.md` dizem "commit direto na `base-harness`, nunca na `main`". Desde o merge de 08/12 todo o trabalho vai para a `main` e é enviado (`main` = `origin/main`), e a `base-harness` está parada. O critério de merge da T24 (decisão 7 do HANDOFF) virou letra morta.
Evidência: `git rev-list --left-right --count main...origin/main` = 0/0; último commit de `origin/base-harness` em 08/12; `HANDOFF.md:22`.
Sugestão: pergunta ao dono (seção 5); depois atualizar a memória e os handoffs.

### I-17. `HANDOFF.md`, `HANDOFF-PROGRESSO.md` e `DIVISAO-CONTAS.md` descrevem um modelo de duas contas e a UI `ui/` que não é mais o app (duplicação / doc desatualizado, BAIXA)
`HANDOFF-PROGRESSO.md:3` diz "Plano atual: HANDOFF.md (v2)" (o arquivo é v3); "Pendências: nada foi commitado"; T19 a T21 previam `docs/ui/DESCOBERTA.md` e `MAPA-DE-TELAS.md`, que não existem (o design foi feito em `design/catalogo`). DIVISAO-CONTAS pede `default: return s` no reducer de `ui/src/state.ts`, um front que já não é o produto.
Evidência: `HANDOFF-PROGRESSO.md:3`; `docs/README.md` (linha de `ui/`); `ls docs/ui` = só `PESQUISA-STACK.md`.
Sugestão: congelar os três como histórico e criar um único `ROTEIRO.md` vivo (seção 4 deste relatório pode ser o ponto de partida).

### I-18. `docs/BANCADAS.md` descreve a Front-end com elenco e skills antigos (doc-vs-código, BAIXA)
A tabela diz "implementador (principal), revisor" e skills 05/06 e 08/10. A definição atual (versão 2) tem designer, infra-front, implementador, verificador-design e revisor; o revisor nunca roda (I-06).
Evidência: `docs/BANCADAS.md:33`; `bancadas/front-end/bancada.yaml` (`agentes:`).
Sugestão: gerar essa tabela a partir dos YAML (script), para não divergir de novo.

### I-19. `docs/DESENHO-VERIFICADORES.md` continua "proposta, sem código" e as 5 perguntas ao dono estão sem resposta (lacuna de fluxo, ALTA)
Nada de `src/workbench/verificadores/`, `Contract`, `$gate` ou `onFail` existe; o único `onFailure` é de `parallel`. O padrão da cascata no app continua `verify: "judge"`, o oposto do que o FUNIL mediu.
Evidência: grep `contract|\$gate|onFail` em `src/` só acha `onFailure` (`src/core/graph/types.ts:100`) e `contract` do `multi.ts`; `src/core/session.ts:1288` (`cd.verify ?? "judge"`); `src/core/types.ts:339`.
Sugestão: é o item de maior alavanca do roteiro de verificação; passos 1 a 6 custam ~US$ 0,30.

### I-20. O verificador de design é um juiz LLM como porteiro, sem medição de discriminação (tensão com lição medida, MÉDIA)
O bench mediu que juiz de texto como porteiro reprova 58% das soluções certas e que o verificador independente da v19 dobrou o custo sem discriminar. O `verificador-design` é juiz de modelo (com capturas, o que é diferente), bloqueia até 2 rodadas por fase e exige nota ≥ 4 em 8 critérios. Nenhum documento registra concordância com o gosto do dono ou taxa de falsos rejeites; o `HANDOFF.md` §4.5 previa calibrar o juiz com 10 a 15 pares cegos do Breno antes de usá-lo nas conclusões.
Evidência: `bancadas/front-end/bancada.yaml` (agente `verificador-design`, "Aprove só sem nenhum item de AI slop e sem nota abaixo de 4"); `src/projects/fases.ts:19,128-133,172`; `HANDOFF.md` §4.5 itens 2 e 3.
Sugestão: registrar cada parecer e a decisão final do usuário (aprovou/ajustou) e calcular a concordância; complementar com verificação determinística barata (build, console sem erro, contraste, botões sem handler).

### I-21. Agentes das bancadas finas e o Planner da TAREFA não podem perguntar ao usuário (lacuna de fluxo, ALTA)
`perguntar`/`concluir_fase` só entram em bancadas com `fases`. API, Banco de dados, Firmware etc. e o Planner do `plan-and-build` decidem sozinhos; o chefe não tem ferramentas e não faz descoberta. Isso contraria o objetivo "tirar todas as dúvidas" e a decisão de 16/12 ("perguntas só do que muda o produto, uma por vez, com opções e recomendação").
Evidência: `src/projects/manager.ts:1002` (`temFases(def) && ... ? ferramentasDaFase(...) : []`); `workflows/plan-and-build.yaml` (Planner sem ferramenta de pergunta, "máx. 6 passos").
Sugestão: oferecer `perguntar` a todo planejador/principal e ao Planner, com o formato do designer; registrar o que o agente decidiu sozinho como "suposição" visível (não existe hoje: grep `suposi` vazio; `bancadas/front-end/modelo-plano.md` só tem "Decisões" e "Pendências").

### I-22. Progresso de etapas é fictício nas bancadas finas (doc-vs-código assumido / lacuna, BAIXA)
Ao concluir, todas as etapas viram "feitas", independente do que o agente fez; o chefe e o chat global leem esse progresso como fato no resumo de estado. `docs/API.md` "Decisões assumidas" 8 admite.
Evidência: `src/projects/manager.ts:2027`; `src/projects/chefe.ts` (`progresso: { done, total }` no `textoDoResumo`).
Sugestão: etapas marcadas por ferramenta (como `definir_tarefas`) ou pelo veredito do gate.

### I-23. Continuidade entre bancadas depende de decisões soltas; a API não lê o plano do Front-end (lacuna de fluxo, MÉDIA)
`benchTask` passa ao agente as decisões do projeto e da bancada e as etapas, mas não o plano de outra bancada (por exemplo `plano/front-end.md` com fluxo e infraestrutura) nem o contrato de API já escrito [inferência: o agente pode achar os arquivos com `list_dir`, mas nada o manda ler]. O implementador do Front-end é instruído a "ligar à API pelo contrato que já existir", sem saber onde ele está.
Evidência: `src/projects/manager.ts:2647-2661` (`benchTask`); `bancadas/front-end/bancada.yaml` (prompt do implementador).
Sugestão: "artefatos de passagem" explícitos por bancada (plano, contrato, decisões) e listados no pedido de cada bancada seguinte; checagem de continuidade (ver seção 4).

### I-24. Prompt do implementador do Front-end restringe menos e mais que o `gravarEm` (prompt-vs-código, BAIXA)
O prompt diz "Não grave fora de src/, app/, public/, test/ e plano/", mas o `gravarEm` inclui `index.html`, `package.json` e o núcleo acrescenta `artefatos/**`. O agente pode recusar criar `index.html` ou `package.json` por obediência ao prompt [inferência].
Evidência: `bancadas/front-end/bancada.yaml` (agente `implementador`); `src/projects/manager.ts:2629` (acrescenta `artefatos/**`).
Sugestão: gerar a frase de escopo a partir do `gravarEm` (como já faz `benchTask` na linha "Grave só nos caminhos permitidos").

### I-25. Ordem do roteiro invertida em relação à decisão de 03/12 e ao princípio "medir antes de promover" (lacuna de processo, MÉDIA)
`HANDOFF.md` §0.1 e Fase D: bancadas "só depois que A, B e C estiverem medidas". O README §"Próximos passos" coloca o porte da v17 e a medição do app como item 1. Desde 08/12 foram construídos chefe, fases, verificador de design e o app, e nenhuma rodada de bench mediu o app (últimos commits em `bench/` de 08/12). O `docs/ARQUITETURA-REVISAO.md` §2.4 já alertava: "os 81% não valem para o Armes que o Breno vai usar".
Evidência: `git log --since=2026-12-08 -- bench` (só 818d2ff e 8a630e3); `README.md:140`.
Sugestão: uma bateria mínima do app (TAREFA e uma bancada) com o modelo light real, antes de mais funcionalidade de fluxo.

### I-26. `docs/ARQUITETURA-REVISAO.md` recomenda o verificador independente (Fase 2) que depois foi medido e reprovado, sem nota de atualização (documentos que se contradizem, BAIXA)
A revisão de 07/12 recomenda "verificação em código, com um verificador independente no fim (Fase 2)"; o README registra que a v19 custou o dobro e não discriminou (verificador apontou 23 de 40, e as apontadas passaram 18 de 23). Quem lê só a revisão tira a conclusão oposta.
Evidência: `docs/ARQUITETURA-REVISAO.md` "Recomendação" e §5 Fase 2; `README.md:108,120`.
Sugestão: nota no topo da revisão com o resultado de v17/v18/v19.

### I-27. Os textos de ferramenta e o detector de verificação própria ainda falam em `/tmp` (prompt-vs-código, BAIXA)
A descrição rica do bash diz "por exemplo em /tmp" e só é trocada por `.scratch/` quando `parity` está ligado (`parityTools` faz `replace("em /tmp", ...)`). O detector de `ownCheck` do laço reconhece `\/tmp\/`, não `.scratch/`. Com um `tool-perfil` sem `parity`, o agente volta a ser mandado para um lugar que a política nega.
Evidência: `src/agent/profile.ts` (`RICH.bash` e `parityTools`); `src/agent/loop.ts:334`.
Sugestão: trocar o texto base para `.scratch/` e o regex do `ownCheck` para aceitar os dois.

### I-28. Métrica de técnica não mede qualidade (lacuna de medição, MÉDIA)
O ciclo "adicionar → medir → comparar → promover" de `docs/TECNICAS.md` usa `taxaSucesso` = execuções que terminaram `done`. Com I-01 isso conta execuções com check falhando, com verificador de design reprovando na rodada 2 e com o usuário pedindo ajuste depois. Não há sinal de intervenção do usuário (correções, repetições), que o `HANDOFF.md` §4.4 elegeu como métrica central, e o bench também nunca mediu (`userTurns` e `userCorrections` fixos em 1 e 0, `docs/ARQUITETURA-REVISAO.md` §3.4).
Evidência: `src/projects/manager.ts:1424`; `docs/TECNICAS.md` §"Medições" e §"Ciclo".
Sugestão: gravar por execução o veredito do gate, rodadas do verificador, "Pedir ajuste" na aprovação e mensagens de correção do usuário; usar isso como sucesso.

### I-29. `docs/README.md` (índice) e `bench/README.md` desatualizados (doc desatualizado, BAIXA)
O índice não cita os 14 documentos mais novos e aponta para `docs/ui/` inexistentes. `bench/README.md` diz que o CI de Windows nunca rodou e manda ler primeiro `docs/RELATORIO-TCC.md`, que é de 03/12 e tem como "pendente" medições que já existem em `RODADAS.md`.
Evidência: `docs/README.md`; `bench/README.md` §Windows; `docs/RELATORIO-TCC.md` item 8 do resumo.
Sugestão: índice gerado; RELATORIO-TCC marcado como retrato de 03/12.

### I-30. Parecer do verificador de design sem formato (ou vazio) conta como APROVADO (bug provável, ALTA)
`lerParecer` procura a linha `VEREDITO:`; se ela não existe, aprova sempre que o texto não tiver nenhuma linha começando por "- ". Um parecer vazio, cortado, ou em prosa ("Ficou bom, mas o contraste está fraco") vira aprovação. Isso contradiz a regra adotada no juiz do núcleo, em que resposta ilegível reprova (`src/core/loop/judge.ts`, citado em `DESENHO-VERIFICADORES.md` §2.1). As notas (`NOTAS: ... N/5`) e a regra "aprove só sem nota abaixo de 4" do prompt também não são conferidas pelo código: vale só o que o modelo escreveu no veredito.
Evidência: `src/projects/fases.ts:129-133` (`const aprovado = m ? ... : !/^\s*-\s+\S/m.test(t)`); `bancadas/front-end/bancada.yaml` (agente `verificador-design`, formato e regra de nota).
Sugestão: sem `VEREDITO` legível = `corrigir` (ou "inconclusivo" com aviso no cartão); conferir as notas no código (qualquer nota < 4 ou `SLOP` diferente de "nenhum" = corrigir).

### I-31. Rodadas de correção esgotadas: a tarefa de implementação é marcada como feita e o fluxo segue (lacuna de fluxo, MÉDIA)
Nas fases de implementação, depois de `MAX_RODADAS = 2` com o verificador ainda pedindo correção, `depoisDoPasso` marca a tarefa como feita (com o parecer guardado) e já roda a próxima tarefa; o usuário só vê o parecer no cartão do fim da fase, misturado com as outras tarefas. É o mesmo padrão de "aprovar em silêncio" do I-01, agora no nível da tarefa, e acumula dívida visual entre tarefas (a tarefa seguinte parte de uma base reprovada).
Evidência: `src/projects/fases.ts:172-177` (`if (!v.aprovado && p.rodada < MAX_RODADAS) ... ; if (p.tarefa) { marcarFeita(e, p.tarefa, v.resumo); return proxTarefaOuCartao(); }`).
Sugestão: com o verificador reprovando na última rodada, parar num cartão daquela tarefa (aceitar assim, pedir ajuste, pular), em vez de seguir.

### I-32. O caminho TAREFA do chat do projeto tem teto de 8 chamadas ao modelo, menos do que o próprio workflow pede (bug provável, ALTA)
O chat do projeto (chefe) usa a configuração global, com `stop.maxIterations: 8`; cada turno de ferramenta conta nesse teto (`docs/NUCLEO.md` §4). O `plan-and-build.yaml` dá até 6 turnos ao Planner e 12 ao Implementer. As bancadas ganharam teto próprio (60) justamente porque 8 é pouco para turnos de ferramenta (comentário no código), mas o chat não. Resultado provável: uma TAREFA real para no meio da implementação com "limite de 8 iterações" [inferência sobre a frequência; o teto e a contagem estão conferidos]. A configuração do usuário (`src/ajustes`) só troca `maxUsd`, não as iterações.
Evidência: `armes.config.yaml:95` (`maxIterations: 8`); `src/projects/manager.ts:970-973` (chat com `cfg` sem `limitesDaBancada`) contra `:997-999` (bancada com `limitesDaBancada`); `src/core/session.ts:1222` (`this.guard!.record(...)` a cada turno); `src/core/guard.ts:58`; `src/ajustes/index.ts:176`.
Sugestão: aplicar à sessão do chat o mesmo teto de passo das bancadas (ou um teto por nó), e cobrir com teste de ponta a ponta no modo demo com roteiro de 10+ turnos.

### I-33. "Escopo", "Integração" e "Entrega" do projeto são rótulos, não etapas (lacuna de fluxo, MÉDIA)
As etapas do projeto são derivadas: "Escopo" fica feito assim que qualquer coisa começa; "Integração" fica "agora" quando todas as bancadas terminam; "Entrega" quando o status é `done`. Nenhum agente faz escopo, integração ou entrega, e não há verificação ao passar por elas. O chefe e o chat global leem esses rótulos como estado real.
Evidência: `src/projects/manager.ts:833-842` (`{ n: "Escopo", s: started ? "done" : "now" }`, `Integração`, `Entrega`).
Sugestão: transformar as três em fases reais do fluxo do projeto: especificação aprovada (Escopo), verificação cruzada entre bancadas (Integração) e checklist de entrega com teste de ponta a ponta (Entrega).

### I-34. `docs/ESTUDOS-ANALISE.md` trata descrições de ferramenta como "regra em prosa que não soma", ao contrário da medição (documentos que se contradizem, BAIXA)
O resumo dos artigos diz que regras em prosa, citando "prompt e descrições de ferramenta, como a v12", disputam atenção e não se somam. O README registra que as regras nas descrições foram a única regra textual que mediu ganho (+13 pontos, v11), e as instruções do projeto pedem justamente regra na descrição da ferramenta. Quem decide pelo ESTUDOS tende a tirar regras de onde elas funcionaram.
Evidência: `docs/ESTUDOS-ANALISE.md:80`; `README.md:60-61`.
Sugestão: nota no ESTUDOS separando "prosa no prompt geral" (sem efeito medido) de "regra na descrição da ferramenta" (efeito medido).

### I-35. Recomendações antigas que a medição depois derrubou continuam sem aviso (documentos que se contradizem, BAIXA)
`docs/CLAUDE-CODE-POR-DENTRO.md` recomenda, como item 4, injetar orçamento restante a cada turno; a v10 fez isso, não mudou o acerto e quebrou o cache (2,8x o custo, README). Também recomenda o texto "oráculo para RegExp, SQLite, semver", que a revisão de 07/12 classificou como sobreajuste às 3 tarefas que discriminam. `docs/IMPLEMENTACAO.md` diz que o conjunto central tem seis ferramentas incluindo `grep` (não existe: são cinco, `src/agent/profile.ts:32-38`), que o bash tem 25 s e que "ao parar, escalar" o Commander sobe de nível (no app, `cascade` com `tools` é recusado pelo validador, `docs/GRAFO.md` §1.1).
Evidência: `docs/CLAUDE-CODE-POR-DENTRO.md:48-50`; `README.md:52`; `docs/ARQUITETURA-REVISAO.md` §3.3; `docs/IMPLEMENTACAO.md:92-93,114`.
Sugestão: carimbo "superado por" no topo de cada doc de recomendação, apontando para o resultado medido.

### I-36. Lista de bloqueio do ECC duplicada em dois arquivos (duplicação, BAIXA)
`scripts/import-ecc.mjs` e `src/workbench/ecc-sanitizer.ts` mantêm cada um a sua `ECC_BLOCKLIST`. Hoje os padrões coincidem (conferido por diff), mas o `HANDOFF-ANTIGRAVITY.md` já pedia para unificar, e a técnica do usuário usa ainda um terceiro filtro no registro. Divergência futura entre importador e carregador quebraria a política de execução zero sem aviso.
Evidência: `scripts/import-ecc.mjs:21`; `src/workbench/ecc-sanitizer.ts:15`; `src/tecnicas/registry.ts:341`.
Sugestão: uma fonte única (JSON de dados lido pelos três) e um teste que compara.

### I-37. `docs/RELATORIO-TCC.md` celebra o classificador LLM (95,6%) e o README diz que classificar não discrimina (documentos que se contradizem, BAIXA)
O relatório de 03/12 mede acerto contra rótulos do autor (95,6% com Haiku); o README e o `bench/routing/RESULTADOS.md` dizem que classificar a dificuldade antes não prevê o resultado (AUC 0,50). São métricas diferentes, mas nenhum dos dois documentos explica isso, e o relatório (marcado "não edite à mão") ainda é o texto indicado em `bench/README.md` para ler primeiro.
Evidência: `docs/RELATORIO-TCC.md` resumo item 7; `README.md:76`.
Sugestão: nota no relatório: o rótulo era opinião do autor; o que importa é prever falha, e isso não funcionou.

---

## 4. Roteiro declarado x estado real

### 4.1 README "Próximos passos" (08/12)

| # | Item declarado | Estado real em 16/12 |
|---|---|---|
| 1 | Portar a v17 para `toolTask` e medir de novo | Portado em parte (ferramentas, corte, verifyBeforeStop, ambiente); **raciocínio não, turnos diferentes, TAREFA com 12 turnos** (I-03). **Não medido.** |
| 2 | Comparação justa com CC e Pi em três tamanhos | Não feito no `main` (há `base-harness-cmp` só local). |
| 3 | Atacar h6 e h9 | Não feito depois da v17. |
| 4 | Teste automático depois de cada edição | Não existe (só `check` no fim, opt-in). |
| 5 | Resiliência P1 | **Feito** (P1, P2, P3 em `docs/RESILIENCIA.md` §6); falta evento offline na UI e teste com queda real. |
| 6 | Lacunas: CLAUDE.md, modo plano, hooks, MCP, voltar arquivos, compactação | Voltar arquivos: **feito** por bancada (snapshot). MCP: **feito** como técnica stdio. Modo plano: parcial (Planner lê; modo `plan` existe). CLAUDE.md: código pronto, **não ligado** (I-09). Hooks e compactação no laço real: **não**. |
| 7 | Bancadas por tipo (web, mobile, hardware, brainstorming, arquitetura) | 7 definições; só Front-end tem fluxo de verdade; **brainstorming e arquitetura não existem** (T26 do HANDOFF). |

### 4.2 HANDOFF.md (T7 a T28) e outros roteiros

| Item | Estado |
|---|---|
| T7 cascata no workflow | feito (opt-in) |
| T8 verificador v2 | medido (fuzz: qualidade ok, custo não); **não usado no app** |
| T9 grafo, T12 provedores, T13 paridade, T15 permissões, T16 núcleo | feitos |
| T10 subagentes/multi | código existe (`src/commander/multi.ts`), sem tarefa que precise; congelado de fato |
| T11 catálogo de técnicas com ablação | virou o registro de técnicas (`docs/TECNICAS.md`), mas sem ablação real; métrica fraca (I-28) |
| T14 tarefas novas, T17 revisão de dívida | não feitos |
| T18, T22, T23, T24, T28 (comparação, famílias B e C, polyglot) | parciais/parados; família B (entrega de produto com usuário simulado) e C (sessão longa) nunca rodaram |
| T19 a T21 (entrevista, mapa de telas, UI) | substituídos pelo design em `design/catalogo` (sem os docs previstos) |
| T25 a T27 (bancadas) | iniciados antes do fim de A/B/C (I-25) |
| `DESENHO-VERIFICADORES.md` §4 passos 1 a 8 | nenhum feito (I-19) |
| `ARQUITETURA-REVISAO.md` Fase 0 (régua) | parcial: v17 feita; separação dev/teste e CC fixado não confirmados no `main` |
| `ESTUDOS-ANALISE.md` itens 1 a 18 | 2 (verify-on-stop), 12 (timeout), 13 em parte, 18 feitos; 7 (teste após edição), 8 (detectores no middleware), 14, 15 (plano reinjetado), 16 (compactação) não |
| `pesquisa/areas-restantes` §19 | 2, 3, 7, 9 feitos; 1 (edit com reparo e lint pós-edição), 5 (mapa do repositório), 6 (sandbox), 8 (memória em markdown) não |
| `HANDOFF-ANTIGRAVITY.md` §3 | 1 parcial, 2 a 4 feitos, 5 (verificadores) não, 6 (bancadas de arquitetura e back-end) não |

### 4.3 Decisões do dono ainda abertas (com origem)

- `HANDOFF.md` §8: 2 (juiz de outra família para código; para design já se escolhe por fabricante), 3 (amostra cega do Breno), 4 (aprovar a lista de slop: existe `design-verificacao.md`, sem registro de aprovação), 6 (briefings da família B), 7 (critério de merge na `main`, hoje sem sentido), 8 (recursos do CC que ele não quer), 9 (benchmarks no PC com Docker), 10 (orçamento de ablação).
- `docs/ARQUITETURA-REVISAO.md` §8: trocar a meta "90% nas 9 difíceis" por "empatar com o CC em tarefas novas com custo menor"; fixar a versão do CC; orçamento das fases 0 a 2.
- `docs/DESENHO-VERIFICADORES.md` §5: juiz pode reprovar sozinho na cascata? `onFail` padrão; liberar `cascade` + `tools`; qual juiz de desempate; quem escreve o contrato.
- `docs/PARIDADE.md`: L11 (memória automática) foi decidida em 16/12 (memória nativa em TS), mas o formato não; L12 (segundo plano), comandos de barra, worktree e modo `auto` continuam pendentes.
- Memória de 16/12: nível de verificação forte/equilibrada/econômica **perguntado ao usuário** e suposições visíveis: decididos, **sem implementação** (grep `equilibrada|econômica` vazio).
- Regras de git (I-16).

---

## 5. Princípios que qualquer mudança precisa respeitar

Extraídos dos docs e das memórias, todos ainda válidos e verificáveis:

1. **Medir antes de promover**; técnica sem ganho medido fica desligada; número sempre com n, IC e marca real/simulado/estimado; ajuste pós-hoc declarado (README §Objetivo, `HANDOFF.md` §2.5, `docs/TECNICAS.md` §Ciclo).
2. **Promoção sempre humana** (técnicas, propostas de agente/skill/MCP, versão de bancada).
3. **Execução zero para conteúdo importado** (ECC, técnicas, verificadores): só dados; tipos novos de verificador só por código TS do Armes (`DESENHO-VERIFICADORES.md` §2.2). Memória de 16/12: memória e mapa de código **nativos em TS**, sem rodar graphify ou claude-mem.
4. **Regra em código, não em prosa**; regra de ferramenta na descrição da ferramenta; corrigir o ambiente antes de escrever prompt (lições v7/v8/v13/v15, v11, v17).
5. **Cache estável**: nada dinâmico no começo do pedido; não podar o histórico; não mostrar orçamento a cada turno.
6. **Juiz LLM nunca como porteiro único** onde há critério executável; critério hard decide, juiz desempata (FUNIL, `DESENHO-VERIFICADORES.md` §2.4).
7. **Começar barato e subir por sinal de verificação**, sem classificar dificuldade antes (AUC 0,50).
8. **Bancada fora do projeto**; projeto só referencia; chefe por projeto inicia as bancadas sozinho; chefe nunca dentro de bancada; chat global só lê e repassa com confirmação.
9. **Perguntas só do que muda o produto**, uma por vez, com opções e recomendação; decisão técnica menor vira suposição visível; o usuário escolhe o nível de verificação.
10. **Reversível: decida e avise; irreversível: pergunte** (gastar API sem teto, apagar dados, publicar). Erro de infraestrutura não conta como falha do modelo.
11. **Electron fixado em 45.3.1**; "não é sandbox de SO" dito sempre.

---

## 6. Lacunas em relação ao objetivo do dono

Objetivo: guiar o desenvolvimento com fluxo estruturado e técnicas reais, tirar dúvidas, verificar e corrigir, eliminar AI slop e erros de continuidade, gastando pouco e medindo.

1. **Não há um fluxo de desenvolvimento de ponta a ponta para o projeto inteiro.** Existe uma descoberta boa só para telas. Falta a etapa que vem antes de qualquer bancada: entender o produto (visão, usuários, escopo, critérios de aceite por funcionalidade, fora de escopo) e escrever uma especificação aprovada que todas as bancadas leiam. O chefe só roteia; o Planner da TAREFA faz 6 passos sem perguntar.
2. **Critérios de aceite não existem como artefato.** Nenhum plano produz "o que precisa ser verdade" por tarefa, e nenhum nó os verifica. A recomendação da pesquisa (`plan.json` com critério por tarefa que vira o `verify` do nó seguinte, `areas-restantes` §8) e o contrato do `DESENHO-VERIFICADORES.md` seriam a espinha dessa parte.
3. **Verificação executável ausente nas bancadas** (I-07) e **aprovação silenciosa** em três lugares (I-01 no `check`, I-30 no parecer sem formato, I-31 nas rodadas esgotadas): o principal mecanismo contra erro está desligado por padrão ou cede sem avisar. O único verificador independente que roda é o de design, e não é medido (I-20).
4. **AI slop de código não é tratado**: a skill anti-slop está em agentes que não rodam (I-06) e com corpo inacessível (I-02); não há checagens determinísticas baratas (handlers vazios, `TODO`, `href="#"`, texto de exemplo, console com erro) que o `HANDOFF.md` §4.5 já listava como porteiro.
5. **Continuidade e inconsistências entre partes**: sem memória de projeto (I-09), chefe com janela curta (I-10), bancadas sem artefatos de passagem (I-23), progresso fictício (I-22). Não existe verificação cruzada "o que a API expõe x o que a tela chama x o que o plano decidiu".
6. **Dúvidas do usuário**: só o Front-end pergunta (I-21); sem registro de suposições; sem pergunta sobre o nível de verificação (decisão de 16/12).
7. **Economia não medida no produto**: descoberta em Opus por padrão (I-05), prefixo do chefe sem cache (I-10), raciocínio do perfil ignorado (I-03), nenhuma medição de custo por projeto/bancada comparada com alternativa. A métrica de técnicas não mede qualidade nem intervenções (I-28).
8. **Sem laço de correção depois da entrega**: o "Pedir ajuste" volta ao autor, mas não há "revisão final por diff" nem relatório do que mudou e por quê no fim de cada bancada (o snapshot existe, o resumo humano não).
9. **O caminho "fora de bancada" é frágil**: a TAREFA (Planner → Implementer) tem teto de 8 chamadas no chat do projeto (I-32), Planner no nível mais caro sem perguntar, Implementer com 12 turnos e sem `check`. É o caminho para tudo que as bancadas não cobrem (por exemplo, um app sem front-end ou uma correção pontual).
10. **Etapas do projeto não têm dono**: Escopo, Integração e Entrega são rótulos (I-33); não há quem verifique, ao fim, que as partes funcionam juntas e que o pedido original foi atendido.
11. **Documentação como fonte da verdade**: com metade dos docs descrevendo o Armes de 06/12, qualquer agente (inclusive os do próprio Armes, se lerem os docs) herda conclusões erradas. Falta um único documento vivo de estado e roteiro.

---

## 7. Perguntas em aberto que só o dono pode responder

1. **Branch de trabalho**: a regra "commit na `base-harness`, push só com ok, nada na `main`" ainda vale? Hoje tudo vai para a `main` e é enviado. Atualizo a memória para a prática atual ou voltamos à regra?
2. **Meta e medição**: aceita trocar "90% nas 9 difíceis" por uma meta de produto (por exemplo: projeto pequeno de ponta a ponta com N intervenções suas, zero botão morto, critérios de aceite passando) e um orçamento para medir o app (TAREFA e uma bancada) antes de mais funcionalidade?
3. **Verificação**: quer que um nó termine como falha quando o critério executável falha (`onFail: fail`), parando a passagem automática para a próxima bancada, mesmo que isso peça mais intervenção sua?
4. **Juiz de design**: o verificador de design deve continuar bloqueando a entrega (até 2 rodadas) ou só anotar o parecer para você decidir? Topa julgar às cegas alguns pares para calibrarmos?
5. **Modelos por papel**: o designer e os planejadores devem continuar no nível heavy (Opus) por padrão, ou começar no médio e subir quando você pedir/quando o verificador reprovar?
6. **Nível light**: os números medidos são com Haiku; o light do app é DeepSeek flash. Qual modelo deve ser o padrão do implementador e com qual raciocínio?
7. **Descoberta geral**: quer uma etapa de produto antes das bancadas (visão, usuários, funcionalidades com critérios de aceite, fora de escopo), conduzida pelo chefe ou por uma bancada "Produto/Arquitetura"?
8. **Agentes extras**: rodar de verdade verificador e revisor das bancadas (custa mais) ou removê-los das definições até haver medição?
9. **Lista de slop e "insumos" do HANDOFF §8**: a lista em `design-verificacao.md` está aprovada por você? E os briefings de app (família B), recursos do Claude Code que você não quer, e se o Armes pode rodar Docker no seu PC?
10. **Documentação**: posso congelar HANDOFF, HANDOFF-PROGRESSO, HANDOFF-ANTIGRAVITY, DIVISAO-CONTAS, IMPLEMENTACAO e RELATORIO-TCC como histórico e manter só README + um ROTEIRO vivo + os docs de referência (API, BANCADAS, TECNICAS, GRAFO, PERMISSOES, RESILIENCIA)?
