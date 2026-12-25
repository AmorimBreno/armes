---
name: guia-firmware
description: Chamadas do ESP-IDF e do Arduino que mudaram, estado seguro, watchdog, tarefas, sono, rede, atualização a distância e segredos no microcontrolador. Carregue antes de escrever ou revisar código para ESP32 ou outro chip.
---
# Firmware

Cobre como escrever. Não cobre testar, simular e o roteiro da bancada, que são do `guia-firmware-prova`; nem pino, fonte e peça,
do `guia-hardware`.

O foco é ESP32. As decisões valem para qualquer chip; os nomes, não.

## O que usar

| Preciso de | Use | Não use quando | Licença |
|---|---|---|---|
| base de produto em ESP32 | ESP-IDF, versão em suporte pleno | é o primeiro protótipo de alguém | Apache-2.0 |
| protótipo | Arduino-ESP32 pelo PlatformIO | cada microampère conta | LGPL-2.1 |
| MQTT no ESP-IDF | `espressif/mqtt`, por `idf.py add-dependency` | | Apache-2.0 |
| MQTT no Arduino | `256dpi/arduino-mqtt` | `PubSubClient` já está no projeto e funciona | MIT |
| JSON no ESP-IDF | `espressif/cjson`, por `idf.py add-dependency` | são dois números: `snprintf` | MIT |
| Bluetooth de baixo consumo no Arduino | `h2zero/NimBLE-Arduino` | precisa de áudio ou Bluetooth clássico | Apache-2.0 |
| chips de vários fabricantes | Zephyr | é só ESP32 | Apache-2.0 |
| Rust | `esp-hal`, com `embassy-executor` | a pessoa não pediu Rust | MIT ou Apache-2.0 |

Fixe a versão da plataforma, do framework e de cada biblioteca. `platform = espressif32` sem número muda sozinho e quebra a
compilação daqui a seis meses.

## O que mudou de nome

| O que se escreve de memória | O que vale | A partir de |
|---|---|---|
| `ledcSetup` e `ledcAttachPin` | `ledcAttach(pino, freq, bits)` e `ledcWrite(pino, valor)` | Arduino-ESP32 3 |
| `ledcWrite(pino, 255)` para 100% em 8 bits | `ledcWrite(pino, 256)`; 255 já não é o máximo | Arduino-ESP32 4 |
| `wifi_provisioning`, `wifi_prov_*` | componente `espressif/network_provisioning`, `network_prov_*` | ESP-IDF 6 |
| `BLEDevice::init`, objetos por ponteiro | `BLE.begin()`, objetos por valor, `server.start()` | Arduino-ESP32 4 |
| `driver/adc.h`, `adc1_get_raw` | `esp_adc/adc_oneshot.h`, com calibração de `esp_adc/adc_cali.h` | removido no ESP-IDF 6 |
| `driver/mcpwm.h` | `driver/mcpwm_prelude.h` | removido no ESP-IDF 6 |
| `driver/i2c.h`, `i2c_cmd_link_create` | `driver/i2c_master.h`: `i2c_new_master_bus`, `i2c_master_bus_add_device`, `i2c_master_transmit_receive` com prazo | antigo em fim de vida |
| `mqtt_client.h` e `cJSON.h` já incluídos | componentes à parte | ESP-IDF 6 |
| `mbedtls_sha256`, `mbedtls_aes_*` direto | PSA Crypto (`psa_hash_compute`) | ESP-IDF 6 |
| `esptool.py write_flash` | `esptool write-flash` | esptool 5 |

Leia a versão do projeto antes. Os cabeçalhos instalados ficam fora da pasta do projeto, e o app não deixa abrir. Em dúvida,
compile um uso mínimo: nome que saiu falha com arquivo e linha. Ou abra a documentação dessa versão com `web_ler`.

## Receitas

