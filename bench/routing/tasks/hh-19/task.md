O módulo `src/` (utilitários de fluxo + cache + sincronização) ainda está todo em callbacks no estilo Node (`cb(err, value)`), e a gente está migrando o serviço para async/await. Quero que você converta **tudo** em `src/` para Promises/async-await:

- cada função que hoje recebe um callback final passa a devolver uma Promise (e o callback some do contrato; sem API dupla);
- as funções que o chamador passa (`iteratee`, `task`, `load`, `fetch`, `save`) deixam de receber callback e passam a devolver valor ou Promise (podem ser `async`);
- `sleep(ms, cb)` vira `sleep(ms)` -> Promise; a opção `sleep` do `retry` e do `syncRecords` segue a mesma troca;
- os exports e nomes continuam os mesmos (`src/index.mjs`).

O ponto principal: **o comportamento tem que ficar idêntico ao de hoje**: limite de concorrência, ordem de início e de resultados, o que acontece depois do primeiro erro, o que é e o que não é cacheado, quais erros ganham campos extras, o que é engolido. Não existe documentação desses detalhes; o código atual é a especificação, então leia com atenção antes de reescrever. Um `Promise.all(items.map(...))` ou um `for await` ingênuo não serve.

Atualize os testes em `test/` para a nova API (mantendo a cobertura que já existe) e acrescente testes para o que você achar que ficou sem cobertura. Sem dependências.
