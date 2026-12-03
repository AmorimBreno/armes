# taskboard

API em memória de projetos e tarefas (sem HTTP de verdade). `node --test` roda os testes.

`createApp({clock})` -> `{handle(req), store, clock}`. `handle({user, method, path, body, query})` devolve `{status, body}`. `user` é `{id, role}` com `role` em `viewer | member | admin`; sem `user` -> 401 `{error: "unauthorized"}`. Erros: `{status, body: {error: "<codigo>", ...detalhes}}`.

`createClock(startMs)` (src/clock.mjs): `now()`, `iso()`, `advance(ms)`, `advanceDays(d)`.

## Rotas existentes

| rota | quem | resposta |
| --- | --- | --- |
| `POST /projects {name}` | member+ | 201 projeto |
| `GET /projects` | qualquer | 200 `{items}` ordenado por `createdAt`, depois `id` |
| `GET /projects/:id` | qualquer | 200 projeto |
| `PATCH /projects/:id {name}` | admin ou dono | 200 projeto |
| `DELETE /projects/:id` | admin ou dono | 204 |
| `POST /projects/:id/tasks {title}` | member+ | 201 tarefa |
| `GET /projects/:id/tasks?status=` | qualquer | 200 `{items}` por id |
| `GET /tasks/:id` | qualquer | 200 tarefa |
| `PATCH /tasks/:id {title?, status?}` | member+ | 200 tarefa |
| `DELETE /tasks/:id` | member+ | 204 |
| `GET /audit?entity=&id=` | admin | 200 `{items}` |

Projeto: `{id, name, ownerId, createdAt, taskCount, openCount}`. Tarefa: `{id, projectId, title, status, createdAt, updatedAt}`. Nomes de projeto e títulos de tarefa (dentro do mesmo projeto) são únicos sem diferenciar maiúsculas/minúsculas e ignorando espaços nas pontas (`409 duplicate_name` / `409 duplicate_title`). Todas as ações que mudam estado registram uma entrada na auditoria.

## Lixeira (a implementar)

**Exclusão lógica.** `DELETE /tasks/:id` e `DELETE /projects/:id` deixam de apagar de vez e passam a mandar para a lixeira (continuam respondendo 204 e com as mesmas permissões). Um item na lixeira tem `deletedAt` (ISO do relógio), `deletedBy` (id do usuário), `deleteCause` (`"direct"` ou `"cascade"`) e, se cascata, `deletedWith` (id do projeto). Apagar um projeto manda junto, em cascata, todas as suas tarefas que **estão vivas** nesse momento, com o mesmo `deletedAt`; tarefas que já estavam na lixeira continuam como estavam (causa `direct`). Apagar algo que já está na lixeira ou não existe: 404 `not_found`.

**Visibilidade.** Itens na lixeira somem de tudo: contadores `taskCount`/`openCount` do projeto, unicidade de nomes/títulos (só itens vivos contam), listagens e `GET` por id (404). Parâmetro de consulta `trashed` em `GET /projects`, `GET /projects/:id`, `GET /projects/:id/tasks`, `GET /tasks/:id`: `exclude` (padrão), `include` (vivos e lixeira) ou `only` (só lixeira); outro valor: 400 `bad_request` com `field: "trashed"`. Usar `include`/`only` exige member ou admin (viewer: 403). Com `trashed=include|only`, itens da lixeira mostram também `deletedAt`, `deletedBy` e `deleteCause` (e `deletedWith` se houver); itens vivos não ganham esses campos. Em `GET /projects/:id` com `include`/`only` o `taskCount`/`openCount` continuam contando só tarefas vivas. `GET /projects/:id/tasks` de um projeto na lixeira: 404, a não ser com `trashed=include|only`, caso em que lista as tarefas dele conforme o filtro (`only` = só as que estão na lixeira).

**Escritas.** Projeto na lixeira: criar tarefa nele, renomear -> 409 `project_trashed`. Tarefa na lixeira: `PATCH` -> 404. Criar tarefa em projeto que não existe: 404 como hoje.

**Restaurar.** `POST /projects/:id/restore` e `POST /tasks/:id/restore`, só admin (outros: 403, antes de qualquer outra checagem). Item que não existe ou não está na lixeira: 404.
- Restaurar projeto: volta para a lista; volta junto **apenas** as tarefas com `deleteCause = "cascade"` e `deletedWith` = esse projeto. As apagadas diretamente antes permanecem na lixeira. Se o nome colide com um projeto vivo: 409 `duplicate_name` e nada muda. Resposta 200 com o projeto.
- Restaurar tarefa: se o projeto dela está na lixeira: 409 `project_trashed`; se o título colide com uma tarefa viva do mesmo projeto: 409 `duplicate_title`. Resposta 200 com a tarefa. Tarefa restaurada perde os campos de lixeira.
- Em qualquer ordem de checagem de conflito, se o erro acontece nada pode ter mudado (atomicidade).

**Listar a lixeira.** `GET /trash` (member ou admin; viewer 403) -> 200 `{items}` com `{type: "project"|"task", id, label, deletedAt, deletedBy, deleteCause}` para cada projeto na lixeira e cada tarefa na lixeira com causa `direct`, mais recentes primeiro (`deletedAt` desc, desempate por `id` natural crescente). Tarefas em cascata não aparecem (vão com o projeto). `label` = nome/título.

**Purgar.** `POST /trash/purge` (só admin) apaga de vez o que está na lixeira há **pelo menos** `retentionDays` dias completos (padrão 30; `createApp({clock, retentionDays})`): `now - deletedAt >= retentionDays * 86400000 ms`. Projeto purgado leva junto todas as suas tarefas (vivas ou não); tarefa direta na lixeira é purgada sozinha pelo mesmo critério; tarefa em cascata só sai com o projeto. Resposta 200 `{purgedProjects, purgedTasks}` (`purgedTasks` conta todas as tarefas removidas, inclusive as que saíram junto com projetos).

**Auditoria.** Cada exclusão/restauração/purga registra: `task.delete` / `project.delete` (meta `{cascaded: n}` no projeto, onde `n` = tarefas levadas em cascata) e depois uma entrada `task.delete` por tarefa em cascata em ordem de id natural, com meta `{cause: "cascade", projectId}`; `task.restore` / `project.restore` (meta `{restored: n}` no projeto = tarefas que voltaram junto) seguido de uma `task.restore` por tarefa que voltou junto (meta `{cause: "cascade", projectId}`); `trash.purge` (entity `"trash"`, id `"-"`, meta `{purgedProjects, purgedTasks}`), uma só entrada por chamada, mesmo se nada foi purgado. A entrada principal vem antes das entradas das tarefas.
