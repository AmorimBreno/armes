---
name: guia-motion
description: "Direção de vídeo e peça animada: ideia, roteiro, relógio, especificação, texto na tela, zona segura, curva por papel, passagem entre planos, som, legenda. Carregue antes de escrever roteiro ou especificação."
---
# Direção de peça animada

Cobre o que decidir antes de animar e como criticar os quadros. Motor, código, comandos e exportação são do
`guia-motion-motores`; movimento de botão e menu, do `guia-animacao-codigo`. Os números de ritmo e curva vêm de filmes de
produto medidos quadro a quadro por um fabricante de motor: são bom ponto de partida, e uma referência que a pessoa deu vence.

## Qual caminho

| A peça | Duração | Quem manda no tempo | Precisa de |
|---|---|---|---|
| laço na página, ícone, espera | 2 a 6 s | o próprio ciclo: o fim encosta no começo | quadro parado, pausa |
| vinheta, título, assinatura | 3 a 8 s | a leitura | um movimento, um repouso |
| novidade do produto | 15 a 30 s | a música, ou a leitura | uma tarefa real do começo ao fim |
| lançamento | 20 a 45 s | a música | roteiro, quadros parados aprovados |
| explicação | 30 a 90 s | a voz | um exemplo concreto levado até o fim |
| dado que se move | 6 a 20 s | a leitura do número | fonte do dado, escala honesta |
| rede social, 9:16 | 8 a 30 s | os 2 primeiros segundos | zona segura, sentido sem som |

Com voz, grave ou gere a voz antes: cada plano começa na palavra que ele mostra. Português falado corre perto de 2,2 palavras
por segundo, mas meça o áudio de verdade. Se a fala não cabe, corte a fala; esticar a imagem mostra o buraco.

## Roteiro
1. **O que fica.** Uma frase na boca de quem viu, sem slogan.
2. **Uma pessoa, uma tarefa.** Um dado real atravessa o filme: o mesmo pedido, a mesma planilha, a mesma foto.
3. **Causa.** Entre um plano e o próximo cabe "por isso" ou "mas". Se só cabe "e também", é lista de recursos.
4. **Abertura.** Comece com a coisa acontecendo, ou com o problema que a pede. Logo e "conheça o" ficam para o fim.
5. **Prova.** Perto de metade do tempo é o produto fazendo, com a tela de verdade e só o pedaço dela que importa.
6. **Fim.** Marca e chamada paradas por 2 a 3 s.

Caminhos que dão filmes diferentes, para quando você propõe três: um momento na vida de quem usa; o resultado primeiro e
depois de onde ele veio; um objeto que passa por todos os planos; antes e depois; só tipografia grande no ritmo da música; um
número que a cena faz por merecer. Trocar a cor do mesmo filme não é outro caminho.

## Especificação
```text
OBJETIVO   o que a pessoa sabe ou faz ao terminar
FORMATO    1920x1080, 30 qps, 8 s = 240 quadros, com som
APARÊNCIA  fundo #0B5D4E (verde da marca), tinta #FFFFFF, acento #FFC53D só no botão
           título Sora 700, 96 px, entrelinha 1,05; apoio Sora 500, 48 px
CURVAS     chegar cubic-bezier(.16,1,.3,1) 14 q; câmera cubic-bezier(.65,0,.35,1) 24 q; sair cubic-bezier(.7,0,.84,0) 7 q
PLANOS     1  0-65     a mão solta o pedido na coluna; o cartão assenta    som: clique no 41
           2  66-150   corte no pouso: o telefone, a linha muda            lê: "Entregue"
           3  151-239   "O time vê na hora." entra por palavra e para       lê: 5 palavras, 2 s
PROIBIDO   fundo escuro com brilho, cartões em fila, texto que flutua, tela inventada
CONFERIR   q 0 miniatura; q 62 a 70 corte; q 200 texto a 360 px
```

| No pedido | Na especificação |
|---|---|
| moderno | uma fonte com peso e tamanho, uma grade, uma cor com o lugar onde ela aparece |
| dinâmico | a cada quantos quadros algo muda, e o que se move em cada plano |
| elegante | um material: papel com 2% de grão, sombra de contato de 12 px a 20% |
| divertido | mola com sobra de 5 a 10% em posição e tamanho, nunca em cor |
| de cinema | uma lente, de onde vem a luz, um movimento de câmera de 90 quadros |

## Texto na tela

| Regra | Medida |
|---|---|
| tempo parado | 0,5 s + 0,3 s por palavra; última linha, 2 s |
| título | até 6 palavras por linha, até 2 linhas; em 1080 de largura, parta de 84 px |
| apoio | 44 px em 1080 de largura; piso de 2,6% do lado menor |
| variedade | até 5 tamanhos e 2 pesos na peça inteira |
| legenda em português | até 42 letras por linha, 2 linhas, até 17 letras por segundo (13 para criança), de 0,83 a 7 s |

- O tempo de leitura começa quando a última palavra pousa. A entrada não conta.
- Não cabe? Corte palavras. Letra menor é o conserto errado.
- Entrada por palavra é boa em uma ou duas frases do filme. Nas outras, a linha entra inteira.
- Contraste de 4,5:1 contra o pior quadro do fundo, não contra o médio.

