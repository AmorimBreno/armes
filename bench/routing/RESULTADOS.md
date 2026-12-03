# Medição do roteador do Commander — resultados

Gerado em 2026-12-03 por `npx tsx bench/routing/evaluate.ts` (dados em `data/results.json`, `data/runs.jsonl`) e `node bench/routing/charts.mjs` (gráficos em `charts/`).
Preços: tabela oficial https://platform.claude.com/docs/en/about-claude/pricing, lida em 2026-12-03 (`data/pricing.json`). Haiku 5.5 US$0,10/0,50 por Mtok (entrada/saída), Sonnet 5.5 US$2/10, Opus 5.5 US$4/20.

## Resumo honesto

- **84 tarefas** (14 classes), 82 com rótulo. Rótulo = menor modelo que passa o verificador (Haiku→light, Sonnet→medium, Opus→heavy). **Distribuição: 73 light, 8 medium, 1 heavy.** hx-a08 e hx-c05 nenhum modelo resolveu (suspeita de defeito do verificador; fora da acurácia).
- Os rótulos são dominados por *light*: Haiku 5.5 resolveu 73/82 (89%). Por isso **o benchmark mede pouco a capacidade de separar medium de heavy** (1 exemplo heavy, 8 medium). Intervalos de confiança são largos.
- **Medido:** todos os classificadores superestimam muito (por desenho, "na dúvida, o nível mais alto"): acurácia 6–13%, subestimação ≤1%, superestimação 85–94%. O LLM classifier manda 51 das 73 tarefas light para heavy.
- **Resultado central (medido + estimado):** neste conjunto, *sempre-light com cascata* (começa no Haiku e escala se o verificador falhar) resolve 100% (82/82) por US$0,042/tarefa, contra US$0,25 do roteado e US$0,36 de sempre-heavy. O roteador, como configurado, **custou mais do que ajudou**; a cascata é o componente que gera valor.
- O custo do próprio roteador é desprezível: ~US$0,00006 por classificação (estimado a partir de tokens × preço Haiku, API direta).

## Classificadores (n=82, IC 95% Wilson)

| Classificador | Acurácia | Subestima | Superestima |
|---|---|---|---|
| regras | 13% [8–22] (11/82) | 1% (1/82) | 85% [76–91] |
| similaridade TF-IDF kNN (LOO) | 10% [5–18] | 1% | 89% [80–94] |
| LLM Haiku (saída estruturada) | 6% [3–13] (5/82) | 0% | 94% [87–97] |
| completo regras+sim+LLM | 10% [5–18] | 1% | 89% |
| completo sem viés conservador | 12% [7–21] | 1% | 87% |
| baseline sempre-light | 89% [80–94] | 11% | 0% |
| baseline sempre-medium | 10% | 1% | 89% |

Regras decidem 52/82; quando decidem, acertam 21% [12–34]. Nos 8 medium as regras acertaram 8/8 (só nos exemplos que as inspiraram, risco de sobreajuste). Embeddings neurais não foram possíveis (rede bloqueada); usamos TF-IDF, que não ajudou: tarefas parecidas em texto têm níveis diferentes.

## Pipeline (medido onde `measuredCellFraction`=1; senão estimado)

| Estratégia | Resolvidas | Custo total US$ | US$/tarefa | Tentativas | Fração medida |
|---|---|---|---|---|---|
| sempre-light | 73/82 (89%) | 0,96 | 0,012 | 1,00 | 100% |
| light + cascata | 82/82 | 3,43 | 0,042 | 1,12 | 100% |
| roteado | 81/82 | 20,06 | 0,245 | 1,00 | 18% |
| roteado + cascata | 82/82 | 20,81 | 0,254 | 1,01 | 19% |
| sempre-medium | 81/82 | 14,34 | 0,175 | 1,00 | 20% |
| sempre-heavy | 81/82 | 29,16 | 0,356 | 1,00 | 10% |
| oráculo | 82/82 | 3,00 | 0,037 | 1,00 | 100% |

Células (tarefa, nível) não executadas são **estimadas**: passa se nível ≥ rótulo; custo = mediana das células medidas do mesmo modelo e tipo. Custos incluem o prefixo fixo (~44k tokens) do subagente; a coluna `totalNetCostUsd` em `results.json` exclui o prefixo da 1ª chamada (ex.: sempre-light US$0,74). Quanto à cascata: 1 falha de primeira tentativa, 1 resgatada.

