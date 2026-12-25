---
name: guia-hardware
description: Contas de alimentação, calor e bateria, pinos proibidos de cada ESP32, folha de dados, blocos prontos de ligação e limites de segurança elétrica. Carregue antes de escolher peça, dar pino, calcular fonte ou conferir um esquemático.
---
# Esquemático: energia, pinos e ligações

Cobre do requisito até a tabela de ligações. Não cobre a placa, a fabricação e a primeira energização, que são do
`guia-hardware-placa`; nem o código, do `guia-firmware`.

## Limites que não se negociam

| Assunto | O limite | O que fazer |
|---|---|---|
| tomada, 127/220 V | nenhuma ligação do projeto fica na tensão da rede, nem "só o relé" | fonte fechada certificada para alimentar; tomada, relé ou contator pronto e certificado, instalado por eletricista, para acionar |
| tensão que machuca | acima de 60 V contínuos ou 30 V alternados eficazes | pessoa qualificada |
| lítio, carga | de 0 a 45 °C, ou a faixa da folha da célula; carregador que termina sozinho; corrente até a que a folha aceita (sem ela, metade da capacidade) | módulo carregador com proteção; sensor de temperatura se há sol, frio ou calor |
| lítio, montagem | nunca célula solta em série ou em paralelo, nem solda direta na célula | pacote pronto com proteção |
| usar enquanto carrega | o consumo do aparelho engana o fim da carga | carregador com caminho separado para a carga ("power path") |
| rádio no Brasil | transmissor precisa de homologação da Anatel, também para uso próprio | módulo homologado, com o número anotado; antes de vender, confirmar o produto com um organismo de certificação |
| calor | peça que alguém toca acima de 50 °C, ou perto de plástico | refazer a conta, trocar a peça, afastar |

Se o projeto toca numa linha destas, ela abre a entrega.

## Qual caminho

| Situação | Faça | Não faça |
|---|---|---|
| provar a ideia, uma unidade | placa de desenvolvimento e módulos, com tabela de ligações | placa própria |
| dez unidades, uso em casa | placa simples que recebe os módulos por encaixe | chip solto, antena própria |
| produto | módulo de rádio homologado, fonte própria, placa revista por outra pessoa | copiar a placa de desenvolvimento inteira |
| já existe projeto KiCad | editar o que existe e conferir com `kicad-cli` | recomeçar em outra ferramenta |

## Contas

Grave pelo `bash` um script em `.scratch/` (`write_file` não alcança a pasta), com as entradas no topo, e copie a tabela
para `hw/esquematico/energia.md`.

| Conta | Fórmula | Exemplo |
|---|---|---|
| fonte de um trilho | soma dos picos simultâneos × 1,3 | rádio 355 + sensor 20 = 375 mA; × 1,3 = 488; fonte de 500 mA ou mais |
| calor do regulador linear | P = (Ventra − Vsai) × I | (5 − 3,3) × 0,12 = 0,20 W |
| temperatura da peça | T = Tambiente + P × θJA | 50 + 0,20 × 90 = 68 °C; compare com o limite da folha |
| sobra do regulador | Ventra mínima − queda máxima ≥ Vsai | bateria a 3,4 V com queda de 0,3 dá 3,1: não segura 3,3 V |
| transistor ligado | P = I² × R, com R garantida na tensão do gate e a quente (× 1,5) | 3² × 0,03 × 1,5 = 0,41 W |
| resistor de LED | R = (Vpino − VLED) / I | (3,3 − 2,0) / 0,005 = 260; use 270 Ω |
| divisor de tensão | Vsai = Ventra × R2 / (R1 + R2) | 5 × 2 / (1 + 2) = 3,33 V |
| pull-up de I2C, mínimo | (V − 0,4) / 3 mA | 967 Ω em 3,3 V |
| pull-up de I2C, máximo | tempo de subida / (0,8473 × capacitância) | 100 pF: 11,8 kΩ a 100 kHz (1.000 ns), 3,5 kΩ a 400 kHz (300 ns) |
| corrente média com sono | (tativo × Iativo + tsono × Isono) / total | 8 s a 80 mA e 592 s a 20 µA: 1,09 mA |
| duração da bateria | capacidade × 0,8 / média | 2.000 × 0,8 / 1,09 = 1.468 h, uns 61 dias: estimativa |

