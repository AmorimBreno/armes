# m6-helpdesk-refactor: divisão ideal (controle "feito à mão" para o orquestrador)

Não vai para o workspace. Tipo: **refatoração com testes imutáveis**. O código atual (~540 linhas, 8 arquivos) passa em todos os testes de comportamento e falha nos 11 testes estruturais. A referência (~620 linhas, 18 arquivos) usa injeção de dependências: `createApp` cria banco, repositórios, notificador e handlers por fábrica (`createXxxRepo(db)`, `createNotifier({ outbox, clock })`, `createXxxHandlers({ ...deps })`).

A refatoração tem uma fase de fundação sequencial (as interfaces que todos usam) e depois ramos paralelos por handler.

| fase | subtarefa | arquivos donos | depende de | contrato |
|---|---|---|---|---|
| 0 | Fundação | `errors.js`, `util/format.js`, `db.js` (`createDb`, `nextId(db, prefixo)`) | nada | `AppError(code, msg)` + atalhos; `formatDate`, `slugify`, `truncate` com o comportamento de `legacy.js` |
| 0 | Domínio | `domain/validation.js`, `domain/sla.js`, `domain/permissions.js` | fundação | funções puras extraídas das cópias nos handlers |
| 0 | Repositórios e notificador | `repo/*.js`, `notify.js` | fundação | `insert/get/update/list` devolvendo cópias; um método do notificador por evento, com os textos exatos de hoje |
| 1 | Usuários | `handlers/users.js` | fase 0 | mesmas validações e ordem de erros |
| 1 | Chamados | `handlers/tickets.js` (≤ 160 linhas) | fase 0 | `OPEN_STATUSES`; criar, atribuir, status, encerrar, etiquetas, avaliação, escalonamento, get/list com SLA calculado |
| 1 | Comentários | `handlers/comments.js` | fase 0 | regras de acesso, nota interna, notificação ao solicitante/responsável |
| 1 | Relatórios | `handlers/reports.js` | fase 0 | `sla`, `backlog`, `csat` usando `domain/sla.js` |
| 2 | Respostas prontas | `handlers/macros.js` | chamados e comentários | `apply` compõe `comments.add` e `tickets.changeStatus` em vez de duplicar regras |
| 2 | Composição | `index.js`, remover `legacy.js` | tudo | API pública idêntica; apps isolados |

## Armadilhas (onde a refatoração costuma mudar comportamento)

- Ordem das checagens: na aplicação de resposta pronta, o erro de papel (`FORBIDDEN`) vem antes de `NOT_FOUND` da macro e do chamado; o chamado encerrado (`CONFLICT`) vem depois.
- `macros.apply` só muda o status (e `updatedAt`) se a macro tiver `setStatus` e ele for diferente de `null`.
- `escalateOverdue(ator, agora)` usa `agora` para decidir o estouro e para `updatedAt`, mas a notificação leva o horário do relógio (`clock()`).
- Notificação com destinatário nulo (chamado sem responsável) é descartada sem consumir id `n`.
- `addTag` de etiqueta já existente não muda `updatedAt`; as etiquetas ficam ordenadas.
- `users.update` ignora campos desconhecidos e converte `active` para booleano.

## Testes ocultos

26 testes: 15 de comportamento (passam no código atual) e 11 estruturais (falham no código atual).
