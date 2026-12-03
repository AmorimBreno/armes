A listagem `GET /items` (função `list` em `src/api.mjs`) hoje só pagina por `offset`, ordena por um único campo e filtra só por `status` e `q`. Os clientes mobile reclamam que ao rolar a lista itens aparecem repetidos ou somem quando alguém cadastra/apaga coisas no meio. Preciso de:

- paginação por **cursor** (keyset, não offset disfarçado),
- ordenação **estável** por vários campos,
- filtros **combináveis**.

A especificação completa do contrato está na seção "Listagem" do README, leia com atenção porque tem várias regras de borda (nulos, empates, cursor de outra consulta, etc.). `offset` continua funcionando como hoje para os clientes antigos.

Critérios de aceitação:

- tudo que está na seção "Listagem" do README implementado, com os mesmos formatos de resposta e de erro;
- percorrer todas as páginas por cursor devolve cada item que casa com os filtros exatamente uma vez, na ordem total definida, mesmo com `insert`/`remove`/`update` acontecendo entre as páginas;
- testes em `test/` passando, com testes novos para o que você implementar;
- sem dependências externas.
