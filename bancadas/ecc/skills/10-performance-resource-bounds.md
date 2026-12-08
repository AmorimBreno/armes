---
id: 10-performance-resource-bounds
title: Limites Estritos de Recursos, Timeouts e Complexidade
license: MIT
source: everything-claude-code (curated Armes adaptation)
---

# 10 — Performance & Limites Estritos de Recursos (Resource Bounds)

## Regra Fundamental: Todo Recurso Deve Ter Teto Explícito
- Sistemas resilientes nunca assumem entrada pequena, rede rápida ou banco livre. Toda fila, payload, listagem, conexão, query e algoritmo em memória precisa de cota superior determinística.

## Tetos Obrigatórios em Serviços Fastify + Postgres
- **Payload HTTP**: configure `bodyLimit` explícito no Fastify (ex.: `1_048_576` = 1 MiB por padrão; rotas menores com `bodyLimit` dedicado de 64 KiB) e `connectionTimeout` / `requestTimeout`.
- **Paginação**: imponha `maximum: 100` (e `default: 20`) em todo parâmetro `limit`/`pageSize` direto no JSON Schema da rota; rejeite `limit > 100` com `400 Bad Request`.
- **Banco de Dados**: configure `statement_timeout` (ex.: `5000ms`), `idle_in_transaction_session_timeout` e limite máximo `max` do pool de conexões compatível com a CPU do Postgres.
- **Chamadas Externas**: todo `fetch`/client externo exige `AbortSignal.timeout(ms)` explícito + tratamento de falha rápida (sem retries infinitos sem backoff/jitter).

## Faça
- Prefira complexidade linear `O(n)` usando `Map`/`Set` pré-indexados em vez de `.find()`/`.includes()` dentro de loops (`O(n²)`).
- Em processamento de arquivos ou exportações grandes, use `stream`/`AsyncIterable` com backpressure ou paginação por cursor, nunca `await db.select().from(hugeTable)` inteiro na RAM.
- Valide comprimento máximo da string **antes** de aplicar expressões regulares e evite quantificadores ambíguos com backtracking exponencial.

## Evite
- `Promise.all(items.map(callExternal))` sem limite de concorrência quando `items` pode ter centenas de elementos (esgota pool de conexões/sockets).
- Caches `Map` globais em memória sem política LRU/TTL e sem `maxEntries` (vazamento progressivo de memória até OOM).
- Ordenação ou filtragem em JavaScript após trazer milhares de linhas do banco que deveriam ser filtradas por índice composto no SQL.

## Contraexemplo (Errado vs. Correto)
```ts
// ERRADO: bodyLimit padrão solto, limit controlado pelo atacante (?limit=9999999) e O(n²) em memória
app.get("/v1/events", async (req) => {
  const limit = Number((req.query as any).limit ?? 50);
  return db.select().from(events).limit(limit);
});

// CORRETO: bodyLimit no servidor + teto estrito no schema (limit <= 100) + ordenação indexada
const ListEventsQuery = Type.Object({
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 20 })),
  cursor: Type.Optional(Type.String({ maxLength: 128 })),
}, { additionalProperties: false });

app.get("/v1/events", { schema: { querystring: ListEventsQuery } }, async (req) => {
  const limit = req.query.limit ?? 20;
  return listEventsBounded(req.user.tenantId, { limit, cursor: req.query.cursor });
});
```