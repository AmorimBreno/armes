O `src/report.mjs` virou um arquivão que mistura estatística, formatação e montagem do relatório. Preciso dividir isso sem mudar nenhum comportamento.

Critérios de aceitação:

- novo `src/stats.mjs` com `sum`, `mean`, `median` e `percentile` (exports nomeados)
- novo `src/format.mjs` com `formatCurrency`, `formatPercent`, `padLeft` e `padRight` (exports nomeados)
- `src/report.mjs` fica só com `buildReport` e importa o resto desses dois módulos; as funções auxiliares não podem mais ser definidas lá
- `src/cli.mjs` precisa continuar funcionando e deve importar `formatCurrency` direto de `format.mjs`
- a saída de `buildReport` e do CLI tem que ser byte a byte a mesma de antes, inclusive nos casos de borda (lista vazia, número par/ímpar de itens, valores negativos)
- os testes existentes em `test/` continuam passando (ajuste imports se for preciso)
