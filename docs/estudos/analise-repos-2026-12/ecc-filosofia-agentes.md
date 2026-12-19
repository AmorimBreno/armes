# ECC (affaan-m/ECC) — Filosofia e Agentes: análise para o Armes

Escopo: filosofia (README.md, CLAUDE.md, AGENTS.md, SOUL.md, agent.yaml, COMMANDS-QUICK-REF.md, the-shortform-guide.md, the-longform-guide.md, the-security-guide.md) e os 72 agentes em `agents/*.md`. Segui as referências que definem **quando e por quem** cada agente é chamado: `commands/plan.md`, `commands/feature-dev.md`, `commands/review-pr.md`, `commands/gan-build.md`, `commands/santa-loop.md`, `commands/orch-*.md`, `commands/hookify.md`, `commands/plan-prd.md`, `commands/astra-review.md`, `skills/orch-pipeline/SKILL.md`, `skills/santa-method/SKILL.md`, `skills/gan-style-harness/SKILL.md`, `skills/verification-loop/SKILL.md`, `skills/eval-harness/SKILL.md`, `skills/agent-self-evaluation/SKILL.md`, `workflows/orch-review.workflow.js`, `rules/common/agents.md`, `rules/common/development-workflow.md`, `docs/COMMAND-AGENT-MAP.md`, `docs/gateguard/*.md`, `CONTRIBUTING.md` e os testes de CI que tocam agentes. Caminhos relativos à raiz do clone (`.../scratchpad/repos/ECC`). Do Armes, li `scripts/import-ecc.mjs`, `bancadas/ecc/manifest.json`, `bancadas/ecc/skills/08-*.md`, `bancadas/front-end/bancada.yaml`, `bancadas/front-end/guias/design-verificacao.md`, `bancadas/api/bancada.yaml`, `workflows/plan-and-build.yaml`, `tecnicas/*/tecnica.yaml`, `src/projects/fases.ts`, trechos de `src/projects/manager.ts`, `src/core/loop/detectors.ts`, `src/core/guard.ts`, `docs/BANCADAS.md` e `docs/PARIDADE.md`.

Convenção: **[inferência]** marca o que deduzi e não está escrito; citações literais têm menos de 15 palavras.

---

## 1. Objetivo e público (no escopo)

O ECC se apresenta como um plugin "pronto para produção" do Claude Code (e, na v2, um "sistema operacional de harness" portável para Codex, Cursor, OpenCode, Copilot, Hermes etc.). Contagem oficial (SOUL.md, AGENTS.md): 72 agentes, 328 skills, 99 comandos, hooks. O público é o desenvolvedor individual que usa Claude Code todo dia e quer um "kit" de configurações testadas pelo autor (vencedor de hackathon da Anthropic, segundo os guias).

A filosofia está em cinco princípios repetidos em SOUL.md e AGENTS.md:

1. **Agent-first**: mandar o trabalho ao especialista certo o mais cedo possível.
2. **Test-driven**: testes antes da implementação, cobertura de 80% exigida.
3. **Security-first**: validar entradas, proteger segredos.
4. **Imutabilidade**: criar objetos novos, nunca mutar (marcado como CRITICAL em AGENTS.md).
5. **Planejar antes de executar**.

Os guias acrescentam a camada de economia: contexto é precioso (poucos MCPs ligados), subagentes com o modelo mais barato suficiente, compactação estratégica, e uma frase-chave da filosofia de verificação que aparece no README: o mesmo contexto que escreve não deve revisar ("fresh-context reviewer").

## 2. Como funciona: arquitetura, ciclo de vida, gatilhos

### 2.1 Peças

| Peça | Onde | Como entra em ação |
|---|---|---|
| Agentes | `agents/*.md` (frontmatter `name`, `description`, `tools`, `model`, às vezes `color`) | Subagente do Claude Code chamado pela ferramenta Agent/Task. O campo `description` decide o roteamento automático ("Use PROACTIVELY", "MUST BE USED"). |
| Skills | `skills/<nome>/SKILL.md` | Superfície canônica de workflow (AGENTS.md: comandos são "legado"). Carregadas sob demanda. |
| Comandos | `commands/*.md` | Entradas `/x` que orquestram skills e agentes. |
| Regras | `rules/common/*.md` + por linguagem | Sempre carregadas (custo fixo de contexto). |
| Hooks | `hooks/hooks.json` + `scripts/hooks/*.js` | Determinísticos, fora do contexto do modelo (PreToolUse, PostToolUse, Stop, SessionStart, PreCompact). |
| Workflows nativos | `workflows/orch-review.workflow.js` | Script que dispara subagentes em paralelo com esquema validado. |

### 2.2 Gatilhos de agente (quem chama quem)

Três mecanismos, em ordem de confiabilidade:

1. **Roteamento implícito pelo `description`** (AGENTS.md, "Agent Orchestration"; `rules/common/agents.md`, "Immediate Agent Usage"): pedido complexo → planner; código recém-escrito → code-reviewer; bug ou feature → tdd-guide; decisão de arquitetura → architect; código sensível → security-reviewer; onboarding brownfield → spec-miner; laços → loop-operator; custo/confiabilidade do harness → harness-optimizer; mudança em `.tsx` → react-reviewer etc. Depende do modelo principal decidir delegar.
2. **Comandos/skills que nomeiam o agente** (mapa em `docs/COMMAND-AGENT-MAP.md`, conferido por grep):
   - `/feature-dev`: code-explorer → (perguntas ao usuário) → code-architect → (aprovação) → implementação → code-reviewer.
   - `/review-pr`: code-reviewer + comment-analyzer + pr-test-analyzer + silent-failure-hunter + type-design-analyzer + code-simplifier, deduplicados, só achados com confiança ≥ 80.
   - `/gan-build`: gan-planner → laço gan-generator ↔ gan-evaluator (até 15 iterações, limiar 7,0, parada por platô).
   - `/santa-loop`: code-reviewer (Opus) + revisor externo (Codex/Gemini) em paralelo, ambos têm que aprovar, até 3 rodadas com revisores novos.
   - `orch-*` (via `skills/orch-pipeline`): code-explorer (entender) → planner/architect/code-architect (planejar) → tdd-guide (implementar) → build-error-resolver (se quebrar) → code-reviewer + revisor de linguagem + security-reviewer (se gatilho) → commit.
   - `/hookify` sem argumentos: conversation-analyzer.
   - `/build-fix` e `/<lang>-build`: o build-resolver da linguagem. `/<lang>-review`: o reviewer da linguagem. `/react-review` e `/vue-review` chamam também typescript-reviewer e security-reviewer.
   - `opensource-pipeline`: forker → sanitizer → packager.
   - `brownfield-retrospective`: usa quase todos os analisadores (spec-miner, code-explorer, silent-failure-hunter, type-design-analyzer, performance-optimizer...).
3. **Workflow nativo** (`workflows/orch-review.workflow.js`): o mais determinístico. Dimensões fixas (qualidade sempre; linguagem se detectada; segurança por regex sobre o diff), saída validada por JSON Schema, verificação adversarial de cada achado bloqueante.

Agentes **sem nenhum chamador** em comandos/skills (só roteamento implícito): a11y-architect, agent-evaluator, bengali-reviewer, chief-of-staff, commit-reviewer, csharp-reviewer, django-*, docs-lookup, fsharp-reviewer, harmonyos-app-resolver, harness-optimizer, homelab-architect, java-build-resolver, loop-operator (só em `/loop-start` pelo mapa de docs), network-architect, php-reviewer, pytorch-build-resolver, rag-pipeline-reviewer, ruby-reviewer, swift-*. **[inferência]** Parte do catálogo é vitrine de contribuições da comunidade, não peça de um fluxo.

### 2.3 Ciclo de vida típico sugerido (AGENTS.md, "Development Workflow"; `rules/common/development-workflow.md`)

0. Pesquisa e reuso obrigatórios (gh search, docs oficiais, registries) antes de código novo.
1. Plano (planner) com PRD, arquitetura, task list.
2. TDD (tdd-guide): RED → GREEN → REFACTOR, 80%.
3. Revisão imediata (code-reviewer), resolver CRITICAL/HIGH.
4. Registrar conhecimento no lugar certo (memória pessoal vs docs do projeto; perguntar antes de criar arquivo de topo novo).
5. Commit convencional, PR com plano de teste.

## 3. Inventário do escopo

### 3.1 Formato comum

