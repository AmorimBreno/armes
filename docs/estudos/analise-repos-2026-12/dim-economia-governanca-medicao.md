# Dimensão: economia, governança das técnicas/skills e medição do fluxo (evals)

Escopo: como o Armes gasta menos, mantém técnicas e skills saudáveis e prova que o fluxo melhora. Base: código do Armes em `1405cec` (conferido nos pontos citados), relatórios de análise em `scratchpad/analysis/` e repositórios clonados em `scratchpad/repos/` (só lidos). Quando algo é inferência, está marcado como **[inferência]**. Os ids `INC-NN` são os de `inconsistencias-armes.md`.

Premissas que governam tudo abaixo (decisões do dono e lições medidas):
- medir antes de promover, promoção sempre humana;
- regra em prosa no prompt geral não move; regra na descrição da ferramenta moveu (+13); o maior ganho veio do ambiente das ferramentas (v17);
- verificador genérico no fim (v19) dobrou o custo sem discriminar; juiz que só lê texto reprovou 58% das soluções certas;
- podar histórico (+28% a 45%) e mostrar orçamento por turno (2,8x) quebram o cache; classificar dificuldade antes não discrimina (AUC 0,50);
- nível de verificação forte/equilibrada/econômica **perguntado ao usuário**, sem teto de custo fixo;
- memória e mapa reimplementados em TypeScript, sem servidores externos.

---

## 1. Como o Armes trata esta dimensão hoje

### 1.1 Economia: onde o dinheiro vai (estrutura de custo, não medida no app)

O Armes não tem um orquestrador residente como o controlador do Superpowers: as fases são compostas em código (`pedidoDoPasso`, `src/projects/fases.ts`) e cada passo é uma execução nova. Isso elimina por construção a maior fatia de custo do SDD deles. Os centros de custo do Armes, pela leitura do código **[inferência sobre o peso relativo; nada disso foi medido no app desde 08/12, INC-43]**:

| Centro de custo | Evidência | Observação |
|---|---|---|
| Designer e infra-front (papel `planejador`) em heavy | `src/workbench/bancada.ts:24` (`planejador: heavy`), `armes.config.yaml:20-22` (Opus, raciocínio high) | Descoberta inteira no modelo mais caro, sem escolha explícita (INC-41) |
| Verificador de design "mais forte de outro fabricante" por entrega e por tarefa | `src/projects/manager.ts:1730-1756` (ordena heavy primeiro e pega o primeiro), `fases.ts:19` (`MAX_RODADAS = 2`), `fases.ts:172-173` | Até 3 execuções por entrega, relendo tudo a cada rodada (INC-25) |
| Resumo por LLM em todo fim de passo | `src/core/session.ts:810` (frase "Entendi como uma tarefa"), `:865` e `:1387-1426` (`summarize` em medium) | Também nas sessões de bancada, sem valor para o usuário (INC-28) |
| Chefe a cada mensagem e a cada "Aviso do Armes" | `src/core/session.ts:719-724`: prompt = contexto dinâmico + conversa + mensagem; `manager.ts:1066`: `BANCADA_HELP`, `DIAGRAM_HELP`, `ARTEFATO_HELP_BLOCO` vão no prompt, depois do estado | Só o system curto (`chefe.ts:15-27`) é cacheável (INC-37) |
| `read_file` sem teto | `src/agent/tools.ts:187` lê o arquivo inteiro; corte de 30 mil só no bash | Um lockfile entra no histórico e é pago em todo turno seguinte (INC-39) |
| Raciocínio e modelo light divergentes do medido | `profile.ts:28` declara `medium` e não é lido; `armes.config.yaml:27` usa DeepSeek Flash, o bench mediu Haiku | O "padrão medido" não é o que roda (INC-16) |

O que já está certo e precisa ser preservado: prefixo estável real no laço (o bloco dinâmico vai para o fim do histórico, `src/agent/loop.ts:263-270`); poda desligada (`session.ts:1093`, `pruneKeep: 0`); `showBudget` desligado; ordem canônica das ferramentas; snapshots git sombra; um só laço para app e bench.

### 1.2 Medição

- `src/tecnicas/metricas.ts:12-25` e `:65-71`: uma linha por execução com `custo`, `sucesso`, `turnos`, `modelo`, `status` e as técnicas ativas. **Não guarda** tokens de input/output nem leitura/escrita de cache, embora o laço some esses números (`loop.ts:275`) e a sessão os acumule por agente (`session.ts:1209-1216`). `trackAgent` descarta tudo menos custo e turnos (`manager.ts:1404`).
- `sucesso = run.status === "done"` (`manager.ts:1424`): não entram veredito do `check`, rodadas do verificador, "Pedir ajuste", `semAlteracoes` (INC-17). O `check` esgotado devolve `null` e conta como sucesso (INC-04).
- Atribuição contaminada: `verificar-antes-de-parar` é contada como usada sem estar aplicada (`src/ajustes/index.ts:246`, INC-19).
- O `ProjectStore` já guarda tudo o que um KPI de retrabalho precisa (cartões, respostas, "Pedir ajuste", rodadas, retomadas, custo; tabelas em `src/projects/store.ts:176-192`), mas nada vira métrica.

### 1.3 Governança das técnicas e skills

- Registro versionado com tipos extensíveis (`src/tecnicas/registry.ts:15-99`), política de execução zero, manifesto ECC com sha256 (`bancadas/ecc/manifest.json`), 4 técnicas embutidas (`tecnicas/`). Ciclo de promoção descrito em prosa (`docs/TECNICAS.md:71-76`): "use normalmente, compare, promova à mão". Sem ledger, sem pré-registro, sem regra de decisão escrita antes.
- Peças prontas e nunca chamadas: memória do projeto (INC-18), detectores/funil/proteção de testes (INC-40), roteador light-first e `routing:` (INC-41), campo `workflow` (INC-50), corpo das skills (INC-08). A técnica `verificar-antes-de-parar` não tem `comando` (`tecnicas/verificar-antes-de-parar/tecnica.yaml`) e por isso não vira `check` (INC-03). Não existe teste de "fiação".
- Skills ECC: só o índice chega ao agente, com a promessa "peça o conteúdo pelo nome" (`src/workbench/bancada.ts:369`), sem ferramenta para isso (INC-08). Cartões de ~3 KB cada (`wc -c bancadas/ecc/skills/*.md`: 2,7 a 3,2 KB), atribuídos com stack fixa a agentes errados (INC-54).
- Nada mede se uma etapa ou cartão é seguido.

### 1.4 Evals

- `bench/` mede tarefas de código isoladas com testes ocultos (básico, médio, hard, loop, routing, multi, polyglot, vs Claude Code). É sério e tem disciplina (n, IC, contrafactuais em `bench/loop/RESULTADOS.md`).
- A única medida de "saber perguntar" é `tasks/ambig`, saturada (100% para todos).
- Nada mede o produto feito pelo fluxo chefe → bancadas, as perguntas, as correções do usuário ou a continuidade.
- Testes de fluxo usam roteiros (`scriptDriver`, `elenco()` em `test/descoberta-fases.test.ts:33-49`), alguns chamam métodos privados e pulam o parser (INC-42): foi assim que o INC-01 passou.
- CI (`.github/workflows/windows.yml`): typecheck, `npm test` e bench em modo faux. Nenhuma medição com modelo.

**Resumo do estado:** a disciplina de medição que gerou as lições do núcleo (03 a 08/12) parou quando o produto começou. O app atual tem os centros de custo mais caros (heavy na descoberta e na verificação) sem nenhuma régua, e a métrica de técnica mede "terminou", não "ficou bom".

---

## 2. Melhores práticas dos repositórios, comparadas

