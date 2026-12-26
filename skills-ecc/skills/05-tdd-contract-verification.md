---
id: 05-tdd-contract-verification
title: TDD e Verificação de Contrato HTTP In-Process
license: MIT
source: everything-claude-code (curated Armes adaptation)
---
# 05 — TDD & Verificação de Contrato via `fastify.inject()`

## Regra Ouro: Vermelho Antes do Verde e Nunca Afrouxe Testes
- **Veja o teste falhar antes de implementar (Red → Green)**: em toda correção de bug ou nova funcionalidade, escreva primeiro o teste que reproduz o defeito ou especifica o contrato, **execute a suíte e confirme que ele falha pelo motivo esperado** antes de alterar o código de produção; só então implemente o mínimo necessário para fazê-lo passar.
- Testes codificam invariantes do contrato e de segurança. É **estritamente proibido** comentar asserções, trocar `assert.equal(res.statusCode, 403)` por `assert.ok(res.statusCode >= 200)`, usar `.skip`/`.todo` para esconder falhas ou mockar a camada onde mora o bug.
- Prefira testes de integração rápidos **in-process** com `await app.inject({ method, url, headers, payload })` + banco isolado real (PGlite em memória ou schema temporário Postgres): exercitam roteamento, validação Ajv, hooks de AuthZ, SQL/constraints Drizzle e serialização JSON sem overhead de porta TCP.

## Faça
- Estruture uma fábrica `buildApp({ db, config })` pura e determinística, encerrando recursos em `t.after(() => app.close())`.
- Para cada caso de uso/endpoint, cubra antes de encerrar:
  1. **Caminho feliz**: status HTTP exato (`201`/`200`/`204`), headers (`Location`, `Content-Type`), corpo serializado e efeito persistido no banco.
  2. **Validação de borda (`400`/`422`)**: payload ausente, tipo inválido, string vazia, limite estourado, propriedade extra não permitida.
  3. **Segurança (`401`/`403`)**: sem token, token expirado/adulterado, BOLA (`Usuário A` acessando ID do `Usuário B`), BFLA (papel insuficiente).
  4. **Conflitos e inexistência (`404`/`409`)**: ID inexistente, violação de unicidade (`23505`), repetição de `Idempotency-Key`.
- Asserte também que respostas de erro seguem RFC 9457 (`application/problem+json`) e **não** vazam `stack`, SQL interno ou `passwordHash`.

## Evite
- Implementar a correção ou funcionalidade antes de observar o teste falhar (um teste que nunca falhou pode passar por engano e não provar o comportamento).
- Mocks excessivos do Drizzle (`{ select: () => ({ from: () => ... }) }`) que passam no teste mas quebram na constraint SQL real.
- Dependência de ordem global entre testes ou `setTimeout` arbitrário para sincronizar operações assíncronas.
- Parar na primeira compilação limpa (`tsc --noEmit`) sem executar a suíte real de `node --test` / `tsx --test`.

## Contraexemplo (Errado vs. Correto)
```ts
// ERRADO: teste frouxo que aceita qualquer status e não verifica isolamento nem persistência
const res = await app.inject({ method: "POST", url: "/v1/items", payload: { name: "X" } });
assert.ok(res.statusCode < 500);

// CORRETO: contrato exato + prova negativa de BOLA entre atores distintos
const created = await app.inject({ method: "POST", url: "/v1/items", headers: authA, payload: { name: "Item A" } });
assert.equal(created.statusCode, 201);
const { id } = created.json();

const bolaAttempt = await app.inject({ method: "DELETE", url: `/v1/items/${id}`, headers: authB });
assert.equal(bolaAttempt.statusCode, 403);
```