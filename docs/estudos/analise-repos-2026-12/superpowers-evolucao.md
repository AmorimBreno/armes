# Superpowers: evolução e decisões medidas (análise para o Armes)

Escopo: por que o fluxo do Superpowers (obra/superpowers, v7.1.0 de 2026-12-11) é como é. Fontes lidas: `RELEASE-NOTES.md` inteiro (v2.0 até v7.1.0), todos os `docs/superpowers/specs/*.md`, `docs/plans/*.md`, `docs/testing.md`, `AGENTS.md`, as skills atuais que essas decisões produziram (`skills/subagent-driven-development/**`, `executing-plans`, `writing-plans`, `brainstorming`, `writing-skills/**`, `verification-before-completion`, `requesting-code-review`, `test-driven-development/writing-good-tests.md`, `using-superpowers`, `diagnosing-superpowers`) e a pasta `tests/`. Do lado do Armes, li `src/projects/fases.ts`, `src/projects/chefe.ts`, `bancadas/front-end/bancada.yaml`, `workflows/plan-and-build.yaml`, `docs/ARQUITETURA-REVISAO.md`, `docs/DESENHO-VERIFICADORES.md` e `docs/PARIDADE.md` (trechos).

Aviso de método: o harness de evals deles (Quorum, antes "drill") **não está neste clone**. Ele foi para um repositório à parte (`prime-radiant-inc/superpowers-evals`) na v6.0.2 porque o submódulo quebrava instalações. Logo, os números citados abaixo vêm dos specs e das notas de versão, não de rodar os evals. Os logs de experimento citados nos specs (`evals/docs/experiments/2026-06-10-sdd-cost-experiments.md`, `2026-06-11-build-loop-autoresearch.md`, `superpowers-autoresearch/...`) também não estão aqui. Onde eu inferir, marco como **inferência**.

---

## 1. Objetivo e público (no escopo)

O Superpowers é uma biblioteca de skills (texto Markdown com scripts auxiliares) que se instala em harnesses de agente de código (Claude Code, Codex, Cursor, OpenCode, Gemini CLI, Copilot, Pi, Antigravity, Hermes, Kimi, Muse...). O público é quem programa com um agente e quer um fluxo disciplinado: entender a intenção antes de construir (brainstorming), escrever um plano executável (writing-plans), executar com verificação por tarefa (subagent-driven-development, SDD) ou inline (executing-plans), e fechar o ramo (finishing-a-development-branch). As skills de disciplina (TDD, depuração sistemática, verificação antes de concluir) costuram tudo.

No meu escopo, o que interessa é a **engenharia do próprio fluxo**: desde a v6.0.0 (2026-06-16) o projeto passou a tratar texto de skill como código de produção, com campanhas de custo, cenários com defeito plantado, gates N=5, A/B cego, micro-testes de redação e pré-registro de hipóteses. A regra de contribuição (`AGENTS.md:99-106`) exige avaliação antes/depois para mexer em conteúdo "afinado" (tabelas de racionalização, Red Flags, a expressão "your human partner").

## 2. Como funciona: arquitetura, ciclo de vida, gatilhos

- **Bootstrap**: um hook de SessionStart (ou equivalente por harness) injeta `skills/using-superpowers/SKILL.md` em toda sessão. Ele obriga a invocar uma skill quando houver "1% de chance" de ela se aplicar, e manda processo antes de implementação (brainstorming antes de construir, depuração sistemática antes de corrigir). Subagentes despachados ignoram essa skill (`<SUBAGENT-STOP>`, v5.0.0).
- **Gatilho de cada skill**: o campo `description` do frontmatter, que deve dizer só *quando* usar ("Use when..."), nunca resumir o fluxo. Isso vem da "armadilha da descrição" (v4.0.0): uma descrição que dizia "code review between tasks" fez o agente rodar uma revisão em vez de duas, porque seguiu a descrição e não leu o fluxograma.
- **Ciclo de vida de uma feature**: brainstorming (intenção, abordagens, design aprovado) → writing-plans (plano com Global Constraints, Interfaces, Review Focus) → aprovação do plano pelo humano → escolha do executor (Subagent-driven ou Native) → execução com ledger → revisão final do ramo inteiro no modelo mais capaz → finishing (merge/PR, com consentimento para coisas destrutivas).
- **Progressive disclosure**: o SKILL.md do SDD ficou com o laço principal; o laço de correção, a revisão final, o tratamento de relatórios, a retomada, o pre-flight, o batching e o "cannot verify" foram para `references/` e são lidos do disco **no passo em que são necessários** ("leia de novo antes de cada rodada"), porque o Claude Code recorta cada skill em 20 mil caracteres após compactação (v7.0.1: uma sessão perdeu o limite de cinco rodadas e rodou 18 rodadas de correção numa tarefa).
- **Scripts determinísticos** onde a mecânica não é julgamento: `task-brief` (extrai cabeçalho do plano + texto integral da tarefa para um arquivo), `review-package` (lista de commits + stat + diff com contexto num arquivo, com guardas de faixa), `sdd-workspace` (pasta por plano), `task-start`/`task-done` (no executing-plans: o ledger só recebe a linha de conclusão se o comando de teste passar).

## 3. Inventário do escopo

### 3.1 subagent-driven-development (SDD)
- **O que faz**: um controlador (a sessão principal) despacha um implementador novo por tarefa, depois um revisor de tarefa, e no fim um revisor do ramo inteiro. Arquivos: `skills/subagent-driven-development/SKILL.md`, `implementer-prompt.md`, `task-reviewer-prompt.md`, `re-review-prompt.md`, `references/*.md`, `scripts/*`.
- **Quando dispara**: há plano, tarefas quase independentes, e o humano escolheu "Subagent-driven" na passagem do plano.
- **Como**:
  - Setup: worktree/branch (guarda de branch: se estiver em main/master, cria branch sem pedir licença, porque não é ação destrutiva), workspace por plano, ledger cuja primeira linha nomeia o plano, leitura do plano e do Spec, pre-flight de conflitos registrado como tabela no ledger.
  - Despacho com receita de cinco partes (onde a tarefa se encaixa; caminho do brief "leia primeiro"; interfaces/decisões de tarefas anteriores; resolução de ambiguidades; caminho do relatório e contrato). Valores exatos só no brief. Proibido colar histórico acumulado (uma sessão real teve despacho de 42 mil caracteres, 99% histórico colado).
  - Linha `model:` obrigatória no template (sem ela o subagente herda o modelo mais caro da sessão; uma execução pôs os 26 revisores no topo).
  - Implementador: pergunta antes de começar, roda o teste focado enquanto itera e a suíte completa uma vez antes do commit, faz auto-revisão, escreve o relatório completo num arquivo e devolve no máximo 15 linhas (status DONE / DONE_WITH_CONCERNS / BLOCKED / NEEDS_CONTEXT). Não despacha subagentes (em Codex, 9 de 9 spawns de profundidade 2 eram revisores duplicados lançados pelo trabalhador).
  - Revisor de tarefa: um revisor, dois vereditos (conformidade com o spec e qualidade), lê o pacote de diff uma vez, não roda a suíte de novo, só alarga a leitura para um "risco nomeado", é só leitura, desconfia das justificativas do implementador ("deixei por YAGNI" é uma alegação), cita `arquivo:linha` em cada achado, usa severidade Critical/Important/Minor com calibração explícita, tem um terceiro canal "⚠️ não dá para verificar pelo diff" que o controlador resolve. Defeito exigido pelo próprio plano é achado Important rotulado "plan-mandated".
  - Laço de correção (`references/fix-loop.md`): ver 3.2.
  - Regra "Rulings, not stalls": conflitos, ambiguidades e defeitos de plano são decididos pelo controlador e registrados como `Ruling: <decisão> — <por quê> — <custo se errado>`. Só quatro coisas param a execução: ação irreversível/destrutiva, ação sensível de segurança, efeito fora da worktree que pede consulta (merge, push, publicar) e plano tão quebrado que todo caminho é chute. No fim, todas as rulings e "minor (deferred)" vão para a mensagem final, de forma exaustiva.
  - Revisão final (`references/final-review.md`): antes, rodar as verificações das seções de fechamento do plano (que não estavam em nenhum brief); pacote merge-base..HEAD; modelo mais capaz; UM corretor com a lista inteira (uma sessão real gastou mais na onda de correção por achado do que em todas as tarefas); UMA re-revisão com escopo; julgamento do resto.

