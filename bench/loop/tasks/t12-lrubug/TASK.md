# Tarefa: corrigir o cache LRU com TTL

O arquivo `src/cache.js` já implementa a classe `LruTtl`, mas tem BUGS. Corrija-o para cumprir a especificação abaixo. Não reescreva do zero sem necessidade: encontre e corrija os defeitos.

Em `src/cache.js` exporte a classe `LruTtl` (ESM). Construtor: `new LruTtl({ capacity, ttlMs, now = Date.now })` — `capacity` inteiro >= 1 (senão `RangeError`); `ttlMs` número > 0 padrão das entradas (senão `RangeError`); `now` é uma função que devolve o tempo atual em ms (relógio injetável).

Métodos:
- `set(key, value, ttlMs?)`: grava a chave. `ttlMs` opcional sobrescreve o padrão para esta entrada (`Infinity` = nunca expira; valor <= 0 ou NaN: `RangeError`). Se a chave já existe: substitui o valor, REINICIA o TTL e a marca como a mais recentemente usada. Se é chave nova e o cache está cheio: primeiro descarta todas as entradas já expiradas; se ainda estiver cheio, descarta a menos recentemente usada. Devolve `this`.
- `get(key)`: valor ou `undefined`. Entrada expirada conta como ausente (e é removida). Um `get` que acerta marca a chave como a mais recentemente usada, mas NÃO renova o TTL.
- `has(key)`: booleano; false se expirada; NÃO altera a ordem de uso.
- `delete(key)`: remove; devolve true se a chave existia e não estava expirada, senão false.
- `size` (getter): quantidade de entradas NÃO expiradas.
- `keys()`: array com as chaves não expiradas, da menos para a mais recentemente usada.
- `clear()`: remove tudo.

Uma entrada gravada em `t` com TTL `x` está expirada quando `now() >= t + x` (expira exatamente no instante t + x). Chaves podem ser de qualquer tipo (compare como `Map`).
