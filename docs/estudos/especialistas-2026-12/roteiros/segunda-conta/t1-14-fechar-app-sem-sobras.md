# T1.14 fechar app sem sobras

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Sua tarefa é a T1.14 do plano (Fechar o app sem deixar processo), inteira. Arquivos só seus: desktop/src/main.cjs, desktop/src/core.cjs, desktop/src/core-watchdog.cjs, src/server/main.ts, test/encerramento.test.ts. Leia no plano 981-993. `close()` do servidor já espera o fechar() das conversas. captura.cjs é de outro agente (T1.10): ele aceita `portaDoNucleo: () => number | undefined` em `iniciar`; você só passa a função. Testes antigos a rodar: os que citam core.cjs ou core-watchdog (ache com grep em test/).

## Mensagens do coordenador, em ordem

12-24T23:31
O limite de uso que interrompeu você foi liberado: continue a T1.14 de onde parou. Seus arquivos estão na pasta (desktop/src/main.cjs, core.cjs, core-watchdog.cjs, src/server/main.ts, test/encerramento.test.ts). Confira o que está escrito, termine, rode o typecheck e os testes, confira que nenhum processo aberto por você ficou vivo, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T1.14 de onde parou. Seus arquivos estão na pasta (desktop/src/main.cjs, core.cjs, core-watchdog.cjs, src/server/main.ts, test/encerramento.test.ts). Confira o que está escrito, termine, rode o typecheck e os testes, confira que nenhum processo aberto por você ficou vivo, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

## Entrega do agente

T1.14 pronta. Typecheck limpo. `test/encerramento.test.ts` (11 testes) e `test/verificadores.test.ts` (o único antigo que cita core.cjs): 35 de 35. Nenhum processo meu ficou vivo.

**O que ficou pronto**
- `desktop/src/core-watchdog.cjs`: no fim do stdin, emite `armes:encerrar` uma vez e dá 4 s; sem ouvinte, sai na hora.
- `src/server/main.ts`: `armes:encerrar`, SIGINT e SIGTERM chamam `close()`, com prazo de 3 s.
- `desktop/src/core.cjs`: `killChild()` e `stop()` devolvem promessa (5 s, depois derruba). `restart()` espera o anterior sair. `matarJa()` é síncrono.
- `desktop/src/main.cjs`: `will-quit` espera o núcleo e a captura e chama `app.quit()` de novo. `portaDoNucleo` vai para `captura.iniciar`.

**Testes**
- Filho lento (1 s) sai sozinho, e `stop()` duas vezes espera a mesma saída.
- Filho travado cai aos 5 s.
- `restart()` só sobe depois da saída do anterior, na mesma porta.
- Fechar no meio de um reinício não deixa núcleo novo.
- `matarJa()` derruba até o filho que já estava fechando.
- Vigia em processo real, sem ouvinte e com ouvinte que não sai.
- `main.ts` real: fim do stdin, SIGTERM e SIGINT duplo fecham o banco; `close()` que nunca termina sai pelo prazo de 3 s.
- Quebrei quatro pontos de `main.ts` e `core.cjs` de propósito: quatro testes falharam. Restaurei os arquivos.

**Conferido no Electron, fora da tela:** o app fecha em 311 ms com o núcleo fora e o banco fechado. Com o núcleo travado, fecha em 5,4 s.

**Não conferi:** app empacotado, atualização pelo `updater.cjs`, fechar com conversa ou processo em segundo plano ativo, e o envio real de SIGINT/SIGTERM (o teste dispara o evento dentro do processo).

**Além do plano**
- Prazo geral de 9 s no `will-quit`, para o app não ficar preso sem janela.
- Fechar durante a subida ou um reinício não abre janela, não cria núcleo novo nem mostra "o núcleo parou".

**Para outros donos**
- **T1.5/T2.3:** se o app cai no Windows, o sistema derruba o núcleo junto, sem `close()` nem `process.on("exit")` (medido: o `-wal` fica no disco). Nesse caso só `encerrarOrfaos` limpa os processos das conversas.
- **T1.10:** na última vez que olhei, `captura.cjs` ainda não tinha mudança; até lá, `portaDoNucleo` é ignorada.
- **`docs/PONTE-DESKTOP.md`, linha 22:** ainda diz que o `will-quit` mata o núcleo.
- **Efeito novo, não tratado:** abrir o atalho enquanto o app fecha (normalmente uns 0,3 s, até 9 s no pior caso) não deve fazer nada, porque a trava de instância única ainda vale. Isso é leitura do código, não teste. Um `app.relaunch()` em `main.cjs` resolveria.

Sobraram roteiros e pastas de teste em `C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/T1.14`; podem ser apagados.