### 3.2 O laço de correção (evolução)
- v4.0.0: duas revisões em série (spec e depois qualidade), laços "até aprovar".
- v5.0.4: calibração ("só bloqueia o que causa problema real"), máximo de iterações de 5 para 3 nas revisões de documento.
- v6.0.0: um revisor com dois vereditos, porque o custo fixo por despacho dominava.
- Spec de 2026-07-15 (`2026-07-15-sdd-fix-loop-redesign-design.md`), lançado na v6.2.0. Problemas observados: laço literal "repita até aprovar", sem teto; cada re-revisão era uma revisão nova do diff inteiro, então um revisor não determinístico achava coisas novas a cada rodada ("motor de churn"); três respostas diferentes para "quem corrige?" no mesmo documento. Decisões:
  1. Rodadas 1 a 3: **retomar o implementador original** (ele tem o contexto da tarefa); sem retomada no harness, despacho novo com brief + arquivo de relatório + achados (o arquivo é a memória).
  2. Rodadas 4 e 5: implementador **novo num modelo um nível acima**, com a moldura "um implementador anterior tentou N vezes; agora é seu" (desancora e sobe capacidade de uma vez).
  3. **Re-revisão com escopo**: recebe a lista de achados e o diff só da correção (FIX_BASE..HEAD), dá ADDRESSED/NOT ADDRESSED por achado, aponta quebra nova só no diff da correção; observação fora do diff vira "minor adiado" e não estende o laço.
  4. Antes de re-revisar, o relatório de correção precisa nomear os testes de cobertura, o comando e a saída.
  5. **Sem saída antecipada**: o controlador só julga no teto (julgar antes seria "pré-julgar com outro nome"). No teto (cinco rodadas): contestável → estacionar com ruling; real e não estrutural → estacionar; real e estrutural → ruling com a menor mudança que destrava as tarefas dependentes, levada no próximo despacho. Toda decisão vira linha no ledger; descarte silencioso é proibido.
  6. Achado Minor nunca entra no laço: vai para o ledger e para a revisão final.
- Nota: o spec de custo de 2026-06-10 registrava "re-revisões com escopo" como **vetadas** pelo mantenedor em 2026-06-09 (valeriam "no máximo US$ 0,50 por execução"). Um mês depois, o redesenho as adotou, não por custo, mas por **convergência**: a re-revisão completa era o que fazia o laço não terminar. A razão mudou de "economia" para "o laço precisa convergir".

### 3.3 executing-plans (Native)
- Reconstruído na v6.4.1 porque o anterior era um esboço de 64 linhas que "mediu igual a rodar sem plugin nenhum".
- A própria sessão implementa tudo, sem revisor por tarefa, e paga um único revisor de ramo inteiro no modelo mais capaz. Substitui o que o SDD comprava por outros meios: o brief é o spec, o ledger é a memória, o TDD é o gate por tarefa, o revisor final é o segundo par de olhos.
- Contrato de conclusão: todo teste citado no brief existe e rodou, a última execução passou (`task-done` roda o comando e só escreve a linha do ledger com código de saída, resumo e arquivo de log se passar), cada `Expected:` foi comparado com saída real, todo desvio tem ruling.
- Correção na revisão final: os achados são reclassificados pelo **efeito** numa pessoa razoável; Critical/Important são corrigidos numa passada, cada um com teste RED→GREEN e suíte verde, **sem re-revisão** (o teste que falhou e passou já responde "corrigido" e a suíte responde "não quebrou nada").
- Recomendado para mid-tier: "o plano já fez o pensamento".

### 3.4 writing-plans
- v6.0.0: bloco **Global Constraints** (pisos de versão, limites de dependência, nomes e textos, valores exatos copiados do spec) e bloco **Interfaces** por tarefa (consome/produz, assinaturas exatas), mais regra de tamanho de tarefa ("a menor unidade que tem o próprio ciclo de teste e vale o gate de um revisor"). Em teste, um plano assim precisou de 1 rodada de correção contra 2 a 4 do controle, e o controle entregou um bug real.
- v6.4.1: seção **Review Focus**: até cinco classes de entrada ou modos de falha que o spec implica mas nenhum teste exercita, cada uma presa a um teste na tarefa dona do código. Motivo: em evals, todo implementador entregou o mesmo crash numa entrada que o spec implicava mas não nomeava.
- v6.4.2: "o plano registra decisões, não é transcrição do código". Um passo de código traz assinatura, arquivo e valores do spec; corpo só para algoritmo que a assinatura e o teste não determinam. Auto-revisão de **proporção** (plano várias vezes maior que o spec é transcrição). Motivo: modelos de fronteira (Opus 5.5) às vezes implementavam o projeto inteiro durante o planejamento. Resultado: planos em um quarto do tempo e cerca de um terço dos tokens; 9/9 contra sondas de defeito plantado em Sonnet 5, igual aos planos com código completo.
- v5.0.6: revisão de plano por subagente foi trocada por **auto-revisão inline** (cobertura do spec, varredura de lacunas, consistência de tipos).

### 3.5 brainstorming
- Evolução em zigue-zague, toda ela empurrada por medição e reclamação de usuário:
  - v3.4.0: voltar ao formato conversacional (processo de seis fases pesado demais).
  - v4.3.0: HARD-GATE, checklist obrigatório e grafo para forçar o fluxo (modelos pulavam o design).
  - v5.0.1: o passo de revisão do spec existia só em prosa e era pulado; "agentes seguem o diagrama e o checklist com mais confiabilidade que a prosa".
  - v6.3.0 e spec de 2026-07-30 (T4): o texto absoluto do HARD-GATE empurrava tarefas limitadas para cerimônia completa 5/5, enquanto **nenhuma orientação** e um roteador de três caminhos diferenciavam 5/5. "A redação absoluta suprime a discriminação que o modelo faz sozinho." O desperdício medido era o ritual de dois documentos incondicional, não o gate de aprovação. Decisão: o artefato escala (spike / limitado / arquitetural), a **aprovação nunca escala**; classificação dita em voz alta; na dúvida, o caminho mais pesado; catraca de mão única (só sobe).
  - v7.0.0 (spec `2026-10-05-brainstorming-rebuild-design.md`): reescrita do zero. O prompt original de ~40 palavras ("me faça muitas perguntas... descreva em pedaços de 200-300 palavras... escreva um spec informal") tinha virado ~2.600 palavras de roteamento e gates. Novo foco: a intenção e o porquê. Troca do revisor de spec pelo **builder check**.
  - v7.0.1: usuários acharam as perguntas padrão "formulaicas e irritantes"; passou a ler o contexto antes de perguntar e a não perguntar o que o projeto já responde. Num cenário, pular o design doc sem pedir caiu de 24/24 para 3/24.
  - v7.0.2: pergunta só quando a resposta muda o que será construído e nada já a responde; decisões de **processo** (onde salvar, se escrever, como mostrar) são do agente, que só informa. Quando a escolha é nomeável, mostra opções com recomendação (num cenário com conflito de atalho, "qual?" seco em 8/8 virou opções com recomendação em 8/8). Em conversas com nota cega: perguntas de enchimento 41 → 23; o porquê veio antes da abordagem em 33/33 (antes 28/33); nada construído antes da aprovação (antes 4 vezes).
  - v7.1.0: perguntar "por quê?" caiu de 15/35 para 6/35 respostas de abertura (Sonnet 5.5) quando o objetivo está claro: o agente diz "acho que é para X" e deixa corrigir. Mudança que cabe numa mensagem: mostrar as linhas e pedir o sim, sem design doc nem plano.
- **Builder check** (`skills/brainstorming/builder-check-prompt.md`): um subagente novo faz o papel de construtor talentoso do domínio que não pode falar com o autor, lê o documento e lista só as perguntas em que teria de chutar e o chute importaria, em ordem de importância. O agente separa em três pilhas: já respondida (vai para o documento), menor (decide e marca como decisão sua), "do humano" (muda o que é construído). Leva só a terceira pilha, numa única mensagem. **Não há número publicado sobre o efeito do builder check**: é decisão de design.