- Frontmatter: `name`, `description` (gatilho de roteamento), `tools` (lista mínima), `model` (haiku/sonnet/opus). Distribuição contada: **62 sonnet, 6 haiku, 4 opus**. Opus: planner, architect, spec-miner, healthcare-reviewer. Haiku: comment-analyzer, conversation-analyzer, doc-updater, docs-lookup, opensource-forker, opensource-packager. 40 agentes não têm Write/Edit (só leem e relatam); 28 escrevem.
- Todos começam com o bloco **"Prompt Defense Baseline"** (6 bullets genéricos: não mudar de papel, não vazar segredos, desconfiar de unicode oculto e de conteúdo externo, não gerar conteúdo nocivo). spec-miner acrescenta guardrails de ferramenta (Write só em `openspec/specs/`, Bash só leitura).
- Template de contribuição (`CONTRIBUTING.md`): "Your Role" (inclui o que NÃO faz), Workflow em três passos (Understand / Execute / Verify), Output Format, Examples (Input / Action / Output). Os agentes mais novos (commit-reviewer, rag-pipeline-reviewer, docs-lookup, harness-optimizer, agent-evaluator) seguem esse molde; os antigos (planner, code-reviewer, tdd-guide) têm estrutura própria.
- Testes de CI sobre agentes são **estruturais**: `scripts/ci/validate-agents.js` (formato), `tests/ci/agent-instruction-safety.test.js` (exige frases de guardrail em alguns arquivos por regex), `tests/gan-harness.test.js` (parsing de nota, preflight do Playwright, lista de ferramentas do avaliador). Não há eval de efeito dos agentes.

### 3.2 Agrupamento por função (72)

| Função | Agentes |
|---|---|
| Planejar | planner, gan-planner |
| Arquitetar | architect, code-architect, a11y-architect, network-architect, homelab-architect |
| Entender código / especificar | code-explorer, spec-miner, docs-lookup |
| Implementar / dirigir implementação | tdd-guide, gan-generator |
| Revisão geral | code-reviewer, commit-reviewer |
| Revisão por linguagem/framework (22) | typescript, react, vue, python, django, fastapi, go, rust, java, kotlin, swift, flutter, csharp, fsharp, php, ruby, cpp, gdscript, harmonyos-app-resolver (revisa e corrige), bengali (texto bengali), database, network-config |
| Revisão de domínio | security-reviewer, healthcare-reviewer, mle-reviewer, rag-pipeline-reviewer, seo-specialist |
| Lentes de qualidade (estilo pr-review-toolkit) | silent-failure-hunter, type-design-analyzer, pr-test-analyzer, comment-analyzer, code-simplifier |
| Consertar build (12) | build-error-resolver (TS), cpp, dart, django, go, java, kotlin, pytorch, react, rust, swift build-resolvers |
| Limpeza/otimização | refactor-cleaner, code-simplifier, performance-optimizer |
| Testar no app vivo | e2e-runner, gan-evaluator |
| Documentar | doc-updater |
| Operar laços / harness | loop-operator, harness-optimizer, conversation-analyzer |
| Avaliar agentes | agent-evaluator |
| Diagnóstico | network-troubleshooter |
| Fora de engenharia | chief-of-staff (triagem de e-mail/Slack), marketing-agent |
| Open source | opensource-forker, opensource-sanitizer, opensource-packager |

### 3.3 Agentes relevantes ao Armes, em detalhe (paráfrase)

#### planner (opus, Read/Grep/Glob — só leitura)
- **Papel**: transformar pedido complexo em plano acionável. Chamado por roteamento implícito, `orch-*` (fase Plan) e `/gan-build`/`/plan` como opcional. Curiosamente `commands/plan.md` manda **não** usar o agente por padrão (roda inline para funcionar em instalações sem arquivos de agente).
- **Processo**: (1) requisitos: entender, perguntar se preciso, critérios de sucesso, suposições e restrições; (2) revisão de arquitetura do código existente e implementações parecidas; (3) quebra em passos com ação, arquivo, dependência, complexidade e risco; (4) ordem por dependência, minimizando troca de contexto e permitindo teste incremental.
- **Formato**: Overview, Requirements, Architecture Changes (arquivo + descrição), Implementation Steps por fase (Action / Why / Dependencies / Risk), Testing Strategy (unit/integração/E2E), Risks & Mitigations, Success Criteria em checklist. Tem um exemplo completo (assinatura Stripe) que fixa o nível de detalhe.
- **Fatiamento**: fase 1 = menor fatia que entrega valor; 2 = caminho feliz completo; 3 = bordas e erros; 4 = otimização. Cada fase mergeável sozinha.
- **Red flags do plano**: plano sem estratégia de teste, passo sem caminho de arquivo, fases que não se entregam separadas (além de funções > 50 linhas, aninhamento > 4 etc.).

#### `/plan` (comando) e `/plan-prd`
- `/plan`: reafirma requisitos, identifica riscos, plano por fases, **espera confirmação explícita** antes de qualquer código. Tem a etapa **Pattern Grounding**: antes de planejar, achar no código o exemplo principal de nomenclatura, tratamento de erro, logging, acesso a dados e testes, com `path:line`; se não existe padrão, dizer isso e não inventar. No modo PRD grava `.claude/plans/<nome>.plan.md` com tabela "Patterns to Mirror", "Files to Change" (CREATE/UPDATE/DELETE + porquê), tarefas com **Mirror** e **Validate** (comando que prova a tarefa), riscos com probabilidade, aceite.
- `/plan-prd`: quatro fases, cada uma é um portão com pergunta ao usuário. FRAME (reafirmar em uma frase; quem tem o problema, qual a dor observável, por que o que existe não resolve, por que agora), GROUND (evidência; sem evidência vira "Assumption — needs validation via ..."), DECIDE (hipótese no formato "acreditamos que X resolve Y para Z, saberemos quando W", fora de escopo, perguntas em aberto), e escrita. **Regra anti-enchimento**: faltou informação, escreve "TBD — validar via método"; nunca inventa requisito plausível. Proíbe detalhe de implementação no PRD.

#### architect (opus, só leitura)
- Papel: desenho de sistema, trade-offs, escalabilidade. Processo: estado atual → requisitos funcionais e não funcionais → proposta (diagrama, responsabilidades, modelo de dados, contratos) → análise de trade-off (prós, contras, alternativas, decisão).
- Princípios: modularidade (inclui "independent deployability"), escalabilidade horizontal, manutenibilidade, segurança, performance. Catálogo de padrões (CQRS, event sourcing, event-driven, Redis/CDN, consistência eventual). Template de ADR. Checklist de design de sistema (funcional, não funcional, técnico, operações com rollback). Red flags: big ball of mud, golden hammer, otimização prematura, NIH, paralisia de análise, god object.
- Seção "Project-Specific Architecture (Example)" com stack fixa (Next.js 15, FastAPI/Express, Supabase, Redis, Cloud Run) e plano de escala: 10 mil usuários basta o atual; 100 mil Redis em cluster e CDN; **1 milhão microsserviços** e bancos separados de leitura/escrita; 10 milhões event-driven multi-região.
- **O bloqueio no Armes ainda faz sentido?** O motivo registrado em `scripts/import-ecc.mjs` ("empurra microsserviços cedo demais") está desatualizado na letra: hoje os microsserviços só aparecem na faixa de 1 milhão de usuários, e o próprio arquivo lista otimização prematura como red flag. Mas o bloqueio continua defensável por outros motivos: (a) viés de escala: "independent deployability", escala horizontal e CQRS/event sourcing aparecem como princípios e padrões comuns sem critério de quando NÃO usar; (b) viés de stack: o exemplo fixa Supabase/Vercel/Cloud Run/Redis e um modelo que copia exemplos tende a reproduzi-los; (c) não exige ancorar a proposta no código existente com evidência. O `code-architect.md` cobre o mesmo papel com o viés certo para o Armes ("a arquitetura mais simples que atende", evitar abstração especulativa se o repositório não usa, encaixar nos padrões existentes, sequência de construção). **Recomendação**: manter o architect bloqueado, corrigir o motivo no `ECC_BLOCKLIST` e no `manifest.json` para "viés de escala e de stack; preferir code-architect", e aproveitar só o template de ADR e a lista de red flags (o cartão `09-madr-evolutionary-arch` já cobre ADR).

#### code-architect (sonnet, Read/Grep/Glob/Bash)
- Chamado por `/feature-dev` (fase 4, depois da exploração e das perguntas) e por `orch-pipeline` em decisões estruturais.
- Processo: análise de padrões (organização, nomes, padrões arquiteturais, testes, grafo de dependências) → desenho que cabe nos padrões atuais, **o mais simples possível**, sem abstração especulativa → blueprint por componente (arquivo, propósito, interfaces, dependências, papel no fluxo de dados) → sequência de construção: tipos/interfaces, lógica central, integração, UI, testes, docs.
- Formato: Design Decisions com racional; tabelas Files to Create e Files to Modify (com prioridade); Data Flow; Build Sequence.

#### code-explorer (sonnet, só leitura)
- Chamado por `/feature-dev` (fase 2), `orch-fix-defect` (escopo da causa raiz) e `orch-pipeline` (intake de tweak/fix/refactor).
- Processo: pontos de entrada → rastrear o caminho de execução (ramificações, fronteiras assíncronas, transformações, caminhos de erro) → camadas → padrões e convenções → dependências externas e internas, utilitários reaproveitáveis.
- Formato: Entry Points, Execution Flow numerado, Architecture Insights, Key Files (papel, importância), Dependencies, **Recommendations for New Development** (seguir, reusar, evitar).
- spec-miner diz que o code-explorer deve usar as specs mineradas como fonte primária, checando a data "Last verified" antes de confiar.

