# docs-api

API em memória de projetos e documentos. `node --test` roda os testes. Entrada: `createApp({users, seed}).request({method, path, body, headers})` -> `{status, body}`. O usuário vem do header `x-user` (id).

## Rotas

| # | Rota | Permissão exigida |
|---|------|-------------------|
| 1 | `GET /projects` | `project:read` |
| 2 | `POST /projects` | `project:create` |
| 3 | `DELETE /projects/:id` | `project:delete` |
| 4 | `GET /projects/:id/documents` | `doc:read` |
| 5 | `PUT /documents/:id` | ver abaixo |
| 6 | `POST /documents/:id/publish` | `doc:publish` + regra dos quatro olhos |

Os detalhes das rotas 4 a 6 estão nos comentários dos arquivos em `src/routes/`.

## Papéis (RBAC com herança)

Cada papel concede permissões próprias **mais** as de todos os papéis dos quais herda (transitivamente):

| papel | herda de | permissões próprias |
|-------|----------|---------------------|
| `viewer` | | `project:read`, `doc:read` |
| `editor` | `viewer` | `doc:write:own` |
| `publisher` | `viewer` | `doc:publish` |
| `manager` | `editor`, `publisher` | `project:create`, `doc:write:any` |
| `admin` | `manager` | `project:delete` |

Um usuário tem uma lista `roles` (pode ter vários). Papel desconhecido não concede nada e não pode derrubar o app. O papel `admin` NÃO ganha acesso a nada fora de sua organização, a menos que `org` do usuário seja `"*"`.

## Negações por usuário

`deny` em `data/users.json` é uma lista de padrões que removem permissões **depois** de calculada a herança (vale até para admin). Um padrão é uma permissão exata (`doc:publish`) ou termina em `:*` e casa qualquer permissão que comece com o prefixo antes do `*` (`doc:*` casa `doc:read`, `doc:write:own`...; `doc:write:*` casa `doc:write:own` e `doc:write:any`).

## Respostas e ordem de verificação

1. Rota inexistente: `404 {error:"rota desconhecida"}`.
2. Sem usuário válido no header: `401 {error:"não autenticado"}`.
3. Recurso inexistente **ou de outra organização**: `404 {error:"não encontrado"}` (nunca vaza que existe).
4. Permissão faltando: `403 {error:"forbidden", permission:"<a primeira permissão que faltou, na ordem de exigência da rota>"}`.
5. Regras de estado (ex.: `409`).

## Auditoria

`app.audit.entries()` devolve `{user, method, path, permission, outcome}`. Toda operação mutante bem-sucedida (rotas 2, 3, 5, 6) gera `outcome:"ok"` (com `permission:null`). Todo `403` gera `outcome:"denied"` com a permissão que faltou. 401 e 404 não geram entrada.
