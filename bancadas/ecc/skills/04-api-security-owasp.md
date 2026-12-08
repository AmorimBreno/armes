---
id: 04-api-security-owasp
title: Segurança de API OWASP na Borda (Validação, AuthN e Segredos)
license: MIT
source: everything-claude-code (curated Armes adaptation)
---

# 04 — Segurança de API OWASP (Validação Estrita, AuthN & Segredos)

## Defesa em Profundidade na Borda HTTP
- **Anti Mass-Assignment (OWASP API3)**: todo objeto de entrada TypeBox/JSON Schema deve definir `additionalProperties: false` (e `removeAdditional: false` no Ajv do Fastify para rejeitar com `400` campos inesperados como `isAdmin`, `role`, `balanceCents`, ou whitelist explícita no DTO antes do Drizzle).
- **Credenciais e Senhas**: nunca armazene senhas em texto puro, MD5, SHA-256 simples ou chave hardcoded. Use `node:crypto` `scrypt` (com salt aleatório >= 16 bytes e comparação em tempo constante `timingSafeEqual`) ou Argon2id.
- **JWT / Tokens**: exija algoritmo fixado na verificação (`algorithms: ["HS256"]` ou chave assimétrica `EdDSA`/`RS256`, bloqueando `"none"`), `exp` obrigatório curto, `sub` tipado e segredo lido de variável de ambiente validada no boot (mínimo 32 bytes de entropia).

## Faça
- Restrinja comprimento (`minLength`, `maxLength`), formato e limites numéricos (`minimum`, `maximum`) em todas as strings/arrays de entrada para bloquear payloads abusivos e DoS de memória.
- Retorne a mesma mensagem e tempo equivalente em falha de login (`401 Credenciais inválidas` — executando hash dummy quando o e-mail não existe) para evitar enumeração de contas.
- Configure headers defensivos (`content-type-options: nosniff`, CORS restrito a origens explícitas em produção, cookies de sessão com `HttpOnly; Secure; SameSite=Lax/Strict`).
- Higienize nomes de arquivos e caminhos com `basename` + allowlist; nunca concatene entrada do usuário em caminhos de disco ou comandos de shell.

## Evite
- Passar `req.body` diretamente para `db.update(users).set(req.body)` (permite sobrescrever `role`, `passwordHash`, `tenantId`).
- Hardcode de `JWT_SECRET = "secret123"` com fallback silencioso em produção ou logar tokens/senhas/chaves de API.
- Regex vulneráveis a ReDoS (repetições aninhadas como `(a+)+$`) na validação de inputs não limitados em tamanho.

## Contraexemplo (Errado vs. Correto)
```ts
// ERRADO: mass-assignment direto + SHA-256 sem salt + fallback inseguro de segredo
const secret = process.env.JWT_SECRET || "dev";
app.patch("/v1/profile", async (req) => db.update(users).set(req.body as any).where(eq(users.id, req.user.sub)));

// CORRETO: schema fechado (additionalProperties: false) + mapeamento explícito de campos permitidos
const PatchProfileBody = Type.Object(
  { displayName: Type.String({ minLength: 1, maxLength: 80 }) },
  { additionalProperties: false },
);
app.patch("/v1/profile", { schema: { body: PatchProfileBody } }, async (req) => {
  const { displayName } = req.body;
  return updateDisplayName(req.user.sub, displayName);
});
```