A API de documentos (`src/app.mjs`) hoje deixa qualquer usuário autenticado fazer qualquer coisa nas 6 rotas. Preciso de controle de acesso por papéis (RBAC) com herança de papéis, aplicado nessas 6 rotas, e **sem mudar o comportamento que já existe** (isolamento por organização, 401/404/409 etc.).

As regras de negócio estão espalhadas: README, comentários nos arquivos de rotas e no `db.mjs`. Leia tudo antes de começar, não vou repetir aqui.

Critérios de aceitação:

- Papéis e herança como descritos no README (cuidado com herança múltipla e papéis desconhecidos em `data/users.json`).
- Campo `deny` dos usuários respeitado, inclusive com curinga.
- Respostas `403` no formato documentado, e negações registradas na auditoria como descrito.
- Todas as 6 rotas protegidas, com a ordem de verificação documentada (404 de recurso/organização antes de 403, etc.).
- `app.request({method, path, body, headers})` continua sendo a interface; `createApp({users, seed})` também.
- Testes em `test/` passando; adicione testes para RBAC. Sem dependências.
