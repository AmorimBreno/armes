# ECC: skills de contexto, memória, economia, aprendizado contínuo e governança de skills

Análise de `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/repos/ECC` (versão 2.2.3, arquivo `VERSION`), feita somente lendo arquivos. Nada do repositório foi executado. As citações literais têm menos de 15 palavras. Quando algo é dedução minha, marco como **(inferência)**.

Todos os 40 nomes pedidos existem em `skills/`. Skills com "harness" no nome que não estavam na lista e também foram lidas: `agent-harness-construction`, `autonomous-agent-harness`, `eval-harness`, `gan-style-harness` e `healthcare-eval-harness` (esta só pelo cabeçalho, porque é de domínio clínico). Também li `skill-comply`, citada no pedido, junto com as peças de suporte: `skills/continuous-learning-v2/{agents,hooks,scripts}`, `.claude/homunculus/`, `.claude/identity.json`, `hooks/memory-persistence/`, `scripts/hooks/{session-start,pre-compact,context-gate,ecc-context-monitor,skill-run-tracker,suggest-compact}.js`, `scripts/lib/{llm-summary,instinct-relevance}.js`, `scripts/lib/skill-evolution/`, `commands/{learn-eval,save-session}.md`, `docs/{capability-surface-selection,token-optimization}.md` e os testes em `tests/skills/`.

---

## 1. Objetivo e público (no meu escopo)

O ECC é um pacote enorme de skills, comandos, agentes, hooks e regras para o Claude Code (e projeções para Codex, Cursor, Kimi, DeepSeek Harness, OpenCode). Dentro do meu escopo, ele tenta resolver quatro problemas de quem usa agente de código todo dia:

1. **Janela de contexto e custo:** saber quanto contexto resta, quando compactar sem perder estado, como montar prompts para o cache do provedor funcionar, como escolher o modelo pelo custo e como ver quanto se gastou.
2. **Memória entre sessões:** o que sobrevive a uma compactação ou ao fim da sessão (resumos, handoffs, glossário de domínio, decisões) e como passar contexto de um agente ou harness para outro.
3. **Aprendizado contínuo:** observar as sessões e transformar correções do usuário, soluções de erros e fluxos repetidos em "instincts" (comportamentos atômicos com confiança), que depois são promovidos e agrupados em skills, comandos ou agentes.
4. **Governança da própria configuração:** evitar que skills, regras, memórias, hooks e permissões apodreçam, se dupliquem ou se contradigam (stocktake, comply, rules-distill, config-gc, docs-governance).

O público é o desenvolvedor individual ou um time pequeno que usa o Claude Code como ambiente principal e quer automatizar a higiene do próprio setup. Boa parte do material supõe o ciclo de vida de hooks do Claude Code (SessionStart, PreToolUse, PostToolUse, PreCompact, Stop, SessionEnd) e o binário `claude -p` para subchamadas baratas.

---

## 2. Como funciona: arquitetura, ciclo de vida e gatilhos

### 2.1 Três superfícies diferentes

O ECC separa as capacidades por superfície (`docs/capability-surface-selection.md`):

- **Regra** (`rules/`): restrição determinística, sempre ativa, sem juízo do modelo.
- **Skill** (`skills/*/SKILL.md`): playbook carregado sob demanda. O modelo lê só nome e descrição até precisar do corpo.
- **MCP:** interface estruturada e duradoura, usada por vários clientes.
- **CLI ou script local:** ação determinística barata. Pode vir embrulhada numa skill.
- **API direta:** passo remoto estreito dentro de um fluxo maior.

A preferência declarada é o menor runtime, o menor custo em tokens e o menor número de peças externas. A política para trazer ideias de outros repositórios é copiar a ideia e não a dependência. É o mesmo princípio da política de execução zero do Armes.

### 2.2 Ciclo de vida da memória e do aprendizado (hooks)

Os contratos estão em `hooks/memory-persistence/README.md` e `hooks.json`. A implementação fica em `scripts/hooks/`.