#### code-reviewer (sonnet, Read/Grep/Glob/Bash)
O agente mais trabalhado do repositório, e o mais útil para o Armes.
- Chamado por roteamento implícito ("MUST BE USED for all code changes"), `/feature-dev`, todos os `orch-*`, `/review-pr`, `/santa-loop` (com Opus) e `orch-review.workflow.js` (dimensão "qualidade").
- Processo: coletar o diff (staged, unstaged, ou últimos commits) → entender o escopo → **ler o arquivo inteiro e os chamadores**, não o diff isolado → checklist de CRITICAL a LOW → relatar só o que tem > 80% de confiança.
- **Filtro por confiança**: pular preferência de estilo que não viola convenção do projeto; pular código não alterado (exceto segurança crítica); consolidar ("5 funções sem tratamento de erro" e não 5 achados).
- **Portão antes de relatar** (4 perguntas; se alguma for "não" ou "não sei", rebaixar ou descartar): consigo citar a linha exata? consigo descrever o modo de falha concreto (entrada, estado, resultado ruim)? li o contexto (chamadores, imports, testes)? a severidade é defensável?
- **HIGH/CRITICAL exigem prova**: trecho e linha, cenário de falha, e por que as guardas existentes (tipos, validação, defaults do framework) não pegam. Sem os três, rebaixar.
- **Zero achados é válido**: não fabricar achado para justificar a chamada; achado fabricado, nit de enchimento e "considere usar X" especulativo são descritos como o principal modo de falha de revisor LLM.
- **Falsos positivos comuns a pular**: "adicione tratamento de erro" quando o chamador/framework já trata; "falta validação" em função interna cujos chamadores validam (rastrear pelo menos um chamador); "número mágico" para constantes conhecidas; "função longa" para switch exaustivo/tabelas; JSDoc em helper autoexplicativo; null deref já estreitado; N+1 em laço de cardinalidade fixa; "falta await" em fire-and-forget intencional; sugerir trocar a linguagem do projeto; valores fixos em testes; "teatro de segurança" (Math.random em animação). Pergunta de controle: um engenheiro sênior deste time mudaria isso?
- Checklist: segurança (CRITICAL: credenciais, SQLi, XSS, path traversal, CSRF, bypass de auth, deps vulneráveis, segredos em log), qualidade (HIGH: funções > 50 linhas, arquivos > 800, aninhamento > 4, catch vazio, mutação, console.log, falta de teste, código morto), React/Next (HIGH), Node/backend (HIGH: validação, rate limit, query sem LIMIT, N+1, timeouts, vazamento de erro, CORS), performance (MEDIUM), boas práticas (LOW).
- Formato: por achado `[SEVERIDADE] título / File:linha / Issue / Fix` (com exemplo ruim/bom, segredo nunca reproduzido); fecha com tabela de contagem por severidade e **Verdict**. Aprovação: sem CRITICAL nem HIGH = Approve; só HIGH = Warning; CRITICAL = Block. "Não segure aprovação para parecer rigoroso."
- Adendo para código gerado por IA: priorizar regressões de comportamento, premissas de segurança, acoplamento oculto/deriva de arquitetura e complexidade que encarece modelo.

#### `workflows/orch-review.workflow.js` (revisão adversarial, nativa)
Não é agente, mas é onde os agentes de revisão ficam confiáveis:
- Dimensões em paralelo: qualidade (code-reviewer) sempre; linguagem (reviewer da linguagem) se o diff tem linguagem dominante; segurança (security-reviewer) se uma **regex sobre o diff** casar (auth, token, sql, exec, crypto, fs, fetch, subprocess...).
- Esquema JSON obrigatório por achado: título, severidade (enum), arquivo, linha, **evidence** (não vazia), `fix`; **`proof` obrigatório por esquema para HIGH/CRITICAL** (não só pedido no prompt).
- Dedup por evidência normalizada; mantém a severidade mais alta e as dimensões que acharam.
- Cada HIGH/CRITICAL vai a um **cético independente** que só pode refutar com confiança ≥ 0,8 demonstrada pelo diff; incerteza mantém o bloqueio ("uncertainty must never clear a blocker").
- **Fail closed**: dimensão que falhou = veredito CHANGES_REQUESTED e `incomplete: true`; verificador que não rodou = achado continua bloqueante.
- Conteúdo do diff delimitado como entrada não confiável; texto do diff que tenta mandar no revisor vira achado.

#### tdd-guide (sonnet, escreve e roda)
- Chamado por roteamento implícito e pela fase Implement do `orch-pipeline`.
- Ciclo: escrever teste → **rodar e ver falhar** → implementação mínima → rodar e ver passar → refatorar com teste verde → cobertura ≥ 80% (branches, funções, linhas, statements).
- Bordas obrigatórias: nulo/indefinido, vazio, tipo inválido, limites, caminhos de erro, concorrência, volume grande (10 mil itens), caracteres especiais.
- Antipadrões: testar implementação em vez de comportamento, testes dependentes, asserção fraca, não mockar dependências externas.
- Adendo eval-driven: definir evals de capacidade e regressão antes, rodar baseline, relatar pass@1/pass@3; caminhos críticos devem ter pass^3.
- Variações por operação no `orch-*`: fix = **primeiro um teste de regressão que falha reproduzindo o bug**; tweak = atualizar os testes para a nova especificação antes; refactor = confirmar verde antes, manter verde.

#### silent-failure-hunter (sonnet, só leitura + Bash)
- Chamado por `/review-pr` e `brownfield-retrospective`.
- Alvos: catch vazio ou erro convertido em null/[] sem contexto; log sem contexto ou severidade errada; **fallbacks perigosos** (default que esconde falha, `.catch(() => [])`); stack perdida, rethrow genérico, async sem tratamento; ausência de timeout/rollback em rede, arquivo, banco.
- Formato: local, severidade, problema, impacto, correção. Prompt curto (59 linhas); a força está na lista de alvos.

#### type-design-analyzer (sonnet, só leitura)
- Avalia se os tipos tornam estados ilegais irrepresentáveis. Quatro dimensões pontuadas: encapsulamento, expressão de invariantes, utilidade das invariantes (evitam bugs reais?), enforcement (há escapes fáceis?). Saída: por tipo, notas nas 4 dimensões, avaliação e sugestões.

#### pr-test-analyzer, comment-analyzer, code-simplifier
- pr-test-analyzer: mapeia código alterado → testes; cobertura **comportamental** (cada feature, bordas, erros, integrações); qualidade (asserção significativa em vez de "não lança", padrões flaky, isolamento); lacunas por impacto (crítica, importante, desejável). Saída: resumo, lacunas críticas, sugestões, pontos positivos.
- comment-analyzer (haiku): exatidão do comentário contra o código, completude, valor de longo prazo, elementos enganosos. Saída em grupos: Inaccurate, Stale, Incomplete, Low-value.
- code-simplifier: clareza sobre esperteza, preservar comportamento exatamente, só simplificar onde fica comprovadamente mais fácil de manter; desfazer helper de uso único superabstraído; verificar que nada mudou.

#### spec-miner (opus, Write restrito a `openspec/specs/<cap>/spec.md`)
- Chamado em onboarding brownfield e por `brownfield-retrospective`.
- Filosofia: spec é **lista plana de asserções comportamentais**, só dois tipos: **Requirement** (disparado: WHEN → THEN, com pelo menos um cenário) e **Invariant** (sempre verdadeiro, sem cenário, pode ter teste que o verifica). Sem capítulos por tipo.
- Processo: (1) descobrir escopo (manifests, configs, entradas), agrupar em capacidades, **apresentar a lista ao usuário e perguntar qual minerar primeiro**; (2) por capacidade, estratégia de orçamento **sample and expand**: ler as entradas (rotas, controllers, fachadas) que concentram ~70% das asserções, depois seguir um nível da cadeia de chamadas; parar na fronteira externa, após 3 arquivos sem asserção nova, ou em 15 arquivos; listar os não lidos em `<!-- deferred -->`; (3) gerar a spec.
- Metadados em comentários HTML: `id` estável (`Arquivo.metodo` do ponto de enforcement mais a montante; não muda quando o nome muda), `entities`, `enforced`, `test`, `depends_on`/`triggers` só dentro da capacidade e só se rastreáveis sincronamente. "Last verified" com data e **hash do commit**.
- Guardrails: **nunca inventar comportamento** (dúvida vai para `<!-- uncertainty -->`); validar docstring contra os chamadores (o contrato é o que os chamadores usam); "sinalizar, não consertar"; spec > 500 linhas = capacidade larga demais.
- Integração declarada: planner escreve `## ADDED Requirements`; tdd-guide lê os cenários para gerar esqueletos de teste; code-reviewer faz grep do `enforced` para conferir que a implementação ainda bate com a spec; MODIFIED casa por `id`.

