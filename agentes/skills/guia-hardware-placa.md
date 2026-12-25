---
name: guia-hardware-placa
description: Posição e trilhas, regras do fabricante, comandos do KiCad, arquivos de fabricação, montagem e primeira energização. Carregue antes de desenhar ou revisar placa, gerar arquivo de fabricação ou escrever como montar e ligar pela primeira vez.
---
# Placa, montagem e primeira energização

Cobre do esquemático fechado até o aparelho ligado com segurança. Não cobre escolha de peça, pinos e contas, que são do
`guia-hardware`.

## Antes de começar

A placa só começa quando `hw/esquematico/a-conferir.md` está vazio para pino, encapsulamento e alimentação. Trilha errada custa
uma placa nova.

| Precisa estar decidido | Por quê |
|---|---|
| fabricante e quem solda | define trilha, furo e tamanho mínimo de peça |
| tamanho, furos, lado dos conectores | a caixa manda na posição |
| corrente de cada trilho | define largura e cobre |
| quantas camadas | com rádio ou conversor: 4 é o recomendado; 2 serve para módulo e sinal lento |

## Ordem do trabalho
1. Contorno, furos e conectores. Depois o módulo de rádio, com a antena para fora.
2. Regulador e os capacitores dele, colados nos pinos. Laço de corrente do conversor o menor possível: copie o desenho da folha.
3. Um capacitor por pino de alimentação de cada CI, do mesmo lado, com o terra descendo direto ao plano.
4. O resto por blocos do esquema. Peça quente longe de sensor de temperatura e de bateria.
5. Trilhas: potência primeiro, depois USB e sinais rápidos, depois o resto. Plano de terra inteiro, sem trilha que o corte.
6. Pontos de teste, nomes e polaridade na serigrafia. Só então o DRC.

## Números de partida

Largura de trilha externa, cobre de 1 oz (35 µm), aquecendo 10 °C, pela fórmula da IPC-2221. Trilha interna pede 2,6 vezes mais.
Dobre quando houver espaço.

| Corrente | 0,5 A | 1 A | 2 A | 3 A | 5 A |
|---|---|---|---|---|---|
| Largura mínima | 0,12 mm | 0,30 mm | 0,78 mm | 1,4 mm | 2,8 mm |

- Alimentação principal de módulo ESP32: 0,64 mm ou mais (guia da Espressif), mesmo que a conta dê menos.
- Troca de camada em potência: mais de uma via.
- USB: par junto, do mesmo comprimento, 90 Ω com 10%, sobre terra contínuo.
- Antena do módulo na borda, com a ponta para fora da placa. Sem cobre, trilha ou peça embaixo dela em nenhuma camada; 15 mm
  livres em volta, contando a caixa, bateria e parafuso.
- Fabricante comum (JLCPCB, 2 camadas, 1 oz, em 24/12/2026): trilha e espaço mínimos 0,10 mm; furo de via 0,15 mm, melhor 0,2;
  cobre a 0,2 mm da borda. Não projete no limite: 0,2 mm de trilha e espaço e furo de 0,3 custam o mesmo e falham menos. Confira a
  página dele no dia.

## KiCad pela linha de comando

No Windows, o `kicad-cli` costuma ficar fora do PATH: procure em `/c/Program Files/KiCad/*/bin/`. Os arquivos do KiCad são texto:
`edit_file` funciona, um trecho por vez, com o KiCad fechado. Não há comando que leve o esquema à placa nem que trace trilhas:
isso é a pessoa, no programa.

| Para | Comando |
|---|---|
| regras elétricas | `kicad-cli sch erc --severity-all --format json --exit-code-violations -o hw/saida/erc.json hw/x.kicad_sch` |
| regras da placa e igualdade com o esquema | `kicad-cli pcb drc --schematic-parity --refill-zones --severity-all --format json --exit-code-violations -o hw/saida/drc.json hw/x.kicad_pcb` |
| ligações, para comparar com `ligacoes.md` | `kicad-cli sch export netlist -o hw/saida/x.net hw/x.kicad_sch` |
| imagem para olhar | `kicad-cli pcb render -o hw/saida/topo.png hw/x.kicad_pcb` |

- Sem `--exit-code-violations`, o comando termina em 0 mesmo com erros. Com ele, sai 5.
- Erro calado por exclusão conta como erro: liste cada uma, com o motivo.
- ERC limpo diz que os fios combinam entre si. Não diz que o pino 3 da peça é o que o símbolo afirma, nem que o valor do resistor
  serve.
