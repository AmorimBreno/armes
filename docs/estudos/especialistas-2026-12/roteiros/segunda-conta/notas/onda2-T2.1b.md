Notas para a T2.1b
- `testesDeAntes` não existe em MsgCtx: grave em `ctx.trabalho.ctx.testesDeAntes`; `paraSalvar` preserva.
- `montarRecibo(EntradaDoRecibo)` (recibo.ts): preencha `trabalho.estado`, `limite` e contadores antes. `testes: []` = projeto sem comando;
  ausente = não rodaram. `tela.vista` só vale com captura feita depois da última escrita. `textoDoRecibo` devolve "" quando foi só uma
  pergunta respondida. `compararTestes().semSaber` = falha sem resultado de antes: decida aqui o que fazer, pela seção 5.1.
- test/conversa-falhas.test.ts espera frases antigas ("Testes falhando: `exit 1`", "Não concluído. Portão de segurança"): sem `trabalhos`, a
  lista `emAberto` de hoje continua; com `trabalhos`, vale o recibo. Mude essas frases do teste só se a seção 5.11 permitir.