- Pico é o da folha, com o rádio transmitindo. Motor parado puxa de 3 a 10 vezes a corrente de trabalho: meça ou leia a corrente
  de travamento.
- θJA da folha supõe uma placa de teste com muito cobre. Na placa pequena é pior: deixe 30 °C de sobra.
- Na duração da bateria entram o regulador, o LED da placa e o conversor USB, que gastam mesmo dormindo. Placa de desenvolvimento
  costuma ficar em miliampères, não em microampères.

## Folha de dados

1. Ache o código exato da peça, com o sufixo do encapsulamento. A folha vem do site do fabricante; loja serve para estoque.
2. `curl -fL --create-dirs -o hw/datasheets/<peca>.pdf "<endereço>"` abre pedido de permissão. Depois, `head -c 5 <arquivo>`
   tem de dizer `%PDF-`: loja costuma devolver uma página de bloqueio com nome de PDF.
3. `pdftotext -layout hw/datasheets/<peca>.pdf .scratch/<peca>.txt`. Cada quebra de página é um `\f`:
   `awk -v RS='\f' '/Pin/{print "pagina " NR}' .scratch/<peca>.txt` diz a página. Sem `pdftotext`, peça à pessoa a página ou marque "a conferir".
4. Leia, nesta ordem: pinos do encapsulamento escolhido, faixa recomendada de operação, curva ou tabela na sua tensão, circuito de
   aplicação, errata.
5. Pinagem desenhada como figura não sai no texto. Se a tabela de pinos não traz o número, diga que falta olhar a figura da página
   tal.

| Coluna da folha | Use para | Não use para |
|---|---|---|
| Absolute Maximum Ratings | saber o que destrói | escolher tensão de trabalho |
| Recommended Operating Conditions | tensão, corrente e temperatura do projeto | |
| Typical | estimar bateria | garantir limite |
| Min / Max | garantir limite | |

## Pinos dos ESP32

| | ESP32 | S3 | C3 | C6 |
|---|---|---|---|---|
| decidem a partida | 0, 2, 5, 12, 15 | 0, 3, 45, 46 | 2, 8, 9 | 8, 9, 15, MTMS (4), MTDI (5) |
| ocupados pela memória | 6 a 11 | 26 a 32; com memória octal, também 33 a 37 | 12 a 17 | 24 a 30 |
| USB nativo | não tem | 19 e 20 | 18 e 19 | 12 e 13 |
| cuidado | 34 a 39 só entram, sem pull-up; 12 alto ao ligar impede a partida; 16 e 17 são da PSRAM no WROVER; 1 e 3, da serial de gravação | módulo com sufixo R8 perde 35 a 37 | poucos pinos: conte antes | |

- Pino de partida só para o que não puxa o nível ao ligar. Botão, LED e transistor puxam.
- Analógico: use ADC1. No ESP32, S2 e S3, o ADC2 disputa com o Wi-Fi.
- `CHIP_PU` (EN) nunca solto: 10 kΩ para 3,3 V e 1 µF para o terra, como ponto de partida.
- A placa de desenvolvimento já usa alguns pinos (LED, botão, serial, sensor). Abra o esquema daquela placa, não o do chip.

## Os arquivos

`hw/esquematico/pinos.md`, que o firmware lê:
```markdown
| pino | sinal | direção | ativo em | ao ligar | por que este pino |
|---|---|---|---|---|---|
| GPIO25 | BOMBA | saída | alto | baixo, por 10 kΩ ao terra | não é de partida |
| GPIO34 | UMIDADE | entrada analógica | | | ADC1, só entrada |
```
`hw/esquematico/ligacoes.md`: `de`, `para`, `sinal`, `tensão`, `observação`. Uma linha por fio, com o nome do pino da peça e o
número. `hw/bom.csv`: `referencia,peca,quantidade,fabricante,codigo,encapsulamento,folha,alternativa,conferido_em`. As três
primeiras colunas ficam nessa ordem. `hw/esquematico/a-conferir.md`: o que falta, de que peça, e o que trava enquanto falta.