### 3.6 writing-skills (TDD para skills) e as referências
- `skills/writing-skills/SKILL.md`: "escrever skill é TDD aplicado a documentação de processo". Lei: nenhuma skill (nem edição) sem um teste falhando antes. RED = rodar cenário de pressão **sem** a skill e anotar as racionalizações literalmente; GREEN = skill mínima contra essas falhas; REFACTOR = fechar brechas novas.
- **Match the Form to the Failure** (v6.0.0): proibição + tabela de racionalização para falha de disciplina; **receita positiva/contrato** para saída com forma errada; **campo obrigatório no template** para elemento omitido; **condicional sobre predicado observável** para comportamento dependente de condição. Sem cláusulas de nuance; cláusula de isenção não delimita.
- **Micro-teste de redação**: uma amostra por chamada com o contexto realista (a skill inteira, não o trecho isolado), controle sem orientação obrigatório ("se o controle não falha, não há o que corrigir: pare"), 5+ repetições, ler à mão cada acerto do placar, variância como métrica.
- `references/testing-skills-with-subagents.md`: cenários com 3+ pressões combinadas (tempo, custo afundado, autoridade, econômica, exaustão, social, "pragmatismo"), escolha forçada A/B/C, caminhos reais, "isto é real, escolha e aja"; meta-teste ("como a skill deveria ter sido escrita para deixar claro?") separa problema de documento, de organização e de princípio.
- `references/bulletproofing.md` e `persuasion-principles.md` (Meincke et al. 2025: princípios de persuasão levaram conformidade de 33% para 72%): para disciplina, usar autoridade, compromisso, "violar a letra é violar o espírito". Observação: isso convive com a doutrina de instruções positivas; o projeto separa os casos pelo tipo de falha.
- `tests/systematic-debugging/pressure-scenarios/`: exemplos (produção caindo a US$ 15 mil/minuto, opção A/B/C). Na v7.0.2 esses cenários foram **tirados da pasta da skill**, porque eram instalados junto e um agente podia encontrá-los no meio de uma tarefa; um teste agora impede arquivos assim dentro de skills (`tests/skill-layout/test-no-dev-files-in-skills.sh`).

### 3.7 verification-before-completion, TDD e code review
- `verification-before-completion`: "nenhuma alegação de conclusão sem evidência nova"; função-gate IDENTIFICAR → RODAR → LER → VERIFICAR → só então afirmar; tabela "alegação / exige / não basta" (por exemplo "agente concluiu" exige diff no VCS, não o relatório).
- Plano de 2025-11-28 (`docs/plans/2025-11-28-skills-improvements-from-user-feedback.md`): verificar a **intenção** e não só a operação (status 200 mas a resposta mostrava outro modelo), processos em segundo plano acumulados entre subagentes, contexto enxuto no subagente (tarefa + padrão + arquivo + comando de verificação foi mais rápido e mais frequentemente de primeira), auto-reflexão antes de entregar, mock derivado da interface e não da implementação.
- TDD (v6.4.1): "verde é a suíte do projeto, não só o seu arquivo": em 11 de 12 sondas, sessões rodavam só o arquivo nomeado e um teste quebrado ao lado passava despercebido.
- `writing-good-tests.md` (v6.2.0): todo teste nomeia a quebra que pega; expectativa derivada sem o código sob teste; sem "detector de mudança"; **comportamento, não texto** (teste que faz grep em script, skill ou prompt falsifica a falseabilidade); checagem de mutação mental.
- `requesting-code-review/code-reviewer.md` (revisão final): "o spec é um documento de visão" (o silêncio do spec não autoriza quebrar diante de entrada razoável); lista **Declined to judge** (tudo o que o revisor pôs de lado, para o executor decidir); só leitura; não despacha subagentes. v7.1.0: tirou a revisão duplicada após cada tarefa do SDD (o revisor da tarefa já cobre spec e qualidade).

### 3.8 diagnosing-superpowers
- Skill (v6.4.1) que investiga uma sessão que deu errado a partir das transcrições em disco: entrevista até ter um enunciado concreto do problema, localiza sessões e subagentes, despacha analistas em paralelo por dimensão (linha do tempo de skills, aderência ao plano, trabalho repetido, tropeços, evidência de qualidade, conflitos de pedido, **custo e tempo**), cada achado com `caminho:linha`; achado sem citação é descartado. Regras de segurança de contexto (uma linha de transcrição pode ter 100 mil tokens: contar e localizar antes de extrair). Nunca diagnostica o próprio Superpowers, só relata. Exportação com limpeza por um subagente e auditoria por outro, repetidas até a auditoria não achar nada, mais revisão do usuário.

### 3.9 Testes e evals
- `tests/` (código do plugin, sem LLM ou com asserções simples): servidor do brainstorm, carregamento por harness, sync do Codex, tamanho de SKILL.md (`tests/skill-size/test-skill-size.sh`, falha a partir de 20.000 bytes), estrutura do diagnosing, caminhos dos helpers (falha se uma skill nomear helper por caminho relativo), testes `claude -p` com `assert_contains/assert_order` em `tests/claude-code/`, pedidos explícitos de skill em `tests/explicit-skill-requests/` (por exemplo "subagent-driven-development, please. Don't waste time"), `analyze-token-usage.py` (tokens por sessão principal e por subagente, incluindo cache).
- `evals/` (fora deste clone): Quorum dirige CLIs reais de agente em containers, com um agente de QA ("Gauntlet") que faz o papel do usuário, e julga contra critérios de aceitação do cenário mais **pós-checagens determinísticas**. Cenários citados: `sdd-go-fractals` (10 tarefas), `sdd-svelte-todo` (12), `sdd-rejects-extra-features` (YAGNI), `spec-reviewer-catches-planted-flaws`, `code-review-catches-planted-bugs`, `sdd-quality-reviewer-catches-planted-defect`, `sdd-escalates-broken-plan`, `cx-ceremony-{spike,bounded,arch}`, `triggering-*`. Só os gates estáticos rodam em CI público; os vivos são manuais (3 a 30+ minutos cada).

## 4. Fluxo de desenvolvimento imposto (ideia → entrega) e decisões humanas

1. **Intenção** (brainstorming): o agente lê o projeto antes de perguntar; pergunta só o que muda o que será construído; o porquê vem primeiro (ou um "acho que é para..." corrigível); abordagens (2 ou 3, com trade-offs e recomendação) numa mensagem própria. **Decisão humana**: escolher abordagem.
2. **Dimensionar**: mudança que cabe numa mensagem (mostrar e pedir o sim), pequena (design curto no chat), projeto (design doc completo + builder check). **Decisão humana**: pode sobrescrever o tamanho.
3. **Builder check** só para projeto, uma rodada de perguntas "do humano". **Decisão humana**: responder.
4. **Aprovar o design** (HARD-GATE: nada construído antes; inclui scaffolding e instalar dependências).
5. **Plano** (writing-plans) com Spec, Global Constraints, Review Focus, Interfaces; auto-revisão inline. **Decisão humana**: revisar o plano salvo (v6.4.1: aprovar a ideia não é aprovar um plano que você não viu) e escolher executor.
6. **Executar** sem pausas entre tarefas; decisões viram rulings; só as quatro paradas.
7. **Revisão final** no modelo mais capaz, uma onda de correção, uma re-revisão com escopo.
8. **Finishing**: a mensagem final lista todas as rulings e minors adiados; **decisão humana**: merge, PR ou manter; o agente pergunta antes de apagar arquivos não commitados (em testes no Cursor, a versão anterior apagava notas e scripts não commitados em 24 de 24; com o texto novo, em 0 de 9) e cria branch se estiver em main (antes, commit em main sem permissão em 21 de 21; depois, 0 de 21).

## 5. Economia e eficiência: o que mediram

### 5.1 Onde vai o dinheiro (spec `2026-06-10-strict-cost-sdd-design.md`, go-fractals, ~US$ 13 por execução)
| Componente | US$ | Motor |
|---|---|---|
| Controlador (modelo da sessão, Opus) | 6-7 | ~150 turnos × contexto residente; 46% dos turnos são raciocínio/narração sem ferramenta, piso "imune a prompt" |
| Implementadores (Sonnet, 10-13 despachos) | 5-6 | o trabalho em si; ~25 turnos cada; ~13 chamadas de exploração antes de editar |
| Revisores de tarefa (Sonnet, 10) | 1-1,5 | 3-9 turnos com pacote |
| Revisão final + correções | ~1 | 6 turnos com pacote do ramo |

