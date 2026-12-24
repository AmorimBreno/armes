# Hardware e firmware: pesquisa para os especialistas `hardware` e `firmware`

Pesquisa de 24/12/2026, em fontes e documentação. Nenhuma ferramenta de eletrônica foi executada: nesta máquina não há KiCad, ESP-IDF, PlatformIO, Wokwi, ngspice. Há Python 3.14 pelo lançador `py`; `python` puro cai no atalho da Microsoft Store.

## 1. Resumo: o que muda nos prompts

1. Pino, limite e valor saem da folha de dados aberta, com página. Sem ela, "a conferir". Comparar com o símbolo da biblioteca é checagem circular.
2. ERC e DRC limpos provam consistência, não que a placa funciona. Sem `--exit-code-violations`, o `kicad-cli` não reprova o comando.
3. Compilar não é prova de firmware. A prova muda as entradas (normal, limite, falha) e confere cada saída.
4. O watchdog de tarefas do ESP-IDF, por padrão, só imprime aviso. As APIs de 2024 mudaram (ESP-IDF 6, Arduino 3 e 4, esptool 5).
5. Guia curto, escrito a partir de erros reais. Guia genérico gerado por IA pode piorar o resultado.
6. Rede elétrica, lítio e rádio têm limites fixos (seção 3).

## 2. Método

### Hardware
1. **Requisitos em números**: entrada, trilhos, corrente típica e de pico, temperatura, autonomia, tamanho, quem monta, o que se compra no Brasil. Sem isso não há como escolher peça.
2. **Blocos e árvore de energia**, com pico e dissipação por trilho.
3. **Peças**: módulo certificado antes de chip solto; folha de dados e errata baixadas para `hw/datasheets/`; MPN, encapsulamento e alternativa. Loja e folha de dados valem mais que a memória.
4. **Tabela única de pinos** antes das ligações. Modelos perdem a visão global e dão o mesmo pino a duas funções (HWE-Bench).
5. **Esquemático** a partir do circuito de referência do fabricante; cada desvio com motivo.
6. **Conferência**: ERC, contas, depois cada pino de CI contra o PDF. Simular só o que o SPICE responde (filtro, divisor, chaveamento, partida).
7. **Placa**: regras do fabricante escolhido, posição, roteamento, DRC com paridade, imagem renderizada olhada.
8. **Montagem e primeira energização**: medir trilhos antes de encaixar o que é caro, fonte com limite de corrente, valores esperados escritos.

### Firmware
1. Ler a tabela de pinos, a versão do framework fixada e o que o aparelho faz quando algo falha.
2. **Estado seguro primeiro**: saídas no boot, no reset e na perda de comunicação.
3. Separar a lógica (sem cabeçalho do fabricante) do acesso ao hardware, para testar no computador.
4. Fatias pequenas: compilar, testar a lógica, simular com estímulos, só então a placa.
5. Robustez: prazo em toda espera, tentativas com limite e recuo, reconexão, watchdog que reinicia, causa do reset registrada.
6. Energia e atualização desenhadas antes do código final: partições de OTA e sono profundo mudam a arquitetura.

## 3. Régua

