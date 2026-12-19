---
id: 03-postgres-drizzle-patterns
title: Padrões Postgres/PGlite e Drizzle ORM
license: MIT
source: everything-claude-code (curated Armes adaptation)
---
# 03 — Padrões Postgres / PGlite & Drizzle ORM

## Integridade no Schema (O Banco é a Última Linha de Defesa)
- O Postgres **não** cria índice automático em colunas `REFERENCES` (Foreign Keys): declare `index()` explícito em toda FK e em colunas de filtro/ordenação frequentes (`(tenant_id, created_at)`).
- Modele invariantes no schema Drizzle: `.notNull()` por padrão, `uniqueIndex()` para chaves naturais (`(tenant_id, slug)`), `check()` para domínios numéricos (`amount_cents >= 0`), `timestamp({ withTimezone: true })` e valores monetários em inteiros (`bigint`/`integer` em centavos) ou `numeric`, nunca `real`/`float`.

## Faça
- Envolva operações multi-escrita (ex.: criar pedido + itens + debitar saldo + gravar outbox/auditoria) em `await db.transaction(async (tx) => { ... })`.
- Elimine **N+1 queries**: carregue agregados com `JOIN` explícito ou batch `inArray(child.parentId, parentIds)` (guardando `if (parentIds.length === 0) return []` antes de `inArray`!).
- Traduza erros nativos do Postgres via `SQLSTATE` (`err.code` ou `err.cause?.code`):
  - `23505` (`unique_violation`) → HTTP `409 Conflict`
  - `23503` (`foreign_key_violation`) → HTTP `409` ou `422`
  - `23514` (`check_violation`) → HTTP `422 Unprocessable Content`
- Em contadores/saldos concorrentes, use atualização atômica no SQL (`sql\`${wallets.balanceCents} - ${debit}\`` com `gt(wallets.balanceCents, debit - 1)`) ou `SELECT ... FOR UPDATE` dentro de transação.

## Evite
- `inArray(col, [])` com array vazio no Drizzle (gera SQL inválido ou comportamento inesperado sem guarda prévia).
- Verificar unicidade com `SELECT` antes de `INSERT` sem constraint `UNIQUE` no banco (quebra sob duas requisições simultâneas — race condition).
- `SELECT *` sem projeção explícita em tabelas largas ou interpolação manual em `sql.raw(userInput)` (risco de SQL Injection; use placeholders parametrizados `sql\`... ${val}\``).

## Contraexemplo (Errado vs. Correto)
```ts
// ERRADO: race condition check-then-insert + N+1 em loop
const exists = await db.select().from(tags).where(eq(tags.slug, input.slug));
if (exists.length) throw new ConflictError();
await db.insert(tags).values(input);

// CORRETO: UNIQUE no banco + INSERT atômico tratando SQLSTATE 23505 -> 409
async function createTag(tenantId: string, slug: string) {
  try {
    const [tag] = await db.insert(tags).values({ tenantId, slug }).returning();
    return tag;
  } catch (err) {
    if (getPgCode(err) === "23505") throw DomainError.conflict("Slug já utilizado neste tenant");
    throw err;
  }
}
```