Teste de monotonicidade (Sonnet em 5 tarefas difíceis que o Haiku passou: hx-a04, hx-b01, hx-b03, hx-a05, hx-c07): 5/5 passaram. Única não monotônica conhecida: bug-08 (Sonnet passa, Opus e Haiku falham).

## Ameaças à validade

1. Tarefas escritas por Claude, pequenas e autocontidas (JS/Python); fáceis para o Haiku. Não representam bases reais grandes.
2. Rótulos fracos (8 tarefas julgadas por Opus cego, aprovado ≥75% dos critérios; só Haiku foi julgado), todas light.
3. Verificadores corrigidos depois de ver falhas (hx-b04: exigia idempotência de `unregister` e `get` com None que o enunciado não pedia; design-04, test-01). Com isso, hx-b04 passou nos três modelos. hx-a08 e hx-c05 seguem sem solução.
4. Subagentes herdam contexto do pai e têm todas as ferramentas (um deles postou por engano no chat do projeto; outros chamaram `read_documentation`); custo inclui sobrecarga do harness.
5. Tokens/custo do classificador LLM em `classifier-llm.json` são **estimados** (caracteres/4), não medidos.
6. Poucos exemplos medium/heavy (8/1): IC por nível muito largos; heavy não é avaliável.
7. Regras congeladas antes dos rótulos (commit 48227a0), mas escritas por quem já conhecia o estilo das tarefas.
8. Uma execução por célula; variância entre execuções não medida.
9. Duração por execução descartada (timestamps do subagente não confiáveis).

## Melhorias sugeridas

- Padrão **light-first + cascata** com roteador só para elevar o ponto de partida quando a evidência é forte (regras de alta precisão), em vez de padrão medium/heavy.
- Calibrar o classificador LLM com exemplos (few-shot) e remover o desempate "nível mais alto"; reavaliar.
- Conjunto mais difícil (repositórios reais, tarefas longas) para ter medium/heavy suficientes; múltiplas repetições por célula.
- Medir o custo do classificador em API direta; embeddings neurais quando houver rede.

Arquivos (rodada 1): `tasks/`, `data/{runs.jsonl,results.json,classifier-llm.json,judge-haiku.json,pricing.json}`, `charts/*.svg`, `AUTHORING.md`; código em `src/commander/`.

---

# Rodada 2 (2026-12-03) — calibração do classificador, conjunto difícil, réplicas e ponto de equilíbrio

Gerado por `npx tsx bench/routing/evaluate2.ts` (dados em `data/results-r2.json`, `data/runs.jsonl`, `data/classifier-llm-v2.json`) e `node bench/routing/charts2.mjs` (`charts/r2-*.svg`). Tudo abaixo **substitui** a rodada 1 onde houver conflito; a coluna "Δ" marca o que mudou.

## Resumo honesto (rodada 2)

1. **O viés do classificador LLM foi corrigido, mas ele continua sem poder de discriminação.** A v2 devolve probabilidades `p_light/p_medium/p_heavy` e escolhe o menor nível cuja probabilidade acumulada ≥ c. Com c=0,3 a acurácia sobe de 6% (v1) para 29% (todas, n=111), e a superestimação cai de 94% para 68%. Mas a **AUC de p_light contra "não-light" é 0,50** (100 light vs 11 não-light): a probabilidade não separa fáceis de difíceis. Na calibração, a probabilidade média atribuída ao rótulo verdadeiro é 0,25 (Brier 1,02, pior que um chute constante). Na prática o classificador reduz o viés por *desenho do limiar*, não por conhecer a dificuldade. Só c=0 (sempre o mais barato) tem acurácia alta (90%), porque 90% das tarefas são light.
2. **O conjunto difícil não ficou tão difícil quanto planejado.** 31 tarefas novas (multi-arquivo, bugs sutis, requisitos ambíguos, algoritmos): Haiku passou 84% das execuções (78/93; 16% de falha por execução; 26/31, 25/31, 27/31 nas três réplicas, DP entre réplicas 3,2 pp). Rótulos hh: 27 light, 2 medium (hh-05, hh-19), 0 heavy, 2 sem solução (hh-08, hh-10). Só 7 das 31 tarefas são instáveis no Haiku (passam em algumas réplicas), 2 falham sempre. Não obtivemos exemplos heavy reais; o objetivo (2) foi cumprido só em parte.
3. **A cascata "começa no mais barato, escala só no sinal do verificador" continua sendo a melhor política**, agora com réplicas: no conjunto difícil resolve 100% ±0 a US$0,065 ±0,004/tarefa, contra sempre-Opus US$0,870 ±0,007 (98,9% ±2,0) e sempre-Sonnet US$0,216 ±0,017 (96,6% ±6,0). O roteado v1/v2 custa US$0,67–0,87 (≈ sempre-Opus) porque manda quase tudo para heavy.
4. **Ponto de equilíbrio**: a cascata light→X deixa de compensar quando a taxa de falha do Haiku passa de **≈89% (X=Sonnet) ou ≈97% (X=Opus)** (custo bruto; líquido do prefixo do subagente: ≈85% e ≈95%). Observado: 7% das tarefas / 16% das execuções no conjunto difícil, 11% / 13% na rodada 1. Estamos **muito longe do equilíbrio**: a cascata compensa com folga. Em outras palavras: enquanto a tentativa falha custar (≈US$0,02) muito menos que o nível seguinte (US$0,22 / US$0,90), vale começar barato mesmo com um modelo fraco.

