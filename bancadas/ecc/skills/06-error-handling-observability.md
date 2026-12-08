---
id: 06-error-handling-observability
title: Erros de Domínio RFC 9457, Logs Pino e Graceful Shutdown
license: MIT
source: everything-claude-code (curated Armes adaptation)
---

# 06 — Tratamento de Erros (RFC 9457) & Observabilidade Segura

## Taxonomia Tipada de Erros de Domínio
- Modele uma classe única ou união discriminada `DomainError` (`code`, `httpStatus`, `title`, `detail`, `cause?`) separando falhas esperadas de negócio (`400`, `401`, `403`, `404`, `409`, `422`, `429`) de falhas inesperadas de infraestrutura (`500`).
- Centralize toda tradução HTTP em um único `app.setErrorHandler(...)` no Fastify emitindo `content-type: application/problem+json` (RFC 9457).

## Faça
- Em erros `5xx`, registre o erro completo (`req.log.error({ err, reqId: req.id }, "unhandled error")`) internamente, mas devolva ao cliente apenas payload genérico seguro (`status: 500`, `title: "Internal Server Error"`, `instance: req.url`, `traceId: req.id`) **sem stack trace nem mensagem interna do driver SQL**.
- Configure redaction automática no logger Pino do Fastify:
  `logger: { redact: ["req.headers.authorization", "req.headers.cookie", "*.password", "*.passwordHash", "*.token", "*.secret"] }`.
- Propague e devolva `x-request-id` (`req.id`) nas respostas para correlação ponta a ponta.
- Implemente **graceful shutdown** (`SIGINT`/`SIGTERM`): chame `await app.close()` (drenando requisições em voo e fechando pool Postgres via hook `onClose`) com timeout máximo antes de `process.exit()`.

## Evite
- `try/catch` repetitivo em cada rota formatando JSON ad-hoc diferente (`{ error: e.message }` num lugar, `{ message: ... }` noutro).
- Repassar `err.message` bruto de exceções desconhecidas ou erros do Postgres (`detail: "Key (email)=(...) already exists in table..."`) diretamente em respostas `500`.
- `console.log(req.body)` ou `console.error(err)` fora do logger estruturado com redaction.

## Contraexemplo (Errado vs. Correto)
```ts
// ERRADO: vaza stack trace e detalhes internos de banco para o cliente externo
app.setErrorHandler((err, _req, reply) => {
  reply.status(500).send({ error: err.message, stack: err.stack });
});

// CORRETO: RFC 9457 determinístico, log estruturado com reqId e zero vazamento em 500
app.setErrorHandler((err, req, reply) => {
  if (err instanceof DomainError) {
    return reply.code(err.httpStatus).type("application/problem+json").send({
      type: `https://errors.local/${err.code}`, title: err.title, status: err.httpStatus, detail: err.detail, instance: req.url,
    });
  }
  if ((err as { validation?: unknown }).validation) {
    return reply.code(400).type("application/problem+json").send({
      type: "https://errors.local/validation-error", title: "Invalid Request", status: 400, detail: err.message, instance: req.url,
    });
  }
  req.log.error({ err, reqId: req.id }, "Unhandled internal failure");
  return reply.code(500).type("application/problem+json").send({
    type: "https://errors.local/internal-error", title: "Internal Server Error", status: 500, detail: `Ref: ${req.id}`, instance: req.url,
  });
});
```