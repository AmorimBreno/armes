# Revisão de src/wallet.mjs

1. **Race condition (lost update) em deposit**: o saldo atual é lido em "current", depois há um await (audit) e só então se escreve current + amount. Dois depósitos concorrentes leem o mesmo saldo e um deles é perdido. O mesmo vale para withdraw: o teste de saldo acontece antes do await, então dois saques simultâneos podem passar. Corrigir fazendo a leitura-modificação-escrita sem await no meio (atualizar o saldo de forma síncrona e auditar depois) ou serializando por conta com uma fila/mutex.
2. **Vazamento de listeners em watchBalance**: bus.on é registrado e a função de unsubscribe retornada é um no-op, então nunca se chama removeListener. A memória cresce e os callbacks continuam sendo chamados. Retornar () => bus.off("change:" + id, cb).
3. **Off-by-one na paginação (historyPage)**: start = pageNum * size - 1 desloca um item: pula/repete o primeiro. Com páginas começando em 1, o correto é (pageNum - 1) * size.