| Tema | Superpowers | ECC | claude-mem | graphify | karpathy-skills | Melhor para o Armes |
|---|---|---|---|---|---|---|
| Estrutura de custo medida | Decomposição por componente (controlador ~US$ 6-7 de ~13, 46% de turnos sem ferramenta; `docs/superpowers/specs/2026-06-10-strict-cost-sdd-design.md:13-17`); laços de revisão como maior variância; cortes de 20-37% com revisor único, pacote como arquivo, modelo explícito, re-revisão escopada (`2026-06-09-sdd-task-scoped-review-dispatch-design.md`) | Declara custos (santa 2-3x, GAN ~20x), sem medir efeito | Mede limites do host e reproduz o relatório de custo ao centavo; a métrica "tokens economizados" é enganosa e foi rebaixada pelo próprio projeto | Benchmark de 71,5x contra espantalho (`graphify/benchmark.py`); lembretes com orçamento após medir que custavam mais que as consultas (`graphify/cli.py:1300-1306`) | Nada medido | **Superpowers**: é o único que mediu custo por componente com A/B e faixas. O Armes já evita o controlador residente; o que sobra é cortar laços de verificação e passar artefatos como arquivo |
| Modelo por papel | "Baratear mecânica, nunca julgamento"; Haiku revisor pegou 0/10; controlador Sonnet morreu nos gates; turnos vencem preço (barato leva 2-3x turnos) | Modelo mais barato que dê conta, sem medição; roteamento por complexidade | Haiku para o observer | Flash para extração | — | **Superpowers** (guarda de julgamento com evidência). O roteamento prévio do ECC contradiz a AUC 0,50 medida no Armes |
| Cache | Estabilidade da primeira mensagem (83% de reescritas no Pi); bootstrap como mensagem de usuário estável | Contadores por provedor; taxa em tokens separada da taxa em pedidos, denominadores explícitos (`skills/prompt-caching-strategy/SKILL.md:178-180`) | Ordem do prompt troca custo por qualidade (instrução antes = 25% menos observações no DeepSeek) | Cache por hash de conteúdo | — | **ECC** para a métrica; **claude-mem** para o alerta de que a ordem precisa ser medida, não presumida; o Armes já está à frente no prefixo estável |
| Entrega de skills | Skill inteira lida sob demanda; "descrição de ferramenta prevalece sobre instrução de skill" (worktree: 2/6 → 50/50) | Progressive disclosure (só nome e descrição), DAILY/LIBRARY, teto de 10 MCPs | Escada índice → linha do tempo → detalhe, com custo por item na descrição | Saídas em degraus de custo | 600 tokens fixos por pedido | **Superpowers** + lição do Armes: regra checável vai para descrição de ferramenta e checklist do verificador; corpo inteiro no prompt é prosa e precisa de A/B |
| Resumo e contexto | "Cite, não narre"; relatório completo em arquivo | Compactar só em fronteira, aviso uma vez por limiar | Recomeço semeado (auto-clear) em vez de poda | — | — | **claude-mem/ECC**: recomeço semeado na fronteira, nunca poda |
| Governança de skills | TDD para skills (RED com racionalizações literais, cenários de pressão A/B/C); micro-teste com controle, 5+ reps, leitura manual (`skills/writing-skills/SKILL.md:259`, `:300-303`); doutrina forma × falha; teste de tamanho de SKILL.md | skill-comply (3 níveis de prompt, rastro, ordem temporal em código, < 0,6 vira hook; `skills/skill-comply/scripts/grader.py:192`); stocktake com "unmeasured" ≠ saudável (`skills/skill-stocktake/SKILL.md:121`); config-health (regra que nunca dispara); rules-distill | — | — | Quatro princípios sem eval | **Superpowers** para redação (micro-teste) e **ECC** para conformidade e inventário. As duas se complementam: uma mede o texto, a outra mede o comportamento no rastro |
| Promoção | Pré-registro, gates N=5, A/B cego, resultados negativos registrados | Ledger com hipótese única por variante, comparar com o último vencedor aceito, falhas no denominador (`skills/benchmark-optimization-loop/SKILL.md`); pass@k e pass^k (`skills/eval-harness/SKILL.md`) | — | — | — | **ECC** (ledger) + **Superpowers** (pré-registro e registro de negativos) |
| Evals de fluxo | Quorum com usuário simulado (Gauntlet), cenários de defeito plantado, pós-checagens determinísticas | Hidden-intent da GateGuard: usuário simulado só responde o que for perguntado; 0 sessões passaram sem o fato decisivo; confirmatório pré-registrado não confirmou a gate (`docs/gateguard/question-effectiveness.md`) | Juízes calibrados por modelo | Juiz validado contra segundo juiz (kappa 0,81) | — | **ECC** (intenção oculta, com pré-registro) + **Superpowers** (defeito plantado, pós-checagem determinística) |
| Medição honesta | Faixas em vez de pontos após ver variância | "Não medido" explícito | Rótulos Medido/Estimado/Indisponível; custo por resultado concluído (`plugin/skills/agent-cost-report/SKILL.md:34-44`) | Custo sempre visível | Avisa que número não medido é slop | **claude-mem** (rótulos e unidade principal) |

Conclusão da comparação: o **Superpowers** é a melhor referência de método (o que medir, como medir redação, o que cortou custo de verdade); o **ECC** é a melhor referência de instrumento de governança (skill-comply, stocktake, ledger, intenção oculta); o **claude-mem** contribui a disciplina de rótulo da medição e o recomeço semeado; o **graphify** contribui um contraexemplo (benchmark de economia contra espantalho) e o orçamento de lembretes; o **karpathy-skills** não tem nada medido e serve só como alerta de que princípio sem eval é prosa.

A diferença estrutural que muda a tradução: o que o Superpowers resolve com frase obrigatória no despacho (linha `model:`, receita de cinco partes), o Armes resolve com campo e código, porque compõe pedidos em código. Toda proposta abaixo segue essa regra.

---

## 3. Propostas de mudança

Ordem sugerida de execução (dependências): ECON-01 → ECON-20 (linha de base) → ECON-17 → ECON-05, ECON-04, ECON-10 → ECON-12, ECON-15 → ECON-07, ECON-08, ECON-06 → ECON-09 → ECON-03, ECON-02 → ECON-13, ECON-14 → ECON-18 → ECON-19 → ECON-11, ECON-16.

### ECON-01. Medição por execução completa e honesta (schema v2 de `metricas_execucoes`)
- **Problema**: `metricas.ts:65-68` só tem custo, sucesso, turnos, status; `trackAgent` joga fora os tokens (`manager.ts:1404`) que a sessão já tem (`session.ts:1209-1216`); `sucesso` é "terminou" (`manager.ts:1424`, INC-17); atribuição errada de técnicas (INC-19); custo estimado e medido se misturam.
- **Mudança**:
  - `Medicao` ganha `tokensInput`, `tokensOutput`, `cacheLeitura`, `cacheEscrita`, `origemContadores` (provedor e se o custo é medido ou estimado; `usage.estimated` já existe), `veredito` (`pass | fail | inconclusive | sem-check`, do `runCheck` corrigido em INC-04), `rodadasVerificador`, `aprovadoPeloVerificador`, `semAlteracoes`, `ajustesPedidos` (cliques "Pedir ajuste" na fase entregue por esta execução), `classeFalha` (de `src/core/falhas.ts`), `nivelVerificacao` (ECON-09) e uma tabela filha `metricas_agentes` (execução, agente, papel, tier, modelo, tokens, custo, turnos).
  - `sucesso = done && veredito !== "fail" && aprovado !== false`. `medir` (`manager.ts:1408`) lê `usadas` efetivas da sessão (remove a terceira cláusula de `ajustes/index.ts:246`).
  - Resumos (`resumo()` em `metricas.ts:45`) ganham `custoPorSucesso`, `taxaCacheTokens = cacheLeitura / (input + cacheLeitura + cacheEscrita)` e `amostras` por rótulo; sem amostra mostra "não medido", nunca 0.
  - Migração com `ALTER TABLE` tolerante, como já se faz em `store.ts` para `chefe`/`extras`.