#### gan-planner / gan-generator / gan-evaluator (sonnet; inspirados no artigo de harness da Anthropic, mar/2026)
- **Planner** (PM): de uma linha para spec completa em `gan-harness/spec.md` + `eval-rubric.md`. "Deliberadamente ambicioso": 12 a 16 features, sprints. Exige cores exatas (hex), tipografia, filosofia de layout, identidade visual anti-slop, inspirações; features com critério de aceite por prioridade; rubrica **específica do projeto** com pesos (design 0,3, originalidade 0,2, acabamento 0,3, funcionalidade 0,2); estados vazio/erro/carregando; interações.
- **Generator** (dev): lê spec e o último `feedback-NNN.md`; **trata cada item do avaliador como obrigatório**; não se autoavalia; commit entre iterações; mantém o servidor de dev rodando; escreve `generator-state.md` (o que construiu, o que mudou, problemas conhecidos). Prioridade de correção: bugs de função → acabamento → design → originalidade. Lista de slop a evitar (gradiente roxo clássico, cantos arredondados em tudo, hero genérico, tema shadcn/MUI sem customizar, imagens placeholder, grade de cards idênticos, SVG decorativo "de IA").
- **Evaluator** (QA + crítico): testa o **app vivo** com Playwright, não o código. "Ruthlessly strict": combate a tendência a ser generoso (não dizer "bom esforço", não se convencer de que é menor, não dar ponto por potencial). Antes de testar, **registra o modo realmente alcançado** (playwright, screenshot, code-only) e reporta a degradação em vez de pontuar revisão estática como teste ao vivo. Passos: ler rubrica/spec/estado → primeira impressão → feature a feature com bordas (vazio, 500+ caracteres, `<script>`, emoji, clique repetido) → auditoria de design (375/768/1440 px, consistência, slop, estados hover/foco) → interação (teclado, loading, transições, validação). Calibração 1–10 descrita por nível. Feedback com tabela de notas ponderadas, PASS/FAIL (limiar 7), críticos/maiores/menores **cada um com "como corrigir"**, o que melhorou e **o que regrediu** desde a última iteração, sugestões concretas. Regras: referenciar elemento específico, quantificar, comparar com a spec, reconhecer melhoria real.
- Orquestração `/gan-build`: até 15 iterações; para se nota ≥ limiar ou se não melhorar em 2 iterações depois da terceira (platô). O SKILL diz explicitamente que o harness deve **simplificar conforme o modelo melhora** ("cada componente codifica uma suposição sobre o que o modelo não faz sozinho"), e que o custo publicado é ~20x o de um agente solo.

#### harness-optimizer (sonnet, Edit)
- Melhora a configuração do harness (hooks, evals, roteamento, contexto, segurança), **nunca o código do produto**.
- Método: baseline (script de auditoria) → definir evals de capacidade e de regressão → **snapshot de cada arquivo antes de mexer** → mudança mínima e reversível, diff restrito à área sob teste → rodar auditoria + suíte; se falhar, **restaurar o snapshot automaticamente** → graders: código (exit code), modelo (qualidade do diff), humano (**qualquer mudança de segurança fica BLOCKED até aprovação humana**). pass@3 com 3 tentativas independentes; pass^3 para regressão de segurança.
- Saída: `EVAL REPORT`, mudanças aplicadas, riscos, status READY FOR REVIEW / SHIP IT / BLOCKED.

#### loop-operator (sonnet)
- Começa o laço a partir de padrão e modo explícitos, acompanha checkpoints, detecta travamento e tempestade de retries, pausa e reduz escopo quando a falha se repete, retoma só depois de verificação.
- Pré-requisitos: portões de qualidade ativos, baseline de eval, caminho de rollback, isolamento por branch/worktree.
- Escala quando: sem progresso em 2 checkpoints seguidos; falhas repetidas com a mesma stack; custo fora da janela de orçamento; conflito de merge bloqueando a fila.

#### chief-of-staff (sonnet)
- Fora do domínio (triagem de e-mail/Slack/LINE/Messenger em 4 níveis, rascunhos, checklist pós-envio imposto por hook). Vale pelos **princípios de desenho** escritos nele: hooks em vez de prompt para confiabilidade (o texto afirma que o modelo esquece instruções ~20% das vezes, sem fonte), scripts para lógica determinística (calendário, fuso), arquivos de conhecimento como memória versionada.

#### agent-evaluator (sonnet, Bash só leitura)
- Avalia a saída de outro agente em 5 eixos de 1 a 5: exatidão, completude, clareza, acionabilidade, concisão. Nota < 5 exige evidência; verificar alegações com grep, existência de arquivo, saída de teste. Não refazer a tarefa, não penalizar o que não foi pedido. Bash limitado a comandos de leitura listados (com `--no-pager` contra execução via pager). Relatório fixo com barras, problemas críticos (eixos ≤ 2), "o usuário concordaria?", top melhorias, veredito (entregar / corrigir N itens / refazer).

#### conversation-analyzer (haiku, Read/Grep)
- Chamado por `/hookify` sem argumento. Procura na conversa: correções explícitas ("não faça isso"), frustração, erros repetidos, **mudanças revertidas** (`git checkout -- arquivo` depois de edição do agente, usuário reeditando o que o agente acabou de editar). Saída YAML por comportamento: descrição, frequência, severidade, regra sugerida (evento bash/file/stop/prompt, regex, block/warn, mensagem). `/hookify` mostra ao usuário e só cria a regra aprovada.

#### a11y-architect (sonnet, escreve)
- WCAG 2.2 AA para web e nativo (POUR). Fluxo: descobrir plataforma e interação → definir fluxo de foco, alvos de toque (24×24 CSS px mínimo, 44×44 em mobile) → validar contra checklist. Saída: o código, **a árvore de acessibilidade (o que o leitor de tela anuncia)**, e o mapeamento dos critérios WCAG atendidos. Template de ADR de acessibilidade.

#### typescript-reviewer e react-reviewer (sonnet)
- Ambos só relatam (não refatoram). Antes de revisar: estabelecer escopo pelo branch base real (não supor `main`), checar prontidão de merge (CI vermelho ou conflito = parar e avisar), **rodar o typecheck canônico do projeto e o lint; se falharem, parar e relatar**.
- typescript-reviewer: CRITICAL segurança (eval/new Function, XSS, injeção, path traversal, segredos, prototype pollution, child_process); HIGH tipos (`any` sem justificativa, `!` sem guarda, `as` que silencia erro, afrouxar tsconfig), async (rejeição não tratada, await sequencial em laço, promise flutuante, `forEach(async)`), erros (catch vazio, JSON.parse sem try, throw de não-Error), idiomas, Node (fs síncrono em handler, env sem validação). Aprovação: **HIGH bloqueia** (mais rígido que o code-reviewer, onde HIGH é só Warning).
- react-reviewer: **tabela de divisão de responsabilidade** com o typescript-reviewer (quem cuida de quê) para não duplicar achados; em `.tsx` os dois rodam. CRITICAL: `dangerouslySetInnerHTML` sem sanitizar, `href/src` com `javascript:`, Server Action sem schema, segredo em `NEXT_PUBLIC_*`, token em localStorage, hook condicional, mutação de estado. HIGH: deps de hooks, efeito para estado derivado, cleanup, stale closure, fronteira server/client, acessibilidade (div clicável, input sem label, alt, ARIA errado, ordem de headings, cor como único indicador), key por índice, estado duplicado. MEDIUM performance inclui **sobre-memoização sem ganho medido**. Formato por achado: severidade, arquivo:linha, Issue, Why, Fix.

#### security-reviewer (sonnet)
- Chamado por roteamento, `orch-*` (quando há gatilho), `orch-review` (regex), `/react-review`, `/vue-review`, `/security-scan`.
- Varredura inicial (audit, eslint-security só se as regras estão realmente ligadas; senão relatar "não rodou" em vez de "passou"), segredos relatados por arquivo:linha e tipo, **nunca o valor**. OWASP Top 10 (2025) item a item. Tabela de padrões com severidade e correção. Falsos positivos comuns (`.env.example`, credenciais de teste marcadas, chaves públicas, hash para checksum).

#### performance-optimizer (sonnet, escreve)
- Metas de Web Vitals (FCP < 1,8 s, LCP < 2,5 s, CLS < 0,1, TBT < 200 ms, bundle < 200 KB gzip), tabela de complexidade algorítmica, React, bundle, banco, rede, vazamento de memória, relatório de auditoria. **Contradição interna do ECC**: recomenda `useCallback`/`useMemo`/`React.memo` de forma geral, enquanto o react-reviewer marca sobre-memoização sem ganho medido como problema.

