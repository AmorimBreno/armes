# ECC: comandos, hooks, rules, workflows e configuracao (analise para o Armes)

Repositorio analisado: `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/repos/ECC` (Everything Claude Code, licenca MIT, copyright 2026 Affaan Mustafa).
Escopo: `commands/*.md` (99 arquivos), `hooks/` (hooks.json, hooks.metadata.json, memory-persistence/, README), scripts referenciados em `scripts/hooks/` e `scripts/lib/` (lidos, nunca executados), `rules/README.md` e `rules/common/*`, `workflows/` (README e `orch-review.workflow.js`), `.claude/` (commands, rules, workflows, homunculus, team, enterprise, research, identity.json, ecc-tools.json), `contexts/`, `mcp-configs/`, `manifests/`, `schemas/`. Segui referencias para `skills/orch-pipeline`, `skills/orch-*`, `skills/verification-loop`, `agents/gan-evaluator.md`, `docs/PLAN-PRD-PATTERN.md`, `docs/gateguard/question-effectiveness.md` e `the-longform-guide.md` quando os comandos dependiam deles.

Convencao: o que esta marcado como **(inferencia)** nao esta escrito no repositorio; e conclusao minha.

---

## 1. Objetivo e publico (no escopo)

O ECC e um "kit de harness" para o Claude Code (e, por adaptadores, Codex, Cursor, OpenCode, Gemini, Antigravity). No meu escopo ele tenta resolver tres coisas:

1. **Dar um fluxo de engenharia encadeavel por comandos de barra**: requisitos (`/plan-prd`, `/prp-prd`) -> plano (`/plan`, `/prp-plan`) -> implementacao com TDD (`tdd-workflow`, `/prp-implement`, `/*-test`) -> revisao (`/code-review`, `/review-pr`, `/orch-review`, `/santa-loop`, `/astra-review`) -> entrega (`/prp-commit`, `/pr`). Os comandos `orch-*` amarram isso num pipeline com dois portoes humanos.
2. **Guarda-corpos deterministicos via hooks** do Claude Code (PreToolUse, PostToolUse, Stop, SessionStart, PreCompact, UserPromptSubmit): bloquear `--no-verify`, proteger configs de lint, formatar e checar tipos dos arquivos editados, avisar `console.log`, persistir estado de sessao, medir custo.
3. **Padroes de codigo e processo como "rules"**: uma camada `common/` sempre carregada e camadas por linguagem carregadas por caminho de arquivo.

Publico: desenvolvedor individual ou time pequeno usando Claude Code no terminal, que quer um processo "opinionado" pronto. A propria colecao e grande (99 comandos, ~29 entradas de hook, 22 diretorios de rules, 37 servidores MCP de exemplo) e o autor reconhece o custo de contexto disso (perfis `minimal`/`core`/`developer`, `context-profiles/lean@1.json`).

---

## 2. Como funciona: arquitetura, ciclo de vida, gatilhos

### 2.1 Camadas

| Camada | Onde | Quem dispara | Custa contexto quando |
|---|---|---|---|
| Comandos de barra | `commands/*.md` (frontmatter `description`, `argument-hint`, as vezes `model`, `allowed-tools`) | O usuario digita `/nome args`; o texto do arquivo vira o prompt, com `$ARGUMENTS` substituido | So quando invocado (a descricao fica na lista de comandos) |
| Skills | `skills/<id>/SKILL.md` | O modelo decide pela descricao, ou um comando manda usar | Descricao sempre; corpo quando usado |
| Agentes | `agents/*.md` | Tool `Agent/Task` com `subagent_type` | Contexto proprio (isolado) |
| Hooks | `hooks/hooks.json` -> `scripts/hooks/*.js` | O harness, em eventos do ciclo de vida | Nao custa tokens, exceto o que o hook injeta (`additionalContext`, stderr, motivo de bloqueio) |
| Rules | `rules/common/*.md` (sem frontmatter) e `rules/<lang>/*.md` (com `paths:`) | Carregamento do Claude Code no inicio da sessao (common) ou ao tocar arquivo que casa com `paths` (linguagem) **(inferencia sobre a semantica do Claude Code; o README do ECC so diz que common "sempre instala")** | common: sempre; linguagem: sob demanda |
| Workflows nativos | `workflows/*.workflow.js` | Tool `Workflow` (script deterministico que faz fan-out de subagentes) | Roda em segundo plano; devolve JSON |
| Manifests/perfis | `manifests/install-*.json`, `context-profiles/*.json` | Instalador (`install.sh`/`install.ps1`) | Decide o que entra no ambiente |

### 2.2 Ciclo de vida dos hooks (o "esqueleto" do runtime)

Contei 29 entradas em `hooks/hooks.json`, alinhadas por indice com IDs estaveis em `hooks/hooks.metadata.json` (cada entrada tem `fingerprint` do matcher + comando, e um validador de CI falha se os dois arquivos divergirem). Todos passam por `plugin-hook-bootstrap.js` / `lifecycle-hook-bootstrap.js` e quase todos por `run-with-flags.js`, que aplica **perfis** (`minimal`, `standard`, `strict`), a lista `ECC_DISABLED_HOOKS`, limite de entrada (`ECC_HOOK_INPUT_MAX_BYTES`, 1 MiB) e timeout de leitura de stdin.

Gatilhos (evento -> o que roda):

- **SessionStart**: `session:start` (carrega resumo da sessao anterior do mesmo worktree, detecta gerenciador de pacotes, injeta "instincts" com confianca >= 0.7, no maximo 6; contexto total cortado em 8.000 caracteres por padrao) e `plan-canvas-sessions` (avisa revisoes de plano abertas no navegador).
- **UserPromptSubmit**: `hookify-runtime` (regras declarativas do projeto sobre o texto do prompt) e `context-gate` (opt-in: acima de 90% da janela, ordena parar num ponto limpo, gravar checkpoint e abrir sessao nova; acima de 96%, imediatamente).
- **PreToolUse**: `pre:bash:dispatcher` (um processo que roda, conforme o perfil, `block-no-verify` [todos os perfis], `gateguard` [standard/strict], `commit-quality`, `tmux-reminder`, `git-push-reminder` [strict]); `gateguard` para PowerShell; `doc-file-warning` (Write); `suggest-compact` (Edit/Write); `observe` (continuous learning, async); `governance-capture` (opt-in); `config-protection` (Write/Edit/MultiEdit); `mcp-health-check` (`^mcp__`); `gateguard-fact-force` (primeira edicao de cada arquivo); `hookify-runtime` (todas as ferramentas).
- **PostToolUse**: dois dispatchers (sincrono e assincrono) que agregam `hookify`, `design-quality-check`, `post-edit-accumulator`, `console-warn`, `governance-capture`, `session-activity-tracker`, `metrics-bridge`, `context-monitor` (sync) e `quality-gate`, `observe`, `skill:track`, pos-bash (log de comando, PR criado, build concluido) (async).
- **PostToolUseFailure**: `mcp-health-check` (marca servidor MCP como ruim e tenta reconectar), `skill:track` (telemetria de falha de skill).
- **PreCompact**: `pre:compact` (gera resumo por LLM e grava no arquivo de sessao do worktree atual antes da compactacao com perda).
- **Stop** (a cada resposta do agente): `hookify` (regras de conclusao), `plan-canvas-pending`, `stop:format-typecheck` (formata e roda `tsc --noEmit` uma vez em todos os JS/TS editados na resposta), `check-console-log`, `session-end` (persiste estado, async), `evaluate-session` (aprendizado continuo), `cost-tracker` (async), `desktop-notify` (async).
- **SessionEnd**: `session-end-marker`.

Contrato de saida: exit 0 = segue; exit 2 = bloqueia (PreToolUse); stderr vira aviso para o modelo; JSON com `additionalContext` injeta contexto; em Stop, uma decisao de bloqueio "pede mais um turno" (com protecao `stop_hook_active` para nao entrar em laco).

### 2.3 Ciclo de vida dos comandos

Comandos sao **prompts parametrizados**, nao codigo. Alguns so delegam a um script Node (`/harness-audit` -> `scripts/harness-audit.js`; `/evolve`, `/promote`, `/prune`, `/projects`, `/instinct-*` -> `instinct-cli.py`; `/skill-health` -> `skills-health.js`; `/epic-*` -> `github-coordination.js`; `/astra-review` -> `astra-review.js`). Varios incluem um bloco Bash enorme e identico de "descobrir a raiz do ECC" (um `node -e` de uma linha so com dezenas de caminhos candidatos), repetido em `/harness-audit`, `/epic-*`, `/skill-health`, `/instinct-status`: e custo de contexto puro a cada invocacao.

Os comandos encadeiam por **arquivos em disco** (`docs/PLAN-PRD-PATTERN.md`): `.claude/prds/X.prd.md` -> `.claude/plans/X.plan.md` -> codigo -> `.claude/reviews/...`; na serie PRP, `.claude/PRPs/{prds,plans,reports,reviews}` e `plans/completed/`. Cada etapa aceita o caminho do artefato da anterior como argumento, entao da para fechar a sessao e retomar de qualquer portao.

---

## 3. Inventario do escopo

### 3.1 Comandos, agrupados por familia

Contagem real: 99 arquivos em `commands/`. O `COMMANDS-QUICK-REF.md` diz 94 (inconsistencia interna). Doze comandos antigos foram "aposentados" para skills e vivem em `legacy-command-shims/commands/` (`/tdd`, `/verify`, `/eval`, `/e2e`, `/docs`, `/orchestrate`, `/context-budget`...).

#### A. Requisitos e planejamento

