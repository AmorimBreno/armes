---
name: guia-firmware-prova
description: Testar a lógica do aparelho no computador, simular o chip com entradas que mudam, investigar travamento e escrever o roteiro da bancada. Carregue antes de testar firmware, de simular ou de dizer que ele funciona.
---
# Provar o firmware sem a placa, e com ela

Cobre teste no computador, simulação, defeito em campo e bancada. Não cobre como escrever o código, que é do `guia-firmware`.

## O que cada prova mostra

| Prova | Mostra | Não mostra |
|---|---|---|
| compilar sem avisos | cabe e os tipos batem | que faz o certo |
| lógica no computador | decisão certa para cada entrada, inclusive as ruins | tempo real, chip, elétrica |
| emulador do chip | partida, tarefas, memória, watchdog | sensor de verdade, rádio, consumo |
| simulador com peças | pinos, botões, sensor mudando de valor | elétrica, ruído, corrente |
| placa na bancada | tudo, naquele exemplar e naquele dia | meses ligado: isso é uso piloto |

Comece pela mais barata. Quase todo defeito de regra morre na segunda linha.

## Lógica no computador

O teste é um programa comum, sem biblioteca. Escreva o esperado antes de rodar.
```c
// test/host/rega_teste.c
#include <stdio.h>
#include "rega.h"
static int falhas;
#define ESPERA(txt, quer, veio) do { bool obtido = (veio); if (obtido != (quer)) { falhas++; printf("FALHOU %s\n", txt); } } while (0)

int main(void) {
    rega_t r = {0};
    ESPERA("recém-ligado, seco: espera", false, rega_passo(&r, 1000, 10));
    ESPERA("5 min depois, seco: liga", true, rega_passo(&r, 300000, 10));
    ESPERA("entre 30 e 45: continua", true, rega_passo(&r, 330000, 40));
    ESPERA("sensor calou: para", false, rega_passo(&r, 331000, SEM_LEITURA));
    ESPERA("4 min 59,999 s parada: espera", false, rega_passo(&r, 630999, 10));
    ESPERA("5 min parada: liga", true, rega_passo(&r, 631000, 10));
    ESPERA("60 s ligada, ainda seco: para", false, rega_passo(&r, 691000, 10));
    rega_t v = { .desde_ms = UINT32_MAX - 1000, .ligada = true };
    ESPERA("contador virou, 1,5 s ligada: continua", true, rega_passo(&v, 500, 10));
    ESPERA("contador virou, 60 s ligada: para", false, rega_passo(&v, 58999, 10));
    printf("%d falhas\n", falhas);
    return falhas != 0;
}
```
`mkdir -p .scratch && cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -Ilib/logica -o .scratch/t lib/logica/rega.c test/host/rega_teste.c && .scratch/t`
(no ESP-IDF, troque `lib/logica` por `components/logica`).

- **Há compilador?** `command -v cc gcc clang`. No Windows costuma não haver nenhum. O caminho sem administrador é
  `py -m pip install ziglang` e depois `py -m ziglang cc` no lugar de `cc`, sem o `-fsanitize`. Baixa cerca de 100 MB e abre pedido de
  permissão. Recusado: a lógica fica escrita e o teste também, e a entrega diz que não rodou.
- **Projeto PlatformIO:** ambiente `native` com `test_framework = unity`, testes em `test/test_nome/`, e `pio test -e native`.
  Também precisa de compilador na máquina.
- **Depois de passar, estrague um limite** (`<` por `<=`) e veja falhar. Teste que não falha não prova.

Passe também uma sequência longa: um dia inteiro de leituras sorteadas, passo de 1 s, conferindo a cada volta que a saída nunca
ficou ligada além do máximo nem voltou antes do descanso. Regra que vale sempre acha o caso que ninguém pensou.

### Casos que todo aparelho tem
1. Leitura normal, nos dois lados de cada limite e exatamente nele.
2. Sensor calado, valor impossível, valor congelado por horas.
3. Rede que some no meio do envio; servidor que responde erro; resposta cortada.
4. Energia que volta no meio de cada estado, e dez reinícios seguidos.
5. Contador de tempo virando. Relógio sem hora certa.
6. Memória permanente vazia, e gravada pela versão anterior.
7. Dois comandos seguidos, repetidos e fora de ordem.

## Emulador e simulador

