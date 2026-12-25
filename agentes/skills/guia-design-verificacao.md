---
name: guia-design-verificacao
description: Padrões que dão cara de tela gerada, o que uma boa interface tem e como conferir numa captura. Carregue antes de desenhar uma tela nova ou de dizer que ela está pronta.
---
# Conferir o desenho de uma tela

Cobre o que olhar numa interface e o que trocar. Não cobre a escolha da direção visual, que é do `guia-direcao-visual`.

## Padrões que saem no automático
Nenhum é proibido. Cada um aparece sem que alguém tenha decidido: ou o plano diz por que está ali, ou troque.

| Aparece | Troque por |
|---|---|
| gradiente roxo com azul, texto em gradiente | uma cor de ação tirada do assunto do app |
| fundo creme, título serifado e terracota; ou preto com um neon | claro ou escuro pela cena de uso: onde e quando a pessoa abre |
| vidro fosco (`backdrop-filter`) | fundo sólido um tom acima |
| emoji ou ícones de famílias misturadas | uma família de ícones, um tamanho base |
| cartões iguais, mesmo raio e mesma sombra; cartão dentro de cartão | hierarquia por tamanho, coluna e lista |
| três colunas de ícone, título e texto | o produto fazendo a tarefa |
| tudo centralizado, até formulário e texto longo | alinhamento à esquerda, e centro só para uma mensagem curta |
| cor de destaque em título, borda e enfeite | destaque só em ação e estado |
| rótulo em maiúsculas espaçadas acima de cada título; 01, 02, 03 sem ordem real | título que diz o conteúdo |
| "Revolucione seu dia", "experiência perfeita" | o que o produto faz, com as palavras de quem usa |
| "Item 1", "João Silva", 1.000.000 de usuários | dado plausível do assunto, marcado como exemplo |
| cada seção entrando com fade ao rolar | um momento só, onde importa |

## O que uma boa tela tem
- **Foco:** um ponto de entrada por tela e até 3 níveis de importância. Uma ação principal.
- **Grade:** margens e colunas iguais entre telas; espaço sempre da escala. Diferença de 1 a 3 px entre bordas é erro.
- **Letra:** até 2 famílias, 4 a 6 tamanhos e 3 pesos. Corpo com altura de linha de 1,4 a 1,6 e linhas de 45 a 80
  caracteres. Corpo de 13 ou 14 px só em ferramenta densa. Fonte da internet vai em arquivo dentro do projeto
  (Fontsource, por exemplo).
- **Cor:** neutros para a estrutura, uma cor de ação, e sucesso, alerta e erro só para estado.
- **Contraste:** 4,5:1 em texto; 3:1 a partir de 24 px, ou de 18,66 px em negrito, e em borda e ícone com função.
- **Alvo:** 24 × 24 px é o mínimo aceito (WCAG 2.2, nível AA). Em tela de toque, use 44 × 44.
- **Teclado:** tudo se alcança com Tab, na ordem da leitura, com foco visível.
- **Estados:** normal, hover, foco, pressionado, desabilitado, carregando e erro no que se clica; vazio, carregando,
  erro e texto longo na tela.
- **Texto:** botão com verbo e objeto ("Salvar anotação"); erro que diz o que fazer.
- **Acabamento:** número alinhado em tabela (`tabular-nums`), imagem com proporção fixa para nada pular, texto cortado
  com o inteiro ao alcance.
- **Fidelidade:** todo valor vem de um token do projeto; o movimento respeita o nível escolhido.
- **Caráter:** sem a marca e o menu, a tela ainda parece deste produto. Se serviria a um concorrente, está genérica.

## Como conferir
1. Capture em desktop, tablet e celular, com `pagina_inteira`, e com dado de verdade: nome comprido, lista vazia, 200
   itens.
2. Comece pelo que se prova: rolagem lateral no celular, texto cortado ou coberto, erro no console, contraste, alvo
   pequeno. `analisar_imagem` na captura dá os contrastes.
3. Olhe a tela inteira antes do detalhe: o que se vê primeiro é o que mais importa?
4. Compare com o plano e com as telas vizinhas: mesma margem, mesmo raio, mesmo ícone para a mesma ação.
5. Só então olhe os padrões da primeira tabela.

Um defeito tem lugar, medida, efeito e conserto. "Falta respiro" não é defeito; "o vão entre título e lista é 8, e nas
outras telas é 24" é. O mesmo erro em nove cartões é um defeito só. Tela sem defeito existe: diga o que conferiu e o que
não viu.

Conferido em 25/12/2026.
