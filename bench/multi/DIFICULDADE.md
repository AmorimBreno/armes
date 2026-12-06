# bench/multi: dificuldade medida com Haiku em agente único

Medição de 06/12/2026 com `node bench/multi/run-single.mjs --models haiku --reps 1 --concurrency 3 --budget-usd 4 --run-budget 0.60 --timeout 900` (Claude Code CLI 2.1.337, modelo `claude-haiku-5-5`, ferramentas Bash/Read/Edit/Write, sem MCP nem configurações locais). Cada execução roda numa cópia limpa do workspace; os testes ocultos só entram depois que o agente termina. Os registros brutos estão em `data/runs.jsonl` e o `src/` produzido em `data/solutions/`.

## Resultado (1 execução por tarefa)

| tarefa | tipo | referência (linhas) | ponto de partida no oculto | Haiku: oculto | custo (CLI) | turnos | tempo | linhas produzidas |
|---|---|---|---|---|---|---|---|---|
| m1-utilkit | módulos independentes | 744 | 1/39 | **39/39** | US$ 0,053 | 10 | 272 s | 900 |
| m2-datakit | módulos independentes | 678 | 1/31 | **31/31** | US$ 0,064 | 13 | 324 s | 946 |
| m3-lume | pipeline em camadas | 798 | 1/35 | **35/35** | US$ 0,048 | 11 | 240 s | 1.235 |
| m4-logpipe | pipeline em camadas | 592 | 1/30 | **30/30** | US$ 0,047 | 13 | 226 s | 888 |
| m5-loja-bugs | 4 bugs por sintoma | base de 1.530 | 16/27 | **27/27** | US$ 0,010 | 15 | 33 s | 1.531 |
| m6-helpdesk-refactor | refatoração | 620 (bagunçado: 537) | 15/26 | **26/26** | US$ 0,066 | 20 | 287 s | 669 |

Nenhuma execução alterou `test/visible.test.js` nem violou o `forbid`. Todas terminaram por conta própria (`completed`), longe do teto de US$ 0,60 e do tempo limite.

**Gasto total informado pelo CLI: US$ 0,40.** São US$ 0,29 nas 6 execuções válidas e US$ 0,11 numa primeira rodada em que todas as chamadas bateram no limite de 5 horas da conta. Essa rodada foi descartada por erro de API, não por falha, e repetida depois que o limite voltou.

## O que é real e o que é estimado

- Real: aprovações nos testes, turnos, tempo, tokens (`usage`) e linhas produzidas.
- Estimado: o custo. É o `total_cost_usd` calculado pelo CLI com a tabela de preços dele numa conta por assinatura, não um valor de fatura. A razão custo/token é a mesma das execuções Haiku de `bench/hard` (por exemplo, 61.684 tokens de saída deram US$ 0,048 em m3).
- Com n = 1 por tarefa não há como medir variância.

## Veredito: a meta de dificuldade NÃO foi atingida

A meta era Haiku abaixo de 70% dos testes ocultos em pelo menos 3 das 6 tarefas. O resultado foi 100% em 6 das 6, em no máximo 5,5 minutos e US$ 0,07 por tarefa. Não ajustei as tarefas, porque um ajuste suficiente entra em conflito com outras restrições do brief:

1. **Tamanho.** No histórico de `bench/hard`, o Haiku fez 100% em 8 das 9 tarefas. A única exceção foi `h9-sql` (cerca de 1.275 linhas, motor SQL), com 75% de média. Para ficar abaixo de 70% numa tarefa de implementação, a tarefa provavelmente precisa ser maior e mais densa que h9-sql, o que estoura a faixa de 600 a 1.500 linhas.
2. **Piso da métrica em m5 e m6.** Os testes de regressão e de comportamento já passam no código de partida: m5 começa em 59% (16/27) e m6 em 58% (15/26). Para essas tarefas ficarem abaixo de 70%, o Haiku teria de errar quase tudo (corrigir no máximo 1 bug, ou cumprir no máximo 3 dos 11 critérios estruturais).
3. **Especificação explícita.** Os TASK.md descrevem tudo o que os testes ocultos verificam, como deve ser para a tarefa ser justa. Com isso, um agente cuidadoso acerta os detalhes.

## Opções para o orquestrador (nenhuma implementada)

- **Medir o delta.** Em m5 e m6, contar só os testes que falham no ponto de partida: os de bug (11) e os estruturais (11). O piso vai a 0% sem mudar as tarefas.
- **Tarefas maiores.** Referência de 2.500 a 4.000 linhas com regras que interagem, no estilo de h9-sql. Isso exige relaxar o limite de 1.500 linhas.
- **m5 mais difícil.** Sintomas vagos e distantes da causa (por exemplo, "às vezes o e-mail de confirmação não sai") e bugs entre módulos, como mutar a lista durante o `emit` ou um rollback que não restaura o índice secundário.
- **Comparar por custo e tempo.** Como o agente único já resolve tudo, a comparação entre agente único e multiagente nestas tarefas mede custo, tempo de parede e tokens, não taxa de acerto.

## Ameaças à validade

- n = 1 por tarefa, com um único modelo.
- O mesmo autor escreveu as especificações, as referências e os testes.
- Os testes são grossos: cada um tem várias asserções, o que ajuda o erro a aparecer, mas mede pouco quem acerta tudo.
- Tamanho fora do pedido: a referência de m4 tem 592 linhas (pouco abaixo de 600), e a base bagunçada de m6 tem 537 linhas, contra cerca de 1.000 pedidas.