## Quadro
- **16:9:** texto e gráfico a 5% ou mais de cada borda; ação a 3,5%.
- **9:16 (1080 × 1920):** texto e produto entre 288 e 1248 na vertical e entre 120 e 888 na horizontal; abaixo de 840, só até
  780. Fora disso, os botões da rede cobrem.
- Um filme em dois formatos são duas composições. Cortar o 16:9 para 9:16 perde o texto e o foco.
- O principal ocupa 40% ou mais. Objeto pequeno no meio de um quadro vazio não é plano: aproxime, corte ou dê um lugar a ele.
- Tela de produto: mostre só o pedaço em uso, grande, e o cursor. A tela inteira reduzida ninguém lê.

## Movimento

| Papel | Curva | Duração a 30 qps |
|---|---|---|
| chegar | desacelera longo, `cubic-bezier(.16, 1, .3, 1)` | 10 a 18 quadros |
| ir de um lugar a outro, câmera, cor do fundo | suave nas duas pontas, `cubic-bezier(.65, 0, .35, 1)` | 18 a 45 |
| sair | acelera, `cubic-bezier(.7, 0, .84, 0)` | metade da chegada |
| girar, progresso, esteira | linear | a do assunto |
| peso, brincadeira | mola, só em posição, tamanho e ângulo | assenta em até 20 |

- O segundo elemento parte quando o primeiro está entre 30 e 50% do caminho. Em fila rígida parece robô; todos juntos parece
  apresentação. Itens de lista: 1 a 2 quadros entre eles; palavras: 2 a 4.
- O secundário anda metade da distância do principal e chega depois dele.
- Deslocamento rápido, acima de um quarto da tela em 10 quadros, pede borrão de movimento, senão parece aos saltos.
- Depois de pousar, o texto não se mexe. Para o plano não morrer, quem se move é o produto, a câmera ou o fundo.
- Alterne velocidades: três planos curtos e um que respira. Meio segundo de calma antes do momento principal o valoriza.
- Laço: estado, posição **e velocidade** iguais no primeiro e no último quadro. Seno e cosseno do ciclo garantem isso.

## Passagem entre planos

De 3 a 5 tipos no filme, cada uma causada por algo na tela.

| Passagem | Serve quando | Como não quebrar |
|---|---|---|
| corte no movimento | as duas pontas têm algo andando | corte no quadro mais rápido, mesma direção e velocidade dos dois lados |
| objeto que vira cenário | um botão ou cartão leva à próxima cena | ele cresce além da borda; o canto arredondado diminui junto |
| o mesmo lugar, outra coisa | comparar, ou mostrar "depois" | a forma que fica não anda nem 1 px no corte |
| a cor toma o quadro | muda de assunto | o objeto principal continua parado por cima |
| corte seco | dentro da mesma cena | mude o tamanho do enquadramento em 30% ou mais, senão parece defeito |

Dissolver uma tela na outra mistura dois textos ilegíveis: use só entre imagens sem palavras.

## Som
- Filme acima de 15 s que conta algo pede música e efeito, salvo se vai tocar mudo. Peça de rede social faz sentido sem som.
- Efeito só no que se vê: clique, encaixe, passagem. Um quadro depois da imagem, 3 a 6 dB acima da base. De 4 a 8 num filme de
  30 s. O mesmo sopro em todo corte denuncia.
- Quadros por batida = qps × 60 ÷ bpm. Calcule cada batida pelo número dela e arredonde só no fim, senão o erro se soma.
- Volume integrado de −16 a −14 LUFS para site e rede; pico real até −1 dBTP. Televisão europeia: −23 LUFS.
- Voz local em português: `kokoro-onnx` (Python, licença do modelo Apache-2.0), vozes `pf_dora`, `pm_alex` e `pm_santa`. O
  `kokoro-js` só expõe vozes em inglês. A qualidade em português é limitada: marque como provisória.
- `CREDITS.md`: arquivo, origem, autor, licença, endereço. Sem isso, o arquivo não entra.

## Na página
- Vídeo que toca sozinho: `muted`, `playsinline`, `loop`, `poster` com o melhor quadro, e botão de pausa se passa de 5 s.
- Com `prefers-reduced-motion: reduce`, mostre o quadro principal parado, com o botão de tocar.
- Descrição em texto do que a peça mostra, ao lado ou em `aria-label`. Enfeite puro leva `aria-hidden`.
- Reserve a proporção (`aspect-ratio`), para a página não pular.

## Como criticar a folha
Olhe os quadros uma vez por pergunta, nesta ordem:
1. Descreva cada quadro em uma frase, como quem nunca viu. Objeto que você precisa explicar está errado.
2. Tape as palavras. A história ainda anda?
3. Onde o olho cai primeiro? É no principal?
4. Texto: cabe, está inteiro, tem tempo, lê a 360 px?
5. Nos cortes, compare o quadro antes e o depois: algo pula, some ou aparece pela metade?
6. Que hábito apareceu: fundo escuro com brilho, papel creme, tudo no centro, tudo com fade, três cartões, etiqueta miúda?

Anote `t=4,2 s, título, encosta na borda direita, reduzir para 84 px`. Conserte leitura, depois tempo, depois detalhe. Filme
que parece cheio: tire um terço dos movimentos. Não dê nota: nota não diz o que mudar.

Conferido em 25/12/2026.