- **Origem**: ECC `skills/prompt-caching-strategy/SKILL.md:178-180` (taxa em tokens, denominadores); ECC `skills/skill-stocktake/SKILL.md:121` ("unmeasured"); claude-mem `plugin/skills/agent-cost-report/SKILL.md:34-44` (rótulos, custo por resultado).
- **Tipo**: medicao. **Impacto**: alto (sem isso nenhuma outra proposta é medível). **Esforço**: P.
- **Custo/tokens**: zero de modelo.
- **Como medir**: teste unitário com execução sintética (tokens somados batem com o laço); conferência manual de 5 execuções reais contra o painel do provedor.
- **Dependências**: INC-04, INC-17, INC-19.

### ECON-02. Livro de custo por componente e diagnóstico "por que custou/refez" sem LLM
- **Problema**: não há decomposição como a do Superpowers (controlador, implementadores, revisores, revisão final); o Armes não sabe se o caro é o designer heavy, o verificador heavy, o resumo ou o chefe (seção 1.1). `docs` e bench não cobrem o app.
- **Mudança**: módulo `src/tecnicas/custos.ts` que agrega `metricas_agentes` + `project_events` por projeto, bancada, fase, papel, rodada e "chamadas de serviço" (resumo, chefe, chat global). Relatório determinístico com: participação por papel, custo por entrega aprovada, rodadas por entrega, maiores resultados de ferramenta (do `tool-events`), turnos sem ferramenta (narração), execuções que gastaram e não entregaram (status `done` com `semAlteracoes` ou `veredito=fail`). Exposto em `GET /api/projects/:id/custos` e numa pergunta do chefe ("por que essa bancada custou isso?") que só cita números do relatório.
- **Origem**: Superpowers `skills/diagnosing-superpowers/prompts/cost-and-time.md` e a tabela "where the dollars are" (`2026-06-10-strict-cost-sdd-design.md:13-17`); ECC `ecc-tools-cost-audit` ("gastou e não entregou", corrigir pela ordem do gasto).
- **Tipo**: medicao. **Impacto**: alto. **Esforço**: M.
- **Custo/tokens**: zero (o chefe recebe o relatório pronto, curto).
- **Como medir**: a primeira rodada da linha de base (ECON-20) produz a tabela de participação; a regra de priorização passa a ser "atacar o maior centro de custo primeiro".
- **Dependências**: ECON-01.

### ECON-03. KPI "menos correções" operacional e telemetria do uso real (nível 3)
- **Problema**: o objetivo do dono não tem métrica (INC-17; `armes-historia-testes.md` §6). Rodadas do verificador, "Pedir ajuste", `check` falho, retomadas e paradas existem no SQLite e não são contados.
- **Mudança**: definir em código, por entrega aprovada (fase ou bancada):
  - **KPI principal (proposto, a confirmar)**: correções do usuário por entrega aprovada = "Pedir ajuste" + mensagens do usuário ao chefe classificadas como correção da entrega anterior (heurística determinística: mensagem após aviso de fim que cita a bancada e não é aprovação; amostra rotulada à mão para medir a precisão da heurística) + fases aprovadas reabertas.
  - **Secundários**: rodadas do verificador por entrega; `check` falho ao encerrar; retrabalho em arquivo (arquivos de entregas aprovadas regravados por execuções seguintes, via `git-snapshot.ts:339` diff entre snapshots); perguntas por fase e perguntas reabertas; paradas por motivo; custo por entrega aprovada.
  - Relatório por projeto (`src/tecnicas/retrabalho.ts`) e coluna no painel. Tudo local; texto do usuário não sai da máquina.
- **Origem**: `armes-historia-testes.md` §7 nível 3; Superpowers (métricas de descoberta: enchimento 41 → 23, construção antes da aprovação 4 → 0); ECC GateGuard (classes de falha); `HANDOFF.md` §4.4 do próprio Armes (intervenção do usuário como métrica central).
- **Tipo**: medicao. **Impacto**: alto. **Esforço**: M.
- **Custo/tokens**: zero.
- **Como medir**: estabilidade da métrica em 2 semanas de uso (variância por projeto); precisão da heurística de correção em 50 mensagens rotuladas pelo dono (meta: precisão ≥ 0,8 antes de usar como KPI de promoção).
- **Dependências**: ECON-01, INC-06, INC-36.

### ECON-04. Cache dos agentes mais chamados: chefe com prefixo estável e afinidade de sessão
- **Problema**: o chefe monta um prompt único com estado dinâmico (inclui custo) primeiro e textos fixos depois (`manager.ts:1066`, `session.ts:723`), conversa de 8 falas cortada (`session.ts:354-357`) (INC-37, INC-14). `sessionId` só existe no bench e no demo (`src/agent/live.ts:67`, `src/core/agent-driver.ts:50`); `PiProvider.options()` não passa (`src/providers/pi.ts:153-176`) (INC-38).
- **Mudança**:
  - `systemDoChefe` (`src/projects/chefe.ts:16`) passa a conter `BANCADA_HELP`, `DIAGRAM_HELP`, `ARTEFATO_HELP_BLOCO` e as regras fixas, em ordem estável; `contextText` (`manager.ts:1053`) devolve só estado.
  - `handle` (`session.ts:699`) envia histórico como mensagens (append-only, restaurado da tabela de mensagens ao recriar a sessão) e o bloco de estado **por último**, como o laço já faz (`loop.ts:263-270`).
  - Um `sessionId` por agente e execução (e um fixo por projeto para o chefe) levado no `TurnRequest` até `PiProvider.options()`; a escolha do campo por provedor fica no provedor (Anthropic usa cache explícito; OpenRouter recebe o id de sessão).
- **Origem**: Superpowers (estabilidade da primeira mensagem, bootstrap como mensagem estável); claude-mem (bloco anexável no fim; e o alerta de que ordem troca custo por qualidade); lição do Armes (prefixo estável medido).
- **Tipo**: nucleo. **Impacto**: médio (o chefe é pequeno por chamada, mas é o mais frequente). **Esforço**: M.
- **Custo/tokens**: menos custo por mensagem do chefe a partir da segunda (a conversa passa a ser cacheada); mais tokens brutos de histórico, mas cacheados. **[inferência: o ganho depende do mínimo cacheável de cada modelo e do roteamento do OpenRouter; não conferido para os modelos 5.5]**.
- **Como medir**: `taxaCacheTokens` e custo por mensagem do chefe, 30 mensagens reais antes e depois (ECON-01); acurácia do roteamento do chefe no eval de ECON-18 antes e depois (a mudança de ordem pode mexer na qualidade, como o claude-mem viu).
- **Dependências**: ECON-01, INC-37, INC-38, INC-14.

### ECON-05. Resumo determinístico no lugar do resumo por LLM em cada passo
- **Problema**: todo fim de execução chama `summarize` em medium (`session.ts:865`, `:1387-1426`), inclusive em bancadas, que já têm cartões e resumo montados pelo manager; a frase "Entendi como uma tarefa" vai ao chat (`session.ts:810`; INC-28). O próprio `summarize` já recebe os fatos prontos e só pede ao modelo para reescrevê-los ("use só os dados informados").
- **Mudança**: opção de sessão `resumo: "template" | "llm"`; bancadas e fases usam `template` (texto montado com agentes, modelos, custos, arquivos gravados e resultado, que já está em `demoFacts`); o chat TAREFA também passa a `template`, com o plano aprovado mostrado como está, não parafraseado. A frase inicial sai das sessões de bancada.
- **Origem**: Superpowers ("cite, não narre"; relatório completo em arquivo); ECC (`cost-tracking`: usar o número gravado em vez de recalcular).
- **Tipo**: correcao. **Impacto**: médio. **Esforço**: P.
- **Custo/tokens**: elimina uma chamada medium por passo (num fluxo de front-end com ~6 fases e várias tarefas, dezenas de chamadas por bancada) **[inferência sobre o volume]**.
- **Como medir**: participação das chamadas "Commander" no relatório de ECON-02 antes/depois; nenhuma perda de informação no cartão (checagem por teste: os mesmos campos aparecem).
- **Dependências**: INC-28.