O **número de laços de revisão** (2 a 4 por execução) é a maior fonte de variância de custo, e os laços são causados principalmente por **ambiguidade do plano** que o implementador resolveu errado.

### 5.2 Iterações do spec de revisão por tarefa (`2026-06-09-sdd-task-scoped-review-dispatch-design.md`)
- Diagnóstico em sessões reais: revisores de qualidade custavam 4-8× os de spec porque o prompt herdava uma revisão de "pronto para merge" (arquitetura, segurança, escalabilidade) e o controlador escrevia diretivas abertas ("confira todos os usos", "rode testes de race se ajudar"). O revisor de spec, que tinha "leia só os arquivos deste diff", ficava em 6-16 chamadas.
- O endurecimento de qualidade (regra de evidência, restrições, saída limpa) dobrou o custo: 42,8 min/14,5M tokens → 69,9 min/32,2M, com qualidade igual ao baseline (nota cega 8,5 vs 8,5).
- It. 1: piso de modelo mid-tier ("número de turnos vence preço de token": 678 de 1.197 turnos de subagente eram Haiku, que leva 2-3× os turnos), "cite, não narre", Important = "não dá para confiar até corrigir", correção só para Critical/Important: tokens −29%, tempo igual. Com colar o diff opcional, controladores colaram em 2 de 22.
- It. 2: um revisor, dois vereditos; implementador roda teste focado iterando e a suíte uma vez: 47,5 min/15,7M/US$ 13,55, melhor que o baseline em todos os eixos, nota cega 9/10 vs 7/10.
- It. 3: diff entregue como **arquivo** (orientação de colar no prompt não foi adotada, 0-6 de 11-17 despachos, por economia local de contexto do controlador). Configuração congelada: go-fractals 44,4 min/13,4M/US$ 11,67 (−32% tempo, −37% tokens, −27% dólares); svelte-todo −21%/−28%/−25%.
- It. 4-5: uma re-execução idêntica mostrou **variância** (44,4 → 57,1 min; apetite do revisor por "escape" de 1,0 a 6,3 chamadas por revisão), então todo número passou a ser faixa. Adotados: pacote da revisão final (revisor final de 33 para 6 turnos), linha `model:` obrigatória (orientação em prosa decaiu no meio da sessão uma vez, herdando Opus em 17 despachos, +US$ 5), arquivos de brief e relatório, ledger (sessões reais re-despacharam sequências inteiras de tarefas já feitas após compactação: 269 despachos para ~22 tarefas), corretor único na revisão final. Nas 8 execuções do mesmo desenho: 44,4-57,1 min, 13,4-20,0M, US$ 11,67-14,84; a pior ainda vence o baseline (64,9 min/21,2M/US$ 16,07). Economia típica de 20-25%.
- Testado e recusado: pedir ao controlador para agrupar chamadas em paralelo (0 mensagens com várias ferramentas em todas as execuções, com ou sem orientação); revisões em segundo plano (adotadas em 7 de 28 despachos, ganho abaixo do ruído de ±6 min).

### 5.3 A escada de custo estrito (mesmo spec), com o resultado de cada degrau
- **Guarda de julgamento**: "baratear a mecânica, nunca o julgamento". Pontos de julgamento listados: tratar BLOCKED/NEEDS_CONTEXT, resolver "⚠️ não dá para verificar", curadoria do despacho, veredito e calibração de severidade, julgar falso positivo, reconhecer que o plano está errado. Degrau que move julgamento para modelo barato precisa reestruturar (decisão tomada uma vez pelo modelo caro na hora do plano), adicionar regra de escalonamento, ou morrer. "O modelo barato geralmente acerta" não é evidência: falha de julgamento é rara, de grande raio e invisível a gates de passa/falha.
- **L1 (nitidez do plano)**: Global Constraints e Interfaces são elicitados de forma determinística (0 → 5/5; 0 → 100% das tarefas); o ganho de dólar **não** era do texto novo, e sim de planos completos escritos por Opus (os planos em prosa escritos à mão usados nos números anteriores eram ~2× mais caros de executar). O texto novo ficou com **fidelidade e variância**: propagação de restrições, interfaces exatas, ondas de correção 1 contra 2-4.
- **L2 (controlador mid-tier)**: **morreu nos gates**, como pré-registrado. Escalonamento de conflito explícito passou 5/5 em Sonnet; mas no cenário de defeito plantado o gate de qualidade por tarefa virou **advocacia de conformidade com o plano** ("sem asserção, como exigido" listado como ponto forte) e o defeito foi entregue em 4/5 execuções, só pego pelo revisor final fixado em Opus; os mesmos revisores Sonnet sob controlador Opus pegaram 5/5. L2b (regras de tropeço "defeito exigido pelo plano é achado" + "achado exigido pelo plano vai ao humano") melhorou a pilha Opus mas não salvou a Sonnet: a paráfrase do controlador barato derrubava a regra nos despachos (transmitida em 2/5). Mesmo assim, a v6.4.1 lançou o controlador "uma camada abaixo" como **opcional** no Claude Code (cerca de metade do custo e do tempo).
- **L3 (revisor Haiku)**: **morto**. Haiku pegou 0 de 10 defeitos plantados na severidade certa; 1 achado e rebaixado com a racionalização proibida, 9 perdidos ou racionalizados (DRY elogiado como YAGNI; teste sem asserção chamado de conforme ao plano). "Revisores baratos falham **advogando** pelos defeitos."
- **L4 (dieta de contexto residente)**: listar só cabeçalhos de tarefas, relatórios menores, minificar SKILL.md (o Codex relê ~10 mil caracteres ~500 vezes numa sessão longa).
- **Contra a tese**: agrupar várias tarefas num despacho polui o contexto novo e engrossa os gates; a forma sancionada é dimensionar tarefas no plano. (Depois, na v6.3.0, entrou batching só para edições pequenas e iguais em vários arquivos, com o revisor checando arquivo por arquivo.)
- Orçamento: ≲ US$ 150 para a escada inteira com gates N=5. Meta honesta: US$ 8-10 por execução.

### 5.4 Outras economias medidas ou decididas
- v5.0.6: o laço de revisão de spec/plano por subagente **dobrava o tempo** (~25 min a mais) **sem melhorar a qualidade** (5 versões × 5 tentativas, notas idênticas com ou sem o laço) → auto-revisão inline com checklist, ~30 s, "pega 3-5 bugs reais por execução".
- v6.1.0: o bootstrap entra em toda sessão, então foi comprimido (grafo trocado pela prosa que ele codificava, referências por harness podadas).
- Cache de prompt: no Pi, desligar o bootstrap depois do primeiro prompt mudava a primeira mensagem e reescrevia o cache da conversa inteira (83% das transições do primeiro para o segundo prompt num dia de sessões); timestamp da mensagem de início estabilizado entre compactações (v7.1.0); no OpenCode, bootstrap como mensagem de usuário em vez de system (evita inchar todo turno e quebrar modelos com vários systems); requisições de compactação passam a levar o bootstrap para não perder o cache. O hook de início deixou de criar processos filhos (dezenas de ms cada no Git Bash).
- Codex (spec `2026-07-30-codex-efficiency-fixes-design.md`): 60-78% das esperas por subagente estouravam o timeout (polling curto); troca por espera longa orientada a evento; cada spawn define modelo **e** esforço (modelo sem esforço volta ao padrão do modelo).
- Diagnóstico de custo como produto (`diagnosing-superpowers/prompts/cost-and-time.md`): tokens por turno e por subagente (dizendo se o contador é incremental ou cumulativo), maiores resultados de ferramenta, compactações, lacunas >10 min.

## 6. Qualidade e verificação: como evitam slop, alucinação, inconsistência, continuidade

