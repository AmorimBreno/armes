# T1.13 e T3.2 sinais, recibo, contrato

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Suas tarefas são a T1.13 (Sinais do diff e recibo) e, depois, a T3.2 (Contrato) do plano, inteiras. Arquivos só seus: src/conversa/sinais.ts, src/conversa/recibo.ts, test/sinais-recibo.test.ts, src/conversa/contrato.ts, test/contrato.test.ts. Leia no plano 1093-1136 (o caminho de um trabalho), 1187-1196 (terminar mais simples) e 1244-1276 (Alto e Extra). A T2.1b (linha 1672) e a T4.1 (linha 1902) vão usar tudo: leia para acertar a forma. montarRecibo é função pura: recebe o TrabalhoSalvo, os agentes medidos, o resultado das conferências (portão, testes antes e depois, revisões, contrato) e devolve Recibo; escolha um tipo de entrada claro e exporte-o. O texto do recibo é lido por quem não programa: frase curta, sem jargão, dizendo o que não foi conferido e por quê.

## Mensagens do coordenador, em ordem

12-24T23:31
O limite de uso que interrompeu você foi liberado: continue a T1.13 e a T3.2 de onde parou. É uma das tarefas que mais seguram as outras. Já está na pasta src/conversa/sinais.ts; faltam recibo.ts, contrato.ts e os testes. Faça primeiro a T1.13 inteira, depois a T3.2. Rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T1.13 e a T3.2 de onde parou. É uma das tarefas que mais seguram as outras. Já está na pasta src/conversa/sinais.ts; faltam recibo.ts, contrato.ts e os testes. Faça primeiro a T1.13 inteira, depois a T3.2. Rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---

12-25T04:32
O limite de uso renovou: feche a T1.13 e a T3.2, com prioridade máxima. test/sinais-recibo.test.ts (32 casos) e test/contrato.test.ts (22) passam e o typecheck está limpo. Você ia aplicar umas edições com node: confira se entraram. Compare com a lista de entrega e de testes das duas no plano, complete só o que faltar e entregue o relatório final curto.

---


O limite de uso renovou: feche a T1.13 e a T3.2, com prioridade máxima. test/sinais-recibo.test.ts (32 casos) e test/contrato.test.ts (22) passam e o typecheck está limpo. Você ia aplicar umas edições com node: confira se entraram. Compare com a lista de entrega e de testes das duas no plano, complete só o que faltar e entregue o relatório final curto.

## Entrega do agente

T1.13 e T3.2 estão prontas, sem commit e ainda sem ligação ao chat. As edições com node entraram, e nada da lista de entrega e de testes do plano ficou faltando.
Agora: typecheck limpo e 54 testes passam (32 + 22). Também estraguei 11 regras de propósito, numa cópia no scratchpad, e os testes pegaram as 11.

**Arquivos** (em C:/Users/breno/Projects/armes): src/conversa/sinais.ts, src/conversa/recibo.ts, src/conversa/contrato.ts, test/sinais-recibo.test.ts, test/contrato.test.ts

**Como usar (T2.1b e T4.1)**
- `montarRecibo(EntradaDoRecibo)`: preencha `trabalho.estado`, `limite` e contadores antes. `testes: []` = projeto sem comando; ausente = não rodaram. Os testes de antes vêm de `trabalho.ctx.testesDeAntes`. `tela.vista` só vale com captura feita depois da última escrita.
- `textoDoRecibo` devolve "" quando foi só uma pergunta respondida.
- `compararTestes().semSaber` = falha sem resultado de antes; quem chama decide o que fazer.
- `aplicarUsoReal`: chame de novo se alguém escrever depois. `lerContrato(..., { aPedido: true })` quando a mudança vem do Mudar do usuário.

**O que os testes cobrem**
- Sinais: diff real do git, só texto/estilo, tela, áreas sensíveis e alarmes falsos, assinatura da falha, antes/depois.
- Recibo: segredo nunca sai concluído; falha nova, antiga ou sem comparação; revisão ausente, pela metade ou com achado aberto; tela, limites, parado.
- Contrato: 2 e 11 itens, prova ausente ou que nunca falha, versões, item que falhou e foi retirado, provas por comando, uso real sem captura.

**Não conferi:** o recibo na tela real, as suítes antigas, `npm test` e a ligação em conversa.ts.

**Desvios do plano**
- Item que falhou continua no contrato, porque tipos.ts não tem campo para retirados; só sai com `aPedido`.
- Comando que estoura o tempo ou não existe vira "não conferido". Prova que já falhava antes não volta ao Chefe.
- Achado importante sem resposta também impede "concluído".

**Para outros donos**
- condutor.ts:117 chama `lerContrato` sem o contrato anterior. Pela leitura, um plano refeito recomeça na versão 1 e pode perder um item que falhou; não rodei esse caso.
- test/conversa-falhas.test.ts exige frases antigas ("Testes falhando: `exit 1`", "Não concluído. Portão de segurança") que o recibo não usa. A T2.1b mantém `emAberto` sem `trabalhos` ou muda esses textos.
- `gravesAbertos` (T3.1) repete `gravesEmAberto` do recibo.ts; a T4.1 deveria unificar.
- Plano, linha ~2104 (citar escrita em arquivo ignorado pelo git): não dá, `FeitoPeloAgente` não lista os arquivos escritos.

**Limites:** preço em página não conta como "dinheiro"; diff muito grande custa cerca de 1 s por MB.