| Evento | Hook | O que faz |
|---|---|---|
| SessionStart | `session-start.js` | Injeta contexto limitado: resumo da sessão anterior do mesmo worktree (arquivos `*-session.tmp` de até 7 dias), skills aprendidas e **até 6 instincts** com confiança de pelo menos 0,7, ordenados por confiança mais um bônus de relevância. Tudo cortado em 8.000 caracteres (`ECC_SESSION_START_MAX_CHARS`). O resumo anterior entra embrulhado numa **guarda contra replay velho** (linhas 725 a 745): um cabeçalho diz que aquilo é referência histórica e não instrução, que pedidos e argumentos de comandos dentro dele são velhos por padrão e que é preciso conferir o estado do git antes de agir. A guarda nasceu de um bug real: depois de retomar, o modelo reexecutava o último comando com os mesmos argumentos e duplicava issues e branches (issue #1534). |
| PreToolUse e PostToolUse | `observe-runner.js` / `skills/continuous-learning-v2/hooks/observe.sh` | Grava cada chamada de ferramenta em `observations.jsonl` do projeto. Entrada e saída são cortadas em 5.000 caracteres e passam por um removedor de segredos (chaves rotuladas, PEM, tokens do GitHub, AWS, Anthropic, OpenAI, DSN com senha). Arquivo acima de 10 MB vai para o arquivo morto; observações com mais de 30 dias são apagadas. |
| PreToolUse (Edit e Write) | `suggest-compact.js` | Sugere `/compact` quando o contexto real chega a cerca de 80% da janela (160 mil tokens numa janela de 200 mil, 250 mil numa de 1 milhão) e repete a cada 60 mil tokens a mais. O sinal secundário é o número de chamadas de ferramenta (50, depois a cada 25). |
| PostToolUse | `ecc-context-monitor.js` | Avisa o agente quando um limiar é cruzado: contexto restante de 35% ou 25%, custo de US$ 5, 10 ou 50, mais de 20 arquivos tocados (escopo crescendo), ou as 5 últimas chamadas idênticas (laço). |
| UserPromptSubmit | `context-gate.js` | Opcional (`ECC_CONTEXT_GATE_MODE=enforce`). Com 90% da janela ocupada, manda o modelo fechar a unidade de trabalho, gravar um checkpoint estruturado e encerrar. Com 96%, manda gravar o checkpoint na hora, mesmo no meio da tarefa. |
| PreCompact | `pre-compact.js` + `scripts/lib/llm-summary.js` | Antes da compactação, chama `claude --model haiku -p` com o fim da transcrição e pede um resumo com seções fixas: Tarefas, Decisões, Arquivos modificados, Pendências e Contexto para a próxima sessão. Grava no `.tmp` da sessão **do mesmo worktree** (casa pelo cabeçalho Worktree, e não pela data do arquivo). |
| Stop | `evaluate-session.js` (v1 opcional), cost-tracker | Grava o custo acumulado da sessão em `~/.claude/metrics/costs.jsonl`. O v1 pode dar ao modelo um turno extra para extrair padrões, no máximo uma vez por sessão. |
| SessionEnd / Stop | `session-end.js` | Grava o resumo de fim de sessão. Por padrão é extração mecânica da transcrição (mensagens do usuário, ferramentas e arquivos). Só chama o LLM (`maybeGenerateLlmSummary`) quando o orçamento de contexto restante cai abaixo de 20% ou a cada 50 mensagens do usuário, e reescreve só o bloco entre marcadores `ECC:SUMMARY:START/END`, sem tocar nas notas manuais do arquivo. |

Todos esses hooks são liberados por perfil (`ECC_HOOK_PROFILE` = minimal, standard ou strict) e podem ser desligados um a um.

### 2.3 Ciclo do aprendizado contínuo v2 (instincts)

```
hooks observam → observations.jsonl (por projeto, hash da URL do remote git)
   → observer em segundo plano (Haiku, a cada 5 min, mínimo de 20 observações; desligado por padrão)
   → instincts/personal/<id>.md (YAML: id, trigger, confidence, domain, scope, evidência)
   → SessionStart injeta os 6 melhores com confiança ≥ 0,7
   → /evolve agrupa por palavras-chave do gatilho → candidatos a skill, comando ou agente
   → /promote leva para o escopo global quando o mesmo id aparece em 2+ projetos com média ≥ 0,8
   → /prune apaga instincts pendentes com mais de 30 dias
```

Detalhes de mecanismo:

- **Detecção do projeto** (`scripts/detect-project.sh`, `instinct-cli.py:detect_project`): primeiro `CLAUDE_PROJECT_DIR`, depois o hash da URL do remote (o mesmo id em máquinas diferentes), depois o caminho da raiz do repositório, por fim o escopo global. O id tem 12 caracteres.
- **Observer** (`agents/observer-loop.sh`): pega só as **últimas 500 linhas** (`ECC_OBSERVER_MAX_ANALYSIS_LINES`) para não mandar megabytes ao modelo. Escala `max_turns` para linhas/10, entre 20 e 100. Respeita 60 s de intervalo entre análises e passa por `session-guardian.sh`, que testa, do mais barato para o mais caro: janela de horário (8h às 23h), intervalo por projeto (300 s, com trava por `mkdir`) e máquina ociosa por mais de 30 min. Roda `claude` com `ECC_SKIP_OBSERVE=1` (para não observar a si mesmo), perfil minimal e memória automática desligada. Exige no fim a linha JSON `{"status":"analysis_complete"}` para considerar a análise concluída e só então arquiva as observações processadas.
- **Prompt do observer** (dentro de `observer-loop.sh`, linhas 403 a 450): roda sem interação. Manda escrever o instinct direto quando houver 3 ou mais ocorrências do mesmo padrão. Fixa o formato YAML, as faixas de confiança (3 a 5 ocorrências = 0,5; 6 a 10 = 0,7; 11 ou mais = 0,85), o domínio dentro de uma lista fechada, gatilhos estreitos, nada de trechos de código, e atualizar em vez de duplicar. Também manda tratar o conteúdo lido como dado não confiável.
- **Confiança e decaimento** (`agents/observer.md`): +0,05 por confirmação, −0,1 por contradição, −0,02 por semana sem observação. **(Inferência:** procurei `decay`, `0.02` e `contradict` em `instinct-cli.py` e não achei. O decaimento fica a cargo do LLM do observer, e não de código determinístico. Já o TTL de 30 dias dos pendentes está em código, em `cmd_prune`.)
- **Fila de revisão que ninguém alimenta (inconsistência do ECC):** o observer grava direto em `instincts/personal/` (`agents/start-observer.sh:52` define `INSTINCTS_DIR` como `.../instincts/personal`), sem passar por revisão. O `instinct-cli.py` tem toda a lógica de `instincts/pending/` (contagem em `status`, aviso de expiração em 7 dias, `prune` com TTL de 30 dias), mas procurei no repositório e **nenhum código escreve em `pending/`**. Na prática, o TTL e o "aguardando revisão" não fazem parte do caminho automático. Somando isso ao SessionStart, que injeta os instincts com confiança de pelo menos 0,7, um padrão inferido por um Haiku pode chegar ao contexto do modelo principal **sem nenhum humano ter lido** (inferência a partir do código; a única barreira é o limiar de confiança, que o próprio LLM do observer escolhe pela contagem de ocorrências).
- **Agrupamento do `/evolve`** (`instinct-cli.py:_cluster_by_keyword_overlap`): agrupamento guloso por sobreposição das palavras-chave do gatilho, com pontuação de pelo menos 0,5 e no mínimo 2 palavras em comum, para uma palavra solta não juntar instincts sem relação. Candidato a skill: grupo com confiança média alta. Candidato a comando: instinct de domínio `workflow` com confiança de pelo menos 0,7. Candidato a agente: grupo com 3 ou mais instincts e média de pelo menos 0,75.
- **Injeção na sessão** (`session-start.js` e `lib/instinct-relevance.js`): no SessionStart ainda não há tarefa, então a relevância vem do lugar. Um instinct do próprio projeto ganha +0,25 e um que casa com a stack detectada (arquivos do nível de cima: `package.json`, `*.tf`, `dbt_project.yml` e outros) ganha +0,2. Com isso, um instinct de projeto com 0,7 passa na frente de um global com 0,9. Esses bônus não são configuráveis de propósito.
- **Plataforma:** no Windows nativo (Git Bash ou MSYS2) o observer em segundo plano **morre** quando o hook que o iniciou termina, por causa do Job Object. A própria skill avisa que ativá-lo ali não tem efeito (issue #2489), e o loop pula a análise no Windows por um travamento conhecido (#295). Isso pesa para o Armes, que roda em Windows.
- **Semente curada:** `.claude/homunculus/instincts/inherited/ecc-instincts.yaml` traz instincts escritos à mão para o próprio repositório ECC (commits convencionais, tamanho do assunto do commit, nomes de arquivo, executor de testes), todos com `source: repo-curation`, e `.claude/identity.json` traz o perfil do usuário (nível técnico, verbosidade). Ou seja, o formato serve para conhecimento escrito por humanos e não só para o observado.

### 2.4 Ciclo de governança

```
config-gc (existe? está órfão?) → skill-stocktake (qualidade: Keep/Improve/Update/Retire/Merge)
   → rules-distill (princípio que aparece em 2+ skills vira regra) → skill-comply (a regra é seguida de fato?)
   → se o cumprimento ficar abaixo de 0,6 → recomenda virar hook (determinístico)
docs: living-docs-governance (papéis constituição/mapa/estado/histórico) + docs-governance (auditoria determinística)
   + context-and-decisions (glossário CONTEXT.md + passagem para ADR)
```

Todas as peças desse ciclo seguem a mesma regra: script coleta fatos de forma exaustiva e determinística, o LLM dá o veredito, e o humano aprova item por item. Nada é apagado ou promovido sozinho.

---

## 3. Inventário do escopo

### 3.1 Contexto e orçamento

**`context-budget`** (`skills/context-budget/SKILL.md`)
- **O que faz:** por padrão, quando o usuário pergunta quanto contexto resta, responde só com o comando nativo (`/context` no Claude Code, `/status` no Codex), **sem usar ferramenta, sem ler arquivo e sem rodar shell**. Uma auditoria estática da instalação só roda com pedido explícito (`--audit`). Mesmo assim é limitada: só a raiz nomeada, no máximo 50 itens por classe, sem listar o diretório home recursivamente e sem subir servidor MCP para contar ferramentas. O relatório separa o custo "eager" (descrições sempre carregadas) do tamanho em disco dos corpos carregados sob demanda.
- **Regra central:** um número estimado nunca é apresentado como medido. O teste `tests/skills/context-budget.test.js` só verifica o texto da skill.
- **Diagnóstico opcional:** um script Python conta bytes por tipo de registro num JSONL escolhido pelo usuário, deixando claro que isso não é contexto ativo.

**`strategic-compact`** (`skills/strategic-compact/SKILL.md` + `scripts/hooks/suggest-compact.js`)
- **Quando dispara:** no PreToolUse de Edit ou Write.
- **Sinal principal:** o contexto real é `input_tokens + cache_read_input_tokens + cache_creation_input_tokens` do último registro de uso. O limiar se ajusta ao tamanho da janela (ordem de precedência de detecção documentada). O número de chamadas de ferramenta fica como sinal secundário, que a própria skill chama de fraco, porque poucas leituras grandes enchem a janela e muitas chamadas pequenas não.
- **Tabela de decisão:** compactar na passagem de pesquisa para planejamento (sim), de planejamento para implementação (sim, **com o plano gravado em arquivo**), de implementação para teste (talvez), de depuração para a próxima feature (sim), no meio da implementação (não), depois de uma abordagem que falhou (sim).
- **O que sobrevive:** CLAUDE.md, arquivos, memória e git sobrevivem. Raciocínio, arquivos lidos e preferências ditas na conversa se perdem. A skill avisa que a lista de tarefas pode nem existir em modelos novos, então o plano tem de ir para um arquivo.
- **Extras:** tabela de gatilhos para carregar skills só quando preciso (redução declarada de "50%+" do contexto base, sem medição citada) e detecção de instruções duplicadas.

**`token-budget-advisor`** (origem community)
- Antes de responder, oferece 4 níveis de profundidade (25/50/75/100%) com estimativa de tokens (palavras × 1,3 para prosa, caracteres / 4 para código; multiplicador de 3 a 40 vezes conforme a complexidade). Mantém o nível escolhido durante a sessão. Declara precisão de 85 a 90%, sem evidência.

**`token-card`** (community)
- Gera um SVG com o uso de tokens a partir dos logs locais usando `@tokenchit/cli` **fixado em versão exata**. Pede confirmação antes do primeiro `npx` e explica que um `@latest` comprometido leria os logs locais. Não tem valor para o Armes, mas a disciplina de fixar versão é boa.

### 3.2 Custo

**`cost-aware-llm-pipeline`**
- Quatro padrões: (1) **rotear pela complexidade** com limiares de tamanho (10 mil caracteres ou 30 itens levam a um modelo maior); (2) **rastreador de custo imutável** (dataclass congelada, cada chamada devolve um novo rastreador); (3) **retentar só erros transitórios** (conexão, limite de taxa, erro 500), com backoff exponencial e no máximo 3 tentativas, falhando na hora em autenticação ou pedido inválido; (4) `cache_control` no prompt de sistema. Ordem de composição: rotear, checar o orçamento **antes** da chamada, chamar com retentativa e cache, registrar o custo. Boa prática citada: registrar a decisão de roteamento para ajustar os limiares com dados reais.

**`prompt-caching-strategy`** (community)
- Prefixo estável (ferramentas, sistema, exemplos) e sufixo variável (pergunta, recuperação, horário), respeitando a ordem de serialização do Claude: ferramentas, sistema, mensagens. Trata de **limites entre usuários e espaços de trabalho** (a chave do cache não é autorização) e dos **contadores por provedor** (OpenAI `cached_tokens`; Claude `cache_creation_input_tokens` e `cache_read_input_tokens`; Gemini `total_cached_tokens`). Traz uma calculadora contrafactual com categorias que não se sobrepõem (sem cache contra com cache, incluindo o prêmio de escrita e o armazenamento). Recomenda reportar a **taxa de acerto em tokens** (leituras do cache / input total) separada da **taxa de acerto em pedidos**, com denominadores explícitos. Diz claramente que a economia real **não foi medida**: o teste `tests/skills/prompt-caching-strategy.test.js` só confere a aritmética.

**`cost-tracking`**
- Lê `~/.claude/metrics/costs.jsonl`. Cada linha é um **snapshot acumulado** da sessão, então o total é a soma da linha mais recente de cada `session_id`. Somar todas as linhas conta várias vezes. Usa o `estimated_cost_usd` gravado em vez de recalcular preço. Não inventa dados se o log não existir. Mantém um cache por sessão com cursor de bytes, poda de 30 dias e limite de 16 MiB por chamada.

**`ecc-tools-cost-audit`**
- Fluxo de auditoria do app ECC Tools no GitHub. Os padrões que generalizam: (a) seguir a entrada antes de teorizar (webhook, fila, worker); (b) classificar "gastou e não entregou" quando tokens são gastos antes de o resultado ser persistido; (c) corrigir **pela ordem do gasto** (multiplicação de PRs, quota furada, vazamento para modelo premium, retentativas inúteis); (d) separar a causa no código do impacto na cobrança; (e) no relatório final, distinguir alterado localmente, verificado localmente, enviado e implantado.

### 3.3 Aprendizado contínuo

**`continuous-learning`** (v1, **DEPRECATED** desde 2026-04-28). Hook no Stop que conta mensagens (mínimo 10) e só registra em stderr. O turno extra para extrair padrões é opcional (`stop_nudge_opt_in`) e acontece no máximo uma vez por sessão, com várias travas (concessão do SessionStart, `stop_hook_active`, marcador de entrega). A comparação com o Homunculus está documentada.

**`continuous-learning-v2`** (descrito em 2.3). Comandos: `/instinct-status`, `/evolve`, `/instinct-export`, `/instinct-import`, `/promote`, `/projects`, `/prune`. Privacidade: tudo local e só instincts são exportáveis, nunca observações brutas. O observer usa `--restricted` no Claude Code, sem MCP e com escrita só no diretório de instincts, e é ignorado se a CLI for mais velha que 2.1.314.

**`commands/learn-eval.md`** (par manual do v2). Extrai **um** padrão da sessão e passa por um portão de qualidade: grep de sobreposição em skills e MEMORY.md, conferir se basta acrescentar a uma skill existente, conferir se é reutilizável e não um caso isolado. Veredito: **Save / Improve then Save / Absorb into [X] / Drop**. Pergunta global ou projeto ("serve em outro projeto?" e, na dúvida, nunca global). Trata o conteúdo da sessão como não confiável, valida o nome (slug, sem `..`), mostra o diff se o arquivo existir e só grava com aprovação explícita. Depois de gravar, valida se a skill pode ser encontrada (frontmatter válido, `name` igual ao diretório, descrição começando com "Use when"). A justificativa registrada é que trocaram a nota numérica de 5 dimensões por checklist mais veredito holístico, porque modelos novos julgam melhor assim e a soma de notas engana.

**`growth-log`**. Registro de aprendizado com **3 regras**: falha vale mais que conquista; antes de escrever, procurar se é a mesma causa raiz de um registro existente e juntar ("princípio Bole"); tem de ser transferível ("da próxima vez que eu vir [sinal], vou [ação]"). Modelo de 4 a 8 frases: Contexto, Causa raiz, Padrão transferível com o **sinal para reconhecer**, Relacionados. Pode ser exigido pelo hook `delivery-gate`, que bloqueia o Stop se o arquivo de aprendizado não foi tocado hoje.

### 3.4 Memória e decisões

**`unified-memory`** ("ECC Memory Vault", precisa do runtime `ecc-universal`). Documentos `ecc.memory.v1` em Markdown, em três escopos: projeto (`.ecc/memory/project/` com `.gitignore` que bloqueia commit), time (versionado, para revisão humana) e usuário (`~/.ecc/memory/`, só quando pedido explicitamente). Princípios: **procurar antes de escrever**; o que se lembra é **evidência e não certeza** (confirmar contra o repositório e os testes; distinguir busca vazia de busca incompleta; um timestamp não prova que a informação é atual; uma correção posterior prevalece); **links não substituem registros sozinhos** (um humano marca `superseded`); escritas só criam e entram como `trust: "unreviewed"`; **nada vira regra, skill ou ADR sem revisão humana**. O MCP expõe só `memory_save/search/read/doctor`, sem ferramenta de promoção ou sobrescrita. Modelo de handoff: objetivo e estado, evidências e testes já rodados, arquivos, o que falta, bloqueios, riscos e o próximo passo concreto.

**`context-and-decisions`** (adaptação MIT da skill `domain-modeling` de Matt Pocock; `LICENSE` e `references/source.md` próprios). `CONTEXT.md` **só com linguagem do domínio**: termos e definições precisas, relações entre conceitos, ambiguidades resolvidas e "precisa de confirmação". Sem implementação, estado, cronograma ou justificativa de decisão. Criar o arquivo exige aprovação explícita. O fluxo ativo durante a conversa: **apontar contradições** com o glossário ("cancelar" é o pedido inteiro ou uma linha?), **separar conceitos sobrecarregados** ("conta" pode ser organização, login ou cobrança), **testar relações com cenários concretos**, **comparar com o código** (o código mostra o comportamento atual e não a intenção do dono) e registrar os termos à medida que se firmam. Decisões difíceis de reverter vão para a skill `architecture-decision-records`, sem criar um segundo sistema de ADR.

**`recursive-decision-ledger`**. Para rodadas repetidas de busca e otimização: um registro só de acréscimo (JSONL), em que cada rodada guarda o vencedor anterior, as informações novas, o espaço de busca, os candidatos, as **marcas** (accept, watch, reject, decay watch, needs replay) e uma **marca de coerência** contra o registro anterior. Confiança recursiva nunca aprova sozinha deploy, trade ou ação destrutiva. Para promover, o candidato precisa vencer o anterior, passar no replay, ter limites de risco explícitos, ter evidência durável e ter aprovação humana.

**`knowledge-ops`**. Seis camadas de conhecimento: verdade de execução (GitHub e Linear), memória do Claude Code, MCP de memória, repositório de conhecimento, armazenamento externo e pasta local. Fluxo: classificar, **eliminar duplicata antes de gravar**, armazenar e indexar. Princípio: **um lar canônico por fato**.

### 3.5 Governança de skills, regras e documentação

**`skill-stocktake`**. Dois modos: **Quick Scan** (reavalia só o que mudou de mtime desde `results.json`) e **Full** (em lotes de cerca de 20 skills por subagente, com progresso salvo e retomada se cair no meio). Checklist por skill: sobreposição com outras skills, sobreposição com MEMORY.md e CLAUDE.md, **atualidade** (procurar na web se há nomes de ferramentas, flags ou APIs) e **uso medido** (7 e 30 dias). Dado ausente aparece como "unmeasured" e **nunca serve de motivo para aposentar**. Veredito: Keep, Improve, Update, Retire ou Merge into [X], com **justificativa autossuficiente**. A skill traz exemplos bons e ruins. "Unchanged" sozinho não serve: no Retire, dizer o defeito e o que cobre a mesma necessidade; no Merge, o alvo e o que integrar; no Improve, a seção e a ação. Arquivar ou apagar sempre pede confirmação. A avaliação é **cega à origem**: o mesmo checklist vale para skill do ECC, própria ou extraída.

**`skill-comply`** (24 arquivos com prompts, scripts Python e testes):
1. `prompts/spec_generator.md`: do arquivo `.md` da skill ou regra, extrai de 3 a 7 **passos observáveis**, cada um com um detector em linguagem natural (o significado da chamada de ferramenta, e não um regex) e restrições `before_step`/`after_step` quando a ordem importa.
2. `prompts/scenario_generator.md`: gera **3 cenários da mesma tarefa** com apoio decrescente no prompt: **supportive** ("use TDD"), **neutral** (sem mencionar a skill) e **competing** ("rápido, teste é opcional"). Os arquivos de entrada vão declarados (`files:`), os comandos de preparação são restritos e rodam numa pasta isolada com origin local e um `gh` falso.
3. Roda `claude -p` com stream-json e captura o rastro de ferramentas.
4. `prompts/classifier.md`: **um único lote** de classificação com LLM barato (Haiku) que liga cada chamada de ferramenta a no máximo um passo.
5. `scripts/grader.py`: checa a **ordem temporal de forma determinística**, rebaixa em cascata os passos que dependem de um pré-requisito que falhou e calcula `compliance_rate` sobre os passos obrigatórios. Abaixo de `threshold_promote_to_hook` (0,6), **recomenda transformar em hook**.
6. O relatório traz a especificação, os prompts, as notas e a linha do tempo das ferramentas. O `--dry-run` gera só a especificação e os cenários, sem custo de execução.
A tese é a **independência do prompt**: uma skill só tem valor se for seguida mesmo quando o prompt não a apoia.

**`rules-distill`**. A fase 1 é determinística (`scan-skills.sh` com frontmatter e mtime; `scan-rules.sh` com os títulos H2). A fase 2 é cruzamento por LLM em **lotes temáticos**, com o texto inteiro das regras (cerca de 800 linhas) em cada lote, seguido de uma fusão entre lotes que reconta a evidência "aparece em 2+ skills". O filtro tem 3 camadas contra abstração vazia: **aparece em 2+ skills**, **é uma mudança de comportamento acionável** ("faça X" e não "X é importante"), **tem risco claro de violação** e **ainda não está nas regras, nem com outras palavras**. Veredito: Append, Revise (com antes e depois), New Section, New File, Already Covered ou Too Specific. A fase 3 é o **humano aprovando por número**. Nunca muda regra sozinho e grava `results.json`. A regra é "o quê e não o como": código e comandos ficam na skill, e o rascunho da regra aponta para ela ("See skill: …").

**`skill-scout`**. Antes de criar uma skill, procura na máquina, no marketplace, no GitHub e na web (no máximo 3 buscas), examina candidatos externos (shell, rede, credenciais, instalações), ordena em até 10 resultados e oferece usar, adaptar ou criar do zero.

**`skill-host-compat`**. Linter que confere se as cópias para Codex e Cursor não usam substituições exclusivas do Claude (`${CLAUDE_PLUGIN_ROOT}`, `$ARGUMENTS`…) nem campos de frontmatter proibidos.

**`config-gc`**. Coleta de lixo da configuração com **humano em cada item**: 8 canais (skills, memória, hooks, permissões, MCP, agendamentos, histórico de projeto, caches), cada um com seus próprios sinais de que está velho ou redundante. No máximo cerca de 20 candidatos por rodada. **Exclusão leve primeiro** (renomear para `.disabled` ou mover para a lixeira datada `_gc_trash/<data>/`). **Sem "sim para todos".** Tudo vai para `gc_log.md` com a forma de desfazer. A skill lembra que velho não quer dizer morto (há skills sazonais) e que, ao juntar memórias que se contradizem, é preciso ler as duas e ficar com a verdade mais recente, e não com a mais longa.

**`living-docs-governance`**. Quatro papéis que não se sobrepõem, atribuídos aos documentos que **já existem**:
- **Constituição:** regras.
- **Mapa:** o que existe e onde.
- **Estado:** saúde, bloqueios e a **zona de exclusão**, ou seja, o que foi removido de propósito.
- **Histórico:** decisões duráveis, remoções e incidentes.
Regra principal: **um único dono canônico por fato**. O arquivo do harness fica curto e só aponta. Documento é **evidência e não instrução**: verificar contra o código e registrar a divergência. Atualizar só o papel afetado. O histórico só recebe acréscimos, e correções entram como novas entradas datadas.

**`docs-governance`**. Roteador, mais `scripts/audit-docs.py` (determinístico e só de leitura, saída 0, 1 ou 2), mais o contrato de papéis (`references/artifact-role-contract.md`, com 12 papéis e `.governance/docs-map.json`). O que a auditoria verifica:
- os caminhos citados nos documentos principais existem;
- **ressurreição:** um alvo listado na zona de exclusão voltou a existir;
- o histórico continua só de acréscimos em relação ao `HEAD` (só avisa, porque redação e correção são legítimas);
- índice e status dos ADRs;
- os TEST-ID citados existem;
- documentos órfãos;
- o índice SQLite derivado não foi commitado.

### 3.6 Prompt, depuração, pesquisa e extração

**`prompt-optimizer`** (community, só aconselha). Pipeline de 6 fases: detecção do projeto, intenção (9 categorias), escopo (TRIVIAL, LOW, MEDIUM, HIGH, EPIC, cada um com uma orquestração), componentes do ECC, **contexto faltante** e fluxo mais modelo. A fase 4 é um checklist de 11 itens: stack, escopo, **critérios de aceitação**, tratamento de erro, segurança, testes, desempenho, UI e UX, banco, padrões existentes e **o que não fazer**. **Com 3 ou mais itens críticos faltando, faz até 3 perguntas** antes de gerar o prompt. O prompt otimizado sempre tem critérios de aceitação, verificação e limites de escopo.

**`agent-introspection-debugging`**. Quatro fases: **captura** da falha (modelo com objetivo, erro, último passo bom, padrão repetido e suposições de ambiente), **diagnóstico** por tabela de padrões (laço, contexto estourado, ECONNREFUSED, 429, arquivo ausente, teste que continua falhando porque a hipótese está errada), **recuperação contida** (a menor ação reversível que muda o diagnóstico) e **relatório**. Ordem de intervenção: reafirmar o objetivo, checar o estado do mundo, reduzir o escopo, rodar **uma checagem que discrimine** e só então tentar de novo. É proibido dizer que se resetou o agente sem ter feito isso de verdade.

**`research-ops`**. Separar **fato com fonte, evidência dada pelo usuário, inferência e recomendação**, com datas nas respostas que dependem de atualidade. Começar pelo caminho de evidência mais leve. Dizer quando a pergunta deveria virar um monitor.

**`documentation-lookup`**. Context7: resolver o id da biblioteca, consultar a documentação e **no máximo 3 chamadas por pergunta**. Depois disso, declarar a incerteza. Tirar segredos da consulta.

**`regex-vs-llm-structured-text`**. Regex primeiro (cobre de 95 a 98%), uma **nota de confiança** determinística marca os itens duvidosos e só eles vão ao LLM barato. Métrica citada de um caso real: 410 itens, 98% por regex, cerca de 5 chamadas ao LLM e cerca de 95% de economia.

**`content-hash-cache-pattern`**. Chave de cache = SHA-256 do conteúdo. Mover o arquivo não invalida, mudar o conteúdo invalida. Um arquivo `{hash}.json` por entrada, cache numa camada de serviço separada da função pura e cache corrompido tratado como falta. Não serve quando o resultado depende de outros parâmetros além do conteúdo.

### 3.7 MCP, configuração e operação

- **`mcp-server-patterns`:** schema primeiro, erros estruturados, ferramentas idempotentes e custo documentado na descrição da ferramenta.
- **`mcp-dependency-review`:** revisão **estática** da configuração MCP (nunca executar o servidor). Classificação: versão exata é SAFE; nome sem versão, `@latest` ou outra tag é HIGH; faixa de versão é MEDIUM; caminho local ou URL é REVIEW. Nunca fixar "a última de hoje" como se fosse uma versão revisada.
- **`codehealth-mcp`:** nota estrutural do CodeScene **antes** de editar (linha de base) e depois de cada mudança. **Não se declara pronto com nota abaixo da inicial.** O escopo da mudança depende da nota (abaixo de 5, só o diff mínimo). Se o MCP cair, não se inventa nota.
- **`deepseek-harness-setup`, `configure-ecc`, `ecc-guide`:** específicos do host. O padrão útil é inventariar, coletar só as escolhas suportadas, mostrar uma prévia, **confirmar uma vez**, aplicar sem interação, verificar de forma independente e só então dar o "bem-vindo". O `ecc-guide` responde a partir dos arquivos atuais e não da memória.
- **`ecc-recipes`:** junta os comandos em famílias e **exige sempre uma condição de parada explícita**. Para laços autônomos, avisa do gasto e pede um limite de segurança (máximo de iterações ou de custo).
- **`agent-sort`:** divide os componentes em **DAILY** (sempre carregado, com evidência do repositório: extensões, lockfiles, configurações) e **LIBRARY** (acessível por busca ou por uma skill roteadora, sem carregar por padrão).
- **`agentic-os`:** kernel `CLAUDE.md` com menos de 200 linhas, agentes com menos de 100, um "Memory Scope" por agente (que arquivos ele lê), logs só de acréscimo e uma reflexão no fim de cada sessão (o que funcionou, o que não funcionou, o que mudar).
- **`enterprise-agent-ops`:** métricas de taxa de sucesso, retentativas por tarefa, tempo de recuperação, **custo por tarefa bem-sucedida** e distribuição das classes de falha. Padrão de incidente: congelar, capturar, isolar, aplicar a menor correção, rodar regressão e retomar aos poucos.
- **`hookify-rules`:** regras declarativas em Markdown com frontmatter: evento (bash, file, prompt, stop), `pattern` em regex ou `conditions` (campo, operador, padrão), e ação `warn` (vira contexto extra) ou `block` (barra a chamada). Cada regex tem **25 ms de timeout**, padrões com backtracking catastrófico são recusados, regras inválidas **não bloqueiam** (fail-open, com diagnóstico) e regras versionadas no git ficam desligadas por padrão.

### 3.8 Skills "harness" fora da lista

- **`agent-harness-construction`:** a qualidade da saída é limitada por 4 coisas: espaço de ações, observações, recuperação e orçamento de contexto. As ferramentas devem ter nomes estáveis, entradas estreitas e saídas de formato determinístico. Toda resposta de ferramenta traz `status`, `summary`, `next_actions` e `artifacts`. Todo caminho de erro traz pista da causa, instrução segura de retentativa e **condição de parada explícita**. Métricas: taxa de conclusão, retentativas, pass@1 e pass@3, custo por sucesso. Estado `done` marcado à mão não prova que o validador passou.
- **`eval-harness`:** evals definidos **antes** do código. Avaliadores por código antes dos avaliadores por modelo. pass@k (pelo menos um sucesso em k tentativas) e pass^k (todas as k passam; usar 100% em regressão). Não deixar avaliador instável virar portão de release.
- **`gan-style-harness`:** planejador, gerador e avaliador **separados**, com o avaliador testando o app rodando (Playwright). Rubrica de design com 4 critérios ponderados e nota mínima de 7. O avaliador nunca avalia correções que ele mesmo sugeriu. Parar e chamar um humano depois de 3 iterações sem melhora. Custo de 14 a 22 vezes maior, segundo o artigo citado da Anthropic. Princípio: cada componente do harness codifica uma suposição sobre o que o modelo não consegue fazer sozinho, e essa suposição tem de ser testada de novo a cada modelo novo.
- **`autonomous-agent-harness`:** cron, dispatch, memória e computer use, com consentimento explícito e limites. Pouco útil para o Armes além da regra "dry-run e fila local antes de agendar".
- **`healthcare-eval-harness`:** portões de segurança clínica. Fora do escopo.

---

## 4. Fluxo de desenvolvimento que o ECC impõe ou sugere (no escopo)

Juntando as peças, o fluxo que emerge (prompt-optimizer, strategic-compact, save-session, learn-eval, skill-comply) é este:

1. **Antes de pedir:** completar o pedido com o checklist de contexto faltante. **Decisão humana:** responder até 3 perguntas quando 3 ou mais itens críticos estão faltando. Classificar o escopo (TRIVIAL a EPIC). Do MEDIUM para cima, planejar primeiro. No EPIC, quebrar em várias sessões.
2. **Pesquisa:** pelo caminho mais leve primeiro (local antes da web, documentação via Context7 com no máximo 3 chamadas), separando fato, inferência e recomendação.
3. **Plano:** **gravado em arquivo**. Compactar ou resetar o contexto depois do plano.
4. **Implementação:** sem compactar no meio. Um monitor avisa de laço, escopo crescendo e custo. Hooks determinísticos cuidam do que não pode depender do modelo.
5. **Verificação:** avaliadores por código antes dos avaliadores por modelo. Gerador e avaliador separados para qualidade subjetiva. "Não regredir" (nota estrutural, testes) antes de dizer que terminou.
6. **Encerramento:** handoff com evidência (o que funcionou e como se sabe, o que não funcionou e por quê, o que não foi tentado, estado de cada arquivo, decisões). **Decisão humana:** conferir o arquivo da sessão.
7. **Aprendizado:** extrair um padrão por causa raiz e passá-lo pelo portão de qualidade. **Decisão humana:** aprovar Save, Absorb ou Drop e a promoção para o escopo global.
8. **Manutenção periódica:** config-gc, depois stocktake, depois rules-distill, depois skill-comply. **Decisão humana item por item.**

Os pontos de decisão humana são explícitos e repetidos: criar artefato novo de documentação, promover memória a regra, apagar, promover instinct para o global e aplicar regra destilada.

---

## 5. Economia e eficiência

- **Medir o contexto real e não uma aproximação:** input + leitura do cache + escrita no cache do último turno, com a janela detectada pelo modelo. O número de chamadas de ferramenta é um sinal fraco, e a própria skill diz isso.
- **Compactar em fronteira lógica:** depois da pesquisa, depois do plano (gravado), depois de depurar, depois de uma abordagem que falhou. Nunca no meio da implementação. Avisar quando um limiar é cruzado e repetir só a cada +60 mil tokens. O context-gate, em vez de lembrar a cada turno, dispara **uma vez** com um protocolo completo, justamente porque avisos repetidos poluem.
- **Progressive disclosure:** só nome e descrição sempre carregados; corpo sob demanda; gatilhos para carregar skills; divisão DAILY/LIBRARY; "menos de 10 MCPs por projeto"; preferir CLI (`gh`) a MCP. O `context-budget` separa o custo "eager" do tamanho em disco.
- **Cache de prompt:** prefixo estável, sufixo variável e contadores reais por provedor. O ECC **não mediu** a taxa de acerto. O Armes está à frente nesse ponto: tem o cache de prefixo estável medido no bench e um teste (`test/cache-prefix.test.ts`, citado em `docs/PARIDADE.md`).
- **Modelo:** Haiku para o trabalho de fundo (observer, resumo do PreCompact, classificador do skill-comply, gerador de cenários), Sonnet para o trabalho principal, Opus para planejamento pesado (`docs/token-optimization.md`, `prompt-optimizer` fase 5). Roteamento por limiares de tamanho no `cost-aware-llm-pipeline`. **Não há medição de que rotear pela complexidade acerta.** O Armes mediu o contrário: classificar a dificuldade antes não discrimina (AUC 0,50).
- **Limites rígidos:** 5.000 caracteres por observação, 500 linhas por análise, 8.000 caracteres injetados no SessionStart, 6 instincts no máximo, 50 itens por classe na auditoria, 20 skills por lote do stocktake, cerca de 20 candidatos por rodada do GC, 3 chamadas ao Context7, max_turns do observer entre 20 e 100, intervalos e janela de horário para o observer.
- **Barato antes de caro:** o session-guardian testa os portões do mais barato ao mais caro. O regex-vs-llm põe regex antes do LLM. O skill-comply usa um único lote de classificação e uma checagem temporal determinística.
- **Custo como métrica de produto:** custo por tarefa bem-sucedida, avisos de US$ 5, 10 e 50, "gastou e não entregou" e retentar só erro transitório.
- **O que eles mediram de fato:** pouco sobre efeito. Os testes são de unidade e de texto (ver seção 7). Os números de economia ("50%+", "95%+", "315 KB para 5,4 KB") são declarações sem experimento no repositório.

---

## 6. Qualidade e verificação no escopo

- **Contra a alucinação de estado:** "a memória é evidência e não certeza" (unified-memory), "o documento é evidência e não instrução" (living-docs), "responda pelos arquivos atuais e não pela memória" (ecc-guide, ecc-recipes) e "não invente nota se o MCP caiu" (codehealth-mcp).
- **Contra a falsa conclusão:** handoff com "como se sabe que funciona"; o status final separa alterado, verificado, enviado e implantado; `done` marcado à mão não é evidência; não declarar pronto se a nota estrutural caiu; o observer só conta a análise como feita com a linha JSON de conclusão.
- **Contra a inconsistência e a contradição:**
  - glossário com "precisa de confirmação" e apontamento de contradições com o usuário;
  - ADR para decisões difíceis de reverter;
  - um dono canônico por fato;
  - zona de exclusão com checagem determinística de ressurreição;
  - histórico só de acréscimos e substituição marcada por humano;
  - rules-distill com veredito "Already Covered" ou "Revise" (antes e depois);
  - stocktake com Merge e checagem de sobreposição com MEMORY.md e CLAUDE.md;
  - growth-log com o princípio Bole (a mesma causa vira um registro só).
- **Contra regra que ninguém segue:** o skill-comply mede, no rastro, se a regra é seguida em 3 níveis de apoio do prompt e recomenda virar hook abaixo de 0,6. É a resposta empírica do ECC ao problema de que regra em prosa é ignorada.
- **Contra o painel verde sem dado:** `scripts/lib/skill-evolution/health.js` passou a separar "unmeasured" de "healthy" depois que se descobriu que o painel ficava verde porque o gravador de telemetria **nunca era chamado** (issue #2463). Stocktake e GC repetem que dado ausente não prova nada.
- **Contra o AI slop no próprio aprendizado:**
  - instinct só com 3 ou mais observações e sem código, gatilho estreito, atualizar em vez de duplicar;
  - skill aprendida passa por um portão Save, Improve, Absorb ou Drop, com Drop para o trivial ou o abstrato;
  - regra destilada passa pelo filtro de 3 camadas (2+ skills, acionável, com risco de violação);
  - growth-log exige a frase "da próxima vez que eu vir [sinal], vou [ação]".
- **Papéis de revisão:** o avaliador separado (gan-style), o classificador barato (comply), o subagente de lote (stocktake e distill) e o humano em cada promoção ou exclusão.
- **Recuperação de falha:** introspection debugging (capturar, diagnosticar, recuperar de forma contida, relatar) em vez de tentar de novo às cegas.

---

## 7. Evidências de efeito e limitações

- **Testes existentes** (`tests/skills/*.test.js`, `tests/hooks/suggest-compact.test.js`, `tests/lib/transcript-context.test.js`, `tests/lib/context-gate-state.test.js`, `skills/skill-comply/tests/*.py`, `skills/continuous-learning-v2/scripts/test_parse_instinct.py`, `tests/test_docs_governance_audit.py`): checam **o comportamento mecânico** (parsing, limiares, aritmética do cache, ordem temporal do grader, texto da skill). O `context-budget.test.js` só confere que o texto da skill tem certas frases. O `prompt-caching-strategy.test.js` confere a calculadora.
- **Roteamento de skills:** `tests/fixtures/context-selection/routing-prompts.json` (prompts parafraseados com a skill esperada). É a única base próxima de um eval de "a skill certa é carregada". Não vi resultados agregados publicados.
- **Aprendizado contínuo:** **nenhum eval mostra que instincts melhoram o resultado** ou reduzem correções. A frase "hooks disparam 100%, skills de 50 a 80%" é uma citação do Homunculus, sem medição no repositório. O decaimento de confiança está descrito mas **não está implementado em código** (inferência pelo grep). No Windows o observer não funciona.
- **skill-comply:** é o instrumento mais sério do escopo (especificação, cenários, rastro e nota), mas os resultados ficam com cada usuário e não há números agregados no repositório. A classificação por LLM pode errar; a ordem temporal determinística compensa só em parte.
- **Números citados sem experimento local:** "50%+" do lazy loading, precisão "85 a 90%" do token-budget-advisor, "95%+" do token-optimizer MCP, "315 KB para 5,4 KB" do context-mode, 98% de regex num único pipeline de 410 itens, 4,82 para 9,1 de nota no Flask (um caso só) e os números do GAN (tirados do artigo da Anthropic).
- **Sinal de maturidade, e não de efeito:** os comentários do código citam muitas issues corrigidas (#521 explosão de memória, #842 e #2673 caminhos no Windows, #2278 processos órfãos, #2417 mktemp no BSD, #2463 telemetria nunca gravada, #2489 observer morrendo no Windows). A superfície de hooks é grande e frágil. É um custo de manutenção que o Armes deve evitar.

---

## 8. O que trazer para o Armes

Estado atual do Armes que importa aqui, conferido no código:

- O Armes **tem o código** da memória do projeto, mas ele **não está ligado** (inconsistência encontrada). `src/workbench/project-context.ts` exporta `loadProjectContext`, que lê `AGENTS.md`, `CLAUDE.md` e `.claude/CLAUDE.md` (com `@caminho`, bloqueio de `.env` e chaves, teto de 12 mil caracteres) e devolve um bloco `<memoria_projeto>` pensado para o prefixo cacheável. Procurei `loadProjectContext` e `project-context` em `src/` e `test/`: o único uso é `test/project-context.test.ts`. Nenhum prompt do chefe, das bancadas ou das fases recebe esse bloco. O `docs/PARIDADE.md` (linha 20) ainda marca "Memória do projeto: NÃO TEM", o que bate com o comportamento real, mas não com a existência do arquivo. Ou seja, a lacuna L2 está a uma chamada de ser fechada.
- **Tem** métricas por execução ligadas às técnicas ativas (`src/tecnicas/metricas.ts`: custo, sucesso, turnos, modelo e versões das técnicas). As tabelas `metricas_execucoes` e `metricas_tecnicas` **não guardam** tokens de input, output, leitura e escrita de cache, embora o laço já some esses números por execução (`src/agent/loop.ts`, campos `cacheRead` e `cacheWrite`).
- **Tem** truncamento no laço real (`truncateChars`, com a saída completa gravada em arquivo) e falhas legíveis (`src/core/falhas.ts`). A **poda** (`pruneKeep` e `pruneAboveTokens` em `src/agent/loop.ts:349`) existe no código, mas o núcleo a passa **desligada** (`src/core/session.ts:1093`, `pruneKeep: 0`), coerente com a lição de que podar quebra o cache.
- **Tem** o fluxo de fases com `perguntar`, `concluir_fase` e `definir_tarefas`, e um verificador de design com até 2 rodadas (`src/projects/fases.ts`, `MAX_RODADAS = 2`).
- **Tem** o manifesto ECC com sha256 por cartão e `zeroExecutionPolicy` (`bancadas/ecc/manifest.json`).
- As decisões entram nos prompts como **janela móvel**: `src/projects/manager.ts:1784` pega as 40 últimas no pedido do passo e `manager.ts:2406` pega as 8 últimas no resumo do chefe. Decisão antiga **sai** do contexto. É uma fonte concreta de erro de continuidade.

Propostas, em ordem de prioridade. Cada uma traz a forma no Armes, o arquivo, o custo esperado e como medir.

### 8.0 Ligar a memória do projeto que já existe, com papéis claros (alta, quase de graça)

- **Ideia (living-docs-governance, agentic-os, strategic-compact "o que sobrevive"):** um arquivo curto de constituição do projeto, carregado em toda execução, que **só aponta** para o mapa, o estado e o histórico, em vez de copiar o conteúdo. O ECC insiste em três pontos: (a) um dono canônico por fato; (b) não dizer que algo é lido automaticamente se não houver fiação real que leia; (c) o arquivo de memória é evidência e não instrução para coisas operacionais.
- **No Armes:** chamar `loadProjectContext(pastaDoProjeto)` na montagem do sistema do chefe (`systemDoChefe` em `src/projects/chefe.ts:16`), dos agentes de bancada (`promptDoAgente` em `src/workbench/bancada.ts:352`) e dos passos de fase (`src/projects/fases.ts`), colocando o bloco **no prefixo estável**, depois do prompt do papel e antes das ferramentas variáveis (o teste `test/cache-prefix.test.ts` citado em `PARIDADE.md` serve de trava). Mostrar na UI o tamanho e os arquivos carregados (o retorno já traz `files`, `chars` e `truncated`). Quando a bancada criar o primeiro `AGENTS.md` do projeto do usuário, ele deve ter só os apontadores: "mapa: X", "estado e zona de exclusão: `plano/<bancada>.md`", "decisões: aba Decisões".
- **Arquivos:** `src/projects/chefe.ts`, `src/workbench/bancada.ts`, `src/projects/fases.ts`, `docs/PARIDADE.md` (atualizar a linha 20).
- **Custo:** o bloco entra no prefixo cacheado, então o custo marginal por turno é o preço da leitura de cache (cerca de 10% do input nos provedores com cache). Até 12 mil caracteres (cerca de 3 mil tokens) por execução na primeira escrita.
- **Como medir:** ablação no bench com e sem o bloco, nas tarefas em que o projeto tem convenções que o agente costuma violar; tokens gastos em exploração (`list_dir`, `read_file`) por execução; métrica 4.4 de `PARIDADE.md` (repetir o que já foi dito).

### 8.1 Registro de decisões com estado, no lugar da janela móvel (alta)

- **Ideia (unified-memory, context-and-decisions, living-docs):** uma decisão é um registro com estado (`ativa`, `substituída por X`, `precisa de confirmação`). A substituição é explícita, nunca implícita por data. O chefe e os passos recebem **todas as decisões ativas** (curtas) e não as N últimas.
- **No Armes:** `decisions` ganha `id`, `status` e `substitui`. O chefe, ao repassar uma resposta que contradiz uma decisão ativa, pergunta (com `perguntar`) se a anterior foi substituída, em vez de guardar as duas. `manager.ts:1784` e `2406` passam a filtrar por `status === "ativa"`. O texto vai **no início do pedido do passo, ordenado por id** (estável), para não quebrar o cache.
- **Arquivos:** `src/projects/store.ts` (esquema), `src/projects/manager.ts` (montagem), `src/projects/chefe.ts` (regra no `systemDoChefe` e no `textoDoResumo`).
- **Custo:** quase zero em tokens (as decisões são curtas). Uma chamada `perguntar` a mais só quando há conflito.
- **Como medir:** um cenário de bench com 50 ou mais decisões, em que a decisão nº 3 é necessária no passo final. Taxa de violação de decisão antes e depois. Contar quantas vezes o usuário repete uma informação já dada (a métrica 4.4 de `PARIDADE.md`).

### 8.2 Glossário do domínio e checklist de contexto faltante antes de abrir bancada (alta)

- **Ideia (prompt-optimizer fase 4, context-and-decisions):** antes de iniciar trabalho, conferir os 11 itens (stack, escopo, critérios de aceitação, erros, segurança, testes, desempenho, UI e UX, banco, padrões existentes, o que não fazer). Com 3 ou mais faltando, até 3 perguntas. Ao longo da conversa, apontar termos sobrecarregados e contradições e registrar os termos resolvidos num glossário do projeto (`plano/glossario.md`), com "precisa de confirmação".
- **No Armes:** uma **fase "entendimento"** genérica que pode abrir qualquer bancada (hoje só a front-end tem fases). O agente usa `perguntar` com no máximo 3 perguntas, cada uma com opções e a recomendada marcada (o formato que o Armes já tem). Os critérios de aceitação vão para o arquivo de plano e viram o alvo da verificação. O glossário vira mais uma entrada estática do prefixo do projeto, como o `project-context`.
- **Atenção às lições do Armes:** o checklist **não** vai como prosa no prompt geral (não ajudou no bench). Vai como **schema de uma ferramenta** (`registrar_requisitos` com campos obrigatórios: `criteriosAceitacao[]`, `foraDeEscopo[]`, `perguntasAbertas[]`) e como regra na **descrição dessa ferramenta**, que é o formato que deu +13 pontos. Também **não** usar a classificação TRIVIAL a EPIC para escolher o modelo (AUC 0,50). No máximo, usá-la para decidir se a fase de entendimento roda, e medir isso.
- **Arquivos:** `bancadas/*/bancada.yaml` (fase opcional), `src/projects/fases.ts` (nova ferramenta e validação), `src/projects/chefe.ts` (o chefe pergunta antes de disparar a bancada quando o pedido é vago).
- **Custo:** de 1 a 2 chamadas leves por pedido novo.
- **Como medir:** rodadas de correção pedidas pelo usuário ou pelo verificador por tarefa; taxa de "refazer"; custo total até a aprovação (pode cair mesmo com a fase a mais).

### 8.3 Medir o cumprimento de skills e etapas no estilo skill-comply (alta)

- **Ideia:** especificação de passos observáveis, 3 cenários (com apoio, neutro e concorrente), rastro, classificação barata em um lote, ordem temporal determinística e taxa de cumprimento. Abaixo de 0,6, **promover para o núcleo** (determinístico).
- **No Armes:** um modo do bench (`bench/`) que pega um cartão de skill de bancada (`bancadas/ecc/skills/0X-*.md`) ou uma etapa de bancada, gera a especificação uma vez e a congela em YAML versionado junto da técnica, e avalia os rastros de `src/core/tool-events.ts`. O avaliador temporal é TypeScript puro, portado da lógica de `grader.py`: rebaixar em cascata o passo que depende de um pré-requisito que falhou. Isso dá dados para a pergunta que o bench já levantou (prosa não ajuda): **quais cartões de skill são seguidos de fato**. A "promoção para hook" no Armes vira mover a regra para a descrição da ferramenta, para `src/core/guard.ts` ou para um detector em `src/core/loop/detectors.ts`.
- **Arquivos:** `bench/` (novo modo), `src/tecnicas/registry.ts` (campo `especificacaoCumprimento` na técnica do tipo `skill`), `src/tecnicas/metricas.ts` (coluna `cumprimento`).
- **Custo:** de 3 execuções por cartão por rodada (caras) mais uma classificação leve. Rodar sob demanda e quando o cartão muda (o sha256 do manifesto diz quando).
- **Como medir:** a própria taxa, comparada entre versões da técnica e entre "regra em prosa" e "regra na descrição da ferramenta".

### 8.4 Lições do projeto: instincts sem observer em segundo plano (média-alta)

- **Ideia (CLv2, learn-eval, growth-log):** unidade atômica `{gatilho, ação, evidência, confiança, escopo}`, conservadora (3 ou mais ocorrências), escopo de projeto por padrão, promoção quando aparece em 2 ou mais projetos, pendentes expiram em 30 dias e no máximo N injetadas por confiança e relevância.
- **No Armes:** as fontes são **sinais determinísticos que o Armes já tem**, sem observer de fundo:
  1. correções do usuário em `perguntar` e no chat;
  2. itens que o verificador de design reprovou (`fases.ts`, parecer);
  3. falhas classificadas (`falhas.ts`);
  4. rodadas de correção que se repetem.
  No fim de cada execução de bancada, um passo **leve** (um modelo light, só com esses sinais estruturados e não com a transcrição) propõe lições no formato growth-log (causa raiz, "da próxima vez", sinal). Elas ficam **pendentes** em `plano/licoes/*.yaml`, e o chefe mostra ao usuário as que passaram do limiar.
- **Forma de uso, ajustada às lições medidas:** a lição **não** entra como prosa no prompt geral. Entra de duas formas: (a) como **item do checklist do verificador** daquela bancada, que é onde a lista de AI slop já vive (`bancadas/front-end/guias/design-verificacao.md`); (b) quando a lição é sobre uso de ferramenta, como uma frase na **descrição da ferramenta** daquela bancada. A promoção do projeto para a bancada (o análogo do "global") exige aprovação humana e vira uma nova **versão da técnica**, medida contra a anterior em `metricas.ts`.
- **Arquivos:** `src/projects/manager.ts` (gancho de fim de execução), novo `src/projects/licoes.ts`, `src/tecnicas/registry.ts` (tipo `licao` ou campo nas técnicas `verificador`).
- **Custo:** uma chamada leve por execução de bancada (sinais estruturados com menos de 2 mil tokens). Nada por turno. A injeção é estável (lista ordenada por id), então não quebra o cache.
- **Como medir:** reincidência, ou seja, se o mesmo item volta a ser reprovado pelo verificador em projetos seguintes; rodadas de correção por fase; custo até a aprovação.

### 8.5 Fim de passo com handoff baseado em evidência (média-alta)

- **Ideia (save-session, llm-summary, unified-memory):** seções fixas: o que funcionou e **como se sabe**, o que não funcionou e **por quê**, o que não foi tentado, estado de cada arquivo, decisões e próximo passo.
- **No Armes:** o `concluir_fase` (e o fim de cada tarefa de implementação) ganha **argumentos estruturados obrigatórios**: `verificado: [{item, evidencia}]`, `naoFuncionou: [{abordagem, motivo}]`, `pendente: []`, `arquivos: [{caminho, estado}]`. Item sem evidência vai para `pendente` automaticamente, e isso é validado no próprio `fases.ts`. Esse handoff alimenta o arquivo de plano, que já é a memória entre execuções, e o resumo do chefe.
- **Por que schema e não prosa:** pela lição do bench, a regra posta no contrato da ferramenta funciona melhor que a regra em prosa.
- **Guarda contra replay velho (session-start.js):** quando o passo seguinte recebe o resumo do autor (`e.entrega` em `pedidoDoPasso`) ou um handoff antigo, ele deve vir embrulhado como "referência histórica, confira o estado atual antes de agir". O caso concreto no Armes: o chefe reinicia uma bancada depois de "Aviso do Armes: falhou" e o novo passo refaz uma tarefa que o anterior já tinha concluído. A conferência barata é o snapshot git (`src/workbench/git-snapshot.ts`) e as marcas do próprio plano.
- **Arquivos:** `src/projects/fases.ts` (schema e validação), `bancadas/front-end/modelo-plano.md` (seções), `src/projects/chefe.ts` (o resumo mostra os pendentes).
- **Custo:** algumas centenas de tokens de saída por passo.
- **Como medir:** a taxa de "entregue, mas quebrado" detectada no passo seguinte ou pelo verificador; quantas vezes uma abordagem que já falhou é tentada de novo, pelo cruzamento de `naoFuncionou` com as ações seguintes.

### 8.6 Compactação só em fronteira de fase, com reset e checkpoint (média)

- **Ideia (strategic-compact, context-gate):** nunca compactar no meio da implementação. O sinal é o contexto real (input + leitura do cache + escrita no cache) contra a janela do modelo. No limiar, **fechar a unidade, gravar o checkpoint e recomeçar com contexto limpo**, em vez de resumir dentro do laço.
- **No Armes:** isso resolve a lacuna T11 (compactação no laço real) sem quebrar o cache. As fases e tarefas já são "uma por execução". Falta uma regra de parada em `src/core/guard.ts`: com 80% ou mais da janela do modelo, o agente recebe **uma única vez** (no resultado da ferramenta, não no sistema) a ordem de terminar o item, atualizar o plano e chamar `concluir_fase` ou um novo `pausar_com_checkpoint`. O chefe retoma com uma nova execução que lê o plano. Com 95%, para na hora.
- **Atenção às lições do Armes:** podar o histórico custou de 28% a 45% a mais e mostrar o orçamento a cada turno custou 2,8 vezes. Por isso o aviso dispara só ao cruzar o limiar, como o ECC faz, e nunca entra no prefixo.
- **Arquivos:** `src/core/guard.ts`, `src/agent/live.ts` (expor o contexto real por turno a partir do uso do provedor), `src/projects/fases.ts`.
- **Custo:** negativo em tarefas longas (evita a cauda cara de contexto cheio). O custo de reler o plano é pequeno.
- **Como medir:** custo e sucesso em tarefas longas do bench, comparando contexto cheio, poda atual e checkpoint com reset. Taxa de cache por turno.

### 8.7 Regras de guarda declarativas: hooks sem execução de script (média)

- **Ideia (hookify-rules):** um arquivo declarativo `{evento: bash|arquivo|prompt|parada, padrão ou condições, ação: avisar|bloquear, mensagem}`, com regex limitado (25 ms, recusando backtracking catastrófico) e falha aberta com diagnóstico.
- **No Armes:** um novo tipo de técnica `guarda` em `tecnicas/*/tecnica.yaml`, avaliado em `src/agent/permissions.ts` antes de `bash`, `write_file` e `edit_file`. `avisar` acrescenta a mensagem ao **resultado da ferramenta** (seguro para o cache). `bloquear` recusa com o motivo. Isso cobre um subconjunto da lacuna de hooks (PreToolUse e Stop) **sem executar nada**, coerente com a política de execução zero. Exemplos: bloquear `rm -rf` fora da pasta de rascunho; avisar quando aparecer `console.log` em arquivo de produção; bloquear escrita em caminhos da zona de exclusão (8.9).
- **Arquivos:** `src/agent/permissions.ts`, `src/tecnicas/registry.ts`, `docs/PERMISSOES.md`.
- **Custo:** desprezível em tokens.
- **Como medir:** acionamentos por regra (registrados em `metricas`) e falsos positivos relatados pelo usuário. Cruzar com o item 8.3 para saber se a regra "promovida" mudou o cumprimento.

### 8.8 Governança das técnicas e skills: stocktake, distill e GC (média)

- **Ideia:** coleta determinística mais veredito de LLM mais humano item por item. Quick Scan pelo **hash do conteúdo**. Avaliação cega à origem. Justificativa autossuficiente. Exclusão leve com log de como desfazer. Dado ausente aparece como "não medido" e não como "saudável".
- **No Armes:**
  - Um comando `tecnicas:stocktake` que lê `tecnicas/*/tecnica.yaml`, `bancadas/*/bancada.yaml` e os cartões do manifesto (que já têm sha256) e reavalia só os hashes que mudaram. A saída é um veredito (Manter, Melhorar, Atualizar, Aposentar, Fundir em X) mais os números de `metricas.ts` (amostras, sucesso, custo). Uma técnica sem amostras aparece como "não medida".
  - Aposentar = `ativa: false` com uma entrada datada no histórico (exclusão leve).
  - O "rules-distill" do Armes: princípios que se repetem em 2 ou mais cartões ou bancadas viram candidatos a regra **na descrição de uma ferramenta** ou a item de verificador (e não a prosa geral), com o filtro de 3 camadas e veredito "já coberto".
- **Arquivos:** `scripts/` (novo comando, sem execução de conteúdo importado), `src/tecnicas/registry.ts`, UI da aba Técnicas.
- **Custo:** sob demanda. Um lote leve por cerca de 20 itens.
- **Como medir:** número de técnicas "não medidas" caindo; contradições detectadas; tamanho do prefixo eager (tokens das descrições sempre carregadas).

### 8.9 Zona de exclusão e checagem determinística de ressurreição (média)

- **Ideia (living-docs, audit-docs `check_status_resurrection`):** o estado do projeto mantém uma tabela "removido de propósito: caminho ou conceito, por quê, substituto, quando rever". Um check determinístico falha se o caminho voltar a existir.
- **No Armes:** uma seção `## Zona de exclusão` no arquivo de plano. Depois de cada execução de bancada, o núcleo compara com o snapshot git (`src/workbench/git-snapshot.ts`, que já existe) e, se um caminho da zona reaparecer, **reprova a entrega** com um motivo legível (`falhas.ts`). Combina com 8.7 (bloquear escrita nesses caminhos).
- **Custo:** zero em tokens.
- **Como medir:** ressurreições detectadas; reaberturas de assunto já decidido.

### 8.10 Pré-checagem determinística antes do verificador LLM (média)

- **Ideia (regex-vs-llm, codehealth "não regredir", eval-harness "avaliador por código antes do avaliador por modelo"):** regras baratas e determinísticas pegam a maioria dos casos e marcam o que é duvidoso, e só o duvidoso vai ao LLM.
- **No Armes:**
  1. Uma **pré-checagem de AI slop** determinística para o verificador de design, com regex sobre CSS, TSX e HTML: lorem ipsum, emojis decorativos, gradientes roxo-azul padrão, `Inter` sem decisão, placeholders, `TODO`, cores fora dos tokens do design system declarado no plano. O resultado entra como lista no pedido ao verificador de outro provedor, que confirma e julga o resto.
  2. Um portão de **não regressão** pelo snapshot: o número de erros de `tsc` e de lint e de testes que falham antes contra depois. Não se conclui com regressão.
- **Atenção às lições do Armes:** o juiz LLM que só lê texto reprovou 58% das soluções certas e o verificador independente no fim dobrou o custo sem discriminar. A proposta **reduz** o trabalho do LLM e o ancora em fatos.
- **Arquivos:** `src/projects/fases.ts`, `src/core/loop/verifier.ts`, `bancadas/front-end/guias/design-verificacao.md` (os itens que têm regex ganham um campo `detector`).
- **Custo:** tokens do verificador caem (pedido mais curto e focado). O tempo de CPU é desprezível.
- **Como medir:** concordância entre a pré-checagem e o veredito do verificador; custo do verificador por fase; falsos negativos encontrados pelo usuário.

### 8.11 Métricas de economia que faltam (média)

- **Ideia (prompt-caching-strategy, enterprise-agent-ops, cost-tracking):** taxa de acerto do cache **em tokens** (leituras / input total) separada da taxa **em pedidos**, com denominadores explícitos; **custo por execução bem-sucedida**; distribuição das classes de falha; "gastou e não entregou".
- **No Armes:** o laço já soma `input`, `output`, `cacheRead` e `cacheWrite` por execução (`src/agent/loop.ts:275`), mas `metricas_execucoes` só guarda `custo`. Então `src/tecnicas/metricas.ts` ganha `tokensCacheLeitura`, `tokensCacheEscrita`, `tokensInput`, `tokensOutput` e `classeFalha` (de `falhas.ts`), e o resumo ganha `custoPorSucesso` e `taxaCacheTokens`. Cuidado com o formato de cada provedor: OpenRouter, Anthropic e `claude -p` reportam campos diferentes, então gravar a versão e a origem dos contadores, como a skill recomenda.
- **Custo:** zero.
- **Como medir:** é a própria medição. Serve para comparar versões de técnicas pelo custo por sucesso, e não só pelo custo médio.

### 8.12 Contrato de observação e de erro das ferramentas (média-baixa, mas barato)

- **Ideia (agent-harness-construction):** saída de ferramenta com `status`, resumo de uma linha, `next_actions` e artefatos. Erro com pista da causa, instrução segura de retentativa e condição de parada.
- **No Armes:** está em linha com a lição medida (o maior ganho veio do ambiente das ferramentas, no v17). Exemplos: um erro de `edit_file` porque o texto não é único diz quantas ocorrências achou e sugere `replace_all` ou mais contexto; um timeout do `bash` sugere `timeout_ms` e diz para não repetir o mesmo comando sem mudança.
- **Arquivos:** `src/agent/tools.ts`, `src/agent/profile.ts` (um perfil v18 como técnica nova, medida contra a v17).
- **Custo:** alguns tokens por erro.
- **Como medir:** retentativas por tarefa; repetição de comando idêntico (o detector de laço); sucesso no bench.

### 8.13 Relatório de falha e recuperação contida (média-baixa)

- **Ideia (agent-introspection-debugging):** captura, diagnóstico por padrão, a menor ação reversível, relatório. Não tentar de novo às cegas.
- **No Armes:** quando `guard.ts` para por repetição, limite de chamadas ou tempo, `falhas.ts` já traduz a causa. Falta: (a) gravar no plano a "captura" (último passo bom, padrão repetido, suposições de ambiente); (b) o chefe, ao receber "Aviso do Armes: falhou", escolher **uma** ação discriminante (reduzir o escopo, verificar o ambiente, perguntar) antes de reiniciar a bancada. Regra no `systemDoChefe`, com o formato da ação num bloco estruturado.
- **Custo:** baixo.
- **Como medir:** reinícios por falha; custo gasto depois da primeira falha.

### 8.14 Escopo de leitura por papel e carga DAILY/LIBRARY (baixa-média)

- **Ideia (agentic-os "Memory Scope", agent-sort):** cada agente declara o que lê, e as skills se dividem entre sempre carregadas e sob demanda.
- **No Armes:** o simétrico de `gravarEm`: um `lerDe` (com glob) por papel na `bancada.yaml`, mostrado no prompt como orientação e usado pelo `list_dir` e pelo grep como ponto de partida. Os cartões de skill entram no prefixo **só pelo índice** (título e uma linha), e o corpo é lido com `read_file` quando preciso. O `prefix.ts` já modela `skillsIndex` contra `skillsFull`.
- **Custo:** reduz tokens de exploração e de prefixo.
- **Como medir:** tokens lidos por execução; sucesso; acerto no carregamento do cartão certo (dá para fazer um conjunto como o `routing-prompts.json`).

### 8.15 Pesquisador com rótulos de evidência e teto de buscas (baixa)

- **Ideia (research-ops, documentation-lookup):** separar fato com fonte, evidência do usuário, inferência e recomendação, com datas; no máximo 3 consultas à documentação por pergunta e declarar a incerteza depois disso.
- **No Armes:** o formato de saída do papel `pesquisador` vira o schema de uma ferramenta `registrar_pesquisa`, e o teto de chamadas fica na descrição da ferramenta web.
- **Custo:** reduz.
- **Como medir:** chamadas web por pergunta; afirmações sem fonte encontradas pelo revisor.

### 8.16 Para quando o Armes tiver MCP (lacuna conhecida)

- Revisão estática da configuração MCP (`mcp-dependency-review`): versão exata obrigatória, `@latest` e faixas reprovados, nunca executar para descobrir o que é. Entra em `src/tecnicas/mcp.ts` e `src/workbench/ecc-sanitizer.ts`.
- Princípios do `mcp-server-patterns`: custo e limite de taxa na descrição da ferramenta e ferramentas idempotentes.

### O que NÃO trazer, e por quê

| Item do ECC | Por que não |
|---|---|
| Observer em segundo plano a cada 5 min lendo todas as chamadas de ferramenta (CLv2) | Custo contínuo sem evidência de efeito; não funciona em Windows nativo (#2489, #295), que é a máquina do Breno; grava entrada e saída de ferramentas (risco de privacidade e de contaminar a memória); o próprio ECC deixa desligado por padrão. A 8.4 consegue o mesmo com sinais estruturados que o Armes já tem. |
| Injetar instincts como prosa "Active instincts:" no início da sessão | O bench do Armes mediu que regra em prosa no prompt geral não ajudou (4 tentativas no ruído). Lição vira item de verificador ou texto da descrição da ferramenta (8.4). |
| Confiança numérica fina calculada por LLM (0,05 por confirmação, −0,02 por semana) | Precisão falsa: o decaimento nem está em código no ECC. No Armes, use contagem de ocorrências (determinística) e aprovação humana. |
| Avisos de contexto, custo ou escopo a cada turno ou no prompt de sistema | Mostrar o orçamento a cada turno quebrou o cache (2,8 vezes o custo). Só ao cruzar o limiar, uma vez, no resultado da ferramenta. |
| Compactação ou resumo dentro do laço a cada limiar | Podar o histórico quebra o cache (+28% a 45%). Preferir reset com checkpoint na fronteira de fase (8.6). |
| Roteamento de modelo por classificação prévia de complexidade (`cost-aware-llm-pipeline`, prompt-optimizer fase 5) | O Armes mediu AUC 0,50 para classificar a dificuldade antes. Mantenha o roteador barato-primeiro com escalada por falha observada. |
| `token-budget-advisor` (perguntar a profundidade antes de responder) | Mais uma ida e volta com o usuário e estimativa sem base; o chefe já responde curto por instrução. |
| `token-card`, `deepseek-harness-setup`, `configure-ecc`, `ecc-guide`, `ecc-recipes`, `skill-host-compat`, `ecc-tools-cost-audit` como skills | São específicos do host ou do próprio ECC. Só os princípios (prévia, confirmação única, verificação; condição de parada explícita; corrigir pela ordem do gasto) valem. |
| Verificador independente genérico no fim de toda execução (o gan-style como padrão) | O v19 do Armes dobrou o custo sem discriminar. Mantenha o verificador só onde há rubrica concreta (design), com pré-checagem determinística (8.10) e regra de platô. |
| Juiz LLM só lendo texto como portão (o model grader do `eval-harness`) | Reprovou 58% das soluções certas no Armes. Use avaliador por código, testes e fuzz quando valer o custo. |
| Hooks executáveis do ECC (`scripts/hooks/*.js`, `.sh`, `.py`) | A política de execução zero do Armes proíbe, com razão: superfície enorme e frágil (dezenas de issues de plataforma corrigidas). Use guarda declarativa (8.7). |
| Memory Vault em MCP (`unified-memory`) e as 6 camadas do `knowledge-ops` | Complexidade de infraestrutura sem necessidade; o Armes tem SQLite e o arquivo de plano. Trazer só os princípios: evidência e não certeza, substituição explícita, criar sem sobrescrever, sem promoção automática. |
| `recursive-decision-ledger` como skill | É para otimização estocástica e trading. Só o "confiança recursiva não aprova ação destrutiva" vale para a bancada de publicação. |

---

## 9. Riscos e antipadrões

1. **Envenenamento da memória:** tudo que é aprendido de sessões (observações, correções, resumos) pode carregar injeção de prompt ou erro. O ECC trata como dado não confiável, tira segredos, exige revisão humana para promover e cria sem sobrescrever. No Armes, as lições e os handoffs têm de entrar como **dados citados**, e uma lição nunca muda permissão ou ferramenta sozinha.
2. **Acúmulo e contradição:** configurações que só crescem vazam ("append-only configs leak", config-gc). Sem stocktake, GC e "já coberto", as técnicas e lições do Armes vão se contradizer. O antídoto é um dono canônico por fato, substituição explícita e exclusão leve com log.
3. **Painel verde sem dado:** o ECC passou um tempo com o painel de saúde das skills verde porque o gravador nunca era chamado (#2463). No Armes, uma técnica sem amostras tem de aparecer como "não medida", tanto na UI quanto nos resumos.
4. **Precisão falsa:** confiança de 0,85, "85 a 90% de precisão", "50%+ de economia" sem experimento. No Armes, só número medido no bench ou em `metricas.ts` entra em decisão.
5. **Quebra de cache por conteúdo dinâmico:** instincts, avisos, glossário e decisões que mudam de ordem a cada turno quebram o prefixo estável. Ordem determinística, injeção só no início da execução e avisos no resultado da ferramenta.
6. **Laço autônomo sem limite:** o `ecc-recipes` sempre exige condição de parada e limite de custo; o gan-style manda parar no platô depois de 3 rodadas. O Armes já tem `MAX_RODADAS = 2` e limite de turnos. Manter em todo fluxo novo, inclusive no reinício automático pelo chefe ("Aviso do Armes" pode encadear bancadas sem fim).
7. **Escrita autônoma de baixa qualidade:** o prompt do observer do ECC manda escrever sem pedir permissão, direto em `instincts/personal/`. A fila `pending/` com TTL existe no CLI, mas nenhum código a alimenta, então a única barreira antes da injeção no SessionStart é o limiar de 0,7 escolhido pelo próprio LLM. No Armes, as propostas ficam pendentes até a aprovação, e a fila de pendentes tem de ser o **único** caminho de entrada (com teste que garante isso).
8. **Dependência do host:** muita coisa do ECC supõe hooks do Claude Code, `claude -p` e caminhos POSIX. O Armes é multiprovedor e roda em Windows. Portar ideia, nunca mecanismo.
9. **Skills sobrepostas e roteadores em cascata:** o próprio ECC precisou de `ecc-guide`, `ecc-recipes`, `prompt-optimizer` e `agent-sort` para navegar no catálogo de 328 skills. É um aviso contra inchar as bancadas do Armes com cartões.
10. **Classificação por LLM no medidor de cumprimento:** o `skill-comply` depende de o classificador barato acertar. Congelar a especificação, guardar o rastro bruto e permitir revisão manual dos casos duvidosos.
11. **Documentação dizendo uma coisa e o código fazendo outra:** o ECC documenta decaimento de confiança que não existe em código e uma fila de revisão que ninguém alimenta. O Armes tem o caso simétrico: `project-context.ts` pronto e testado, mas nunca chamado. Um teste de "fiação" (o módulo é importado por algum caminho de produção) ou a checagem de órfãos do `docs-governance` aplicada ao código pegaria os dois.

---

## 10. Licença e cuidados para adaptar

- **ECC:** licença MIT (`LICENSE`, "Copyright (c) 2026 Affaan Mustafa"). Pode adaptar, desde que mantenha o aviso de copyright e a licença nas partes copiadas. O Armes já faz isso em `bancadas/ecc/LICENSE` e `manifest.json`.
- **`context-and-decisions`:** tem `LICENSE` próprio, MIT de **Matt Pocock** (2026), adaptado da skill `domain-modeling` no commit fixado `c55ee46…`. Se o fluxo de refinamento de termos for adaptado, citar as duas autorias.
- **Skills `origin: community`** (`token-budget-advisor` do projeto TBA de Xabilimon1; `prompt-caching-strategy` de cyberspace-cs; `prompt-optimizer` de YannJY02; `token-card`; `codehealth-mcp`; `ecc-recipes` de KyawZinLatt; `skill-scout` salvo de um PR de redminwang): estão sob o MIT do repositório, mas têm autores identificados. Dar crédito no cabeçalho do cartão adaptado.
- **Ferramentas externas citadas** (`@tokenchit/cli` MIT, CodeScene MCP, Context7, MCP Drift Check): não trazer como dependência. Se algum dia entrar, versão exata e revisão estática.
- **Execução:** manter a política de execução zero: nada de `scripts/hooks/*`, `observe.sh`, `instinct-cli.py`, `skill-comply/scripts/*.py`. Para portar a lógica (avaliador temporal, agrupamento por palavras-chave, checagem de ressurreição, removedor de segredos), **reescrever em TypeScript no Armes** a partir da descrição, com testes próprios.
- **Texto:** parafrasear em pt-BR e reduzir ao essencial (os cartões do Armes têm cerca de 40 linhas e cerca de 700 tokens). Não copiar exemplos longos. O ECC já pratica o "copiar a ideia e não a dependência" (`docs/capability-surface-selection.md`).
