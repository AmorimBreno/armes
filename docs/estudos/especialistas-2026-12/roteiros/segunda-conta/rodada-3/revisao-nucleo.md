# R1: núcleo do chat com tudo junto

São 2 defeitos graves, 4 importantes e 3 menores. Todos têm prova por roteiro, com modelos de mentira. Não consertei nada, e os consertos sugeridos não foram testados.

As linhas são da cópia de trabalho de agora, que já tem mudanças de outros sem commit. Se não baterem, valha-se do nome da função. `src/conversa` estava sem mudanças quando comecei os testes; não sei em que momento passou a mudar.

**Como rodar:** em `C:/Users/breno/Projects/armes`, `npx tsx --test --test-concurrency=1 <arquivo>`. Os arquivos estão em `C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/R1/`. Só `a`, `b`, `c` e `d.test.ts` têm asserções que falham com os defeitos. `e` e `f.test.ts` só imprimem o resultado: leia a saída, porque "passou" ali não quer dizer que está certo.

## Graves

### 1. "Continuar no Máximo" manda o Chefe apagar o que o Extra construiu
- **Onde:** `src/conversa/conversa.ts:904` (`abrir`, `const subiu`), com `:2120` (`encerrar`), `:1068` (`laco`) e `levarPlano` (`:1837`).
- **O que acontece:** a pessoa clica em "Continuar no Máximo" no cartão de limite do Extra. O Chefe propõe o plano e o cartão não abre. Ele lê: "Desfaça antes de mandar de novo. Criados, apague um por vez com `rm`: quebrado.txt, src/velho.mjs". O texto também manda perguntar à pessoa, caso não tenha sido ele quem mudou. O trabalho termina `nao_concluido`, sem plano.
- **Causa:** `encerrar` deixa `etapa = "entregar"`, e `subiu` exige `"fazer"`. No caminho real, a foto "antes do plano" nunca é tirada.
- **Por que escapou:** o teste "subiu do Extra…" em `test/niveis-maximo.test.ts` grava `etapa: "fazer"` à mão.
- **Reproduzir:** `a.test.ts`, caso `correcoes`. O caso `turnos` falha por outro motivo: ali o cartão não oferece subir, o que está certo.
- **Conserto:** em `agir`, no `subir-nivel`, voltar `t.etapa` para `"fazer"`. Refazer o teste existente pelo caminho real.

### 2. Recibo limpo e "concluído" sem testar nada, e defeito grave conhecido some
- **Onde:** `fotografar` (`conversa.ts:924-960`) e a saída antecipada de `itensDaMudanca` (`src/conversa/recibo.ts:230`). `textoDoRecibo` (`:330`) devolve vazio.
- **O que acontece:** o Chefe grava, e o trabalho espera por uma pergunta ou pelo limite do mês. A pessoa mexe em qualquer outro arquivo. Ao voltar, a foto é nova e o diff fica vazio. Se o Chefe encerra sem gravar de novo, os testes não rodam, ninguém revisa e o recibo sai sem itens.
- **Casos provados:**
  - Baixo, Médio e Alto com o teste do projeto quebrado: `concluido`, e a resposta é só "Pronto, a soma está feita.". Sem mexer na pasta, provado no Médio, o recibo acusa o teste.
  - Alto com defeito grave recusado pelo Chefe: sem mexer dá `nao_concluido` com "Defeito grave em aberto"; mexendo dá `concluido` e nenhum item.
  - Alto parado no limite do mês e depois Continuar: igual.
  - Extra e Máximo: o recibo diz "Nenhum arquivo mudou neste trabalho", o que é falso.
- **Causa:** `ctx.ficouSemRevisao` fica verdadeiro, mas o item dele só é montado depois da saída antecipada.
- **Reproduzir:** `b.test.ts`, `d.test.ts` e o caso B2 de `e.test.ts`.
- **Conserto:** com `ficouSemRevisao`, não sair cedo. Rodar os testes mesmo com o diff vazio e sempre emitir esse item, os `gravesAbertos` e "não revisado". Trocar a frase "Nenhum arquivo mudou".

## Importantes

### 3. Máximo com mais de um marco: a revisão que falhou num deles some do recibo
- **Onde:** `itensDaRevisao` (`recibo.ts:164` `quantos`, `:177` `faltaram`) e `fecharMarco` (`conversa.ts:2011`).
- **O que acontece:**
  - O segundo revisor cai no marco 1 e lê o 2: o recibo diz "Dois revisores leram a mudança", sem ressalva.
  - Com um revisor só, que cai no marco 1: o marco fecha sem ninguém ler, o 2 abre, e o recibo diz "Um revisor leu a mudança. Nenhum defeito apontado".
- **Reproduzir:** `c.test.ts`. C2 falha. C1 passa porque a minha asserção é frouxa: leia os itens impressos.
- **Conserto:** guardar o marco em cada `ResultadoRevisao` e só dizer "leu a mudança" se todos os marcos foram lidos. Senão, um item "não revisado" por marco, com o motivo.