#### doc-updater (haiku, escreve)
- Codemaps em `docs/CODEMAPS/*` (INDEX, frontend, backend, banco, integrações, workers) com data de atualização, entradas, diagrama ASCII, módulos, fluxo de dados, dependências. Princípios: gerar a partir do código (fonte única), timestamps de frescor, **cada codemap < 500 linhas** (eficiência de tokens), validar que caminhos existem e exemplos rodam. "Documentação que não bate com a realidade é pior que nenhuma."

#### e2e-runner (sonnet, escreve)
- Jornadas críticas priorizadas por risco (financeiro/auth alto); Page Object Model; `data-testid`; esperar condição, nunca tempo; rodar 3 a 5 vezes para detectar flakiness; quarentena com `test.fixme`; trace na primeira repetição. Metas: 100% das jornadas críticas, > 95% geral, flaky < 5%. (Manda instalar ferramentas globalmente, o que contraria a política de execução zero do Armes.)

#### build-error-resolver (sonnet, escreve)
- Só deixar o build verde com **diff mínimo**: sem refatorar, sem mudar arquitetura, sem renomear, sem feature, sem otimizar. Coletar todos os erros → categorizar → corrigir um a um rodando `tsc` de novo. Métrica declarada: < 5% de linhas alteradas no arquivo afetado. Seção "When NOT to use" encaminhando para o agente certo (refactor-cleaner, architect, planner, tdd-guide, security-reviewer).

#### refactor-cleaner (sonnet, escreve)
- Detecção com knip/depcheck/ts-prune; risco SAFE/CAREFUL/RISKY; grep de referências (inclusive imports dinâmicos por string) antes de remover; uma categoria por vez (deps → exports → arquivos → duplicados), testes e commit por lote. Não usar durante feature ativa, antes de deploy, sem cobertura, ou em código que não entende.

#### commit-reviewer (sonnet)
- Lê o diff staged e redige a mensagem Conventional Commits **no padrão real do histórico do repositório**; detecta diff com preocupações misturadas e sugere separar.

### 3.4 Outros elementos de filosofia que importam

- **Contrato de conclusão da delegação** (`rules/common/agents.md`): a mensagem final é o entregável; quem delega é dono de coletar; só decompor quando não cabe num contexto. Nasceu de falha observada (agentes devolviam "aguardando subagentes" e os resultados se perdiam).
- **Análise multiperspectiva**: papéis divididos (revisor factual, engenheiro sênior, segurança, consistência, redundância).
- **Iterative retrieval** (longform guide): o orquestrador avalia cada retorno de subagente e faz perguntas de volta antes de aceitar, até 3 ciclos; passar o objetivo, não só a pergunta.
- **Fases sequenciais com arquivos** (longform): pesquisa → plano → implementação → revisão → verificação; cada agente com uma entrada e uma saída claras, saídas em arquivo viram entradas, nunca pular fase, limpar contexto entre agentes.
- **Segurança** (security guide): o limite de segurança é a política entre o modelo e a ação, não o system prompt; menor agência; separar o agente que lê conteúdo externo do agente com permissão de agir; memória persistente é vetor de envenenamento; kill switch por grupo de processo e heartbeat; logs de ferramenta e aprovação.

## 4. Fluxo de desenvolvimento imposto/sugerido (da ideia à entrega)

Juntando `plan-prd` → `plan` → `orch-pipeline` → `verification-loop` → `santa-loop`/`orch-review`:

| Etapa | Peça | Decisão humana |
|---|---|---|
| Ideia → PRD | `/plan-prd` (FRAME, GROUND, DECIDE) | Sim, a cada fase (portão com perguntas). |
| Classificar tamanho | `orch-pipeline` Step 0: trivial / small / standard / large por arquivos tocados, dependência/contrato novo e ambiguidade; pega o maior; segurança ou API pública = no mínimo standard | O tier é dito numa linha e o usuário pode corrigir. |
| Pesquisa e reuso | regras de workflow | — |
| Entender o código | code-explorer | Em `/feature-dev`: perguntas de design e bordas depois da exploração, espera resposta. |
| Planejar | planner / code-architect; plano com padrões a espelhar e comando de validação por tarefa | **Gate 1**: nada de código antes da aprovação. |
| Implementar | tdd-guide; regra do primeiro movimento por operação (fix: teste vermelho que reproduz o bug) | — |
| Build quebrado | build-resolver da linguagem | — |
| Verificação determinística | `verification-loop`: build, tipos, lint, testes com cobertura, grep de segredos (só arquivo:linha), revisão do diff; "target acceptance" separado de checagem local | — |
| Revisão | code-reviewer + revisor de linguagem + security-reviewer por gatilho; ou `orch-review` com verificação adversarial; ou santa-loop (dois revisores independentes de provedores diferentes) | Resolver CRITICAL/HIGH antes do Gate 2. Santa escala para humano após 3 rodadas. |
| Commit | conventional commits | **Gate 2**: resumo do diff e mensagens propostas, confirmação antes de commitar. |

Entre os dois portões o fluxo corre sem parar ("gated, not autonomous").

## 5. Economia e eficiência

- **Escolha de modelo**: tabela do longform guide (Haiku para exploração, edição simples e docs; Sonnet para implementação multiarquivo e revisão; Opus para arquitetura, segurança e bugs difíceis). "Sonnet em 90% das tarefas"; subir para Opus quando a primeira tentativa falhou, tarefa em 5+ arquivos, arquitetura ou segurança. No catálogo, 62 de 72 agentes são sonnet. README recomenda `CLAUDE_CODE_SUBAGENT_MODEL=haiku`, effort medium, autocompactar a 50% (contra 95% padrão) e afirma ~60% de economia trocando Opus por Sonnet (sem medição publicada).
- **Contexto**: menos de 10 MCPs e 80 ferramentas ativas (200 mil de janela podem virar 70 mil); trocar MCP por CLI embrulhado em skill; regras sempre carregadas são custo fixo, instalar seletivamente; evitar os últimos 20% da janela em refatorações grandes; compactação estratégica em fronteiras lógicas, nunca no meio da implementação.
- **Progressive disclosure**: skills carregadas por demanda; agentes isolam contexto e devolvem resumo; spec-miner com "sample and expand" (teto de 15 arquivos por capacidade e lista de adiados); codemaps < 500 linhas; doc-updater e comment-analyzer em haiku.
- **Custo de verificação, declarado**: santa ~2–3x o custo da geração por ciclo (amostragem de 10–15% em lote); GAN ~20x tempo e custo de um agente solo; agent-teams multiplicam janelas. O SKILL do GAN pede para remover andaimes quando o modelo melhora.
- **Roteamento medido**: `scripts/ci/evaluate-context-routing.js` mede top-1/top-3 de qual contexto é carregado para um corpus de prompts (limiares 0,80 e 0,88), e falha por "carga implícita errada".
- **O que realmente mediram com rigor**: o GateGuard (seção 7) — e o resultado é um alerta de custo.

## 6. Qualidade e verificação: como combate slop, alucinação, inconsistência

| Risco | Mecanismo no ECC | Onde |
|---|---|---|
| Achado de revisão inventado / nitpick | Portão de 4 perguntas, prova para HIGH/CRITICAL, zero achados válido, lista de falsos positivos | `agents/code-reviewer.md` |
| Achado sem base passando como bloqueador | `proof` obrigatório por esquema; cético que só refuta com confiança ≥ 0,8; incerteza mantém bloqueio; fail closed | `workflows/orch-review.workflow.js` |
| Viés do autor revisando a si mesmo | Revisor de contexto novo; avaliador separado do gerador ("generator não se autoavalia"); santa com dois revisores sem contexto compartilhado e de provedores diferentes; revisores novos a cada rodada contra ancoragem | `gan-*`, `santa-method`, `santa-loop`, `astra-review` |
| Avaliador generoso | "Ruthlessly strict", calibração por nível, rubrica específica do projeto, penalidade explícita para slop | `gan-evaluator.md` |
| Avaliação falsa (modo degradado) | Registrar o modo alcançado (playwright/screenshot/code-only) | `gan-evaluator.md` |
| Requisito inventado | "TBD — validar via ..."; "Assumption"; perguntas em aberto | `commands/plan-prd.md` |
| Padrão inventado no plano | Pattern grounding com `path:line`; "se não existe, diga" | `commands/plan.md` |
| Comportamento inventado em spec | `uncertainty`, validar docstring contra chamadores, `id`/`enforced`/commit | `spec-miner.md` |
| Erro silencioso | Agente dedicado + regra "nunca engolir erro" | `silent-failure-hunter.md`, AGENTS.md |
| Teste que não testa | asserção significativa, cobertura comportamental, teste falhar antes | `pr-test-analyzer.md`, `tdd-guide.md` |
| Comentário mentiroso / doc defasada | comment-analyzer; doc-updater gerado do código com data | — |
| Entrega incompleta | Success criteria em checklist; spec com critérios de aceite; "compare to spec" no avaliador; "o que regrediu" | planner, gan-* |
| Laço infinito de correção | Limites (3 rodadas santa, 15 GAN, platô de 2) e escalada humana | santa, gan-build |
| Agente esquecendo instrução | Hooks determinísticos (PostToolUse para checklist), scripts para lógica determinística | chief-of-staff, guias |
| Injeção via conteúdo revisado | Diff delimitado como não confiável; Prompt Defense Baseline em todo agente | orch-review, todos |
| Resultado de subagente perdido | Contrato de conclusão da delegação | `rules/common/agents.md` |