### ECON-06. Modelo por papel com guarda de julgamento, explícito e registrado
- **Problema**: designer/infra-front em heavy por padrão (`bancada.ts:24`), verificador "o mais forte de outro fabricante" (`manager.ts:1736`), Implementer da TAREFA em light com plano em prosa e 12 turnos; raciocínio do perfil ignorado (`profile.ts:28` x `llm.ts:215-220`, INC-16); `routing:` e roteador light-first mortos (INC-41); light do app ≠ light medido.
- **Mudança**:
  - Tabela única `papel → tier` com piso, em `src/workbench/bancada.ts` (`PAPEL_PADRAO` ganha `pisoTier`): verificador e revisor nunca abaixo de medium; planejador medium por padrão com subida para heavy só por escolha do usuário ou pelo nível Forte (ECON-09); implementador medium; tarefas marcadas `mecanica` em `definir_tarefas` podem ir a light.
  - `checarOutroProvedor` escolhe o **medium** de outro fabricante por padrão (heavy só no nível Forte), recusa light, e grava tier e modelo em `EstadoFases.modelos` e em `metricas_agentes`.
  - Raciocínio: aplicar `max(nível, perfil.defaultReasoning)` nos nós com ferramentas, ou remover o campo do perfil e corrigir `test/profile.test.ts:13`. Decisão do dono (pergunta 5).
  - Remover o bloco `routing` de `armes.config.yaml:106-109` e mover `src/commander/router.ts`/`llm-classifier.ts` para biblioteca do bench (não escalar por classificação prévia; AUC 0,50).
- **Origem**: Superpowers `2026-06-10-strict-cost-sdd-design.md` (L2 controlador barato morreu nos gates; L3 Haiku pegou 0/10; "turnos vencem preço"); `2026-06-09-...` It. 1 (piso mid-tier: −29% tokens).
- **Tipo**: nucleo. **Impacto**: alto. **Esforço**: M.
- **Custo/tokens**: descoberta em medium deve cortar o maior centro de custo **[inferência; precisa de ECON-20]**; o piso evita "economizar" no verificador e pagar em retrabalho.
- **Como medir**: braços no nível 2 (ECON-19): designer heavy x medium com o mesmo brief (KPI de correções, nota de design pelo dono, custo); banco de defeitos plantados (ECON-18) com verificador medium x heavy x light (pegos e falsos rejeites). Só promover o que não piorar o KPI.
- **Dependências**: ECON-01, ECON-18, INC-16, INC-41, INC-25.

### ECON-07. Entrega das skills: regra checável onde funciona, corpo só se medir ganho
- **Problema**: o agente recebe "peça o conteúdo pelo nome" sem ferramenta (`bancada.ts:369`, INC-08); `SkillLoader.load()` existe e não é chamado (`src/workbench/loader.ts:150`); cartões atribuídos com stack errada (INC-54). Colocar o corpo inteiro no system é prosa no prompt, exatamente o canal que não moveu no bench.
- **Mudança** (em três braços, medidos antes de escolher):
  1. **Já (correção)**: trocar o texto do índice para não prometer leitura; revisar atribuições (INC-54).
  2. **Braço D, hipótese principal**: destilar de cada cartão as regras checáveis (por exemplo, do 08: `catch {}` mudo, `as any`, stub disfarçado) para a descrição de `write_file`/`edit_file` do agente dono (via `tool-perfil` por bancada, sem tocar o perfil v17 global) e para o checklist do verificador/revisor da bancada. Orçamento de caracteres por descrição testado em CI.
  3. **Braço B, comparador**: corpo dos até 2 cartões do agente no system (estável e cacheável; ~1,5 mil tokens), com teto `MAX_SKILL_CHARS`.
  4. **Braço C**: ferramenta `ler_skill(nome)` com resultado como `toolResult` (não mexe no prefixo); só se D e B não ganharem.
  - Progressive disclosure que já funciona (guias por fase injetados por código em `pedidoDaFase`) fica como está, com teste de tamanho (ECON-15).
- **Origem**: Superpowers (descrição de ferramenta prevalece sobre instrução de skill: worktree 2/6 → 50/50; teste de tamanho de SKILL.md); ECC (progressive disclosure, DAILY/LIBRARY); lição do Armes (+13 na descrição de ferramenta).
- **Tipo**: ferramenta. **Impacto**: médio. **Esforço**: M.
- **Custo/tokens**: D acrescenta poucas centenas de tokens fixos e cacheados; B ~1,5 mil fixos cacheados; C custa um turno extra por leitura (o turno relê todo o contexto).
- **Como medir**: conformidade por cartão no rastro (ECON-14) e defeitos plantados de código pegos (ECON-18), por braço; custo por execução.
- **Dependências**: INC-08, INC-54, ECON-14, ECON-15.

### ECON-08. Pacote de diff como arquivo e re-verificação com escopo
- **Problema**: o verificador relê a entrega inteira a cada rodada (`fases.ts:162-173`, pedido em `:279`); o parecer sem severidade mantém "corrigir" por qualquer item; é o "motor de churn" que o Superpowers mediu como maior variância de custo. `diffSnapshot` existe e não é usado (`src/workbench/git-snapshot.ts:339`).
- **Mudança**:
  - Antes do passo `autor` de uma tarefa, gravar a base (hash do snapshot); no passo `verificar`, gerar `.armes/pacotes/<bancada>-<base7>..<head7>.diff` (stat + `diff -U10`), com guardas (base ancestral, faixa não vazia). `PedidoFase` ganha `pacote` e o pedido diz para lê-lo uma vez.
  - Parecer com severidade (por ferramenta com esquema, proposta da dimensão de verificação): só GRAVE/IMPORTANTE abrem rodada; MENOR vai para "Pendências menores" no plano.
  - Passo `reverificar` na rodada ≥ 1: recebe a lista anterior e o diff da correção; responde RESOLVIDO/NÃO por item; achados fora do diff não reabrem o laço.
- **Origem**: Superpowers `2026-06-09-sdd-task-scoped-review-dispatch-design.md` (It. 3: diff como arquivo, −37% tokens, −27% US$; revisor final de 33 para 6 turnos com pacote; re-revisão escopada).
- **Tipo**: fase-bancada. **Impacto**: alto. **Esforço**: M.
- **Custo/tokens**: menos turnos do verificador por entrega e menos rodadas; git local custa zero.
- **Como medir**: no banco de defeitos plantados (ECON-18) e no nível 2: turnos e tokens do verificador por entrega, rodadas até aprovar, itens novos por rodada que não estavam no parecer anterior (churn), defeitos pegos.
- **Dependências**: INC-05, INC-06, ECON-01.

### ECON-09. Níveis de verificação forte/equilibrada/econômica: definição precisa, pergunta estruturada e custo medido por nível
- **Problema**: decidido em 16/12, sem código. Hoje o padrão efetivo do front-end (verificador heavy por entrega e por tarefa, 2 rodadas) é o mais caro, e as bancadas finas não têm verificação nenhuma (INC-02, INC-03).
- **Mudança**:
  - **Onde e quando perguntar**: em código, não em prosa do chefe. Em `startBench` (`manager.ts`), se o projeto não tem `verificacao` e a bancada grava código ou artefato, o manager abre um cartão do tipo pergunta antes de rodar: uma pergunta, 3 opções, "Equilibrada" marcada como recomendada, cada opção com a lista do que roda e, quando houver dados, o custo medido por entrega nas execuções anteriores (sem teto). Resposta grava `ProjectRow.verificacao`. Se o chefe iniciou a bancada, a resposta chega pelo mesmo repasse de cartões (depende de INC-01).
  - **Por bancada**: `bancada.yaml` pode declarar `verificacaoRecomendada` (a definição reutilizável só recomenda); a escolha fica na referência da bancada no projeto (`BenchRow.verificacao`, payload de `project_benches`). O manager só pergunta de novo se a recomendação da bancada for mais forte que o nível do projeto (por exemplo, publicação). O usuário muda a qualquer momento pelo chat (campo `verificacao` no bloco `bancada`) ou pelo painel; a mudança vale a partir da próxima execução (não muda o prefixo de uma execução em curso).
  - **O que roda** (cada nível é uma técnica `fluxo` versionada, `tecnicas/verificacao-<nivel>/`, para ser medida e ajustada):