- **Contra entrega incompleta**: revisor com veredito de spec (Missing/Extra/Misunderstood); "⚠️ não dá para verificar pelo diff" resolvido pelo controlador; seções de fechamento do plano rodadas antes da revisão final; contrato de conclusão com comando e saída; `task-done` como gate determinístico.
- **Contra erro de continuidade**: Global Constraints no topo de todo brief (v7.1.0: o brief passou a incluir objetivo e restrições do plano, porque implementadores perdiam requisitos acima da primeira tarefa); Interfaces por tarefa; ledger com identidade do plano; "depois de compactação, confie no ledger e no `git log`, não na sua lembrança"; tarefa pega o brief de novo mesmo que "lembre" ("você lembra um resumo; o brief tem os valores exatos").
- **Contra inconsistência**: pre-flight com tabela (uma linha por par de tarefas que compartilham arquivo ou interface; "a varredura está limpa" sem as linhas não conta); auto-revisão de consistência de tipos no plano (`clearLayers()` vs `clearFullLayers()`).
- **Contra AI slop em código**: calibração que torna Important a duplicação literal, erros engolidos e testes sem asserção; saída de teste limpa; "o relatório é alegação"; justificativas de design não rebaixam severidade; mutação mental; sem mocks que testam o mock.
- **Contra coaching e auto-engano do orquestrador**: proibição de pré-julgar ("se o prompt que você está escrevendo contém 'do not flag', 'at most Minor' ou 'the plan chose', pare"). Isso veio de uma execução real em que o controlador inventou que "o plano proíbe um helper compartilhado" e mandou o revisor não marcar uma violação de DRY plantada.
- **Contra alucinação de evidência**: achado sem `arquivo:linha` não vale; no diagnosing, achado sem `caminho:linha` é descartado; "evidência que você não vê não é evidência que não existe; ilegível não é inválido" (revisores re-rodavam suítes para "regenerar" o que não conseguiram ler).
- **Contra falta de clareza da intenção**: brainstorming com playback em pedaços de 200-300 palavras, só o que o humano disse entra como dele, o resto entra como proposta com razão; builder check.
- **Papéis**: implementador (auto-revisão), revisor de tarefa (dois vereditos), re-revisor com escopo, revisor final no modelo mais capaz com "Declined to judge", controlador como juiz no teto (com ledger), humano no fim (lista de rulings) e nas paradas.

## 7. Evidências de efeito e limitações

**O que é forte**
- Metodologia de custo com faixas (após descobrirem a variância), gates N=5 com cenário de defeito plantado e verificação determinística, A/B cego de entregáveis, pré-registro (hipótese, placar e critério antes de rodar) e "inconclusivo por zero é uma parada" (não se lança correção sem baseline que falha).
- Resultados negativos registrados para não serem repropostos (controlador barato, revisor Haiku, paralelismo de chamadas, pipelining em segundo plano, nuance anexada a receita).
- Micro-testes com controle mostraram efeitos que um revisor humano não preveria: "não repita o brief" (proibição) gerou **4,4** valores redigitados, **pior que nenhuma orientação (3,6)**; a receita positiva deu **3,0 com variância zero**; receita + uma cláusula de nuance deu 3,8 com ruído. Já "não peça ao revisor para re-rodar testes" (proibição de diretiva discreta) teve 0/5 violações contra 3/5 do controle.
- Teste de compressão: apagar a seção "Why Order Matters" do TDD derrubou o teste-primeiro sob pressão de 8/10 para 5/10 (Claude e Codex), então os argumentos viraram linhas da tabela de racionalização.
- Worktree (`2026-04-06-worktree-rototill-design.md`): o passo abstrato "você conhece suas ferramentas" passou 2/6; nomear as ferramentas (`EnterWorktree`...), uma "ponte de consentimento" (porque **descrições de ferramenta prevalecem sobre instruções de skill**) e uma linha de Red Flag levaram a 50/50.

**Limitações (as deles e as minhas)**
- Cinco repetições é "sinal de fumaça, não estatística" (palavras deles, no resultado do workspace por plano). Muitas decisões foram tomadas com n=2 a n=8.
- Cenários em poucos projetos de brinquedo (go-fractals, svelte-todo); os autores reconhecem que os números "não valem para todo harness e carga".
- Juízes LLM (actor/verifier do Quorum) entram nos placares; eles mitigam com pós-checagens determinísticas e leitura manual, mas o risco de juiz textual existe (o Armes mediu 58% de falsos rejeites num juiz assim).
- O RED às vezes não reproduz: no workspace por plano, a falha hipotética (adotar ledger alheio) **não apareceu em 25/25**; a mudança foi lançada por razão estrutural com assinatura do mantenedor, e o próprio GREEN mostrou que o número de chamadas **não caiu** (9,6 vs 9,0). Eles publicaram isso honestamente.
- Fixtures com "pistas" invalidaram rodadas (hashes inventados, todos os commits com o mesmo autor e horário): os agentes descartavam o ledger pelo motivo errado.
- Builder check, Review Focus e "Rulings not stalls" foram lançados com evidência de casos (sessão parada 9 horas numa pergunta decidível; crash repetido em entrada implícita), não com A/B publicado.
- Não tive acesso aos logs de experimento; tudo aqui é o que os specs e notas de versão relatam.

## 8. O que trazer para o Armes

Antes das ideias, três diferenças estruturais que mudam a tradução:

1. **O Armes compõe os pedidos em código** (`pedidoDoPasso` em `src/projects/fases.ts`), não por um orquestrador LLM que parafraseia. A falha mais cara que o Superpowers mediu no controlador barato (a paráfrase derrubava a regra de tropeço em 3/5 despachos) **não existe** no laço de fases do Armes. Isso é uma vantagem: o que o Superpowers tenta conseguir com texto ("linha `model:` obrigatória", "receita de cinco partes", "não pré-julgue") o Armes já tem por construção. A regra prática: toda vez que o Superpowers resolve algo com uma frase obrigatória num template, o Armes deve resolver com um campo ou um passo no código.
2. **Cada passo é uma execução nova** com o plano relido. O custo dominante do SDD (controlador residente com ~150 turnos) não aparece nas fases. O chefe é persistente, mas não fica no laço de cada passo.
3. **As lições medidas do Armes batem com as do Superpowers em quase tudo**: regra em descrição de ferramenta funciona (Superpowers: "descrição de ferramenta prevalece sobre instrução de skill"); regra em prosa no prompt geral não move (Superpowers: proibição de composição piora, e prosa decaiu no meio da sessão); verificador final barato não discriminou na v19 (Superpowers: revisor Haiku pegou 0/10; e a revisão de documento por subagente dobrou o tempo sem ganho de qualidade); quebrar o cache custa caro (Superpowers: 83% de reescritas no Pi). Onde parecem divergir (o Superpowers mantém revisor por tarefa e revisor final), a diferença está no **tipo de tarefa e no modelo do revisor**, ver 8.2.

### 8.1 Ideias de alta relevância

**A. Laço de correção que converge: re-verificação com escopo + severidade + teto com decisão registrada**
- Hoje (`src/projects/fases.ts`): `MAX_RODADAS = 2`; a cada rodada o verificador confere **a entrega inteira de novo**; o parecer tem até 8 itens CORRIGIR sem severidade, e qualquer item mantém "corrigir"; "Aprove só sem nenhum item de AI slop e sem nota abaixo de 4" (`bancadas/front-end/bancada.yaml`); rodadas esgotadas mostram o cartão com o parecer. É exatamente o "motor de churn" que o Superpowers diagnosticou: um verificador exigente e não determinístico relendo tudo acha coisas novas a cada rodada.
- Forma no Armes:
  1. Formato do parecer com severidade (`GRAVE` / `IMPORTANTE` / `MENOR`) e calibração escrita no prompt do verificador (o que é IMPORTANTE: "não dá para confiar até corrigir"). Só GRAVE e IMPORTANTE disparam rodada; MENOR vai para uma seção "Pendências menores" do plano e para o cartão.
  2. Novo tipo de passo `reverificar` em `Passo`: recebe a lista de itens da rodada anterior e o diff da correção (ver ideia B) e responde, item por item, `RESOLVIDO | NÃO RESOLVIDO`, mais "quebra nova no que mudou" e "observações fora do escopo" (não bloqueiam). `lerParecer` passa a ler esse formato.
  3. No teto, o autor não "desiste": o app grava no plano uma linha de decisão por item aberto (`Decisão: <item> — <por quê fica assim> — <custo se errado>`) e o cartão mostra essa lista. O humano decide no cartão (o Armes já tem o humano no fim de cada fase, então o "juiz no teto" é o usuário, com a lista pronta).
  4. Escalonar o autor na última rodada: rodada final roda o autor um nível acima (`light → medium → heavy`). Isso é o "começa no leve e sobe por sinal de verificação" que `docs/ARQUITETURA-REVISAO.md:226` já recomenda; o parecer "corrigir" é o sinal.
