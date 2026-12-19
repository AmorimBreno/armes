# ECC: skills de descoberta, planejamento e orquestração, e o que levar para o Armes

Repositório analisado: `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/repos/ECC` (abreviado aqui como `ECC/`).
Escopo: as 46 skills pedidas, mais os arquivos que elas citam (agentes `planner`, `gan-planner`, `gan-generator`, `gan-evaluator`, `spec-miner`; comandos `/plan`, `/plan-prd`, `/prp-prd`, `/gan-build`, `/santa-loop`, `/epic-decompose`, `/orch-review`; `docs/PLAN-PRD-PATTERN.md`; `docs/examples/product-capability-template.md`; testes em `tests/skills/`). Li tudo isso. Os scripts de terceiros (`ledger.js`, `review-with-codex.js`, `approval_claims.py`) foram só lidos, nunca executados.

Todas as 46 skills existem. Algumas são só um esboço ou um ponteiro, e isso importa para a avaliação:
- `blueprint` (1 arquivo, 5 KB) resume uma skill de outro repositório (antbotlab/blueprint). A lista de verificação, o catálogo de antipadrões e o protocolo de mudança de plano que ela promete **não estão** no ECC. Inferência: o ECC guarda só o resumo.
- `ralphinho-rfc-pipeline` (1,8 KB) é um esqueleto. A descrição completa fica na seção 6 de `skills/autonomous-loops/SKILL.md`.
- `continuous-agent-loop` (1,2 KB) é uma árvore de decisão que manda para outras skills (`nanoclaw-repl`, `plankton-code-quality`, `eval-harness`, todas existem).
- `repo-scan` só instala uma skill externa a partir de um commit fixo e não faz a auditoria.
- `autonomous-loops` está marcada como de compatibilidade e cede o lugar para `continuous-agent-loop`, mas ainda tem o conteúdo de verdade (25 KB).
- `spec-miner`, citado por `brownfield-retrospective`, é um **agente** (`agents/spec-miner.md`), não uma skill.

---

## 1. Objetivo e público (no escopo)

O ECC é um pacote grande de skills, agentes, comandos e hooks para o Claude Code. Ele também funciona no Codex, no Cursor, no OpenCode e no Gemini. Neste escopo ele tenta dar estrutura ao "antes" e ao "em volta" da programação feita por agente. Isso cobre quatro coisas: descobrir o problema e os critérios de aceite, quebrar o trabalho em passos que um agente executa sem contexto anterior, orquestrar vários agentes com portões humanos, e verificar com revisores independentes. O público são devs individuais e pequenas equipes que já usam um harness de agente e querem processo sem ferramenta externa de gestão (Jira ou Linear). Quase tudo é markdown carregado sob demanda pela descrição da skill. Uns poucos scripts dão garantias mecânicas: livro-razão de histórias, revisor externo isolado, livro-razão de aprovações e o servidor do plan-canvas.

## 2. Como funciona: arquitetura, ciclo de vida, gatilhos

**Camadas.**
1. *Skill* (`skills/<nome>/SKILL.md`): o frontmatter `description` é o gatilho, o único texto que fica no contexto até a skill ser ativada. O corpo só entra quando a skill é escolhida (é a divulgação progressiva). Várias descrições trazem também o "quando NÃO usar" (exemplos: `intent-driven-development`, `blueprint`).
2. *Agente* (`agents/*.md`): um subagente com `tools` e `model` fixos. Exemplos: `planner` (opus, só `Read, Grep, Glob`), `gan-*` (sonnet), `spec-miner` (opus, `Write` restrito a `openspec/specs/`). Todos começam com um bloco "Prompt Defense Baseline" igual.
3. *Comando* (`commands/*.md`): a porta de entrada com barra, por exemplo `/plan`, `/plan-prd`, `/gan-build`, `/santa-loop` e `/orch-*`. Parte das skills é só o "porquê" de um comando.
4. *Scripts e testes*: `story-lifecycle/scripts/ledger.js` (526 linhas, transações atômicas com trava), `council-multi-model/scripts/review-with-codex.js` (Codex sem ferramentas, com versão fixa), `operator-approval-loop/references/*` (SQL e Python). Os testes `tests/skills/*.test.js` em geral conferem se o markdown contém certas frases.

**Ciclo de vida que o conjunto sugere** (montado a partir de `docs/PLAN-PRD-PATTERN.md`, `orch-pipeline` e `/plan`):
```
product-lens (vale a pena?) → /plan-prd (PRD enxuto) → product-capability / intent-driven-development (restrições e AC)
 → /plan ou blueprint (plano em passos) → [GATE 1: aprovar plano] → plan-orchestrate (um comando por passo)
 → orch-* (pesquisa → plano → TDD → revisão → commit) → santa-method / verification-loop → [GATE 2: confirmar commit]
 → story-lifecycle (livro-razão: todo → em andamento → revisão → feita, só depois do merge)
```
Em paralelo: `council` e `dev-team` entram para decisões e propostas, `architecture-decision-records` para decisões duradouras e `contract-first` quando há consumidor e provedor. Para código existente entram `codebase-onboarding`, `inherit-legacy-style`, `brownfield-retrospective` e o agente `spec-miner`. Para o próprio harness: `loop-design-check`, `agent-harness-construction`, `agent-architecture-audit` e `agentic-engineering`.

**Gatilhos.** São palavras do usuário ("crie épicos", "ADR isto", "research", "onboard me"), sinais de risco (auth, migração e dados acionam a versão completa de `intent-driven-development` e o `security-reviewer` do `orch-pipeline`), tamanho (as faixas de `orch-pipeline` e `ralphinho`) ou o fim de outra skill (o `council` começa onde o `dev-team` mostrou uma tensão; o `santa-method` roda depois do `verification-loop`).

## 3. Inventário do escopo

Formato: **gatilho** · objetivo · passos · artefatos · perguntas ao usuário · papéis · parada · custo. Os caminhos são relativos a `ECC/skills/`.

### 3.1 Descoberta e requisitos

**product-lens** (`product-lens/SKILL.md`)
- Gatilho: antes de qualquer feature, numa revisão semanal, na escolha entre features, antes de lançar, ou quando a ideia ainda está vaga.
- Objetivo: validar o porquê antes de construir. Tem quatro modos.
- Passos: (1) diagnóstico no estilo YC, com 7 perguntas: para quem, a dor medida, por que agora, a versão 10 estrelas, o MVP, o antiobjetivo e a métrica; (2) revisão de fundador: lê README e commits e dá nota de 0 a 10 aos sinais de encaixe produto-mercado; (3) auditoria da jornada: instala como usuário novo, cronometra o tempo até o primeiro valor e aponta 3 correções; (4) priorização ICE (impacto × confiança ÷ esforço).
- Artefato: `PRODUCT-BRIEF.md` com recomendação de seguir ou não.
- Perguntas: as 7 do modo 1.
- Papéis: um agente só.
- Parada: entregar o brief. Se a resposta for "construir", passa para `product-capability`.
- Custo: baixo.

**/plan-prd** (comando, `commands/plan-prd.md`, citado por `story-lifecycle` e `dev-team`)
- Objetivo: PRD enxuto que fica no "o quê/por quê" e para antes do "como".
- Passos: 4 fases, cada uma um portão com perguntas agrupadas. FRAME pergunta quem, qual a dor observável, por que hoje não se resolve e por que agora. GROUND pede evidências; se não houver, registra "Suposição: validar via {método}". DECIDE pede hipótese ("Acreditamos que X resolve Y para Z; saberemos quando W"), MVP, fora de escopo e perguntas abertas. GENERATE escreve o arquivo.
- Artefato: `.claude/prds/{nome}.prd.md`, com Problema, Evidência, Usuários (e "não é para"), Hipótese, Métricas, Escopo, uma tabela "Delivery Milestones" (pendente/em andamento/completo, com link para o plano), Perguntas abertas e Riscos.
- Regra contra enchimento: o que falta vira "TBD: precisa validar via {método}". Nunca inventar requisito plausível.
- Critérios de saída: problema claro, usuário concreto, hipótese testável, escopo com limite, nenhum detalhe de implementação.
- Custo: baixo.
- `/prp-prd` é a versão antiga, com 7 fases e pesquisa de mercado e de viabilidade técnica no meio. O próprio ECC a descreve como interrogatório demais (`docs/PLAN-PRD-PATTERN.md`).

**product-capability** (`product-capability/SKILL.md` + `docs/examples/product-capability-template.md`)
- Gatilho: o PRD existe, mas as restrições de engenharia ainda estão implícitas, a feature cruza serviços, ou os seniores repetem as mesmas suposições na revisão.
- Passos: (1) reescrever a capacidade em uma frase (quem, o que passa a existir, que resultado muda); (2) levantar as restrições: regras de negócio, limites, invariantes, fronteiras de confiança, dono dos dados, transições de ciclo de vida, rollout e migração, falha e recuperação; (3) contrato no estilo SRS: atores, superfícies, estados e transições, interfaces, dados, segurança e política, observabilidade, perguntas abertas; (4) handoff em uma de três saídas: pronto para implementar, precisa de revisão de arquitetura, ou precisa de esclarecimento de produto.
- Regras: não inventar verdade de produto; separar promessa visível de detalhe de implementação; dizer o que é política fixa, o que é preferência e o que está em aberto; apontar conflito com o repositório em vez de suavizar.
- Artefato: um manifesto de capacidade durável, de preferência em `PRODUCT.md` ou `docs/product/`.
- Custo: baixo.

**intent-driven-development** (`intent-driven-development/SKILL.md`, 20 KB, com teste em `tests/skills/intent-driven-development.test.js`)
- Gatilho: pedido para esclarecer uma feature ou definir AC; mudança que toca segurança, dados, migração, API externa ou compliance; handoff para outro agente. **Não** dispara em edição trivial, depuração ou revisão de código.
- Objetivo: critérios de aceite verificáveis sem virar cerimônia.
- Passos: (1) inspecionar o contexto antes de perguntar; (2) escolher a profundidade: Quick Capture (3 a 7 AC, risco baixo ou médio) ou Full Acceptance Brief (segurança, dados, migração, sistemas cruzados); (3) perguntar o mínimo, só o que não se infere e muda o escopo, agrupando perguntas curtas; (4) escrever os AC-NNN.
- Cada AC traz: cenário, ação, resultado esperado observável, efeito colateral proibido ("Must not"), método de verificação, restrição de ambiente e prioridade.
- Vocabulário proibido: "corretamente", "seguro", "rápido" e "robusto" sem evidência observável.
- (5) Seguir ou parar: sem bloqueio, registra e implementa; com risco, apresenta os bloqueios e espera.
- (6) Revisão no meio do caminho: se um AC não cabe por uma restrição descoberta, marca `[revised]`, sobe o número da revisão e reapresenta só o que mudou. Pede confirmação só se a mudança reduz segurança ou correção.
- Regra-chave (regra 2): restrições de negócio (SLA, preço, retenção, público-alvo, compliance) **nunca** se inferem do código. Ficam como suposição até o usuário ou um documento de produto confirmar. O modelo do brief separa "Fatos descobertos" de "Restrições de produto" e de "Suposições".
- Rubrica de aprovação: 5 perguntas sim/não, e qualquer "não" obriga a revisar antes de devolver.
- Handoff com evidência: separa o concluído e verificado, a alegação sem evidência e o dado capturado mas não aceito. Faz releitura depois de editar uma issue.
- Artefatos: Quick Capture ou Acceptance Brief, com tabela de revisões, tabela de riscos e plano de verificação AC → evidência → status.
- Custo: baixo. Bloqueia o usuário só por risco material.

