---
name: guia-animacao
description: Os três níveis de movimento de uma interface, quando usar cada um e o que nunca se anima. Carregue antes de decidir quanto movimento um app vai ter.
---
# Guia de animação: quanto movimento

Cobre a escolha do nível e os limites de cada um. Não cobre como programar o movimento, que é do `guia-animacao-codigo`.

O nível vale para o app inteiro. O plano registra o escolhido e as exceções, com o motivo.

## Qual caminho

| O app é | Nível |
|---|---|
| ferramenta de trabalho, uso longo, painel denso, leitor ou editor | pouco |
| produto usado todo dia, que precisa parecer vivo | normal |
| página de apresentação, portfólio, experiência de marca | bem animado |

Na dúvida entre dois, fique com o menor. Subir depois é acrescentar; descer é refazer.

## Em qualquer nível
- Movimento tem função: mostrar de onde algo veio, o que mudou ou que o clique valeu. Sem função, sai.
- Ação feita por teclado ou repetida dezenas de vezes por dia não espera animação.
- O clique responde na hora; o movimento acompanha e pode ser interrompido.
- Anime `transform` e `opacity`. `width`, `height`, `top` e sombra em lista travam a tela em aparelho simples.
- Com `prefers-reduced-motion: reduce`, deslocamento vira troca direta ou fade de até 120 ms.
- Nada pisca nem gira sem parar, fora o indicador de que algo está carregando.
- Entrar desacelera no fim (`cubic-bezier(.2, .8, .2, 1)`); sair é mais curto que entrar.

## Os três níveis

### 1. Pouco
- Hover e foco em botão, link e linha de lista: cor ou fundo em 120 a 160 ms.
- Pressionar: `scale(0.97)`, em 100 a 160 ms.
- Menu, aviso e diálogo: fade com 4 a 8 px de deslocamento, em 160 a 200 ms.
- Sem transição de página e sem aparição em sequência. CSS puro, sem biblioteca.

### 2. Normal
Tudo do nível 1, mais:
- Troca de página: fade com 12 a 24 px, em 200 a 280 ms. Use View Transitions onde o navegador tem, e troca direta onde
  não tem.
- Lista que aparece pela primeira vez: fade com 8 px, 30 a 50 ms entre itens, até 8 itens. Ao voltar, sem repetir.
- Carregando com esqueleto do tamanho do conteúdo, para nada pular quando ele chega.
- Sucesso e erro com um movimento curto: o sinal que se desenha, o campo que treme 2 a 3 px uma vez.
- Ícone reage ao hover só quando isso explica a ação, como a seta que anda 2 px.

### 3. Bem animado
Tudo do nível 2, mais:
- Um momento forte por página, ligado ao assunto dela. O resto fica calmo, senão nada se destaca.
- Seção que prende e muda conforme a rolagem, quando a rolagem conta uma sequência de verdade.
- Traço que se desenha, máscara, elemento que viaja de uma página a outra. De 400 a 900 ms.
- Biblioteca só para o que o CSS não faz. Registre no plano qual, por quê e a licença.
- Limite: 60 quadros por segundo num computador comum e até 12 elementos em movimento ao mesmo tempo.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| fade que sobe em cada seção ao rolar | uma aparição por página, no que mais importa | role rápido: texto em branco esperando para aparecer |
| hover que levanta todo cartão | só no que é clicável, e com cor antes de movimento | cartão que não leva a lugar nenhum se mexe |
| parallax e cursor próprio em ferramenta | fora do nível 1 e 2 | a pessoa erra o alvo |
| rolagem controlada por script | rolagem do navegador | teclado, busca na página e leitor de tela param de achar |
| movimento sem versão reduzida | a tela inteira funciona com ele desligado | ligue "reduzir movimento" no sistema e use o app |

## Para o usuário escolher
Movimento não se decide por texto. Mostre os três níveis em `artefatos/animacoes/index.html`, sobre as mesmas peças do
app (botão, item de lista, menu, troca de página), lado a lado, cada um com um botão para repetir. Diga qual você
recomenda.

## Como conferir
- `grep` por `transition`, `animation` e `@keyframes`: durações e curvas cabem nas faixas do nível escolhido.
- `grep` por `prefers-reduced-motion`: existe uma regra que cobre todas elas.
- `capturar_tela` depois dos passos mostra o estado final, não o movimento. Fluidez fica como não conferida, ou vai para
  quem pode olhar o app aberto.

Conferido em 25/12/2026.
