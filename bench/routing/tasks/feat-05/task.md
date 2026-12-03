Preciso de um cache em memória em `src/cache.mjs`, classe `TTLCache` (export nomeado), com limite de tamanho e expiração por tempo.

Construtor: `new TTLCache({ maxSize, ttlMs, now = Date.now })`. O `now` é um relógio injetável para os testes.

Métodos:
- `set(chave, valor)`: grava; o TTL conta a partir do último `set` daquela chave
- `get(chave)`: devolve o valor ou `undefined` se não existir ou já tiver expirado (expirou = `now() - gravadoEm >= ttlMs`); um `get` bem-sucedido conta como uso recente
- `has(chave)`: igual a `get` em termos de expiração, mas NÃO conta como uso
- `delete(chave)`: devolve boolean
- `size` (getter): quantidade de entradas não expiradas

Quando o `set` de uma chave nova estourar `maxSize`, remove a entrada menos recentemente usada (entradas expiradas devem ser descartadas primeiro, antes de expulsar uma válida). Atualizar uma chave existente nunca expulsa ninguém.