| Mecanismo | Econômica | Equilibrada (recomendada) | Forte |
|---|---|---|---|
| Portas determinísticas: `check` do projeto detectado (test/typecheck/build), veredito pass/fail/inconclusive, hash de testes protegidos, deriva de escopo x `gravarEm`, parecer ilegível = corrigir, tarefa reprovada não vira feita | sim | sim | sim |
| Testes | suíte do projeto 1 vez ao fim da tarefa | suíte ao fim de cada tarefa | suíte ao fim de cada tarefa + teste novo falha antes e passa depois (correção de bug) |
| Verificador de outro provedor (design e, onde houver contrato, código) | só ao fim da fase, medium, 0 rodada automática (achados vão ao cartão) | ao fim da fase e nas tarefas marcadas `julgamento`, medium, 1 rodada + 1 re-verificação escopada (ECON-08) | toda entrega e toda tarefa, heavy, até 2 rodadas com re-verificação escopada |
| Revisor de código anti-slop (cartão 08) sobre o pacote de diff | não | 1 passada ao fim da implementação da bancada, medium | por tarefa de julgamento + revisão final da bancada em heavy |
| Checagem do construtor antes de `definir_tarefas` | não | não | sim |
| Modelo do planejador | medium | medium | heavy |

  - Regras fixas em todos os níveis: verificador nunca em light; nenhum nível desliga as portas determinísticas (economia não é aceitar falha silenciosa).
  - O conteúdo da tabela é **hipótese**: entra como técnica versão 1, e só muda de padrão com ledger (ECON-12) e dados do nível 2 (ECON-19).
- **Origem**: decisão do dono; Superpowers (piso de julgamento; revisão de documento em laço sem ganho); ECC (cerimônia por faixa); `graphify-conceito.md` §8.4 e `claudemem-recuperacao.md` R6 (propostas de tabela por nível).
- **Tipo**: workflow. **Impacto**: alto. **Esforço**: M.
- **Custo/tokens**: Econômica fica próxima do custo das portas (CPU) mais um verificador medium por fase; Forte é aproximadamente o custo atual do front-end; Equilibrada fica no meio **[inferência; medir]**.
- **Como medir**: nível 2 (ECON-19) com os três níveis nos mesmos briefs: KPI de correções (ECON-03), defeitos que chegaram ao usuário, custo por entrega aprovada. O cartão passa a mostrar esses números por nível.
- **Dependências**: ECON-01, ECON-08, ECON-06, INC-01, INC-02, INC-03, INC-04.

### ECON-10. Tetos de leitura e saída em todas as ferramentas
- **Problema**: `read_file` lê inteiro (`tools.ts:187`), MCP também **[inferência pelo mesmo laço]**; corte e spill só no bash (INC-39); `.scratch/` não vai para o `.gitignore` (INC-58).
- **Mudança**: `read_file` com `offset`/`limit` e teto padrão (por exemplo 2.000 linhas ou 30 mil caracteres, o mesmo `truncateChars`), aviso no próprio resultado ("arquivo com N linhas; use offset/limit") e spill em `.scratch/`; o mesmo `truncateChars` + spill aplicado a todo `toolResult` (MCP, `rodar_comando`). A regra de uso vai na descrição do `read_file` (canal medido). `ensureGitignore` (`manager.ts:2585-2596`) acrescenta `.scratch/`.
- **Origem**: claude-mem (tetos rígidos por resposta, 32/128/256 KB); ECC (tetos de 5 mil por observação, 500 linhas por análise); graphify (orçamento na própria saída com aviso "use --budget").
- **Tipo**: ferramenta. **Impacto**: médio. **Esforço**: P.
- **Custo/tokens**: evita arquivos grandes no histórico, que são pagos em todo turno seguinte (como leitura de cache, mas ainda pagos).
- **Como medir**: maior `toolResult` por execução (ECON-02) e custo por execução nas tarefas do bench que tocam arquivos grandes; acerto inalterado no bench (rodar `tasks` + `multi` com v17 e v17+teto).
- **Dependências**: INC-39, INC-58.

### ECON-11. Recomeço semeado na fronteira, nunca poda
- **Problema**: não há compactação no laço real; execuções longas (designer com até 60 turnos) podem estourar a janela; a poda existe mas foi medida como cara e está desligada (`session.ts:1093`).
- **Mudança**: no laço (`src/agent/loop.ts`), quando o contexto real (input + leitura + escrita de cache do último turno) passar de um limiar da janela do modelo (técnica `recomeco-semeado`, padrão 70%), injetar **uma vez**, no fim do histórico, a ordem de gravar o handoff no plano (objetivo, estado, tentativas falhas, próximo passo) e encerrar com `pausa_checkpoint`. O manager abre uma execução nova com o mesmo system + plano + "continue do próximo passo". Sem gravação, não recomeça; se a nova já nasce acima do limiar, desliga.
- **Origem**: claude-mem `src/mods/auto-clear/controller.ts` (recomeço semeado); ECC `skills/strategic-compact/SKILL.md` (contexto real como sinal, aviso uma vez, compactar em fronteira).
- **Tipo**: nucleo. **Impacto**: médio. **Esforço**: M.
- **Custo/tokens**: uma escrita de cache nova por recomeço, contra os +28% a 45% medidos da poda.
- **Como medir**: tarefas longas do bench (`multi`) e fases de descoberta reais: custo total, sucesso, repetição de tentativa falha após o recomeço; frequência real de recomeços (se for ~0, a técnica fica desligada).
- **Dependências**: ECON-01.

### ECON-12. Ledger de promoção com pré-registro, falhas no denominador e pass^k
- **Problema**: o ciclo de `docs/TECNICAS.md:71-76` não exige hipótese nem regra de decisão escrita antes; comparação é contra "a anterior", não contra o último vencedor aceito; resultados negativos do bench ficam espalhados em `RESULTADOS.md` e já houve recomendação superada voltando (INC-64).
- **Mudança**:
  - Cada técnica ganha `tecnicas/<id>/ledger.yaml` (só acréscimo): hipótese única, braço controle, amostra e regra de decisão escritas **antes**, versões, resultado em faixa (com n e IC), falhas e timeouts contados, decisão (promover, recusar, inconclusivo) e assinatura humana.
  - `PATCH /api/tecnicas/:id` que muda versão padrão ou `ativa` de técnica embutida exige um id de entrada de ledger com decisão "promover" (gate em código; o usuário ainda pode ligar e desligar técnicas próprias livremente).
  - Arquivo `docs/NEGATIVOS.md` gerado dos ledgers: o que foi medido e recusado (poda, showBudget, v18, v19, classificar antes, juiz textual), para não repropor. Os docs de recomendação superados ganham carimbo "superado por" (INC-64).
  - Para perfis e fluxos que viram padrão: pass^3 nas tarefas críticas do bench (regressão) e pass@3 nas de capacidade.