### Lógica pura
Nenhum cabeçalho do fabricante. Tempo e leitura entram, decisão sai. Fica em `lib/logica/` no PlatformIO e em
`components/logica/` no ESP-IDF.
```c
// lib/logica/rega.h
#include <stdbool.h>
#include <stdint.h>
typedef struct { uint32_t desde_ms; bool ligada; } rega_t;
#define SEM_LEITURA (-1)
bool rega_passo(rega_t *r, uint32_t agora_ms, int umidade);

// lib/logica/rega.c
#include "rega.h"
bool rega_passo(rega_t *r, uint32_t agora_ms, int umidade) {
    const uint32_t passou = agora_ms - r->desde_ms;   // sem sinal: certo mesmo quando o contador volta a zero, em 49 dias
    bool quer;
    if (umidade < 0 || umidade > 100) quer = false;             // sensor calado ou impossível: para já
    else if (r->ligada) quer = umidade < 45 && passou < 60000;  // para no alvo ou em 60 s
    else quer = umidade < 30 && passou >= 300000;               // só volta depois de 5 min, inclusive ao ligar
    if (quer != r->ligada) { r->ligada = quer; r->desde_ms = agora_ms; }
    return quer;
}
```

### Estado seguro
- A primeira linha do programa põe as saídas em repouso: escreva o nível antes de configurar o pino como saída, para não haver
  pulso.
- Entre o reinício e essa linha quem segura é o resistor da placa. Se a tabela de pinos não mostra esse resistor, avise em
  `pendente`.
- No sono profundo, pino comum solta. Para segurar: `gpio_hold_en(pino)` e `gpio_deep_sleep_hold_en()`; ao acordar,
  `gpio_hold_dis`.
- Saída perigosa tem corte por tempo fora do laço principal, num timer próprio. Se a tarefa trava, ele desliga assim mesmo.

### Watchdog que reinicia
No ESP-IDF, por padrão ele só vigia as tarefas ociosas e só imprime um aviso. Em `sdkconfig.defaults`:
```ini
CONFIG_ESP_TASK_WDT_PANIC=y
CONFIG_ESP_TASK_WDT_TIMEOUT_S=10
```
Na tarefa do aplicativo, `esp_task_wdt_add(NULL)` uma vez, e `esp_task_wdt_reset()` só no fim de uma volta completa e certa.
Alimentar dentro de um timer, ou em vários pontos, anula a proteção. Prazo do watchdog maior que a soma dos prazos de uma volta.

Ao ligar, grave e mande `esp_reset_reason()`:

| Motivo | Costuma ser | Vá para |
|---|---|---|
| `ESP_RST_BROWNOUT` | fonte fraca no pico do rádio ou do motor | hardware: não desligue o detector |
| `ESP_RST_TASK_WDT`, `ESP_RST_INT_WDT` | laço sem saída, interrupção longa | o registro diz a tarefa |
| `ESP_RST_PANIC` | ponteiro ruim, pilha estourada | `idf.py monitor` traduz o endereço para arquivo e linha |
| `ESP_RST_DEEPSLEEP` | acordou, tudo certo | |
| `ESP_RST_POWERON` sem ninguém mexer | mau contato, bateria no fim | hardware |

### Tarefas e interrupções
- Uma tarefa só, com um laço de estados, até haver motivo: algo que não pode atrasar enquanto a rede demora.
- Pilha no ESP-IDF é em bytes, não em palavras. Comece com 4096, meça com `uxTaskGetStackHighWaterMark(NULL)` depois do pior
  caminho (TLS, JSON) e deixe folga de 25%.
- Interrupção faz uma coisa: avisar a tarefa, com função terminada em `FromISR`. Nada de `printf`, espera, I2C ou alocação ali.
- Dado de duas tarefas passa por fila, ou por mutex com prazo. `volatile` não protege nada maior que uma leitura simples.
- Texto e bloco de tamanho variável: buffer fixo com limite conferido. Alocar e soltar para sempre pica a memória, e o aparelho
  cai em semanas. Registre `esp_get_minimum_free_heap_size()` de hora em hora.

### Sensor
- Prazo em toda leitura, 2 ou 3 tentativas, e então "sem leitura", que é um valor próprio, diferente de zero.
- Fio solto em entrada analógica não dá erro, dá um número qualquer: resistor que o puxa para fora da faixa e recusa do
  valor cru implausível.