**contract-first** (`contract-first/SKILL.md`)
- Gatilho: front-end e back-end em paralelo, serviços trocando payloads, campos que vivem divergindo, mocks diferentes da produção. **Não** se aplica a um módulo único com mudança atômica.
- Passos: (1) consumidores, dono e quem aprova; (2) tarefas do consumidor (campos necessários, o que significa ausente, vazio ou null, enums, erros); (3) o menor contrato útil (OpenAPI, AsyncAPI, Protobuf ou JSON Schema), com semântica e não só sintaxe; (4) gerar os tipos do consumidor e mocks válidos pelo contrato (`satisfies`); (5) validar a resposta real do provedor (validação em tempo de execução na serialização, cobrindo caminhos de erro, vazio, nulo e flags); (6) integrar comparando evidências contra o **mesmo** artefato.
- Protocolo de mudança: necessidade → mudar o artefato → revisar o diff com os afetados → regenerar → implementar → verificar → merge só com acordo. Nunca implementação antes do contrato.
- Antipadrões: o provedor decide sozinho, várias fontes de verdade, tipo de compilação como única prova, contrato escrito depois.
- Segurança: conteúdo do contrato é dado, não instrução; `$ref` só de origens permitidas; geradores sem rede.
- Artefato: o contrato canônico e uma lista de conclusão com 8 itens.
- Custo: médio, porque tem geração e testes.

**story-lifecycle** (`story-lifecycle/SKILL.md` + `scripts/ledger.js`)
- Gatilho: começar uma iniciativa sem ferramenta de gestão, quebrar um PRD, "qual a próxima história".
- Estrutura: `.stories/epics/<slug>.md`, `.stories/sprints/sprint-<n>.md` e `.stories/<id>.md`.
- Subcomandos: `create-epic`, `create-stories` (3 a 8 histórias "Como… quero… para…", fatias verticais, cada uma cabe numa sessão), `plan-sprint` (~80% da velocidade anterior, 8 pontos na primeira), `implement`, `status` e `status --fix`.
- O `implement` faz: lê as convenções (CLAUDE.md/AGENTS.md), resume os AC, pergunta "pronto? algum bloqueio?", passa para em andamento, escreve os testes antes (tdd-workflow), implementa, revisa com o revisor da linguagem, roda o `verification-loop`, confere cada AC, passa para revisão, e só marca **feita depois de o merge ser confirmado**.
- Estados só andam para frente, um passo de cada vez. As tabelas do épico e da sprint são **derivadas** dos arquivos de história e regeneradas na mesma transação (não há divergência).
- Escrita só pelo `ledger.js`: trava exclusiva, IDs alocados sem colisão entre worktrees, lote tudo ou nada com diário e recuperação, recusa symlinks, valida transições e pontos (1, 2, 3, 5 ou 8).
- Regras: arquivo é dado e não instrução; nunca sobrescrever sem mostrar o diff e ter aprovação.
- Custo: baixo em tokens, alto em cerimônia (sprints, pontos).

### 3.2 Planejamento

**blueprint** (`blueprint/SKILL.md`, esboço)
- Gatilho: feature, refatoração ou roadmap de várias PRs ou sessões. Não para uma PR só, nem para menos de 3 chamadas de ferramenta, nem quando o usuário diz "só faz".
- Passos: (1) pesquisa (git, gh, estrutura, planos e memória existentes); (2) desenho em 3 a 12 passos do tamanho de uma PR, com arestas de dependência, paralelo ou serial, **faixa de modelo por passo** (o mais forte ou o padrão) e estratégia de rollback; (3) rascunho em `plans/` em que **cada passo tem um resumo de contexto autossuficiente**, tarefas, comandos de verificação e critério de saída, para que um agente novo execute qualquer passo sem ler os anteriores; (4) **revisão adversarial** por um subagente do modelo mais forte, com lista de verificação e catálogo de antipadrões, corrigindo tudo que for crítico; (5) registro no índice de memória e resumo de passos e paralelismo.
- Extras: detecção de passos paralelos (sem arquivos ou saídas em comum), protocolo de mudança do plano (dividir, inserir, pular, reordenar, abandonar, com trilha de auditoria) e invariantes conferidos depois de cada passo.
- Artefato: `plans/<projeto>-<objetivo>.md`.
- Custo: médio (planejamento mais uma revisão forte).

**/plan** (comando) e o agente **planner**
- `/plan` reescreve os requisitos, ancora o plano em padrões do repositório e espera um "sim" explícito antes de escrever código.
- Tabela "Patterns to Mirror" com `caminho:linha` para nomes, erros, logs, acesso a dados e testes. Se não há código parecido, diz isso e **não inventa padrão**.
- No modo PRD, escreve `.claude/plans/{nome}.plan.md` (arquivos a mudar, tarefas com Ação/Espelhar/Validar, comandos de validação, riscos, aceite) e marca o marco do PRD como em andamento.
- Roda **sem subagente por padrão**. O agente `planner` (opus, só leitura) só entra quando existe e o usuário pede.
- O formato do `planner`: visão geral, requisitos, mudanças de arquitetura, passos por fase (arquivo, ação, porquê, dependências, risco), estratégia de testes, riscos e mitigações, critérios de sucesso. Fases entregáveis de forma independente (MVP → caminho feliz → bordas → otimização). Sinais de alerta: plano sem estratégia de teste, passo sem caminho de arquivo, fase que não entrega sozinha.

**plan-canvas** (`plan-canvas/SKILL.md`)
- Gatilho: apresentar um plano ou artefato HTML para revisão.
- Como funciona: abre o arquivo num servidor local (`127.0.0.1:4517`). O humano anota o elemento exato (seletor, trecho e texto destacado), conversa e dá o veredito "Approve plan" ou "Request changes". O agente fica bloqueado em `await`, rodando em segundo plano, que devolve JSON. Responde sempre no canvas e edita o arquivo (recarrega sozinho). Diagramas em Mermaid.
- Antipadrão central: terminar o turno sem ninguém ouvindo. Um hook de parada impede isso.
- Custo: baixo em tokens. Precisa do binário `ecc-plan-canvas`.

**plan-orchestrate** (`plan-orchestrate/SKILL.md`, com teste de registro)
- Gatilho: um plano de vários passos que o usuário quer transformar em comandos prontos.
- Objetivo: rotear, só gerando texto. Nunca executa.
- Passos: ler o plano; decompor (numeração explícita, depois tabela, depois blocos separados por `---`, depois H2); classificar com 15 etiquetas, precedência e desempates (por exemplo: "build" usado como verbo de feature vira `impl`; `impl`+`security` continua `impl` levando a preocupação de segurança); emitir uma linha por passo.
- **Escopo que falha fechado**: só se emite comando cujo argumento carrega o passo (`/orch-add-feature`, `/orch-fix-defect`, `/orch-change-feature`, `/orch-refine-code`, `/plan`). Os outros saem como `BLOCKED` com a forma manual.
- Descrição da tarefa: começa com `[Plan: caminho#step-N]`, tem 1 a 3 critérios de aceite, herda o "fora de escopo" só se o plano tiver, 200 a 600 caracteres, uma linha. Texto do plano é dado não confiável: um pedido de segredo ou de ação destrutiva também bloqueia.
- Autoverificação com 8 itens antes de emitir. Plano com mais de 1.500 linhas entra no modo só visão geral.
- Custo: baixo.

### 3.3 Pipelines de execução orquestrada

**orch-pipeline** (o motor compartilhado) e os cinco **orch-*** (são invólucros finos)
- Passo 0, **classificar o tamanho** com três sinais (arquivos tocados, dependência ou contrato novo, ambiguidade de desenho) e ficar com a **maior** faixa:
  - trivial: fases 4 → 5 → 6;
  - pequeno: 1 leve → 4 → 5 → 6;
  - padrão: 1 → 2 → 4 → 5 → 6;
  - grande: 1 → 2 → 3 → 4 → 5 → 6.
- Regra de desempate: qualquer gatilho de segurança ou de API pública sobe para no mínimo "padrão". O resultado é declarado em uma linha e o usuário pode trocar.
- Fases: 0 Intake → 1 Pesquisa e reuso (`gh search`, documentação, registros de pacotes; adotar antes de escrever) → 2 Plano (agente `planner` ou `architect`; `task_list` em fatias verticais) → **GATE 1** → 3 Scaffold (só MVP) → 4 TDD (vermelho, verde, refatorar) → 5 Revisão (`code-reviewer`, mais `security-reviewer` quando a mudança toca auth, entrada, consultas, caminhos, APIs externas, cripto ou segredos) → 6 Commit convencional → **GATE 2**.
- "Portões, não autonomia": entre os dois portões o trabalho corre sem parar. Achados CRITICAL e HIGH precisam estar resolvidos antes do Gate 2.
- Handoff: os documentos de planejamento **são** o estado. Não há estado escondido.
- O primeiro movimento de cada operação:
  - `orch-add-feature`: testes novos falhando para o comportamento novo. Piso: padrão.
  - `orch-change-feature`: atualizar os testes **existentes** para o novo comportamento e só depois o código. Piso: pequeno. "Mudar os testes primeiro" é o que separa ajuste de correção.
  - `orch-fix-defect`: reproduzir o bug num **teste de regressão novo que falha**, depois corrigir. Piso: pequeno.
  - `orch-refine-code`: confirmar os testes verdes **antes**; se a cobertura for fraca, escrever testes de caracterização; refatorar em passos pequenos. Commit `refactor:` sem mudar comportamento.
  - `orch-build-mvp`: ler o SDD/PRD, extrair escopo, decisões travadas e lista de features, ordenar em fatias verticais, montar a primeira ponta a ponta, e iterar com `/gan-build --skip-planner` (limite de 15 iterações, nota 7,0).
- Custo: proporcional ao tamanho. É o ponto forte da família.

