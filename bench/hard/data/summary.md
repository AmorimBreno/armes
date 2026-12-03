## Por modelo e tarefa (hidden = passou nos testes ocultos; vis = passou nos visíveis)

| tarefa | modelo | n | oculto | visível | custo médio (US$) | tempo médio (s) | turnos | testes ocultos (média) |
|---|---|---|---|---|---|---|---|---|
| h1-inflate | haiku | 3 | 3/3 | 3/3 | 0.010 | 57 | 7 | 13.0/13.0 |
| h1-inflate | sonnet | 3 | 3/3 | 3/3 | 0.076 | 30 | 6 | 13.0/13.0 |
| h1-inflate | opus | 3 | 3/3 | 3/3 | 0.227 | 59 | 7 | 13.0/13.0 |
| h2-regex | haiku | 5 | 5/5 | 5/5 | 0.033 | 179 | 8 | 6.0/6.0 |
| h2-regex | sonnet | 5 | 4/5 | 5/5 | 0.151 | 89 | 6 | 5.8/6.0 |
| h2-regex | opus | 5 | 5/5 | 5/5 | 0.573 | 177 | 10 | 6.0/6.0 |
| h3-intervals | haiku | 3 | 3/3 | 3/3 | 0.012 | 61 | 7 | 8.0/8.0 |
| h3-intervals | sonnet | 3 | 3/3 | 3/3 | 0.063 | 26 | 5 | 8.0/8.0 |
| h3-intervals | opus | 3 | 3/3 | 3/3 | 0.191 | 43 | 6 | 8.0/8.0 |
| h4-hm | haiku | 3 | 3/3 | 3/3 | 0.014 | 117 | 6 | 5.0/5.0 |
| h4-hm | sonnet | 3 | 3/3 | 3/3 | 0.097 | 36 | 5 | 5.0/5.0 |
| h4-hm | opus | 3 | 3/3 | 3/3 | 0.197 | 45 | 6 | 5.0/5.0 |
| h5-btree | haiku | 3 | 3/3 | 3/3 | 0.014 | 76 | 8 | 9.0/9.0 |
| h5-btree | sonnet | 3 | 3/3 | 3/3 | 0.098 | 28 | 4 | 9.0/9.0 |
| h5-btree | opus | 3 | 3/3 | 3/3 | 0.200 | 48 | 6 | 9.0/9.0 |
| h6-depsolve | haiku | 5 | 4/5 | 5/5 | 0.026 | 212 | 11 | 13.8/14.0 |
| h6-depsolve | sonnet | 5 | 3/5 | 5/5 | 0.117 | 78 | 5 | 8.4/8.4 |
| h6-depsolve | opus | 5 | 5/5 | 5/5 | 0.392 | 130 | 7 | 14.0/14.0 |
| h7-diff | haiku | 3 | 3/3 | 3/3 | 0.009 | 57 | 6 | 10.0/10.0 |
| h7-diff | sonnet | 3 | 3/3 | 3/3 | 0.073 | 72 | 5 | 10.0/10.0 |
| h7-diff | opus | 3 | 3/3 | 3/3 | 0.198 | 52 | 6 | 10.0/10.0 |
| h8-crdt | haiku | 3 | 3/3 | 3/3 | 0.011 | 69 | 6 | 10.0/10.0 |
| h8-crdt | sonnet | 3 | 3/3 | 3/3 | 0.055 | 26 | 5 | 10.0/10.0 |
| h8-crdt | opus | 3 | 3/3 | 3/3 | 0.168 | 45 | 6 | 10.0/10.0 |
| h9-sql | haiku | 4 | 1/4 | 4/4 | 0.207 | 428 | 19 | 2.3/3.0 |
| h9-sql | sonnet | 4 | 3/4 | 4/4 | 0.395 | 165 | 6 | 2.8/3.0 |
| h9-sql | opus | 4 | 4/4 | 4/4 | 3.154 | 716 | 36 | 3.0/3.0 |

## Totais por modelo

| modelo | execuções | sucesso (oculto) | custo médio/tarefa (US$) | tempo médio (s) | falso positivo do verificador visível |
|---|---|---|---|---|---|
| haiku | 32 | 88% | 0.042 | 156 | 4/32 |
| sonnet | 32 | 88% | 0.134 | 67 | 4/32 |
| opus | 32 | 100% | 0.656 | 165 | 0/32 |

