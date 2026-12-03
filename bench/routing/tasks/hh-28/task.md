Estamos montando um orquestrador de workflows (estilo saga) em `src/`. Boa parte da infraestrutura já existe: journal, reducer de estado, política de retry, registry, relógio e storage em memória. O que falta é o motor propriamente dito (`createEngine` em `src/engine.mjs`: `start`, `resume`, `status`) e o storage em arquivo (`createFileStorage` em `src/storage.mjs`).

A especificação completa está no `README.md`; leia com cuidado, principalmente "Garantias de retomada". Resumindo o que importa para o time: se o processo morrer em QUALQUER ponto (inclusive no meio de uma escrita no journal), um motor novo sobre o mesmo storage chamando `resume(runId)` tem que terminar a execução chegando ao mesmo resultado final de uma execução sem falhas, sem refazer passos já concluídos, sem repetir compensações já feitas e sem esperar de novo um backoff que já tinha passado.

Entregáveis:
- `createEngine({ storage, clock, registry })` com `start`, `resume`, `status`, conforme o README;
- `createFileStorage(dir)` com a mesma interface do storage em memória;
- testes novos em `test/` (os visíveis hoje só cobrem os módulos que já estão prontos).

Não altere os formatos dos registros do journal nem a semântica do `reduce` em `state.mjs`; se achar que há um erro neles, me avise na resposta em vez de mudar. Sem dependências externas, Node 22.
