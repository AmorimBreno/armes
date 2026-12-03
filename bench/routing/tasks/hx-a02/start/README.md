# cron mini

`nextRun(expr, from)` em `src/cron.mjs` -> `Date` (UTC) | `null`; lança `Error` em expressão inválida.

Campos e limites: minuto 0-59, hora 0-23, dia-do-mês 1-31, mês 1-12 ou JAN-DEC, dia-da-semana 0-7 ou SUN-SAT (0 e 7 = domingo).
Elementos separados por vírgula; cada um é `*`, `N`, `A-B` (A <= B), opcionalmente seguido de `/passo` (passo >= 1).
`N/passo` significa de N até o máximo do campo. Exatamente 5 campos separados por espaços/tabs. Nada de `?`, `L`, `W`, `#`, `@daily`.
Valor fora do limite, faixa invertida, passo 0 ou lixo => `Error`.
