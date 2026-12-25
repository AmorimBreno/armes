---
name: guia-produto
description: "Como descobrir o que construir: que perguntas fazer e em que ordem, como escrever as opções, cortar a primeira versão, escrever critério que se confere e registrar decisão. Carregue antes da primeira pergunta sobre um produto ou uma função, e antes de escrever critério de aceite."
---
# Descobrir o produto e escrever o plano

Cobre perguntar, cortar, decidir e escrever critério. Não cobre passos e telas, que são do `guia-ux`; quanto servidor é preciso, do
`guia-infraestrutura-minima`; nem as seções do arquivo, do `modelo-plano-produto`.

## Quanto conversar

| Pedido | Conversa | O que se escreve |
|---|---|---|
| claro e pequeno: dá para dizer o teste dele agora | nenhuma | 1 a 3 critérios e as suposições |
| função nova num produto que existe | até 5 decisões | cerca de uma página, só a diferença |
| produto novo | intenção em 1 a 3 perguntas, depois até 7 decisões | os caminhos `P0` por inteiro |
| muitas partes, para públicos diferentes | a parte que já serve sozinha primeiro | essa inteira; das outras, uma linha |

Pare de perguntar quando a próxima resposta não mudar nada do que será construído. Se a pessoa responder "tanto faz" duas vezes seguidas, você está
perguntando o que é seu para decidir.

## A pergunta

A pessoa vê a pergunta, de 2 a 4 opções, a recomendada com o porquê, e um campo para escrever outra resposta. Sem opção, o Armes recusa.

- **Um assunto.** "E" no meio da pergunta costuma ser duas perguntas.
- **Situação, não recurso.** "Quem vai abrir isto no balcão?" no lugar de "precisa de perfis de acesso?".
- **Opções que se excluem**, cada uma com o que se ganha ou se perde em poucas palavras. "Outro" não é opção: diga "se foi diferente, escreva".
- **Recomende e explique em uma frase.** Na pergunta de intenção, recomende a que o pedido sugere e diga que é palpite.
- **Nada técnico.** Não: "dados locais ou na nuvem?". Sim: "Se o celular se perder, tudo bem perder as anotações?".
- **Não conduza.** "Você quer que seja simples, certo?" só tem uma resposta.

### Começar pela intenção
Peça o que aconteceu, e não o que ela quer: quem conta um caso real mostra o contexto que o pedido esconde. Tire as opções do pedido, como hipóteses.

| O pedido diz | Abra com | Opções, por exemplo |
|---|---|---|
| "quero um app de X" | "Hoje, sem o app, como isso é feito?" | caderno; planilha; conversa no telefone; não é feito |
| "preciso controlar X" | "Da última vez que X deu errado, o que tinha acontecido?" | faltou anotar; anotaram e ninguém viu; o número estava errado |
| "igual ao Y, só que..." | "O que o Y não resolve para você?" | preço; sobra coisa; falta uma coisa; não funciona no meu caso |
| "é para meus clientes" | "Quem vai usar primeiro, na semana em que ficar pronto?" | um cliente que já pediu; todos de uma vez; ainda não sei quem |

Não há cliente ainda? Escreva `a validar: mostrar a 3 pessoas que têm o problema`, e siga.

### O que costuma faltar
Passe pela lista depois da intenção. Pergunte só as linhas em que a resposta muda o que se constrói; o resto vira suposição com o valor da
última coluna.

| Lacuna | Pergunta em língua de gente | Sem resposta, suponha |
|---|---|---|
| quem usa | "Só você, ou mais alguém vai mexer nisto?" | só ela |
| quem vê o quê | "Tem algo que uma pessoa registra e a outra não pode ver?" | todos do grupo veem tudo |
| onde usa | "Onde a pessoa vai estar quando abrir isto?" | o aparelho que o pedido cita |
| o que se guarda | "Depois de pronto, isto precisa ficar guardado por quanto tempo?" | até ela apagar |
| apagar | "Se apagarem sem querer, dá para voltar?" | dá, por 30 dias |
| repetição | "Se duas pessoas anotarem a mesma coisa, o que acontece?" | avisa e deixa salvar |
| sem internet | "Onde vocês usam, o sinal falha?" | avisa e não perde o que foi digitado |
| dinheiro | "Alguém paga por aqui, ou só fica anotado?" | só anotado |
| o que já existe | "Você já tem isto em algum lugar que precisa vir junto?" | começa vazio |
| fracasso | "O que faria vocês largarem isto na segunda semana?" | não suponha: pergunte ou marque `a validar` |

### Volta ou não volta

| Pergunte sempre | Decida e registre |
|---|---|
| apagar ou expor dado de gente | nome de botão, ordem de campo |
| cobrar, preço, plano | biblioteca, banco, linguagem |
| contrato ou conta com terceiro | formato de data, limite de tamanho |
| publicar, ou avisar quem não é do grupo | texto de aviso, o que vem primeiro na lista |
| identificador de app em loja, endereço que será divulgado | cor e tema, que são de outro especialista |

## Cortar a primeira versão

1. Escreva em uma frase quem faz o quê e o que muda para ela no fim. É o caminho principal.
2. Para cada item da lista, tire e releia a frase. Continua verdadeira? Vai para "Fora de escopo".
3. Do que ficou, há um pedaço que alguém consegue fazer à mão no começo? Convidar gente, corrigir erro raro e tirar relatório costumam caber aqui.
4. Procure o buraco: a parte que parece pequena e engole o prazo. Os de sempre: conta e senha, cobrança, aviso que precisa chegar, uso sem rede,
   duas pessoas editando juntas, importar planilha dos outros, permissão por papel. Se um deles fica, diga à pessoa que ele é a maior parte do trabalho.