## Estratégias (média sobre as tarefas, cada tarefa com peso igual)

| estratégia | sucesso | custo/tarefa (US$) | economia vs Opus direto | tempo/tarefa (s) | níveis usados | falsos aceites |
|---|---|---|---|---|---|---|
| Haiku direto | 89% | 0.037 | 94% | 140 | 1.00 | 11% |
| Sonnet direto | 91% | 0.125 | 79% | 61 | 1.00 | 9% |
| Opus direto | 100% | 0.589 | 0% | 146 | 1.00 | 0% |
| Cascata H→S→O | 89% | 0.037 | 94% | 140 | 1.00 | 11% |
| Cascata H→O | 89% | 0.037 | 94% | 140 | 1.00 | 11% |
| Cascata S→O | 91% | 0.125 | 79% | 61 | 1.00 | 9% |
| Cascata H→S | 89% | 0.037 | 94% | 140 | 1.00 | 11% |
| Cascata H→S→O, verificador forte* | 100% | 0.142 | 76% | 171 | 1.14 | 0% |
| Cascata H→O, verificador forte* | 100% | 0.309 | 48% | 202 | 1.11 | 0% |

## Estratégias por tarefa (sucesso / custo US$)

| tarefa | Haiku direto | Sonnet direto | Opus direto | Cascata H→S→O | Cascata H→O | Cascata S→O | Cascata H→S | Cascata H→S→O, verificador forte* | Cascata H→O, verificador forte* |
|---|---|---|---|---|---|---|---|---|---|
| h1-inflate | 100% / 0.01 | 100% / 0.08 | 100% / 0.23 | 100% / 0.01 | 100% / 0.01 | 100% / 0.08 | 100% / 0.01 | 100% / 0.01 | 100% / 0.01 |
| h2-regex | 100% / 0.03 | 80% / 0.15 | 100% / 0.57 | 100% / 0.03 | 100% / 0.03 | 80% / 0.15 | 100% / 0.03 | 100% / 0.03 | 100% / 0.03 |
| h3-intervals | 100% / 0.01 | 100% / 0.06 | 100% / 0.19 | 100% / 0.01 | 100% / 0.01 | 100% / 0.06 | 100% / 0.01 | 100% / 0.01 | 100% / 0.01 |
| h4-hm | 100% / 0.01 | 100% / 0.10 | 100% / 0.20 | 100% / 0.01 | 100% / 0.01 | 100% / 0.10 | 100% / 0.01 | 100% / 0.01 | 100% / 0.01 |
| h5-btree | 100% / 0.01 | 100% / 0.10 | 100% / 0.20 | 100% / 0.01 | 100% / 0.01 | 100% / 0.10 | 100% / 0.01 | 100% / 0.01 | 100% / 0.01 |
| h6-depsolve | 80% / 0.03 | 60% / 0.12 | 100% / 0.39 | 80% / 0.03 | 80% / 0.03 | 60% / 0.12 | 80% / 0.03 | 100% / 0.08 | 100% / 0.10 |
| h7-diff | 100% / 0.01 | 100% / 0.07 | 100% / 0.20 | 100% / 0.01 | 100% / 0.01 | 100% / 0.07 | 100% / 0.01 | 100% / 0.01 | 100% / 0.01 |
| h8-crdt | 100% / 0.01 | 100% / 0.06 | 100% / 0.17 | 100% / 0.01 | 100% / 0.01 | 100% / 0.06 | 100% / 0.01 | 100% / 0.01 | 100% / 0.01 |
| h9-sql | 25% / 0.21 | 75% / 0.40 | 100% / 3.15 | 25% / 0.21 | 25% / 0.21 | 75% / 0.40 | 25% / 0.21 | 100% / 1.09 | 100% / 2.57 |

*verificador forte = oráculo: usa os testes ocultos como porta de aceite (limite superior do que um bom verificador, como testes gerados pelo próprio agente, poderia dar).

Total gasto nas execuções: US$ 26.62 em 96 execuções. Adulterações do teste visível: 0. Violações de regra (uso de biblioteca proibida): 0.
