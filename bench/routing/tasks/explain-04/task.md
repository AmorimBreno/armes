Um colega jura que `process.nextTick` sempre roda antes de qualquer callback de Promise ("nextTick tem prioridade sobre microtasks, é de cartilha"). Mas ao rodar `node ordem.mjs` a linha `tick` aparece só perto do final, depois de `f-done`. Isso é um bug do Node ou eu estou entendendo errado?

Escreve no `answer.md`: (1) a ordem exata das 10 linhas impressas, (2) o porquê de cada posição relativa (em particular `f:2` vs `qm` vs `p2` vs `f-done`), e (3) por que o `tick` fica onde fica, e o que mudaria se o arquivo fosse `ordem.cjs` em vez de `.mjs`.
