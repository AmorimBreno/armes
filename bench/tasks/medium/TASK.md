# Tarefa MÉDIA: Taskboard API

Implemente uma pequena API HTTP de tarefas em **Node 22, ES modules, sem dependências externas** (só `node:*`), organizada em **vários módulos** (por exemplo servidor/roteamento, armazenamento, validação). Já existem `package.json` (`"type": "module"`) e `test/visible.test.mjs` com poucos exemplos (rode `node --test test/visible.test.mjs`). Há testes ocultos mais amplos que cobrem tudo abaixo, inclusive erros e persistência.

## Ponto de entrada
`server.mjs` exporta `createServer({ dataFile, tokens })` e devolve um `http.Server` **ainda sem escutar** (o teste chama `server.listen(0)`).
- `dataFile`: caminho de um arquivo JSON onde o estado é persistido. Se existir ao criar o servidor, o estado é carregado; a cada alteração (criar/editar/transicionar/apagar) ele é gravado. Se `dataFile` for omitido, tudo fica só em memória.
- `tokens`: objeto `{ "<token>": "<usuário>" }`. Padrão: `{ "secret-a": "alice", "secret-b": "bob" }`.

## Convenções
- Corpos e respostas em JSON (`Content-Type: application/json; charset=utf-8`), exceto `204` (sem corpo).
- Autenticação: `Authorization: Bearer <token>`. Ausente ou inválido → `401`. Cada usuário só enxerga e altera as **próprias** tarefas; tarefa de outro usuário é tratada como inexistente (`404`).
- Erros têm sempre o formato `{ "error": { "code": "<código>", "message": "<texto>" } }`; erros de validação acrescentam `"fields": { "<campo>": "<motivo>" }`.
- Códigos: `unauthorized` (401), `validation` (400), `bad_json` (400, corpo que não é JSON válido), `not_found` (404, rota ou recurso), `method_not_allowed` (405, rota existe mas o método não), `invalid_transition` (409).
- A autenticação é checada antes de qualquer outra coisa (rota desconhecida sem token → `401`).

## Tarefa (objeto)
```json
{ "id": "t1", "title": "...", "description": "", "priority": 3, "tags": ["a"], "dueDate": null,
  "status": "todo", "owner": "alice", "createdAt": "<ISO>", "updatedAt": "<ISO>", "completedAt": null }
```
`id` é `"t"` + contador crescente (`t1`, `t2`, ...) **global do servidor** e **nunca reutilizado**, nem depois de `DELETE` nem depois de reiniciar (o contador também é persistido).

## Endpoints
- `POST /tasks` — corpo: `title` (obrigatório, string não vazia depois de `trim`, no máximo 100 caracteres; é guardado com `trim`), `description` (string, padrão `""`), `priority` (inteiro 1 a 5, padrão 3), `tags` (array de strings, padrão `[]`; cada tag é `trim`ada e posta em minúsculas, vazias são rejeitadas, duplicadas são removidas mantendo a primeira ocorrência, no máximo 10), `dueDate` (`"YYYY-MM-DD"` de uma data de calendário válida, ou `null`; padrão `null`). Resposta `201` com a tarefa (status `todo`). Campos desconhecidos são ignorados. Qualquer campo inválido → `400 validation` com `fields` listando **todos** os campos inválidos.
- `GET /tasks/:id` — `200` ou `404`.
- `GET /tasks` — lista só as tarefas do usuário. Parâmetros: `status` (`todo|doing|done`), `tag` (um valor; compara em minúsculas), `priority` (inteiro), `q` (busca sem diferenciar maiúsculas/minúsculas em `title` ou `description`), `sort` (`priority`, `dueDate`, `createdAt`, com prefixo `-` para decrescente; padrão `createdAt`; em empate, ordem por número do id crescente; em `dueDate`, tarefas sem data ficam por último nos dois sentidos), `page` (padrão 1, inteiro ≥ 1), `limit` (padrão 10, inteiro de 1 a 50). Parâmetro inválido → `400 validation`. Resposta `200`: `{ "items": [...], "page": n, "limit": n, "total": <total após filtros, antes da paginação> }`.
- `PATCH /tasks/:id` — atualização parcial de `title`, `description`, `priority`, `tags`, `dueDate` (`null` limpa), com as mesmas validações. `status` não pode ser alterado aqui (se vier, `400 validation` com `fields.status`). Atualiza `updatedAt`. `200` com a tarefa.
- `POST /tasks/:id/transition` — corpo `{ "to": "todo|doing|done" }`. Transições válidas: `todo→doing`, `doing→done`, `doing→todo`, `done→todo`. Qualquer outra (inclusive para o mesmo estado e `todo→done`) → `409 invalid_transition`. `to` ausente ou fora do conjunto → `400 validation`. Ao ir para `done`, `completedAt` recebe a hora atual (ISO); ao sair de `done`, volta a `null`. `200` com a tarefa.
- `DELETE /tasks/:id` — `204`. Depois disso `GET` devolve `404`.
- `GET /stats` — estatísticas só do usuário: `{ "total": n, "byStatus": { "todo": n, "doing": n, "done": n }, "byTag": { "<tag>": n }, "overdue": n }`. `overdue` = tarefas **não concluídas** com `dueDate` anterior ao dia de hoje. "Hoje" é o valor do cabeçalho `X-Today` (`YYYY-MM-DD`) se existir, senão a data UTC atual.

Rotas com método não suportado (por exemplo `PUT /tasks/t1`, `DELETE /tasks`) → `405`. Qualquer outra rota → `404`.