- Abra a imagem com `read_file` e olhe: conector para fora, antena na borda, texto legível, pino 1 marcado, nada sobreposto.

**Outras ferramentas**

| Preciso de | Ferramenta | Não use quando | Licença |
|---|---|---|---|
| esquema novo gerado por código para KiCad | `skidl` (Python) | não há Python nem bibliotecas do KiCad | MIT |
| circuito em TSX, com placa junto | `tscircuit`, comando `tsci` | rádio, potência ou produto; muda quase todo dia: fixe a versão | MIT |
| guia de montagem clicável | `InteractiveHtmlBom` | menos de dez peças | MIT |
| várias placas num painel | `KiKit` | quem monta já faz o painel | MIT |
| simular filtro, divisor, chaveamento | `ngspice -b` | não há modelo da peça | BSD modificada |

`atopile` não: o repositório aberto parou em 2026.

## Revisão antes de fabricar

Uma pessoa precisa olhar esta lista antes de pagar. Escreva ao lado de cada item o que você viu e onde.
- Pinos de cada CI, transistor, regulador e conector contra a página da folha.
- Encapsulamento do desenho igual ao da peça comprada, medido em milímetros. Conector visto do lado certo: o encaixe espelhado é o
  erro clássico.
- Polaridade de diodo, capacitor polarizado, LED e bateria.
- Potência com largura, vias e caminho de volta. Terra sem ilhas.
- Antena livre em todas as camadas.
- Acesso para gravar, reiniciar e entrar no modo de gravação com a placa montada na caixa.
- Um ponto de teste para cada tensão, terra, gravação e serial.
- Materiais com código, alternativa e data em que o estoque foi visto.
- Peça que ninguém consegue soldar à mão, se a montagem é à mão.

Encomendar é da pessoa. Deixe os arquivos em `hw/fabricacao/` com a data e o que foi conferido.

## Primeira energização

Escreva em `hw/placa/primeira-ligacao.md`, com valor esperado em cada linha. Quem mede marca o que achou.

| # | Passo | Esperado | Se não der |
|---|---|---|---|
| 1 | lupa: ponte de solda, peça virada; polaridade do conector da fonte | tudo como no desenho | corrigir antes de ligar |
| 2 | sem energia: resistência entre cada tensão e o terra | acima de 100 Ω, subindo | curto: não ligue |
| 3 | sem módulo caro nem motor: fonte com limite de 50 a 100 mA | corrente dentro da conta | desligar e procurar o que aquece |
| 4 | medir cada tensão nos pontos de teste | 3,3 V com 5% para mais ou para menos | não encaixar o módulo |
| 5 | encaixar o módulo, subir o limite para o pico calculado | registro da partida na serial | conferir pinos de partida e EN |
| 6 | ligar cada saída sem carga | nível certo, parada ao reiniciar | rever o resistor do gate |
| 7 | ligar a carga, uma por vez | tensão da fonte cai menos de 5% | fonte ou fio fracos |
| 8 | 10 minutos em uso | nenhuma peça acima do calculado | rever a conta de calor |
| 9 | dormindo | corrente da conta de bateria | achar o que ficou ligado |

- Sem fonte com limite de corrente: um fusível pequeno em série e a primeira ligação de poucos segundos, com a mão no interruptor.
- Bateria de lítio entra só depois do passo 4, com alguém por perto na primeira carga inteira. Inchou, cheirou ou esquentou:
  desligar e levar para fora.
- Não meça nem encoste em nada ligado à tomada. A fonte fechada fica fechada.

## Armadilhas

| O que se faz por hábito | O que vale |
|---|---|
| "DRC passou, pode fabricar" | DRC confere distâncias; a lista de revisão confere o circuito |
| traçado automático entregue como final | rascunho: potência, rádio e USB à mão |
| terra ligado por trilha fina | plano inteiro, com vias |
| capacitor "perto", do outro lado da placa | a menos de 2 ou 3 mm do pino |
| pedir 5 placas do desenho que nunca viu ligado | protótipo com módulos antes |
| nome de peça só na lista | valor e referência também na serigrafia |

## Como conferir
- `kicad-cli` com código 0 nas duas regras, e a contagem de exclusões.
- Comparar as ligações exportadas com `ligacoes.md`, nome por nome.
- Sem KiCad na máquina, a placa fica em `nao_conferido`: ler o arquivo não substitui o DRC.
- Nada aqui prova que a placa funciona. O que prova é a tabela da primeira ligação preenchida por quem mediu.

Conferido em 25/12/2026.
