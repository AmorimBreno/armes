# Tarefa DIFÍCIL: cronkit

Implemente em **Node 22, ES modules, sem dependências** o módulo `cron.mjs` que interpreta expressões cron de 5 campos e calcula próximas execuções. Já existem `package.json` e `test/visible.test.mjs` (poucos exemplos; rode `node --test test/visible.test.mjs`). Testes ocultos cobrem as regras abaixo, com muitos casos de borda. Todo o tempo é **UTC**.

## API
- `parseCron(expr)` → `{ minutes, hours, dom, months, dow, domStar, dowStar }` onde os cinco primeiros são arrays de inteiros **ordenados, sem repetição** (`dow` com valores 0 a 6, 0 = domingo). `domStar`/`dowStar` são booleanos (ver "Dia do mês × dia da semana"). Expressão inválida lança `SyntaxError`.
- `matches(expr, date)` → boolean: o instante `date` (um `Date`, segundos ignorados) casa com a expressão.
- `nextRun(expr, from)` → `Date` do **primeiro instante estritamente depois** de `from` que casa (segundos e milissegundos = 0), ou `null` se não houver nenhum nos próximos 8 anos.
- `nextRuns(expr, from, n)` → array com as `n` próximas execuções (cada uma estritamente depois da anterior).

## Campos (nesta ordem): minuto (0-59), hora (0-23), dia do mês (1-31), mês (1-12), dia da semana (0-7)
Cada campo é uma lista separada por vírgulas de itens:
- `*` (todos os valores do campo);
- número `n`;
- intervalo `a-b` (inclusivo, exige `a <= b`; não há intervalo que "dá a volta");
- passo `*/k` (a partir do mínimo do campo, de k em k), `a-b/k` e `a/k` (de `a` até o máximo do campo, de k em k); `k` precisa ser inteiro ≥ 1.
Meses aceitam nomes `JAN`..`DEC` e dias da semana `SUN`..`SAT` (sem diferenciar maiúsculas/minúsculas), inclusive em intervalos e listas (`MON-FRI`, `jan,mar`). Dia da semana `7` equivale a `0` (domingo); `5-7` vale sex, sáb, dom. Valor fora da faixa, item vazio (`1,,2`), número de campos diferente de 5, caractere inesperado, passo 0 ou intervalo invertido → `SyntaxError`. Espaços extras entre campos são aceitos; no início/fim são ignorados.
Atalhos (a expressão inteira): `@hourly` = `0 * * * *`, `@daily` e `@midnight` = `0 0 * * *`, `@weekly` = `0 0 * * 0`, `@monthly` = `0 0 1 * *`, `@yearly` e `@annually` = `0 0 1 1 *`.

## Dia do mês × dia da semana
Se **ambos** os campos (dia do mês e dia da semana) são restritos, o dia casa quando **qualquer um** deles casa (OU). Um campo é "restrito" quando o seu texto **não começa com `*`** (então `*/2` conta como não restrito, igual a `*`). Se pelo menos um deles não é restrito, os dois precisam casar (E), e o campo não restrito casa com todos os dias da sua faixa. `domStar` é verdadeiro quando o campo do dia do mês começa com `*`; `dowStar` idem para o dia da semana.
Dias inexistentes (31 de fevereiro, 31 de abril) simplesmente nunca casam; 29 de fevereiro só em ano bissexto.