### 4. "Mudar o contrato" num trabalho parado no meio
- **Onde:** `agir`, caso `mudar-contrato` (`conversa.ts:477`), e `avisoDaCorrecao` (`:497`).
- **O que acontece:** abre um trabalho novo e diz ao Chefe "O trabalho deste contrato já terminou… Mexa só no que o pedido muda", com o serviço pela metade. O antigo continua `parado`. Provado no Extra. Pelo código, no Máximo isso também exige outro plano.
- **Reproduzir:** caso F de `e.test.ts`.
- **Conserto:** com o trabalho `parado`, pôr o pedido em `t.ctx.avisos` e continuar o mesmo trabalho, como já se faz com ele rodando.

### 5. App fechado antes do ok do plano, e a pessoa mexe num arquivo
- **Onde:** ramo `interrompido` de `fotografar` (`conversa.ts:924`).
- **O que acontece:** ao continuar, o arquivo dela conta como mudança do Chefe. O cartão não abre, e o Chefe recebe a lista para apagar com `rm`, com a ressalva de perguntar antes. Se ele não perguntar, pode apagar o arquivo dela. Quando a espera era uma pergunta, isso não acontece, porque o arquivo entra em `aceitos`.
- **Reproduzir:** `fechar-mexe@1` a `@3` em `saida-max2.txt`. O meu Chefe de mentira nunca pergunta, por isso ali ele não sai do lugar.
- **Conserto:** nesse ramo, antes do ok, também somar `mexidosPorFora` a `andamento.aceitos`.

### 6. "Um revisor leu a mudança" sem ter lido
- **Onde:** `src/conversa/delegacao.ts:235` (`ctx.houveRevisao = true`) e `recibo.ts:154`.
- **O que acontece:** no Baixo, `@revisor-codigo` chamado antes de qualquer gravação basta para o recibo dizer que leu. O recibo também diz "o que mudou depois não foi relido", então se contradiz. O botão "Revisar este diff" some, mesmo com mudança em login.
- **Reproduzir:** caso D de `b.test.ts`.
- **Conserto:** só marcar `houveRevisao` se já havia mudança na pasta quando ele foi chamado.

## Menores

### 7. Dois projetos no mesmo mês: "O limite de gasto do mês foi atingido" sem ter sido
- **Onde:** `LIMITE.mes` (`recibo.ts:54`) e `check` em `laco`.
- **Prova:** com US$ 0,60 gastos de US$ 10 e US$ 9,20 reservados por outro projeto, o recibo diz que o limite foi atingido (caso N de `e.test.ts`).
- **Conserto:** quando `mes.uso().atingido` é falso, dizer que o resto está reservado para outro trabalho.

### 8. "Pedir mudança" no plano com outro trabalho rodando, e o app fecha
- **Onde:** `responderPlano` (`conversa.ts:1871`) e `devolverFila` (`:581`).
- **O que acontece:** Continuar refaz o plano sem a mudança pedida; nem o Chefe nem o crítico a leem. Há um aviso "Mande de novo, se ainda valer" (caso H de `f.test.ts`).
- **Conserto:** guardar o texto em `t.ctx.pedido` já em `responderPlano`.

### 9. Conversa longa resumida depois do ok do plano
- **Onde:** `src/conversa/condutor.ts:734` e `src/conversa/historico.ts:104`.
- **O que acontece:** o app reenvia as partes do plano, mas do contrato só "C1, C2, C3", sem o texto. Provado no caso O de `f.test.ts`, com um resumo que não citava o contrato. Pelo código, quem resume também vê só 1.500 caracteres da chamada do plano. O efeito num modelo real não foi medido.
- **Conserto:** pôr o comportamento de cada item na instrução da etapa.

## O que olhei e está certo

**Varredura:** repeti um trabalho completo aplicando uma ação em cada chamada de agente (14 no Máximo, com dois marcos, crítica e defeito grave; 7 no Alto; 8 no Extra).
- **Fechar e reabrir, Parar e Continuar, pergunta:** sempre chegaram ao mesmo recibo de quem não parou.
- **Limite do mês:** igual no Máximo. No Alto e no Extra, se o saldo acaba no turno logo antes da revisão ou da releitura, o trabalho termina sem ela, e o recibo diz isso.
- **Terminar mais simples:** o recibo contou o que ficou de fora em todos os pontos.
- **Em todos esses casos:** nenhuma reserva do mês presa, custo igual à soma dos gastos, nenhum trabalho duplicado.

**Suspeitas descartadas:**
- Plano aprovado na fila com o app fechado: mede os testes de antes normalmente.
- Mensagem nova sem saldo não cria trabalho, a cota não sobe em trabalho parado e as correções valem para o trabalho todo: é o que o plano manda.
- Cartão da lista volta depois de Parar e Continuar: um teste existente espera isso.

## O que não conferi
- Banco gravado de verdade por uma versão anterior. Só li o histórico de `tipos.ts`, sem achar quebra; não abri um banco antigo.
- Cota de delegação ao fechar e reabrir: só por leitura. O Chefe da varredura não delegava.
- Ultracode depois de um plano aprovado, além dos testes que já existem.
- Subir do Baixo ao Médio e mensagem "só nesta": só por leitura.
- Pergunta respondida sem saldo e retomada depois, e tudo isso ao mesmo tempo na mesma mensagem.
- "Revisar este diff" depois que outro trabalho mudou a pasta.
- Tirar do contrato, já no Máximo, um item que falhou no Extra: suspeita sem prova.
- Nada foi visto na tela nem com modelo real.

Só gravei na pasta R1. Não houve commit, chamada paga nem mudança no projeto, e nenhum processo meu ficou aberto.