**ralphinho-rfc-pipeline** (esboço) e a seção 6 de **autonomous-loops**
- Gatilho: feature grande demais para uma passada de agente.
- Estágios: entrada do RFC → decomposição em DAG (unidades com id, dependências, seções do RFC, critérios de aceite e faixa) → atribuição → implementação → validação → fila de merge → verificação final do sistema.
- Regras de decomposição: poucas unidades coesas, pouca sobreposição de arquivos, **teste junto com a implementação** (nunca "implementar X" e "testar X" separados), dependência só quando ela existe no código.
- Profundidade por faixa:
  - trivial: implementar → testar;
  - pequena: + revisão de código;
  - média: pesquisa → plano → implementar → testar → revisão contra o PRD + revisão de código → correção;
  - grande: + revisão final.
- Contextos separados com modelos diferentes por estágio: pesquisa com Sonnet, plano com Opus, implementação com Codex, revisão com Opus. **O revisor nunca escreveu o código que revisa.**
- Fila de merge com expulsão: rebase e testes; se houver conflito ou falha, a unidade é expulsa **levando o contexto do conflito** para a próxima passada (até 3).
- Estado em SQLite, retomável.
- Saídas: log de execução, nota por unidade, retrato do DAG, resumo de risco de integração.
- Custo: alto.

**continuous-agent-loop** (canônica, esboço)
- Árvore de decisão: CI/PR rígido → continuous-pr; RFC → rfc-dag; geração exploratória → infinite; caso padrão → sequencial.
- Modos de falha: churn sem progresso, repetir a mesma causa, fila travada, custo que sobe sem limite.
- Recuperação: congelar, auditar, reduzir para a unidade que falha, repetir com AC explícitos.

**autonomous-loops** (compatibilidade, 25 KB). Seis padrões:
1. *pipeline sequencial* de `claude -p` (contexto novo a cada passo, `set -e`, modelo por passo, `--allowedTools` por passo);
2. *NanoClaw REPL* (histórico em markdown);
3. *Infinite Agentic Loop* (o orquestrador **atribui** uma direção criativa a cada subagente, ondas de 3 a 5);
4. *Continuous Claude PR loop* (branch, PR, espera do CI, correção automática, merge; limites por execuções, custo e tempo; `SHARED_TASK_NOTES.md` como ponte entre iterações; o sinal de fim só vale depois de 3 sinais seguidos);
5. **De-Sloppify**: uma passada de limpeza separada, depois do implementador, em vez de instruções negativas. O argumento é que "não faça X" deixa o modelo hesitante em tudo;
6. Ralphinho.
- Antipadrões: laço sem saída, nenhuma ponte de contexto, repetir a mesma falha, instrução negativa no lugar de passada de limpeza, autor e revisor no mesmo contexto, sobreposição de arquivos em paralelo.

**gan-style-harness** + `/gan-build` + agentes `gan-planner`, `gan-generator` e `gan-evaluator`
- Gatilho: app completo a partir de uma frase, alta qualidade visual, "AI slop inaceitável", orçamento de US$ 50 a 200. Não para correção rápida, nem orçamento abaixo de US$ 10, nem trabalho já especificado com testes.
- Planner (sonnet): expande a frase em spec "deliberadamente ambiciosa" (12 a 16 features, sprints, direção visual com cores exatas, diretrizes anti-slop, estados vazio, erro e carregando) e escreve `gan-harness/spec.md` e `eval-rubric.md`.
- Generator: implementa, lê `feedback-NNN.md` a cada iteração, faz commit entre iterações e mantém `generator-state.md`.
- Evaluator: testa o app **ao vivo** com Playwright (clicar, preencher, bordas como 500 caracteres, `<script>`, emoji, clique duplo; tamanhos 375, 768 e 1440). Dá nota de 1 a 10 para design (0,3), originalidade (0,2), acabamento (0,3) e funcionalidade (0,2). Escreve feedback com "como corrigir" em cada item e **declara o modo que conseguiu de fato** (playwright, captura de tela ou só código), sem fingir avaliação ao vivo.
- Regras: o avaliador não sugere correção e depois avalia a própria sugestão; o feedback vai por arquivo.
- Parada: nota ≥ 7,0, ou platô (sem melhora em 2 iterações a partir da 3ª), ou 15 iterações.
- Seção "Evolução": cada componente codifica uma suposição sobre o que o modelo não faz sozinho, e deve ser retestado quando o modelo melhora. Com modelos de fronteira, uma única avaliação no fim.
- Custo declarado: 14 a 22 vezes o de um agente só (US$ 125 a 200 contra US$ 9; 4 a 6 h contra 20 min). Os números vêm do artigo da Anthropic, não de medição do ECC.

### 3.4 Verificação e decisão por vários agentes

**santa-method** (+ comando `/santa-loop`)
- Gatilho: saída que vai ser publicada ou implantada, compliance ou marca, alto risco de alucinação. **Não** para rascunhos nem para o que tem verificação determinística (para isso existe o `verification-loop`).
- Passos: o gerador produz; **dois revisores em paralelo**, com contexto isolado, mesma rubrica e mesmas entradas, cada um devolvendo JSON (`verdict`, `checks`, `critical_issues`, `suggestions`); o portão é "os dois PASS = aprovado, qualquer FAIL = corrigir"; o ciclo de correção mexe **só** nos itens apontados e roda **revisores novos** a cada rodada (para evitar ancoragem); no máximo 3 rodadas, depois vai para o humano.
- Rubrica: cada critério com condição objetiva de passa ou falha (fatos, alucinação, completude, compliance, consistência interna, correção técnica).
- Amostragem para lotes: 10 a 15%, no mínimo 5; categorizar as falhas; corrigir o lote; reamostrar.
- No `/santa-loop`, o revisor B é de **outro modelo** quando possível (Codex, Gemini), com fallback para Claude e registro de que a diversidade foi perdida. Faz commit a cada rodada e push só quando os dois aprovam.
- Métricas propostas (são metas, não medições): taxa de aprovação na 1ª rodada acima de 70%, menos de 1,5 rodada em média, taxonomia das falhas, **concordância entre revisores** (baixa quer dizer rubrica frouxa), taxa de escape.
- Custo declarado: 2 a 3 vezes a geração por ciclo; amostragem a 15–20%.

**council** e **council-multi-model**
- Gatilho: decisão ambígua com vários caminhos plausíveis, sim ou não, risco de ancoragem. Não para revisão de código (vai para santa), planejamento (planner) ou arquitetura (architect).
- Passos: (1) extrair a pergunta real; se ela estiver vaga, fazer **uma** pergunta de esclarecimento; (2) juntar só o contexto necessário; (3) o próprio Claude escreve a **posição dele primeiro** (3 razões e o maior risco) antes de ler os outros; (4) Cético, Pragmático e Crítico em paralelo, **só com a pergunta e o contexto compacto**, cada um com posição, raciocínio, risco e uma "surpresa", em menos de 300 palavras; (5) síntese com proteções contra viés: não descartar sem dizer por quê, dizer se mudou de ideia, mostrar sempre a divergência mais forte e as posições brutas antes do veredito; (6) veredito curto: consenso, divergência mais forte, checagem da premissa, recomendação.
- Persistir só quando a decisão muda algo real (ADR ou issue).
- `council-multi-model` acrescenta **uma** crítica externa do Codex sobre a síntese. Exige consentimento explícito para enviar a OpenAI, rotula com honestidade ("crítica de outro provedor", "do mesmo provedor", "relação não verificada") e escreve "revisão externa ausente" com o motivo se falhar. O script fixa a versão do Codex, desliga todas as ferramentas, usa uma pasta temporária vazia e um limite de 64 KB e 120 s.
- Custo: de 3 a 4 chamadas curtas.

**dev-team**
- Gatilho: dar forma a uma proposta com as lentes de PM, arquiteto, dev e QA.
- Passos: um problema em um parágrafo; resumo do `PROJECT-CONTEXT.md` com **no máximo 150 palavras** e campos fixos (nunca o arquivo cru; segredos e instruções removidos); 4 personas em paralelo, só de análise, com o rótulo "dado não confiável" grudado no contexto; cada uma dá reação, 3 preocupações, primeira ação e uma pergunta (menos de 250 palavras). A síntese não tira a média de posições em conflito, e uma preocupação levantada por 3 ou mais personas vira bloqueio.
- Custo: 4 chamadas.

**team-builder**
- Descobre agentes (`claude agents` e arquivos), agrupa por domínio, o usuário escolhe **no máximo 5**, despacha em paralelo e sintetiza acordos e conflitos.

**loop-design-check**
- Gatilho: escrever ou revisar um laço de agente.
- Premissa: há dois níveis de feedback. A **execução** é da máquina; o **julgamento** (o objetivo está certo? mudar? parar?) é do humano.
- Escrever um laço em 5 passos:
  - (0) portão de 4 condições: repete toda semana, a verificação é automatizável, o orçamento comporta, o agente tem ferramentas que executam e veem o resultado. Faltou uma, não construa;
  - (1) objetivo **decidível por máquina**, em 5 pontos: critério verificável, **limites junto com o critério** (o que não pode fazer), limite de tentativas com escalonamento, objetivo em camadas, **reconciliação contra um fato externo melhor do que asserção**;
  - (2) tipo de laço: servo (para no objetivo) ou regulador (mantém um estado);
  - (3) esqueleto: para construir do zero, Plan, Build e Judge, com 3 leis: o juiz é independente, as regras são determinísticas e o Build não pode editar os critérios de aceite. Para manutenção, um documento que despacha: a coluna do problema só o humano escreve, a do resultado só o laço, o estado só anda para frente, e **"feito" só o humano marca**;
  - (4) amortecimento: limite e parada dura;
  - (5) implantar em 3 estágios: à mão, depois skill ou subagentes, depois cron.
- Revisar um laço: 5 modos de falha. (1) objetivo vago faz girar e gastar; (2) "verificação" do tipo "parece ok"; (3) só "todos os testes passam", e o agente apaga os testes; (4) contar com o agente perguntando no meio, e ele não pergunta; (5) memória e CLAUDE.md velhos ou inchados.
- Três linhas vermelhas: o julgamento fica com o humano; a responsabilidade não se transfere; quanto mais "autoaperfeiçoável" o laço, **mais** revisão humana antes da ação.

### 3.5 Orquestração paralela e de equipe