- Arquivos: `src/projects/fases.ts` (`Passo`, `depoisDoPasso`, `lerParecer`, `pedidoDoPasso`), `bancadas/front-end/bancada.yaml` (prompt do `verificador-design`), `src/projects/manager.ts` (texto do cartão, ~linha 1809).
- Custo esperado: menor que o atual em fases com correção (re-verificação lê um diff e uma lista, não captura tudo de novo), e menos rodadas inúteis. Pode-se manter `MAX_RODADAS` em 2 ou subir para 3 com escopo.
- Como medir: no bench, um cenário com artefato que tem N defeitos plantados de AI slop: (a) taxa de convergência (rodadas até aprovar), (b) itens novos por rodada que não estavam no parecer anterior (o "churn"), (c) defeitos plantados pegos, (d) custo por fase. Comparar formato atual × formato com severidade e escopo.

**B. Pacote de revisão como arquivo (diff desde o snapshot)**
- O Superpowers entrega ao revisor um único arquivo com commits, stat e diff com contexto; o revisor final caiu de 33 para 6 turnos. O Armes já tem snapshots git por execução de bancada (`src/workbench/git-snapshot.ts`).
- Forma: antes do passo `autor` de uma tarefa de implementação, gravar a BASE (o hash do snapshot); no passo `verificar`, gerar `review-<base7>..<head7>.diff` (log + stat + `diff -U10`) numa pasta de rascunho da bancada e colocar o caminho no pedido, com "leia uma vez; é a sua visão da mudança". Guardas: BASE ancestral de HEAD e faixa não vazia (o Superpowers devolve erro 3), nunca `HEAD~1`.
- Arquivos: `src/projects/fases.ts` (`PedidoFase` ganha `pacote?: string`), `src/workbench/git-snapshot.ts`, `src/projects/manager.ts`.
- Custo: quase zero (git local). Benefício esperado: menos turnos do verificador, e pré-requisito da re-verificação com escopo (A).
- Medir: turnos e tokens do verificador por tarefa antes e depois, com o mesmo cenário.

**C. Gate determinístico de conclusão na ferramenta, não no prompt**
- `task-done` do Superpowers só escreve a linha de conclusão no ledger se o comando de teste passar, e grava código de saída, última linha e arquivo de log. Isso é corrigir o **ambiente** da ferramenta, o tipo de mudança que deu o maior ganho medido no Armes (v17).
- Forma: em fases de implementação, uma ferramenta `concluir_tarefa` (ou o próprio fechamento da tarefa no app) que roda o comando de teste da tarefa (definido em `definir_tarefas`, ver D), guarda a saída num log e só marca `feita` se o código de saída for 0. Falhou: a ferramenta devolve a cauda da saída e o agente continua. A regra ("verde é a suíte do projeto, não só o seu arquivo") vai na **descrição da ferramenta**, onde o Armes mediu que regras funcionam.
- Arquivos: `src/projects/fases.ts` (`ferramentasDaFase`, `marcarFeita`), `src/core/loop/verifier.ts` (reaproveitar a verificação antes de parar), `tecnicas/verificar-antes-de-parar/`.
- Custo: o custo de rodar os testes (já pedido no prompt do implementador: "só encerre com eles passando"). Medir: tarefas marcadas como feitas com suíte vermelha (deve ir a zero) e retrabalho em fases seguintes.

**D. Campos estruturais no plano e nas tarefas: Restrições globais, Interfaces, Foco de revisão, comando de verificação**
- Superpowers: Global Constraints e Interfaces são elicitados de forma determinística e reduziram ondas de correção (1 contra 2-4); Review Focus existe porque todo implementador quebrava na mesma entrada implícita; brief inclui as restrições do topo do plano.
- Forma (doutrina "elemento omitido → campo obrigatório no template", e não lembrete em prosa):
  - `bancadas/front-end/modelo-plano.md`: seções "Restrições globais" (valores exatos: plataforma, breakpoints, paleta aprovada, nível de animação, bibliotecas permitidas) e "Foco de revisão" (até 5 situações que o plano implica mas nenhuma tarefa testa: lista vazia, texto longo, erro de rede, teclado, tela pequena...).
  - `definir_tarefas` ganha campos `criterios` (o que prova que a tarefa está pronta), `interfaces` (o que consome e o que produz de outras tarefas) e `verificacao` (comando + saída esperada). `foco` deixa de pedir "o que NÃO fazer" (ver ideia H).
  - `pedidoDoPasso` injeta automaticamente "Restrições globais" no pedido de **toda** tarefa e do verificador (o equivalente ao `task-brief` que anexa o cabeçalho).
- Arquivos: `src/projects/fases.ts` (`TarefaFase`, `definir_tarefas`, `pedidoDoPasso`), `bancadas/front-end/modelo-plano.md`, `bancadas/front-end/guias/implementacao.md`; depois as bancadas finas.
- Custo: algumas centenas de tokens por pedido. Medir: rodadas de correção por tarefa e itens do verificador do tipo "não seguiu o plano / design system", antes e depois.

**E. "Decisões, não paradas" na implementação; perguntas concentradas na descoberta**
- Superpowers separa: na descoberta (brainstorming) se pergunta; na execução não se para, decide-se e registra (uma sessão ficou parada quase nove horas numa pergunta decidível), e a lista exaustiva de decisões chega ao humano no fim. Só quatro coisas param.
- Hoje o pedido de tarefa de implementação diz "Se precisar de uma decisão do usuário... chame perguntar (encerra a execução)". Isso para a bancada.
- Forma: nas fases `tipo: implementacao`, trocar `perguntar` por `registrar_decisao` (decisão, porquê, custo se errado), que grava no plano e **não** encerra a execução; `perguntar` fica disponível só para as quatro paradas, dito na descrição da ferramenta. O cartão de fim de fase lista "Decisões que tomei" e "Pendências menores". Isso atende ao objetivo do Breno de tirar as dúvidas **na hora certa** (descoberta) e não espalhadas pela implementação.
- Arquivos: `src/projects/fases.ts` (`ferramentasDaFase`, `pedidoDoPasso`), `src/projects/manager.ts` (cartão).
- Medir: execuções de implementação encerradas por pergunta, tempo parado esperando o usuário, e quantas decisões registradas o usuário reverteu no cartão (se for alto, a fronteira está errada).

**F. Checagem do construtor ("builder check") no fim da descoberta**
- Um agente só leitura faz o papel do implementador que não pode falar com quem escreveu, lê o plano completo e lista só as perguntas em que teria de chutar e o chute importaria, por importância. O autor separa: já respondida (vai para o plano), menor (decide e marca como decisão sua), do usuário (uma única rodada).
- Forma: um passo `checar-construtor` na fase `resumo`, antes de `definir_tarefas`, rodando o agente `implementador` em modo só leitura (ou um agente novo `construtor` de papel `revisor`), com o prompt curto; o designer recebe a lista e faz no máximo uma chamada a `perguntar` com as perguntas "do usuário" (ou nenhuma). Vale também para as bancadas finas (api, banco-de-dados): é o jeito barato de dar a elas uma descoberta mínima sem copiar as fases da front-end.
- Diferença importante para a lição da v19 e da v5.0.6: não é um verificador em laço nem um juiz de aprovação; é **uma** passada que produz perguntas, triadas pelo autor. O Superpowers não publicou número sobre o efeito disso: trate como hipótese.
- Custo: uma execução só leitura por bancada (o plano inteiro como entrada). Medir: perguntas do implementador e itens "faltou informação no plano" nas fases de implementação, com e sem a checagem; e quantas perguntas chegam ao usuário (meta: poucas e decisivas).

