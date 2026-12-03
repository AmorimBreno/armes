Estamos servindo dados velhos no catálogo. Fluxo que reproduz:

1. listByCategory("books") (fica no cache)
2. update(7, { category: "games" }) no produto 7, que estava em "books"
3. listByCategory("books") ainda mostra o produto 7, e listByCategory("games") não mostra ele

Também acontece com preço (a lista mostra o preço antigo depois de update) e com create/remove: a lista da categoria não reflete a mudança até o TTL expirar. getById parece ok.

O cache continua sendo necessário: chamadas repetidas sem escrita no meio não podem voltar a bater no db. Código em src/ (db.mjs, cache.mjs, service.mjs). Não precisa mexer em db.mjs.
