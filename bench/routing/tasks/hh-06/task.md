Nosso pool de tarefas (`src/pool.mjs`) está dando dor de cabeça em produção. Três sintomas que o time de plantão relatou:

1. Depois de um pico em que muitos clientes cancelaram requisições (via `AbortSignal`) enquanto ainda estavam na fila, o pool "emperra": `pool.run()` de chamadas novas nunca resolve e `pool.stats().active` fica abaixo do limite, ou seja, tem vaga livre mas ninguém é atendido. Reiniciar resolve.
2. Cancelar uma chamada que usa `key` (deduplicação de execuções simultâneas) às vezes derruba as outras chamadas que estavam compartilhando a mesma execução, e depois de todo mundo cancelar, uma chamada nova com a mesma `key` herda um erro de cancelamento que não é dela.
3. Chamadas canceladas durante o backoff do retry continuam segurando a vaga e, às vezes, ainda executam mais uma tentativa depois do cancelamento.

O comportamento esperado está descrito no README.md. Os testes atuais passam, mas claramente não cobrem isso. Corrija na causa, sem mudar a API pública (`createPool`, `run`, `stats`) nem o formato das opções. Não precisa reescrever tudo, e não mexa nos testes existentes que passam; adicione testes para o que você corrigir.