### Hardware
| Item | Excelente |
|---|---|
| Pinagem de CI, transistor e conector | 100% conferida no PDF do MPN e encapsulamento exatos, com página. SOT-23 tem várias ordens de pinos |
| Fonte | soma dos picos com folga (30% é convenção proposta aqui). ESP32-S3: fonte de 3,3 V de pelo menos 500 mA (Espressif); o módulo WROOM-1 chega a 355 mA de pico em transmissão |
| Térmica do regulador | P = (Vin − Vout) × I e temperatura de junção calculadas |
| Entrada (ESP32-S3) | ao menos 10 µF e proteção ESD; 0,1 ou 1 µF junto aos pinos |
| Reset (ESP32-S3) | `CHIP_PU` nunca solto; 10 kΩ e 1 µF como ponto de partida |
| Pinos de partida | S3: GPIO0, 3, 45 e 46 sem carga que mude o nível no boot. C3: 2, 8 e 9. C6: 8, 9, 15, MTMS e MTDI. ESP32 clássico: 0, 2, 5, 12 e 15 (12 alto no boot põe a flash em 1,8 V, salvo eFuse); GPIO34 a 39 só entrada, sem pull-up interno |
| Pinos já ocupados pela memória | ESP32: 6 a 11. C3: 12 a 17. C6: 24 a 30. S3: 26 a 32; com PSRAM ou flash octal, também 33 a 37 (no WROOM-1 "R8" e "R16V", IO35 a 37 aparecem no módulo e não podem ser usados) |
| Analógico | preferir ADC1. S3: nos primeiros 5 ms após ligar, pino de ADC abaixo de 1,4 V ou acima de 2,0 V |
| I2C | pull-up externo; 2 a 5 kΩ usual, 1 a 10 kΩ de faixa; o interno não basta em alta velocidade. Conta (UM10204): Rp máx = tr / (0,8473 × Cb); Rp mín = (VDD − VOL) / IOL, com IOL de 3 mA até 400 kHz |
| USB-C como consumidor | um resistor de 5,1 kΩ em CC1 e outro em CC2 |
| Trilhas (guia S3) | alimentação principal de pelo menos 25 mil; plano de terra contínuo; 4 camadas recomendadas. USB: par de 90 Ω ±10% |
| Antena do módulo (guia S3) | na borda, com a antena para fora da placa-base; se não der, recortar a placa dos lados e embaixo; 15 mm livres em volta, contando a caixa |
| Fabricação | dentro das regras do fabricante (JLCPCB, 1 oz, 2 camadas, em 24/12/2026: trilha e espaço mínimos 0,10/0,10 mm; furo de via 0,15 mm, preferível 0,2; cobre a 0,2 mm da borda fresada; anel de furo metalizado recomendado 0,25 mm). Não projete no limite sem motivo |
| ERC e DRC | 0 erros; cada aviso ou exclusão com justificativa |
| Lista de materiais | referência, fabricante, MPN, encapsulamento, quantidade, folha de dados, alternativa, data da conferência de estoque |

### Firmware
| Item | Excelente |
|---|---|
| Versões | plataforma, framework e bibliotecas fixadas |
| Compilação | sem avisos (o ESP-IDF 6 já trata os padrões como erro) |
| Testes da lógica | normal, limite e falha: sensor ausente, fora da faixa, rede que cai, religamento no meio |
| Watchdog | tarefas do aplicativo inscritas (`esp_task_wdt_add`; por padrão só as ociosas são vigiadas) e `CONFIG_ESP_TASK_WDT_PANIC` ligado, se o aparelho trabalha sozinho |
| Pilha | no ESP-IDF é em **bytes**; folga medida com `uxTaskGetStackHighWaterMark` |
| OTA | duas partições, `CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE` (vem desligado), autoteste e só então `esp_ota_mark_app_valid_cancel_rollback`; imagem assinada |
| Energia | tabela estado × corrente × tempo; autonomia é estimativa até ser medida |
| Segredos | nenhum no código versionado |

### Limites de segurança (valem para os dois)
- **Rede elétrica (127/220 V):** o agente não projeta nem roteia circuito na tensão da rede. Usa fonte fechada certificada com saída em baixa tensão; para chavear carga, produto pronto certificado instalado por eletricista. Acima de 60 V CC ou 30 V eficazes (limite ES1 da IEC 62368-1), pessoa qualificada.
- **Lítio:** célula ou pacote com proteção; CI carregador com término; carga só entre 0 e 45 °C (ou o que a folha da célula disser), com NTC quando houver calor ou frio; circuito de compartilhamento de carga se o aparelho funciona carregando (AN1149); série ou paralelo de células avulsas exige gente qualificada.
- **Rádio no Brasil:** usar módulo com homologação Anatel. A homologação é exigida para **usar** e para vender (Res. 715/2019, art. 55), e o uso próprio também passa por ela (art. 20, III). A frase "Incorpora produto homologado pela Anatel sob número XXXXX" vale para o produto final que não é, ele mesmo, passível de homologação. O módulo não libera o produto sozinho: antes de vender, confirmar o enquadramento com um organismo de certificação.
- **Com ok do usuário:** gravar ou apagar placa real, mexer em atuador, encomendar. **Irreversível, avisar antes:** eFuse, secure boot, criptografia de flash.

## 4. Bibliotecas e ferramentas