- **Origem**: ECC `skills/benchmark-optimization-loop/SKILL.md` (ledger, último vencedor aceito, falhas no denominador), `skills/eval-harness/SKILL.md` (pass@k, pass^k); Superpowers (pré-registro, "inconclusivo por zero é uma parada", resultados negativos registrados); GateGuard (confirmatório pré-registrado).
- **Tipo**: medicao. **Impacto**: alto (é a forma operacional de "medir antes de promover"). **Esforço**: P.
- **Custo/tokens**: processo; zero de modelo.
- **Como medir**: nenhuma mudança de padrão sem ledger (teste de CI que confere que toda técnica embutida com versão > 1 tem entrada "promover").
- **Dependências**: ECON-01.

### ECON-13. Micro-testes de redação com controle, doutrina forma × falha e TDD de prompts com cenários de pressão
- **Problema**: mudanças de prompt de bancada e do chefe entraram sem medição desde 08/12 (`armes-historia-testes.md` §6); os prompts acumulam "não..." de vários tipos (INC-29, INC-30, INC-31, INC-52); o bench completo custa caro para testar uma frase.
- **Mudança**:
  - `bench/micro/` (TypeScript, `tsx`): runner que recebe variante de texto, cenário (o contexto real em que o texto vai viver: o pedido montado por `pedidoDoPasso` ou `contextText`), número de repetições (≥ 5), extrator de placar por regex e grava todas as amostras para leitura manual. Braço controle sem a orientação é obrigatório; se o controle não falha, o runner encerra com "nada a corrigir".
  - Doutrina escrita em `docs/TECNICAS.md` como checklist de revisão de texto: falha de disciplina → regra de tropeço com tokens concretos; forma errada da saída → receita positiva ou campo obrigatório; elemento omitido → campo obrigatório na ferramenta; sem cláusulas de nuance; empate fica com o texto mais curto. Auditoria inicial dos "não..." em `bancadas/*/bancada.yaml` e nas descrições de `fases.ts`, cada um classificado e só mudado com micro-teste.
  - Cenários de pressão (para regras de disciplina como "suíte do projeto verde antes de concluir"): 3+ pressões combinadas e escolha forçada A/B/C, guardados em `bench/micro/pressao/` **fora** de `bancadas/` (para não serem carregados junto com a bancada).
- **Origem**: Superpowers `skills/writing-skills/SKILL.md:259` (proibição sai pela culatra em problema de forma), `:300-303` (controle, 5+ reps, variância como métrica), `references/testing-skills-with-subagents.md` (cenários de pressão); a remoção dos cenários de dentro das skills (v7.0.2).
- **Tipo**: medicao. **Impacto**: médio. **Esforço**: M.
- **Custo/tokens**: US$ 0,15-0,30 por amostra no Superpowers; no Armes, com modelo médio e contexto de um passo, estimo poucos dólares por pergunta de redação **[inferência]**. Tende a encurtar os prompts (menos tokens fixos).
- **Como medir**: é o instrumento; cada mudança de prompt de bancada ou descrição de ferramenta anexa o resultado ao ledger (ECON-12).
- **Dependências**: ECON-12.

### ECON-14. Conformidade de etapas e cartões medida pelo rastro tipado
- **Problema**: não se sabe quais etapas e cartões são seguidos; a lição "prosa não move" foi medida no laço de código, não nas bancadas.
- **Mudança**: `bench/conformidade/` com specs escritas à mão por bancada e cartão (3 a 7 passos observáveis com ordem), por exemplo: API grava `openapi/**` antes de `src/routes/**`; teste rodado depois da última edição; designer chama `apresentar_artefato` antes de `concluir_fase`; migração com reversão (cartão 07). A classificação é **determinística** sobre os eventos tipados de `src/core/tool-events.ts` (nome da ferramenta, caminho, comando), sem LLM classificador; o avaliador temporal é um porte em TS da lógica de `grader.py` (rebaixa em cascata o passo cujo pré-requisito falhou). Cada cenário roda em 3 níveis de prompt (apoio, neutro, concorrente). Regra de decisão: passo < 0,6 no neutro vira gate em código ou frase na descrição da ferramenta (nunca mais prosa no prompt). Taxa de conformidade vira coluna da técnica.
- **Origem**: ECC `skills/skill-comply/` (`prompts/spec_generator.md`, `scenario_generator.md`, `scripts/grader.py:192`, limiar 0,6).
- **Tipo**: medicao. **Impacto**: médio. **Esforço**: M.
- **Custo/tokens**: classificação grátis; 3 execuções curtas por cenário, sob demanda e quando o sha256 do cartão muda.
- **Como medir**: a própria taxa, por versão de técnica e por braço de ECON-07.
- **Dependências**: ECON-01, ECON-12.

### ECON-15. Higiene contínua: teste de fiação, inventário (stocktake), contador de disparos e tamanho de prompts
- **Problema**: cinco peças prontas e nunca chamadas (INC-18, INC-40, INC-41, INC-50, INC-08) e uma técnica contada sem agir (INC-19) mostram que nada no processo pega "pronto mas desligado"; lista de bloqueio duplicada (INC-60); cartões atribuídos que não fazem sentido (INC-54); prompts e guias entram em todo passo sem teto.
- **Mudança**:
  - **Teste de fiação** (`test/fiacao.test.ts`, US$ 0): usa a API do compilador TypeScript (já é devDependency) para listar exports de `src/**` sem nenhum importador em `src/` fora de `test/`; falha com a lista, exceto os marcados em `test/fiacao.permitidos.json` com motivo ("biblioteca do bench", "compatibilidade de cartões antigos").
  - **Teste de referências**: toda skill citada em `bancadas/*/bancada.yaml` existe no manifesto; todo guia citado existe; `gravarEm` não contradiz texto do prompt (regex simples); `ECC_BLOCKLIST` igual nos dois lugares (INC-60).
  - **Teste de tamanho**: prompt de agente + guias de cada fase + descrições de ferramentas abaixo de um teto por passo (registrado e ajustável só com ledger).
  - **Contador de disparos**: cada técnica registra por execução quantas vezes agiu (empurrão emitido, gate que recusou, check rodado); técnica ativa com zero ações em N execuções aparece como candidata a revisão.
  - **Stocktake** sob demanda (`npm run tecnicas:stocktake`): coleta determinística (hashes, amostras, disparos, conformidade), um lote leve de LLM com veredito Manter/Melhorar/Atualizar/Aposentar/Fundir e justificativa autossuficiente, e o humano aprova item por item; aposentar = `ativa: false` com entrada no ledger. Dado ausente aparece como "não medido".
