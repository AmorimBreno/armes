# Experimentos negativos

> Registro estruturado pelo esquema do ledger de promoção (`src/tecnicas/ledger.ts`, ECON-12). Todo experimento que não superou o controle ou violou a relação custo × qualidade fica documentado aqui para evitar que técnicas já refutadas voltem ao padrão (INC-64).
>
> **Nota metodológica:** os seis experimentos abaixo foram executados entre 03/12/2026 e 08/12/2026, antes da introdução do pré-registro formal de `ledger.yaml`. Os números, amostras, fontes de custo e fontes primárias foram consolidados diretamente dos relatórios do repositório (`README.md`, `bench/vs-claude-code/RODADAS.md`, `bench/hard/FUNIL.md`, `bench/routing/RESULTADOS.md`, `docs/RELATORIO-TCC.md`, `docs/ARQUITETURA-REVISAO.md`).

## Resumo

| Experimento | Controle | Desenho | Resultado (n / faixa) | Fonte de custo | Decisão | Data |
|---|---|---|---|---|---|---|
| Poda do histórico (`observation masking`) | Histórico íntegro com prefixo estável em cache | simulacao | n=7 tarefas (falhas=0, timeouts=0): custo **+28% a +45%** sobre o controle | `table` | `descartar` | 2026-12-06 |
| `showBudget` por turno (v10) | Armes v5 sem bloco volátil por turno | pareado | n=27 (falhas=12, timeouts=0): **56%** (15/27) vs 57% (v5); custo **2,8×** (US$ 0,023 vs US$ 0,008/exec) | `table` | `descartar` | 2026-12-07 |
| v18 — parada rígida pelo resultado do teste | Armes v17 (21/30, US$ 0,062/resolvida) | pareado | n=30 (falhas=15, timeouts=0): **15/30 (50%)** vs **21/30 (70%)** na v17; US$ 0,085 vs US$ 0,062/resolvida | `table` | `manter-controle` | 2026-12-07 |
| v19 — verificador LLM genérico no fim | Armes v17 (21/30, US$ 0,062/resolvida) | pareado | n=30 planejados / 28 válidos (falhas=10, timeouts=0): **20/28 (71,4%)** vs 21/30 (70%); custo **2×** (US$ 0,082/exec, US$ 0,115/resolvida); sem discriminação (18/23 vs 13/16) | `table` | `descartar` | 2026-12-07 |
| Classificar dificuldade antes de começar | Barato-primeiro (`light`) + cascata por verificador | nao-pareado | n=111 rotuladas (falhas=0, timeouts=0): **AUC 0,50** (p_light vs não-light); acurácia 6%–13% (v1) e 29% (v2); superestimação 68%–94% | `table` | `descartar` | 2026-12-03 |
| Juiz LLM só textual como porteiro (T4) | Verificadores determinísticos executáveis + fuzzer (9,1% FR) | replay | n=96 (88 corretas, 8 incorretas; falhas=0, timeouts=0): melhor funil reprovou **58% (51/88)** das corretas (juiz v1: 100%, v2: 48%) com 2,1% de falsos aceites | `table` | `descartar` | 2026-12-03 |

## Registros completos

### 1. Poda do histórico (`observation masking`) (`poda-historico`)

- **Hipótese:** Substituir resultados antigos de ferramentas por `"[omitido]"` reduz tokens de entrada e diminui o custo total em dólar das sessões do agente.
- **Controle:** Histórico íntegro (somente acréscimo), preservando o prefixo estável para leitura de cache.
- **Desenho:** simulacao (reprodução pareada nas 7 tarefas do laboratório `bench/` com diferentes comprimentos de sessão)
- **Efeito mínimo:** Redução de custo total em dólar >= 10% sem perda de recall/acerto.
- **n calculado:** 7
- **Fonte de custo:** `table`
- **Orçamento:** US$ 0.00
- **Regra de parada:** Encerrar simulação ao cobrir todas as tarefas e perfis de sessão do laboratório.
- **Regra de decisão:** Promover somente se reduzir custo em US$ sem degradar acerto; descartar se aumentar custo por invalidação de cache.
- **Resultado:** Custo subiu **+28% a +45%** nas variantes com poda em relação ao controle sem poda; nas sessões reais da rodada 4–6 (`v3`), remover a poda manteve acerto sem prejuízo (n = 7, falhas = 0, timeouts = 0)
- **Decisão:** `descartar`
- **Assinatura humana:** Breno (consolidação histórica ECON-12)
- **Data:** 2026-12-06
- **Evidência:** `README.md` ("Não podar o histórico"), `docs/RELATORIO-TCC.md`, `docs/ARQUITETURA-REVISAO.md` (§6 item 5), `docs/PLANO-FLUXO-DESENVOLVIMENTO.md` (§2, §8).
- **Lição:** Reescrever mensagens antigas no meio do histórico invalida o cache de prefixo e faz o provedor recobrar escrita/entrada cheia. Nunca podar histórico por turno; usar prefixo estável somente acréscimo e avaliar recomeço apenas em fronteira de tarefa/fase.