## 7. Evidências de efeito e limitações

- **Quase nenhuma evidência de efeito dos agentes.** Os testes de CI checam formato, presença de frases de guardrail e parsing do harness GAN; nenhum mede se o code-reviewer acha bugs, se o planner reduz retrabalho ou se o tdd-guide reduz regressões. As métricas propostas (santa: first-pass > 70%, iterações < 1,5, escape rate 0; e2e: flaky < 5%) são metas, não resultados.
- **Números importados de terceiros**: GAN (20 min/US$ 9 solo vs 4–6 h/US$ 125–200 harness, "qualidade de produção") vem do artigo da Anthropic, não de medição do ECC; mgrep "~2x menos tokens" vem do benchmark do próprio mgrep; "LLMs esquecem ~20% das instruções" não tem fonte; "~60% de economia" com Sonnet não tem medição.
- **A única medição rigorosa é o GateGuard** (`docs/gateguard/question-effectiveness.md`), um hook que, antes de uma edição, obriga o agente a responder perguntas de fatos (chamadores, importadores, schema de dados, testes existentes...). Desenho pré-registrado, braços off/gate/placebo/minus-target, McNemar:
  1. **Regime "fato no repositório"** (72 sessões, sonnet): todos os braços acertaram 18/18 — nenhuma informação. O gate custou **~45% mais turnos e ~28% mais tokens** sem mudar resultado. Diagnóstico dos autores: o fato decisivo estava no repositório e agentes acham fatos do repositório sozinhos; o canal de perguntar ao usuário estava desligado; e as checagens não podiam falhar por construção (alvos escolhidos a partir do vocabulário do próprio gate).
  2. **Regime "intenção oculta"** (fato decisivo só na cabeça do usuário; usuário simulado por modelo barato que só responde o que for perguntado): quando a ambiguidade estava sinalizada no pedido, o agente perguntou cerca de metade das vezes com ou sem gate (sem diferença; gate +41% turnos, +45% custo). As perguntas do gate eram todas sobre estrutura de código, enquanto todos os fatos decisivos eram **contratos externos** (dialeto de CSV, fuso dos relatórios, idempotência de endpoint, regra de colação, política de cota).
  3. **Regime "não sinalizado"** (pedido escrito como ticket comum): sem gate o acerto caiu à metade (16/24 → 8/24); com gate ficou em 15/24. Diferença de 29 pontos a favor do gate, p ≈ 0,065–0,07 (sugestivo, não estabelecido, previsto antes da rodada), com +50% turnos e +61% custo. Em nenhum teste o agente acertou sem obter o fato decisivo.
  - Lições metodológicas registradas por eles: um fato decisivo por cenário; o que o grader confere de formato tem de estar no pedido; checagem que só usa o vocabulário da ferramenta confirma a si mesma; não estender a rodada depois de ver o p-valor (optional stopping).
- **Inconsistências internas** (sinal de catálogo grande sem dono por peça): contagens divergem (72 agentes em SOUL/AGENTS, "69" em `rules/common/agents.md`; 99 comandos em SOUL, 94 no COMMANDS-QUICK-REF); AGENTS.md manda usar o planner proativamente, mas `/plan` manda rodar inline e não chamar o agente; o SKILL do GAN fala em "sprint contract" negociado entre gerador e avaliador, que não existe nos prompts dos agentes; o gan-evaluator manda ser impiedoso enquanto o code-reviewer manda não fabricar achados (filosofias opostas sem regra de quando usar cada uma); performance-optimizer contradiz react-reviewer sobre memoização; code-reviewer aprova com HIGH (Warning) e typescript/react-reviewer bloqueiam com HIGH; e2e-runner manda `npm install -g` apesar do baseline de segurança.

## 8. O que trazer para o Armes (forma concreta, arquivo, custo, medição)

Critério que usei, a partir das lições medidas do Armes: prosa no prompt geral não ajuda; regra dentro da descrição da ferramenta ajuda; o maior ganho veio do ambiente das ferramentas; verificador no fim só vale se discriminar; juiz LLM que só lê texto erra muito; não quebrar o cache do prefixo; classificar dificuldade antes não discrimina.

### 8.1 Prioridade alta

**A. Parecer de revisão estruturado com prova obrigatória (contrato, não prosa).**
- Origem: `code-reviewer.md` (portão de 4 perguntas, prova em HIGH/CRITICAL, zero achados válido, falsos positivos) + esquema de `orch-review.workflow.js`.
- Forma no Armes: uma ferramenta `emitir_parecer` para os papéis revisor/verificador, com esquema (veredito; achados com severidade enum, arquivo, linha, evidência não vazia, **prova obrigatória para alta/crítica**, correção). As regras de qualidade do parecer (citar linha, modo de falha concreto, ler os chamadores antes, zero achados é válido, a lista curta de falsos positivos) vão **na descrição da ferramenta**, onde o bench do Armes mostrou ganho. `src/projects/fases.ts` passa a ler o JSON (hoje faz regex de `VEREDITO:` em texto livre) e rejeita alta/crítica sem prova (rebaixa automaticamente).
- Arquivos: `src/agent/profile.ts` (descrição), novo tool em `src/agent/`, `src/projects/fases.ts` (parser), prompts de `revisor`/`verificador` em `bancadas/*/bancada.yaml` encurtados (o formato sai do prompt e vai para o esquema).
- Custo: quase zero (mesma chamada, saída mais curta). Medir: taxa de achados aceitos pelo autor/usuário, falsos positivos em casos rotulados do bench, número de rodadas de correção por fase.

**B. Fazer o revisor e o verificador das bancadas finas rodarem de verdade.**
- Achado no Armes **[inferência forte]**: em `benchWorkflow` (`src/projects/manager.ts`) a bancada vira um nó só com o agente principal; os agentes `verificador`/`revisor` declarados em `api`, `banco-de-dados`, `firmware`, `publicacao` etc. só entram pelo mecanismo de fases (`verificadorDe` em `fases.ts`), que só a front-end usa. Ou seja, o verificador da API (escreve testes próprios em `.scratch/`) e os revisores existem no YAML e em `docs/BANCADAS.md`, mas aparentemente não executam.
- Forma: o padrão `orch-pipeline` (implementar → revisar → só então o cartão final): dar às bancadas finas uma fase única de implementação com `verificar: true` (reusa `fases.ts`, que já tem até 2 rodadas e verificador de outro provedor), ou um segundo nó no workflow da bancada com o revisor em tier light.
- Prioridade dentro disso: o **verificador que executa** (API e firmware escrevem e rodam testes) antes do revisor que só lê — coerente com a lição do Armes de que juiz que só lê texto reprova 58% das soluções certas e que fuzz gerado verifica melhor.
- Custo: +1 execução por entrega (light/medium). Medir: defeitos achados pelo verificador vs defeitos que escaparam para o usuário (reaberturas), e custo por entrega aceita.

**C. Gatilho determinístico para a revisão de segurança.**
- Origem: `SECURITY_TRIGGER` (regex sobre diff e caminhos) em `orch-review.workflow.js` e a lista de gatilhos do `orch-pipeline`.
- Forma: depois da execução de uma bancada, o diff do snapshot git (`src/workbench/git-snapshot.ts`) passa por uma regex; se casar (auth, token, sessão, SQL, exec, crypto, fs, fetch, upload, pagamento), a revisão inclui o cartão `04-api-security-owasp`/`02-authz-object-level-bola` como dimensão extra. Sem LLM para decidir, então não cai na lição "classificar antes não discrimina" (isto é detecção no artefato, não previsão de dificuldade).
- Arquivos: `src/projects/manager.ts` (fim da execução), possivelmente uma técnica do registro tipo `verificador` em `tecnicas/`.
- Custo: zero quando não casa. Medir: proporção de diffs que disparam e achados de segurança por disparo.

**D. Plano ancorado no código: "padrões a espelhar" e "como validar cada passo".**
- Origem: `commands/plan.md` (Pattern Grounding com `path:line`, "se não existe, diga e não invente"; Files to Change; Mirror + Validate por tarefa) e `planner.md` (fatias mergeáveis, red flags de plano sem teste ou sem caminho de arquivo).
- Forma: o `system` do nó `plan` em `workflows/plan-and-build.yaml` e o `modelo-plano.md` das bancadas ganham as seções: Padrões a espelhar (nome, erro, log, acesso a dados, testes, com arquivo:linha), Arquivos a mudar (criar/alterar/apagar + porquê), Passos com "Validar: comando". O nó `build` recebe a instrução de rodar o "Validar" de cada passo (casa com a técnica `verificar-antes-de-parar`). Isso é formato de artefato, não regra solta no prompt geral.
- Custo: baixo (o planner já lê o código; mais algumas leituras). Medir no bench: retrabalho (edições desfeitas, rodadas de revisão), taxa de "passo sem validação".