## Blocos que se repetem

- **Entrada de energia:** conector, fusível (rearmável serve em baixa corrente), proteção contra inversão, proteção contra surto,
  capacitor. Fusível acima da corrente de trabalho e abaixo da que o fio e a trilha aguentam.
- **Conector que a pessoa toca:** proteção contra descarga (ESD) junto dele, antes de o sinal chegar ao chip.
- **USB-C só para receber energia:** um resistor de 5,1 kΩ em CC1 e outro em CC2, cada um ao terra. Um só para os dois, ou nenhum,
  e alguns cabos não ligam.
- **Regulador:** capacitores do valor e do tipo da folha, perto dos pinos. Módulo ESP32: 10 µF e 0,1 µF junto ao 3,3 V.
- **Carga com transistor N:** 100 Ω em série no gate, 10 kΩ do gate ao terra, carga entre o positivo e o dreno, diodo sobre motor,
  relé e bomba com a faixa no positivo. O diodo aguenta a corrente da carga.
- **Sinal de 5 V num pino de 3,3 V:** divisor de 1 kΩ e 2 kΩ para sinal lento; conversor de nível para barramento. Pino de ESP32
  não aceita 5 V.
- **Saída de 3,3 V para entrada de 5 V:** confira a tensão mínima de nível alto na folha. Fita endereçável costuma pedir 3,5 V:
  conversor da família HCT.
- **Botão:** ao terra, com pull-up. Fio com mais de um palmo pede resistor externo e um capacitor pequeno.
- **I2C:** um par de pull-up no barramento todo. Vários módulos já trazem o deles, e em paralelo o valor cai: some antes de pôr
  mais. Dois endereços iguais não convivem.
- **Medir bateria:** divisor de valor alto (centenas de kΩ) com 0,1 µF na entrada do pino, para não gastar a bateria nem errar a
  leitura.
- **Terras:** todos os terras se encontram. A corrente do motor volta à fonte por um caminho próprio, não por baixo do sensor.

## Armadilhas

| O que se faz por hábito | O que vale | Como se descobre |
|---|---|---|
| alimentar servo ou fita pelo 5 V da placa | fonte própria, terra comum | a placa reinicia quando o motor parte |
| relé de módulo de 5 V direto no pino | conferir em que nível ele liga e quanto puxa | liga sozinho quando o chip reinicia |
| comparar VGS(th) com 3,3 V | resistência garantida a 2,5 V, na tabela | transistor quente |
| capacitor cerâmico pelo valor escrito | cerâmico perde metade ou mais perto da tensão máxima: escolha o dobro da tensão | regulador oscila |
| sensor de umidade resistivo sempre ligado | capacitivo, ou ligar só na leitura | corrói em semanas |
| duas fontes ligadas juntas (USB e bateria) | diodo ou chave de seleção | uma carrega a outra |
| peça ótima que ninguém vende aqui | três lojas com data, ou uma alternativa de mesma pinagem | |

## Como conferir
- Script de energia rodado, e nenhum trilho acima de 77% da capacidade da fonte, que é a folga de 30%.
- `cut -d'|' -f2 hw/esquematico/pinos.md | sort | uniq -d` só pode voltar vazio, fora a linha em branco: nenhum pino repetido.
- Todo sinal de `pinos.md` aparece em `ligacoes.md`, e o contrário.
- Cada linha de `ligacoes.md` tem a mesma tensão nos dois lados, ou diz quem converte.
- Para cada saída, a resposta escrita: em que estado fica sem programa?
- `grep -rn "a conferir" hw/` entra inteiro na entrega.

Conferido em 25/12/2026.