## Medido vs estimado (leia antes de citar números)

| Item | Medido | Estimado |
|---|---|---|
| Haiku em todas as 115 tarefas | sim (rodada 1: 1 execução; hh: 3 réplicas) | — |
| Sonnet no conjunto hh | 30 execuções (tarefas onde o Haiku falhou ou oscilou, até 3 réplicas) | demais células por monotonicidade (nível ≥ rótulo passa), custo = custo Haiku × razão mediana (Sonnet 9,0×, Opus 36,7×) |
| Opus no conjunto hh | 12 execuções (4 tarefas × 3 réplicas) | idem |
| "sempre-medium"/"sempre-heavy" | 28% / 7% das células medidas (hh); 22% / 9% (todas) | restante |
| "light + cascata" | 99% das células medidas (hh), 100% (r1) | ≈1% |
| Tokens/custo dos classificadores LLM | — | caracteres/4 (não medidos) |

Por isso os custos de sempre-medium e sempre-heavy são **projeções**; a ordem de grandeza (heavy ≈ 14× a cascata) vem da razão de preços e do fato de os tokens usados serem parecidos entre modelos, mas não foi medida célula a célula.

## O que mudou em relação ao relatório anterior (Δ)

| Número | Antes | Agora | Por quê |
|---|---|---|---|
| Tarefas | 84 (82 rotuladas) | 115 (111 rotuladas) | +31 tarefas hh (2 sem solução: hh-08, hh-10) |
| Distribuição r1 | 73/8/1 | 73/8/1 (igual) | regra ≥50% nas réplicas só afetou hh |
| Distribuição todas | — | 100 light / 10 medium / 1 heavy | |
| LLM v1 acurácia r1 | 6% (5/82) | 9% (7/82) | mesma saída da v1; composição dos rótulos medium mudou (recontagem com a regra de réplicas e reavaliação de execuções) |
| LLM v1 acurácia hh | — | 0% (0/29) | tudo vai para heavy |
| Regras / similaridade r1 | 13% / 10% | 13% / 10% | igual |
| LLM v2 (c=0,3 / c=0,5 / c=0,7) | — | 29% / 23% / 18% (todas) | nova |
| AUC p_light | — | 0,50 | |
| light + cascata, r1 | US$0,042, 82/82 | US$0,042 ±0,000, 100% | igual |
| roteado (v1), r1 | US$0,245 | US$0,297 | custo médio por tarefa recalculado com razões de custo da rodada 2 |
| sempre-heavy, r1 | US$0,356 | US$0,418 | idem (razão Opus/Haiku 36,7× em vez de mediana anterior) |
| sempre-medium, r1 | US$0,175 | US$0,108 | idem (razão 9,0×) |
| Variância | não medida | DP entre 3 réplicas (hh) | |

Atenção: os custos estimados de sempre-medium/heavy mudaram só porque as razões de custo foram re-estimadas com mais dados (hh); a ordem dos métodos não mudou.

## Classificadores — matrizes de confusão (linhas = rótulo, colunas = previsão)

LLM v1 (desempate "nível mais alto"), r1: light→{light 1, medium 35, heavy 37}; medium→{medium 5, heavy 3}; heavy→{heavy 1}. hh: light→heavy 27; medium→heavy 2.

LLM v2, c=0,3 (menor nível com P(≤t) ≥ 0,3), r1: light→{light 25, medium 46, heavy 2}; medium→{light 3, medium 5}; heavy→{medium 1}. Subestimação sobe de 0% (v1) para 5% (r1), a troca por reduzir superestimação de 94% para 59%.

