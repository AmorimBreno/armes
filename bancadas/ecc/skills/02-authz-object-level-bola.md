---
id: 02-authz-object-level-bola
title: Autorização em Nível de Objeto e Função (BOLA/IDOR & BFLA)
license: MIT
source: everything-claude-code (curated Armes adaptation)
---

# 02 — Autorização Objeto/Função (OWASP API1 BOLA & API5 BFLA)

## Regra Inegociável: Deny-by-Default
- Autenticação (`req.user` válido) **não** é autorização. Toda rota não listada explicitamente como pública exige identidade autenticada + decisão explícita de política sobre o recurso alvo.
- **OWASP API1 (BOLA/IDOR)**: nunca confie apenas no `:id` da URL/body. O predicado de propriedade ou isolamento multi-tenant (`ownerId` / `tenantId`) deve integrar a própria cláusula `WHERE` do Drizzle em `SELECT`, `UPDATE` e `DELETE`.
- **OWASP API5 (BFLA)**: rotas administrativas, mutações de papel (`role`) e transições privilegiadas exigem guard explícito de papel/escopo (`requireRole("admin")`) separado das rotas de usuário comum.

## Faça
- Extraia `actorId` e `tenantId` exclusivamente do contexto autenticado (`req.user`), jamais de `req.body.userId`, `req.query.tenantId` ou headers não assinados.
- Em `UPDATE`/`DELETE`, combine `and(eq(table.id, id), eq(table.tenantId, actor.tenantId))` para evitar condição de corrida TOCTOU entre busca e mutação.
- Defina política consistente para acesso cruzado negado (`403 Forbidden` quando o ator não tem permissão na ação/escopo, ou `404`/`403` uniforme documentado no contrato para não enumerar IDs de terceiros — respeitando o contrato da rota).
- Construa obrigatoriamente a **Matriz de Testes Cruzados**:
  - `Anônimo → 401`
  - `Usuário A lendo/alterando/apagando recurso do Usuário B → 403` (ou código negado do contrato)
  - `Membro comum invocando endpoint de Admin → 403`

## Evite
- Buscar por `eq(projects.id, params.id)` primeiro e depender de `if` espalhado nos controllers que alguém esquecerá no endpoint `PATCH` ou `DELETE`.
- Permitir escalonamento de privilégio via mass-assignment (`PATCH /v1/users/:id` aceitando `{ role: "admin", tenantId: "outro" }`).
- Sub-recursos aninhados (`/v1/projects/:projectId/tasks/:taskId`) que buscam apenas por `taskId` sem validar `eq(tasks.projectId, projectId)` **e** o acesso do ator a `projectId`.

## Contraexemplo (Errado vs. Correto)
```ts
// ERRADO (BOLA clássico): qualquer usuário autenticado apaga fatura alheia pelo UUID
app.delete("/v1/invoices/:id", { preHandler: [authenticate] }, async (req, reply) => {
  await db.delete(invoices).where(eq(invoices.id, req.params.id));
  return reply.code(204).send();
});

// CORRETO: predicado de escopo na query + distinção explícita de autorização
app.delete("/v1/invoices/:id", { preHandler: [authenticate] }, async (req, reply) => {
  const [target] = await db.select({ ownerId: invoices.ownerId }).from(invoices).where(eq(invoices.id, req.params.id));
  if (!target) throw DomainError.notFound("Fatura não encontrada");
  if (target.ownerId !== req.user.sub && req.user.role !== "admin") throw DomainError.forbidden("Acesso negado ao recurso");
  await db.delete(invoices).where(and(eq(invoices.id, req.params.id), eq(invoices.ownerId, target.ownerId)));
  return reply.code(204).send();
});
```