# Armes em tarefas difíceis: cascata barato-primeiro contra Opus direto

Medição de 2026-12-03 com **agentes Claude reais** (CLI `claude -p`, ferramentas Bash/Read/Edit/Write, sem internet útil), custo e tempo medidos pelo próprio CLI (preço de lista). Modelos: Haiku 5.5, Sonnet 5.5 e Opus 5.5. 96 execuções válidas em 9 tarefas, 3 a 5 amostras por modelo e tarefa, **US$ 26,62** no total (Opus US$ 21, Sonnet US$ 4,3, Haiku US$ 1,3).

## Leitura rápida

1. **Opus direto passou em 32 de 32 execuções (100%).** Haiku 88% e Sonnet 88% (por tarefa, média igual: 89% e 91%). Custo médio por tarefa: Haiku US$ 0,04, Sonnet US$ 0,13, Opus US$ 0,59 (Opus custa 4,9 vezes Sonnet e 16 vezes Haiku). O mini SQL sozinho respondeu por US$ 3,15 por tarefa no Opus.
2. **Onde os baratos falham:** mini SQL com a semântica do SQLite (Haiku 1 de 4, Sonnet 3 de 4, Opus 4 de 4), resolvedor de dependências semver (Haiku 4 de 5, Sonnet 3 de 5, Opus 5 de 5) e motor de regex (Sonnet 4 de 5). As outras seis tarefas, inclusive inflate, B-tree e CRDT, os três resolvem sempre. Ou seja, **as tarefas ainda são fáceis para a maioria dos casos**; só duas ou três separam os modelos.
3. **A cascata só vale se o verificador for bom.** Com os testes visíveis (os que o agente também vê) a cascata nunca escalou: todo código passou neles, então ela ficou igual ao Haiku direto (89%, 94% mais barato que Opus, mas 11% das aceitações erradas). Com um verificador forte (aqui um oráculo: os testes ocultos), **a cascata Haiku→Sonnet→Opus chega a 100% de sucesso por US$ 0,14 por tarefa, 76% mais barata que Opus direto**, ao custo de ~20% mais tempo (171 s contra 146 s por tarefa, por causa das tentativas repetidas). Haiku→Opus pulando o Sonnet: 100% por US$ 0,31 (48% de economia).
4. **Consequência para o Armes:** o ganho de 76% a 94% da cascata é real, mas depende de um verificador que pegue o que os testes visíveis não pegam (falsos aceites de 9% a 11% aqui). O próximo passo é medir o verificador que o Armes realmente teria (testes escritos pelo próprio agente, revisão cruzada por outra família), não só o visível.

## Como foi medido

- Tarefas em `tasks/h1…h9`: inflate sem zlib, motor de regex com a semântica do JS (fuzz contra `RegExp`), álgebra de intervalos, inferência Hindley-Milner, B-tree com rank/select, resolvedor semver (oráculo: pacote `semver` do npm e força bruta), diff mínimo O(ND), CRDT de texto (RGA) com entrega caótica, mini SQL (oráculo: SQLite real via `node:sqlite`). Cada tarefa tem `TASK.md`, esqueleto com 3 a 4 testes visíveis, testes ocultos extensos e uma solução de referência que passa neles (`node bench/hard/validate.mjs`; a referência do SQL delega ao SQLite, então prova a consistência do teste, não a solvabilidade).
- Cada execução parte de uma cópia limpa do esqueleto; os testes ocultos só são copiados depois que o agente termina. O teste visível é restaurado e conferido por hash (nenhuma adulteração) e há detecção de biblioteca proibida (nenhuma violação depois de corrigir falsos positivos em comentários).
- A cascata é **simulada** a partir de execuções independentes: tenta o modelo barato, aceita se o verificador passa, senão escala (custo e tempo somam as tentativas). A média é exata, enumerando todas as combinações de execuções de cada nível (`analyze.mjs`).
- Não é o Armes em si: são os agentes do CLI do Claude com um prompt mínimo. Mede o comportamento dos níveis de modelo, que é o que a cascata do Commander usa.

## Ressalvas

- **Testes foram corrigidos depois do piloto.** O piloto revelou defeitos nos meus testes ocultos (regex: `a{` é válido no JS e grupos nomeados existem; semver: casos de range inválido que a especificação não definia; SQL: `node:sqlite` guardava inteiros como reais e `-0` contra `0`). Corrigi os testes e **reavaliei todas as soluções já guardadas** com os testes finais (`rescore.mjs`), para todos os modelos por igual; as soluções não foram reescritas.
- 48 execuções iniciais morreram com erro de API (limite de uso) e foram descartadas em `data/invalid-runs.jsonl`; o executor agora tenta de novo e só registra execuções válidas.
- Poucas amostras (3 a 5 por célula): diferenças de uma execução não são significativas. Haiku e Sonnet empatam com Opus em 6 de 9 tarefas.
- Tempo e custo do SQL no Opus (US$ 3 a 4 por execução, 11 a 14 min) mostram que tarefas mais longas dispersam o custo; um limite de orçamento por execução (`--run-budget`) está em US$ 4.
- Modelos de outras famílias (OpenRouter) não foram medidos: a nuvem não tem `OPENROUTER_API_KEY`.

## Resultados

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


## Reproduzir (inclusive no PC do Breno)

```bash
# 1) conferir que as tarefas são viáveis (precisa de Node 22.5+ para o SQL)
node --no-warnings bench/hard/validate.mjs
# 2) rodar os agentes Claude reais (precisa do CLI `claude` autenticado); retoma de onde parou e respeita o teto
node bench/hard/run.mjs --models haiku,sonnet,opus --reps 3 --concurrency 3 --budget-usd 25
# mais amostras só nas tarefas que separam os modelos
node bench/hard/run.mjs --models haiku,sonnet,opus --tasks h2,h6,h9 --rep-from 5 --reps 3 --budget-usd 15
# 3) tabelas e cascata
node --no-warnings bench/hard/analyze.mjs
```

Para o Armes com modelos do OpenRouter (precisa da chave): `node bench/run-all.mjs --budget-usd 3` (PR #3) e adaptar `runClaude` em `run.mjs` para chamar o Armes no lugar do CLI; os testes ocultos e a análise não mudam.
