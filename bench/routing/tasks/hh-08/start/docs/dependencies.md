# Dependências entre tarefas

Uma tarefa T "é bloqueada por" B quando B precisa estar `done` antes de T poder ser iniciada. `blocked_by` é um conjunto de ids; sempre aparece ordenado crescente.

## Representação

`GET /tasks/{id}` e todas as respostas que devolvem tarefa passam a incluir:

- `"blocked_by"`: lista de ids ordenada;
- `"blocked"`: `true` se algum bloqueador não está `done`, senão `false` (lista vazia => `false`).

## Rotas

Todas respondem `{"error": <nome>, ...}` nos erros. Tarefa inexistente (qualquer dos dois ids) => `404 {"error": "not_found"}`.

- `PUT /tasks/{id}/blockers/{other}`: adiciona `other` como bloqueador de `id`. Sucesso `200` com a tarefa `id`. Idempotente: se já existia devolve 200 igual, sem evento.
  - `id == other` => `422 {"error": "self_dependency"}`.
  - criaria ciclo (direto ou indireto) => `409 {"error": "cycle"}`.
  - se `id` está `doing` ou `done` e `other` não está `done` => `409 {"error": "blocked", "blockers": [other]}`.
  - A ordem de checagem é: não encontrado, autodependência, bloqueio de estado, ciclo.
- `DELETE /tasks/{id}/blockers/{other}`: remove o bloqueio. `200` com a tarefa. Se não existia o vínculo, também `200` sem evento (idempotente).
- `GET /ready`: tarefas com status `todo` cujos bloqueadores estão todos `done`, ordenadas por id. `200 {"tasks": [...]}`.
- `GET /plan`: todas as tarefas que não estão `done`, em ordem topológica (bloqueadores primeiro), considerando só arestas entre tarefas não concluídas. Desempate sempre pelo menor id disponível (Kahn com menor id primeiro). `200 {"tasks": [...]}`.

## Mudança de status (`PATCH /tasks/{id}`, campo `status`)

- para `doing` ou `done` com bloqueadores em aberto: `409 {"error": "blocked", "blockers": [ids em aberto, ordenados]}`; nada muda.
- tirar uma tarefa de `done` (voltando para `todo` ou `doing`) quando existe dependente dela com status `doing` ou `done`: `409 {"error": "dependents_started", "dependents": [ids desses dependentes, ordenados]}`; nada muda. Se os dependentes estão só em `todo`, pode reabrir.
- a validação de transição de status já existente continua valendo e é checada antes das regras novas.

## Remoção (`DELETE /tasks/{id}`)

- se outras tarefas dependem dela: `409 {"error": "has_dependents", "dependents": [ids ordenados]}`, a menos que a query tenha `cascade=unlink`: então remove o id de `blocked_by` de todos os dependentes e apaga a tarefa (`200 {"deleted": id}` como hoje).
- com `cascade=unlink`, para cada dependente (ordem crescente de id) emite `task.blockers_changed` e por último `task.deleted`.
- apagar uma tarefa que ela própria tem bloqueadores continua sempre permitido.

## Eventos (barramento `bus`)

- `task.blockers_changed` com payload `{"id": id, "blocked_by": [lista ordenada depois da mudança]}`, emitido apenas quando o conjunto realmente mudou (PUT/DELETE de blocker, e unlink em cascata).

## Export / import

- `GET /export` passa a produzir `{"version": 2, "tasks": [...]}`, cada tarefa com `blocked_by`. Versão 1 (sem `version` ou `version: 1`, tarefas sem `blocked_by`) continua aceita no import.
- `POST /import` cria tudo com ids novos (como hoje) e devolve o mapeamento `{"created": {id_antigo(str): id_novo}}`; os `blocked_by` são remapeados para os ids novos.
- O import é atômico: se alguma referência de `blocked_by` aponta para um id que não está no arquivo, ou se o arquivo contém um ciclo, ou autodependência, responde `422 {"error": "invalid_import"}` e NADA é criado e nenhum evento é emitido.
- O status das tarefas importadas é mantido como veio; as regras de bloqueio por estado (`blocked`) NÃO se aplicam ao import.
- Eventos do import: os `task.created` já existentes, e depois, só para tarefas importadas com `blocked_by` não vazio, um `task.blockers_changed` (em ordem de id novo).

## Relatórios

- `GET /reports/summary` ganha o campo `"blocked"`: quantidade de tarefas que não estão `done` e têm `blocked` verdadeiro. Os demais campos não mudam.
- `GET /reports/by-assignee` passa a usar a representação nova de tarefa.
