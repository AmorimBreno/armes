# Armes: mecanismos do núcleo (qualidade, verificação, economia, continuidade)

Escopo: o que existe em `src/agent/`, `src/core/` (guard, falhas, agent-driver, llm, session, loop/, graph/), `src/commander/`, `src/tecnicas/`, `src/ajustes/`, `src/workbench/`, seguido a partir de `src/projects/manager.ts` para saber o que o app de fato liga. Somente leitura; todas as afirmações abaixo foram conferidas no código (linhas citadas). Inferências estão marcadas como tal.

---

## 1. Como funciona de ponta a ponta

### 1.1 Caminho do app (o que roda quando o Breno usa o Armes)

1. **Chat do projeto** → `ProjectManager.chat()` (`src/projects/manager.ts:965`) cria uma `Session` (`src/core/session.ts`) com o workflow do chat (`workflows/plan-and-build.yaml`, carregado em `src/server/server.ts:174`), a persona do chefe (`systemDoChefe`, `src/projects/chefe.ts`) e o contexto do projeto (`contextText`). A config é `armes.config.yaml` passada por `Ajustes.cfgPara` (só troca modelos e `stop.maxUsd`).
2. `Session.handle()` (`session.ts:~700`) faz **uma** chamada ao modelo do chefe (nível `chatTier = "medium"`, `session.ts:427`) com: contexto + as **últimas 8 mensagens cortadas em 600 caracteres** (`remember`, `session.ts:354-356`) + a mensagem do usuário. Se a resposta começa com `TAREFA:`, roda o workflow (`execute` → `GraphRun`); senão é conversa. Blocos ```bancada na resposta são extraídos pelo manager (`src/projects/orquestracao.ts`, `extrairBancadas`) e viram `startBench`.
3. **Workflow do chat (TAREFA)**: nó `plan` (Planner, `tier: heavy`, `tools: read`, `maxTurns: 6`) → aprovação humana → nó `build` (Implementer, `tier: light`, `tools: true`, `maxTurns: 12`) → `summarize` (`workflows/plan-and-build.yaml:14-52`).
4. **Bancada** → `startBench` (`manager.ts:2209`): snapshot git sombra "antes" (`createSnapshot`, `src/workbench/git-snapshot.ts:237`), sessão própria (`benchSession`, `manager.ts:989`) com `stop` = `limitesDaBancada` (60 chamadas, 1800 s, mas **o mesmo `maxUsd: 0.50`**; `src/core/config.ts:71-75`), e workflow de **um único nó** `executar` gerado por `benchWorkflow` (`manager.ts:2601-2637`): o agente principal (ou o agente do passo, nas fases) com `tools`, `writePaths = gravarEm`, `check` (se houver técnica verificador com comando), `perfil`, `descricoes`, `maxTurns` (60/30 nas fases, senão 30 do perfil).
5. **Nó com ferramentas** → `Session.toolTask` (`session.ts:1011-1182`) roda `runAgentLoop` (`src/agent/loop.ts:240`) com:
   - perfil `AGENT_PROFILE_V17` (`src/agent/profile.ts:21-30`) mesclado com `node.perfil`;
   - ferramentas `profileTools` (descrições ricas + `timeout_ms`/`replace_all`) + extras do projeto (`rodar_comando`, MCP, `propor_*`, `perguntar`/`concluir_fase`/`definir_tarefas`, `ver_imagem`, `capturar_tela`, artefatos);
   - system = prompt do nó + `toolNote` + bloco `<ambiente>` (`buildAmbienteBlock`);
   - `truncateChars: 30000` + `spill` em `.scratch/saida-N.txt`; `verifyBeforeStop: 4` com `requireWrite: false` só se o nó grava; `pruneKeep: 0`; `stablePrefix: true`; `maxUsd: ∞` (o teto é do `StopGuard` e do orçamento do ramo); `onlineProbe` (fila offline); `onCheckpoint` (retomada por turno no SQLite); `review` = `runCheck` se o nó tem `check`.
   - Cada turno pago vai a `toolTurnPaid` (`session.ts:1207`): soma uso, alimenta o `StopGuard.record` com a assinatura do turno (detector de turnos idênticos, `src/core/guard.ts:66-77`) e o orçamento do ramo.
6. **Permissões**: cada ferramenta passa por `Workspace.execAsync` → `decideTool`/`decideBash` (`src/agent/permissions.ts:745-786`); `ask` vira evento `permission` e pausa o relógio do `StopGuard` (`session.ts:onAsk`).
7. **Fases (front-end)**: `src/projects/fases.ts` decide o próximo passo (autor → verificador de design de outro fabricante → até `MAX_RODADAS = 2` correções → cartão). Cada passo é uma execução nova; a memória entre passos é o arquivo de plano.
8. **Fim**: snapshot "depois", `semAlteracoes` se nada mudou (`manager.ts:1971`), medição em `metricas_execucoes` com `sucesso = run.status === "done"` (`manager.ts:1424`), aviso automático ao chefe ("Aviso do Armes"), que inicia a próxima bancada.

### 1.2 Caminho do bench

`bench/vs-claude-code/armes-config.ts` → `runLive` (`src/agent/live.ts:79`) → o **mesmo** `runAgentLoop`, com `streamerDriver` (pi-ai direto, `cacheRetention: "short"` e `sessionId` aleatório, `live.ts:67`). Variante padrão v17 = v12 + `parity` + `truncateChars 30000`, com `maxTurns 80`, `maxUsd 4`, `repeatWindow 3`, `pruneKeep 0`, `verifyBeforeStop 4`, `reasoning: "medium"`, `richTools` (`armes-config.ts:16-50`). O simulador de camadas (`src/agent/session.ts`, `scenarios.ts`, `prefix.ts`) é só bench: modela cache, poda, compactação e subagente com tokens estimados.

### 1.3 Mapa de mecanismos: ligado no app ou só no bench

| Mecanismo | Arquivo | No app? | Medido |
|---|---|---|---|
| Laço gather-act-verify, retries de infra, timeout de ociosidade, fila offline, checkpoint por turno | `src/agent/loop.ts` | **Sim** (todo nó com `tools`) | base de todas as variantes |
| Perfil v17 (descrições ricas, `timeout_ms`, `replace_all`, `.scratch/`, `<ambiente>`, corte 30k + spill) | `src/agent/profile.ts`, `src/core/tool-events.ts:24` | **Sim** (o README diz que não: desatualizado) | 7/30 → 21/30 (README, v17) |
| `verifyBeforeStop` (devolve o turno se editou e não rodou bash, se o último bash falhou) | `loop.ts:283-292` | **Sim**, mas com `requireWrite: false` e sem `verifyResult` | v1/v2/v5 no bench |
| `verifyResult` (só vale o último teste após a última edição) | `loop.ts:323-330` | Não (opção de técnica, desligada) | v18: 15/30, pior |
| `requireOwnCheck`, `showBudget` | `loop.ts` | Não | não ajudaram; `showBudget` 2x custo |
| Poda de resultados antigos | `loop.ts:351-361` | Desligada (`pruneKeep: 0`) | quebra cache |
| Compactação de contexto | só `src/agent/session.ts:111` (simulador) | **Não existe no laço real** | só simulada |
| Verificador independente no fim (v19) | `live.ts:50,88-110` | Não | 2x custo, não discrimina |
| `StopGuard` (iterações, US$, tempo ativo, saídas idênticas) | `src/core/guard.ts` | **Sim** | — |
| `check` do nó (comando determinístico ao encerrar) | `session.ts:1185-1197` | Existe, mas **nunca ligado por padrão** (ver I-4) | — |
| Cascata barato-primeiro + juiz | `src/commander/cascade.ts`, `session.ts:1285` | Só se o workflow tiver `cascade`; o padrão do app não tem; **incompatível com `tools`** (`src/core/graph/validate.ts:400`) | 100% a US$ 0,065 (texto, sem ferramentas) |
| Roteador light-first / classify / similaridade / classificador LLM | `src/commander/router.ts`, `rules.ts`, `similarity.ts`, `llm-classifier.ts`, `src/agent/router.ts` | **Não** (só bench e testes) | AUC 0,50 |
| Multiagente com contrato | `src/commander/multi.ts` | Não | bench/multi |
| Detectores de repetição por assinatura, sem progresso, erro recorrente | `src/core/loop/detectors.ts` | **Não** | bench/loop |
| Funil (protegidos → sintaxe → testes → trapaça → juiz), `runVerifiers` | `src/core/loop/funnel.ts`, `verifier.ts` | **Não** | bench/hard/funnel-eval |
| Hash de arquivos protegidos (testes) | `src/core/loop/protect.ts` | **Não** | — |
| Heurística de trapaça | `src/core/loop/cheat.ts` | **Não** | — |
| Reinjeção de objetivo / arquivo de progresso (Ralph) | `src/core/loop/goal.ts` | **Não** (as fases usam o arquivo de plano no lugar) | — |
| Memória do projeto (`AGENTS.md`/`CLAUDE.md` com `@import`) | `src/workbench/project-context.ts` | **Não** (só teste unitário) | — |
| Carga sob demanda do corpo das skills (`loader.load`) | `src/workbench/loader.ts:150` | **Não** (só o índice entra no prompt) | — |
| Diff de snapshot | `src/workbench/git-snapshot.ts:339` | **Não** (o app só usa `sameTree`) | — |
| Snapshots git sombra antes/depois e restauração | `git-snapshot.ts` | **Sim** | — |
| Técnicas versionadas + métricas por execução | `src/tecnicas/*`, `src/ajustes/index.ts` | **Sim**, com falhas de atribuição (I-8) | — |
| Sanitização ECC (execução zero) | `src/workbench/ecc-sanitizer.ts`, `scripts/import-ecc.mjs` | **Sim** | — |

---

## 2. Pontos fortes (preservar)

1. **Um só laço para app e bench** (`runAgentLoop`): o que o bench mede é o mesmo código que o app roda. Isso é raro e valioso; toda divergência listada abaixo é de parâmetro, não de implementação.
2. **A v17 já está no app.** `toolTask` usa `AGENT_PROFILE_V17`, as descrições ricas, o `<ambiente>`, o corte de 30k com spill e `verifyBeforeStop: 4` (`session.ts:1064-1095`). O maior ganho medido da série chegou ao usuário.
3. **Prefixo estável real**: bloco dinâmico nunca entra no system no app; avisos (`[turnos]`, cutucadas de verificação, parecer do `check`) entram como mensagens no fim do histórico, que não quebram cache (`loop.ts:257-276`). Ordem canônica das ferramentas preservada (`profile.ts:76-91`).
4. **Knobs que o bench reprovou estão desligados no app**: poda (`pruneKeep: 0`), `showBudget`, `requireOwnCheck`, verificador v19. Coerente com as medições.
5. **Resiliência de infraestrutura séria**: retries com backoff e `retryAfter`, timeout de ociosidade de stream, fila offline com sonda, checkpoint do histórico por turno com retomada após o app fechar, confirmação humana antes de regastar (`loop.ts:156-238`, `session.ts:1059-1063`).
6. **Permissões e isolamento**: política por modo, `writePaths`, rede desligada, segredos limpos do ambiente, `.armes/` e `.git` protegidos, auditoria de cada chamada, Parar que mata a árvore de processos (`tools.ts:131-180`, `permissions.ts`).
7. **Snapshots git sombra** que nunca tocam o `.git` do usuário, com restauração e backup da restauração; `semAlteracoes` detecta "concluiu sem mudar nada" (`manager.ts:1971`).
8. **Verificador de design de outro fabricante** nas fases, com lista de AI slop, até 2 rodadas de correção e cartão para o usuário (`fases.ts`, `manager.ts:1712-1730`). É o único verificador independente ativo e segue a lição "mesma família não discrimina" (`src/core/loop/judge.ts:1-5`).
9. **Execução zero para conteúdo importado** e técnicas declarativas (o comando de um verificador só roda quando ligado a um nó).
10. **Falhas legíveis** (`src/core/falhas.ts`) e custo medido pelo provedor, com marcação de estimado.

---

## 3. Inconsistências (todas conferidas no código)

### I-1. O fluxo TAREFA do chat estoura o limite de 8 iterações
- **Tipo**: bug provável / lacuna de fluxo. **Severidade**: alta.
- **Descrição**: a sessão do chat usa `stop.maxIterations: 8` e `maxSeconds: 300` (`armes.config.yaml:95-97`); só as bancadas recebem `limitesDaBancada`. Mas cada **turno** do Planner e do Implementer conta uma iteração (`toolTurnPaid` → `guard.record`, `session.ts:1222-1224`; `check` do laço → `guardCheck(1)`, `session.ts:1107-1110`). O workflow permite 6 + 12 turnos (`plan-and-build.yaml:20,44`), e o resumo final também precisa de folga (`summarize`, `session.ts:1387-1392`). Com modelos reais, Planner com 3 leituras + Implementer com 5 turnos já chega a 8: a execução para com "limite de 8 iterações" e o resumo é pulado ("sem orçamento para o resumo"). O próprio comentário de `src/core/falhas.ts:3` cita "limite de 8 iterações" como exemplo de falha. O comentário do workflow diz "~6 no demo".
- **Evidência**: `armes.config.yaml:95` `maxIterations: 8 # chamadas ao modelo por execução`; `manager.ts:970` `const cfg = this.o.ajustes?.cfgPara(this.o.cfg) ?? this.o.cfg;` (sem `limitesDaBancada`).
- **Sugestão**: aplicar ao chat um teto próprio de turnos de ferramenta (como `stop.bancada`), ou contar no `StopGuard` só chamadas de "passo" e deixar os turnos para o `maxTurns` do nó; reservar uma iteração para o resumo.

### I-2. O corpo das skills nunca chega ao agente, mas o prompt manda pedir pelo nome
- **Tipo**: prompt-vs-código. **Severidade**: alta.
- **Descrição**: `promptDoAgente` coloca só o índice (nome + uma linha) e diz ao agente para pedir o conteúdo pelo nome (`src/workbench/bancada.ts:369`). Não existe ferramenta para isso: `loader.load()` (`src/workbench/loader.ts:150`) não tem nenhum chamador em `src/`, e não há `ler_skill`/`load_skill` no app (só no simulador, `src/agent/session.ts:143-146`). A pasta `bancadas/ecc/skills` fica fora da pasta do projeto, então `read_file` também não alcança (`resolveInside`). Resultado: os 10 cartões ECC curados (TDD por contrato, autorização por objeto, anti-slop...) são, na prática, 10 linhas de título no prompt. As skills do usuário entram inteiras (até 12k caracteres), as do ECC não.
- **Evidência**: `bancada.ts:369` "Skills desta bancada (peça o conteúdo pelo nome quando precisar)"; `grep "\.load("` em `src/` não acha uso do carregador.
- **Sugestão**: ferramenta `ler_skill(nome)` (extra tool, resultado vai como `toolResult`, sem mexer no prefixo) com o orçamento do loader; ou, para skills pequenas e essenciais ao papel, injetar o corpo no system (estável, cacheável). Medir as duas no bench, já que regra em prosa no prompt geral não ajudou, mas conteúdo específico de domínio é outra coisa (inferência).

### I-3. Agentes verificador e revisor das bancadas sem fases nunca rodam
- **Tipo**: config morta / doc-vs-código. **Severidade**: alta (em relação ao objetivo).
- **Descrição**: `benchWorkflow` gera um único nó com o agente principal (`manager.ts:2601-2637`); `startBench` só escolhe outro agente quando há `passo` de fase (`manager.ts:2229-2233, 2289`). Logo, o `verificador` e o `revisor` declarados em `bancadas/api/bancada.yaml` (e os revisores de banco, publicação, esquemático, placa, e o verificador de firmware) não executam nunca. O comentário do tipo diz que os outros agentes são chamados pelo principal ou pelo workflow (`src/workbench/bancada.ts:35`), mas não há ferramenta de delegação e o campo `workflow` da bancada é validado e guardado (`bancada.ts:256-257, 319`) sem nenhum leitor. `docs/BANCADAS.md:25` diz que o verificador independente é "o caso mais forte". No front-end, o `revisor` também não é usado (só o `verificador-design`).
- **Evidência**: `bancadas/api/bancada.yaml` agentes `verificador`, `revisor`; `grep "def.workflow"` em `src/` vazio.
- **Sugestão**: ou remover/rotular esses agentes como "não executado", ou criar um passo pós-entrega determinístico (não LLM primeiro): rodar o `check` e, só se houver contrato/testes, o verificador com `.scratch/`. Respeitar a lição da v19: verificador LLM genérico no fim dobrou o custo sem discriminar; o funil barato → caro (`funnel.ts`) é o desenho certo.

### I-4. "Verificar antes de parar" na técnica não roda nada; a medição diz que rodou
- **Tipo**: prompt-vs-código + bug de medição. **Severidade**: alta.
- **Descrição**: a técnica `tecnicas/verificar-antes-de-parar/tecnica.yaml` tem só `regra` (sem `comando`). Em `ajusteDe`, o verificador só vale se **ligado** na bancada (`primeiro("verificador", false)`, `src/ajustes/index.ts:272`) e o `check` só existe se houver `comando` (`src/projects/bancada-config.ts:120`). Nenhuma `bancadas/*/bancada.yaml` tem `tecnicas:`. Então: nenhum `check`, nenhuma `regra`. Porém `tecnicasDaExecucao` marca o verificador como ativo quando nenhum está ligado (`src/ajustes/index.ts:246`, cláusula `t.tipo === "verificador" && !tiposLigados.has(...)`), e cada execução de bancada é gravada como se usasse `verificar-antes-de-parar`. `docs/TECNICAS.md:51` diz "Só quando ligado numa bancada". A comparação por versão de técnica fica contaminada.
- **Evidência**: `src/ajustes/index.ts:246` vs `:272`; `tecnica.yaml` sem `comando`.
- **Sugestão**: alinhar a medição com `ajusteDe` (registrar só o que foi aplicado); dar à técnica um comando real ou, melhor, um `check` automático derivado do projeto (ver lacuna L-1).

### I-5. Nível de raciocínio: o app não usa o "medium" medido
- **Tipo**: parâmetro divergente / config morta. **Severidade**: alta.
- **Descrição**: no bench a v17 roda com `reasoning: "medium"` (v6 → +17 pontos, `bench/vs-claude-code/RODADAS.md:90`). No app, `agentDriver` usa o `reasoning` do nível (`src/core/llm.ts:215-220`): `medium` = `low`, `light` = `minimal` (`armes.config.yaml`). `defaultReasoning: "medium"` do perfil (`profile.ts:28`) e da técnica `perfil-v17` não é lido em lugar nenhum (`docs/TECNICAS.md:50` admite "é ignorado"). O Implementer do chat é `light` (DeepSeek Flash, `minimal`).
- **Evidência**: `llm.ts:215` `const { model, reasoning } = e.resolved;`; `grep defaultReasoning src` só acha a declaração.
- **Sugestão**: o nó com ferramentas usar `prof.defaultReasoning` (ou `max(nível, perfil)`), e a técnica `perfil-v17` deixar de anunciar um parâmetro que não aplica.

### I-6. Afinidade de sessão (x-session-id / prompt_cache_key) só no bench
- **Tipo**: parâmetro divergente. **Severidade**: média (economia).
- **Descrição**: a v17 do bench passa `sessionId` por execução (`live.ts:67, 81`), que o pi-ai transforma em `x-session-id` no OpenRouter e `prompt_cache_key` (`node_modules/@earendil-works/pi-ai/dist/api/openai-completions.js:481-484, 522`). O `PiProvider.turn` do app não passa `sessionId` (`src/providers/pi.ts:153-174`). Sem afinidade, o OpenRouter pode mandar turnos seguidos a provedores diferentes e perder o cache (inferência sobre o roteamento do OpenRouter; o cabeçalho foi incluído na v17 justamente por isso, `live.ts:30`).
- **Evidência**: `live.ts:67` `cacheRetention: "short", ...(sessionId ? { sessionId } : {})`; `pi.ts` `options()` sem `sessionId`.
- **Sugestão**: `toolTask` gerar um id por agente/execução e o `TurnRequest` carregá-lo até `options()`. Medir `cacheRead/(cacheRead+cacheWrite)` antes e depois nas métricas do app.

### I-7. A regra "testar antes de parar" aceita qualquer bash e trata recusa e tempo esgotado como sucesso
- **Tipo**: bug provável. **Severidade**: alta (é a principal porta de qualidade ligada no app).
- **Descrição**: sem `verifyResult` (o padrão do app), qualquer chamada de `bash` zera `dirty` (`loop.ts:335`), inclusive `ls` ou `cat`. `lastBashFailed` só olha `[exit 1-9]` e padrões de texto: `[exit null]` (tempo esgotado, interrompido, saída cortada; `tools.ts:174`) **não** conta como falha, e a recusa de permissão (`erro: requer aprovação...`, sem `[exit]`) também não. Como no modo `default`/`acceptEdits` `npm`/`npx` pedem aprovação (`permissions.ts:85`), um `npm test` negado ou expirado em 5 min libera o encerramento. Em compensação, o padrão `error(\[E\d+\])?:` casa com texto comum (ex.: `cat` de um arquivo com `console.error:`), gerando cutucada falsa; e `\d+ failed` casa "0 failed", diferente do `testPassed` (`loop.ts:141-143`, que exige dígito não zero). Saídas de `rodar_comando` (o caminho aprovado para rodar comandos sem shell) não contam como verificação: o agente que testa por ele continua "sujo" e recebe até 4 cutucadas.
- **Evidência**: `loop.ts:335` `if (c.name === "bash") { dirty = false; lastBashFailed = /\[exit [1-9]/.test(out) || ...`; simulador usa `/\[exit (?:[1-9]|null)/` (`src/agent/session.ts:178`).
- **Sugestão**: unificar num único classificador de resultado de comando (o `testPassed` já trata recusa e timeout), aplicá-lo também a `rodar_comando`, e só zerar `dirty` com comando reconhecido como verificação (lista do projeto, ver L-1). Isso não é a v18 inteira (que parava só pelo resultado do teste e piorou); é corrigir o ambiente da regra, a classe de mudança que mais rendeu.

### I-8. Métrica de "sucesso" é só "terminou"
- **Tipo**: lacuna de fluxo (medição). **Severidade**: média.
- **Descrição**: `sucesso: run.status === "done"` (`manager.ts:1424`). Não entra se o `check` passou, se o verificador de design aprovou, se houve rodadas de correção, se o usuário pediu ajuste, nem `semAlteracoes`. Com isso, a "promoção por números" de `docs/TECNICAS.md` compara técnicas por taxa de conclusão, não de qualidade.
- **Sugestão**: gravar sinais objetivos por execução: resultado do último comando de verificação, veredito/rodadas do verificador, `semAlteracoes`, se o usuário pediu ajuste na fase seguinte (proxy de retrabalho, que é exatamente o "menos correções" do objetivo).

### I-9. Memória do projeto implementada e não ligada; docs dizem que não existe
- **Tipo**: config morta / doc-vs-código. **Severidade**: alta (continuidade).
- **Descrição**: `loadProjectContext` (`src/workbench/project-context.ts`) lê `AGENTS.md`/`CLAUDE.md`/`.claude/CLAUDE.md` com `@import` seguro e devolve um bloco `<memoria_projeto>` "pronto para prefixo cacheável". Tem teste (`test/project-context.test.ts`) mas nenhum chamador em `src/`. `docs/PARIDADE.md:20` diz "NÃO TEM" e que o grep é vazio (já não é).
- **Sugestão**: anexar o bloco ao system do `toolTask` e do chefe (fica no prefixo estável; o arquivo muda raramente), mostrar tamanho na UI, e fazer as bancadas manterem um `AGENTS.md` do projeto com convenções e decisões (hoje espalhadas em `decisions` do SQLite e nos `PLANO-*.md`).

### I-10. README e docs do núcleo desatualizados sobre o que o app roda
- **Tipo**: doc-vs-código. **Severidade**: média.
- **Evidência e correção**:
  - `README.md:45`: diz que `toolTask` ainda não usa a v17 (corte 12.000, sem testar antes de parar, descrições simples). Falso hoje (`session.ts:1064-1095`). O item 1 de próximos passos (`README.md:140`) está feito, exceto as divergências I-5/I-6.
  - `docs/NUCLEO.md:92,138` e `src/core/graph/types.ts:65`: `maxTurns` "padrão 12" e corte de 12.000. O padrão real é `prof.defaultMaxTurns` = 30 e o corte é 30.000.
  - `docs/BANCADAS.md:33`: a linha do front-end lista "implementador (principal), revisor"; a definição tem `designer`, `infra-front`, `implementador`, `verificador-design`, `revisor`.
  - `armes.config.yaml:31-33, 105-109`: comentário de `roles` fala em "roteador light-first" e há um bloco `routing: policy: light-first`; nenhum código lê `routing` (`grep routing src/core/config.ts src/core/types.ts` vazio). É config morta que sugere um comportamento que o app não tem.

### I-11. Cascata e roteador barato-primeiro: mortos no app e incompatíveis com agentes de ferramentas
- **Tipo**: config morta / lacuna de fluxo. **Severidade**: média.
- **Descrição**: `Router` (`src/commander/router.ts`), `rulesClassify`, `similarity`, `llmClassify`, `classifyByRules` (`src/agent/router.ts`) e `multi.ts` só têm chamadores em `bench/` e `test/`. A cascata só roda com `cascade` no YAML (`workflows/plan-implement-cascade.yaml`, não usado por padrão) e o validador recusa `cascade` com `tools` (`validate.ts:400`). O ganho medido (100% a US$ 0,065) foi em tarefas de texto; os agentes reais do app são todos de ferramentas. Além disso, a cascata do app julga com `JUDGE_SYSTEM_V2` lendo só texto (o tipo de juiz que reprovou 58% das soluções certas) e com o Verifier em `tier: "medium"` do mesmo provedor (`session.ts:1350-1358`), contra a orientação de `judge.ts:1-5` (outra família).
- **Sugestão**: decidir: ou portar a escalada para o laço com ferramentas usando como verificador o `check` determinístico (barato e discriminante), ou documentar que o app escolhe o modelo pelo `tier` fixo do YAML/agente e mover `src/commander/` para "biblioteca do bench".

### I-12. Detectores, funil, proteção de testes e heurística de trapaça: só bench
- **Tipo**: config morta / duplicação. **Severidade**: média.
- **Descrição**: `RepetitionDetector` (assinatura canônica de chamadas, ciclos A,B,A,B), `NoProgressDetector`, `ErrorRecurrenceDetector`, `runFunnel`, `runVerifiers`, `snapshotHashes/violations`, `detectCheating`, `buildIterationPrompt` (`src/core/loop/*.ts`) não têm chamador em `src/`. No app há duas detecções mais fracas e sobrepostas: (a) `StopGuard.record` com o hash do turno inteiro (texto + chamadas; qualquer mudança de texto zera; `guard.ts:66-77`, `session.ts:1220-1222`) e (b) `repeatWindow` de falhas de bash iguais no laço (`loop.ts:362-366`), ambos com `repeatWindow: 3` da config. Ciclos de 2-3 chamadas alternadas não são pegos. Os testes do projeto não são protegidos: o implementador do front-end e o da API gravam em `test/**` e podem enfraquecer testes para passar.
- **Sugestão**: trocar (a) pelo `RepetitionDetector` alimentado por `onToolStart`; ligar `snapshotHashes` dos testes existentes no começo de uma tarefa de implementação e checar `violations` no `review` (custo zero); `detectCheating` como aviso no cartão, não como bloqueio.

### I-13. `read_file` e MCP sem limite de tamanho
- **Tipo**: bug provável (economia). **Severidade**: média.
- **Descrição**: o corte de 30k só se aplica a `bash` (`loop.ts:337`). `read_file` lê o arquivo inteiro (`tools.ts:187`), sem `offset/limit`; a saída de MCP também volta inteira. Um `read_file` em `package-lock.json`, bundle ou CSV grande vai inteiro para o histórico e fica lá para todos os turnos seguintes (sem compactação, sem poda). `clipOutput` (`tool-events.ts:52`) corta só o evento da UI.
- **Sugestão**: `read_file` com `offset`/`limit` e teto padrão por linhas, com o aviso no próprio resultado (regra dentro da ferramenta, o formato que mediu bem); aplicar `truncateChars` + spill a toda ferramenta.

### I-14. Chefe com janela deslizante de 8 mensagens de 600 caracteres
- **Tipo**: lacuna de fluxo (continuidade). **Severidade**: média.
- **Descrição**: o histórico do chefe é `convo` com no máximo 8 entradas cortadas em 600 caracteres (`session.ts:354-356`), serializado depois do contexto do projeto no prompt do usuário (`session.ts:723-724`). O contexto (estado, decisões recentes, custo) muda a cada mensagem e vem antes do histórico, então só o system é reaproveitado no cache (inferência a partir da montagem do pedido). Decisões entram só as 8 últimas (`contextText`). Requisitos ditos pelo usuário há mais de 8 mensagens somem do chefe, e o chefe é quem redige o pedido às bancadas.
- **Sugestão**: registro persistente de requisitos/decisões do projeto (arquivo de memória do projeto, I-9) e histórico do chefe como conversa real em mensagens (anexada, cacheável), com resumo quando passar de um limite.

### I-15. `.scratch/` polui o repositório do usuário
- **Tipo**: lacuna de fluxo. **Severidade**: baixa.
- **Descrição**: o spill e os testes de verificador vão para `.scratch/` na pasta do projeto (`profile.ts:100-109`); `ensureGitignore` só acrescenta `.armes/` (`manager.ts:2584-2596`). O snapshot ignora `.scratch/`, então restaurar não limpa.
- **Sugestão**: acrescentar `.scratch/` ao `.gitignore` junto de `.armes/` e limpar `saida-N.txt` no fim da execução.

### I-16. `requireWrite: false` e `maxTurns` divergentes do bench
- **Tipo**: parâmetro divergente. **Severidade**: baixa (justificada, mas não medida).
- **Descrição**: bench v17: `maxTurns 80`, `requireWrite` padrão `true`, `maxUsd 4`. App: 30 (perfil), 12 (Implementer do chat, com o aviso de "feche o trabalho" no turno 7 por `AVISO_TURNOS = 5`, `loop.ts:136,257-258`), 60/30 nas fases; `requireWrite: false`; `maxUsd` 0,50 por execução também nas bancadas. Nas medições do bench o agente usava 8 a 11 turnos (`RODADAS.md:96`), mas tarefas de bancada são maiores (inferência).
- **Sugestão**: registrar esses parâmetros na medição de cada execução e medir pelo menos `maxTurns` e o teto em US$ das bancadas com uma tarefa real de front-end.

### Tabela-resumo das divergências bench × app

| Parâmetro | Bench v17 | App (bancada / chat) |
|---|---|---|
| raciocínio | `medium` | do nível: `low` (medium), `minimal` (light), `high` (heavy) |
| `sessionId` / x-session-id | sim | não |
| `maxTurns` | 80 | 30 / 60 / 30 / 12 (Implementer do chat) |
| teto US$ | 4 por execução | 0,50 por execução (inclusive bancada) |
| iterações | sem `StopGuard` | 60 (bancada), **8 (chat)** |
| `requireWrite` | true | false |
| system | `BASE_SYSTEM` + frase "sempre rode os testes" (v1) | prompt da bancada + `toolNote` (sem a frase) |
| repetição | falha de bash igual | idem + hash do turno inteiro |
| demais (`truncateChars`, `stablePrefix`, `pruneKeep`, `verifyBeforeStop`, ferramentas) | iguais | iguais |

---

## 4. Lacunas em relação ao objetivo do dono

Ordem por impacto esperado em "menos correções ao longo do caminho", respeitando as lições medidas (o que funciona é ambiente e porta determinística, não prosa no prompt nem LLM-juiz genérico no fim).

### L-1. Não há porta de verificação determinística ligada por padrão
O núcleo tem a peça (`check` do nó, `runCheck`, `session.ts:1185`), mas ela depende de uma técnica com `comando` ligada manualmente. Falta um **detector de comando de verificação do projeto** (ler `package.json` scripts `test`/`typecheck`/`lint`/`build`, `pyproject`, `Cargo.toml`, `go.mod`) que preencha `check` sozinho, rodado pelo núcleo ao encerrar (sem aprovação por ser declarado pelo projeto, ou com uma aprovação lembrada por projeto). Isso transforma "o modelo diz que testou" em "o Armes conferiu". É a mudança de mais alto retorno e baixo custo (zero tokens quando passa).

### L-2. Não há verificação contínua após cada edição
Nada roda depois de um `write_file`/`edit_file` (typecheck incremental, `node --check`, parser do arquivo, lint do arquivo). Um hook pós-edição barato, com o resultado anexado ao próprio `toolResult` da edição ("ok: edição aplicada; tsc: 2 erros em ..."), é ambiente de ferramenta, a categoria que mais rendeu no bench, e pega erros de continuidade cedo. Precisa de orçamento de tempo e de saída curta.

### L-3. Não há hooks de ciclo de vida configuráveis
`AgentLoopHooks` é interno. Faltam pontos declarativos (por técnica, com execução zero e política do bash): antes da execução, depois de cada ferramenta, antes de encerrar, depois da execução. L-1 e L-2 seriam os primeiros hooks embutidos.

### L-4. Memória do projeto e continuidade entre bancadas
Ligar `project-context.ts` (I-9) e definir **quem escreve** a memória: decisões do usuário, convenções de código, contrato de API, esquema do banco. Hoje cada bancada recebe `decisions` e o resumo do projeto no pedido (`benchTask`, `manager.ts:2647-2662`), mas não recebe o **contrato** produzido por outra bancada (ex.: a API não lê o esquema do banco nem o plano do front de forma garantida). Isso é a origem típica de inconsistência entre arquivos.

### L-5. Checagens de consistência entre arquivos e entre bancadas
Nenhum mecanismo compara artefatos: rotas do front × `openapi/`, modelos × migrações, plano × código entregue (tarefas do plano marcadas como feitas sem arquivo correspondente), nomes/imports quebrados entre módulos. Sugestão de núcleo: um verificador barato baseado em `diffSnapshot` (já existe e não é usado) que lista os arquivos tocados e roda checagens específicas por tipo (typecheck do projeto inteiro, `grep` de símbolos removidos ainda referenciados, validação do OpenAPI). LLM só como último estágio do funil, e com contraexemplo concreto (`JUDGE_SYSTEM_V2`).

### L-6. Compactação de contexto no laço real
Só existe no simulador. Com `maxTurns` de 60 nas fases, saída de 30k por bash e `read_file` sem limite (I-13), uma execução longa pode estourar a janela; o erro de contexto não é de infraestrutura e derruba a execução (inferência a partir de `classifyFailure`). Lição medida: poda contínua quebra o cache. Desenho compatível: compactar **só perto do limite**, uma vez, preservando o prefixo (system + ferramentas + primeira mensagem) e substituindo o meio por um resumo; aceitar um único cache miss.

### L-7. Perguntas ao usuário só existem nas fases do front-end
`perguntar` e `concluir_fase` são ferramentas das fases (`ferramentasDaFase`). As bancadas finas (API, banco, publicação, hardware) e o Implementer do chat não têm como parar para tirar dúvida: o prompt do bench até diz "não faça perguntas". Para o objetivo "tirar todas as dúvidas", a ferramenta `perguntar` (que já encerra a execução de forma limpa, `ToolOutput.encerrar`) deveria estar em todo agente principal, com regra de uso **na descrição da ferramenta** (onde regras mediram bem), por exemplo: perguntar antes de decisões irreversíveis ou ambíguas de contrato.

### L-8. Modo plano/especificação antes de implementar nas bancadas finas
O plano formal só existe no chat (Planner → aprovação) e nas fases. As bancadas finas vão direto ao código, com "Registre o plano em PLANO-x.md" como prosa no pedido. Falta um passo de especificação aprovável (critérios de aceitação testáveis) que depois alimente o `check` e o verificador. O motor de grafo já suporta `approval`, `loop` com `until` e `subflow`; o `benchWorkflow` de nó único é o gargalo.

### L-9. Medição de qualidade e de retrabalho
Ver I-8. Sem medir "pedidos de ajuste do usuário por fase", "rodadas do verificador", "check falhou ao encerrar", o Armes não consegue provar que o fluxo reduz correções, que é o objetivo declarado.

### L-10. Economia: o que falta medir no app
O app grava custo e turnos por execução, mas não grava a taxa de cache (`cacheRead/(cacheRead+cacheWrite+input)`) nas métricas de técnica, nem os parâmetros do laço efetivos. Com I-5 e I-6 corrigidos, essa é a forma de confirmar no uso real o que o bench mostrou.

### L-11. Instalação de dependências e rede
`npm install` e afins são negados com rede desligada (`permissions.ts:640`), e `npm test` pede aprovação a cada vez (lembrável por sessão). Para guiar o desenvolvimento de um app real, falta um caminho aprovado (comando técnico `instalar` com escopo, ou a fila de aprovação explicando o porquê). Sem isso o agente tende a contornar (escrever código sem a dependência) ou a encerrar sem testar (I-7).

---

## 5. Perguntas em aberto (só o dono responde)

1. O teto de **US$ 0,50 por execução** vale também para cada passo de bancada de propósito? Um designer em Opus com raciocínio `high` e 60 turnos tende a passar disso (inferência).
2. O fluxo TAREFA do chat deve continuar existindo (Planner → Implementer `light` com 12 turnos e 8 iterações) ou tudo deve ir para bancadas? Se ficar, qual teto de turnos é aceitável?
3. Os agentes `verificador`/`revisor` das bancadas finas devem rodar (com custo extra por execução) ou ficam só como intenção até haver um `check` determinístico? Dado que a v19 não discriminou, aceitaria começar só com portas determinísticas?
4. O raciocínio do agente com ferramentas deve seguir o perfil medido (`medium`) mesmo no nível `light` (custo maior em modelos que cobram raciocínio), ou o nível do YAML deve mandar?
5. A escalada barato-primeiro deve ser portada para os agentes com ferramentas (com o `check` como verificador), ou a escolha de modelo fica fixa por papel/nível?
6. O agente pode rodar `npm test`/`npm run build` sem pedir aprovação quando o comando é o script declarado do próprio projeto? E instalar dependências com aprovação única por projeto?
7. Quem é o dono da memória do projeto (`AGENTS.md`): o usuário edita, o chefe atualiza ao fim de cada bancada, ou ambos com aprovação por cartão?
8. Os testes existentes do projeto devem ser protegidos contra edição pelo implementador (hash no começo, falha no fim), com exceção explícita quando a tarefa é escrever testes?
9. Para a métrica de qualidade, "o usuário pediu ajuste na fase seguinte" é um bom proxy de retrabalho, ou há outro sinal que você prefere?
