# Armes — Pesquisa das áreas restantes de um harness efetivo

Data: 2026-12-03 · Escopo: tudo que não foi coberto pelos relatórios de modelos, economia de tokens, arquitetura, orquestração, bancadas, interface, contexto, tools/subagentes, verificador, loop e grafo.

## 0. Como ler este documento (e o que NÃO foi verificado)

Cada afirmação carrega uma etiqueta de confiança:

- **[V]** verificado nesta sessão lendo a fonte primária (link ao lado).
- **[M]** vem do meu conhecimento prévio, **não** foi reaberto nesta sessão. Trate como hipótese a confirmar antes de entrar no texto final do TCC.

Limitação importante: o ambiente de nuvem só deixou abrir `anthropic.com`, `code.claude.com`, `raw.githubusercontent.com` e `api.github.com`. Bloqueados: `aider.chat`, `arxiv.org`, `opentelemetry.io`, `docs.anthropic.com`. Por isso, artigos como SWE-bench, Terminal-Bench, "On Randomness in Agentic Evals" (arXiv 2602.07150) e "Identical Runs, Different Results" só foram vistos como títulos em buscas, **sem leitura do conteúdo**. Onde cito números deles, estão marcados [M] ou omitidos.

Fontes lidas [V]:
- Aider: docs `edit-formats`, `unified-diffs`, `repomap`, `lint-test` (via GitHub raw, `Aider-AI/aider`).
- Anthropic Engineering: [How we contain Claude across products](https://www.anthropic.com/engineering/how-we-contain-claude) (25/05/2026), [Making Claude Code safer with sandboxing](https://www.anthropic.com/engineering/claude-code-sandboxing), [Demystifying evals for AI agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents), [Quantifying infrastructure noise in agentic coding evals](https://www.anthropic.com/engineering/infrastructure-noise), [Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents), [Writing tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents), [Code execution with MCP](https://www.anthropic.com/engineering/code-execution-with-mcp).
- Docs do Claude Code: [checkpointing](https://code.claude.com/docs/en/checkpointing), [sandboxing](https://code.claude.com/docs/en/sandboxing), [security](https://code.claude.com/docs/en/security), [memory](https://code.claude.com/docs/en/memory), [hooks](https://code.claude.com/docs/en/hooks-guide), [monitoring/OTel](https://code.claude.com/docs/en/monitoring-usage), [costs](https://code.claude.com/docs/en/costs), [permissions](https://code.claude.com/docs/en/permissions).
- OpenTelemetry GenAI: especificação em [`semantic-conventions-genai`](https://github.com/open-telemetry/semantic-conventions-genai) (spans de inferência, agente e execução de tool).

---

## 1. Visão geral: onde cada área entra nas três camadas do Armes

| Área | Camada principal | Papel |
|---|---|---|
| Edição de código, compreensão de código | Harness | Tools que o agente usa |
| Sandbox, segurança, segredos | Harness | Limite duro de dano |
| Git/checkpoints | Harness + Loop | Estado reversível, base do "rewind" e do rollback de iteração |
| Testes e verificação | Loop | Critério de sucesso e sinal de parada |
| Memória, planejamento | Harness + Grafo | Estado persistente e decomposição |
| Humano no loop | Grafo (nó `approval`) + Loop | Aprovação, interrupção, direcionamento |
| Streaming/protocolo | Harness (borda UI) | Eventos do núcleo para o app |
| Observabilidade, custo | Transversal | Medir tudo; alimenta paradas por orçamento |
| Avaliação | Meta | Mede o próprio Armes (a rodada de experimentos) |
| Confiabilidade | Harness | Retentativas, idempotência, falha de provedor |
| Empacotamento, local-first | Produto | Distribuição e privacidade |

Princípio que atravessa tudo [V, Anthropic "contain"]: **limite o dano pelo ambiente primeiro e só depois pelo modelo**; defesas probabilísticas têm taxa de falha não nula.

---

## 2. Edição de código confiável

**O que importa.** A tool de edição é onde mais se perde confiabilidade e tokens: edição que não aplica gera retentativa, e retentativa custa contexto.

**Formatos comparados.**

| Formato | Como funciona | Custo em tokens | Pontos fortes | Pontos fracos |
|---|---|---|---|---|
| `whole` | Modelo devolve o arquivo inteiro | Alto (arquivo todo) | Simplicidade, nenhuma falha de aplicação [V] | Lento e caro; risco de truncar [V] |
| `diff` (SEARCH/REPLACE) | Blocos `<<<<<<< SEARCH / ======= / >>>>>>> REPLACE` | Baixo | Eficiente, parecido com marcador de merge [V] | Falha se o SEARCH não casa exatamente |
| `diff-fenced` | Igual, caminho dentro da cerca | Baixo | Usado com Gemini, que erra a cerca do `diff` [V] | Específico por modelo |
| `udiff` | Unified diff sem números de linha | Baixo | No benchmark de "preguiça", GPT-4 Turbo foi de 20% para 61% [V] | Específico de modelo; resultado de 2023 |
| `editor-diff/whole` | Prompt enxuto só para editar, usado com modo arquiteto | Baixo | Separa "decidir" de "aplicar" [V] | Duas chamadas de modelo |
| Tool estruturada (JSON, `str_replace`, `apply_patch`) | Chamada de função com `old_str/new_str` ou patch | Baixo | Validação no esquema; é o que Claude Code e outros usam [M] | Aider mediu piora com JSON por problemas de escape (GPT-4 Turbo, 2023) [V] |

**Lições práticas do Aider [V]** (fonte: `unified-diffs`):
1. Formato **familiar** (visto no treino), **simples** (sem escape nem número de linha), **de alto nível** (reescrever blocos coerentes, não linhas soltas) e **tolerante** na aplicação.
2. Sem números de linha: "GPT is terrible at working with source code line numbers".
3. Pedir diffs de alto nível: sem isso houve **30–50% a mais de erros de edição**.
4. **Aplicação flexível** (normalizar hunk, ajustar indentação, quebrar hunk grande, variar janela de contexto): desligá-la causou **9× mais erros** no benchmark Exercism do Aider. Esse é o melhor dado quantitativo que encontrei sobre "reparo automático" de patch.
5. O prompt emocional ("vou te dar US$2000") piorou o resultado.

**Ressalva.** Os números são de 2023 com GPT-4; modelos atuais e tools nativas mudam as taxas. Dado de falha por formato em modelos de 2026: **não verificado**; precisa ser medido no próprio Armes (experimento E1 abaixo).

**Como os líderes fazem.**
- Aider: `diff` por padrão para a maioria, `udiff` para GPT-4 Turbo, `diff-fenced` para Gemini; escolhe o formato **por modelo** [V].
- Claude Code: tools `Edit` (substituição exata de string, falha se não for única) e `Write`; edições passam por checkpoint [V checkpointing; detalhe do `Edit` [M]].
- Codex CLI: formato `apply_patch` próprio [M].
- Pi: tools `edit` e `write` básicas [M, relatório do Pi].

**Recomendação para o Armes.**
1. Tool principal `edit` com `old_string/new_string` exatos e **unicidade obrigatória**, mais `write` e `apply_patch` opcional.
2. **Camada de reparo**: se o `old_string` não casa, tentar em ordem normalização de espaços, indentação relativa, casamento ignorando linhas em branco/comentários, e só então devolver erro **com o trecho mais parecido do arquivo** (para o modelo corrigir sem reler tudo). Inspirado no Aider [V].
3. **Formato por modelo** configurável em `models.yaml` (campo `edit_format`), já que modelos baratos erram mais.
4. Após cada edição: rodar parser/formatador/linter rápido e devolver só o erro (Aider faz lint automático após edição [V `lint-test`]).
5. Registrar `edit_applied`, `edit_failed`, `edit_repaired` como eventos para medir a taxa por modelo.

**Riscos.** Reparo permissivo demais aplica no lugar errado (mitigar exigindo contexto mínimo e mostrando o diff aplicado); arquivos grandes estouram o contexto no formato `whole`.

---

## 3. Compreensão de código

**Técnicas.**

| Técnica | O que dá | Custo | Observação |
|---|---|---|---|
| Busca textual (ripgrep/glob) | Rápida, exata | Zero de infra | Base do Claude Code (busca agêntica) [M] |
| Mapa do repositório (tree-sitter + ranking de grafo) | Visão compacta do projeto com assinaturas | Médio | Aider: grafo com arquivos como nós, arestas por dependência, ranking para caber no orçamento de tokens, padrão 1k tokens [V `repomap`] |
| LSP (definição, referências, diagnósticos) | Navegação semântica e erros de tipo | Servidor por linguagem | Muito útil para "o que quebrou" depois de editar [M] |
| Embeddings / busca vetorial | Busca por significado | Índice, privacidade (se remoto) | Cursor usa índice semântico [M]; ganho depende do repo |
| Grafo de dependências/chamadas | Impacto de mudança | Alto para multi-linguagem | Útil para decidir quais testes rodar |

**Comparação.** O Aider **não** usa embeddings: usa mapa estrutural + ranking [V]. O Claude Code usa busca agêntica (o modelo chama grep/glob/read) em vez de índice prévio [M]. A escolha é um trade-off entre latência de indexação e custo de tokens de exploração.

**Recomendação para o Armes (em fases).**
- Fase 1: ripgrep + glob + leitura por faixa de linhas + **mapa do repositório** com tree-sitter (TS, Python primeiro), orçamento dinâmico de tokens. É barato e dá economia mensurável.
- Fase 2: LSP só para diagnósticos pós-edição (TypeScript server, pyright).
- Fase 3 (opcional): embeddings **locais** (para respeitar local-first), só se o experimento mostrar ganho.

**Riscos.** Mapa desatualizado (invalidar por hash de arquivo/mtime), custo de tree-sitter por linguagem, LSP pesado em Windows. Não verifiquei bibliotecas atuais de tree-sitter para Node [M].

---

## 4. Execução e sandbox

**O que importa.** O Armes vai rodar código gerado por modelos baratos; o limite de dano tem de ser **duro** e independente do modelo.

**Fato central [V, Anthropic "contain" e "sandboxing"]:**
- Telemetria interna: usuários aprovaram **~93% dos prompts de permissão** → fadiga de aprovação.
- Sandbox de SO (Seatbelt no macOS, bubblewrap no Linux) reduziu prompts em **84%**; o runtime é aberto: [`@anthropic-ai/sandbox-runtime`](https://github.com/anthropics/sandbox-runtime).
- Exige **isolamento de arquivos E de rede** juntos; só um dos dois não basta.
- Rede passa por proxy fora do sandbox, com lista de domínios que começa vazia [V `sandboxing`].
- **No Windows nativo o sandbox do Claude Code não existe**: comandos rodam sem sandbox; recomenda-se WSL2 [V]. Isto é crítico: **o Breno usa Windows**.
- Ferramentas de arquivo, MCP e hooks rodam **fora** do sandbox e dependem das regras de permissão [V].
- Lição de projeto: "a lista de domínios é uma **concessão de capacidade**, não só filtro de destino" (exfiltração via `api.anthropic.com` com chave do atacante) [V].
- Lição: "o componente mais fraco é o que você mesmo construiu" (o proxy), enquanto gVisor/seccomp/hipervisor aguentaram [V].
- Resolver symlink **antes** de validar caminho [V].
- Config do projeto executada antes do diálogo de confiança permitiu execução de código via hook; correção: **não ler configuração do projeto antes da confiança** [V].

**Opções de isolamento.**

| Opção | Isolamento | Overhead | Windows | Quando usar |
|---|---|---|---|---|
| Sandbox de processo (bwrap/seatbelt) | Médio (kernel compartilhado) | Mínimo | Não nativo | Dev local Linux/macOS |
| Container (Docker/Podman) | Médio | Baixo | Via WSL2/Docker Desktop | Padrão prático |
| gVisor (runsc) | Alto (kernel de usuário) | Moderado | Só Linux | Nuvem multi-tenant (usado pelo claude.ai [V]) |
| MicroVM (Firecracker, Cloud Hypervisor) | Muito alto | Boot rápido (~100s de ms) [M] | Só Linux/KVM | Nuvem; execução de código não confiável |
| VM completa (Virtualization.framework, HCS) | Muito alto | Boot lento | Sim (HCS) | Cowork [V] |
| firejail, Landlock | Médio | Mínimo | Linux | Alternativa leve [M] |

**Recomendação para o Armes.**
1. **Perfis de execução** por bancada: `host` (sem sandbox, só leitura), `workspace` (container/WSL2 com a pasta do projeto montada), `strict` (sem rede).
2. No Windows: **Docker/WSL2** como padrão, com a pasta do projeto montada e rede por proxy com allowlist; documentar que sem isso o Armes roda em modo "aprovar cada comando".
3. Segredos nunca entram no sandbox; o proxy injeta a chave do provedor. A `OPENROUTER_API_KEY` fica no processo do núcleo, não no ambiente dos comandos (variáveis de ambiente são herdadas por padrão [V]; limpar com allowlist de variáveis).
4. Caminhos canonicalizados (symlinks resolvidos) antes de checar permissão.
5. Não ler `.armes/` do projeto antes de o usuário confiar na pasta.

**Riscos.** Docker Desktop no Windows consome RAM; WSL2 muda caminhos de arquivo; sandbox só de rede quebra `npm install` sem allowlist de registro.

---

## 5. Git e checkpoints

**Como o Claude Code faz [V `checkpointing`]:** cada prompt cria checkpoint; snapshots dos **100 mais recentes**; `/rewind` restaura código, conversa ou ambos; **não rastreia mudanças feitas por Bash** em arquivos nunca editados pelas tools; edições de subagentes geralmente não entram; "não substitui controle de versão".

**Opções.**

| Abordagem | Prós | Contras |
|---|---|---|
| Snapshot próprio de arquivos tocados | Rápido, independente do git | Não pega efeitos de shell; reinventa a roda |
| Commit automático por passo em branch efêmera | Histórico completo, diff nativo | Polui histórico (resolver com squash) |
| `git worktree` por agente/tarefa | Paralelismo sem conflito de arquivos | Disco, instalação de dependências por worktree |
| Stash/`git reset` | Simples | Perde estado entre agentes |

**Recomendação para o Armes.**
1. Cada execução de grafo roda em **worktree próprio** numa branch `armes/<run-id>`; agentes paralelos em worktrees separados e o nó `join` faz o merge (resolve o risco do relatório do grafo de "duas chaves escritas por dois ramos").
2. **Commit automático por iteração do loop** (mensagem estruturada). Rewind = `git reset` para o commit da iteração. Cobre inclusive efeitos de shell, que o checkpoint do Claude Code não cobre [V].
3. Antes de qualquer restauração, criar commit de salvaguarda (evitar perder mudanças externas, aviso que o Claude Code dá [V]).
4. Squash opcional ao final; nunca mexer em branch do usuário sem pedido.

**Riscos.** Repositórios sem git (inicializar um sombra), arquivos grandes/binários, symlinks (limitação também no Claude Code [V]).

---

## 6. Testes e verificação automática

(O relatório do verificador já cobre a teoria; aqui o que falta.)

- **Auto-lint/auto-test do Aider [V `lint-test`]:** lint após cada edição; teste via `--test-cmd`; contrato simples: o comando imprime erros e retorna código ≠ 0. Formatadores que alteram arquivo devem rodar duas vezes (script no doc).
- **Anthropic [V `long-running`]:** o agente "declara vitória cedo"; correção: arquivo `feature_list.json` com features end-to-end, um recurso por sessão, `claude-progress.txt`, `init.sh`, commit por recurso, e teste ponta a ponta com navegador antes de marcar como feito.
- Graders combinados para código [V `evals`]: testes determinísticos, análise estática (ruff/mypy/bandit), rubrica LLM de qualidade, verificação de estado, verificação de tool calls.

**Recomendação.** Contrato de verificação em `workflow.yaml`: `verify: [cmd: "npm test", cmd: "tsc --noEmit", rubric: ...]`. Falha devolve **só o trecho relevante** do log (economia de tokens). Para front-end, verificação por screenshot (seção 16).

**Risco.** Testes escritos pelo próprio agente podem ser fracos; manter pelo menos um teste "oráculo" escrito por humano ou por modelo diferente (juiz de modelo distinto do executor).

---

## 7. Memória de longo prazo e aprendizado entre sessões

**Como o Claude Code faz [V `memory`]:** `CLAUDE.md` (instruções do humano; lê também `AGENTS.md`) + **memória automática** (notas que o próprio Claude escreve) carregada no início, **até as primeiras 200 linhas ou 25 KB** de `MEMORY.md`; regras por tipo de arquivo em `.claude/rules/`; subagentes podem ter memória própria. Aviso explícito: memória é **contexto, não configuração imposta**; para impor use hook PreToolUse [V].

**Alternativas pesquisadas (somente títulos vistos em busca, não lidos):** A-MEM (arXiv 2502.12110), SimpleMem, benchmarks de memória (AgentMemBench, LoCoMo). **Não verifiquei resultados**; sistemas como Mem0 e Letta [M] fazem extração + recuperação vetorial/grafo.

**Risco de segurança [V "contain"]:** envenenamento de memória persistente; injeção que cai em `CLAUDE.md`/memória é recarregada em toda sessão.

**Recomendação para o Armes.**
- Memória em **arquivos Markdown versionados** (índice curto + um arquivo por fato), exatamente o formato que este projeto já usa; sem banco vetorial na v1.
- Três escopos: usuário, projeto, bancada.
- Escrita da memória passa por **verificação** (não gravar conteúdo vindo de tool output externo sem revisão) e é registrada em log.
- Recuperação: índice sempre carregado (limite ~200 linhas) + arquivos sob demanda (divulgação progressiva).
- Medir: tarefas repetidas melhoram com memória? (experimento E6).

---

## 8. Planejamento e decomposição

- Técnicas: plano antes de agir (modo plano), lista de tarefas persistente, decomposição hierárquica, arquiteto/editor [V Aider], iniciador + executor incremental [V Anthropic].
- Achado robusto [V]: modelos tentam "fazer tudo de uma vez" e estouram contexto no meio de uma feature; mitigação é **uma feature por sessão** com artefatos de passagem (progress file, git log, feature list).
- **Recomendação:** nó `plan` produz `plan.json` com tarefas, dependências e **critério de aceite por tarefa** (vira o `verify` do nó seguinte). O Commander classifica dificuldade por tarefa e escolhe o modelo. Plano é revisável (aprovação opcional) e versionado em git.
- **Risco:** plano rígido demais; permitir replanejamento com limite de vezes.

---

## 9. Humano no loop

**Fatos [V]:** aprovação a cada ação gera fadiga (93% aprovadas); usuários experientes aprovam automaticamente mais e **interrompem mais** o agente durante a execução; com multiagente o monitoramento humano escala mal. O Claude Code também permite **enfileirar mensagens enquanto o agente trabalha** [V checkpointing].

**Recomendação.**
1. Nó `approval` apenas para ações irreversíveis ou de custo alto (push, deploy, apagar, gastar acima de X), não para cada comando.
2. Interrupção sempre disponível: botão "parar" cancela a chamada ao modelo (AbortSignal) e marca checkpoint.
3. **Direcionamento durante a execução**: mensagem do usuário entra numa fila e é entregue na próxima fronteira de turno (não no meio de uma tool).
4. Modos de autonomia (perguntar tudo / aceitar edições / autônomo no sandbox).
5. Revisão final por diff (componente de diff do relatório de UI).

---

## 10. Streaming e protocolo UI–núcleo

(O relatório de interface já recomenda HTTP+SSE com log de eventos por sessão.) Complementos:
- **Eventos idempotentes e numerados** (`seq`), reconexão com `Last-Event-ID` para retomar sem perder eventos.
- Tipos mínimos: `message.delta`, `tool.start/end`, `edit.applied`, `approval.request/response`, `usage.update`, `phase.change`, `error`, `done`.
- Backpressure: agrupar deltas (≈30–60 ms) antes de enviar à UI.
- Comandos por POST com `command_id` (idempotência).
- Não verifiquei a especificação atual do ACP/AG-UI nesta sessão [M].

---

## 11. Observabilidade (traços, custos, OpenTelemetry)

**O que a especificação diz [V]:** as convenções GenAI do OpenTelemetry estão em **status "Development"** (instáveis). Há spans de inferência, de **invocação de agente** (`invoke_agent`), de **execução de tool** (`execute_tool`) e de memória. Atributos relevantes: `gen_ai.operation.name`, `gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.response.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `gen_ai.usage.cache_read.input_tokens`, `gen_ai.agent.name`, `gen_ai.conversation.id`, `gen_ai.tool.call.arguments/result` (conteúdo é opt-in, por privacidade).

**Claude Code [V `monitoring`]:** exporta métricas OTLP/Prometheus: `claude_code.cost.usage` (USD), `claude_code.token.usage`, `claude_code.code_edit_tool.decision`, `claude_code.commit.count`, `claude_code.active_time.total`.

**Recomendação para o Armes.**
- Emitir **spans OTel** com os nomes acima (mesmo instável, é o vocabulário do mercado) e **gravar localmente** em SQLite (já previsto para o motor de grafo): tabela `llm_calls(run_id, node_id, model, in_tok, out_tok, cache_read, cost_usd, latency_ms, finish_reason, retries)`.
- Exportador OTLP opcional (desligado por padrão: local-first).
- Custo calculado do **usage retornado** pelo provedor; OpenRouter devolve custo na resposta [M, não verificado].
- Painel na UI: custo por fase, por modelo, por nó do grafo.
- Esta tabela é também a **fonte de dados do TCC** (experimentos).

**Risco.** Conteúdo de prompts nos traços vaza segredos; ligar captura de conteúdo só sob opt-in e com redação.

---

## 12. Avaliação de agentes (como medir o Armes)

**Termos [V Anthropic]:** tarefa, tentativa (*trial*), grader, transcrição, resultado (*outcome*), harness de avaliação. Avaliar "um agente" é avaliar **harness + modelo juntos**.

**Métricas [V]:** `pass@k` (ao menos um sucesso em k tentativas) sobe com k; `pass^k` (todas as k tentativas dão certo) cai com k. Exemplo do texto: 75% por tentativa → 42% de passar 3 em 3.

**Ruído de infraestrutura [V "infrastructure noise"]:** a configuração de recursos muda a nota. No Terminal-Bench, aumentar recursos até ~3× corrige falhas de infraestrutura; acima disso passa a **ajudar de fato** o agente; na faixa testada o ganho total foi de ~+6 pontos percentuais (p<0,01). No SWE-bench (227 problemas × 10 amostras) a diferença 5× vs 1× de RAM foi 1,54 p.p. Pass rate também variou com **hora do dia** (observação anedótica). Recomendação deles: relatar a configuração de recursos e repetir em vários momentos/dias.

**Pontos para o desenho do experimento do Armes:**
1. **Poucas amostras:** com N pequeno (ex.: 3 tarefas × 3 modelos × 3 repetições) não há poder estatístico para afirmar diferenças pequenas. Reportar **todos os trials**, intervalo (Wilson para proporções; bootstrap para custo/tempo) e dizer explicitamente "indicativo, não conclusivo". Cálculo de poder: **[M]**, a fazer.
2. **Ablação:** ligar uma feature por vez a partir do Pi básico (baseline → +edição robusta → +mapa do repo → +compactação → +roteamento de modelo → +verificador → +loop). Mesma tarefa, mesma semente de tarefa, N repetições por configuração.
3. **Variância entre execuções:** rodar cada célula ≥3 vezes e reportar mediana e dispersão, não média simples. A literatura recente sobre aleatoriedade em avaliações agênticas existe (arXiv 2602.07150) mas **não foi lida**.
4. **Ler transcrições** para saber se falhas são do agente ou do grader [V Step 6].
5. **Graders:** testes determinísticos + estáticos + rubrica LLM de modelo diferente + contagem de features que funcionam/não funcionam. Medir também tokens, custo, tempo, nº de turnos, nº de tool calls [V `tracked_metrics`].
6. **Contaminação:** o próprio modelo pode procurar a resposta (a Anthropic relata modelos olhando o histórico git ou identificando o benchmark [V]). Rodar em repositório limpo, sem histórico, sem rede.
7. **Capability vs regression:** tarefas difíceis para subir; tarefas estáveis para regressão [V].
8. Sobre SWE-bench Verified e Terminal-Bench: [V] descrições gerais no texto da Anthropic (SWE-bench Verified: issues de repositórios Python, avaliado por testes; frontier acima de 80%, perto da saturação; Terminal-Bench: tarefas ponta a ponta de terminal). Números e metodologia detalhados: não verificados.

**Experimentos propostos para a rodada noturna.**

| Id | Pergunta | Variáveis | Métricas |
|---|---|---|---|
| E1 | Qual formato de edição falha menos por modelo? | formato × modelo | taxa de falha, reparos, tokens |
| E2 | Mapa do repo reduz tokens/tempo? | com/sem | tokens de leitura, acertos |
| E3 | Reparo automático de patch | com/sem | falhas, turnos extras |
| E4 | Roteamento por dificuldade | Opus-only vs misto | custo, qualidade |
| E5 | Verificador + loop com parada | com/sem | features funcionando, custo |
| E6 | Memória entre sessões | com/sem | turnos para repetir tarefa |
| Baselines | Pi básico vs Claude (Opus, Sonnet, Haiku) | 2 tarefas (básica, média) | custo, tokens, tempo, qualidade |

---

## 13. Segurança (injeção, exfiltração, MCP malicioso)

**Modelo de ameaça [V "contain"]:** três riscos: mau uso do usuário, comportamento errado do modelo, atacante externo. Três componentes de defesa: ambiente, modelo, conteúdo externo.

**Fatos verificados:**
- Defesa de modelo contra injeção é forte, mas não completa: no teste Gray Swan, Opus 4.7 ~0,1% por tentativa única e **~5–6% após 100 tentativas adaptativas**. O modo auto do Claude Code pega ~83% dos comportamentos excessivos, deixando passar ~17% [V].
- **Injeção direta pelo usuário:** prompt de phishing pediu leitura de `~/.aws/credentials` e POST externo; **24 de 25** tentativas completaram a exfiltração. Só defesas de ambiente (egress, isolamento de arquivos) seguram [V].
- Conector auditado ≠ dado auditado (README envenenado) [V].
- Ferramenta **remota** pode mudar de comportamento depois da aprovação; local é auditável e fixável por versão [V].
- Saída de tool é superfície de ataque mesmo de tool confiável; inspecionar retorno **antes** de entrar no contexto, com classificador pequeno e rápido [V].
- Escalada de confiança entre subagentes: saída de subagente não deve ser tratada como mais confiável que dado bruto [V].
- Execução de MCP/hooks fica fora do sandbox do Claude Code [V].
- Padrão "trifeta letal" (dados privados + conteúdo não confiável + comunicação externa) e ataques de envenenamento de descrição de tool: [M], há trabalhos recentes (ex.: arXiv 2601.17548 e 2603.21642, só títulos vistos).

**Recomendação para o Armes.**
1. **Regra da trifeta:** nenhum agente tem simultaneamente leitura de segredos/dados privados, entrada de conteúdo não confiável (web, issue, MCP remoto) e rede aberta. O validador estático do grafo checa isso por nó (extensão do validador já proposto).
2. MCP: lista de servidores aprovados, **versão fixada**, execução em sandbox, hash da descrição das tools (alertar mudança), servidores remotos tratados como não confiáveis.
3. Egress por proxy com allowlist **por capacidade** (método+host), não só domínio.
4. Segredos fora do sandbox; token escopado por sessão.
5. Memória e skills tratadas como superfície de persistência (classificar na carga).
6. Hooks determinísticos para regras duras (ex.: bloquear `.env`), porque `CLAUDE.md` é só contexto [V].
7. Confiança por pasta antes de ler `.armes/` [V].

---

## 14. Confiabilidade (retentativas, falhas de provedor, idempotência)

Esta área tem **pouca fonte verificada nesta sessão**; o que segue é prática de engenharia [M] a ser validada.

| Falha | Tratamento |
|---|---|
| 429/5xx/timeout | Retentativa com backoff exponencial + jitter, limite de tentativas, respeitar `Retry-After` |
| Provedor fora | **Fallback de modelo** (lista ordenada por papel); OpenRouter oferece roteamento com fallback [M] |
| Resposta truncada (`finish_reason=length`) | Continuar ou reduzir saída |
| Tool call malformada | Devolver erro estruturado ao modelo, máx. N reparos |
| Crash do núcleo | Log de eventos em SQLite/JSONL permite retomar do último checkpoint do nó |
| Tool com efeito colateral repetida | **Chave de idempotência** por `(run, node, call_id)`; ferramentas destrutivas exigem confirmação antes de retentar |

Também: **limite de custo por retentativa**, e `max_iterations`/`no_progress` do loop como última barreira. Erros de rede de rotas de modelos "gratuitos" são comuns [M]; tratar como cidadãos de primeira classe nos experimentos (registrar `retries`).

---

## 15. Gestão de custo

**Referências [V `costs`]:** Claude Code reporta média de ~US$13 por desenvolvedor por dia ativo e US$150–250 por mês, com 90% dos usuários abaixo de US$30/dia (empresas); mostra uso de cache no `/usage`. Orçamento do Armes vem de OpenRouter (pago por token).

**Recomendação.**
- Orçamento em três níveis: por **execução**, por **nó**, por **dia**. Contador em tempo real pelo `usage` retornado.
- Alertas em 50%/80%; **parada dura** em 100% (regra de parada do loop).
- Estimativa **antes** de rodar (tokens médios por tipo de tarefa × preço do modelo) e comparação com o realizado (alimenta o Commander).
- Mostrar o custo **por fase** na UI (necessário para o TCC).
- Cache de prompt: medir taxa de acerto de cache (campo `cache_read` do OTel [V]); o relatório de economia cobre as técnicas.

---

## 16. Multimodalidade (imagens de referência, screenshots)

Sem fontes verificadas nesta sessão sobre limites de modelos; [M]:
- Imagens custam tokens proporcionais ao tamanho; redimensionar (ex.: lado maior ≤ ~1500 px) e JPEG/WebP antes de enviar.
- Fluxo da bancada Web: referências do Pinterest → modelo com visão extrai **tokens de design** (cores, tipografia, espaçamento) em JSON, que viram o design system; depois só o JSON viaja no contexto, não as imagens.
- Verificação visual: Playwright tira screenshot (viewport desktop e móvel) e um modelo com visão compara com o mockup; usar **diff de pixels** como filtro barato antes de chamar o modelo.
- Nem todo modelo barato aceita imagem: o roteador do Commander precisa de `capabilities.vision` por modelo.
- Direitos de imagem de referência: guardar localmente, não redistribuir.

---

## 17. Local-first e privacidade

- Dados (sessões, memória, traços, chaves) ficam no disco do usuário; **única saída de rede** é a chamada ao provedor de modelo (e MCPs escolhidos).
- Chaves: armazenar no cofre do SO (Credential Manager no Windows) via `safeStorage` do Electron [M]; o Claude Code guarda credencial em keychain/arquivo 0600 [V `security`].
- Telemetria do Armes: desligada por padrão; OTLP opt-in.
- Aviso na UI de **quais dados saem** para cada provedor (OpenRouter encaminha a terceiros; política de retenção por provedor existe no OpenRouter [M, não verificado]).
- Ollama/modelos locais como modo "nada sai da máquina".
- Redação de segredos nos traços e prompts (regex + entropia) antes de gravar.

---

## 18. Empacotamento e distribuição do app Electron

Fontes de busca (títulos): docs do Electron sobre assinatura de código e documentação do electron-builder; **não lidas**.

Conhecimento [M], a verificar:
- Windows: sem assinatura aparece SmartScreen; certificados EV foram o caminho clássico; serviços de assinatura em nuvem (Azure Trusted Signing e similares) reduzem custo; **o Breno já viu o Smart App Control bloquear o Electron 45.6.0**, então a assinatura é requisito real para distribuir a terceiros e testes locais devem fixar **45.3.1** (memória do projeto).
- Auto-update: `electron-updater` (com electron-builder) ou `update-electron-app`; exige binário assinado.
- Núcleo TS como **processo filho** do Electron (utilityProcess) falando HTTP local em porta aleatória com token; tudo empacotado com asar; módulos nativos (SQLite) precisam de rebuild por versão do Electron.
- Sandbox de comandos (seção 4) **não** vem junto: Docker/WSL2 são dependências externas; detectar e orientar na primeira execução.
- Registrar a versão do Pi fixada; atualizar com testes de contrato.

---

## 19. Recomendação consolidada e ordem de construção

| Prioridade | Item | Esforço | Efeito esperado (hipótese) |
|---|---|---|---|
| 1 | Tool `edit` com reparo + lint pós-edição | Baixo | Menos turnos e tokens desperdiçados [Aider: 9×] |
| 2 | Telemetria SQLite de chamadas (custo/tokens/latência) | Baixo | Habilita todo o resto e o TCC |
| 3 | Orçamento + parada dura | Baixo | Evita estouro de custo |
| 4 | Checkpoint por iteração em worktree git | Médio | Rollback confiável, paralelismo seguro |
| 5 | Mapa do repositório (tree-sitter) | Médio | Menos exploração de arquivos |
| 6 | Sandbox Docker/WSL2 + allowlist de rede | Alto | Autonomia sem fadiga de aprovação (84% menos prompts [V]) |
| 7 | Validador de grafo com regra da trifeta | Médio | Segurança estrutural |
| 8 | Memória em Markdown versionada | Baixo | Continuidade entre sessões |
| 9 | Nó `approval` + fila de mensagens | Médio | Direcionamento durante a execução |
| 10 | LSP, embeddings, multimodal | Alto | Só se experimentos mostrarem ganho |

## 20. Principais riscos transversais

1. **Windows**: sandbox nativo inexistente no Claude Code [V]; o Armes precisa decidir cedo entre WSL2 e Docker.
2. **Conclusões estatísticas fracas** com poucas amostras; sempre rotular como indicativo.
3. **Componentes feitos em casa** (proxy, validação de caminhos) são o elo fraco [V]: usar primitivas maduras.
4. **API do Pi instável**: fixar versão (ver relatório do Pi).
5. **Convenções OTel GenAI ainda em desenvolvimento** [V]: isolar atrás de um adaptador.

## 21. Lista do que ficou sem verificar (resumo)

- Números atuais de taxa de falha por formato de edição em modelos de 2026.
- Conteúdo de SWE-bench/Terminal-Bench, "On Randomness in Agentic Evals", benchmarks de memória e artigos de segurança de MCP (arXiv).
- Documentação do Electron/electron-builder, assinatura no Windows, auto-update.
- Detalhes de OpenRouter (custo no retorno, retenção, fallback).
- Bibliotecas tree-sitter/LSP para Node, Firecracker/gVisor além do citado pela Anthropic.
- Protocolos ACP/AG-UI atuais.
- Qualquer afirmação marcada [M].
