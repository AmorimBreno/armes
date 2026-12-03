Chamadores de `validarCpf` (de `src/validators/cpf.mjs`) em código de produção:

- `src/signup/register.mjs` — `registrarUsuario`
- `src/billing/payer.mjs` — `resolverPagador` (via `import * as cpf`, chamada `cpf.validarCpf`)
- `src/admin/bulk-import.mjs` — `importarLote` (import renomeado `vCpf`)
- `src/validators/documento.mjs` — `validarCpfOuCnpj`

Fora da lista: `src/legacy/importador-antigo.mjs` tem uma função local de mesmo nome (outra implementação), `src/notifications/email.mjs` só cita o nome em comentário e `invoice.mjs` usa só `validarCnpj`.