### 2. `showBudget` por turno (`show-budget-v10`) — v10

- **Hipótese:** Injetar o orçamento restante (US$ e turnos) no pedido a cada turno ajuda o modelo a dosar o esforço e melhora o acerto nas 9 tarefas difíceis.
- **Controle:** Armes v5 (prefixo estável sem bloco volátil por turno; 57% de acerto, US$ 0,008/execução, n=54).
- **Desenho:** pareado (9 tarefas difíceis × 3 réplicas = 27 execuções, Haiku 5.5 via OpenRouter, `bench/vs-claude-code/RODADAS.md` rodada 8)
- **Efeito mínimo:** Ganho >= 15 pp nas 9 difíceis sem aumento desproporcional de custo.
- **n calculado:** 27
- **Fonte de custo:** `table`
- **Orçamento:** US$ 1.00
- **Regra de parada:** Parar ao completar 3 réplicas × 9 tarefas ou atingir teto do lote.
- **Regra de decisão:** Promover somente se subir acerto acima do ruído com custo por tarefa resolvida igual ou menor que o controle.
- **Resultado:** **56% (15/27)** de acerto contra **57% (31/54)** na v5 (sem ganho), com custo multiplicado por **2,8×** — US$ 0,023/execução contra US$ 0,008/execução da v5 (n = 27, falhas = 12, timeouts = 0; custo observado: US$ 0.6210)
- **Decisão:** `descartar`
- **Assinatura humana:** Breno (consolidação histórica ECON-12)
- **Data:** 2026-12-07
- **Evidência:** `README.md` ("Cache estável do prefixo"), `bench/vs-claude-code/RODADAS.md` (Rodada 8, tabela v10), `docs/ARQUITETURA-REVISAO.md` (§6 item 3), `docs/PLANO-FLUXO-DESENVOLVIMENTO.md` (§2, §8).
- **Lição:** Qualquer bloco volátil (orçamento, contador de turno, estado mutável) injetado no prefixo a cada turno quebra o cache de prompt e multiplica o custo por quase 3× sem melhorar o acerto.

### 3. v18 — parada rígida pelo resultado do teste (`perfil-v18`) — v18

- **Hipótese:** Exigir que o último comando reconhecido como teste tenha saída estritamente positiva (`verifyResult` rígido) antes de permitir o encerramento impede o agente de parar cedo com defeitos sutis em h2, h6 e h9.
- **Controle:** Armes v17 (21/30 = 70% em h2, h6 e h9; US$ 0,062 por tarefa resolvida).
- **Desenho:** pareado (3 tarefas difíceis que separam os braços — h2 regex, h6 resolvedor de dependências, h9 mini SQL — × 10 repetições = 30 execuções por braço, Haiku 5.5 via OpenRouter)
- **Efeito mínimo:** Ganho claro sobre 21/30 (≥ 25/30) sem degradar custo por tarefa resolvida.
- **n calculado:** 30
- **Fonte de custo:** `table`
- **Orçamento:** US$ 3.00
- **Regra de parada:** Completar 10 repetições por tarefa nas 3 células (h2, h6, h9).
- **Regra de decisão:** Promover somente se superar a v17 em acerto e mantiver custo por tarefa resolvida competitivo; manter controle em caso de empate ou queda.
- **Resultado:** **15/30 (50%, IC 95% Wilson 33%–67%)** contra **21/30 (70%, IC 95% 52%–83%)** da v17 — queda de 20 pontos percentuais; custo por tarefa resolvida subiu de US$ 0,062 para **US$ 0,085** (+37%) (n = 30, falhas = 15, timeouts = 0)
- **Decisão:** `manter-controle`
- **Assinatura humana:** Breno (consolidação histórica ECON-12)
- **Data:** 2026-12-07
- **Evidência:** `README.md` ("Resultados, com as ressalvas"), `docs/ARQUITETURA-REVISAO.md` (§5.2), `docs/PLANO-FLUXO-DESENVOLVIMENTO.md` (§2, R2, INC-07).
- **Lição:** Endurecer a regra de parada no laço sem classificador de comandos preciso bloqueia encerramentos legítimos e degrada tanto o acerto quanto o custo por sucesso. Classificação de comandos deve informar primeiro; mudanças na regra de parada exigem validação pareada dedicada (`INC-07(b)`).