| Nome | Pacote ou endereço | Para que serve | Quando não usar | Licença | Última versão |
|---|---|---|---|---|---|
| KiCad e `kicad-cli` | `KiCad.KiCad` (winget) | projeto, ERC, DRC, exportar | criar placa só pela CLI: não há comando que leve o esquemático à placa nem que roteie | GPL-3.0 | 10.0.9, 12/2026 |
| SKiDL | `skidl` (PyPI) | circuito em Python; netlist e esquemático KiCad 10; ERC próprio | sem Python e bibliotecas do KiCad | MIT | 3.1.0, 20/12/2026 |
| tscircuit | `tscircuit`, `@tscircuit/cli` (npm; comando `tsci`) | circuito em TSX, roteador, checagens | placa crítica, RF, rede elétrica; versão 0.0.x, com publicação diária: fixar a versão | MIT | 0.0.3389, 24/12/2026; CLI 0.1.2516 |
| atopile | `atopile` (PyPI) | linguagem `ato` | **não adotar**: repositório público sem envio desde 14/10/2026 (os autores dizem que está desatualizado) e a 0.16 foi levada ao navegador, com IDE e agente fechados; o PyPI segue na 0.15 | MIT (0.15) | 0.15.9, 12/09/2026 |
| ngspice | ngspice.sourceforge.io | simulação analógica em lote | comportamento de CI sem modelo SPICE | BSD modificada | 47, 11/08/2026 |
| KiKit / iBOM | `KiKit`; `InteractiveHtmlBom` | painelizar; guia visual de montagem | placa única simples | MIT | 1.8.1, 05/08/2026; 2.13.0, 20/12/2026 |
| Freerouting | freerouting/freerouting | autorroteamento | potência, RF, sem revisão humana | GPL-3.0 | 2.6.0, 25/11/2026 |
| ESP-IDF | espressif/esp-idf | SDK oficial | protótipo simples de iniciante | Apache-2.0 | 6.1.1, 16/11/2026 (5.5.7, 16/12/2026) |
| Arduino-ESP32 | espressif/arduino-esp32 | prototipagem | controle fino de energia e partida | LGPL-2.1 | 4.0.0, 19/11/2026 |
| arduino-cli | arduino/arduino-cli | compilar e gravar por texto | projeto já em PlatformIO | GPL-3.0 | 1.6.1, 17/12/2026 |
| PlatformIO | `platformio` + `espressif32` | build e testes por `platformio.ini` | chip muito novo sem suporte | Apache-2.0 | Core 6.2.0; plataforma 9.0.0, 30/11/2026 |
| pioarduino | pioarduino/platform-espressif32 | plataforma da comunidade | quando a oficial atende: a 9.0.0 já traz Arduino 4.0.0 e ESP-IDF 6.1.1, com C5 e H2 iniciais | Apache-2.0 | 61.04.00, 19/11/2026 |
| Zephyr | zephyrproject-rtos/zephyr | vários fabricantes, devicetree | projeto pequeno só ESP32 | Apache-2.0 | 4.5.1, 17/12/2026; LTS 3.7 (até 07/2029; a próxima está prevista para a 4.6, 04/2027) |
| esp-hal / Embassy | crates `esp-hal`, `embassy-executor` | Rust `no_std` assíncrono | usuário não quer Rust; parte das APIs exige `unstable` | MIT ou Apache-2.0 | 1.3.0, 08/12/2026; 0.10.0 |
| probe-rs, espflash | crates `probe-rs-tools`, `espflash` | gravar e depurar Rust | fora de Rust | MIT ou Apache-2.0 | 0.32.0; 4.7.0 |
| esptool | `esptool` (PyPI) | gravação serial | `idf.py` ou `pio` já fazem | GPL-2.0+ | 5.7.0, 24/11/2026 |
| Unity | ThrowTheSwitch/Unity | testes em C | | MIT | 2.7.0, 16/07/2026 |
| pytest-embedded | `pytest-embedded-idf` | testes na placa ou QEMU | sem alvo | MIT (exemplos em CC0) | 2.12.0, 04/12/2026 |
| QEMU da Espressif | `idf_tools.py install qemu-xtensa qemu-riscv32` | emular, com binário para Windows | Wi-Fi e sensores | GPL-2.0 | esp-develop-9.2.2-20261109 |
| esp-emu | espressif/esp-emulator | imagem real com Wi-Fi, BLE, I2C falso, `--exit-on` | linha de comando no Windows nativo (só Linux e macOS com Apple Silicon; no Windows, WSL ou o navegador, que não envia o firmware) | Apache-2.0 | 1.6.0, 16/12/2026 |
| Wokwi CLI | wokwi/wokwi-cli | sensores, botões, cenários YAML | firmware que não pode sair da máquina: a simulação é na nuvem; grátis 50 min por 30 dias | CLI MIT; serviço pago | 0.29.1, 23/10/2026 |
| MQTT | `espressif/mqtt` (componente); Arduino: `256dpi/arduino-mqtt` | MQTT e TLS | evitar PubSubClient em projeto novo (sem release desde 2020) | Apache-2.0; MIT | 1.2.0, 15/12/2026; 2.6.0, 18/11/2026 |
| NimBLE-Arduino | h2zero/NimBLE-Arduino | BLE leve | Bluetooth clássico | Apache-2.0 | 2.6.1, 21/12/2026 |
| MCUboot | mcu-tools/mcuboot | bootloader seguro (Zephyr) | ESP-IDF já tem o seu | Apache-2.0 | 2.4.0, 23/04/2026 |