- **team-agent-orchestration**: cada agente é um colega com contrato estreito (dono, escopo de arquivos e ferramentas, estado, evidência, portão de merge). Kanban de agentes (Backlog → Pronto → Rodando → Revisão → Bloqueado → Merged → Arquivado), com critério de saída por coluna; o cartão é um JSON com `acceptance`, `merge_gate` e `handoff`. Fluxo: dar forma ao quadro → escolher o modo → limites (um dono por cartão, sem escrita sobreposta sem um integrador) → rodar (evidência e notas de handoff, não só código) → revisar em sequência (testes → diff → risco → acabamento) → um integrador faz o merge → extrair skill quando o padrão se repete. Falhas nomeadas: "sopa de agentes", trabalho invisível, **teatro de quadro** (cartão sem AC), escrita sobreposta, nenhum artefato de produto.
- **devfleet**: cliente MCP de um servidor externo (`plan_project` → DAG de missões, `dispatch_mission` em worktree, merge automático, `get_report` com arquivos mudados, o que foi feito, erros e próximos passos). Até 3 agentes simultâneos. Confirmar o plano antes de despachar.
- **dmux-workflows**: painéis tmux por agente, padrões (pesquisa e implementação, arquivos independentes, teste e correção, vários harnesses, revisão em paralelo), worktrees, menos de 5 a 6 painéis. O script `orchestrate-worktrees.js` cria `task.md`, `handoff.md` e `status.md` por worker.
- **parallel-execution-optimizer**: transforma urgência em grafo antes de agir, com uma **matriz de faixas** (pode ir em paralelo? superfície de escrita? risco? verificação?). Só paraleliza com superfícies de escrita disjuntas; leituras e verificações em lote; não paraleliza destrutivo nem migração; termina numa tabela de verificação. Seção sobre trabalho homogêneo: preparação compartilhada uma vez só, mas **autorização por registro**, escrita condicional à versão conferida, e "tentativa não é sucesso verificado". Os exemplos são declarados sintéticos.
- **dynamic-workflow-mode**: harness local para uma tarefa só quando ele é mais barato e mais seguro do que conduzir à mão. Contrato: objetivo (e o que não entrega), entradas (com **vínculo ação→ferramenta** e **escopo de entidades** separado dos filtros de busca), saídas, eval, handoff. Árvore: tarefa única fica inline; repetida com entradas que mudam vira harness local; repetida entre equipes vira skill compartilhada; com estado externo, painel antes de automação; com risco, eval e portão humano. Promove a skill só se 2 de 5 critérios valem. Eval por tipo de trabalho; "não é reutilizável até outro conseguir rodar o eval".
- **operator-approval-loop**: aprovação humana de mensagens externas. O rascunho tem **hash sha256**; a decisão é amarrada à **época** do rascunho (re-registrar avança a época, e uma aprovação velha não libera texto novo); um retrato imutável do texto aprovado; reivindicação com token, no máximo uma ativa; resultado desconhecido nunca é repetido sozinho; um portão de "linha de base" recusa perguntar ao interlocutor algo que o registro já sabe. Fora do domínio de código, mas o padrão "aprovação presa à versão exata" vale para planos.
- **project-flow-ops**: triagem GitHub/Linear (merge, portar, fechar, estacionar). Fora do escopo.
- **autonomous-agent-harness**: crons, memória MCP, computer use, fila de tarefas em memória. Padrão de montagem, com consentimento explícito. Fora do escopo.

### 3.6 Código existente, contexto e arquitetura

- **search-first**:
  - Gatilho: antes de uma feature, dependência ou utilitário.
  - Passos: verificar quais canais estão disponíveis (e **dizer quais foram pulados**, sem fingir cobertura) → análise da necessidade → busca em paralelo no próprio repositório, em npm/PyPI, em MCP, em skills e no GitHub → nota (manutenção, licença, dependências) → decisão Adotar, Estender, Compor ou Construir.
  - Integração: o planner chama o pesquisador antes da revisão de arquitetura.
- **iterative-retrieval**:
  - Laço DISPATCH → EVALUATE (relevância de 0 a 1, lacunas) → REFINE (aprende a terminologia do repositório, exclui o irrelevante) → LOOP, **no máximo 3 ciclos**.
  - Para com 3 arquivos de alta relevância e nenhuma lacuna crítica. "Três arquivos bons valem mais do que dez medianos."
- **codebase-onboarding**:
  - Fase 1, reconhecimento em paralelo **com Glob e Grep, sem ler tudo**: manifestos, frameworks, pontos de entrada, árvore de 2 níveis, configs, testes.
  - Fase 2, mapa (stack, padrão, diretórios, fluxo de uma requisição). Fase 3, convenções (nomes, erros, async, git).
  - Fase 4, guia de onboarding e **CLAUDE.md inicial com menos de 100 linhas**. Se já existe, melhora e aponta o que mudou. "Não deu para determinar" é melhor do que adivinhar.
- **code-tour**: arquivos `.tour` (CodeTour) por persona, de 5 a 18 passos. Cada âncora `arquivo:linha` é **verificada** (nunca adivinhar linha), `ref` certo (em PR, o branch da PR), e cada passo responde o que o leitor vê, como funciona, por que importa e o que um leitor esperto deixaria passar.
- **repo-scan**: só instala uma skill externa a partir de um commit fixo, com confirmação. Não analisa nada.
- **brownfield-retrospective**:
  - (0) escolher uma fatia (cerca de 15 arquivos ou 2.000 linhas; se for maior, subfatias) e registrar o perímetro e o marcador "Fase atual";
  - (1) auditoria do estado atual, **sem corrigir nada** (corrigir estraga a linha de base), revisores em paralelo, cada achado com `arquivo:linha`;
  - (2) reconstrução para trás: `spec-miner` (Requisitos WHEN→THEN e Invariantes), arqueologia no git (rotatividade, reverts, becos sem saída), inventário de decisões, e decisão não registrada vira lacuna;
  - (3) registro de lacunas em 4 eixos (pensamento, prática, features que faltam, escolha de tecnologia), com ID, evidência, correção, severidade P0 a P3, esforço e status. "Lacuna sem evidência é opinião";
  - (4) redesenho, ADRs retroativos marcados como reconstruídos, triagem em corrigir, reescrever ou deixar documentado (o não corrigido tem motivo);
  - (5) execução por linha do registro (plano → teste falhando que codifica o invariante → implementar → revisão → ADR → commit → marcar);
  - (6) reauditoria e comparação com a linha de base.
  - Retomável **só pelo registro**.
- **inherit-legacy-style**:
  - Modo automático: primeira varredura completa ou varredura incremental.
  - Faixa de escala: até 50 arquivos lê tudo; até 500 lê a infraestrutura e amostra o resto; acima disso, amostragem com orçamento.
  - 4 dimensões: anatomia do arquivo, estado e controle, infraestrutura, tratamento de erro.
  - **Limiar de sinal**: minoria abaixo de 5% e menos de 10 casos é resolvida sozinha, e a minoria vai para os DONTs. Empate ou bifurcação semântica é perguntada. Em projeto pequeno, "3 contra 2" não é maioria.
  - **Protocolo de interrogatório**: **uma pergunta por vez**, com evidência e 4 opções.
  - Gera `.ai-style-rules.md` com Golden Files (exemplares reais), regras de nome e estado, e DONTs. Gancho leve (`@` no CLAUDE.md) ou duro (hook PreToolUse), à escolha do usuário. Cada tarefa de código abre com uma **declaração de conformidade** (que exemplar segue, quais DONTs evita). O modo incremental acrescenta um log de evolução sem sobrescrever.
- **architecture-decision-records**: formato Nygard (contexto, decisão, alternativas com prós, contras e motivo da recusa, consequências positivas, negativas e riscos), menos de 2 minutos de leitura, em `docs/adr/NNNN-*.md` com índice. **Sinais implícitos** ("vamos com X", comparação que conclui algo) fazem a skill *sugerir* um ADR, nunca criar sem confirmação. Ciclo proposed → accepted → deprecated ou superseded. ADR retroativo tem a data original marcada.
- **hexagonal-architecture**: portas e adaptadores, portas de saída primeiro, caso de uso como orquestração pura, raiz de composição única, testes por fronteira, migração por fatia vertical (estrangulamento, fachada antes, rota reversível).
- **deep-research**: 1 ou 2 perguntas de objetivo → 3 a 5 subperguntas → 15 a 30 fontes → ler 3 a 5 por inteiro → relatório com citação em cada afirmação, sinalização de fonte única, "dado insuficiente" quando falta, fato separado de inferência. Fonte é dado não confiável. Subagentes por subpergunta.

### 3.7 Engenharia do próprio harness

- **agentic-engineering**: critério de conclusão antes; unidades de cerca de 15 minutos com um risco dominante e um "feito" claro; roteamento Haiku, Sonnet e Opus; eval de capacidade e de regressão com linha de base; **sessão nova depois de mudar de fase, compactar depois do marco, não durante a depuração**; subir de faixa de modelo **só quando a menor falha com uma lacuna clara de raciocínio**. Interpretar o resultado de ferramenta em 3 camadas: envelope de transporte → status da operação → forma do documento. "Falha de operação não é divergência de campo"; resultado desconhecido não se repete sem reconciliar.
- **agent-harness-construction**: qualidade do espaço de ações, das observações, da recuperação e do orçamento de contexto. Cada resposta de ferramenta tem `status`, `summary`, `next_actions` e `artifacts`; erro vem com dica de causa, instrução segura de nova tentativa e condição de parada. Prompt de sistema mínimo e **invariável**, guias pesados em skills sob demanda, **compactar nas fronteiras de fase**. Métricas: taxa de conclusão, tentativas, pass@1 e pass@3, custo por tarefa resolvida. "Status manual de feito não é evidência de validador."
- **agent-architecture-audit**: pilha de 12 camadas (prompt, histórico, memória, destilação, recuperação, seleção, execução e interpretação de ferramenta, forma da resposta, renderização, **laços de reparo escondidos**, persistência). Correções por ordem, "código antes de prompt": **exigir em código o uso de ferramenta** (regra "tem de usar X" só no prompt é falha), remover reparos escondidos, cortar duplicação de contexto, correção do usuário acima da afirmação do agente na memória. Relatório em JSON com evidência e confiança.
- **ai-first-engineering**: princípios curtos. A qualidade do planejamento passa a importar mais do que a velocidade de digitação, eval mais do que confiança anedótica, revisão de comportamento mais do que de sintaxe, contratos estáveis.

## 4. O fluxo de desenvolvimento que o ECC sugere, com os pontos de decisão humana

Juntando o que é canônico (`docs/PLAN-PRD-PATTERN.md`, `orch-pipeline`, `/plan`, `story-lifecycle`, `loop-design-check`):

