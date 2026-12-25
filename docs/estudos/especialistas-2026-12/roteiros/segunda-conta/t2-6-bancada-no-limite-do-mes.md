# T2.6 bancada no limite do mês

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Sua tarefa é a T2.6 do plano (Bancada que bate no limite do mês), inteira. Arquivos só seus: src/core/session.ts, src/projects/cartoes.ts, test/limite-bancada.test.ts, e em src/core/types.ts SÓ o acréscimo de "mes" em StopKind (outro agente mexe em ProviderProfile no mesmo arquivo agora: faça uma edição pontual com Edit, não reescreva). LimiteMensalError já existe em src/core/conta-mes.ts; quem a lança de dentro do Llm é a T1.2, em andamento por outro agente, então nos testes faça um Llm ou motorista falso que a lance. Testes antigos a rodar: test/session.test.ts, test/criticos-revisao.test.ts, test/altos-revisao.test.ts e os que citam StopKind ou motivoParadaLegivel.

## Mensagens do coordenador, em ordem

12-24T23:31
O limite de uso que interrompeu você foi liberado: continue a T2.6 de onde parou. Seus arquivos estão na pasta (src/core/session.ts, src/core/types.ts, src/projects/cartoes.ts, test/limite-bancada.test.ts). Confira o que está escrito, termine, rode o typecheck, os seus testes e os antigos que cobrem a sessão, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T2.6 de onde parou. Seus arquivos estão na pasta (src/core/session.ts, src/core/types.ts, src/projects/cartoes.ts, test/limite-bancada.test.ts). Confira o que está escrito, termine, rode o typecheck, os seus testes e os antigos que cobrem a sessão, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

## Entrega do agente

T2.6: a parada pelo limite do mês está pronta. Falta uma entrega que depende de `manager.ts`: Continuar sem saldo ainda fecha o cartão. `npm run typecheck` passa, os 15 testes novos passam e 135 antigos de 12 arquivos também (session, criticos-revisao, altos-revisao, cascade-step, metricas-onda1, nucleo-tools, nucleo-loop, graph-session, portoes-onda1, onda0-portas, niveis, falhas).

**Pronto**
- `src/core/types.ts`: `StopKind` ganhou `"mes"`.
- `src/core/session.ts`: `LimiteMensalError` em nó de texto, cascata (executor e juiz), criação do motorista, laço ou resumo termina em `stopped` com `stopKind: "mes"`. No chat do chefe vira mensagem legível. Se houve gravação e há `gates`, eles rodam uma vez, sem os de custo `expensive` (os que chamam modelo). O resultado entra no motivo e em `verificacao`.
- `src/projects/cartoes.ts`: `motivoParadaLegivel("mes")` usa o motivo da sessão. Não retoma sozinho.

**Testes (`test/limite-bancada.test.ts`)**
- Bancada: limite no 2º turno após gravar (`npm test` roda uma vez, cartão com o texto, nenhum turno a mais); sem gravação, nenhum comando; Continuar com saldo segue.
- Chat do chefe com mensagem legível.
- Sessão: nó de texto, cascata, resumo e motorista.
- Conferência: sem o verificador caro; comando que falha; portão que reprova ou quebra; Parar no meio vale como Parar.
- `Llm` e `LimiteMensal` de verdade, em demo; `usd` como antes; frases do cartão.

**Precisa mudar em arquivo de outro dono**
1. `src/projects/manager.ts`, `decidirCartaoPosExecucao` (linha 4581): Continuar marca o cartão como respondido antes de `startBench` conferir o saldo. Reproduzi com o teto do projeto: `decide` aceita, o cartão fecha e só aparece "Não consegui seguir para o próximo passo". Falta chamar `checkCap` antes de gravar `picked`, em Continuar e também em Pedir correção. `checkCap` ainda não olha o mês. O teste do 409 com o cartão aberto não foi escrito e fica com quem mudar isso.
2. `projeto` em `LlmCall` e `AgentDriverSpec`: a `Session` não preenche e o plano não diz quem o faz. Sem isso, gasto de bancada entra em `gastos_mes` sem projeto, e o aviso de 80% não sabe em qual projeto aparecer.

**Desvio do plano:** o cartão não mostra "(US$ 30)". A T1.2 tirou valores da mensagem de propósito ("US$ 500" seria lido como erro 500 e o laço repetiria a chamada). Hoje sai "O limite do mês acabou. Nada novo começa até 1 de janeiro, ou até você aumentar o limite. O que foi gravado continua na pasta; `npm test` passou." Para mostrar o valor, a sessão precisaria recebê-lo por outro campo.

**Não conferi:** a tela; os outros testes que criam `Session` (fluxo-chefe, fuzz-fluxo, nucleo-sessions, fiacao, projetos-recursos, continuidade-onda1, esquema-produto-onda1, onda3-verificacao-chefe).

**Limites conhecidos:** gravação feita só por `bash`, ou antes de o app fechar e retomar, não conta como gravação. Nesses casos a conferência não roda e o motivo não cita os arquivos.