**Padrões por caso**
- **Circuito:** tabela de ligações e `bom.csv` sempre. Projeto KiCad existente: editar os arquivos e conferir com `kicad-cli`. Projeto novo em KiCad: SKiDL, se houver Python. tscircuit quando o usuário quer circuito em código. Protótipo de iniciante: placa de desenvolvimento e módulos, sem PCB.
- **Firmware:** projeto existente mantém framework e versão. Produto ESP32: ESP-IDF 6.x, numa versão em período "Service" (12 meses; suporte total de 30). Protótipo: Arduino via PlatformIO. Zephyr ou Rust só a pedido ou por requisito.
- **Simulação:** lógica no computador; QEMU ou esp-emu (WSL) para o sistema; Wokwi para sensores; placa para energia, rádio e temporização. O alvo `linux` do ESP-IDF é experimental e não roda no Windows nativo.

## 5. MCPs e linhas de comando

| Servidor | Como ligar | Quem mantém | Observação |
|---|---|---|---|
| ESP-IDF Tools | `eim run "idf.py mcp-server"` (stdio) | Espressif | na 6.1.1: compilar, definir chip, gravar, criar, limpar; `monitor_device` só no `master`. Pede EIM 0.8.1+, ESP-IDF 6.0+ com o recurso `mcp` e `IDF_MCP_WORKSPACE_FOLDER`. Grava placa: pedir ok |
| Documentação Espressif | `https://mcp.espressif.com/docs` (HTTP) | Espressif | busca na documentação; exige login GitHub ou WeChat; 40 consultas por hora, 200 por dia |
| Wokwi | `wokwi-cli mcp`, `WOKWI_CLI_TOKEN` | Wokwi | experimental |
| PlatformIO | `uvx platformio.mcp` | powerdragonfire (terceiro, pequeno) | MIT, 0.9.0, 44 ferramentas, Python 3.12+. **Não indicar por padrão**: `pio` pelo terminal cobre o uso |
| KiCad | mixelpixx/KiCAD-MCP-Server (MIT, 2.10.0); `kicad-mcp-pro` (AGPL) | terceiros | **não indicar por padrão** |

Sobre o KiCad: o autor de `ProductOfAmerica/mcp-server-kicad` comparou o MCP dele com o Claude Code sem plugin, com o mesmo modelo: em 18 edições (6 tarefas, 3 vezes cada), 18 certas sem ele e 3 com ele; na sessão longa os dois acertaram tudo, e a dele gastou cerca de 1,8 vez mais contexto. Pôs o projeto em manutenção. É um teste pequeno, num único desenho, mas indica: `bash` + `kicad-cli` primeiro.

Comandos sem MCP: `kicad-cli`, `idf.py`, `pio`, `arduino-cli`, `tsci`, `ngspice -b`, `wokwi-cli`, `esp-emu`, `pdftotext -layout` (presente no Git Bash desta máquina).