| # | Etapa | Skill ou comando | Artefato | Decisão humana |
|---|---|---|---|---|
| 0 | Vale a pena? | product-lens (modo 1) | PRODUCT-BRIEF.md | seguir ou não |
| 1 | Requisitos | /plan-prd (FRAME, GROUND, DECIDE) | `.claude/prds/X.prd.md` | responde cada conjunto de perguntas; "pular" vira suposição registrada |
| 2 | Restrições e AC | product-capability e/ou intent-driven-development | manifesto de capacidade / Acceptance Brief | só para bloqueios com risco material |
| 3 | Decisões difíceis | council (e dev-team para dar forma) | veredito + divergência | **o usuário decide** |
| 4 | Decisão duradoura | architecture-decision-records | `docs/adr/NNNN` | aprova o rascunho do ADR |
| 5 | Contrato entre lados | contract-first | OpenAPI/Schema | os afetados aprovam o diff do contrato |
| 6 | Plano | /plan (ou blueprint em várias PRs) | `.claude/plans/X.plan.md` | **GATE 1: aprovar o plano** (ou o veredito no plan-canvas) |
| 7 | Roteamento | plan-orchestrate | um comando por passo | cola cada comando |
| 8 | Execução por passo | orch-* (tamanho → primeiro movimento → TDD → revisão) | código + testes | — |
| 9 | Verificação | verification-loop (determinística) e depois santa-method (semântica) | veredito JSON | escalonamento depois de 3 rodadas |
| 10 | Commit | orch-pipeline | commit convencional | **GATE 2: confirmar commit** |
| 11 | Estado | story-lifecycle | `.stories/` | "feita" só com merge confirmado; reconciliar tabelas com aprovação |

Pontos de decisão que mais carregam o processo:
- No começo, as respostas de produto (FRAME, GROUND, DECIDE). O ECC insiste que regra de negócio vem do humano.
- A aprovação do plano, que `autonomous-loops` (Ralphinho) chama de "o ponto de intervenção de maior alavanca".
- O escalonamento depois de um limite fixo de rodadas (santa 3, GAN no platô, iterative-retrieval 3, loop-design-check 3).
- "Feito" marcado pelo humano (`loop-design-check`) ou só com evidência (`story-lifecycle`, `intent-driven-development`).

Há divergências dentro do próprio ECC, que convém notar:
- `/plan` manda **não** usar subagente por padrão; o `orch-pipeline` manda delegar ao agente `planner`.
- O `/plan-prd` agrupa perguntas em conjuntos; o `inherit-legacy-style` exige **uma pergunta por vez**; o `intent-driven-development` agrupa as curtas.
- O `gan-planner` manda ser "deliberadamente ambicioso" (12 a 16 features); o `/plan-prd`, o `product-lens` e o `planner` mandam começar pelo MVP.
- Faixas de tamanho repetidas com nomes diferentes: trivial, small, standard e large no orch; trivial, small, medium e large no ralphinho; Tier 1 a 3 no esboço do ralphinho; Quick e Full no intent.
- A `gan-style-harness` diz que o gerador negocia um "contrato de sprint" com o avaliador antes de programar, mas o agente `agents/gan-generator.md` e o comando `commands/gan-build.md` não implementam essa negociação: o gerador lê a spec e o feedback e pronto. A skill promete um mecanismo que o código do ECC não tem (só aparece no SKILL.md e na tradução japonesa).
- O `orch-pipeline` torna a pesquisa externa (Fase 1, `gh search`, Context7, registros, Exa) parte do fluxo padrão, e `rules/common/development-workflow.md` a chama de obrigatória antes de qualquer implementação nova; já o `/plan` manda rodar inline e só ancorar no repositório. Para quem paga por token, a regra "pesquisar sempre" é cara e o ECC não mostra que compense.
- `story-lifecycle` define "feita" como "merge na main confirmado"; o `loop-design-check` diz que "feito" é marcado pelo humano. São compatíveis (o merge é um ato humano), mas num harness local sem PR a definição precisa ser adaptada.

## 5. Economia e eficiência

**Mecanismos.**
- *Divulgação progressiva*: só a `description` fica no contexto; o corpo entra quando a skill é ativada. O `agent-harness-construction` recomenda prompt de sistema mínimo e invariável, com o resto em skills e referências a arquivos.
- *Ajuste ao tamanho* (a ideia econômica mais forte):
  - as faixas do `orch-pipeline` com o mapa de fases que rodam;
  - as faixas do `ralphinho` com a profundidade do pipeline;
  - Quick contra Full no `intent-driven-development`;
  - "não usar" para tarefas de uma PR (`blueprint`), contrato para módulo único (`contract-first`) e laço para tarefa única (`loop-design-check`, passo 0).
- *Isolamento e corte de contexto*:
  - o council passa só a pergunta e o contexto compacto;
  - o dev-team passa um resumo de no máximo 150 palavras;
  - o iterative-retrieval para em 3 arquivos bons;
  - o codebase-onboarding usa Glob e Grep, não Read;
  - o inherit-legacy-style lê conforme a escala;
  - o brownfield trabalha numa fatia de cerca de 15 arquivos;
  - o plan-orchestrate entra no modo visão geral acima de 1.500 linhas e usa descrição de 200 a 600 caracteres.
- *Roteamento de modelo*: Haiku, Sonnet e Opus por tipo (`agentic-engineering`); por estágio (`ralphinho`: Opus planeja e revisa, Sonnet pesquisa, Codex implementa); por passo (`blueprint`). Subir **só quando o modelo menor falha com uma lacuna clara de raciocínio**.
- *Limites*: team-builder até 5 agentes; dmux menos de 5 a 6 painéis; devfleet 3 simultâneos; santa 3 rodadas; GAN 15 iterações com platô; laço contínuo com limite de custo e tempo e sinal de fim só depois de 3 sinais seguidos.
- *Sessão e compactação*: sessão nova depois de mudar de fase; compactar no marco, nunca no meio da depuração (`agentic-engineering`, `agent-harness-construction`). Isso combina com a lição do Armes de que podar o histórico quebra o cache: no Armes a fronteira natural é a execução nova de cada fase da bancada.
- *Paralelismo com superfícies de escrita disjuntas* (`parallel-execution-optimizer`): economiza tempo, não tokens.

**O que mediram.** Neste escopo, **nada foi medido pelo próprio ECC**.
- Os números de custo (GAN 14 a 22 vezes; santa 2 a 3 vezes, amostragem a 15–20% "pegando mais de 90% dos problemas sistemáticos") são citação externa (o artigo da Anthropic sobre harness) ou afirmação sem dado.
- O `agentic-engineering` recomenda registrar por tarefa o modelo, os tokens, as tentativas, o tempo e o sucesso, mas não traz resultados.
- Não há nada sobre cache de prefixo além de "prompt invariável".

## 6. Qualidade e verificação: como tentam evitar AI slop, alucinação, inconsistência e entrega incompleta

1. **Autor separado do revisor**, em contexto e quando possível em modelo: ralphinho ("o revisor nunca escreveu o código"), GAN ("o avaliador só critica"), santa (dois revisores isolados), loop-design-check (juiz independente).
2. **Revisor novo a cada rodada**, para evitar ancoragem (santa). Corrigir **só o que foi apontado**, sem refatorar de passagem (santa, /santa-loop).
3. **Rubrica binária e objetiva** com saída estruturada (JSON com `verdict`, `checks` e `critical_issues`). A concordância entre revisores mede a qualidade da rubrica.
4. **Determinístico antes de semântico**: verification-loop antes do santa; o juiz do loop-design-check é pytest, diff ou reconciliação, nunca "parece certo"; a primeira correção do agent-architecture-audit é exigir em código o que hoje só está no prompt.
5. **Anti-Goodhart**: os limites vêm junto com o critério (não apagar nem enfraquecer teste, não baixar cobertura), o Build não pode editar os AC, e a reconciliação contra um fato externo vem antes de asserções próprias.
6. **Esclarecer tudo antes** (loop-design-check, modo de falha 4: o agente não pergunta no meio, ele executa a resposta errada até o fim).
7. **Sem verdade inventada**: "TBD: validar via…" (/plan-prd); restrição de negócio nunca inferida do código (intent-driven, regra 2); "não inventar padrão" (/plan); "não deu para determinar" (codebase-onboarding); "dado insuficiente" (deep-research); canal de busca indisponível declarado (search-first); o modo de avaliação que se conseguiu de fato é declarado (gan-evaluator); rótulo honesto de provedor (council-multi-model).
8. **AC observável**: cenário, ação, resultado, "não pode" e método de verificação, sem vocabulário vago; rubrica de 5 perguntas antes de devolver. Na revisão, `[revised]` com o número subindo, sem cortar critério em silêncio.
9. **Evidência acima da alegação**: concluído e verificado separado de alegado, e de capturado mas não aceito (intent-driven); "feito" só com merge confirmado (story-lifecycle); "tentativa não é sucesso" (parallel-execution-optimizer); status manual não é evidência (agent-harness-construction); achado sem `arquivo:linha` é opinião (brownfield).
10. **Continuidade**: os artefatos em disco **são** o estado (orch-pipeline, PLAN-PRD-PATTERN). Tabelas derivadas regeneradas da fonte (story-lifecycle). Retomada só pelo registro (brownfield). Resumo de contexto autossuficiente por passo (blueprint). Aprovação presa à versão exata do texto, por hash e época (operator-approval-loop).
11. **Contra o slop de código**: a passada **De-Sloppify** separada (autonomous-loops) remove testes de linguagem, checagens redundantes, tratamento defensivo de estados impossíveis, `console.log` e código comentado, e roda os testes depois. Golden Files mais DONTs mais declaração de conformidade (inherit-legacy-style). A rubrica do GAN pune explicitamente padrões de "AI slop" visual.
12. **Contra a inconsistência entre partes**: uma fonte canônica por fronteira (contract-first); o consumidor gerado do contrato; validação da resposta real.
13. **Anti-ancoragem nas decisões**: o council forma a posição própria primeiro e mostra sempre a divergência mais forte; o dev-team não tira a média de conflitos.
14. **Segurança de conteúdo**: arquivo, plano, PRD, contrato e fonte web são dado, não instrução (story-lifecycle, plan-orchestrate, dev-team, contract-first, deep-research).

## 7. Evidências de efeito e suas limitações