5. Em "Fora de escopo", escreva o que ela esperaria encontrar e não vai, com o motivo e quando voltaria: "Foto da encomenda: fica para depois; o
   número do apartamento já resolve o aviso."

## Critério que se confere

Este formato de título é o que o Armes lê. Com o id entre crases, o critério é ignorado sem aviso.
```markdown
### AC-002 [P0] Encomenda sem apartamento
- **Cenário**: formulário aberto, nome do morador preenchido, apartamento vazio.
- **Ação**: a pessoa toca em Salvar.
- **Esperado**: nada é gravado, o campo mostra `Falta o apartamento` e o cursor vai para ele.
- **Não pode**: apagar o nome já digitado.
- **Verificação**: tela: salvar sem apartamento e olhar o campo e a lista.
```

| Campo | Responde | Erro comum |
|---|---|---|
| Cenário | em que estado tudo está antes, com os valores | "usuário logado", sem dizer o que há na tela |
| Ação | uma coisa que alguém faz, ou que acontece sozinha às 18h | três passos num critério: são três |
| Esperado | o que se vê ou se conta depois | "salva corretamente", "rápido", "intuitivo" |
| Não pode | o estrago mais provável neste caso | repetir o Esperado com "não" |
| Verificação | `comando:`, `tela:` ou `manual:`, e o que olhar | "testar" |

- `P0`: sem ele, a frase do caminho principal deixa de ser verdade. `P1`: a pessoa contorna. `P2`: ninguém sente na primeira semana.
- Cada caminho `P0` tem o caso que dá certo, um que falha e um que diz o que sobrevive a fechar no meio.
- Troque adjetivo por medida. "Rápido": "a lista com 500 itens aparece em até 1 segundo". Se ninguém sabe o número, tire a frase.
- `manual:` serve para o que só gente ou aparelho mostra. Diga quem olha e o quê.
- Descreva o que acontece, não como se faz: "grava no Postgres" não é critério.

| Fraco | Bom |
|---|---|
| O app avisa o morador rapidamente. | O morador recebe `Chegou uma encomenda para você` em até 1 minuto depois de Salvar. |
| O sistema trata duplicidade. | Com uma encomenda igual salva há menos de 10 minutos, aparece `Já anotada às 14h02. Salvar de novo?`. |
| Funciona sem internet. | Sem rede, Salvar mostra `Na fila`, e a encomenda chega uma vez só quando a rede volta. |

## Decisão, suposição e dúvida

- **Decisão**, dita pela pessoa: `- 25/12/2026: avisa e deixa salvar a repetida, porque parar a portaria custa mais. Recusada: bloquear.`
- **Suposição**, sua: `- Só o porteiro anota. Se o morador também anotar, muda o AC-001 e entra conta de morador.` Diga sempre o que muda se for falsa.
- **Dúvida aberta**: `a definir`, com quem responde. Hipótese sobre gente: `a validar: <jeito barato>`.

No arquivo, decisões e suposições vão entre os marcadores `armes:` da seção. Os marcadores ficam, mesmo quando a seção está vazia.

A pessoa mudou de ideia? Corrija todos os lugares que dependiam da resposta e registre as duas decisões, com a data. Plano com duas respostas para a
mesma pergunta é pior que plano sem resposta.

## Produto que já existe

Escreva a diferença, e não o produto de novo:
```markdown
## Mudança: aviso para o morador
- **Entra**: AC-014, AC-015.
- **Muda**: AC-003 [revisão 2]. Antes, Salvar fechava a tela. Agora, pergunta se é para avisar.
- **Sai**: AC-007, a impressão do canhoto. A portaria não usa mais, dito pela pessoa em 25/12/2026.
- **Continua igual**: quem já tem encomendas anotadas não perde nada, e ninguém recebe aviso das antigas.
```
A última linha é a que mais se esquece: diga sempre o que acontece com o dado de hoje.

## Armadilhas

| Parece | É | Faça |
|---|---|---|
| resposta entusiasmada a uma ideia sua | educação | pergunte o que ela faz hoje no lugar disso |
| "todo mundo precisa disto" | um caso, o dela | escreva para esse caso, e o resto fica `a validar` |
| pedido de painel | vontade de saber uma coisa | pergunte que decisão ela tomaria ao ver o número |
| "simples, só um cadastro" | quem cadastra, quem corrige, quem apaga | três perguntas da lista de lacunas |
| plano de seis páginas | ninguém vai ler | uma página por função; corte seção vazia |

## Como conferir

Estes comandos só leem, e por isso valem também antes de o plano ser aprovado:
```bash
grep -nE -e "[Cc]orretamente" -e "[Aa]dequad" -e "[Rr]ápid[oa]" -e "[Ii]ntuitiv" -e "[Rr]obust" -e "[Ff]ácil" -e "etc\." -e "a definir" plano/produto.md
grep -oE "^### AC-[0-9]{3}" plano/produto.md | sort | uniq -d
grep -cE "^### AC-[0-9]{3} \[P[012]\] ." plano/produto.md; grep -c "^- \*\*Cenário\*\*: ." plano/produto.md; grep -c "^- \*\*Ação\*\*: ." plano/produto.md
grep -c "^- \*\*Esperado\*\*: ." plano/produto.md; grep -c "^- \*\*Não pode\*\*: ." plano/produto.md; grep -c "^- \*\*Verificação\*\*: ." plano/produto.md
```
- O primeiro não mostra palavra vaga em critério, e no máximo 3 `a definir`. O segundo, que acha número repetido, não mostra nada.
- Os dois últimos mostram seis números iguais ao todo. Diferentes: há critério sem campo, ou com título fora do formato.

Depois, a leitura que nenhum comando faz: percorra o plano como quem vai construir, e anote cada ponto em que você inventaria a resposta.

Conferido em 25/12/2026.