## 6. Skills e prompts públicos

| Endereço | Licença | O que aproveitar |
|---|---|---|
| aklofas/kicad-happy (3.0.3, 20/12/2026) | MIT | a melhor: proíbe "verificado" sem folha de dados, contrato de revisão completa; 11 skills (KiCad, SPICE, EMC, folhas de dados, lojas), scripts em Python 3.10 sem dependências. Candidata a skill externa |
| tscircuit/skill | MIT | ordem das checagens e "olhe as imagens geradas". Ignorar a linha que manda relevar erros de DRC no desenvolvimento |
| wokwi/skills | MIT | quatro skills curtas: build, depuração, vazamento de memória, tela. Exigem token |
| beriberikix/zephyr-agent-skills | Apache-2.0 | pastas por tema, se entrar Zephyr; sem envio desde 05/2026 |
| espressif/skills | Apache-2.0 | vazio em `skills/` hoje; acompanhar |

Qualidade das skills não testada.

## 7. Vícios de modelo e o que pedir

### Hardware
| Vício | No lugar |
|---|---|
| Pinagem e máximos de memória | PDF do MPN exato, com página, ou "a conferir" |
| "Conferido" porque bate com o símbolo | conferir no PDF; símbolo errado passa em ERC e DRC |
| "Máximo absoluto" usado como faixa de operação | usar "recommended operating conditions" |
| Mesmo pino em duas funções | tabela única de pinos, revisada no fim |
| Só corrente média | pico, inrush e térmica |
| "DRC passou" sem `--exit-code-violations` | código de saída e relatório JSON |
| Calar erro com exclusão ou flag | corrigir, ou justificar e contar |
| Placa autorroteada dada como pronta | listar o que um humano revisa |
| Preço e estoque inventados | consultar com data, ou "não consultado" |

### Firmware
| Vício | No lugar |
|---|---|
| Driver legado: ADC e MCPWM removidos no ESP-IDF 6; `driver/i2c.h` em fim de vida | `esp_adc/...`, `driver/i2c_master.h`; ler a versão do projeto |
| MQTT e cJSON "embutidos" | `idf.py add-dependency espressif/mqtt` e `espressif/cjson` |
| `ledcSetup`, `ledcAttachPin` | `ledcAttach` (desde Arduino 3.0) |
| `esptool.py write_flash` | `esptool write-flash` (v5; `--verify` virou obsoleto) |
| BLE do Arduino com `BLEDevice::init` e ponteiros | no Arduino 4: `BLE.begin()`, objetos por valor, `server.start()` explícito |
| Criptografia `mbedtls_*` direta | PSA Crypto: o ESP-IDF 6 usa Mbed TLS 4, que removeu a maior parte da API antiga |
| Pilha contada em palavras | bytes no ESP-IDF |
| "Watchdog ligado" que só avisa | pânico habilitado e teste que o dispara |
| "Compilou, está pronto" | estímulos e asserções: no EmbedGym, 19,9% do que compilou falhou em execução |
| Log serial parado como prova | injetar entrada: no EmbedGym, o log sozinho somou 0,9 ponto; a interação, 4,9 a 14,7 por modelo |
| Só o caminho feliz; não ler a própria saída | esperado escrito antes; nas falhas restantes do EmbedGym, 43,1% tinham o erro visível e 34,9% só testaram entrada normal |
| Polaridade, endereço, máscara ou escala errados | um teste com valor conhecido da folha de dados para cada |

## 8. Exemplos

### Hardware
**Alimentação.** Fraco: "Use um AMS1117 3,3 V, ele dá conta do ESP32." Bom: "USB 5 V → LDO → 3V3. Pico: rádio 355 mA + sensor 20 mA = 375 mA; fonte mínima recomendada 500 mA. Dissipação média: 1,7 V × 120 mA = 0,2 W. θJA e queda mínima: a conferir na folha do MPN escolhido."

**Pinagem.** Fraco: "Q1 é um MOSFET N em SOT-23: gate 1, source 2, dreno 3." Bom: "Q1 = `<MPN>`, pinagem pela figura da p. N da folha em `hw/datasheets/`. Sem a folha, o símbolo fica marcado 'ordem dos pinos a conferir' e a placa não vai para fabricação."

