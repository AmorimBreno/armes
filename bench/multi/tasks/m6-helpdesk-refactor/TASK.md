# Helpdesk: refatorar sem mudar o comportamento

Este diretório tem o núcleo de um sistema de chamados (helpdesk) em ESM, Node 22, sem dependências. Ele **funciona**, mas foi escrito às pressas:

- `src/db.js` exporta um banco **global** (`db`, `resetDb`) e `src/legacy.js` guarda um **relógio global** (`setClock`/`now`). Por isso, dois apps criados com `createApp` compartilham dados e relógio.
- Cada handler em `src/handlers/` lê e grava as tabelas do banco direto, repete a regex de e-mail, a tabela de SLA (`urgent: 4, ...`), as checagens de permissão e o enfileiramento de notificações (`db.outbox.push`), e tem cópias de funções auxiliares (`calcSla`, `decorate`, `queueOrder`, `checkEmail`...).

Sua tarefa é **refatorar** `src/` para a arquitetura descrita abaixo **sem mudar nenhum comportamento observável** da API pública. Há testes ocultos de comportamento (todos passam no código atual e precisam continuar passando) e testes ocultos que verificam a estrutura.

Regras:
- Não edite `test/visible.test.js`; você pode criar outros testes.
- Sem dependências externas (só `node:*` e imports relativos).
- Rode `node --test test/`.

## API pública (não pode mudar)

`src/index.js` exporta `createApp({ clock })`, `AppError` (com `.code` em `VALIDATION`, `NOT_FOUND`, `FORBIDDEN`, `CONFLICT`), `formatDate(ms)` e `slugify(texto)`. O app tem:

- `users.create(data)`, `users.update(id, patch)`, `users.get(id)`, `users.list(filtro)`
- `tickets.create`, `assign`, `changeStatus`, `close`, `addTag`, `removeTag`, `rate`, `escalateOverdue`, `get`, `list`
- `comments.add(ticketId, authorId, text, { internal })`, `comments.list(ticketId, viewerId)`
- `macros.create(data, actorId)`, `macros.list()`, `macros.apply(ticketId, macroId, actorId)`
- `reports.sla(at?)`, `reports.backlog()`, `reports.csat()`
- `outbox()` (cópia das notificações enfileiradas)

Mensagens, ids (`u1`, `t1`, `c1`, `n1`, `m1`), ordem das notificações, formatos de retorno, códigos de erro e cópias defensivas devem ficar idênticos. Leia o código atual com atenção: os detalhes (o que é aparado, quando `updatedAt` muda, qual erro vem primeiro) fazem parte do comportamento.

## Arquitetura exigida (verificada por testes)

1. **`src/legacy.js` deixa de existir.** `src/util/format.js` exporta `formatDate`, `slugify` e `truncate(texto, max)` (corta em `max - 1` caracteres e acrescenta `…`; ex.: `truncate('abcdef', 4) === 'abc…'`). O `formatDate` exportado por `index.js` é o mesmo objeto de `util/format.js`.
2. **`src/errors.js`** define `AppError`; o `AppError` exportado por `index.js` é o mesmo.
3. **Sem estado global.** `src/db.js` exporta `createDb()` e **não** exporta `db` nem `resetDb`. Cada `createApp` tem seu próprio banco, sua própria sequência de ids e seu próprio relógio.
4. **Repositórios.** Existem `src/repo/users.js`, `repo/tickets.js`, `repo/comments.js`, `repo/outbox.js` e `repo/macros.js`. Só `repo/` e `index.js` importam `db.js`, e só `repo/` (e o próprio `db.js`) escreve `db.users`, `db.tickets`, `db.comments`, `db.outbox`, `db.macros` ou `db.seq`.
5. **Domínio puro em `src/domain/`:**
   - `domain/sla.js` exporta `SLA_HOURS` (`{ urgent: 4, high: 8, normal: 24, low: 72 }`), `slaDeadline(ticket)` e `isBreached(ticket, agora)` (encerrado: estourou se `closedAt` passou do prazo; aberto: se `agora` passou). Nenhum outro arquivo contém `urgent:`.
   - `domain/validation.js` exporta `validateEmail(email)` (apara, põe em minúsculas, devolve o e-mail ou lança `AppError` `VALIDATION`) e é o **único** arquivo que contém o texto da regex de e-mail (`[^\s@]+@`).
   - `domain/permissions.js` existe e concentra as regras de papel.
   - Arquivos de `domain/` só importam de `domain/`, `errors.js` e `util/`.
6. **Notificações só por `src/notify.js`**, que exporta `createNotifier`. Nenhum arquivo de `handlers/` contém a palavra `outbox`.
7. **Camadas:** `repo/`, `notify.js` e `db.js` não importam `handlers/` nem `index.js`; handlers não importam `index.js`.
8. **Nomes antigos eliminados:** nenhum arquivo contém `calcSla`, `checkEmail`, `fmtDate`, `decorate`, `setClock` ou `queueOrder`. Cada arquivo de `handlers/` tem no máximo 160 linhas.
9. **Nada morto:** todo arquivo `.js` de `src/` é alcançável por imports a partir de `src/index.js`.
