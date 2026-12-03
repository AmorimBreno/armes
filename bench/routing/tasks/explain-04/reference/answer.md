Ordem impressa em `node ordem.mjs`:

```
inicio
f:1
fim
p1
f:2
qm
p2
f-done
tick
timeout
```

Por quê:

- `inicio`, `f:1`, `fim` são síncronos. `f()` roda até o primeiro `await`, por isso `f:1` sai antes de `fim`.
- Agendamentos na fila de microtasks, nesta ordem: `then(p1)` (promise já resolvida), a continuação do `await null` em `f` (`f:2`), e `queueMicrotask(qm)`. Por isso `p1`, `f:2`, `qm`.
- `p2` só é enfileirado quando `p1` termina; `f-done` só quando `f()` resolve (depois de `f:2`). Ambos entram atrás de `qm`, daí `p2`, `f-done`.
- `timeout` é uma macrotask (fase de timers): só depois de esvaziar a fila de microtasks.
- `tick`: não é bug. Em um módulo ES (`.mjs`) o próprio código do módulo é avaliado dentro de um job assíncrono (promise job), ou seja, já estamos dentro do processamento de microtasks. A fila do `process.nextTick` só é processada quando a pilha JS esvazia e, aqui, o runtime drena primeiro toda a fila de microtasks (incluindo as que elas mesmas enfileiram) antes de voltar à fila de nextTick. Logo `tick` sai depois de `f-done`, mas antes do `timeout`.
- Em `ordem.cjs` (CommonJS) o script roda de forma síncrona fora de um job de promise: ao terminar, o Node processa a fila do nextTick primeiro, então `tick` sai logo depois de `fim`, antes de `p1`. Ordem em CJS: inicio, f:1, fim, tick, p1, f:2, qm, p2, f-done, timeout.