**E. Descoberta do produto e perguntas sobre contratos externos (a lição do GateGuard).**
- Origem: `commands/plan-prd.md` (FRAME/GROUND/DECIDE, "TBD — validar via", fora de escopo, perguntas em aberto, hipótese mensurável) + os resultados do GateGuard: o agente acha sozinho fatos do repositório, mas **não pergunta sobre contratos externos** (formato de arquivo, fuso, idempotência, política de cota, regra de negócio), e é aí que erra quando o pedido não sinaliza a ambiguidade.
- Forma no Armes:
  1. Na descrição da ferramenta `perguntar` (onde regra ajuda): perguntar sobre o que o repositório não resolve — contratos externos, regras de negócio, limites, formatos de entrada/saída, quem usa — e não sobre o que dá para descobrir lendo o código.
  2. Uma fase "Produto" antes das bancadas (no chefe, ou como bancada de descoberta reutilizável): quem tem o problema, dor observável, por que o que existe não resolve, evidência, hipótese, fora de escopo, perguntas em aberto; lacuna vira "A validar: ..." no plano em vez de requisito inventado. Grava `plano/produto.md`, que as outras bancadas leem.
- Arquivos: `src/agent/profile.ts`/definição de `perguntar`, prompt do chefe (`src/projects/chefe.ts`), possivelmente `bancadas/produto/bancada.yaml` (nova, com `fases`).
- Custo: algumas perguntas a mais no começo (barato frente a uma rodada de correção). Medir: ver G.

**F. Regra do primeiro movimento por tipo de operação.**
- Origem: `orch-fix-defect` (provar o bug com teste vermelho antes de corrigir), `orch-change-feature` (atualizar os testes para a nova especificação primeiro), `orch-refine-code` (verde antes e depois), `orch-add-feature`.
- Forma: o chefe, ao cair em `TAREFA:`, indica o tipo (nova, alteração, correção, refatoração); cada tipo usa uma variante do workflow (`workflows/plan-and-build.yaml` + variantes) cujo nó de implementação tem o primeiro movimento e o `check` correspondente. Pode ser uma técnica `fluxo` versionada em `tecnicas/` para medir separadamente.
- Custo: baixo. Medir: regressões introduzidas por correção (o bench pode ter casos de bug com teste oculto).

**G. Medir se o Armes tira as dúvidas certas: eval de intenção oculta com usuário simulado.**
- Origem: `docs/gateguard/question-effectiveness.md` (cenários com `intent.json` contendo um fato decisivo que só o "usuário" sabe; usuário simulado barato que só responde o que for perguntado e registra quais fatos revelou; classes de falha: working, lucky, follow-through-hole, targeting-hole, silence-hole, coverage-hole; um fato decisivo por cenário; pedido escrito como ticket comum; graders checados antes de gastar).
- Forma: nova suíte em `bench/` que roda o chefe/bancada com o usuário simulado respondendo à ferramenta `perguntar`. É a métrica que falta para o objetivo central do Breno ("tirar todas as dúvidas") e permite testar E e A com número.
- Custo: o ECC gastou ~US$ 6–7 por 48 tentativas com sonnet + haiku. Medir: taxa de obtenção do fato decisivo, acerto, custo, e a distribuição das classes de falha.

### 8.2 Prioridade média

**H. Segundo portão humano: resumo do diff antes de fechar.** `orch-pipeline` tem dois portões (plano e commit). O Armes já tem o primeiro (`approval` em `plan-and-build.yaml`). Adicionar um nó de aprovação depois do `build` mostrando o diff do snapshot e um resumo; nas bancadas, o cartão final já pode mostrar o diff. Custo: zero de tokens. Medir: reversões pedidas depois de concluído.

**I. Cerimônia proporcional ao tamanho, com sinais objetivos e depois do plano.** O Step 0 do `orch-pipeline` (trivial/small/standard/large por arquivos, contrato novo, ambiguidade; segurança ou API pública = no mínimo standard; declarar numa linha, usuário corrige). Cuidado com a lição AUC 0,50: não usar para escolher modelo nem prever dificuldade; usar só para decidir quais fases rodam (pular plano formal em mudança de 1 arquivo, exigir revisão de segurança em contrato público), calculado sobre o plano já feito. Arquivo: chefe e workflows. Medir: custo por tarefa e retrabalho por faixa.

**J. Pareceres do verificador de design: o que melhorou e o que regrediu.** Do `gan-evaluator`: incluir no parecer de rodada ≥ 1 "corrigido desde a rodada anterior" e "regrediu", e cada item com "como corrigir" (o Armes já pede "→ a correção"). Também registrar o modo de verificação alcançado (o Armes já faz quando não há captura). Arquivo: prompt do `verificador-design` em `bancadas/front-end/bancada.yaml` e o esquema de A. Custo: zero. Medir: correções que reabrem itens já aprovados.

**K. Rubrica do projeto gerada na descoberta.** O gan-planner escreve uma rubrica específica do projeto que o avaliador consome. No Armes, a fase "Resumo e tarefas" pode gravar no plano os 3–5 critérios que definem "bom" para este app (tirados das referências e da direção escolhida pelo usuário), e o verificador de design passa a pontuar também contra eles. Arquivo: `bancadas/front-end/modelo-plano.md`, prompt do verificador. Custo: baixo.

**L. Spec comportamental para continuidade (brownfield e entre execuções).** O formato do spec-miner (Requirement WHEN/THEN com cenários, Invariant, `id` estável, `enforced`, `test`, "Last verified" com commit, dúvida em `uncertainty`, "sample and expand" com teto de arquivos). Usos no Armes: (1) quando o projeto aponta para uma pasta com código existente, uma fase "levantar o que já existe" antes de planejar; (2) o plano da bancada registra os comportamentos entregues nesse formato, e o revisor confere com grep do `enforced` — ataca "erros de continuidade" entre execuções. Arquivos: `modelo-plano.md` das bancadas, nova fase opcional. Custo: médio na primeira vez (limitado pelo teto de leitura), baixo depois. Medir: inconsistências entre plano e código apontadas pelo revisor.

**M. Lentes de qualidade como dimensões do revisor, não como agentes novos.** silent-failure-hunter (fallbacks que escondem falha, `.catch(() => [])`), type-design-analyzer (estados ilegais representáveis), pr-test-analyzer (asserção que não verifica nada, comportamento sem teste), comment-analyzer (comentário que contradiz o código). O cartão `08-code-review-anti-slop` já cobre parte (catch mudo, `as any`, promessas flutuantes). Completar o cartão com fallback perigoso, asserção fraca e comentário defasado, em vez de criar quatro agentes. Custo: ~200 tokens no cartão. Medir com A.

**N. Divisão de responsabilidade entre revisores.** A tabela do react-reviewer que define quem cuida de quê com o typescript-reviewer evita achados duplicados. Se o Armes tiver mais de um revisor no mesmo diff (ex.: revisor + segurança de C), dar a cada um uma lista de "não é seu" e deduplicar por evidência normalizada, como o `orch-review`. Arquivo: `fases.ts`/manager no ponto onde junta pareceres.

**O. Minerar correções do usuário para virar regra determinística.** `conversation-analyzer` + `/hookify`: procurar no histórico do chat do projeto correções explícitas, pedidos repetidos e reversões de edições do agente, propor a regra e só gravar com aprovação. No Armes, sem hooks (lacuna L6), a regra aprovada iria para o lugar que funciona: `src/core/guard.ts`/permissões (bloqueio determinístico) ou a descrição da ferramenta envolvida. Custo: uma execução barata (haiku-class) sob demanda. Medir: recorrência da mesma correção depois da regra.

**P. Metodologia do harness-optimizer no bench do Armes.** O Armes já mede; o que vale copiar: snapshot antes de mexer, diff restrito à área testada, **restauração automática se a regressão falhar**, pass^3 para caminhos críticos, e mudança que toca segurança/permissões fica bloqueada até aprovação humana. Arquivo: scripts do `bench/` e processo de versionar `tecnicas/`.

### 8.3 Prioridade baixa / já existe