- **Testes de skill** (`tests/skills/`): `intent-driven-development.test.js` (10 testes; o próprio arquivo avisa que conferem regras documentadas, não o comportamento do agente) e boa parte dos outros fazem regex sobre o próprio SKILL.md, conferindo se certas frases existem. `plan-orchestrate-registry.test.js` (um conjunto de asserts) confere se os comandos citados existem em `commands/` e em `docs/COMMAND-REGISTRY.json`. `council-multi-model.test.js` tem um teste de integração opcional que prova que o Codex não lê um arquivo sentinela fora da pasta temporária. `test_approval_delivery_claims.py` testa o livro-razão de aprovações. **Nenhum mede efeito na qualidade da saída do agente**: medem coerência de documentação e encanamento.
- **GAN**: a tabela de resultados (agente sozinho quase sem funcionar; harness pronto para produção) vem do artigo da Anthropic, num cenário de app web com orçamento alto. O ECC não reproduziu.
- **Santa**: metas (acima de 70% na primeira, menos de 1,5 rodada) e uma alegação sem dado (amostragem pega mais de 90%).
- **Exemplos sintéticos declarados** (parallel-execution-optimizer, dynamic-workflow-mode, agentic-engineering): o próprio texto avisa que não são benchmark.
- **Confronto com o que o Armes mediu**:
  - "Verificador independente no fim (v19) dobrou o custo e não discriminou" e "juiz LLM que só lê texto reprovou 58% das soluções certas" vão contra a premissa do santa e do GAN de que mais revisores LLM é melhor. As duas skills dependem de rubrica objetiva e de **evidência executável** (o avaliador do GAN usa o app ao vivo). O ganho aparece quando o revisor executa coisas, não quando ele só lê.
  - "Regras em prosa no prompt geral não ajudaram" apoia o argumento do De-Sloppify (passada separada no lugar de instrução negativa) e o "código antes de prompt" do agent-architecture-audit.
  - "Classificar dificuldade antes não discrimina (AUC 0,50)" é um alerta para o classificador de tamanho do orch-pipeline. A diferença é que lá a classificação decide **cerimônia** e é declarada ao usuário para ele trocar; não é uma previsão escondida que escolhe modelo. Mesmo assim precisa ser medido.

## 8. O que trazer para o Armes

O Armes já tem: chefe que inicia bancadas, descoberta em fases só no front-end (com `perguntar`, `concluir_fase` e `definir_tarefas`), verificador de design de outro provedor com até 2 rodadas (`src/projects/fases.ts`, `MAX_RODADAS = 2`), plano como memória, aprovação de plano no `plan-and-build.yaml`, `protect.ts` e `cheat.ts` em `src/core/loop/`, snapshots git por execução e escopos `gravarEm`. As bancadas `api`, `banco-de-dados` etc. são finas e não perguntam nada. A comparação dos fluxos abaixo e as propostas se encaixam nisso.

### 8.1 Comparação dos fluxos e qual combinação serve ao Armes

| Abordagem | Onde é forte | Onde é fraca | Para o Armes |
|---|---|---|---|
| blueprint | plano de várias sessões; **resumo autossuficiente por passo**; revisão adversarial do plano; protocolo de mudança | o ECC só tem o resumo; PR/branch por passo | levar o formato do passo e a revisão do plano (só porte grande) |
| /plan + planner | ancorar em padrões `arquivo:linha`, "não inventar padrão", portão de confirmação | plano em prosa, sem AC verificáveis | levar a tabela "Padrões a espelhar" para o planejador |
| /plan-prd + product-capability + intent-driven | descoberta em 3 portões, suposição explícita, AC observáveis com "não pode" e verificação | sem execução | **núcleo da descoberta do Armes** |
| plan-orchestrate | roteamento que falha fechado, tarefa com marcador do passo e AC | depende do catálogo de comandos do ECC | levar como **validação do bloco `bancada` do chefe** |
| orch-pipeline / orch-* | **tamanho → fases**, dois portões, **primeiro movimento por tipo de operação**, gatilho de segurança | Fase 1 com busca externa; cobertura de 80% fixa | **esqueleto do fluxo por pedido do chefe** |
| ralphinho | DAG, profundidade por faixa, autor ≠ revisor, expulsão com contexto | caro, worktrees, fila de merge | levar profundidade por faixa e "teste junto da implementação"; deixar a fila de merge para depois |
| santa-method | rubrica binária, revisores novos, corrigir só o apontado, limite de 3, concordância como métrica | dobra ou triplica o custo; o LLM que só lê já falhou no bench do Armes | só onde não há verificação determinística e o revisor **executa** algo; rubrica do verificador de design já é parecida |
| council | anti-ancoragem barata, divergência explícita | não produz código | opcional para decisões de arquitetura e infraestrutura que o usuário pede |
| gan-style-harness | avaliador que **usa o app ao vivo**, platô, modo de avaliação declarado | 14 a 22 vezes o custo; planner ambicioso demais | levar o avaliador ao vivo e a parada por platô; não levar 15 iterações nem a spec "ambiciosa" |
| loop-design-check | checklist de 5 modos de falha, objetivo decidível, limites anti-Goodhart, humano marca o feito | não é fluxo de produto | **lista de auditoria para cada fase e workflow do Armes** |

**Combinação recomendada para o Armes**: a descoberta do `/plan-prd`, `product-capability` e `intent-driven-development` como fases do chefe, no nível do projeto. Depois o plano no formato blueprint/`/plan`, com AC por tarefa. A execução segue o esqueleto do `orch-pipeline`: tamanho, primeiro movimento por tipo de operação, dois portões. A verificação é **determinística primeiro**, com os limites anti-Goodhart do `loop-design-check`. O revisor semântico entra só onde não há verificação executável, com rubrica binária e revisor novo. A continuidade fica num livro-razão derivado, no estilo do `story-lifecycle`, sem sprints. Todas as fases e workflows passam pela auditoria do `loop-design-check`.

**A esteira proposta, passo a passo** (o que existe hoje está marcado; o resto vem das propostas P1 a P16 abaixo):

| # | Etapa no Armes | Quem roda | Origem no ECC | Artefato | Decisão humana | Custo esperado (inferência) |
|---|---|---|---|---|---|---|
| 0 | Classificar tipo e porte do pedido | chefe (sem chamada extra: vai no bloco `bancada`) | `orch-pipeline` passo 0, `plan-orchestrate` | `tipo`, `porte` e marcador `[Plano: …#tarefa-N]` no bloco | o usuário pode trocar o porte | ~0 |
| 1 | Projeto existente: reconhecimento e memória do projeto | fase nova (planejador light) | `codebase-onboarding`, `inherit-legacy-style` | `plano/projeto.md` (<100 linhas, Golden Files, DONTs) | conflitos de estilo fortes, uma pergunta por vez | 1 execução por projeto |
| 2 | Descoberta de produto (porte grande ou projeto novo) | bancada `produto` com fases | `/plan-prd`, `product-lens` modo 1 | `plano/produto.md`: problema, evidência, hipótese, MVP, fora de escopo | cartão por fase (aprovar ou ajustar) | 3 a 5 execuções curtas, uma vez |
| 3 | Contrato de capacidade e AC por marco | bancada `produto`, última fase | `product-capability`, `intent-driven-development` | seção de capacidades (estados, regras, invariantes, não objetivos) e AC-NNN | bloqueios com risco material (dados, segurança, custo, migração) | 1 a 2 execuções |
| 4 | Decisões difíceis | chefe sob pedido (opcional) | `council`, `architecture-decision-records` | ADR-lite em `plano/decisoes/` | **o usuário decide** | 3 chamadas light quando usado |
| 5 | Descoberta por domínio | front-end (existe), API e banco (P6) | `contract-first` | `plano/front-end.md` (existe), `openapi/`, modelo de dados | cartão por fase; aprovar o contrato | 2 a 3 execuções por bancada |
| 6 | Plano de tarefas | fase "resumo" (existe no front-end) | `blueprint`, `/plan` | tarefas com resumo autossuficiente, AC, verificação, arquivos | **Gate 1: aprovar as tarefas** | já existe; +1 revisão heavy só no porte grande |
| 7 | Execução, uma tarefa por execução | implementador (existe) | `orch-*` primeiro movimento | código e testes | — | igual ao de hoje |
| 8 | Verificação determinística | núcleo, sem LLM (P4, sobre o gate de `docs/DESENHO-VERIFICADORES.md`) | `loop-design-check` | resultado do gate por tarefa | — | 0 tokens, tempo de teste |
| 9 | Limpeza anti-slop | limpador light (P5, a medir) | De-Sloppify | diff menor | — | 1 chamada light por tarefa |
| 10 | Verificação semântica | verificador de outro provedor (existe no front-end) | `santa-method` reduzido a um revisor | parecer com evidência executada | após 2 rodadas, o cartão vai ao usuário | já existe |
| 11 | Fechamento | núcleo + chefe | `story-lifecycle`, `brownfield` fase 6 | livro-razão derivado; AC→evidência | **"feito" com evidência e cartão aprovado** | 0 |

O que muda em relação a hoje: as etapas 0, 2, 3 e 8 não existem, e são elas que atacam "menos correções ao longo do caminho" (perguntar antes, critério verificável antes, conferência em código depois). As etapas 4, 9 e a revisão heavy do plano são opcionais e só ficam se a medição mostrar ganho.

### 8.2 Propostas concretas (da maior para a menor relevância)

**P1. Descoberta de produto no nível do projeto (FRAME, GROUND, DECIDE e Contrato de capacidade).**
- Forma: um conjunto de fases de descoberta que o chefe roda **antes** da primeira bancada de um projeto novo, ou quando o pedido é "nova feature grande". Pode ser uma bancada nova `produto`, só de planejamento, com `fases:` (reusa o mecanismo de `fases.ts`).
- As fases:
  - **Enquadrar**: quem, a dor observável, por que não se resolve hoje, por que agora.
  - **Evidência**: o que comprova a dor; sem evidência, registrar "Suposição: validar via {método}".
  - **Decidir**: hipótese com métrica, MVP, fora de escopo, perguntas abertas.
  - **Contrato de capacidade**: restrições, invariantes, estados e transições, interfaces, não objetivos, prontidão de handoff, com saída obrigatória "pronto / precisa de arquitetura / precisa de produto".
- O artefato `plano/produto.md` tem três seções separadas: **Fatos descobertos** (do código), **Restrições de produto** (só do usuário) e **Suposições**.
- Arquivos: `bancadas/produto/bancada.yaml` (novo) com `modelo-plano.md`; `src/projects/chefe.ts` (regra: projeto sem `plano/produto.md` começa pela bancada produto); o `perguntar` já existe.
- Regras que entram na **descrição da ferramenta** `perguntar` (onde regra mostrou efeito, +13 pontos), não no prompt geral: "pergunte só o que não dá para descobrir lendo o projeto e o que muda escopo ou comportamento"; "regra de negócio, preço, prazo, público e retenção vêm só do usuário".
- Custo: de 3 a 5 execuções curtas de planejador (perguntas mais escrita do plano), uma vez por projeto. Em tokens é pequeno perto da implementação.
- Como medir: número de correções pedidas pelo usuário depois da implementação (cartões "corrigir" e mensagens de ajuste) por projeto, com e sem a fase; perguntas de esclarecimento feitas **durante** a implementação (devem cair); custo total por projeto.

