# Quem faz o quê em final-nucleo.md (dois agentes ao mesmo tempo)

**N1**, dono de conversa.ts, condutor.ts, cartoes.ts, revisao.ts, conferencia.ts, contrato.ts, historico.ts e src/projects/conversa-projeto.ts:
- revisão do núcleo: 1, 2, 3, 4, 5, 8, 9;
- revisão da tela: 1, 3, 5, 7, 8, 18, e a parte de conversa.ts do 6;
- segurança: 5, 6.

**N2**, dono de trabalho.ts, delegacao.ts, niveis.ts, ultracode.ts, eventos.ts, registro.ts e src/tecnicas/limite-mensal.ts:
- revisão do núcleo: 6, 7;
- revisão da tela: 2, 4, 9, 10, 13, 19, 20, 21, e o resto do 6;
- segurança: 7.

recibo.ts é dos dois: N1 mexe primeiro em `itensDaMudanca`, `itensDaRevisao` e no que diz "revisado" ou "nenhum arquivo mudou", e avisa o N2 quando terminar.
O N2 deixa o 4, o 10, o 20 e o 21 para depois desse aviso. Fora disso, ninguém edita arquivo do outro: pede por SendMessage, dizendo a função e o que precisa.
Sempre releia o trecho antes de editar. Edite por troca de texto exata, nunca regravando o arquivo inteiro.
