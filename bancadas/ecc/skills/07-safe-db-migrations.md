---
id: 07-safe-db-migrations
title: Migrações Seguras de Banco de Dados (Expand-and-Contract)
license: MIT
source: everything-claude-code (curated Armes adaptation)
---

# 07 — Migrações Seguras de Banco de Dados (Expand-and-Contract)

## Evolução Zero-Downtime e Determinística
- Toda mudança estrutural em banco relacional deve ser versionada em arquivos SQL/Drizzle sequenciais, reproduzíveis a partir de um banco limpo (PGlite/Postgres vazio) antes de qualquer deploy.
- Adote o padrão **Expand-and-Contract** para alterações incompatíveis (renomear coluna, mudar tipo, dividir tabela, tornar coluna `NOT NULL` em tabela populada):
  1. **Expand**: adicione a nova coluna nullable / nova tabela com default seguro; mantenha escrita dupla ou trigger compatível.
  2. **Backfill**: preencha registros históricos em lotes pequenos (`LIMIT 1000`) sem travar a tabela inteira.
  3. **Contract**: somente após todo código leitor/escritor migrar, valide constraint (`NOT VALID` → `VALIDATE CONSTRAINT`) e remova a coluna legada em release futura documentada.

## Faça
- Teste a cadeia completa de migrações (`migrate()`) do zero em banco efêmero na suíte automatizada + valide inserção/leitura pós-migração.
- Ao adicionar coluna obrigatória em tabela existente, forneça `DEFAULT` constante leve (instantâneo no Postgres 11+) ou faça em duas etapas (`NULL` → backfill → `SET NOT NULL`).
- Em tabelas grandes em produção, prefira `CREATE INDEX CONCURRENTLY` (fora de bloco transacional) e `ADD CONSTRAINT ... NOT VALID` seguido de `VALIDATE CONSTRAINT` para evitar `ACCESS EXCLUSIVE LOCK` prolongado.
- Documente explicitamente qualquer operação destrutiva inevitável exigindo aprovação humana prévia e plano de backup/restauração.

## Evite
- `DROP TABLE`, `DROP COLUMN` ou `TRUNCATE` silenciosos gerados automaticamente por `drizzle-kit` quando uma propriedade foi apenas renomeada no TypeScript.
- Alterar retroativamente arquivos de migração já aplicados/commitados (crie sempre uma nova migração incremental).
- Misturar DDL pesado de schema com scripts massivos de transformação de dados da aplicação dentro da mesma transação longa.

## Contraexemplo (Errado vs. Correto)
```sql
-- ERRADO: renomeação destrutiva imediata quebra instâncias em execução e perde dados se revertida
ALTER TABLE users DROP COLUMN full_name;
ALTER TABLE users ADD COLUMN display_name text NOT NULL;

-- CORRETO (Fase 1 - Expand segura e compatível): adiciona coluna com backfill incremental antes de exigir NOT NULL
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name text;
UPDATE users SET display_name = full_name WHERE display_name IS NULL;
ALTER TABLE users ALTER COLUMN display_name SET NOT NULL;
```