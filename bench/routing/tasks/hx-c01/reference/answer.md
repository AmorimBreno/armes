timeout=10000 retries=1

Resolução passo a passo (código, não README):

- `loader.mjs` monta as camadas na ordem defaults, ambiente, perfil, variáveis APP_*. O README diz o contrário (perfil antes do ambiente), mas no código o perfil é aplicado depois do ambiente e vence.
- `merge.mjs` trata a chave `http` como bloco atômico (ATOMIC): a camada mais nova substitui o bloco inteiro. Então o `http` de production (8000/retries 5) é substituído pelo `http` do perfil eu-west, que só tem `timeoutMs: 12000`. Os retries 5 e o backoffMs somem.
- `envvars.mjs` só lê `APP_HTTP_TIMEOUT` (em segundos). `APP_HTTP_TIMEOUT_MS` exportado é ignorado, não tem efeito.
- Config resolvida: http = { timeoutMs: 12000 }.
- `net/client.mjs`: retries ausente, cai no `DEFAULT_RETRIES` importado de `./index.mjs`. No barrel `net/index.mjs`, `export const DEFAULT_RETRIES = 1` sombreia o `export *` de `constants.mjs` (que vale 3), então o fallback é 1.
- Timeout: 12000 passa por `capTimeout` (`deadline.mjs`), que limita a `MAX_TIMEOUT_MS` = 10000 de `constants.mjs`. Primeira tentativa: 10000.