- **Origem**: ECC `skills/skill-stocktake/SKILL.md` ("unmeasured" nunca é motivo para aposentar), `skills/config-health/SKILL.md` (regra que nunca dispara), `scripts/lib/skill-evolution/health.js` (painel verde porque o gravador nunca era chamado, #2463); Superpowers `tests/skill-size/test-skill-size.sh`, `tests/skill-layout/`.
- **Tipo**: medicao. **Impacto**: médio. **Esforço**: P (testes) / M (stocktake).
- **Custo/tokens**: zero na CI; um lote leve por ~20 itens no stocktake.
- **Como medir**: número de exports órfãos (meta: só os permitidos); técnicas "não medidas" caindo; tamanho do prefixo por agente.
- **Dependências**: ECON-01, ECON-12.

### ECON-16. Lições do projeto com aprovação humana, sem observer
- **Problema**: correções do usuário e reprovações repetidas do verificador se perdem entre projetos; não há caminho medido para uma lição virar regra.
- **Mudança**: no fim de cada execução de bancada, coleta determinística de sinais já estruturados (respostas a `perguntar`, "Pedir ajuste" com comentário, itens do parecer do verificador, falhas de `falhas.ts`, rodadas repetidas). Item que aparece 3+ vezes no projeto vira **proposta pendente** em `plano/licoes.yaml` no formato gatilho, ação ("da próxima vez que eu vir X, faço Y"), evidência (ids dos eventos), escopo. Um passo light só redige a proposta a partir desses sinais (menos de 2 mil tokens de entrada); nada entra em vigor sem aprovação no cartão. Aprovada, a lição vira item do checklist do verificador da bancada ou frase na descrição de uma ferramenta, como **nova versão da técnica** (ECON-12). Promoção da lição do projeto para a definição da bancada exige ocorrer em 2+ projetos e aprovação.
- **Origem**: ECC continuous-learning v2 (instincts com 3+ ocorrências, escopo de projeto, growth-log), `conversation-analyzer` + `hookify` (regra só com aprovação); a análise `ecc-skills-contexto-economia.md` §8.4.
- **Tipo**: tecnica. **Impacto**: médio. **Esforço**: M.
- **Custo/tokens**: uma chamada light por execução de bancada com proposta (nenhuma quando não há sinal); injeção estável (lista ordenada por id, não quebra cache).
- **Como medir**: reincidência do mesmo item do verificador em projetos seguintes; KPI de correções por fase antes/depois da lição aprovada.
- **Dependências**: ECON-03, ECON-12, INC-36.

### ECON-17. Eval nível 0: contrato do fluxo determinístico na CI (US$ 0)
- **Problema**: testes de fluxo chamam métodos privados e pulam o parser (INC-42); o INC-01 passou por isso; as aprovações silenciosas (INC-04, INC-05, INC-06) e as paradas sem aviso (INC-21) não têm teste.
- **Mudança**:
  - Testes só pela porta pública (`m.send`, `m.decide`), com o chefe do demo (`src/core/demo.ts`, `demoBancadaReply`) estendido para emitir `aprovar`/`resposta` quando há "Aprovação aberta"/"Pergunta aberta".
  - Invariantes conferidos depois de cada teste de fluxo e num fuzz de sequências (`send`, `decide`, parar, reiniciar, restaurar snapshot): todo cartão aberto tem bancada `waiting`; nenhuma tarefa `feita` sem parecer aprovado ou marca de reprovação; o pedido que entra em `iniciarPedidos` é igual ao que `extrairBancadas` produziu; custo não duplica no reinício; nenhuma execução `done` com `check` reprovado conta como sucesso.
  - Replays: respostas reais do chefe gravadas (com consentimento, locais) viram fixtures de regressão do parser.
- **Origem**: `armes-historia-testes.md` §7 nível 0; Superpowers (gates estáticos na CI pública, vivos manuais).
- **Tipo**: medicao. **Impacto**: alto. **Esforço**: M.
- **Custo/tokens**: zero.
- **Como medir**: os testes falham hoje nos INC citados e passam depois das correções.
- **Dependências**: INC-01, INC-04, INC-05, INC-06, INC-21, INC-42.

### ECON-18. Eval nível 1: componentes com modelo barato (roteamento do chefe, defeitos plantados, banco rotulado de design)
- **Problema**: não há medida de acerto do chefe com modelo real (INC-42); o verificador de design aprova/reprova sem calibração (INC-25); a escolha de tier do verificador (ECON-06) e os braços de ECON-07 não têm régua.
- **Mudança**:
  - `bench/chefe/`: 40 a 60 situações (contexto gerado por `contextText` + mensagem), cada uma com a ação esperada (responder, ajuste, aprovar, responder opção X, iniciar Y, TAREFA, diagrama). Métrica: acurácia por classe e custo. Braços: protocolo atual (bloco em texto) x ferramenta com regras na descrição.
  - `bench/verificadores/`: artefatos com defeitos plantados (slop de design: lorem, gradiente padrão, cores fora dos tokens, botão sem handler; slop de código: `catch {}` mudo, teste sem asserção, stub disfarçado) **e** artefatos limpos. Métricas: pegos na severidade certa, falso rejeite, custo e turnos, por modelo e tier do verificador e por formato de parecer. N=5 por célula, como os gates do Superpowers.
  - **Banco rotulado de design**: 10 a 15 pares cegos rotulados pelo dono (bom, genérico, com slop) para calibrar a regra "nota ≥ 4" e medir concordância do verificador com o dono (kappa).
- **Origem**: Superpowers (`spec-reviewer-catches-planted-flaws`, `code-review-catches-planted-bugs`, gates N=5, pós-checagem determinística); ECC/graphify (juiz validado contra segundo juiz); `HANDOFF.md` §4.5 do Armes (10 a 15 pares cegos).
- **Tipo**: medicao. **Impacto**: alto. **Esforço**: M.
- **Custo/tokens**: menos de US$ 1 a 5 por rodada com modelos baratos para o chefe; verificadores medium/heavy elevam a rodada de defeitos plantados **[inferência]**.
- **Como medir**: é o instrumento; decisões de ECON-06, ECON-07 e ECON-08 saem daqui.
- **Dependências**: ECON-01, ECON-12, ECON-17.

### ECON-19. Eval nível 2: intenção oculta e produto inteiro com usuário simulado
- **Problema**: nada mede "tirar todas as dúvidas" (só `tasks/ambig`, saturada) nem o produto final com menos correções; braços como contrato primeiro (INC-10), verificador nas bancadas finas (INC-02) e níveis de verificação (ECON-09) não têm como ser decididos.
- **Mudança**:
  - `bench/intencao/`: cenários com prompt de ticket comum (sem sinalizar a ambiguidade), um fato decisivo que só o usuário simulado conhece (contratos externos: fuso, dialeto, idempotência, retenção, moeda) e grader oculto. O simulador (modelo barato) responde à ferramenta `perguntar` **só o que foi perguntado** e devolve os ids dos fatos revelados. Classes: working, lucky, silence-hole, targeting-hole, follow-through-hole. Pré-registro de hipótese, amostra e regra de parada; McNemar pareado. Graders conferidos antes de gastar (referência = 1; ingênuo e chamarizes < 1).
  - `bench/produto/`: 3 a 5 briefs escolhidos pelo dono, persona simulada com preferências escondidas, rodando chefe e bancadas reais via API do núcleo numa pasta temporária, com teto de US$ e tempo por rodada (teto do experimento, não do produto). Métricas do produto: testes de aceitação ocultos (Playwright no app gerado), build e testes do próprio projeto, axe, consistência plano↔código (tokens do design system usados, rotas do contrato presentes e consumidas). Métricas do processo: KPI de correções (ECON-03), perguntas e perguntas redundantes, rodadas do verificador, estados presos, custo por fase. n ≥ 3 por brief e braço.
- **Origem**: ECC `docs/gateguard/question-effectiveness.md` (hidden-intent: 0 sessões passaram sem o fato decisivo; o confirmatório pré-registrado não confirmou a gate; +35% a 45% de custo da gate); Superpowers (Quorum com usuário simulado, pós-checagens determinísticas); `armes-historia-testes.md` §7 nível 2; `bench/vs-claude-code/RODADAS.md:55` (família B nunca feita).
- **Tipo**: medicao. **Impacto**: alto. **Esforço**: G.
- **Custo/tokens**: intenção oculta com executor e simulador baratos, ~US$ 1 a 3 por 48 sessões **[inferência do relatório ECC]**; produto US$ 3 a 10 por rodada (`armes-historia-testes.md` §7), precisa de ok do dono.
- **Como medir**: é o instrumento de promoção das mudanças de fluxo (perguntas, níveis, contrato primeiro, bancadas finas com verificação).
- **Dependências**: ECON-01, ECON-03, ECON-12, ECON-17, INC-09.

### ECON-20. Linha de base do app atual antes de mudar o fluxo
- **Problema**: nenhuma medição do app desde 08/12 (INC-43); os números do README são do bench com Haiku, e o app usa outro light (INC-16); sem linha de base, nenhuma proposta acima pode ser promovida.
- **Mudança**: bateria mínima, congelada e versionada em `bench/app/`: 1 TAREFA e 1 bancada front-end completa (brief fixo, respostas de cartão roteirizadas ou pelo simulador de ECON-19), 1 bancada fina (API), com os modelos configurados no app de verdade; 3 repetições. Grava tudo pelo schema de ECON-01 e produz a tabela de ECON-02 (participação por papel), o KPI de ECON-03 (com o roteiro como "usuário") e a taxa de cache. Corrigir antes só o que contamina a medição (INC-04, INC-17, INC-19).
- **Origem**: princípio do próprio Armes (`README.md:140`, "portar a v17 e medir de novo"); Superpowers (baseline antes de cada degrau da escada de custo).
- **Tipo**: medicao. **Impacto**: alto. **Esforço**: M.
- **Custo/tokens**: o de 3 execuções completas por braço (precisa de ok do dono; ordem de dezenas de dólares no total **[inferência]**).
- **Como medir**: é a régua; toda proposta de custo é comparada com esta linha.
- **Dependências**: ECON-01, INC-04, INC-17, INC-19.

---

## 4. O que NÃO trazer, e por quê

| Item | Origem | Por que não |
|---|---|---|
| Observer em segundo plano lendo todas as chamadas de ferramenta | claude-mem, ECC CLv2 | Custo contínuo sem efeito medido; o ECC deixa desligado e não funciona em Windows nativo; grava entradas/saídas (privacidade). ECON-16 obtém o mesmo de sinais estruturados |
| Métrica "tokens economizados" (custo de produzir a nota menos custo de lê-la) | claude-mem `TokenCalculator.ts` | Não mede a sessão principal nem qualidade; o próprio projeto rebaixou a afirmação |
| O benchmark de 71,5x como justificativa do mapa | graphify `benchmark.py` | Compara com ler o corpus inteiro a cada pergunta (espantalho), exclui perguntas sem resposta, não mede qualidade. O mapa nativo, se vier, é medido contra grep + leitura dirigida |
| Roteamento por classificação prévia de complexidade | ECC `cost-aware-llm-pipeline`, prompt-optimizer | AUC 0,50 medida no Armes |
| Revisor ou verificador em modelo barato para economizar | tentação geral | Superpowers: Haiku pegou 0/10 e advogou pelos defeitos; controlador Sonnet entregou o defeito em 4/5 |
| Controlador LLM despachando cada passo | Superpowers SDD | É a metade do custo deles; o Armes compõe em código e deve continuar assim |
| Laço de revisão de documento (plano/spec) por subagente | Superpowers (v5.0.6) | Dobrava o tempo sem ganho; coerente com a v19 |
| Avisos de orçamento, contexto ou custo a cada turno | ECC token-budget-advisor, context-budget | 2,8x o custo medido no Armes; aviso só uma vez, no fim do histórico (ECON-11) |
| Poda ou resumo dentro do laço | vários | +28% a 45% medidos; usar recomeço semeado (ECON-11) |
| Classificador LLM do skill-comply | ECC | O Armes tem eventos tipados; classificação determinística é grátis e reprodutível (ECON-14) |
| Autoavaliação do agente como nota | ECC `agent-self-evaluation` | O próprio ECC se contradiz (GateGuard diz que autoavaliação sempre aprova); juiz textual reprovou 58% das certas no Armes |
| Gate genérico antes de editar (GateGuard) | ECC | Medido pelo próprio ECC: sem ganho confirmado, +35% a 45% de custo |
| Confiança numérica fina calculada por LLM para lições | ECC CLv2 | Precisão falsa; o decaimento nem está em código lá. Contagem de ocorrências + aprovação humana (ECON-16) |
| Tom "EXTREMELY IMPORTANT" e princípios de persuasão no prompt | Superpowers `using-superpowers`, `persuasion-principles.md` | É gatilho de skill em harness alheio; prosa forte no prompt geral não moveu no Armes; só entra se ganhar em micro-teste (ECON-13) |
| Os quatro princípios do karpathy-skills como texto fixo no system | karpathy-skills `CLAUDE.md` | ~600 tokens por pedido, sem eval; o que for checável vira campo ou porta (por exemplo, escopo do diff) |
| Executar scripts, hooks ou instaladores dos repositórios (Python, Bun, Chroma) | todos | Política de execução zero e decisão do dono (reimplementar em TS) |
| Pedir em prosa para agrupar chamadas em paralelo ou rodar revisões em segundo plano | Superpowers (testado e recusado) | 0 mensagens agrupadas com ou sem orientação; ganho abaixo do ruído |
| Números de economia sem experimento (50%+, 95%+, 85-90%) | ECC, claude-mem | Não medidos; não servem de base para promoção |

---

## 5. Riscos e perguntas em aberto

### Riscos
1. **Amostra pequena no uso real.** O dono é o principal usuário; a telemetria (ECON-03) terá poucas entregas por semana. Mitigação: decidir com faixas e com o nível 2 (ECON-19), nunca com média de poucos casos; o Superpowers viu variância de 44 a 57 minutos na mesma configuração.
2. **Goodhart no KPI.** "Menos correções" pode cair porque o agente pergunta demais antes, ou porque aceita menos ajustes. Mitigação: sempre ler o KPI junto com perguntas por fase, perguntas redundantes e qualidade do produto (testes ocultos).
3. **Usuário simulado não é o usuário.** O simulador é um modelo; o ECC avisa que isso não é reprodutível. Mitigação: respostas determinísticas sempre que possível, fato decisivo único, pré-registro.
4. **Contadores de cache diferentes por provedor.** OpenRouter, Anthropic, DeepSeek e `claude -p` reportam campos diferentes; uma taxa de cache comparada entre provedores pode enganar. Mitigação: `origemContadores` em ECON-01 e comparação só dentro do mesmo provedor.
5. **Mudar a ordem do prompt do chefe pode mudar a qualidade**, não só o custo (claude-mem viu 25% menos observações com instrução antes). Mitigação: ECON-04 só é promovida se o eval de roteamento (ECON-18) não piorar.
6. **Custo dos evals.** Os níveis 1 e 2 têm custo real e recorrente. Mitigação: nível 0 na CI sempre; 1 e 2 só ao mudar fluxo, com ledger.
7. **Medir o que já está quebrado.** A linha de base (ECON-20) com aprovações silenciosas ligadas superestima o sucesso. Por isso INC-04, INC-17 e INC-19 vêm antes.
8. **Equilibrada mais barata que o comportamento atual** pode deixar passar defeitos que o verificador heavy por tarefa pegava. Mitigação: o cartão diz claramente o que cada nível roda, e Forte ≈ comportamento atual até haver dados.

### Perguntas para o dono
1. **Definição do KPI "menos correções"**: aceita como principal "correções por entrega aprovada" (Pedir ajuste + mensagens de correção + fases reabertas), ou prefere outra (por exemplo, retrabalho em arquivos)?
2. **Orçamento dos evals**: quanto por rodada aceita para o nível 1 (componentes) e para o nível 2 (produto com usuário simulado), e com que frequência (a cada mudança de fluxo, semanal)?
3. **Briefs do nível 2**: quais 3 a 5 apps representam o que você quer construir com o Armes?
4. **Banco rotulado de design**: topa rotular 10 a 15 pares cegos (bom, genérico, com slop) para calibrar o verificador?
5. **Raciocínio do agente com ferramentas**: seguir o perfil medido (`medium`) mesmo no nível light (custa mais em modelos que cobram raciocínio) ou o nível do YAML manda?
6. **Planejador (designer) em medium por padrão** e heavy só no nível Forte: aceita como padrão até a medição dizer o contrário?
7. **Equilibrada como recomendação** no cartão de nível, sabendo que Forte é o mais próximo do comportamento atual do front-end?
8. **Telemetria local do texto do usuário** para classificar correções: pode ficar no SQLite local (nunca sai da máquina)?
9. **Linha de base (ECON-20)**: autoriza o gasto de 3 execuções completas por braço com os modelos reais configurados no app?
10. **Promoção de técnica embutida exigir ledger em código** (gate no PATCH): aceita esse atrito, ou prefere só um aviso?