**Conferência.** Fraco: "Rodei o ERC, está tudo certo." Bom: "`kicad-cli sch erc --severity-all --exit-code-violations` saiu 0. Isso cobre ligações, não valores. Conferi U1 e U2 contra as folhas; J3 não foi conferido."

### Firmware
**Sensor.** Fraco: `while (!sensor.ready()) delay(10);` Bom: espera com prazo de 200 ms, três tentativas com recuo, devolve erro; a saída vai ao estado seguro; há teste com sensor que nunca responde.

**Prova.** Fraco: "Compilou sem erros; o termostato funciona." Bom: "Cenário: 18 °C liga o relé; 22 °C desliga; 19,9 e 20,1 °C confirmam a histerese; leitura inválida desliga. Saída com código 0. Na placa falta: nível real do módulo de relé."

**OTA.** Fraco: "Baixa o binário e reinicia." Bom: "Rollback ligado; a imagem só é confirmada depois de ler o sensor e reconectar. Teste: imagem que trava no autoteste volta para a anterior."

## 9. Como conferir

```bash
# KiCad 10 (no Windows o executável costuma ficar fora do PATH)
kicad-cli sch erc --severity-all --format json --exit-code-violations -o hw/saida/erc.json hw/x.kicad_sch
kicad-cli pcb drc --schematic-parity --refill-zones --severity-all --format json --exit-code-violations -o hw/saida/drc.json hw/x.kicad_pcb
kicad-cli sch export netlist -o hw/saida/x.net hw/x.kicad_sch    # conferir rede a rede
kicad-cli pcb render -o hw/saida/topo.png hw/x.kicad_pcb         # olhar a imagem
# tscircuit
tsci check netlist && tsci check schematic-placement && tsci check placement && tsci build --pcb-png --schematic-png && tsci check shorts
# Firmware
idf.py build && idf.py size
idf.py qemu monitor       # interativo: não termina sozinho. Para agente, pytest com prazo:
pytest --embedded-services idf,qemu   # pacotes pytest-embedded-idf e pytest-embedded-qemu
idf.py merge-bin && esp-emu --chip esp32c3 --firmware build/merged-binary.bin --exit-on "TESTES OK" --timeout 30s
pio test -e native        # precisa de compilador no computador
wokwi-cli --scenario fw/test/caso.yaml .
```

Cenário do Wokwi (ajustar `part-id` ao `diagram.json`):
```yaml
version: 1
steps:
  - set-control: { part-id: dht, name: temperature, value: 18 }
  - delay: 3000ms
  - expect-pin: { part-id: esp, name: 2, value: 1 }   # relé ligado
```

`--exit-code-violations` devolve 5 quando há violação. Com `--severity-all`, avisos também contam. Cenários do Wokwi estão em alfa.

**Prova que vale:** comando, código de saída e trecho da saída. O que só se confere na placa vira lista com o valor esperado ("TP1: 3,3 V ± 5%"; "sono profundo: medir µA com o sensor ligado").

## 10. Proposta

Nos dois casos: `firmware` troca a skill `10-performance-resource-bounds` (de servidor) por guia próprio. `hardware` precisa de acesso à web (ou pedir ao `pesquisador`) para baixar folhas de dados; hoje não tem como.

### Prompt do `hardware`
> Você projeta a parte elétrica: o resultado é um circuito que outra pessoa monta sem adivinhar nada, com cada escolha justificada por número.
> **Como trabalhar:** requisitos em números; árvore de energia; peças com folha de dados em `hw/datasheets/`; tabela única de pinos; ligações a partir do circuito de referência; ERC e conferência pino a pino; só então placa; montagem e primeira energização.
> **Régua:** pino e limite com página, ou "a conferir" (símbolo de biblioteca não conta); pico somado com folga; térmica calculada; ERC e DRC com código de saída; MPN e alternativa.
> **Limites:** não projete circuito na tensão da rede; use fonte certificada. Lítio pede proteção, carregador e faixa de temperatura. Rádio pede módulo homologado na Anatel. Encomendar é decisão do usuário.
> **Entrega:** o que mudou, contas, comandos e saída, o que foi conferido no PDF, o que não foi, o que medir na placa, perguntas que mudam o produto.

