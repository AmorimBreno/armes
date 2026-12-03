Quero dependências entre tarefas no nosso tracker (`tracker/`). Cada tarefa passa a poder ser bloqueada por outras (`blocked_by`), e isso tem que valer em todas as camadas: repositório, serviço, validação, serialização, eventos, API HTTP-like (`Api.handle`), export/import e relatórios.

O que preciso, em resumo:

- adicionar/remover bloqueios por rotas novas, sem permitir autodependência nem ciclos;
- não deixar iniciar (`doing`) nem concluir (`done`) uma tarefa que tem bloqueio em aberto, nem apagar uma tarefa da qual outras dependem (a menos que o chamador peça explicitamente para desvincular);
- a representação JSON da tarefa mostra o bloqueio;
- eventos no barramento para os bloqueios que mudam de verdade;
- export/import carregando as dependências (o import já renumera os ids; o formato antigo continua sendo aceito);
- duas consultas novas: o que está "pronto" para pegar e um plano de execução ordenado.

Os detalhes de cada rota, códigos de status, nomes de erro e ordem de eventos estão em `docs/dependencies.md`. Leia com atenção, as regras de borda estão lá (idempotência, atomicidade do import, reabrir tarefa, etc.). Mantenha o comportamento atual de tudo que não é citado. Rode `python -m unittest` e adicione testes seus; não use dependências externas (Python 3.13, stdlib).