LLM v2, c=0,5, r1: light→{light 19, medium 41, heavy 13}; medium→{light 2, medium 6}; heavy→{heavy 1}. hh: light→{medium 10, heavy 17}; medium→heavy 2.

Política "comece no mais barato e escale só no sinal do verificador" (c=0 + cascata) = **light + cascata** acima.

## Pipeline hh (29 tarefas, média ±DP de 3 réplicas)

| Estratégia | Qualidade | US$/tarefa | Tentativas | Medido |
|---|---|---|---|---|
| sempre-light | 88,5% ±2,0 | 0,024 ±0,002 | 1,00 | 100% |
| light + cascata | **100% ±0** | **0,065 ±0,004** | 1,13 | 99% |
| oráculo (rótulo) | 93,1% ±3,4 | 0,049 ±0,007 | 1,00 | 100% |
| sempre-medium | 96,6% ±6,0 | 0,216 ±0,017 | 1,00 | 28% |
| medium + cascata | 98,9% ±2,0 | 0,244 ±0,037 | 1,03 | 28% |
| sempre-heavy | 98,9% ±2,0 | 0,870 ±0,007 | 1,00 | 7% |
| roteado v1 (± cascata) | 98,9% ±2,0 | 0,870 ±0,007 | 1,00 | 7% |
| roteado v2 c=0,5 (± cascata) | 98,9% ±2,0 | 0,673 ±0,007 | 1,00 | 7% |
| roteado v2 c=0,7 | 98,9% ±2,0 | 0,841 ±0,007 | 1,00 | 7% |

O "oráculo" fica abaixo de 100% porque rótulos sem solução (hh-08, hh-10) e as réplicas instáveis contam como falha. Todas as 115 tarefas: light + cascata US$0,048 ±0,001/tarefa (100%); sempre-heavy US$0,536 (98,8%, 9% medido); roteado v2 c=0,5 + cascata US$0,298 (99,7%).

## Ameaças à validade (acrescentadas/alteradas)

1. **Correções de verificador pós-hoc** em hh-05 (casamento de `WELCOME10`/`FREESHIP` por palavra), hh-10 (campo `sla`/`firstResponse`) e hh-13 (casos de `Money.fromDecimal` com valor negativo + moeda). Depois de ver falhas e reavaliar as execuções existentes. Podem ter inflado a taxa de aprovação.
2. **hh-10 continua sem solução em todos os níveis** após a correção; pode ser defeito de enunciado/verificador remanescente, não capacidade. hh-08 também (Opus 1/3).
3. **As tarefas hh foram escritas por agentes Claude Sonnet**, o que pode favorecer modelos da mesma família e estilo; o Haiku as resolveu bem (84%).
4. **Poucos exemplos medium/heavy** (10/1): ICs largos; heavy não avaliável; a conclusão sobre separar medium de heavy segue sem sustentação.
5. **Opus amostrado em só 4 tarefas hh** (12 execuções); Sonnet em 10 tarefas. O restante é estimado por monotonicidade.
6. **Custo inclui prefixo fixo do subagente** (~44k tokens); colunas líquidas em `results-r2.json`.
7. **Tokens do classificador estimados** (caracteres/4).
8. **Limite de uso de 5 h** derrubou 11 execuções Opus e algumas Haiku no meio da coleta; os agentes Opus foram retomados (SendMessage). Haiku já coletado foi mantido. Um Opus (hh-08 r1) retomado declarou FEITO sem ferramentas e foi mantido como falha medida.
9. Réplicas são 3 execuções do mesmo agente no mesmo prompt; medem aleatoriedade do modelo, não variação de enunciado.

## Conclusões práticas para o Commander

- **Padrão: light-first + cascata.** É a única política que, nos dados, entrega ≈100% a ~1/8 do custo de sempre-Opus.
- **Não use o classificador LLM para escolher o nível de partida** enquanto não houver um sinal discriminativo (AUC≈0,5). Se usado, só para **elevar** o ponto de partida com limiar alto de evidência, medindo antes.
- O verificador (testes) é o componente de maior valor; sem ele a cascata não existe. Investir em verificadores confiáveis rende mais do que em classificadores.
- Próximos passos: tarefas realmente longas/reais (repositórios), mais amostras Opus/Sonnet em tarefas onde Haiku falha, classificador com sinais de execução (ex.: falha de teste, tamanho do diff) em vez de só texto.

Gráficos: `charts/r2-acuracia-v1-v2.svg`, `charts/r2-custo-hh.svg`, `charts/r2-equilibrio.svg`.