- **loop-operator**: as condições de escalada (sem progresso, mesmo erro repetido, saídas idênticas) **já existem** em `src/core/loop/detectors.ts` (`RepetitionDetector`, `NoProgressDetector`, mesmo erro do verificador) e `src/core/guard.ts`. Falta só "custo fora da janela" como motivo explícito, se não estiver em `stop.maxUsd`.
- **Revisores novos a cada rodada** (santa, contra ancoragem): **[inferência]** o Armes já recria a sessão quando o agente do passo muda (`benchSession`, `outroAgente`), então o verificador começa limpo em cada rodada. Manter assim.
- **Contrato de conclusão da delegação**: útil para o chat global que consulta chefes (`src/projects/global.ts`): a resposta final consolida o que os chefes disseram; nunca "aguardando". Barato, mas é prosa; preferir garantir no código (o global só responde depois de coletar).
- **Delimitar conteúdo não confiável** (diff, referências, páginas) com marcadores de início/fim nos pedidos dos verificadores (`fases.ts`, pedido do passo), como o `orch-review`. É estrutura, não regra solta.
- **commit-reviewer**: mensagem de commit no padrão do histórico ao fechar a bancada (o snapshot git já existe). Opcional.
- **a11y**: a saída "árvore de acessibilidade" do a11y-architect pode virar item do checklist da fase "Detalhes e acabamento" (o verificador descreve o que o leitor de tela anuncia nas telas críticas).
- **Lista de slop do gan-generator**: conferir contra `bancadas/front-end/guias/design-verificacao.md` e acrescentar o que faltar (gradiente roxo clássico, tema de biblioteca sem customizar, grade de cards idênticos, SVG decorativo genérico, hero "Bem-vindo ao X").

### 8.4 O que NÃO trazer (e por quê)

| Não trazer | Por quê |
|---|---|
| O catálogo de 72 agentes, os 22 revisores por linguagem e os 12 build-resolvers | Contradiz a regra do Armes "começar com um principal; especialistas só depois de medir" (`docs/BANCADAS.md`). Muitos agentes do ECC não têm chamador e não há eval de efeito de nenhum. As listas por linguagem cabem melhor como cartões de skill sob demanda. |
| O "Prompt Defense Baseline" colado em todo agente | Prosa genérica no prompt, exatamente o que o bench do Armes mostrou não ajudar; a segurança real está na política entre modelo e ação (o próprio security guide do ECC diz isso). O Armes já tem permissões, `gravarEm` e execução zero. |
| Delegação proativa por `description` ("MUST BE USED", "Use PROACTIVELY") | Roteamento implícito pelo modelo é o mecanismo menos confiável; o Armes tem roteamento explícito (chefe com bloco `bancada`, workflow em YAML). |
| TDD obrigatório com 80% de cobertura e "imutabilidade CRITICAL" para tudo | Dogma uniforme; aumenta custo em mudança trivial. Melhor primeiro movimento por operação (F) e cerimônia por tamanho (I). |
| Santa (dois revisores, ambos têm que aprovar) em toda entrega | 2–3x o custo por ciclo; o Armes mediu que o verificador independente no fim (v19) dobrou o custo sem discriminar. Reservar, no máximo, para a bancada Publicação ou um portão de release, e só depois de medir. |
| agent-evaluator (5 eixos de 1 a 5 sobre o texto) como juiz de entrega | É juiz LLM que lê texto; no Armes, o juiz que só lê texto reprovou 58% das soluções certas. Clareza e concisão não são resultado. Verificação que executa vale mais. |
| GAN completo (15 iterações, US$ 125–200) e o planner "deliberadamente ambicioso, 12–16 features" | O objetivo do Armes é guiar o app que o usuário quer, com menos correções e menos gasto. Ambição imposta pelo planner é scope creep; o escopo é decisão do usuário (as fases do Armes já perguntam). Do GAN, aproveitar só o avaliador no app vivo (J, K). |
| GateGuard (forçar fatos antes de cada edição) | Medido pelo próprio ECC: nenhum ganho quando o fato está no repositório, +45% de turnos e +28% de tokens. Só o ponto "perguntar sobre contrato externo" mostrou sinal (sugestivo, p ≈ 0,07, +61% custo) e entra de forma barata via E. |
| Aprendizado contínuo com "instincts" injetados no começo da sessão | Muda o prefixo a cada sessão (risco ao cache, que o Armes mostrou caro), e memória persistente é vetor de envenenamento (security guide do ECC). Se vier, que seja memória do projeto curada e aprovada (lacuna L2), não auto-injeção. |
| Prompt de sistema dinâmico por modo/turno | Trocar contexto do sistema durante a sessão quebra o cache do prefixo (o Armes mediu 2,8x ao mostrar orçamento por turno). Por sessão, tudo bem. |
| architect.md | Ver 3.3: manter bloqueado, corrigir o motivo, usar code-architect. |
| performance-optimizer como está | Conselho geral de memoização contradiz o react-reviewer; métricas web genéricas. Se precisar, só a tabela algorítmica e o checklist de bundle num cartão. |
| e2e-runner, refactor-cleaner, doc-updater como agentes | Dependem de instalar e rodar ferramentas de terceiros (`npm install -g`, knip, madge), contra a política de execução zero para conteúdo importado; a ideia útil (quarentena de flaky, remoção em lotes com teste, codemap < 500 linhas gerado do código) cabe em cartão. |
| chief-of-staff, marketing-agent, seo, network-*, healthcare, bengali | Fora do domínio. |
| Comandos multi-modelo e santa com CLIs externas (Codex/Gemini via shell) | O Armes já fala com vários provedores pelo próprio laço; chamar CLIs externas por shell é execução de ferramenta de terceiros e envia código para fora sem o controle do Armes. A ideia (revisor de outro fabricante) o Armes já tem (`outroProvedorQue`). |

## 9. Riscos e antipadrões (observados no ECC)

1. **Catálogo sem medição**: 72 agentes, 328 skills, nenhum eval de efeito dos agentes; inconsistências entre arquivos (contagens, planner inline vs proativo, sprint contract inexistente). Copiar volume traria o mesmo problema de manutenção.
2. **Filosofias opostas de avaliação sem critério de escolha**: "seja impiedoso" (gan-evaluator, santa) vs "não fabrique achados" (code-reviewer). Para código, o segundo é o certo; para qualidade visual subjetiva, o primeiro ajuda, mas aumenta falso negativo. O Armes precisa dizer qual vale onde (A para código, verificador de design para visual).
3. **Severidade com limiares diferentes** (HIGH = Warning no code-reviewer, Block nos revisores de linguagem): ao juntar pareceres, sem regra única, o veredito fica arbitrário. Definir um único mapa severidade → ação no Armes.
4. **Verificação cara que não discrimina**: santa e GAN multiplicam custo; o ECC não publica taxa de discriminação. Coincide com a lição v19 do Armes.
5. **Gate que se confirma por construção**: o próprio ECC documenta que seu teste de perguntas só confirmava o vocabulário que já tinha. Vale para qualquer eval de verificador do Armes: casos e rótulos escritos sem olhar o prompt do verificador.
6. **Roteamento implícito** depende do modelo decidir delegar; falha silenciosa (o agente certo simplesmente não roda). Em parte, o mesmo sintoma do Armes com revisor/verificador declarados e não executados (B).
7. **Conselho de economia sem número** ("~60%", "20% de esquecimento"): não importar números, só hipóteses para o bench.
8. **Superfície de execução**: hooks, scripts e instaladores do ECC executam código; o Armes acerta em manter execução zero para importados.

## 10. Licença e cuidados para adaptar

- **MIT** (`LICENSE`, Copyright 2026 Affaan Mustafa). Permite copiar, modificar e redistribuir, inclusive comercialmente, desde que o aviso de copyright e a licença acompanhem as partes substanciais copiadas. O Armes já guarda `bancadas/ecc/LICENSE` e marca `license: MIT` e `source` em cada cartão; manter isso para qualquer trecho novo adaptado (por exemplo, o esquema de achados do `orch-review` ou a lista de falsos positivos do code-reviewer).
- Algumas peças citam outras origens: `santa-method` credita um autor externo (metadata `origin`), o GAN se baseia em artigo da Anthropic, o hookify vem de plugin oficial; a licença do repositório cobre o texto do ECC, mas ideias de artigos não são código e podem ser reimplementadas livremente.
- Cuidados: (1) parafrasear e adaptar em vez de copiar prompts inteiros (eles são longos, em inglês, cheios de exemplos de stack específica que o modelo tende a imitar); (2) nada de hooks, scripts, `.mcp.json` ou instaladores (a política do `import-ecc.mjs` está certa); (3) tratar o conteúdo do ECC como dado na importação (o security guide relata que 36% das skills públicas analisadas por um estudo tinham injeção — razão a mais para o sanitizer `src/workbench/ecc-sanitizer.ts`); (4) atualizar o motivo do bloqueio do architect para o real; (5) toda peça trazida entra como técnica versionada e medida no registro, com baseline antes.

---

### Resumo das recomendações (ordem sugerida)

1. A — parecer estruturado com prova obrigatória, regras na descrição da ferramenta (custo ~0).
2. B — fazer revisor/verificador das bancadas finas rodarem, priorizando o verificador que executa testes.
3. G — suíte de intenção oculta com usuário simulado no bench (mede "tirar dúvidas").
4. E — descoberta do produto + `perguntar` focado em contratos externos.
5. D — plano com padrões a espelhar e comando de validação por passo.
6. C — gatilho de segurança por regex no diff.
7. F — primeiro movimento por tipo de operação (fix = teste vermelho primeiro).
8. H, J, K, L, M, N, O, P conforme medição.
