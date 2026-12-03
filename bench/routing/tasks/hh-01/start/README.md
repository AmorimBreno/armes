# user-service

Serviço em memória com cache de leitura. `node --test` roda os testes.

## Módulos

- `src/cache.mjs`: `createCache({ttlMs, maxEntries, now})` -> `{get(key, loader), invalidate(key), invalidatePrefix(prefix), clear(), stats(), size()}`.
- `src/lru.mjs`: LRU simples usada pelo cache.
- `src/bus.mjs`: `createBus()` -> `{on(event, handler), emit(event, payload)}`. `emit` espera os handlers em sequência.
- `src/userRepo.mjs`: `createUserRepo({db, cache, bus})` -> `{getUser(id), updateUser(id, patch)}`.
- `src/service.mjs`: `createUserService({db, ttlMs, maxEntries, now})` -> `{cache, repo, bus, getUser, updateUser, getProfile}`.

`db` é assíncrono: `get(id)`, `put(id, user)`, `getSettings(id)`. Usuário: `{id, name, email, version, ...}`.

## Contrato do cache

- `get(key, loader)`: devolve o valor em cache (se não expirou) ou chama `loader(key)` (pode ser síncrono ou assíncrono, pode lançar). Chamadas concorrentes à mesma chave enquanto há um carregamento em andamento compartilham esse carregamento (o loader roda uma vez).
- O TTL conta a partir do momento em que o valor é guardado. Falhas do loader nunca são guardadas, e não podem deixar a chave presa.
- Invalidação (`invalidate`, `invalidatePrefix`, `clear`): depois que a chamada retorna, nenhum valor produzido por um carregamento que começou ANTES dela pode ser guardado nem servido a um `get` feito DEPOIS dela. Quem já estava esperando aquele carregamento continua recebendo o resultado dele. `invalidatePrefix` e `clear` valem também para carregamentos em andamento.

## Contrato do repositório

- Depois que `updateUser` resolve, qualquer `getUser`/`getProfile` iniciado em seguida reflete a atualização, mesmo que existissem leituras em andamento.
- Atualizações do mesmo usuário são aplicadas na ordem das chamadas, cada uma enxergando o resultado da anterior (`version` sobe 1 por atualização aplicada). Uma atualização que falha não bloqueia as seguintes. Usuários diferentes não se bloqueiam.
- Após gravar, `updateUser` emite `user.updated` com `{id, user}`.
