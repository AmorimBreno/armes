Tenho um cache LRU com TTL em `src/ttl-cache.mjs` que vai entrar no serviço de sessões. Ele usa um relógio injetável (`now`) justamente pra gente testar expiração sem `setTimeout`/sleep.

Escreve a suíte em `tests/ttl-cache.test.mjs` (node:test, sem libs). O que importa pra mim:

1. a política de despejo é LRU de verdade: `get` e `set` de chave existente promovem a chave; `has`/`peek` NÃO promovem
2. o TTL: fronteira exata (no instante `set + ttl` já está expirado), TTL por chamada em `set`, entradas expiradas não podem ocupar vaga nem aparecer em `size`/`keys()`
3. validação do construtor
4. ordem de `keys()` (do menos recente pro mais recente)

Já tivemos bug em produção por causa de expiradas ocupando espaço e por `has` bagunçando a ordem, então quero que esses cenários estejam cobertos de forma que um refactor errado seja pego. Os testes têm que ser determinísticos (nada de tempo real).
