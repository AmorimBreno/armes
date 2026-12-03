# Revisão de src/runner.mjs

Os três sintomas vêm de quatro defeitos.

1. **TOCTOU em acquire (sintoma a)**: existsSync seguido de writeFileSync não é atômico; dois workers podem passar na checagem antes de qualquer um escrever. Criar o lock com uma operação atômica: writeFileSync(LOCK, pid, { flag: "wx" }) (O_EXCL) e tratar EEXIST como "lock ocupado".
2. **finally libera o lock mesmo quando acquire falhou (sintoma b)**: se acquire() retorna false, o throw cai no finally e release() apaga o lock do outro worker, que é o dono. O acquire deve ficar fora do try, ou usar uma flag "adquirido"; release só se este processo for o dono (comparar o pid gravado no arquivo).
3. **forEach(async ...) não é aguardado (sintoma c)**: runBatch retorna o summary logo, antes de os jobs terminarem, e o finally já libera o lock enquanto jobs rodam; formatSummary lê done/failed ainda vazios e reporta "ok". Usar await Promise.allSettled(jobs.map(...)) (ou um for...of com await) antes de retornar e só depois liberar o lock.
4. **Timer de withTimeout nunca é limpo (sintoma c, processo não encerra)**: o setTimeout continua pendente depois que a promise resolve, mantendo o event loop vivo até o timeout e rejeitando uma promise já resolvida. Guardar o id e chamar clearTimeout no then/finally (ou usar AbortSignal.timeout).