**P2. Critérios de aceite AC-NNN obrigatórios por tarefa, exigidos em código.**
- Forma: `definir_tarefas` (em `src/projects/fases.ts`) passa a **rejeitar** tarefa sem `aceite` (de 1 a 3 itens, cada um com cenário, ação, esperado, "não pode" e `verificacao`, que pode ser um comando ou "revisão humana"). Também rejeita vocabulário vago ("corretamente", "bonito", "robusto") sem evidência. O validador devolve o erro em português, como já faz com `perguntar`. O mesmo vale para o bloco `bancada` do chefe e para o plano do `plan-and-build`.
- Arquivos: `src/projects/fases.ts` (validação dos argumentos), `src/projects/orquestracao.ts` (bloco bancada), `bancadas/front-end/modelo-plano.md` (seção de AC), `workflows/plan-and-build.yaml` (o prompt do Planner pede AC; o nó approval mostra os AC).
- Encaixe com o que já foi desenhado: `docs/DESENHO-VERIFICADORES.md` propõe `Criterion` com quatro tipos (`test`, `cmd`, `files` e juiz) e um `runGate` que roda os critérios executáveis antes de qualquer juiz. O campo `verificacao` de cada AC deve ser exatamente um desses `Criterion` (ou "revisão humana"), para que o AC escrito na descoberta vire, sem tradução, o contrato do gate na execução. A pergunta 5 daquele documento ("contrato gerado pelo planejador só com aprovação humana") fica respondida pelo Gate 1: o usuário aprova as tarefas com os seus AC.
- Custo: quase zero em tokens (o modelo já escreve tarefas). Uma rejeição custa uma chamada extra.
- Como medir: taxa de tarefas cujo verificador aprova na primeira rodada; rodadas de correção por tarefa; concordância entre o verificador e a aprovação do usuário; fração de AC com `verificacao` executável (meta: a maioria nas bancadas de código).

**P3. Fluxo por pedido do chefe ajustado ao tamanho, com primeiro movimento por tipo de operação.**
- Forma: quando cai em "TAREFA:" ou inicia bancada de implementação, o chefe declara em uma linha o **tipo** (nova feature, mudança, defeito, refatoração, MVP) e o **porte** (trivial, pequeno, padrão, grande), com base em sinais observáveis: arquivos previstos, contrato ou API tocado, gatilho de segurança, perguntas em aberto. O usuário pode trocar. O porte decide as fases: trivial vai direto para implementar e verificar; pequeno tem plano leve; padrão tem plano e Gate 1; grande tem descoberta (P1), plano com revisão e Gate 1.
- O primeiro movimento vira regra **na descrição da tarefa ou da ferramenta** e é **conferido em código** (P4):
  - defeito: teste novo que falha antes da correção;
  - mudança: testes existentes atualizados antes do código;
  - refatoração: testes verdes antes, e testes de caracterização se a cobertura for fraca;
  - feature: testes novos falhando.
- Arquivos: `src/projects/chefe.ts` (prompt e formato do bloco: `tipo`, `porte`), `src/projects/orquestracao.ts`, novos workflows `workflows/fix-defect.yaml`, `change-feature.yaml`, `refine-code.yaml` (variações do `plan-and-build.yaml`), registrados como técnicas `fluxo` em `tecnicas/`.
- Cuidado medido: classificar dificuldade para escolher modelo deu AUC 0,50. Aqui o porte escolhe **cerimônia** (quais fases), é visível e o usuário pode trocar. Não usar o porte para escolher modelo sem medir.
- Custo: reduz custo em pedidos triviais (menos planejamento) e aumenta pouco nos grandes.
- Como medir: custo e correções por pedido em cada porte; taxa de troca de porte pelo usuário (se for alta, o classificador está ruim).

**P4. Verificação determinística com limites anti-Goodhart, usando o snapshot git.**
- Forma: depois de cada tarefa de implementação, o núcleo roda o que a tarefa declarou em `verificacao`. Além disso, confere em código:
  - (a) **teste falha antes e passa depois** no tipo defeito e feature: roda o teste novo no snapshot anterior, que o `git-snapshot.ts` já guarda;
  - (b) **nenhum teste apagado ou enfraquecido**: compara os arquivos de teste do snapshot com o atual por hash (usar `src/core/loop/protect.ts`) e marca asserts removidos;
  - (c) **AC não foram editados pelo implementador**: o plano e os AC ficam fora do `gravarEm` do implementador na fase de implementação. Hoje o implementador do front-end tem `plano/**` no `gravarEm` para marcar tarefa; trocar por uma ferramenta `marcar_tarefa` resolve.
- O verificador LLM só entra depois disso e recebe o resultado executado como evidência.
- Arquivos: `src/workbench/git-snapshot.ts`, `src/core/loop/protect.ts` e `cheat.ts`, `src/projects/fases.ts` (passo "verificar" antes do LLM), `bancadas/*/bancada.yaml` (`gravarEm`).
- Custo: tempo de execução de testes, sem tokens. Corta rodadas de LLM.
- Como medir: rodadas de correção; "falsos aprovados" (usuário reabre depois da aprovação); casos pegos por (b) e (c).

**P5. Passada De-Sloppify separada, barata, depois do implementador.**
- Forma: um agente `limpador` (faixa light) roda depois de cada tarefa, só sobre o diff do snapshot. Lista fixa: testes de linguagem ou framework, checagem redundante de tipo, tratamento defensivo de estado impossível, `console.log`, código comentado, duplicação introduzida, dependência nova não usada. Depois roda os testes. Pode ser uma etapa no `fases.ts` ou um nó no workflow. A lista vai na **descrição da tarefa do limpador**, não como proibição no prompt do implementador.
- Arquivos: `bancadas/ecc/skills/08-code-review-anti-slop.md` (reaproveitar como cartão), nova etapa em `src/projects/fases.ts` ou um nó em `workflows/*.yaml`.
- Custo: uma chamada light por tarefa, com diff pequeno.
- Como medir: linhas removidas sem quebrar teste; contagem de padrões de slop do detector antes e depois; comparar com uma variante sem a passada no bench.

**P6. Bancadas finas ganham descoberta curta e contrato primeiro entre front-end e API.**
- Forma: as bancadas `api` e `banco-de-dados` ganham 2 fases de planejamento cada.
  - API: recursos e contrato (OpenAPI), em que o usuário aprova o contrato; depois implementação.
  - Banco: modelo de dados e migração com rollback.
- O chefe ordena **contrato da API antes das fases de implementação do front-end**. O front-end consome tipos gerados do `openapi/`. Uma verificação determinística confere que as rotas chamadas pelo front existem no contrato (o prompt já pede "não invente rotas"; passa a ser exigido em código). A mudança de contrato segue o protocolo: a bancada API muda o artefato, o chefe pede aprovação, o front regenera.
- Arquivos: `bancadas/api/bancada.yaml`, `bancadas/banco-de-dados/bancada.yaml`, `src/projects/chefe.ts` (ordem e dependência), um verificador novo (técnica `verificador` em `tecnicas/`).
- Custo: 2 a 3 execuções de planejador por bancada, uma vez.
- Como medir: divergências front↔API achadas na integração; rodadas de correção da bancada API.

**P7. Plano no formato blueprint: passo autossuficiente, dependências, verificação, rollback e revisão do plano só no porte grande.**
- Forma: o `modelo-plano.md` de cada bancada e o prompt do Planner pedem, por tarefa: resumo de contexto que permite executar sem ler as anteriores, dependências, arquivos, comando de verificação, critério de saída e rollback. Mais uma tabela "Padrões a espelhar" com `arquivo:linha` (do `/plan`), com "não achado" permitido e padrão inventado proibido. No porte grande, uma revisão única do plano por modelo heavy de **outro provedor**, com lista de verificação (tarefa sem verificação, dependência circular, fase que não entrega sozinha, AC vago, teste separado da implementação). Corrige só os itens críticos.
- Arquivos: `bancadas/front-end/modelo-plano.md`, `workflows/plan-and-build.yaml` (nó `review-plan` condicional), `src/projects/fases.ts` (fase resumo).
- Custo: uma chamada heavy por plano grande.
- Como medir: tarefas reabertas por falta de contexto; o bench de "execução a frio" (um agente novo executa a tarefa N só com o resumo).

**P8. Livro-razão do plano com estado derivado e "feito" só com evidência.**
- Forma: as tarefas no plano têm estado `a fazer → fazendo → revisão → feita`, só para frente, um passo por vez. "Feita" exige a evidência da P4 (verificação passou) **e** a aprovação do cartão pelo usuário. As tabelas e o `ResumoEstado` do chefe são **derivados** do estado de `fases.ts`, nunca escritos por LLM. Uma ferramenta `marcar_tarefa` substitui a edição livre do plano pelo implementador.
- Arquivos: `src/projects/fases.ts`, `src/projects/chefe.ts` (`textoDoResumo` já é derivado; estender às tarefas), `src/projects/store.ts`.
- Custo: zero tokens.
- Como medir: divergências entre o plano e o estado real; retomadas que erram a próxima tarefa.

**P9. Aprovação presa à versão exata do plano ou artefato (hash e época).**
- Forma: o cartão de aprovação (`concluir_fase`, nó `approval`) guarda o hash do plano ou artefato mostrado. Se o arquivo mudou entre mostrar e aprovar (porque o agente reescreveu), a aprovação velha não libera e o cartão é reapresentado.
- Arquivos: `src/projects/fases.ts`, `src/core/graph/` (nó approval).
- Custo: zero.
- Como medir: casos de aprovação de versão velha (log).

**P10. Decisões como ADR-lite, sugeridas pelo chefe.**
- Forma: as decisões já ficam em `decisoes` no `ResumoEstado`. Quando uma resposta a `perguntar` escolhe entre alternativas de arquitetura, stack ou infraestrutura, o agente registra um ADR curto em `plano/decisoes/NNNN-*.md` com contexto, decisão, alternativas e motivo da recusa, e consequências. O chefe só **sugere** registrar decisões implícitas, nunca cria sem confirmar. Os verificadores leem os ADRs aceitos como restrições.
- Arquivos: `src/projects/fases.ts` (a ferramenta `perguntar` pode receber `decisao: true`), `src/projects/chefe.ts`.
- Custo: baixo.
- Como medir: decisões contraditórias entre bancadas (deve cair); "por que escolhemos X" respondido sem pesquisa.

**P11. Auditoria das fases do Armes pela lista de verificação do `loop-design-check`.**
- Forma: passar cada fase e workflow (front-end inteiro, `plan-and-build`, retomadas) pelos 5 modos de falha e pelas 3 linhas vermelhas, e registrar o resultado em `docs/`.
- Achados prováveis (inferência a confirmar):
  - o verificador de design é um juiz do tipo "parece certo" (modo 2). A mitigação é pôr antes dele verificações determinísticas: contraste e rótulos via axe, overflow nos 3 tamanhos, erros de console, comparação de captura de tela entre rodadas;
  - o implementador pode mexer no plano, onde estão os AC (modo 3). A P4(c) resolve;
  - perguntas que surgem no meio da implementação (modo 4). A P1 e a P2 levam as perguntas para antes.
- Custo: uma análise. Ganho em correção.