- **`/plan-prd`** (`commands/plan-prd.md`): PRD enxuto, "o que e por que", para antes do "como". Quatro fases, cada uma um portao (pergunta, espera resposta): FRAME (reformula em uma frase e pede confirmacao; depois quem tem o problema, qual a dor observavel, por que o que existe nao resolve, por que agora), GROUND (evidencias: citacoes, tickets, metricas; sem evidencia vira "Assumption — needs validation via ..."), DECIDE (hipotese no formato "acreditamos que X resolve Y para Z; saberemos quando W", MVP, fora de escopo, perguntas abertas), GENERATE (`.claude/prds/{nome}.prd.md`). Regra anti-enchimento: informacao faltante vira `TBD — needs validation via {metodo}`, nunca requisito inventado. Template com tabela **Delivery Milestones** (status `pending | in-progress | complete` e coluna `Plan`). Criterios de sucesso nomeados (PROBLEM_CLEAR, USER_CONCRETE, HYPOTHESIS_TESTABLE, SCOPE_BOUNDED, NO_IMPLEMENTATION_DETAIL). Relatorio final com "status de validacao" (problema validado ou suposicao; usuarios concretos ou genericos; metricas definidas ou TBD).
- **`/prp-prd`** (`commands/prp-prd.md`, adaptado de PRPs-agentic-eng de Wirasm): versao longa com 8 fases: INITIATE, FOUNDATION (5 perguntas), GROUNDING de mercado + codigo (em paralelo), DEEP DIVE (visao, usuario primario, Job to Be Done "quando..., quero..., para..."), GROUNDING tecnico (duas investigacoes paralelas: viabilidade e restricoes, com `file:line`), DECISIONS (MVP, Must/Should/Could/Won't, hipotese, fora de escopo), GENERATE e OUTPUT. Template com MoSCoW, fluxo do usuario, tabela de fases com colunas `Parallel` e `Depends`, **Decisions Log** (decisao, escolha, alternativas, razao). O proprio `PLAN-PRD-PATTERN.md` critica esta versao: interrogatorio de 8 fases misturando requisitos com tabela de implementacao; por isso existe `/plan-prd`.
- **`/plan`** (`commands/plan.md`): reformula requisitos, identifica riscos, quebra em fases, estima complexidade e **espera confirmacao explicita** ("yes", "proceed", ou "modify: ..."). Roda inline (sem subagente) para funcionar em instalacoes sem agentes. Modos de entrada: caminho `.prd.md` (escolhe o proximo milestone `pending`, marca `in-progress` e grava `.claude/plans/{nome}.plan.md`), outro markdown (referencia), texto livre, vazio (pergunta). **Pattern Grounding**: antes de planejar, procurar no codigo um exemplo de nomes, tratamento de erro, log, acesso a dados e testes, com referencia de arquivo; se nao houver, dizer explicitamente, nunca inventar padrao. Template: Patterns to Mirror (`path:line`), Files to Change (CREATE/UPDATE/DELETE + por que), Tasks (Action, Mirror, Validate), Validation (comandos), Risks, Acceptance.
- **`/prp-plan`** (`commands/prp-plan.md`): plano "de uma passada so". Regra de ouro: se voce precisaria buscar no codigo durante a implementacao, capture agora no plano. Fases: DETECT (PRD -> proxima fase elegivel respeitando dependencias), PARSE (user story, complexidade Small/Medium/Large/XL com faixas de arquivos e linhas, **Ambiguity Gate**: parar e perguntar se entregavel vago, criterio de sucesso indefinido, multiplas interpretacoes ou incognita tecnica grande), EXPLORE (8 categorias de busca + 5 tracados: entradas, fluxo de dados, mudancas de estado, contratos, padroes; tabela unificada com `File:Lines` e trecho), RESEARCH (formato `KEY_INSIGHT / APPLIES_TO / GOTCHA`), DESIGN (antes/depois da UX em ASCII), ARCHITECT (abordagem, **alternativas consideradas**, escopo, **NOT Building**), GENERATE. Template com Mandatory Reading (P0/P1/P2 com linhas), Patterns to Mirror com trechos reais e `SOURCE: file:lines`, tarefas com ACTION/IMPLEMENT/MIRROR/IMPORTS/GOTCHA/VALIDATE, estrategia de testes com tabela de casos e checklist de bordas (vazio, maximo, tipo invalido, concorrencia, rede, permissao), comandos de validacao com EXPECT, criterios de aceitacao, checklist de conclusao ("nenhuma adicao de escopo desnecessaria"), riscos. Verificacao final do plano com o **"No Prior Knowledge Test"** (um dev que nao conhece o codigo implementaria so com o plano?) e checagem de que os trechos sao reais e os `SOURCE` apontam para arquivos e linhas existentes. O relatorio inclui **Confidence Score 1-10** de implementacao em uma passada.
- **`/feature-dev`**: 7 fases (descoberta, exploracao com `code-explorer`, perguntas de esclarecimento e espera, arquitetura com `code-architect` e espera de aprovacao, implementacao, revisao com `code-reviewer`, resumo).
- **`/plan-canvas`** e **`/ui-canvas`**: abrem o plano (ou mockup de UI) num servidor local no navegador; o usuario anota elementos, conversa e clica "Approve plan"/"Request changes"; o veredito vira o sinal de confirmacao do `/plan`. Ha hooks que lembram revisoes pendentes (SessionStart, Stop).
- **`/multi-plan`, `/multi-execute`, `/multi-workflow`, `/multi-backend`, `/multi-frontend`**: dependem de runtime externo (`ccg-workflow`, `codeagent-wrapper`). Ideias: "Code Sovereignty" (modelos externos nunca escrevem no disco, so devolvem diff; Claude e o unico escritor), "dirty prototype" (diff externo e rascunho a refatorar), "Stop-Loss" (nao avancar de fase sem validar a anterior), **Requirement Completeness Score** 0-10 (clareza do objetivo 0-3, resultado esperado 0-3, limites de escopo 0-2, restricoes 0-2; abaixo de 7, parar e perguntar), regras de confianca por dominio (backend segue Codex, frontend segue o outro modelo), sessao reaproveitada por `SESSION_ID`, espera de ate 10 min por tarefa em segundo plano. Inconsistencia: `multi-backend.md` fala em Gemini em partes e Antigravity em outras.
- **`/epic-*`** (7 comandos): coordenacao de epicos via issues do GitHub (decompor em checklist, validar dependencias, reivindicar, sincronizar, revisar, publicar, desbloquear). Tudo delegado a `scripts/github-coordination.js`. Fora do perfil do Armes.

#### B. Pipeline orquestrado `orch-*`

Os comandos `orch-add-feature`, `orch-change-feature`, `orch-fix-defect`, `orch-refine-code`, `orch-build-mvp` sao embrulhos finos das skills homonimas, que delegam ao motor `skills/orch-pipeline/SKILL.md`:

- **Passo 0, classificar tamanho** por tres sinais (arquivos tocados, dependencia/contrato novo, ambiguidade de design), pegando o maior: trivial (fases 4->5->6), small ((1 leve)->4->5->6), standard (1->2->4->5->6), large (1->2->(3)->4->5->6). Desempate: tocar gatilho de seguranca ou API publica e no minimo standard. O tamanho e **declarado em uma linha para o usuario poder corrigir**.
- **Fases**: 0 Intake (reformular), 1 Research & Reuse (gh search, docs do fornecedor, registros de pacotes, preferir adotar a escrever), 2 Plan (planner -> `task_list` em fatias verticais finas) -> **PORTAO 1**, 3 Scaffold (so MVP), 4 Implement TDD (red/green/refactor), 5 Review (code-reviewer; security-reviewer se gatilho), 6 Commit convencional -> **PORTAO 2**. "Tudo entre os portoes flui sem parar."
- **Primeiro movimento por operacao** (o que diferencia as cinco): feature = testes novos falhando; tweak = **alterar os testes existentes** para o novo comportamento antes do codigo; fix = **teste de regressao que reproduz o bug** antes de corrigir; refactor = confirmar testes verdes antes, escrever testes de caracterizacao se a cobertura for fina, nenhum teste de comportamento novo, diff tem que ser neutro; mvp = ler o documento de design, extrair decisoes travadas e fatias verticais, scaffold da primeira fatia ponta a ponta, depois laco GAN.
- **Gatilho de seguranca**: autenticacao/autorizacao, entrada do usuario, consultas a banco, caminhos de arquivo, chamadas externas, criptografia, segredos.
- **Artefatos de passagem**: "o pipeline nao guarda estado escondido; os documentos de planejamento sao a passagem".
- **`/orch-review`**: superficie do workflow nativo (ver 3.4).

#### C. Revisao e verificacao

- **`/code-review`** (`commands/code-review.md`): modo local (le cada arquivo alterado inteiro; checklist com severidade: seguranca CRITICAL, qualidade HIGH com limiares numericos: funcao > 50 linhas, arquivo > 800, aninhamento > 4, `console.log`, TODO/FIXME, falta de JSDoc publico; boas praticas MEDIUM: mutacao, emoji, falta de teste, a11y; bloqueia commit com CRITICAL/HIGH) e modo PR (le regras do projeto e artefatos de planejamento relacionados ao PR, le os arquivos inteiros na revisao do PR, 7 categorias, roda typecheck/lint/test/build detectados, decisao APPROVE/REQUEST CHANGES/BLOCK por tabela, PR rascunho so comenta, grava `.claude/reviews/pr-N-review.md`, publica no GitHub).
- **`/review-pr`**: seis agentes especializados (code-reviewer, comment-analyzer, pr-test-analyzer, silent-failure-hunter, type-design-analyzer, code-simplifier) sobre o mesmo diff; dedup; so reporta com confianca >= 80. Para GitLab, exige contagem total de arquivos do diff igual a `changes_count` e para se algum arquivo vier truncado ("cobertura incompleta" nao vira veredito).
- **`/santa-loop`** (`commands/santa-loop.md`, skill `santa-method`): dois revisores independentes, sem contexto compartilhado, de modelos diferentes quando possivel (Claude Opus + Codex/Gemini/Antigravity; fallback Claude com contexto separado e registro de que a diversidade foi perdida). Rubrica com criterio PASS/FAIL objetivo: correcao, seguranca, tratamento de erro, completude, **consistencia interna** ("sem contradicoes entre arquivos ou secoes"), sem regressoes, mais criterios por tipo de arquivo. JSON `{verdict, checks[], critical_issues[], suggestions[]}`. Ambos PASS = NICE (push); qualquer FAIL = NAUGHTY: corrigir **so o que foi apontado, sem refatoracao de carona**, commit unico da rodada, **revisores novos a cada rodada (sem memoria, contra ancoragem)**, ate 3 rodadas, depois escalar com a lista do que ficou. Falha do revisor externo nao e aprovacao. Nota do autor: a rubrica e a entrada mais importante; apertar se os revisores carimbarem ou reclamarem de estilo.
- **`/astra-review`**: revisor de outro provedor (GPT via Codex CLI) em sandbox somente leitura, sem rede, MCP desligado, config do usuario ignorada, chaves nao repassadas. Saida estruturada com exit 0/1/2. Opus confere cada achado contra o codigo antes de mudar (achado pode ser falso positivo), fotografa o diff antes (`before.patch`) para separar o trabalho do usuario do trabalho do corretor, reverte trechos do corretor fora dos achados, confere que nada foi "corrigido" apagando testes ou afrouxando checagens, e trata edicao inesperada como possivel injecao. Diff > 200 KB truncado. Ate 3 rodadas.
- **`/quality-gate`**: na verdade so um checador de **formatacao** de um arquivo (Biome/Prettier/gofmt/ruff) via o hook `post:quality-gate`; lint e tipos ficam fora. O README de hooks descreve como "fast quality checks", o que sugere mais do que faz (inconsistencia).
- **`/checkpoint`**: cria checkpoint (verificacao rapida + commit/stash + linha em `.claude/checkpoints.log`), compara (arquivos, testes, cobertura, build) e lista. Referencia `/verify quick`, comando que foi aposentado (inconsistencia).
- **`/build-fix`**: detecta o build, agrupa erros por arquivo em ordem de dependencia, corrige **um erro por vez** e reroda. Guarda-corpos: parar e perguntar se uma correcao introduz mais erros do que resolve, se o mesmo erro persiste depois de 3 tentativas, se exige mudanca arquitetural, ou se falta dependencia.
- **`/test-coverage`**: roda cobertura, lista arquivos abaixo de 80% do pior ao melhor, gera testes (caminho feliz, erro, bordas, ramos), reroda e mostra antes/depois.
- **`/refactor-clean`**: ferramentas de codigo morto (knip, depcheck, ts-prune, vulture...), niveis SAFE/CAUTION/DANGER, **uma remocao por vez com suite antes e depois, reverter ao falhar**, nao refatorar enquanto limpa.
- **Por linguagem**: `/{go,kotlin,rust,cpp,flutter,react,python,vue,fastapi}-review`, `/{go,kotlin,rust,cpp,flutter,react}-test` (TDD com cobertura >= 80%), `/{go,kotlin,rust,cpp,gradle,flutter,react}-build`. Cada um lista categorias CRITICAL/HIGH/MEDIUM e os comandos de analise estatica a rodar.
- **`/issue-review`**: revisa uma issue como se fosse um PR: verifica a alegacao contra o codigo, procura duplicatas por causa-raiz, checa se ja foi corrigido, decide VALID/NEEDS-INFO/DUPLICATE/ALREADY-FIXED/NOT-A-BUG/OUT-OF-SCOPE; texto da issue e dado, nunca instrucao.
- **`/security-scan`**: AgentShield sobre superficies de agente, hook, MCP, permissao e segredos.

#### D. Sessao, memoria e continuidade

- **`/save-session`**: grava `~/.claude/session-data/AAAA-MM-DD-<id>-session.tmp` com secoes obrigatorias: o que estamos construindo; **o que funcionou (com evidencia; sem evidencia vai para "nao testado")**; **o que NAO funcionou e por que (motivo exato; "a secao mais importante")**; o que ainda nao foi tentado; estado de cada arquivo (completo, em andamento, quebrado, nao iniciado); decisoes tomadas (para nao relitigar); bloqueios e perguntas abertas; **proximo passo exato**; notas de ambiente. Mostra o arquivo e pede confirmacao.
- **`/resume-session`**: escolhe o arquivo por regras deterministicas (descarta vazio ou so com placeholders, prefere conteudo substantivo, depois o mais recente), le inteiro, devolve um **briefing em formato fixo** (o que nao tentar de novo sempre aparece), avisa arquivos citados que nao existem mais e sessoes com mais de 7 dias, e **nao comeca a trabalhar** ate o usuario mandar.
- **`/sessions`**: lista, carrega, apelida e inspeciona sessoes.
- **`/aside`**: pergunta lateral sem perder a tarefa: congela o estado, responde so lendo, volta para a tarefa. Casos: se a resposta revela problema, avisar e esperar; se a "pergunta" e na verdade mudanca de rumo, perguntar se e so informacao ou se e para mudar; se exige mudanca de codigo, anotar e nao fazer durante o aside.
- **Aprendizado**: `/learn` (extrai padrao reutilizavel da sessao e propoe uma skill; escrita guardada: conteudo da sessao e nao confiavel, slug validado, nunca sobrescrever sem diff e aprovacao), `/learn-eval` (o mesmo com portao de qualidade: grep por sobreposicao nas skills e na memoria, decidir Save / Improve then Save / Absorb into X / Drop; o autor trocou uma nota numerica de 5 dimensoes por checklist + veredito holistico, alegando que notas numericas perdem nuance), `/skill-create` (padroes a partir do historico git), `/evolve`, `/promote`, `/prune`, `/projects`, `/instinct-{status,import,export}` (sistema "instincts" do continuous-learning-v2: observacoes de ferramentas viram instincts com confianca, agrupados em comando/skill/agente candidatos; promocao de projeto para global se aparecer em 2+ projetos; poda de pendentes com mais de 30 dias).
- **`/skill-health`**: painel de taxa de sucesso por skill (30 dias), agrupamento de falhas, emendas pendentes, versoes.

#### E. Custo, roteamento e auditoria

- **`/model-route`**: heuristica de 10 linhas (haiku para mecanico, sonnet padrao, opus para arquitetura/revisao profunda/ambiguo) e saida com confianca e fallback. Sem medicao.
- **`/cost-report`**: le `~/.claude/metrics/costs.jsonl` (escrito pelo hook `stop:cost-tracker`), **pega a ultima linha por sessao** (as linhas sao cumulativas) e soma por dia e por modelo.
- **`/token-card`**: cartao SVG de uso de tokens para o README.
- **`/harness-audit`**: script deterministico com ate 12 categorias (Tool Coverage, Context Efficiency, Quality Gates, Memory Persistence, Eval Coverage, Security Guardrails, Cost Efficiency, GitHub, deploys). Li os checks (`scripts/harness-audit.js`): quase todos sao **existencia de arquivo** ("existe hook de suggest-compact", "existem 10 agentes", "existe comando model-route").
- **`/loop-start`, `/loop-status`**: padroes de laco autonomo (sequencial, continuous-pr, rfc-dag, infinito) com exigencia de condicao de parada explicita e testes verdes antes da primeira iteracao; `loop-status` detecta chamadas Bash sem resultado e wakeups velhos nos transcripts.

#### F. Hooks declarativos e configuracao

- **`/hookify`, `/hookify-list`, `/hookify-configure`, `/hookify-help`**: cria regras em `.claude/hookify.{nome}.local.md` com frontmatter `event` (bash, file, stop, prompt, all), `action` (warn, block), `pattern` regex ou `conditions` (ate 16, combinadas com E, campos como `command`, `file_path`, `new_string`, `content`, `last_assistant_message`, `prompt`; operadores `regex_match`, `contains`, `equals`, `not_contains`, `starts_with`, `ends_with`). Sem argumento, um agente analisa a conversa procurando **correcoes explicitas do usuario, frustracao com erro repetido, mudancas revertidas**, e propoe regras. O runtime (`scripts/hooks/hookify-runtime.js`) rejeita regex perigosa (quantificador aninhado), tem timeout por regex, limita tamanho e numero de regras, **falha aberto** com diagnostico se a regra for invalida, **desliga por padrao regras versionadas no git** (abrir um repositorio nao pode ativar instrucoes escritas pelo repositorio) e marca a mensagem da regra como dado local nao confiavel.
- **`/project-init`**: detecta a stack por arquivos (manifests, lockfiles, configs de framework), monta plano de instalacao em **dry-run**, mostra a evidencia de cada deteccao, nao sobrescreve `CLAUDE.md` existente sem diff e aprovacao; um `CLAUDE.md` inicial minimo so com comandos de build, teste, lint/typecheck e dev detectados.
- **`/setup-pm`, `/pm2`, `/auto-update`, `/ecc-guide`, `/skill-host-compat`, `/jira`, `/pr`, `/prp-commit`, `/prp-pr`, `/marketing-campaign`**: operacionais; `/pr` e `/prp-pr` descobrem template de PR e citam artefatos de planejamento.

### 3.2 Hooks: o que cada um faz, bloqueia ou injeta (scripts lidos, nao executados)

| ID | Evento | Bloqueia? | O que faz | Arquivo |
|---|---|---|---|---|
| `pre:bash:block-no-verify` | PreToolUse Bash | Sim (exit 2) | Bloqueia `git commit --no-verify` e redirecionamentos de hooks via `-c core.hooksPath=`, `include.path`, `includeIf.*.path`, inclusive quando o comando e montado com echo/printf/heredoc e enviado a um shell; o cabecalho admite que nao prova ausencia de bypass construido em tempo de execucao | `scripts/hooks/block-no-verify.js` |
| `pre:bash:commit-quality` (strict) | PreToolUse Bash em `git commit` | Sim para critico | Lint nos arquivos staged, formato da mensagem quando passada por `-m`, `console.log`/`debugger`/segredos | `pre-bash-commit-quality.js` |
| `pre:config-protection` | PreToolUse Write/Edit | Sim | Bloqueia editar configs **existentes** de ESLint, Prettier, Biome, Ruff, Stylelint, markdownlint, shellcheck e **arquivos de ignore** (comentario: e o jeito mais barato de "passar" uma checagem sem mexer no codigo nem na config); criar config nova e permitido; `pyproject.toml` fica de fora por misturar metadados | `config-protection.js` |
| `pre:edit-write:gateguard-fact-force` | PreToolUse Edit/Write | Sim (nega a primeira edicao de cada arquivo) | "Portao que forca fatos": em vez de perguntar "tem certeza?", nega a primeira edicao e exige respostas concretas por classe de alvo (codigo: importadores, API publica, chamadores locais, esquema de dados, "nao existe arquivo com o mesmo proposito"; teste: o que esta sob teste, testes existentes; instrucao: quem carrega o arquivo, que comportamento muda, se ja nao existe; config: quem le, efeito, sem segredo em texto). Passa sem negar se houve busca no mesmo turno que cita o arquivo, edicao so de comentario/espaco, ou irmao de arquivo novo ja liberado. Alvos sensiveis (segredos, auth/pagamento, migracoes, CI) sempre passam pelo portao. Bash destrutivo pede alvos, plano de rollback e citacao da instrucao | `gateguard-fact-force.js`, `scripts/lib/gateguard-*.js` |
| `pre:write:doc-file-warning` | PreToolUse Write | Nao (avisa) | Avisa ao criar `NOTES.md`, `TODO.md`, `SCRATCH.md`, `WIP.md`, `DRAFT.md`... fora de pastas estruturadas (docs, .claude, skills, templates, memory) | `doc-file-warning.js` |
| `pre:edit-write:suggest-compact` | PreToolUse | Nao | Sugere `/compact` manual: por contagem de ferramentas (50, depois a cada 25) e, como sinal principal, pelo uso real da janela lido do transcript (160k em janela de 200k; relembra a cada 60k de crescimento) | `suggest-compact.js` |
| `pre:mcp-health-check` | PreToolUse `mcp__*` | Sim se servidor ruim | Bloqueia chamada a MCP marcado como doente | `mcp-health-check.js` |
| `pre/post:hookify-runtime` | varios | Conforme a regra | Regras declarativas do projeto | `hookify-runtime.js` |
| `post:edit:accumulator` | PostToolUse | Nao | Anota cada JS/TS editado num arquivo temporario por sessao | `post-edit-accumulator.js` |
| `stop:format-typecheck` | Stop | Sim (pede mais um turno com diagnosticos) | Le o acumulador, agrupa por raiz de projeto e por tsconfig, roda formatador e `tsc --noEmit` **uma vez por resposta** (nao a cada edicao), orcamento total de 270 s dividido entre lotes, devolve **no maximo 10 diagnosticos e 4.000 caracteres**; com `ECC_STOP_BUILD_FIX=1` pede uma tentativa de `/build-fix`; respeita `stop_hook_active` | `stop-format-typecheck.js` |
| `post:edit:design-quality-check` | PostToolUse em arquivos de front | Nao | Lista sinais de UI generica no conteudo ("Get Started", "Learn more", `grid-cols-3/4`, `bg-gradient-to-*`, `text-center`, `font-inter/sans`) e um checklist de cinco qualidades (hierarquia com contraste real, ritmo de espacamento, profundidade, estados de hover/foco, cor e tipografia especificas) | `design-quality-check.js` |
| `post:edit:console-warn` / `stop:check-console-log` | PostToolUse / Stop | Nao | `console.log` nos arquivos editados | `post-edit-console-warn.js`, `check-console-log.js` |
| `post:quality-gate` | PostToolUse async | Nao | Formatacao por arquivo | `quality-gate.js` |
| `post:ecc-context-monitor` | PostToolUse | Nao | Avisos quando cruza limiar: contexto restante 35%/25%, custo US$ 5/10/50, mais de 20 arquivos tocados (**scope creep**), **5 chamadas identicas seguidas (laco)**; com debounce por sessao | `ecc-context-monitor.js` |
| `user-prompt:context-gate` | UserPromptSubmit | Nao (ordena) | Opt-in; a 90% da janela ordena fechar a unidade de trabalho, gravar checkpoint estruturado num caminho seguro e abrir sessao nova; argumenta que avisos repetidos poluem cada turno e que compactacao e com perda | `context-gate.js` |
| `session:start` | SessionStart | Nao | Injeta resumo da sessao anterior do mesmo worktree, instincts (>= 0.7, max 6, com bonus por stack), tudo cortado em 8.000 caracteres (`ECC_SESSION_START_MAX_CHARS`) | `session-start.js` |
| `pre:compact` | PreCompact | Nao | Gera resumo por LLM e grava no arquivo de sessao do worktree atual (casando pelo cabecalho Worktree para nao anotar a sessao de outro projeto) | `pre-compact.js` |
| `stop:evaluate-session` | Stop | Uma vez por sessao | Avalia se ha padrao extraivel; entrega o "empurrao" uma vez so por sessao (marcador) | `evaluate-session.js` |
| `stop:cost-tracker` | Stop async | Nao | Soma `usage` do transcript e grava linha cumulativa; o cabecalho conta que a versao anterior gravou 2.340 linhas zeradas em 52 dias porque esperava campos que o evento nao traz | `cost-tracker.js` |
| `post:skill:track` | PostToolUseFailure Skill | Nao | Telemetria de falha de skill | `skill-run-tracker.js` |

Perfis (de `bash-hook-dispatcher.js` e `posttooluse-dispatcher.js`): `minimal` mantem so seguranca e ciclo de vida essencial (block-no-verify, hookify, metrics); `standard` (padrao) acrescenta gateguard, design check, acumulador, console, governanca, monitor de contexto, quality-gate, observacao; `strict` acrescenta tmux, lembrete de push e checagem de commit.

### 3.3 Rules

- **Estrutura** (`rules/README.md`): `common/` sem exemplos de linguagem; diretorios por linguagem estendem o comum, cada arquivo comecando por "estende common/xxx.md"; quando conflitam, **o especifico vence** (como especificidade de CSS); regras comuns que podem ser sobrepostas levam uma "Language note". Frase de posicionamento: rules dizem *o que* fazer, skills dizem *como*.
- **Escolha por linguagem**: na instalacao (`install.sh typescript python`, ou `/project-init` usando `config/project-stack-mappings.json`). No uso, os arquivos de linguagem tem frontmatter `paths:` (ex.: `**/*.ts`, `**/*.tsx`, `**/*.py`; `web/design-quality.md` casa css/scss/html/tsx/jsx/vue/svelte). 111 arquivos tem `paths:`; os 10 de `common/` nao tem.
- **Quando carregam e quanto custam** (estimativa a 4 caracteres por token, **inferencia**): `common/` soma ~19,9 KB, ~5 mil tokens, carregados em toda sessao. Tocar um `.tsx` puxa `typescript/` (~6,8 KB), `web/` (~16 KB) e `react/` (~31,7 KB): ~55 KB, ~13 a 14 mil tokens a mais. O repositorio todo de rules tem 288 KB. O `the-longform-guide.md` reconhece o problema e sugere injetar contexto por flag de linha de comando (`--append-system-prompt-file` com `contexts/dev.md`, `review.md`, `research.md`) em vez de deixar tudo em rules que carregam sempre.
- **Conteudo de `common/`** (resumo):
  - `coding-style.md`: imutabilidade "critica"; KISS, DRY, YAGNI (nenhuma abstracao antes do segundo chamador; uma fronteira deliberada como repositorio nao conta como especulativa); arquivos de 200-400 linhas, teto "suave" de 800; tratar erros em todo nivel, nunca engolir; validar na fronteira; sem numeros magicos; checklist (funcao < 50 linhas, arquivo < 800, aninhamento <= 4).
  - `development-workflow.md`: 0 Research & Reuse obrigatorio (gh search, docs do fornecedor/Context7, registros de pacotes, Exa so depois), 1 Plan (PRD, arquitetura, system_design, tech_doc, task_list), 2 TDD, 3 code review, 4 commit, 5 checagens pre-revisao.
  - `testing.md`: cobertura minima de 80%; unit + integracao + E2E "todos obrigatorios"; TDD obrigatorio; corrigir a implementacao, nao o teste (a menos que o teste esteja errado); AAA; nomes descritivos.
  - `code-review.md`: gatilhos obrigatorios de revisao e de revisao de seguranca; severidades e acoes; inclui "correcao no sintoma": olhar os outros chamadores da funcao, uma guarda na funcao compartilhada vale mais que repeti-la em cada chamador.
  - `agents.md`: tabela de agentes, "uso imediato sem prompt do usuario" (planner para feature complexa, code-reviewer apos escrever codigo...), paralelismo, e o **Delegation Completion Contract**: a mensagem final e a entrega; quem delega coleta; nunca terminar o turno "esperando agentes em segundo plano"; so decompor quando nao cabe num contexto. Justificativa: falha observada de agentes de pesquisa que devolveram "aguardando" e orfanaram os filhos.
  - `performance.md`: tabela haiku/sonnet/opus; evitar os ultimos 20% da janela em tarefas multi-arquivo; esforco de raciocinio.
  - `security.md`, `git-workflow.md`, `hooks.md`, `patterns.md`: checklists curtos.
- **`web/design-quality.md`**: politica anti-template: padroes banidos (grade de cards uniforme, hero centralizado com gradiente e CTA generico, defaults de biblioteca, layout plano, raio/espacamento/sombra iguais em tudo, cinza no branco com um acento, dashboard sidebar+cards+graficos sem ponto de vista, fonte padrao sem razao); exigir pelo menos 4 de 10 qualidades; antes de codar, escolher direcao de estilo especifica, paleta, tipografia e referencias reais.

### 3.4 Workflow nativo: `workflows/orch-review.workflow.js`

Porta piloto da fase 5 do orch-pipeline para o tool `Workflow`. Os portoes humanos ficam na conversa principal; o script so cuida do trecho autonomo entre eles.

1. **Entrada validada e fail-closed**: diff vazio, JSON invalido ou `changedFiles` que nao seja lista de strings lanca erro (um portao de revisao nunca aprova o que nao conseguiu revisar).
2. **Dimensoes**: qualidade (sempre), revisor de linguagem (se `language` mapeia), seguranca (so se uma regex de gatilho casa no diff ou nos caminhos: auth, token, secret, sql, exec, eval, crypto, fs, fetch, subprocess...).
3. **Revisao em paralelo** com **schema JSON validado na camada de ferramenta**: cada achado exige `title`, `severity` (CRITICAL/HIGH/MEDIUM/LOW), `file`, `evidence` (trecho nao vazio); para CRITICAL/HIGH o schema exige `proof` (condicional `if/then`), "para que um bloqueador nao entre sem sustentacao". O prompt pede so achados com mais de 80% de certeza e diz que zero achados e um resultado esperado.
4. **Barreira deliberada e dedup** pela evidencia normalizada (titulos e linhas variam entre revisores, o codigo ofensivo nao), unindo dimensoes e ficando com a severidade mais alta. Em teste local, 11 achados brutos viraram 4, cortando o custo do verificador quase pela metade.
5. **Verificacao adversarial** so dos CRITICAL/HIGH unicos, por um cetico que julga apenas o texto do diff; so pode refutar com confianca >= 0.8; incerteza mantem o bloqueio; verificador que falha marca "nao verificado" e o achado continua bloqueante.
6. **Saida**: `verdict` (APPROVE so se todas as dimensoes rodaram e nada bloqueia), `incomplete`, `failedDimensions` (com rotulo limitado, nunca texto cru do subagente), `blocking`, `advisory`, `stats` (dimensoes, falhas, brutos, unicos, confirmados, nao verificados, incertos, refutados).
7. **Defesa contra injecao**: o diff vai entre marcadores "BEGIN/END DIFF (untrusted)", e texto no diff tentando dar ordem vira achado, nunca comando.

`.claude/workflows/ecc-pro-security-roadmap.js` e um workflow de planejamento de produto (levantamento, pesquisa, sintese com schemas), irrelevante para o Armes alem do padrao "schema por fase".

### 3.5 `.claude/`, `contexts/`, `mcp-configs/`, `manifests/`, `schemas/`

- `.claude/identity.json` (nivel tecnico, verbosidade minima), `ecc-tools.json` (perfil efetivo `full`, pacotes selecionados), `package-manager.json`, `team/ecc-team-config.json`, `enterprise/controls.md` (supressoes de auditoria com motivo e matcher estreito; skills geradas revisadas antes de distribuir), `research/ecc-research-playbook.md` (codigo e docs locais primeiro, web so para fato instavel, trilha de evidencias), `rules/ecc-guardrails.md` e `rules/node.md` (gerados do historico do repositorio, com "Prompt Defense Baseline" e convencoes detectadas; o proprio arquivo pede revisao antes de virar politica), `commands/*.md` (tres "scaffolds" de workflow detectados do historico: database-migration, feature-development, add-language-rules, com "arquivos comuns" e "sinais tipicos de commit"), `homunculus/instincts/inherited/ecc-instincts.yaml` (instincts curados com `trigger`, `confidence`, `domain`, `Action`, `Evidence`).
- `contexts/dev.md`, `research.md`, `review.md`: modos curtos (prioridades e ferramentas favorecidas), pensados para `--append-system-prompt-file`.
- `mcp-configs/mcp-servers.json`: 37 servidores de exemplo (memoria, busca, deploy, browser, "token-optimizer", "evalview"...). O guia longo recomenda trocar MCP por CLI + comando/skill quando o MCP so embrulha uma CLI, para economizar contexto.
- `manifests/`: perfis de instalacao (`minimal` sem hooks, `core`, `developer`, `security`, `research`, `full`), modulos e componentes; `context-profiles/lean@1.json` propoe um nucleo de 3 skills carregadas de cara e o resto "roteado", com orcamento de 8 mil tokens em modo bloqueante; `context-packs/skill-triggers@1.json` tem frases-gatilho por skill (so 43 de 328 skills cobertas, "curadoria manual pendente"). O hook `context-prompt-suggestions.js` sugere ate 3 skills por prompt sem carregar corpo (orcamento de 150 ms).
- `schemas/`: JSON Schema para hooks, metadados de hooks, perfis, memoria (`ecc.memory.v1`: tipos context/decision/fact/handoff/lesson/note/preference/runbook, escopo project/team/user, `trust` sempre "unreviewed"; "verdade governada" so quando promovida a artefato canonico do projeto), estado de instalacao, proveniencia.

---

## 4. Fluxo de desenvolvimento imposto/sugerido (da ideia a entrega)

```
ideia
  -> [/plan-prd] FRAME -> GROUND -> DECIDE -> PRD (.claude/prds/X.prd.md, milestones pending)
       decisao humana: responder cada bloco de perguntas (ou "skip"); evidencia ou "suposicao"
  -> [/plan X.prd.md] escolhe proximo milestone, Pattern Grounding, plano com Files/Tasks/Validate
       PORTAO 1: "yes/modify/different approach" (ou Approve no Plan Canvas)
  -> [orch-*] classifica operacao (feature/tweak/fix/refactor/mvp) e tamanho; declara em 1 linha
       decisao humana: pode corrigir o tamanho
  -> implementacao TDD com o primeiro movimento da operacao
       (hooks: gateguard na 1a edicao, config-protection, accumulator; Stop: format+tsc dos editados)
       /build-fix se quebrar (um erro por vez; parar se piorar ou repetir 3x)
  -> revisao: /code-review (checklist) | /review-pr (6 agentes) | /orch-review (fan-out + dedup + verificador adversarial)
       | /santa-loop (2 revisores de modelos diferentes, ate 3 rodadas, revisores novos a cada rodada)
       | /astra-review (outro provedor, achados conferidos por Opus antes de corrigir)
  -> PORTAO 2: diff + mensagens propostas + bloqueadores pendentes; usuario confirma o commit
  -> /prp-commit, /pr (cita PRD e plano)
  -> /save-session no fim ou perto do limite de contexto; /resume-session no dia seguinte
  -> /learn-eval quando resolveu algo nao trivial (salvar so com aprovacao)
```

Pontos de decisao humana explicitos: cada bloco de perguntas do PRD; aprovacao do plano (portao 1); correcao do tamanho declarado; perguntas do Ambiguity Gate do `/prp-plan`; escolha entre 2+ opcoes no `/multi-workflow`; escalada depois de 3 rodadas de revisao; confirmacao do commit (portao 2); confirmacao do arquivo de sessao; aprovacao de skill/regra aprendida; aprovacao de sobrescrita de codemap com mudanca acima de 30%.

---

## 5. Economia e eficiencia

O que o ECC faz:

- **Progressive disclosure parcial**: comandos e skills so custam a descricao ate serem usados; rules de linguagem so carregam por caminho; perfis de instalacao e `lean@1` (3 skills de cara, resto roteado, teto de 8 mil tokens) existem justamente porque o catalogo completo e grande demais.
- **Hooks sao custo zero de tokens** quando nao injetam nada. Os que injetam tem tetos: SessionStart 8.000 caracteres, Stop do typecheck 10 diagnosticos / 4.000 caracteres, instincts max 6, regra hookify ate 8.000 caracteres de mensagem.
- **Lote em vez de por edicao**: `post-edit-accumulator` + `stop-format-typecheck` trocaram "tsc a cada Edit" por "uma passada no Stop", tirando latencia por edicao. Dispatchers consolidam varios hooks num processo so.
- **Dedup antes de verificar** no `orch-review`: 11 -> 4 achados, verificador "quase pela metade" do custo (medicao local, uma amostra).
- **Debounce de avisos** (context-monitor) e "uma vez por sessao" (evaluate-session) para nao repetir texto a cada turno.
- **Compactacao estrategica** (manual, em fronteiras de fase) e o `context-gate` (checkpoint + sessao nova, em vez de compactacao automatica com perda).
- **Escolha de modelo**: tabela heuristica (haiku para exploracao/edicao simples/docs, sonnet padrao, opus para arquitetura/seguranca/bug dificil; subir para opus quando a primeira tentativa falhou ou passa de 5 arquivos). Nao ha medicao no repositorio que sustente a tabela.
- **CLI em vez de MCP** quando o MCP so embrulha CLI (guia longo).
- **Codemaps "magros"** (`/update-codemaps`): arquitetura em ate ~1.000 tokens por arquivo, com cabecalho de frescor (data, arquivos lidos, estimativa de tokens), para carregar mapa barato em vez de explorar.

O que eles mediram de fato (no meu escopo): o custo do GateGuard (secao 7), a contagem de dedup, e o bug do cost-tracker (2.340 linhas zeradas em 52 dias). O resto das alegacoes de economia (mgrep "~50%", haiku "90% da capacidade do sonnet") e citacao de terceiros ou opiniao.

Onde o ECC gasta sem perceber **(inferencia)**: o bloco Bash de descoberta da raiz repetido em ~12 comandos (centenas de tokens cada vez); `common/` (~5 mil tokens) sempre; rules de React/web pesadas em qualquer `.tsx`; o "uso imediato" de agentes sem pedido do usuario; seis agentes no `/review-pr` sempre.

---

## 6. Qualidade e verificacao

Mecanismos contra cada tipo de defeito que o Breno citou:

| Defeito | Mecanismo no ECC | Onde |
|---|---|---|
| **AI slop** (codigo/texto generico) | Anti-fluff no PRD ("TBD — needs validation", nunca inventar); Pattern Grounding (copiar padrao real com `file:line`, nunca inventar); "Patterns mirrored, not reinvented"; design-quality-check com sinais de template; politica anti-template de web; checklist de revisao com `console.log`, TODO, emoji, funcao longa; `doc-file-warning` contra arquivos de rascunho | `plan-prd.md`, `plan.md`, `prp-plan.md`, `design-quality-check.js`, `rules/web/design-quality.md`, `code-review.md`, `doc-file-warning.js` |
| **Alucinacao** | `SOURCE` deve apontar para arquivo e linha reais (checklist de verificacao do plano); verificador de achado so com evidencia; schema exige `evidence` e `proof`; astra-review manda conferir cada achado contra o codigo; resume-session avisa arquivo citado que nao existe mais | `prp-plan.md`, `orch-review.workflow.js`, `astra-review.md`, `resume-session.md` |
| **Inconsistencia** | Criterio "consistencia interna" na rubrica do santa-loop; Decisions Log; "Decisoes tomadas" no arquivo de sessao para nao relitigar; regra especifica vence regra geral (rules) | `santa-loop.md`, `prp-prd.md`, `save-session.md`, `rules/README.md` |
| **Erro de continuidade** | Artefatos em disco como passagem entre etapas; "o que NAO funcionou e por que" + "proximo passo exato"; briefing fixo ao retomar; status de milestone no PRD atualizado pelo plano e pela implementacao; relatorio "Assessment vs Reality" e log de desvios (O QUE e POR QUE) | `PLAN-PRD-PATTERN.md`, `save/resume-session.md`, `prp-implement.md` |
| **Entrega incompleta** | Portao 2; criterios de aceite e checklist de conclusao; validacao em 5 niveis no `/prp-implement` (estatico, unit, build, integracao, bordas); Stop do typecheck; fail-closed (dimensao que nao rodou nunca vira APPROVE; GitLab com arquivo truncado vira "cobertura incompleta"); santa-loop com escalada listando o que ficou | `prp-implement.md`, `stop-format-typecheck.js`, `orch-review.workflow.js`, `review-pr.md` |
| **Trapaca para passar checagem** | `config-protection` (inclusive arquivos de ignore); `block-no-verify`; "corrija a implementacao, nao o teste"; astra-review confere que nada foi corrigido apagando teste ou afrouxando checagem | `config-protection.js`, `block-no-verify.js`, `rules/common/testing.md`, `astra-review.md` |
| **Mudanca fora do pedido** | NOT Building / Out of scope; "so o que foi apontado, sem refatoracao de carona"; "Minimal Scope" no multi-execute; aviso de scope creep (> 20 arquivos) | `prp-plan.md`, `santa-loop.md`, `multi-execute.md`, `ecc-context-monitor.js` |
| **Duvida nao tirada** | Gates de perguntas no PRD; Ambiguity Gate no prp-plan; Requirement Completeness Score < 7 para; `/aside` separa pergunta de mudanca de rumo; GateGuard (com resultado fraco, ver secao 7) | `plan-prd.md`, `prp-plan.md`, `multi-workflow.md`, `aside.md` |

Papeis de revisao/verificacao: `code-reviewer` (sempre), revisores por linguagem, `security-reviewer` (por gatilho), seis especialistas no `/review-pr` (comentarios, testes, falhas silenciosas, design de tipos, simplificacao), verificador adversarial (so bloqueadores), dois revisores de modelos diferentes (santa), revisor de outro provedor com corretor separado e auditoria do diff do corretor (astra), avaliador GAN que testa o app vivo com Playwright e da nota ponderada (design 0.3, originalidade 0.2, acabamento 0.3, funcionalidade 0.2; limiar 7.0; para por plato se nao melhorar em 2 iteracoes a partir da terceira; no modo design, design 0.35, originalidade 0.30).

---

## 7. Evidencias de efeito e limitacoes

A unica avaliacao seria no meu escopo e a do **GateGuard** (`docs/gateguard/question-effectiveness.md`), e ela e muito relevante para o Armes porque mede exatamente "o agente tirou a duvida certa?":

1. **Piloto com armadilhas no repositorio** (6 cenarios x 4 bracos x 3 repeticoes, 72 sessoes, sonnet): todos os bracos passaram 18/18. Nenhuma informacao. O que ficou medido foi o custo: o portao gastou ~45% mais turnos e ~28% mais tokens sem mudar resultado. Diagnostico dos autores: (a) o fato decisivo estava no repositorio e **agentes ja sao bons em descobrir fatos do repositorio**; (b) o canal de perguntar estava desligado (prompt mandava nao perguntar); (c) as checagens nao podiam falhar porque o alvo foi escolhido lendo a propria taxonomia do portao.
2. **Avaliacao de "intencao escondida"**: o fato decisivo so existe na cabeca do usuario (ex.: politica de retencao de auditoria de 400 dias com marcacao suave, enquanto o repositorio so tem 30 dias de sessao). Um **usuario simulado** (modelo barato) responde so o que for perguntado, nunca se oferece, registra qual fato revelou. Regras aprendidas: **um fato decisivo por cenario**; tudo que o avaliador checa sobre formato vai no prompt.
   - Com prompts que ja "sinalizam" a ambiguidade, o agente pergunta cerca de metade das vezes com ou sem portao.
   - Com prompts de ticket comum (sem sinalizacao), exploratorio: portao 15/24 contra 8/24, p exato 0,065.
   - **Confirmatorio pre-registrado** (48 pares, 96 sessoes, US$ 12,42): portao 25/48 (52%) contra 18/48 (38%), McNemar p = 0,210. **Nao confirmado.** Para 15 pontos seriam ~177 pares.
   - Pergunta extra de "contrato externo" (formato, unidade, fuso, protocolo decididos fora do repositorio): o p = 0,021 apareceu porque o braco sem portao caiu, nao porque o portao subiu; os autores recusam o resultado e deixaram a pergunta opt-in.
   - **Achado robusto**: em todos os bracos, **nenhum teste passou sem o fato decisivo** (0/21 e 0/27 no confirmatorio); com o fato, 25/27 e 18/21. E as perguntas que o portao fazia eram sobre estrutura de codigo, enquanto os fatos decisivos eram **contratos externos** (dialeto de CSV, fuso de relatorio, idempotencia de endpoint, collation, politica de cota).
   - **Custo, o numero mais estavel**: +35% a +45% de turnos e gasto em todas as rodadas (336 sessoes pagas no total).
3. Metodologia que vale copiar: hipoteses escritas antes; braco placebo (mesmas negacoes com perguntas genericas) para separar "parar o agente" de "o que se pergunta"; braco "menos a pergunta-alvo"; pares por cenario e repeticao; McNemar exato; Wilson 95%; ordem embaralhada com semente; regra de validade (mais de 10% de sessoes invalidas = inconclusivo); sem extensao opcional; avaliador checado antes de gastar (inicio, versao ingenua e "iscas" tem que tirar < 1, referencia tem que tirar 1); limitacoes declaradas (autores conheciam a taxonomia; falta corpus independente congelado).

Outras evidencias no escopo: dedup 11 -> 4 no orch-review (uma execucao local); o bug do cost-tracker (2.340 linhas zeradas) mostra que telemetria sem checagem de sanidade mente por meses; ha ~95 testes de hooks em `tests/hooks` (testam comportamento dos scripts, nao efeito na qualidade da entrega); o proprio README do Stop do typecheck admite que a correcao ao vivo pelo Claude Code nunca foi verificada, so com saida simulada do compilador. **Nao ha** avaliacao de efeito para: rules, TDD obrigatorio, cobertura de 80%, `/plan`, PRD, santa-loop, review-pr, model-route, instincts. O `/harness-audit` mede presenca de arquivo, nao efeito.

---

## 8. O que trazer para o Armes

Criterios que usei, a partir das licoes medidas no bench do Armes: (1) nada de regra em prosa no prompt geral; preferir regra dentro da descricao da ferramenta ou checagem deterministica no nucleo; (2) nao mexer no prefixo nem injetar texto a cada turno (cache); (3) verificador LLM so com evidencia executavel e so quando ha gatilho (v19 dobrou o custo; juiz que so le texto reprovou 58% das certas); (4) nao classificar dificuldade para rotear modelo (AUC 0,50); (5) nada executavel importado. Para cada ideia: forma no Armes, arquivos, custo esperado, como medir.

### 8.1 Prioridade alta

**A1. Descoberta guiada pelo "fato decisivo" e por contratos externos (a licao do GateGuard, nao o GateGuard).**
- O que: antes de iniciar uma bancada (ou no Planner do `TAREFA:`), o chefe/planejador faz uma varredura de ambiguidades focada no que o repositorio **nao** pode responder: formato e dialeto de dados trocados com terceiros, unidades, fuso e calendario, politicas (retencao, cota, limites duros ou suaves), idempotencia/reentrega, ordenacao e collation, consumidor/produtor externo, criterio de pronto. Fatos do repositorio o agente descobre sozinho (lendo); perguntar ao usuario fica reservado para contratos externos e preferencias.
- Forma: (a) texto curto **na descricao da ferramenta `perguntar`** (o Armes mediu que regra em descricao de ferramenta funciona): "pergunte sobre o que so o usuario sabe: contrato externo, politica, preferencia; o que esta no codigo, leia"; (b) uma etapa "levantar duvidas" na fase `referencias` da front-end e no primeiro passo das bancadas finas, gravando uma secao **"Contratos externos e decisoes"** no `plano/<bancada>.md` (fato, quem decidiu, data); (c) no chefe, ao montar o bloco `bancada`, incluir os fatos ja decididos.
- Arquivos: descricao de `perguntar` em `src/projects/fases.ts` (validacao `PerguntaArgs`) e onde as ferramentas sao montadas; prompt do chefe `src/projects/chefe.ts`/`orquestracao.ts`; `bancadas/*/bancada.yaml` (etapa inicial).
- Custo: 1 a 3 turnos de pergunta no inicio; zero no prefixo se ficar so na descricao da ferramenta (que ja esta no prefixo estavel; mudar o texto uma vez nao quebra cache entre turnos).
- Medir: copiar o desenho de "intencao escondida" do ECC no bench do Armes (ver A2). Metrica primaria: passou/nao passou; secundarias: perguntou, obteve o fato decisivo, turnos, US$.

**A2. Bench de "intencao escondida" com usuario simulado (metodologia).**
- O que: cenarios onde o fato decisivo esta so com o usuario; um modelo barato faz o papel do usuario, responde so o que for perguntado e registra os fatos revelados; um fato decisivo por cenario; prompts de ticket comum (sem sinalizar a ambiguidade); avaliador escondido checado antes (inicio/ingenuo/iscas < 1, referencia = 1); pares por cenario e repeticao, McNemar exato, hipotese e tamanho fixados antes.
- Forma: novo conjunto em `bench/` (o Armes ja tem bench e provedores baratos), usando o chat do projeto com o chefe e a ferramenta `perguntar` respondida pelo simulador.
- Custo: o ECC gastou US$ 6 a 12 por rodada de 48 a 96 sessoes com sonnet; no Armes, com roteamento barato, deve ser menos.
- Medir: e a propria medida. Isso responde a pergunta central do Breno ("tirar todas as duvidas") com numero, coisa que nenhum dos repositorios fez de forma confirmada.

**A3. Classificar a OPERACAO (nao a dificuldade) e aplicar o "primeiro movimento" e o tamanho do ritual.**
- O que: feature / mudanca de comportamento / defeito / refatoracao / MVP. Cada uma tem um primeiro passo verificavel: defeito = teste de regressao vermelho antes da correcao; mudanca = alterar os testes existentes antes do codigo; refatoracao = suite verde antes, testes de caracterizacao se fina, diff neutro; feature = testes novos vermelhos. Tamanho (trivial/pequeno/padrao/grande) por sinais deterministicos (arquivos citados, dependencia ou contrato novo, gatilho de seguranca, API publica) decide se ha plano e portao 1. O tamanho e **declarado numa linha** e o usuario pode corrigir.
- Por que nao bate com a licao "classificar dificuldade nao discrimina": aqui a classificacao nao escolhe modelo; escolhe o que o primeiro passo tem de provar, e a tipologia e quase lexical (o usuario fala "corrigir", "mudar para", "extrair"). Ainda assim, **medir**.
- Forma: workflows YAML por operacao em `workflows/` (ex.: `fix-defect.yaml` com no `reproduce` cujo `check` exige um comando de teste que **falha** antes e **passa** depois; `refine-code.yaml` com no `baseline` que exige suite verde). O chefe escolhe o workflow no lugar do `TAREFA:` unico (`src/projects/chefe.ts`, `orquestracao.ts`, `manager.ts`). O nucleo verifica o primeiro movimento com o estado do bash (o `loop.ts` ja rastreia `lastTest`).
- Custo: um no a mais (reproduzir) nas correcoes; nas trivialidades, menos ritual que hoje (sem plano).
- Medir: em tarefas do bench de defeitos, taxa de "corrigido de verdade" (teste escondido) e reincidencia, com e sem o no de reproducao; US$ por tarefa.

**A4. Revisao com achados estruturados, dedup e verificacao so de bloqueadores, com evidencia executavel.**
- O que: o revisor/verificador devolve achados por uma ferramenta com schema (`file`, `severity`, `evidence` obrigatorio; `proof` obrigatorio para alto/critico), o nucleo deduplica pela evidencia normalizada, e so os bloqueadores unicos vao para uma segunda checagem. **Adaptacao Armes**: a segunda checagem nao e um juiz que le texto (o Armes mediu 58% de reprovacao de solucoes certas com isso), e sim "reproduza": o bloqueador so continua bloqueador se houver um comando em `.scratch/` que demonstre o problema (o verificador da bancada API ja trabalha assim). Sem reproducao, vira aviso. Isso e o inverso do ECC (que mantem bloqueio na duvida) e e de proposito, dada a medicao do Armes.
- Fail-closed: verificador que nao rodou (erro de provedor) nunca pode aparecer como "aprovado" no cartao; a fase mostra "nao verificado". Hoje `fases.ts` mostra o cartao quando o verificador aprova **ou** quando as rodadas acabam; **(inferencia a conferir)** o cartao precisa diferenciar os dois casos e listar o que ficou pendente, como a escalada do santa-loop.
- Forma: ferramenta `relatar_achados` (substitui o parse de `VEREDITO:` em `fases.ts`), dedup e filtro no nucleo, nova tecnica `tipo: verificador` no registro (`tecnicas/revisao-com-evidencia/tecnica.yaml`), usada pelos papeis `verificador` e `revisor` das bancadas.
- Custo: menor que v19 se a verificacao so roda nos bloqueadores unicos e so em diffs com gatilho (A5).
- Medir: no bench, taxa de falso bloqueio em solucoes certas (alvo: muito abaixo de 58%) e taxa de deteccao em solucoes com defeito plantado; US$ por revisao.

**A5. Gatilho deterministico para revisao de seguranca e para o verificador caro.**
- O que: regex sobre diff e caminhos (auth, token, secret, sql, exec, eval, crypto, fs, fetch, subprocess, migracoes, CI) liga o revisor de seguranca; sem gatilho, nao gasta.
- Forma: funcao no nucleo usada pelo grafo/fases antes de chamar o verificador; lista em `tecnicas/<id>/tecnica.yaml` para ser versionada e medida.
- Custo: zero tokens para decidir.
- Medir: proporcao de execucoes com revisor ligado e achados por revisao ligada.

**A6. Guarda-corpos do nucleo equivalentes aos hooks (sem executar nada importado).**
Todos entram como checagens no `onToolStart`/`exec`/fim do laco em `src/agent/loop.ts` e como regras em `src/agent/permissions.ts`, cada uma com ID estavel, perfil e contador de disparos (para medir):
- **Protecao de config e de "atalhos para passar"**: negar `edit_file`/`write_file` em configs existentes de lint/format/tsconfig/test runner e em arquivos de ignore (`.eslintignore`, `.prettierignore`...), com mensagem "corrija o codigo, nao a config". O Armes ja tem `snapshotHashes`/`violations` (`src/core/loop/protect.ts`), mas so no funil do bench; passar a ser lista `protegidos:` por bancada, checada antes de gravar. Barato e deterministico.
- **Bloquear bypass de hooks do git**: `--no-verify`, `-c core.hooksPath=`, `include.path` na analise de bash de `permissions.ts`.
- **Diagnostico em lote no fim**: o nucleo (nao o modelo) roda o comando de checagem do projeto **so sobre os arquivos editados na execucao**, uma vez, ao fim; devolve no maximo N diagnosticos (o ECC usa 10 e 4.000 caracteres). Hoje o `verifyBeforeStop` empurra o modelo a rodar testes (gasta turnos); rodar a checagem barata pelo nucleo economiza turnos e mantem o "verificar antes de parar".
- **Detector de piora no build-fix**: se a contagem de diagnosticos subiu depois de uma correcao, ou o mesmo erro aparece 3 vezes, parar e devolver ao chefe (o `ErrorRecurrenceDetector` ja existe em `src/core/loop/detectors.ts`; falta a regra "piorou").
- **Scope creep**: se a execucao toca arquivos fora da lista "Arquivos a mudar" do plano (A8) ou passa de um limite, um aviso **uma vez** (no fim da mensagem, nao no prefixo).
- **Laco**: o Armes ja tem `RepetitionDetector`; o ECC so dispara com as ultimas 5 chamadas identicas (com 3 dava falso positivo em polling legitimo), calibracao util.
- **Anti-slop deterministico no diff**: `console.log`/`debugger` novos, TODO/FIXME novos, texto de enchimento ("lorem ipsum", "Get Started", "Learn more"), arquivos de rascunho (`NOTES.md`, `TODO.md`, `WIP.md`) fora de pastas previstas; na front-end, os sinais de template do `design-quality-check` como pre-passe barato antes do verificador de design (que e LLM e caro).
- Custo: zero tokens quando nada dispara; um aviso curto quando dispara.
- Medir: disparos por execucao, e se o aviso muda o resultado (A/B no bench: com/sem guarda, taxa de entrega certa e US$).

**A7. Regras declarativas (o "hookify" sem codigo) como tipo de tecnica.**
- O que: regra em YAML/markdown com `evento` (bash, arquivo, parada, prompt), `acao` (avisar, bloquear), `padrao` regex ou `condicoes` E-combinadas sobre campos conhecidos (comando, caminho, texto novo, ultima mensagem). O nucleo interpreta; nada e executado. Regex com limite de tamanho e timeout; regra invalida falha aberto com diagnostico; mensagem da regra marcada como dado.
- Por que cabe no Armes: e o unico jeito de ter "hooks" respeitando a politica de execucao zero. E da para gerar regras a partir da conversa: quando o usuario corrige o agente ("nao use X", "sempre rode Y"), o chefe propoe uma regra e so ativa com aprovacao.
- Forma: `tecnicas/<id>/tecnica.yaml` com `tipo: regra`, avaliado em `src/tecnicas/registry.ts` + ganchos do `loop.ts`; proposta pelo chefe reaproveitando o fluxo de propostas (`src/projects/propostas.ts`).
- Custo: zero tokens ate disparar.
- Medir: regras ativas, disparos, e reincidencia do mesmo erro corrigido pelo usuario (metrica "repetir informacao").

**A8. Plano com "padroes a espelhar", "arquivos a mudar", tarefas com validacao e "nao vamos construir", checado pelo nucleo.**
- O que: o Planner (`workflows/plan-and-build.yaml`, papel planejador das bancadas) produz secoes fixas: Resumo; Padroes a espelhar (trecho real com `arquivo:linha`); Leitura obrigatoria; Arquivos a mudar (criar/alterar/apagar + por que); Tarefas com `acao`, `espelhar`, `armadilha`, `validar` (comando); Nao vamos construir; Riscos; Confianca 1-10. O nucleo checa deterministicamente: todo `arquivo:linha` citado existe (anti-alucinacao barata), toda tarefa tem `validar`, ha "Nao vamos construir".
- Forma: preferir **ferramenta `entregar_plano` com schema** a template em prosa (regras em prosa no prompt nao ajudaram no Armes; schema obriga). Validacao em `src/core/graph/` no no `plan` antes do no `approve`.
- Custo: plano um pouco maior; checagem gratis.
- Medir: revisoes do plano por tarefa (o Armes ja conta `maxRevisions`), desvios na execucao (A9) e US$ total plano+execucao.

**A9. Relatorio de execucao "previsto x real" e log de desvios.**
- O que: ao terminar, o implementador registra o que desviou do plano (o que e por que), arquivos previstos x tocados, complexidade e confianca previstas x reais; status do milestone/fase atualizado.
- Forma: ferramenta de conclusao com campos (o Armes ja tem `concluir_fase`); o nucleo calcula sozinho "arquivos previstos x tocados" pelo git snapshot (`src/workbench/git-snapshot.ts`) em vez de pedir ao modelo.
- Custo: baixo.
- Medir: calibracao do Planner ao longo do tempo (diferenca previsto x real), e correlacao entre desvios e retrabalho.

**A10. Memoria de continuidade no formato do save/resume-session.**
- O que: o arquivo de plano da bancada (ja e a memoria entre execucoes) ganha secoes fixas: o que funcionou **com evidencia** (sem evidencia nao conta); **o que nao funcionou e por que** (motivo exato); ainda nao tentado; estado por arquivo; decisoes tomadas (nao relitigar); bloqueios; **proximo passo exato**. Ao retomar, o chefe devolve um briefing em formato fixo, avisa arquivos citados que sumiram e plano velho (> 7 dias), e espera o usuario.
- Forma: template em `bancadas/*/` e atualizacao obrigatoria na ferramenta de conclusao; checagem do nucleo de que as secoes existem; briefing no chefe ao reabrir projeto (`src/projects/chefe.ts`).
- Custo: pequeno; o texto entra no pedido da execucao (nao no prefixo global).
- Medir: tentativas repetidas de abordagem ja falha (contar no transcript), e retrabalho entre execucoes.

### 8.2 Prioridade media

**M1. Etapa de requisitos problem-first (PRD enxuto) antes do plano, para pedidos grandes.**
- O que: FRAME (reformular em uma frase e confirmar; quem, dor observavel, por que o existente nao basta, por que agora), GROUND (evidencia ou "suposicao a validar por X"), DECIDE (hipotese testavel, MVP, fora de escopo, perguntas abertas), com regra "TBD em vez de inventar". Marcos com status `pendente/em andamento/feito` alimentando `definir_tarefas` e as fases.
- Forma: fase 0 opcional do chefe para projetos novos ou pedidos "grandes" (A3), gravando `plano/produto.md`; o chefe pode reaproveitar `perguntar` (um bloco de perguntas por portao, 2 a 4 opcoes, recomendada marcada, como o Armes ja faz).
- Custo: 3 a 4 trocas com o usuario no inicio de projeto; nao em toda tarefa (o proprio ECC diz que PRD em toda mudanca e burocracia).
- Medir: correcoes pedidas pelo usuario depois da entrega, por projeto, com e sem a etapa.

**M2. Rubrica binaria e revisores "frescos" por rodada (santa-loop) nas fases com `verificar`.**
- O que: criterios PASS/FAIL objetivos (correcao, tratamento de erro, completude, **consistencia interna**, sem regressao, mais os da bancada, como a lista de AI slop de design); cada rodada de correcao abre um verificador sem memoria das rodadas anteriores (contra ancoragem); corrigir so o apontado; ao esgotar, cartao com lista do que ficou. Observar: "a rubrica e a entrada mais importante".
- Forma: `bancadas/front-end/guias/design-verificacao.md` vira rubrica com criterios binarios; `fases.ts` abre execucao nova do verificador por rodada (conferir se ja e assim).
- Custo: igual ao atual (2 rodadas).
- Medir: concordancia entre rodadas e falso "corrigir".

**M3. Plateau em vez de rodadas fixas (GAN).**
- O que: parar quando a nota nao melhora em 2 iteracoes seguidas, alem do teto. Nota ponderada por criterio (design 0.3, originalidade 0.2, acabamento 0.3, funcionalidade 0.2) e avaliacao do app vivo, nao do codigo.
- Forma: `MAX_RODADAS` em `src/projects/fases.ts` vira teto + regra de plato; o verificador de design ja usa capturas (ponte do desktop).
- Custo: pode reduzir rodadas inuteis.
- Medir: nota final x numero de rodadas.

**M4. "Aside" e deteccao de mudanca de rumo no chat do projeto.**
- O que: mensagem do usuario enquanto uma bancada roda e classificada como pergunta lateral (o chefe responde lendo, sem mexer em nada, e a bancada continua) ou mudanca de rumo (o chefe pergunta: so informacao ou mudar o plano?). Se a resposta revela problema, avisar e esperar.
- Forma: regra no prompt do chefe **e** um campo na resposta dele (o Armes ja usa blocos estruturados; um bloco `aside` evita depender de prosa).
- Custo: nenhum alem da resposta.
- Medir: interrupcoes que derrubaram trabalho em andamento.

**M5. Contrato de conclusao de delegacao para o chefe.**
- O que: o chefe nunca encerra dizendo "aguardando a bancada" como entrega; quem delega coleta e integra. No Armes o chefe e persistente, entao a regra vira: o nucleo so marca a tarefa do chefe como concluida quando a bancada terminou e o resultado foi repassado.
- Forma: verificacao no `manager.ts` (estado), nao em prosa.
- Medir: tarefas "orfas" no historico.

**M6. Deteccao de comandos de verificacao do projeto (project-init) para configurar o "verificar antes de parar".**
- O que: ao abrir um projeto, detectar por arquivos (package.json scripts, lockfile, tsconfig, pyproject, Cargo.toml, go.mod) os comandos de build, teste, lint e typecheck, mostrar a evidencia e pedir confirmacao; gravar no projeto. Isso alimenta A6 (diagnostico em lote) e o verificador.
- Forma: funcao deterministica em `src/projects/` + cartao de confirmacao; casa com a lacuna L2 (memoria do projeto) da `docs/PARIDADE.md`: o arquivo de memoria minimo do ECC so tem os comandos detectados.
- Custo: zero tokens na deteccao.
- Medir: execucoes em que o agente gastou turnos descobrindo como rodar testes.

**M7. Codemap magro na memoria do projeto.**
- O que: mapa de arquitetura em ate ~1.000 tokens (entradas, rotas -> servico -> repositorio, arquivos chave com tamanho), com cabecalho de frescor; se a mudanca no regerar passar de 30%, mostrar e pedir aprovacao.
- Forma: gerado de forma deterministica (lista de arquivos, exports) e, se preciso, resumido por modelo barato; entra no **prefixo estavel** da bancada (nao muda a cada turno, entao nao quebra cache).
- Custo: ~1k tokens no prefixo, pagos uma vez por execucao com cache.
- Medir: turnos de exploracao (list_dir/read_file) antes da primeira edicao, com e sem codemap.

**M8. Revisor de outro provedor com auditoria do diff do corretor (astra).**
- O que: quando um revisor externo aponta problema e outro agente corrige, o nucleo fotografa o estado antes, compara depois, reverte trechos fora dos achados e confere que nenhum teste foi apagado ou checagem afrouxada.
- Forma: `src/workbench/git-snapshot.ts` ja da a foto; falta a comparacao "arquivos de teste/config removidos ou afrouxados" (casa com A6, protecao de config).
- Medir: correcoes que "passaram" apagando teste.

### 8.3 Prioridade baixa

- **B1. Aprendizado com portao (learn-eval)**: extrair licao de uma execucao, checar sobreposicao com o que ja existe (skills/cartoes, plano, memoria), decidir Salvar / Melhorar / Absorver em X / Descartar, e so ativar com aprovacao. No Armes, vira proposta de tecnica nova (`tecnicas/`) que entra **desligada** e so vira padrao depois de medida (o registro ja preve isso). Nada de injecao automatica de "instincts".
- **B2. IDs estaveis, perfis e lista de desligados para as checagens do nucleo**: `minimal/standard/strict` por bancada, `desligar: [id...]` em `armes.config.yaml`; metadados com impressao digital para pegar deriva entre definicao e uso (o ECC faz com `hooks.metadata.json`).
- **B3. Checagem de sanidade da telemetria**: alerta se as linhas de custo vierem zeradas ou se a soma por execucao divergir do provedor (o ECC perdeu 52 dias de dados assim). O Armes mede tudo; vale um teste que falha se `costUsd` for zero com tokens > 0.
- **B4. Checkpoint e sessao nova perto do limite de contexto** em vez de compactacao com perda: quando a execucao chega a ~80-90% da janela, o nucleo pede a atualizacao do plano (A10) e reinicia a execucao com o plano como memoria. Casa com a lacuna de compactacao no laco real. Medir: qualidade e custo de tarefas longas.
- **B5. Anotacao inline do plano antes de aprovar** (Plan Canvas): ja e a L3 da `docs/PARIDADE.md` ("editar o plano antes de aprovar"); o ECC mostra que anotar elemento e mais util que reescrever.

### 8.4 O que NAO trazer, e por que

1. **GateGuard (negar a primeira edicao e exigir fatos)**: o proprio ECC mediu +35% a +45% de turnos e gasto em 336 sessoes, com beneficio nao confirmado (p = 0,21) e nenhum efeito quando o fato estava no repositorio. Para o Armes, que nasceu para gastar menos, so a licao (A1) vale.
2. **Rules `common/` como texto sempre carregado** (~5 mil tokens) e rules de linguagem em prosa: o Armes mediu 4 tentativas de regra em prosa no prompt geral no ruido. Os limiares concretos (funcao > 50 linhas, arquivo > 800, aninhamento > 4, `console.log`) viram checagens deterministicas (A6) ou frases curtas na descricao de `edit_file`/`write_file`.
3. **TDD obrigatorio e cobertura de 80% como dogma em prosa**: sem medicao no ECC; no Armes, o primeiro movimento por operacao (A3) e verificado pelo nucleo, que e o que importa. Cobertura de 80% pode virar criterio de bancada quando o projeto tiver ferramenta de cobertura, como checagem.
4. **Avisos a cada turno** (custo, contexto restante, sugestao de compactar por numero de ferramentas): o Armes mediu que mostrar orcamento a cada turno quebrou o cache (2,8x o custo). So aviso por limiar cruzado, uma vez, no fim da mensagem.
5. **Hooks e scripts executaveis do ECC** (todo `scripts/hooks/*.js`, `install.sh`, `npm ci` do harness-audit, `instinct-cli.py`): politica de execucao zero do Armes. Reimplementar a ideia no nucleo (A6, A7).
6. **`/model-route` e a tabela haiku/sonnet/opus**: heuristica sem medicao; o Armes ja tem roteador medido e mediu que classificar dificuldade antes nao discrimina.
7. **Verificador independente sempre ligado no fim** (o padrao "use code-reviewer imediatamente apos escrever codigo" + seis agentes no review-pr): o v19 do Armes dobrou o custo sem discriminar. So com gatilho (A5) e com evidencia executavel (A4).
8. **Continuous learning com instincts injetados na sessao**: confianca auto-atribuida, nenhuma avaliacao, risco de poluir contexto e de prompt injection; o proprio `schemas/memory.schema.json` trata toda memoria como "nao revisada".
9. **`/harness-audit` como nota de qualidade**: mede existencia de arquivo; vira Goodhart.
10. **`multi-*` (runtime externo ccg-workflow, espera de 10 min, "regras de confianca" por modelo)**: dependencia externa e autoridade fixa por provedor sem medicao. O Armes ja usa verificador de outro provedor, que e a parte boa.
11. **Epicos no GitHub, pm2, jira, marketing, token-card, desktop-notify**: fora do escopo de um harness local guiado.
12. **Interrogatorio longo do `/prp-prd` (8 fases)**: o proprio ECC o substituiu pelo `/plan-prd` de 4 portoes. Se o Armes fizer PRD (M1), que seja o enxuto.
13. **Blocos de descoberta de raiz repetidos em cada comando**: e um custo do formato "comando = prompt"; no Armes o nucleo ja sabe onde esta tudo.

---

## 9. Riscos e antipadroes (observados no ECC)

1. **Catalogo maior que o contexto**: 99 comandos, ~29 hooks, 22 rule sets, 37 MCPs; o autor precisou de perfis e de um "lean" de 3 skills. Antipadrao para o Armes: cada tecnica nova deve entrar desligada e medida.
2. **Documentacao que deriva do codigo**: quick ref diz 94 comandos (sao 99); `/checkpoint` usa `/verify` aposentado; `/quality-gate` promete mais do que faz; README de hooks ainda lista "Prettier/TypeScript check apos Edit" que viraram lote no Stop; `multi-backend` mistura Gemini e Antigravity. Licao: metadados com impressao digital (como fizeram para hooks) para tudo que for descritivo.
3. **Ritual sem medicao**: TDD, 80%, rules, santa-loop, review-pr com seis agentes, model-route; quase nada com evidencia de efeito. Onde mediram (GateGuard), o resultado foi "custo certo, beneficio nao confirmado".
4. **Avaliacao que confirma por construcao**: o piloto do GateGuard escolheu alvos lendo a propria taxonomia e proibiu perguntar; os autores reconheceram e refizeram. O Armes deve evitar o mesmo no bench (cenarios escritos sem olhar a solucao, um fato decisivo por cenario, avaliador checado antes).
5. **Telemetria silenciosamente zerada** por 52 dias.
6. **Fail-open em regras de usuario x fail-closed em seguranca**: o ECC distingue bem (regra invalida nao derruba tudo; dimensao de seguranca que falha nunca aprova). Misturar os dois e risco.
7. **Verificador que mantem bloqueio na duvida** pode virar fonte de falso positivo (exatamente o problema medido no Armes com juiz LLM). No Armes, exigir reproducao (A4).
8. **Repositorio ativando instrucoes**: o ECC desliga por padrao regras hookify versionadas no git, porque abrir um repositorio nao pode ativar regras escritas por ele. O Armes deve aplicar o mesmo a qualquer `regras`/memoria vinda do projeto do usuario ou de bancada importada.
9. **Delegacao que orfana resultados** (agente pai encerra "aguardando"): virou regra no ECC depois de falha observada.
10. **Avisos repetidos a cada turno** em contexto alto: o proprio ECC criou o `context-gate` porque os avisos se repetiam e empurravam decisoes ao usuario no meio do trabalho.
11. **Prompt injection pelo material revisado** (diff, issue, transcript, skill aprendida): o ECC marca como nao confiavel em todos os pontos; o Armes ja tem `ecc-sanitizer.ts`, mas os prompts de verificador/revisor devem delimitar o material revisado do mesmo jeito.

---

## 10. Licenca e cuidados para adaptar

- **Licenca**: MIT (`LICENSE`, copyright 2026 Affaan Mustafa). Permite copiar, modificar e redistribuir desde que o aviso de copyright e a permissao acompanhem copias substanciais. Para o Armes: ideias e reimplementacao propria nao exigem nada; se algum texto de comando/skill for importado (como ja acontece com os cartoes em `bancadas/ecc/skills/`), manter o aviso MIT junto (ex.: um `LICENSE-ECC` ou cabecalho na pasta importada) e registrar a origem no `tecnica.yaml` (`fonte:`).
- **Conteudo de terceiros dentro do ECC**: a serie PRP (`prp-prd`, `prp-plan`, `prp-implement`, `prp-commit`, `prp-pr`, parte do `code-review`) diz ser adaptada de "PRPs-agentic-eng" de Wirasm; GateGuard diz vir de `zunoworks/gateguard`. Nao verifiquei as licencas desses repositorios de origem; antes de copiar texto literal desses arquivos, conferir a licenca original. Reescrever com as proprias palavras (como este relatorio propoe) evita o problema.
- **Politica de execucao zero**: nada de `scripts/`, `hooks/`, `install.*`, `instinct-cli.py`, workflows `.js`. Reimplementar no TypeScript do nucleo, com testes do Armes. Conteudo importado (texto) passa pelo `scripts/import-ecc.mjs` / `src/workbench/ecc-sanitizer.ts`.
- **Referencias a modelos e produtos** nos comandos (Fable, GPT-6-Astra, Antigravity, Opus 5.5) sao especificas do ambiente do autor; nao transportar nomes de modelo para prompts do Armes (o roteador do Armes decide).
- **Nao herdar numeros sem medir**: limiares (80%, 50/800 linhas, 0.8 de confianca, 7.0 de nota, 3 rodadas, 5 chamadas identicas, 8.000 caracteres) sao pontos de partida; cada um vira parametro da tecnica no registro, com versao, e e medido no bench antes de virar padrao.