### Guia `guia-hardware` (ampliar o atual)
Manter as listas de esquemático e placa; acrescentar: árvore de energia e térmica; pinos de partida e pinos ocupados pela memória, por chip ESP32; antena; USB-C; I2C; circuito de referência Espressif (link por chip); lítio; rede; Anatel; comandos da seção 9; regras do fabricante com data; lista de primeira energização. Separar `guia-energia-e-protecao` se passar de 120 linhas.

### Prompt do `firmware`
> Você escreve código que roda sozinho, longe de um depurador. Bom é o que falha de modo seguro e se recupera.
> **Como trabalhar:** leia a tabela de pinos e a versão fixada; defina o estado seguro; separe lógica de hardware; escreva o esperado, teste e simule mudando entradas; liste o que fica para a placa.
> **Régua:** sem avisos; prazo em toda espera; tentativas com limite; watchdog que reinicia; pilha em bytes e folga medida; OTA com rollback; nenhum segredo no repositório.
> **Escolhas:** projeto existente mantém a pilha. Novo: ESP-IDF para produto, Arduino para protótipo. Confira a API na versão do projeto antes de usar de memória.
> **Entrega:** comandos, código de saída, cenários rodados, tamanho de flash e RAM, pendências de bancada. Gravar placa só com ok.

### Guias
- `guia-firmware`: tabela de APIs que mudaram (seção 7), FreeRTOS e ISR (só `...FromISR`), watchdog, OTA, energia (causas de despertar; ADC2 disputa com o Wi-Fi em ESP32, S2 e S3), brownout como sintoma de fonte fraca, I2C/SPI/UART, MQTT e BLE.
- `guia-firmware-testes`: Unity no computador, QEMU, esp-emu, Wokwi, cenário com casos de limite e de falha.
- Cada item novo entra por um erro visto em compilação ou execução, em prosa curta. No IoT-SkillsBench, guias escritos por especialistas humanos resolveram 41 de 42 tarefas em ESP-IDF e em Zephyr; guias gerados por LLM não ajudaram de forma consistente (ESP-IDF caiu de 31/42 para 27/42). Os guias daqui são escritos por IA: medir com e sem.

### Elenco
Sugestão: criar `revisor-hardware` (lê, não grava, Extra ou acima). Critério do plano atendido: outro olhar. No HWE-Bench o melhor modelo testado (Claude Sonnet 4.5, já antigo) acertou o projeto completo em 8,15% das 300 tarefas, e revisar o próprio desenho tende a repetir a mesma suposição de pino.

## 11. Fontes

| Fonte | Sustenta |
|---|---|
| https://docs.kicad.org/10.0/en/cli/cli.html ; https://www.kicad.org/blog/2026/12/KiCad-10.0.9-Release/ | comandos, códigos, versão |
| https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/ | fonte, capacitores, reset, strapping, trilhas |
| https://documentation.espressif.com/esp32-s3-wroom-1_wroom-1u_datasheet_en.pdf | 355 mA de pico, 0,5 A mínimo |
| https://github.com/espressif/esp-idf (`docs/en` na tag v6.1.1; `SUPPORT_POLICY.md`; `tools/idf_py_actions`) | watchdog, OTA, pilha, I2C, ADC, brownout, migração 6.0, QEMU, host, MCP |
| https://developer.espressif.com/blog/2026/04/esp-idf-tools-mcp-server/ ; .../doc-mcp-server/ | MCPs da Espressif |
| https://github.com/espressif/arduino-esp32 (guias de migração) ; esptool `docs/en/migration-guide.rst` | APIs removidas |
| https://github.com/espressif/esp-emulator | emulador e opções |
| https://docs.wokwi.com/wokwi-ci/getting-started ; /automation-scenarios ; /mcp-support ; /agent-skills | nuvem, cotas, cenários |
| https://atopile.io/blog/atopile-v16 | situação do atopile |
| https://github.com/tscircuit/skill ; https://github.com/aklofas/kicad-happy | skills |
| https://github.com/ProductOfAmerica/mcp-server-kicad | comparação MCP × arquivos |
| https://arxiv.org/html/2611.21845 (EmbedGym, pré-print) | falhas em execução, valor do estímulo |
| https://arxiv.org/html/2603.19583 (IoT-SkillsBench, pré-print) | efeito dos guias |
| https://arxiv.org/html/2603.18102 (HWE-Bench, pré-print) | esquemáticos por LLM |
| https://ww1.microchip.com/downloads/en/AppNotes/01149c.pdf | compartilhamento de carga |
| https://www.ti.com/lit/pdf/SNOA995 ; https://batteryuniversity.com/article/bu-304b-making-lithium-ion-safe | temperatura e proteção do lítio |
| https://psu.deltaww.com/uploads_delta/69918fa69bcdcWhatistheDifferenceBetweenSELV,PELVandES1inACDCPowerSupplies.pdf | limites ES1 |
| https://documentation.espressif.com/esp32_c6_mini_1_anatel_certificate.pdf ; https://informacoes.anatel.gov.br/legislacao/resolucoes/2019/1350-resolucao-715 | Anatel; arts. 20 e 55 |
| https://www.nxp.com/docs/en/user-guide/UM10204.pdf | conta do pull-up I2C (seção 7.1) |
| https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/ (páginas esp32, esp32c3, esp32c6) | pinos de partida |
| https://www.ti.com/jp/lit/pdf/sdaa284 ; https://www.pcbway.com/blog/PCB_Design_Layout/USB_Type_C_Pinout_Why_Are_5_1K_Pull_Down_Resistors_Needed_7037c2b7.html | resistores de CC (fonte secundária) |
| https://jlcpcb.com/capabilities/pcb-capabilities ; https://ngspice.sourceforge.io/news.html ; API do GitHub, PyPI, npm, crates.io | limites de fabricação, versões, licenças |

