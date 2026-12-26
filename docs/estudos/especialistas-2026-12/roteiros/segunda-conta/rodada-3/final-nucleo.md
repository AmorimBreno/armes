# Consertos da revisão final: núcleo do chat

Leia antes: `base.md` (mesma pasta) e docs/estudos/especialistas-2026-12/roteiros/regras-codigo.md. Relatos inteiros, com prova e como reproduzir:
docs/estudos/especialistas-2026-12/roteiros/segunda-conta/rodada-3/{revisao-tela.md,revisao-seguranca.md}. As capturas citadas abrem com Read.

Quem usa o app não programa e quer um chat simples. Cada conserto tem que deixar a tela dizendo menos e melhor, não mais.

Seus arquivos: src/conversa/** (menos ferramentas/tela.ts, ferramentas/descricoes.ts e tipos.ts no trecho de captura, que outro agente termina agora),
src/projects/conversa-projeto.ts, src/tecnicas/limite-mensal.ts e os testes deles. Outro agente mexe na tela (design/catalogo/components/app/**) ao
mesmo tempo: o que você mudar no que vai para ela (campo novo, texto que ela lê) diga a ele por SendMessage (o id dele vem no pedido) e no relatório.

## Da revisão da tela (números de lá)

1 (grave). Com pergunta aberta, o que a pessoa escreve na caixa é a resposta dela: responde o cartão e continua o trabalho dele. Com o plano aberto,
  é "Pedir mudança" com aquele texto. Um aviso curto diz como foi entendido, para ela corrigir se era outra coisa. Com cartão de permissão, de limite ou
  de lista, continua sendo pedido novo. Imagem anexada junto não pode se perder. Vale também depois de reabrir o app. A mensagem aparece no chat como a
  pessoa escreveu, e não duas vezes.
2. O saldo que não cobre mais um passo é "limite do mês atingido" para a tela e para as frases: o mesmo sinal que hoje só vem com gasto >= limite.
  Um "Continuar" recusado não deixa mais uma mensagem igual a cada clique. A frase diz de qual pedido é.
3. "Não concluído" por defeito grave em aberto ganha saída: "Consertar" (volta ao Chefe com o defeito) e "Entregar como está". O defeito aparece uma vez.
4. Achado consertado aparece no recibo em uma linha: o que era, e que foi consertado e relido.
5. O trabalho que espera resposta também vai para a tela (conversa.ts:270 e :298): hoje o motivo das falhas da lista some quando o app pergunta.
6. Painel Agentes: o estado é o do recibo, e o título é o pedido da pessoa, não o texto interno. Nome de ferramenta interna não aparece.
7. Quem a pessoa marcou no plano e o Chefe não indicou: o motivo é "você pediu", ele entra na parte que faz sentido (revisor lê o marco; construtor
  ajuda), e se mesmo assim não for chamado o recibo diz.
8. Recusar o plano responde "Plano recusado. Nada foi gravado." quando nada foi.
9. O cartão de limite manda, com cada escolha, uma linha do que ela faz e, quando se sabe, o custo de seguir. A tela mostra. "Entregar como está" não
  repete o recibo inteiro.
10. "Concluído" só quando o pedido foi feito: permissão negada que impediu o trabalho e item da lista que falhou saem como "Concluído em parte", com o
  que faltou. "Nada foi conferido" diz por quê (o projeto não tem testes; só foi leitura).
13. O menu do Máximo só diz "dois revisores" com o segundo ligado.
18. O contrato que nasce do plano leva o número da versão do plano, ou nenhum.
19. "Resta no mês" igual ao gasto mostrado durante o trabalho. `propor_plano` que o app pediu para completar não sai como falha.
20 e 21. Parar é dito uma vez; "dá para desfazer pelo painel Git" só se algo foi gravado; singular e plural certos; "Não sei se já falhava antes" só
  quando o antes não rodou. "1 falharam" em ultracode.ts.

## Da revisão de segurança

5. Arquivo gravado que o diff não vê (está no .gitignore): os testes rodam mesmo assim, e o recibo lista o arquivo como não revisado.
6. Ao registrar o contrato no Extra, conferir o diff da foto, como o Máximo faz com o plano: o que já mudou sem combinar volta ao Chefe e aparece.
7. Especialista que mudou arquivo fora das áreas dele pelo bash: o Chefe lê "mudou também, fora das áreas dele: ..." quando ele era o único gravando.

(1, 2, 3 e 8 daquele relato já foram consertados; a 4 está com quem mexe em tela.ts.)

## Da revisão do núcleo (R1)

Todos os nove achados de rodada-3/revisao-nucleo.md, com os roteiros de prova em
C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/R1/ (a, b, c, d falham com os defeitos; e, f só imprimem). Os consertos sugeridos lá
não foram testados: confira a causa antes. Transforme em teste do projeto o que provar cada um, pelo caminho real (o botão, a resposta), sem gravar
estado à mão.

Ordem: R1-1 e R1-2 (graves), 1 da tela (grave), R1-3 a R1-6, 2, 3, 5 da segurança, 10, 7, 4, 5, 6, o resto. Teste que falha antes de cada conserto que muda comportamento. Não aumente o texto do prompt
do Chefe sem precisar. Grave cedo; não faça commit. Teste que contradiz item desta lista pode mudar, dizendo qual e por quê.
Entregue: o que mudou por item, testes, o que não fez e por quê, arquivos.
