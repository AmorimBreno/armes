---
id: 01-api-design-rest-openapi
title: Design de APIs REST e Contrato OpenAPI 3.1
license: MIT
source: everything-claude-code (curated Armes adaptation)
---

# 01 — Design de APIs REST & OpenAPI 3.1 (Fastify + TypeBox)

## Princípios de Contrato-Primeiro
- Toda rota pública nasce de schema declarativo (`@sinclair/typebox` ou OpenAPI 3.1) acoplado ao Fastify (`schema: { params, querystring, body, response }`).
- Substantivos plurais em `kebab-case` para coleções (`/v1/work-orders`, `/v1/work-orders/:id`); ações não-CRUD usam sub-recurso verbal explícito (`POST /v1/work-orders/:id/cancel`).
- Semântica exata de códigos HTTP:
  - `200 OK`: leitura, atualização síncrona com corpo.
  - `201 Created`: criação de recurso + header `Location: /v1/recurso/<id>`.
  - `204 No Content`: exclusão ou ação idempotente sem payload.
  - `400`/`422`: violação sintática vs. invariante semântica do domínio.
  - `401` vs. `403`: não autenticado vs. autenticado sem permissão sobre o objeto/ação.
  - `404`: recurso inexistente; `409 Conflict`: colisão de unicidade ou transição de estado ilegal.

## Faça
- Padronize erros em **RFC 9457 Problem Details** (`application/problem+json`: `type`, `title`, `status`, `detail`, `instance`).
- Impõe paginação determinística em toda coleção: `cursor` opaco (preferencial, `ORDER BY created_at DESC, id DESC`) ou `limit` (`default: 20, maximum: 100`) + `offset`.
- Exija header `Idempotency-Key` (UUID/string <= 128 chars) em mutações financeiras ou de criação crítica (`POST`), persistindo `(tenant_id, key, payload_hash, response_status, response_body)`.
- Declare schemas `response` por status (`200`, `201`, `400`, `403`, `404`, `409`) para impedir vazamento acidental de colunas internas pelo serializador Fastify (`fast-json-stringify`).

## Evite
- Envelopes redundantes `{ success: true, statusCode: 200, data: ... }` que mascaram HTTP `200` em falhas (`{ success: false, error: "..." }` com status `200`).
- Listagens abertas (`SELECT * FROM items` sem `LIMIT`) ou `limit` controlado pelo cliente sem teto no schema.
- Expor IDs sequenciais previsíveis sem checagem de tenant/owner ou vazar colunas internas (`passwordHash`, `deletedAt`, `internalNotes`) por falta de schema de saída.

## Contraexemplo (Errado vs. Correto)
```ts
// ERRADO: status 200 para criação, sem schema de saída, listagem ilimitada
app.post("/createOrder", async (req) => ({ ok: true, order: await db.insert(orders).values(req.body as any).returning() }));

// CORRETO: contrato estrito, status 201 + Location, Problem Details nos erros
app.post("/v1/orders", {
  schema: { body: CreateOrderSchema, response: { 201: OrderPublicSchema, 409: ProblemDetailsSchema } },
}, async (req, reply) => {
  const created = await createOrder(req.user, req.body);
  return reply.code(201).header("location", `/v1/orders/${created.id}`).send(created);
});
```