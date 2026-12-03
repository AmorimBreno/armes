## Por modelo e tarefa (hidden = passou nos testes ocultos; vis = passou nos visíveis)

| tarefa | modelo | n | oculto | visível | custo médio (US$) | tempo médio (s) | turnos | testes ocultos (média) |
|---|---|---|---|---|---|---|---|---|
| h1-inflate | haiku | 3 | 2/3 | 2/3 | 0.006 | 33 | 5 | 9.3/13.0 |
| h1-inflate | sonnet | 3 | 2/3 | 2/3 | 0.052 | 20 | 4 | 9.3/13.0 |
| h1-inflate | opus | 3 | 2/3 | 2/3 | 0.151 | 38 | 5 | 9.3/13.0 |
| h2-regex | haiku | 3 | 2/3 | 2/3 | 0.023 | 63 | 4 | 4.0/6.0 |
| h2-regex | sonnet | 3 | 1/3 | 2/3 | 0.111 | 84 | 4 | 3.7/6.0 |
| h2-regex | opus | 3 | 2/3 | 2/3 | 0.396 | 141 | 9 | 4.0/6.0 |
| h3-intervals | haiku | 3 | 2/3 | 2/3 | 0.008 | 41 | 5 | 5.3/8.0 |
| h3-intervals | sonnet | 3 | 2/3 | 2/3 | 0.042 | 18 | 4 | 5.3/8.0 |
| h3-intervals | opus | 3 | 2/3 | 2/3 | 0.093 | 25 | 3 | 5.3/8.0 |
| h4-hm | haiku | 3 | 2/3 | 2/3 | 0.007 | 44 | 3 | 3.3/5.0 |
| h4-hm | sonnet | 3 | 1/3 | 2/3 | 0.050 | 22 | 3 | 2.7/5.0 |
| h4-hm | opus | 3 | 2/3 | 2/3 | 0.112 | 30 | 4 | 3.3/5.0 |
| h5-btree | haiku | 3 | 1/3 | 1/3 | 0.005 | 29 | 5 | 3.0/9.0 |
| h5-btree | sonnet | 3 | 1/3 | 1/3 | 0.035 | 2 | 1 | 3.0/9.0 |
| h5-btree | opus | 3 | 1/3 | 1/3 | 0.067 | 17 | 3 | 3.0/9.0 |
| h6-depsolve | haiku | 3 | 0/3 | 1/3 | 0.007 | 41 | 5 | 4.3/14.0 |
| h6-depsolve | sonnet | 3 | 0/3 | 1/3 | 0.033 | 14 | 2 | 0.0/9.3 |
| h6-depsolve | opus | 3 | 1/3 | 1/3 | 0.136 | 35 | 4 | 4.7/14.0 |
| h7-diff | haiku | 3 | 1/3 | 1/3 | 0.003 | 20 | 2 | 3.3/10.0 |
| h7-diff | sonnet | 3 | 1/3 | 1/3 | 0.022 | 10 | 2 | 3.3/10.0 |
| h7-diff | opus | 3 | 1/3 | 1/3 | 0.077 | 20 | 3 | 3.3/10.0 |
| h8-crdt | haiku | 3 | 1/3 | 1/3 | 0.004 | 25 | 3 | 3.3/10.0 |
| h8-crdt | sonnet | 3 | 1/3 | 1/3 | 0.018 | 8 | 2 | 3.3/10.0 |
| h8-crdt | opus | 3 | 1/3 | 1/3 | 0.056 | 15 | 3 | 3.3/10.0 |
| h9-sql | haiku | 3 | 0/3 | 1/3 | 0.018 | 93 | 4 | 1.3/3.0 |
| h9-sql | sonnet | 3 | 0/3 | 1/3 | 0.132 | 55 | 2 | 1.3/3.0 |
| h9-sql | opus | 3 | 0/3 | 1/3 | 0.339 | 110 | 3 | 1.3/3.0 |

## Totais por modelo

| modelo | execuções | sucesso (oculto) | custo médio/tarefa (US$) | tempo médio (s) | falso positivo do verificador visível |
|---|---|---|---|---|---|
| haiku | 27 | 41% | 0.009 | 43 | 2/13 |
| sonnet | 27 | 33% | 0.055 | 26 | 4/13 |
| opus | 27 | 44% | 0.159 | 48 | 1/13 |

## Estratégias (média sobre as tarefas, cada tarefa com peso igual)

| estratégia | sucesso | custo/tarefa (US$) | economia vs Opus direto | tempo/tarefa (s) | níveis usados | falsos aceites |
|---|---|---|---|---|---|---|
| Haiku direto | 41% | 0.009 | 94% | 43 | 1.00 | 7% |
| Sonnet direto | 33% | 0.055 | 65% | 26 | 1.00 | 15% |
| Opus direto | 44% | 0.159 | 0% | 48 | 1.00 | 4% |
| Cascata H→S→O | 65% | 0.079 | 50% | 68 | 1.81 | 16% |
| Cascata H→O | 60% | 0.087 | 45% | 66 | 1.52 | 10% |
| Cascata S→O | 53% | 0.133 | 16% | 49 | 1.52 | 17% |
| Cascata H→S | 56% | 0.036 | 77% | 55 | 1.52 | 15% |

## Estratégias por tarefa (sucesso / custo US$)

| tarefa | Haiku direto | Sonnet direto | Opus direto | Cascata H→S→O | Cascata H→O | Cascata S→O | Cascata H→S |
|---|---|---|---|---|---|---|---|
| h1-inflate | 67% / 0.01 | 67% / 0.05 | 67% / 0.15 | 96% / 0.04 | 89% / 0.06 | 89% / 0.10 | 89% / 0.02 |
| h2-regex | 67% / 0.02 | 33% / 0.11 | 67% / 0.40 | 85% / 0.10 | 89% / 0.16 | 56% / 0.24 | 78% / 0.06 |
| h3-intervals | 67% / 0.01 | 67% / 0.04 | 67% / 0.09 | 96% / 0.03 | 89% / 0.04 | 89% / 0.07 | 89% / 0.02 |
| h4-hm | 67% / 0.01 | 33% / 0.05 | 67% / 0.11 | 85% / 0.04 | 89% / 0.04 | 56% / 0.09 | 78% / 0.02 |
| h5-btree | 33% / 0.01 | 33% / 0.03 | 33% / 0.07 | 70% / 0.06 | 56% / 0.05 | 56% / 0.08 | 56% / 0.03 |
| h6-depsolve | 0% / 0.01 | 0% / 0.03 | 33% / 0.14 | 15% / 0.09 | 22% / 0.10 | 22% / 0.12 | 0% / 0.03 |
| h7-diff | 33% / 0.00 | 33% / 0.02 | 33% / 0.08 | 70% / 0.05 | 56% / 0.05 | 56% / 0.07 | 56% / 0.02 |
| h8-crdt | 33% / 0.00 | 33% / 0.02 | 33% / 0.06 | 70% / 0.04 | 56% / 0.04 | 56% / 0.06 | 56% / 0.02 |
| h9-sql | 0% / 0.02 | 0% / 0.13 | 0% / 0.34 | 0% / 0.26 | 0% / 0.24 | 0% / 0.36 | 0% / 0.11 |

Total gasto nas execuções: US$ 6.01 em 81 execuções. Adulterações do teste visível: 0. Violações de regra (uso de biblioteca proibida): 1.