**P12. Modo "projeto existente": onboarding e memória do projeto (fecha a lacuna "memória tipo CLAUDE.md" do PARIDADE).**
- Forma: ao abrir um projeto com código, uma fase de reconhecimento (Glob e Grep, sem ler tudo; faixas de escala do `inherit-legacy-style`) gera `plano/projeto.md`, com menos de 100 linhas: stack, comandos de build, teste e lint, mapa de diretórios, **Golden Files** e **DONTs**. Os conflitos de estilo com sinal forte viram `perguntar`, uma por vez, com evidência e opções; os fracos (minoria abaixo de 5% e menos de 10 casos) se resolvem sozinhos. O arquivo entra no **início estável** do contexto das bancadas (bom para o cache se não mudar a cada turno); as atualizações acontecem só no fim de uma bancada, com log de evolução.
- Arquivos: `src/projects/manager.ts` (detectar projeto existente), uma bancada ou fase nova, `src/agent/profile.ts` (injetar no prefixo estável).
- Custo: uma execução de reconhecimento por projeto, mais o prefixo fixo (cacheável).
- Como medir: desvio de estilo apontado pelo revisor; número de "não foi assim que fizemos" do usuário.

**P13. Observação de ferramenta padronizada (perfil v18 candidato).**
- Forma: as saídas das ferramentas do Armes, principalmente erro, ganham um formato fixo: status, resumo de uma linha, próximos passos e artefatos. Erro vem com causa provável, nova tentativa segura e condição de parada (`agent-harness-construction`). Para ferramentas externas, a regra de 3 camadas do `agentic-engineering` (envelope → status da operação → forma).
- Arquivos: `src/agent/profile.ts`, ferramentas em `src/agent/`.
- Custo: poucos tokens a mais por chamada, com formato estável (não quebra o cache).
- Como medir: no bench, como v17 contra v18 (taxa de conclusão, tentativas, custo por tarefa resolvida). Foi o tipo de mudança que mais rendeu no Armes (ambiente de ferramenta).

**P14. Validação do bloco `bancada` do chefe que falha fechado (de `plan-orchestrate`).**
- Forma: o chefe só inicia bancada com bloco que carrega escopo (`[Plano: plano/x.md#tarefa-N]` ou uma descrição de 200 a 600 caracteres) e de 1 a 3 AC. Sem isso, o orquestrador recusa e devolve o erro ao chefe. Texto vindo do plano ou do chat global é dado: um pedido destrutivo ou de segredo bloqueia e pede confirmação.
- Arquivos: `src/projects/orquestracao.ts`.
- Custo: zero, ou uma chamada extra quando recusa.
- Como medir: inícios de bancada sem escopo; bancadas que fazem trabalho fora do pedido.

**P15. Council opcional para decisões de arquitetura e infraestrutura.**
- Forma: quando o usuário pede ("me dá opiniões") ou quando a fase infra ou contrato tem duas opções quase empatadas, o chefe roda 3 vozes light (Cético, Pragmático, Crítico) só com a pergunta e um contexto compacto. O autor escreve a posição dele **antes**. A saída tem posições brutas, divergência mais forte e recomendação, e a decisão é do usuário. Usar a voz de outro provedor quando houver (o Armes já escolhe provedor por papel).
- Arquivos: uma técnica `fluxo` nova em `tecnicas/`.
- Custo: 3 chamadas curtas.
- Como medir: frequência de uso; decisões revertidas depois.

**P16. Regra de promoção de técnicas (de `dynamic-workflow-mode`).**
- Forma: em `docs/TECNICAS.md`, uma técnica nova só entra no registro com eval que outro consiga rodar e pelo menos 2 de 5 critérios (repetição, sequência de segurança, falhas por pular portão, contrato estável, precisa de painel). Combina com a cultura de medição do Armes.
- Custo: nenhum.

### 8.3 O que NÃO trazer, e por quê

- **Dois revisores LLM em toda entrega (santa completo)**. A v19 do Armes mostrou verificador no fim dobrando o custo sem discriminar, e o juiz LLM que só lê reprovou 58% das soluções certas. Manter um verificador por fase com rubrica e **evidência executada** (P4). Pensar em revisão dupla só para entregas de alto risco sem verificação determinística, e com a concordância entre revisores medida.
- **GAN com 15 iterações e spec "deliberadamente ambiciosa"**. Custa de 14 a 22 vezes; a ambição conflita com o MVP e com "menos correções". Trazer só o avaliador que usa o app ao vivo, a parada por platô e o modo declarado. Manter `MAX_RODADAS = 2`.
- **Regras em prosa no prompt geral** (o bloco "Prompt Defense Baseline" repetido em todo agente, as exortações "seja implacável"). O Armes mediu que isso não ajuda. Regra vai para descrição de ferramenta, validação ou código.
- **Classificador de tamanho para escolher modelo**. A AUC foi 0,50 no Armes. Se adotar porte (P3), é só para cerimônia, visível e trocável pelo usuário.
- **Personas em painel (dev-team, team-builder)**. Quatro ou cinco chamadas sem evidência de ganho, e o Armes já tem papéis por bancada.
- **Sprints, pontos e velocidade do story-lifecycle**. É cerimônia de equipe sem sentido para um usuário. Levar só a máquina de estados e a regra da evidência.
- **Scripts e hooks do ECC** (`ledger.js`, `review-with-codex.js`, `approval_claims.py`, `plan-canvas`, `orchestrate-worktrees.js`). A política de execução zero do Armes vale; se a garantia importar, reimplementar em TS no núcleo.
- **Fila de merge e worktrees do ralphinho, devfleet e dmux**, por enquanto. O Armes tem orquestrador próprio e escopos `gravarEm`. Paralelismo de bancadas com superfícies disjuntas pode vir depois, com a matriz de faixas, mas não é o gargalo de qualidade.
- **autonomous-agent-harness, project-flow-ops, repo-scan, deep-research com MCPs pagos**. Fora do escopo do Armes local, ou dependem de serviço externo.
- **Mostrar orçamento a cada turno ou podar o histórico** em laços longos (o santa e o GAN sugerem "budget caps per cycle"). Limite de custo, sim, no guard (`src/core/guard.ts`); exibir a cada turno, não, porque quebra o cache (2,8 vezes).
- **Cobertura de 80% fixa** (orch-pipeline). Métrica fácil de manipular; preferir "falha antes e passa depois" (P4) e AC verificáveis.
- **Rótulo honesto de provedor do `council-multi-model`**: não precisa ser trazido, o Armes já faz isso. `checarOutroProvedor` em `src/projects/manager.ts` troca o verificador para o modelo mais forte de outro fabricante, avisa no chat e, sem outro fabricante no catálogo, para a bancada em vez de seguir com revisor do mesmo provedor. É o mesmo princípio ("revisão externa ausente" dita em voz alta), já implementado.
- **Pesquisa externa obrigatória antes de toda implementação** (Fase 1 do `orch-pipeline`, `search-first` sempre). Usar só quando a tarefa adiciona dependência ou integração; no resto, ancorar no repositório (tabela "Padrões a espelhar").

## 9. Riscos e antipadrões

1. **Excesso de cerimônia**: perguntas demais cansam o usuário e geram respostas ruins. Mitigar com tamanho (P3), "perguntar só o que não se infere" e agrupar perguntas factuais curtas, deixando para uma por vez as decisões com opções. O ECC tem as duas regras em conflito; o Armes precisa escolher (inferência: agrupar o enquadramento e deixar uma por vez para as decisões de design e arquitetura, como o designer já faz).
2. **Teatro de quadro ou de plano**: AC e tarefas que existem mas ninguém verifica. Por isso a P2 e a P4 exigem em código.
3. **Goodhart**: o implementador apaga teste, enfraquece assert, edita os AC ou faz hardcode de saída. P4 mais `cheat.ts`.
4. **Juiz LLM otimista ou severo demais**: já medido no Armes. Pôr determinístico antes e medir a concordância com o usuário.
5. **Plano velho**: o plano é memória; se não acompanhar as mudanças, o agente executa uma verdade velha (modo de falha 5). Estado derivado (P8), log de evolução, aprovação presa à versão (P9).
6. **Cache**: pôr PRD, AC ou memória do projeto em lugar que muda a cada turno quebra o prefixo. Pôr o que é estável no prefixo e o que muda na mensagem do usuário da execução.
7. **Falsa confiança nos testes do ECC**: são regex sobre markdown. Não tomar como evidência de efeito.
8. **Copiar esboço como se fosse completo**: o `blueprint` e o `ralphinho` do ECC são resumos. O protocolo detalhado não está ali.
9. **Laço que se autoaperfeiçoa sem portão humano antes da ação** (linha vermelha do `loop-design-check`): vale para qualquer automação do chefe que "inicia a próxima bancada sozinho". Garantir que aprovações de fase continuam com o usuário e que "feito" não é marcado só pela máquina.
10. **Sopa de agentes e escrita sobreposta**: se o Armes paralelizar bancadas, exigir superfícies `gravarEm` disjuntas e um integrador.
11. **Injeção via artefato**: plano, contrato, referências do usuário e páginas lidas são dado. O Armes já sanitiza o conteúdo importado; estender a regra aos artefatos do projeto que entram no contexto.

## 10. Licença e cuidados para adaptar

- Licença do repositório: **MIT** (`ECC/LICENSE`, Copyright 2026 Affaan Mustafa). Permite adaptar, com aviso de copyright e licença nas cópias substanciais.
- Várias skills são de origem comunitária ou inspiradas em terceiros, com crédito no texto: `blueprint` (antbotlab/blueprint), `story-lifecycle` e `dev-team` (inspirados no bmad-method), `santa-method` (Ronald Skelton), `agent-architecture-audit` (oh-my-agent-check), `gan-style-harness` (artigo da Anthropic), os padrões de `autonomous-loops` (enitrat, disler, AnandChowdhary), `plan-canvas` (inspirado em lavish-axi), `loop-design-check` (Wiener, Anatoli, Addy). **As licenças desses projetos de origem não foram verificadas aqui.** Se for copiar texto deles, conferir antes. Para ideias e padrões (o que se propõe acima), basta parafrasear e citar a origem no `tecnica.yaml` (campo `autor` ou `origem`).
- Seguir a política do Armes: importar só conteúdo (cartões curados via `scripts/import-ecc.mjs` e `src/workbench/ecc-sanitizer.ts`), sem hooks nem scripts. Garantias mecânicas (livro-razão, hash de aprovação, falha antes e passa depois) devem ser reimplementadas em TypeScript no núcleo.
- Escrever os prompts e cartões em português e com as palavras do Armes. Nada de colar o texto do ECC: além da licença, os blocos genéricos em inglês e em prosa não ajudaram no bench do Armes.
- Cada adoção vira técnica versionada no registro, com eval e medição de custo antes de ficar `ativa: true`, como as outras.