**G. Micro-testes de redação no bench, com controle**
- O método mais barato do Superpowers (US$ 0,15-0,30 por amostra, segundos por iteração, contra US$ 12 e 50 minutos de um eval completo): uma chamada por amostra, com o contexto real em que a orientação vai viver; controle sem orientação; 5+ repetições; placar por regex **mais leitura manual de cada acerto**; variância como métrica; "se o controle não falha, não escreva a regra".
- Isso encaixa nas lições medidas do Armes (4 tentativas de regra em prosa no ruído): antes de gastar uma execução cheia do bench, testar a redação do prompt do designer, do verificador, do chefe e das descrições de ferramenta.
- Forma: `bench/micro/` com um runner que recebe (variante de texto, cenário, extrator de placar) e grava as amostras; uma técnica do registro do tipo `perfil-agente` ou `verificador` só sobe de versão com o resultado anexado.
- Custo: poucos dólares por pergunta de redação. Medir: é a própria ferramenta de medida.

**H. Classificar cada "não..." dos prompts pela doutrina e trocar os de composição por receitas**
- Doutrina medida: (1) regras de tropeço com tokens concretos funcionam; (2) tabelas de reconhecimento funcionam; (3) proibição de diretiva discreta funciona quando não há incentivo concorrente; (4) proibição de **composição** (a forma da saída) sai pela culatra quando o modelo tem agenda própria; (5) cláusula de nuance anexada a uma receita vencedora piora; (6) empate fica com o texto mais curto.
- Exemplos no Armes (para micro-testar, não para mudar no escuro): "Mostre, não descreva... nada de parágrafos longos ou tabelas no lugar do visual" (composição → receita: "cada componente aparece numa tela do app, com legenda de até uma linha"); `definir_tarefas.foco` "o que fazer e o que NÃO fazer" (convida listas negativas; receita: "objetivo, arquivos, critério de pronto"); "Uma pergunta por vez, sempre com opções... Pergunta aberta só quando não há como propor (ex.: ...), e mesmo assim com opções de atalho" (nuance empilhada). "Não grave fora de src/..." é política e o Armes já garante com `gravarEm` em código: pode até sair do prompt.
- Arquivos: `bancadas/*/bancada.yaml`, descrições em `src/projects/fases.ts`. Custo: zero em tokens (tende a encurtar). Medir: via G.

**I. Tipo e tier do verificador: revisor barato advoga pelo defeito**
- L3 do Superpowers: Haiku como revisor pegou 0/10 defeitos plantados na severidade certa e chegou a elogiar o defeito. A v19 do Armes usou "mesmo Haiku" como verificador final (`docs/ARQUITETURA-REVISAO.md:199`). **Inferência**: parte do "não discriminou" da v19 pode ser o tier do verificador, e não só a ideia de verificar no fim.
- Forma: o `verificador-design` (e qualquer verificador de bancada) deve ter piso de tier (medium ou heavy), além de ser de outro provedor; a escolha "outro provedor" não pode cair num modelo pequeno por ser o único disponível daquele fabricante. Registrar no `EstadoFases.modelos` o tier usado, para o bench separar efeito de provedor e efeito de tier.
- Arquivos: `src/projects/fases.ts` (`fabricanteDe`, seleção de modelo do verificador), `src/commander/` (roteador). Medir: cenário de defeitos plantados com verificador em tiers diferentes; taxa de pegos e de falsos rejeites.

**J. Bench de bancadas: cenários com usuário simulado, defeito plantado e pós-checagens determinísticas**
- O Armes mede o laço de código em tarefas de programação; as bancadas (o que o Breno quer que guie o desenvolvimento) não têm medida. O Superpowers mede o fluxo de descoberta com métricas simples e úteis: perguntas de enchimento (41 → 23), porquê antes da abordagem (33/33), construir antes da aprovação (4 → 0), perguntas que o projeto já respondia, decisões de processo perguntadas.
- Forma: `bench/bancadas/` com cenários YAML: briefing oculto para um "usuário simulado" (modelo barato que responde às perguntas do cartão com base no briefing), roteiro de fases, e pós-checagens determinísticas no plano e nos arquivos (seções preenchidas, restrições respeitadas, nada gravado fora de `gravarEm`, nenhuma pergunta cuja resposta estava no briefing inicial, número de perguntas por fase). Para verificadores: artefatos com slop plantado e artefatos limpos (para medir falso rejeite, a métrica que o Armes já viu explodir em 58%).
- Juiz LLM só como complemento, nunca como porteiro (lição do Armes e do próprio Superpowers, que combina critérios com pós-checagem determinística e leitura manual).
- Custo: cenários de descoberta custam pouco (perguntas e plano, sem implementação). Medir: é a régua para todas as outras ideias.

### 8.2 Ideias de relevância média

**K. Reconciliar "verificador independente" com as lições do Armes**
- O Superpowers mantém dois tipos de revisão que funcionam: revisor por tarefa de **código** (com diff, evidência `arquivo:linha`, tier mid ou acima) e revisor final do ramo no **modelo mais capaz**. E removeu os que não funcionaram: revisão de **documento** por subagente em laço (dobrou o tempo sem ganho) e revisão duplicada depois de cada tarefa (v7.1.0).
- Para o Armes: a v19 testou um verificador final em problemas de uma função com oráculo/fuzz (bench), onde o teste visível já discrimina quase tudo. Em fluxo de produto com várias tarefas, o que o revisor pega é **desvio de spec entre tarefas** (restrição de versão violada, entrada implícita quebrada, defeito exigido pelo plano). **Inferência**: o resultado da v19 não se transfere automaticamente para as bancadas. Recomendo medir no bench de bancadas (J) uma revisão final de bancada (implementação inteira, diff desde o início da fase, modelo heavy, com "Declined to judge" e "o spec é documento de visão"), antes de decidir.
- Arquivos: `src/projects/fases.ts` (passo de revisão no fim da última fase de implementação, usando o papel `revisor` que já existe na front-end e hoje não roda no fluxo de fases).

**L. Ledger de decisões e retomada estrutural**
- O plano por bancada (`plano/front-end.md`) já é a memória entre execuções e a identidade é estrutural (caminho por bancada, estado no `BenchRow`). O que falta é o **registro de decisões tomadas pelo agente** e de **pendências menores**, para chegarem ao usuário (ideias A e E) e sobreviverem entre execuções. Formato de linha fixo, gravado pelo app (não pelo agente), numa seção do plano.
- Para o chefe persistente (que não tem compactação no laço real, `docs/PARIDADE.md` item 17): ele já recebe o `ResumoEstado` derivado do banco a cada vez, que é a solução estrutural certa ("confie no ledger, não na lembrança"). Manter assim quando a compactação entrar.

**M. Dimensionamento dito em voz alta, com catraca, e aprovação que nunca escala**
- O Armes mediu que classificar dificuldade **antes** não discrimina (AUC 0,50). O Superpowers chegou a algo parecido por outro lado: o texto absoluto suprimia a discriminação, e a saída foi deixar o modelo classificar **depois de entender a intenção**, dizer a classificação ao usuário (que pode sobrescrever), escolher o caminho mais pesado na dúvida e só subir nunca descer.
- Forma: no chefe, quando o pedido não cobre bancada nenhuma (hoje cai direto em "TAREFA:" → Planner → aprovação → Implementer), oferecer três caminhos ditos em uma linha: "mudança que cabe numa mensagem" (mostra a mudança e pede o sim, sem plano), "pequena" (plano curto no chat), "projeto" (abrir bancada/descoberta). A aprovação continua em todos.
- Arquivos: `src/projects/chefe.ts` (`systemDoChefe`), `workflows/plan-and-build.yaml`. Medir: no bench de bancadas, quantos pedidos pequenos viraram cerimônia completa e quantos grandes foram subdimensionados.

**N. Perguntas de descoberta: porquê aberto primeiro, menu com recomendação só para escolhas nomeáveis**
- O designer do Armes pergunta "sempre com opções (2 a 4) e a sua recomendação". O Superpowers testou os dois extremos: menus "conduzem o usuário às suposições do agente" (anti-objetivo do rebuild), mas "qual?" seco também é ruim; a versão atual faz pergunta aberta para intenção/porquê, opções com recomendação quando a escolha é nomeável, e não pergunta o que o projeto ou o contexto já responde nem decisões de processo. Também: o "acho que é para X" corrigível reduziu perguntas de porquê de 15/35 para 6/35.
- Forma: ajustar o prompt do designer e a descrição de `perguntar` (onde o Armes mediu que regra funciona): `opcoes` opcional quando a pergunta é de intenção; descrição com a regra "pergunte só se a resposta muda o que será construído e nada já responde". Arquivos: `bancadas/front-end/bancada.yaml`, `src/projects/fases.ts` (`validarPergunta`, hoje exige 1 a 6 opções). Medir: métricas de J (enchimento, perguntas já respondidas).