- Escala, sinal e ordem dos bytes: um teste com o exemplo numérico que a folha de dados traz.
- Valor solto fora da curva: mediana de 3 ou 5. Média arrasta o erro.
- I2C preso, com o dado em zero: `i2c_master_bus_reset`, e conte quantas vezes aconteceu.
- Analógico no ESP32, S2 e S3: ADC1, porque o ADC2 falha com o Wi-Fi ligado. Guarde a calibração de seco e molhado, não a tensão.

### Rede
- O aparelho cumpre a função sem rede. Leitura que não saiu vai para uma fila de tamanho fixo, que descarta a mais velha e conta
  quantas descartou.
- Reconectar: 1 s, 2, 4, até 5 min, com sorteio de 20% para uma rua inteira não voltar junta depois de uma queda de luz.
- TLS com conferência do certificado (`esp_crt_bundle_attach` no ESP-IDF). `setInsecure()` do Arduino aceita qualquer servidor:
  não use.
- TLS precisa de hora certa: espere o SNTP com prazo, e trate a primeira ligação sem relógio.
- MQTT: última mensagem ("last will") para saber que caiu; identificador único por aparelho; comando que aciona algo não fica
  retido no servidor, senão ele se repete a cada reconexão. Comando traz validade, e o velho se ignora.

### Sono e bateria
- Sono profundo recomeça do `app_main`. O que precisa sobreviver vai em `RTC_DATA_ATTR`, e some quando falta energia.
- Ordem: acordar, ler, só então ligar o rádio, mandar, dormir. Prazo total por ciclo: sem rede em 10 s, dorme e tenta na próxima.
- Não aumente o ritmo quando falha: rede fora do ar por um dia não pode acabar com a bateria.
- A conta de autonomia sai de estado, corrente e tempo. É estimativa até alguém medir a placa.

### Memória permanente
A flash aguenta da ordem de cem mil gravações por setor. Grave quando mudar e estabilizar, não a cada leitura. Guarde número de
versão junto da configuração: a atualização vai ler dado gravado pelo programa antigo. Valor corrompido ou ausente cai num padrão
seguro, e isso é registrado.

### Atualização a distância
```ini
CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y
CONFIG_PARTITION_TABLE_TWO_OTA=y
CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE=y
```
1. Confira o tamanho da flash do módulo na tabela de peças. As duas partições entram na primeira gravação por cabo. Mudar a tabela
   depois exige cabo de novo.
2. Baixe por HTTPS com o certificado conferido. Antes de gravar, confira versão e modelo do aparelho.
3. No primeiro início da imagem nova: sensor responde, rede volta. Só então `esp_ota_mark_app_valid_cancel_rollback()`. Se algo
   falhar, `esp_ota_mark_app_invalid_rollback_and_reboot()`. Reinício sem confirmação volta à anterior sozinho.
4. Autoteste curto: queda de luz no meio dele também desfaz a atualização.
5. Nada de atualizar com bateria baixa ou com a saída acionada.

Fusível interno (eFuse), partida segura e criptografia da flash não têm volta: erro ali inutiliza a placa. Só com pedido claro, e
avisando antes.

### Segredos
Senha de Wi-Fi e chave do servidor entram no aparelho pelo provisionamento e ficam na NVS. Constante no código e valor em
`sdkconfig` vão dentro do arquivo `.bin`, que qualquer um lê com `strings`. Uma chave por aparelho: se um vaza, troca-se um. O
registro serial não mostra nenhuma delas.

## Como conferir
- `grep -rnE "while ?\(!|portMAX_DELAY|delay\([0-9]{4,}" <pasta do código>`: cada resultado tem prazo por outro caminho, ou se
  conserta.
- `grep -rnE "ssid|password|senha|token" <pasta do código>`: nenhum valor, só nomes.
- `idf.py build` ou `pio run` sem avisos; `idf.py size` ou o fim do `pio run` dá flash e RAM. A imagem cabe em menos de 85% da
  partição.
- `CONFIG_ESP_TASK_WDT_PANIC=y` aparece no `sdkconfig` gerado, e não só no `.defaults`: se o `sdkconfig` já existia, o padrão novo
  não entra.

Conferido em 25/12/2026.
