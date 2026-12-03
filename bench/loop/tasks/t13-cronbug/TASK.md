# Tarefa: corrigir o parser de cron

O arquivo `src/cron.js` já implementa `nextRun`, mas tem BUGS. Corrija-o para cumprir a especificação abaixo. Não reescreva do zero sem necessidade.

Em `src/cron.js` exporte `nextRun(expr, from)`: devolve um `Date` com o próximo instante (em UTC) estritamente DEPOIS de `from` (um `Date`) que satisfaz a expressão cron de 5 campos: `minuto hora dia-do-mês mês dia-da-semana`. O resultado tem segundos e milissegundos zerados.

Campos: minuto 0-59, hora 0-23, dia-do-mês 1-31, mês 1-12, dia-da-semana 0-6 (0 = domingo; 7 também vale como domingo).
Sintaxe de cada campo: `*`, número `n`, intervalo `a-b`, lista `x,y,z` (itens podem ser números ou intervalos), passo `*/s` e `a-b/s`.
Regra do dia: se dia-do-mês E dia-da-semana forem ambos restritos (nenhum é `*` puro), basta UM deles casar (OU). Se um deles for `*`, vale só o outro.
Tudo em UTC. Expressão inválida (número de campos errado, valor fora da faixa, intervalo invertido, passo 0, lixo) lança `SyntaxError`. Se nenhuma data casar nos próximos 8 anos (ex.: `0 0 30 2 *`), lança `RangeError`.
