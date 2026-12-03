O endpoint de listagem de usuários devolve tudo de uma vez e já está travando com a base grande. Implemente paginação por cursor passando por repo, service, handler e client:

- `handleListUsers(repo, query)` aceita `query.limit` (padrão 20, máximo 100) e `query.cursor` e responde `{ status: 200, body: { users, nextCursor } }`
- ordem estável: `createdAt` crescente e, em empate, `id` crescente
- o cursor é opaco para quem chama (string), mas tem que sobreviver a inserções e remoções entre uma página e outra: nenhuma página repete nem pula usuário que existia o tempo todo. Ou seja, paginação por posição (offset) não serve
- `nextCursor` é `null` na última página, inclusive quando o total é múltiplo do limite (não devolva um cursor que leva a uma página vazia)
- `limit` inválido (não inteiro, < 1, > 100) ou cursor malformado: `{ status: 400, body: { error: "<mensagem>" } }`
- `fetchAllUsers(call, { pageSize })` em `src/client.mjs` percorre todas as páginas chamando `call({ limit, cursor })` e devolve a lista completa
- atualize os testes em `test/`