### Não confirmado
- Nenhum comando da seção 9 foi executado; opções do `wokwi-cli` e do `tsci` vêm da documentação.
- Anatel: se o produto final com módulo homologado precisa de homologação própria depende do enquadramento; a regra (Ato 4088/2020) não foi lida. A Res. 715 vem sendo alterada (Res. 780/2025 e 792/2026).
- Distâncias de escoamento e isolação (IEC 62368-1, 60664-1), IEC 62133-2 e UN 38.3: não obtidos.
- Largura de trilha por IPC-2221: não obtida.
- Tolerância do resistor de CC no USB-C: norma não obtida; usar 1% atende às fontes vistas.
- Código de saída do `esp-emu` quando o prazo acaba sem o texto esperado: a documentação só garante 0 para `--exit-on`. Conferir também se o texto apareceu.
- No cenário do Wokwi, o nome do controle `temperature` e o `part-id` são ilustrativos.
- A folga de 30% na fonte e o limite de 120 linhas do guia são propostas minhas.
- Os números dos pré-prints são dos autores, com outros modelos; não há medição com os modelos do app.

## 12. Conferência

Segundo agente, 24/12/2026. Fontes: npm, PyPI, crates.io, API do GitHub, repositórios na tag citada e as páginas da seção 11. Nada foi executado.

- **Certo, sem mudança:** versões e existência dos pacotes e repositórios da seção 4; MCPs da Espressif, Wokwi, PlatformIO e KiCad; `kicad-cli` (opções, código 5, sem comando de sincronizar ou rotear); watchdog, rollback, ADC, MCPWM, I2C, MQTT, cJSON e pilha no ESP-IDF 6.1.1; `ledcAttach`; 355 mA e 0,5 A do WROOM-1; guia de hardware do S3; números de EmbedGym, IoT-SkillsBench e HWE-Bench; teste do autor do MCP de KiCad.
- **Corrigido:** Python existe na máquina (`py`); licenças que faltavam (ngspice, pytest-embedded, QEMU) e as duplas do Rust; situação do atopile, descrita com mais certeza do que a fonte dá; uso próprio e Anatel; alcance da frase "Incorpora produto homologado"; `idf.py qemu monitor` prende o agente; MCP de PlatformIO fora do padrão.
- **Acrescentado:** pinos de partida de C3, C6 e ESP32; pinos tomados pela memória; antena; conta do pull-up; limites da JLCPCB; BLE do Arduino 4; exemplo de cenário Wokwi.
- **Não reconferido:** limites ES1, faixa de carga do lítio (TI, Battery University), "wokwi/skills exigem token", `KiKit` e `iBOM` além de versão e licença.