### 4. v19 — verificador LLM genérico no fim (`verificador-v19`) — v19

- **Hipótese:** Rodar um verificador LLM independente no encerramento da v17 detecta falhas sutis que passam nos testes visíveis e devolve o turno para correção, elevando o acerto em h2, h6 e h9.
- **Controle:** Armes v17 (21/30 = 70%; ~US$ 0,041–0,066 por execução; US$ 0,062 por tarefa resolvida).
- **Desenho:** pareado (h2, h6 e h9 × 10 repetições planejadas, Haiku 5.5 via OpenRouter; análise adicional de poder discriminatório em 40 execuções)
- **Efeito mínimo:** Ganho claro em h6 + h9 sem regressão nas demais tarefas e sem degradar custo por sucesso.
- **n calculado:** 30
- **Fonte de custo:** `table`
- **Orçamento:** US$ 4.00
- **Regra de parada:** Completar lote de 30 execuções (28 concluídas válidas no braço v19).
- **Regra de decisão:** Aceitar somente se ganhar em h6 + h9 e o custo por sucesso não piorar.
- **Resultado:** **20/28 (71,4%)** contra **21/30 (70,0%)** da v17 (empate dentro do ruído), mas **dobrou o custo** (US$ 0,082 por execução; **US$ 0,115 por tarefa resolvida** contra US$ 0,062 da v17, +85%). O verificador não discriminou: apontou divergência em 23 de 40 execuções, mas **18/23 (78%)** passaram nos testes ocultos, praticamente igual às **13/16 (81%)** em que não apontou divergência (n = 30, falhas = 10, timeouts = 0; 2 execuções incompletas contabilizadas no denominador planejado)
- **Decisão:** `descartar`
- **Assinatura humana:** Breno (consolidação histórica ECON-12)
- **Data:** 2026-12-07
- **Evidência:** `README.md` ("Resultados, com as ressalvas"), `docs/ARQUITETURA-REVISAO.md` (§5.2), `docs/PLANO-FLUXO-DESENVOLVIMENTO.md` (§2, §6.3 regra 4, §8).
- **Lição:** Um juiz LLM genérico ao final dobra o custo sem discriminar soluções certas de erradas. Juízes LLM só devem rodar atrás de portas determinísticas (G0), sobre diff focado com critério explícito e prova ancorada, e apenas quando o nível escolhido pelo usuário paga por isso.

### 5. Classificar dificuldade antes de começar (`classificador-dificuldade`)

