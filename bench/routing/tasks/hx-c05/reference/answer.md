# Problemas reais

1. `src/split.mjs`, `splitItems`: cada item é dividido com `Math.round(item.cents / n)` e o resultado é somado por pessoa. O erro de arredondamento de cada item se acumula: a soma do que as pessoas devem não bate com o total da conta (ex.: 3 itens de 100 centavos entre 3 pessoas dá 33*3 = 99 por pessoa, 297 no total contra 300). Corrigir: somar os itens primeiro e distribuir o resto em centavos (maior resto) para que a soma feche exatamente.

2. `src/reversal.mjs`, `reverseEntry`: adiciona o lançamento inverso com `ledger.entriesOf(accountId).push(...)` direto no array, sem passar por `Ledger.post`. O `balance` da conta (que só `post` atualiza, ver invariante em `ledger.mjs`) não muda, então saldo != soma das entries e `assertConsistent()` quebra. Corrigir: usar `ledger.post(accountId, -original.cents, ...)` e marcar o original como estornado.

3. `src/refunds.mjs`, `requestRefund`: `limits.check(...)` é assíncrona e a chamada não tem `await`. `verdict` é uma Promise, `verdict.blocked` é sempre undefined, e o limite diário nunca bloqueia. Corrigir: `await limits.check(...)`.

4. `src/refunds.mjs`, `requestRefund`: `cents.sort()` sem comparador ordena como strings (lexicográfico), então `largest` é errado (ex.: 900 fica depois de 10000? "10000" < "900"). Corrigir: `sort((a, b) => a - b)` ou usar `Math.max`.

5. `src/report.mjs`, `statement`: o comentário diz que `page` começa em 1, mas o slice usa `page * size`, então a primeira página pula as primeiras `size` linhas (off-by-one). Corrigir: `(page - 1) * size`.

# Parece problema mas está ok

- `sumCents` em `report.mjs` usa `reduce` em valores: são inteiros em centavos, soma exata, sem erro de ponto flutuante.
- Os `== null` / `!= null` em `refunds.mjs`, `report.mjs`: igualdade frouxa intencional, cobre null e undefined.
- `Math.random` do jitter em `requestRefund`: é só um atraso aleatório, não tem uso de segurança.
