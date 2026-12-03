# limiter

## TokenBucket (`src/bucket.mjs`)
`new TokenBucket({ capacity, refillPerSec, now = Date.now, initial = capacity })`; `now()` devolve milissegundos (injetável).

- O saldo é fracionário e acumula de forma contínua: `saldo += (agora - ultimo) * refillPerSec / 1000`, limitado a `capacity`.
  Consultar o balde com qualquer frequência NÃO pode perder nem ganhar crédito.
- Se o relógio voltar (agora < ultimo), nada acontece: nenhum token é adicionado ou removido e `ultimo` não retrocede.
  O acúmulo só retoma quando o relógio passar de `ultimo` de novo.
- `available()` -> saldo atual (número). `tryTake(n = 1)` -> boolean; tira `n` tokens se houver (tolerância 1e-9); `n > capacity` -> `false`.
- `msUntil(n = 1)` -> ms inteiros (arredondados PARA CIMA) até haver `n` tokens; 0 se já há; `Infinity` se `n > capacity`.

## Limiter (`src/limiter.mjs`)
`new Limiter({ bucket, sleep })`; `sleep(ms)` devolve uma Promise (injetável).
- `acquire(n = 1)` -> Promise resolvida quando `n` tokens foram retirados do balde. Estritamente FIFO: um pedido pequeno nunca passa na frente de um grande que chegou antes.
- `n` não inteiro, `< 1` ou `> capacity` -> a Promise REJEITA na hora com `RangeError`, sem entrar na fila e sem afetar os demais.
- `pending` -> quantos pedidos aguardam na fila.