- **Hipótese:** Classificar a dificuldade da tarefa antes da execução (por regras, TF-IDF ou LLM) permite rotear direto para o tier correto (`light`/`medium`/`heavy`) e economizar em relação à cascata.
- **Controle:** Estratégia barato-primeiro (`sempre-light` + cascata escalando só quando o verificador falha: 100% em n=82 por US$ 0,042/tarefa na rodada 1; 100% em 31 tarefas × 3 réplicas por US$ 0,065/tarefa na rodada 2).
- **Desenho:** nao-pareado (bateria de roteamento `bench/routing`: rodada 1 com 84 tarefas / 82 rotuladas; rodada 2 com 115 tarefas / 111 rotuladas, incluindo 31 tarefas `hh`)
- **Efeito mínimo:** AUC >= 0,75 na separação `light` vs `não-light` e custo médio por tarefa inferior à cascata barato-primeiro.
- **n calculado:** 84
- **Fonte de custo:** `table`
- **Orçamento:** US$ 30.00
- **Regra de parada:** Encerrar após avaliar todos os classificadores na bateria r1 e na calibração r2.
- **Regra de decisão:** Promover roteamento preditivo somente se discriminar dificuldade melhor que o acaso e vencer a cascata em US$/tarefa.
- **Resultado:** **AUC = 0,50** (`p_light` contra "não-light" em n=111: 100 `light` vs 11 `não-light`, equivalente ao acaso; Brier 1,02). Acurácia de 6%–13% na v1 (superestimação 85%–94%) e 29% na v2 calibrada (superestimação 68%). Custo do pipeline roteado: US$ 0,245–0,87/tarefa contra **US$ 0,042–0,065/tarefa** da cascata (n = 111, falhas = 0, timeouts = 0)
- **Decisão:** `descartar`
- **Assinatura humana:** Breno (consolidação histórica ECON-12)
- **Data:** 2026-12-03
- **Evidência:** `bench/routing/RESULTADOS.md` (Rodadas 1 e 2), `README.md` ("Roteador barato-primeiro e cascata"), `docs/ARQUITETURA-REVISAO.md` (§3, §6 item 7), `docs/PLANO-FLUXO-DESENVOLVIMENTO.md` (§2, §8).
- **Lição:** Prever dificuldade só pelo enunciado não discrimina o que realmente vai falhar. Nunca escolher modelo ou nível de verificação por classificador prévio; usar escolha explícita do usuário (nível) ou escalada guiada por verificação concreta.

### 6. Juiz LLM só textual como porteiro (`juiz-textual-t4`) — T4

- **Hipótese:** Um juiz LLM de outra família analisando apenas a especificação e o código (sem execução) consegue barrar soluções incorretas com < 3% de falsos aceites e baixo falso rejeite para guiar a cascata.
- **Controle:** Portas determinísticas executáveis (testes visíveis + comandos) e fuzzer executável gerado por especificação (T8: 2,1% falsos aceites e 9,1% falsos rejeites).
- **Desenho:** replay (avaliação offline sobre as 96 execuções reais do PR #6 em `bench/hard/data/solutions`: 88 corretas e 8 incorretas nos testes ocultos)
- **Efeito mínimo:** Falsos aceites < 3% com taxa de falsos rejeites suficientemente baixa para vencer Opus direto (US$ 0,589/tarefa) e aproximar-se do oráculo (US$ 0,142/tarefa).
- **n calculado:** 96
- **Fonte de custo:** `table`
- **Orçamento:** US$ 1.00
- **Regra de parada:** Avaliar todas as 96 soluções gravadas em cada combinação do funil.
- **Regra de decisão:** Promover como porteiro somente se mantiver falsos aceites < 3% e falsos rejeites <= 15% (limite superior unilateral de 95%).
- **Resultado:** Melhor funil combinado (visíveis + testes gerados + juiz v2 + trapaça) obteve 2,1% (2/8) de falsos aceites mas **reprovou 58% (51/88) das soluções corretas**. Isoladamente: juiz v1 teve **100% (88/88)** de falsos rejeites (cascata custou US$ 0,768/tarefa, pior que Opus direto); juiz v2 pós-hoc teve **48% (42/88)** de falsos rejeites e 4/8 falsos aceites; testes gerados pelo agente pegaram **0/8** defeitos; heurística de trapaça bloqueou **16% (14/88)** das corretas (n = 96, falhas = 0, timeouts = 0; custo observado: US$ 0.3000)
- **Decisão:** `descartar`
- **Assinatura humana:** Breno (consolidação histórica ECON-12)
- **Data:** 2026-12-03
- **Evidência:** `bench/hard/FUNIL.md`, `README.md` ("Verificador"), `docs/DESENHO-VERIFICADORES.md` (§1), `docs/ARQUITETURA-REVISAO.md` (§3, §6 item 8), `docs/PLANO-FLUXO-DESENVOLVIMENTO.md` (§2, §8).
- **Lição:** Juiz LLM que lê apenas texto reprova metade das soluções boas e destrói a economia da cascata (e revisões adversariais puramente textuais repetem a mesma classe de falha). Toda verificação começa por portas determinísticas executáveis (G0); juiz LLM só entra atrás do G0 com prova ancorada e veredito calculado em código.