| Ferramenta | Comando | Serve para | Cuidado |
|---|---|---|---|
| QEMU da Espressif, com pytest | `pytest --embedded-services idf,qemu` (pacotes `pytest-embedded-idf` e `pytest-embedded-qemu`) | partida, tarefas, watchdog; roda no Windows | sem Wi-Fi nem sensor; `idf.py qemu monitor` é interativo e prende o terminal |
| `esp-emu` | `idf.py merge-bin && esp-emu --chip esp32c3 --firmware build/merged-binary.bin --exit-on "TESTES OK" --timeout 30s` | imagem real com Wi-Fi e I2C falso | linha de comando só em Linux e macOS; no Windows, pelo WSL |
| Wokwi | `wokwi-cli --scenario caso.yaml fw/sim` | sensor, botão e LED que mudam durante a execução | o firmware sobe para a nuvem deles: só com ok da pessoa; pede chave; 50 minutos grátis por 30 dias |

Cenário do Wokwi, em `fw/sim/`, ao lado de `wokwi.toml` e `diagram.json`. Os nomes saem do diagrama e da página da peça:
```yaml
version: 1
steps:
  - set-control: { part-id: dht, name: temperature, value: 18 }
  - delay: 3000ms
  - expect-pin: { part-id: esp, name: 2, value: 1 }   # aquecedor ligado
  - set-control: { part-id: dht, name: temperature, value: 22 }
  - delay: 3000ms
  - expect-pin: { part-id: esp, name: 2, value: 0 }   # desligou
```
Um cenário que nunca muda a entrada só repete o caminho feliz. Faça o programa imprimir uma linha final fixa ("TESTES OK") e
confira que ela apareceu, além do código de saída: o fim do prazo pode parecer sucesso.

**Prova do watchdog:** uma compilação de teste com um laço infinito acionado por comando. O esperado é reiniciar no prazo, com
`ESP_RST_TASK_WDT` registrado e a saída parada.

## Defeito em campo

1. Motivo do último reinício, tempo ligado, memória mínima, versão do programa. Se o aparelho não registra isso, este é o primeiro
   conserto.
2. Endereço no registro de queda vira linha: `idf.py monitor`, ou `xtensa-esp32-elf-addr2line -pfiaC -e build/app.elf <endereços>`
   (em chip RISC-V, `riscv32-esp-elf-addr2line`). Use o `.elf` da mesma compilação: guarde-o a cada versão publicada.
3. Monte a hipótese pelo momento:

| Quando cai | Suspeite de | Prove com |
|---|---|---|
| ao ligar motor ou rádio | fonte, fio fino, falta de capacitor | tensão no osciloscópio ou multímetro com mínimo; rodar com a carga desligada |
| depois de horas ou dias | memória que pica ou vaza | memória mínima registrada de hora em hora |
| quando a rede cai | espera sem prazo, reconexão dentro de retorno de chamada | desligar o roteador na bancada |
| só em um aparelho | solda, peça, flash | trocar a placa, com o mesmo programa |
| só em campo, nunca na mesa | temperatura, cabo longo, interferência | cabo igual ao real; hardware |
| logo após atualizar | dado gravado no formato antigo, partição | gravar a versão antiga, usar, atualizar |

Se o defeito some quando se põe um `printf`, é corrida ou tempo: não deixe o `printf` como conserto.

## Roteiro da bancada

Escreva em `fw/BANCADA.md`. Quem mede preenche a última coluna. Gravar a placa é da pessoa, ou sua só se o pedido mandar.
```markdown
| # | Faça | Meça | Deve dar | Deu |
|---|---|---|---|---|
| 1 | grave, com a carga desconectada | registro serial | versão, motivo do reinício, saídas paradas | |
| 2 | aperte reiniciar 5 vezes | pino da bomba | nunca sobe | |
| 3 | bomba ligada, solte o fio do sensor | tempo até parar | até 2 s | |
| 4 | desligue o roteador por 10 min | função principal | continua; reconecta em até 5 min | |
| 5 | corte a energia no meio de uma gravação | configuração | igual à de antes ou à nova | |
| 6 | deixe dormir | corrente na bateria | a da tabela de energia | |
| 7 | atualize com uma imagem que falha no autoteste | versão que sobe | a anterior | |
| 8 | 24 h ligado | memória mínima, reinícios | estável, zero | |
```
Cada linha tem número e prazo. "Testar o Wi-Fi" não é um passo.

## Como conferir
- A saída mostra os nomes dos casos ou a contagem, e o código de saída é 0. `echo $?` logo depois.
- A lógica não inclui nada do fabricante: `grep -rnE "#include [<\"](driver|esp_|freertos|Arduino)" lib/logica/` volta vazio.
- O que rodou no computador é o mesmo arquivo que vai para o chip, não uma cópia.
- Tudo o que não rodou está em `nao_conferido`, com a linha do roteiro que vai mostrar.

Conferido em 25/12/2026.
