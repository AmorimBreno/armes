---
id: 08-code-review-anti-slop
title: Revisão de Código Anti-Slop Baseada em Contraexemplo
license: MIT
source: everything-claude-code (curated Armes adaptation)
---
# 08 — Revisão Anti-Slop & Crítica Baseada em Contraexemplo

## Tolerância Zero para Código "Slop"
- Um código que compila não está pronto se esconde falhas, finge implementar requisitos ou contorna o sistema de tipos.
- Toda crítica de revisão deve apontar **arquivo, linha/função e um contraexemplo concreto de entrada/sequência** que dispara o defeito (nunca elogios genéricos nem sugestões cosméticas vagas).

## Proibições Absolutas (Bloqueadores de Merge)
1. **Handlers vazios ou stubs disfarçados**: rotas que retornam `{ ok: true }` ou `[]` fixo sem persistir/consultar o repositório real, ou comentários `// TODO: implement auth`.
2. **`catch {}` mudo**: engolir exceções (`catch { return null; }`) ocultando falhas de banco, rede, corrupção de estado ou violação de permissão.
3. **Evasão de tipos**: `as any`, `as unknown as T` sem validação em runtime, `@ts-ignore` ou `@ts-expect-error` em código de produção.
4. **Código morto e abstrações vazias**: parâmetros ignorados, branches inalcançáveis, wrappers que só repassam argumentos sem invariante nova e dependências importadas não usadas.
5. **Promessas flutuantes sem tratamento**: chamadas assíncronas sem `await` e sem tratamento de erro (ex.: auditoria, validação ou rollback disparados sem aguardar nem tratar rejeição). Disparo intencional em segundo plano com `void fn().catch(...)` explícito é permitido quando a regra de negócio não exige aguardar o resultado.

## Faça
- Verifique rastreabilidade requisito → rota → regra de domínio → query SQL → teste automatizado.
- Ao revisar concorrência e estado, construa mentalmente o cenário de **2 requisições simultâneas** com a mesma chave/saldo e o cenário de **falha parcial no meio da operação**.
- Exija que tipos externos (`JSON.parse`, `req.body`, variáveis de ambiente, payloads de terceiros) passem por schema/validador estreito antes de virar tipo de domínio.

## Evite
- Aprovar PR apenas porque "os testes do caminho feliz passaram" sem checar o que os testes **deixaram de testar**.
- Refatorações estéticas gigantes misturadas com correção crítica de segurança ou bug funcional.

## Contraexemplo (Errado vs. Correto)
```ts
// ERRADO (Slop clássico): catch mudo + `as any` mascara erro de conexão como "usuário sem permissão"
async function canAccess(userId: string, docId: string): Promise<boolean> {
  try {
    const doc = (await db.query.docs.findFirst({ where: eq(docs.id, docId) })) as any;
    return doc.ownerId === userId;
  } catch {
    return false; // Se o banco cair ou doc for undefined, engole o bug silenciosamente!
  }
}

// CORRETO: tipos estritos, checagem explícita de nulidade e propagação de falhas reais de infra
async function canAccess(userId: string, docId: string): Promise<boolean> {
  const [doc] = await db.select({ ownerId: docs.ownerId }).from(docs).where(eq(docs.id, docId));
  return doc !== undefined && doc.ownerId === userId;
}
```