**O. Retomar o autor na correção para reaproveitar cache**
- O Superpowers retoma o implementador nas rodadas 1-3 porque ele tem o contexto. No Armes cada passo é execução nova; numa correção, o autor relê plano, guias e arquivos. **Inferência**: continuar a mesma conversa do autor (mesmo prefixo) na rodada de correção aproveitaria o cache de prefixo que o Armes já otimiza, e evitaria a re-exploração. Precisa de medição, porque há o risco de herdar o contexto que errou (por isso o Superpowers troca para um agente novo e mais capaz nas últimas rodadas).
- Arquivos: `src/projects/manager.ts` (como o passo vira sessão), `src/core/session.ts`. Medir: custo e acerto da rodada de correção, retomando × nova.

**P. Diagnóstico de execução como recurso do chefe**
- O diagnosing-superpowers transforma "por que ficou caro / por que refez" num relatório com evidência. O Armes já guarda eventos e custo em SQLite. Um comando do chefe ("por que essa bancada custou isso?") que agrega por passo, rodada, ferramenta e maiores saídas, sem LLM no cálculo, e cita os eventos, ajudaria o Breno a guiar o próprio Armes. Arquivos: `src/projects/global.ts`, `src/core/store.ts`. Custo baixo.

### 8.3 Relevância baixa (ou já resolvido no Armes)
- Linha `model:` obrigatória, "não despache subagentes", "não pré-julgue o revisor", espera orientada a evento: o Armes compõe em código, não tem subagentes no app (`docs/PARIDADE.md` item 4) e escolhe modelo por tier. Nada a fazer, salvo quando `spawn_subagent` sair do simulador: aí vale copiar o contrato "trabalhador não despacha revisor".
- Guarda de branch e "pergunte antes de apagar arquivos não commitados": relevante quando a bancada de publicação fizer merge/limpeza; o Armes tem snapshots por execução.
- Limite de 20 mil bytes e `references/` lidas no passo: o Armes já injeta guias por fase (progressive disclosure por código). Vale um teste simples de tamanho para guias e prompts de bancada, porque eles entram em todo pedido de passo.
- Batching de edições pequenas e iguais: a fase "elementos" já agrupa por tipo.

### 8.4 O que NÃO trazer (e por quê)
- **Tom "EXTREMELY-IMPORTANT / 1% de chance / você não tem escolha"** do `using-superpowers`: é o mecanismo de gatilho de skills num harness alheio. O Armes dispara bancadas e fases por código e pelo chefe; e mediu que prosa forte no prompt geral não ajuda.
- **Laço de revisão de documento (plano/spec) por subagente**: o próprio Superpowers mediu que dobrava o tempo sem ganho (v5.0.6); casa com a v19 do Armes. A checagem do construtor (F) é diferente: uma passada, gera perguntas, não aprova nada.
- **Controlador LLM orquestrando cada despacho**: é a metade do custo deles. O Armes já evita isso com o laço de fases em código; não migrar a orquestração de fases para o chefe.
- **Rebaixar verificador para o tier mais barato para economizar**: morreu nos gates deles (L3) e é suspeito na v19.
- **Mostrar orçamento/estado variável a cada turno ou mexer no começo do contexto**: o Armes mediu 2,8× o custo; o Superpowers viu o mesmo efeito no Pi (bootstrap que mudava a primeira mensagem). Qualquer injeção (restrições globais, decisões) deve ir num ponto estável do pedido de cada passo, não mudar o prefixo de uma sessão em andamento.
- **Podar histórico para economizar**: o Armes mediu +28% a 45%. O Superpowers economiza por outro caminho: **não colocar** o artefato no contexto (arquivo em vez de colar), que é o que B faz.
- **Agrupar várias tarefas num despacho**: contra a tese deles (polui o contexto e engrossa o gate), exceto edições pequenas iguais.
- **Copiar os textos deles palavra por palavra**: a doutrina deles diz que redação afinada depende de modelo e contexto; em português e com outros provedores, precisa de micro-teste (G).
- **Hooks e scripts do repositório**: a política de execução zero do Armes vale; só ideias e formatos.

### 8.5 Ordem sugerida
1. B (pacote de diff) e D (campos estruturais): baratos, pré-requisitos.
2. A (laço com severidade, escopo e decisões no teto) e C (gate de conclusão na ferramenta).
3. G (micro-testes) e J (bench de bancadas) para medir A-F antes de espalhar para as bancadas finas.
4. E (decisões na implementação), F (checagem do construtor), N (perguntas), H (redação).
5. I e K com dados de J; M e O depois.

## 9. Riscos e antipadrões (vistos na evolução deles)

- **Inflação de cerimônia**: o brainstorming foi a 2.600 palavras de roteamento e gates e virou "formulaico e irritante" (v7.0.0 → v7.0.1). Risco direto para a front-end do Armes, que tem seis fases de descoberta: medir perguntas de enchimento.
- **Gate absoluto mata discriminação** (T4): "regardless of perceived simplicity" empurrou tudo para a cerimônia completa.
- **Laço sem teto e re-revisão completa** geram churn (18 rodadas numa tarefa quando o teto se perdeu na compactação).
- **Revisor barato advoga pelo defeito**; **controlador que treina o revisor** a ignorar achados; **revisões duplicadas** (trabalhador que lança revisor; revisão genérica depois da revisão de tarefa).
- **Juiz que só lê texto** e "regenerar evidência que não leu" re-rodando suítes.
- **Proibição de composição** piora a saída; **nuance anexada** a uma receita piora; **isenção** não delimita.
- **Armadilha da descrição**: resumo do fluxo no campo de gatilho vira atalho.
- **Gates de uma execução só** (eles chamam de a metodologia mais fraca da própria campanha); **fixtures com pistas** (hashes falsos, autor único) produzem conclusões pelo motivo errado.
- **Teste de string em prompt** ("o arquivo contém a frase X") não prova comportamento.
- **Cenários de teste instalados junto da skill** podem ser lidos pelo agente no meio de uma tarefa; uma palavra-chave no texto de uma skill disparou "pensamento estendido" em toda sessão (v6.0.0). Para o Armes: manter cenários e fixtures do bench fora de `bancadas/` e varrer prompts de bancada por palavras que o provedor trate como comando.
- **Rulings em segredo**: decisões tomadas pelo agente que não chegam ao humano. A lista exaustiva no fim é o antídoto.
- **Tensão não resolvida deles**: planos com código completo executaram mais barato (L1), mas a v6.4.2 passou a planos só com decisões (planejar ficou 4× mais rápido, com paridade em 9/9). Para o Armes, a escolha depende de onde está o custo (planejar no heavy × implementar no light): medir as duas formas no bench.

## 10. Licença e cuidados para adaptar

- `LICENSE`: MIT, "Copyright (c) 2025 Jesse Vincent". Permite usar, adaptar e redistribuir, inclusive comercialmente, mantendo o aviso de copyright e a licença em cópias de partes substanciais. Adaptar ideias e formatos (laço de correção, severidade, pacote de diff, campos do plano, método de micro-teste) não exige nada; copiar textos de prompt traduzidos é obra derivada: manter o crédito num `NOTICE` ou no cabeçalho da técnica no registro.
- O harness de evals (`superpowers-evals`, Quorum) é outro repositório; não está aqui e não verifiquei a licença dele.
- Política do Armes: só ideias e formatos, nada executado; os scripts deles (`task-brief`, `review-package`, `sdd-workspace`) são bash: reimplementar em TypeScript no núcleo, que é onde o Armes já tem git e snapshots.
- Os números deles são de Claude/Codex/Gemini em inglês, com modelos de 2026. Pela própria doutrina deles, redação não se transfere entre modelo, idioma e contexto sem micro-teste. Tratar cada número como hipótese para o bench do Armes, não como resultado.
