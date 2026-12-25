---
name: guia-implementacao-interface
description: Ordem para construir telas a partir de um desenho aprovado, uma intenção por vez, e como dividir o trabalho. Carregue antes de construir ou delegar mais de uma tela.
---
# Construir telas em etapas

Cobre a ordem e a divisão do trabalho. Não cobre como fazer cada componente, que é do `guia-ui`, nem estado e dados da
tela, que são do `guia-front`.

Estrutura, aparência e movimento misturados na mesma passada saem os três pela metade, e o conserto de um desfaz o
outro.

## Qual caminho

| Situação | Faça |
|---|---|
| uma tela pequena, no estilo das que já existem | uma passada só, copiando a tela vizinha, e o acabamento do fim |
| tela nova com desenho em `plano/front-end.md` | as quatro etapas |
| várias telas | a etapa 1 em todas; depois as outras, por tipo de peça |
| tela sem desenho nem vizinha parecida | decida o visual antes; construir não é a hora de escolher |

## Receitas

### 1. Estrutura
**Faz:** telas do fluxo, rotas, regiões (barra, lateral, conteúdo), navegação funcionando, texto real nos rótulos, e o
lugar de vazio, carregando e erro. **Deixa para depois:** cor final, ícone, imagem, sombra, movimento. Bloco neutro no
lugar deles. **Pronta quando:** dá para percorrer o fluxo inteiro clicando, nas larguras que o plano pede.

### 2. Peças finais
**Faz:** troca cada bloco pela peça final, com os tokens do projeto. Ordem: tokens, textos, botões, campos e
formulários, ícones e imagens, listas e cartões, navegação, diálogos e avisos. **Deixa para depois:** movimento. Não
muda a estrutura da etapa 1; se ela estiver errada, volte a ela. **Pronta quando:** nenhuma cor ou medida está solta no
código, e as telas batem com o desenho.

### 3. Movimento
**Faz:** o que o nível escolhido no plano pede, começando por hover, foco e pressionar, e depois abrir, fechar e trocar
de página. Movimento reduzido em tudo. **Pronta quando:** com o movimento reduzido ligado, a tela continua completa.

### 4. Acabamento
**Faz:** vazio com uma ação, erro que diz o que fazer, carregando que não muda o tamanho da tela, teclado, rótulo para
leitor de tela, contraste, texto longo, lista com muitos itens. **Pronta quando:** as capturas de cada estado foram
olhadas e os testes do projeto passam.

### Dividir o trabalho
- Uma tarefa tem uma intenção: uma tela na etapa 1, um tipo de peça na etapa 2.
- O que as outras usam vem antes: tokens, depois componentes, depois telas. Tokens e rotas ficam com uma pessoa só.
- Duas tarefas ao mesmo tempo só quando não dividem arquivo.
- Diga também o que não fazer: "só os botões; estrutura e cor de fundo ficam como estão".
- Peça a prova da etapa: endereço, largura e estado das capturas.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| fazer a primeira tela perfeita e copiar | estrutura de todas primeiro | a terceira tela não cabe na navegação |
| valor solto "por enquanto" | token desde a etapa 2 | `grep` por `#` e `px` nos arquivos da tela |
| só o caso com dados bonitos | vazio, erro e texto longo desde a etapa 1 | capture com a lista vazia |
| criar componente novo parecido com o que existe | usar o do projeto, com variação | `glob` na pasta de componentes antes de criar |
| versão de celular que ninguém pediu | a largura que o plano ou o projeto definem; sem quebrar nas outras | rolagem lateral em 390 |

## Como conferir
Capture depois de cada etapa, nas mesmas larguras e com os mesmos dados. Compare com a captura da etapa anterior: na 2,
a estrutura não mexeu; na 3, a tela parada é igual; na 4, só os estados mudaram.

Conferido em 25/12/2026.
