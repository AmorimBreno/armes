---
name: guia-hardware
description: Conferência de esquemático e placa de circuito - níveis de tensão, proteção, consumo, lista de materiais, trilhas, montagem e teste.
---
# Guia de esquemático e placa

## Esquemático
1. **Requisitos**: tensão de entrada, tensões internas, corrente típica e de pico de cada parte, tempo de bateria pedido.
2. **Componentes**: fáceis de comprar, com alternativa anotada para os críticos. Diga em uma frase por que cada um foi escolhido.
3. **Ligações**: uma tabela por conexão com `origem`, `destino`, `sinal`, `tensão` e `observação`.
4. **Pinagem para o firmware**: uma tabela só, com `pino`, `função`, `direção`, `nível ativo` e `estado ao ligar`. O firmware lê daqui.
5. **Lista de materiais** em `hw/bom.csv`: `referencia,peca,quantidade`.

### Conferência do esquemático
- Dois lados de uma ligação com tensões lógicas diferentes têm conversor de nível.
- Nenhum pino passa da corrente máxima dele; motor, relé e fita de LED têm driver próprio.
- Carga indutiva (relé, motor) tem diodo de proteção; a entrada de energia tem proteção contra inversão e fusível.
- Conector que a pessoa toca tem proteção contra descarga eletrostática.
- I2C tem resistor de pull-up; entrada solta tem nível definido; os pinos que definem o modo de partida do chip ficam no nível certo ao ligar.
- Cada chip tem capacitor de desacoplamento.
- A soma dos picos cabe na fonte com folga.

## Placa
1. **Base**: tamanho, furos de fixação, camadas e regras mínimas do fabricante escolhido (trilha, espaçamento, furo).
2. **Posição das peças**: conectores na borda, desacoplamento encostado no chip, partes quentes longe de sensores de temperatura.
3. **Trilhas**: largura calculada pela corrente e pelo aumento de temperatura aceito; plano de terra contínuo.
4. **Montagem e teste**: ordem de solda, pontos de teste, o que medir antes de ligar o chip principal.

### Conferência da placa
- Trilha de potência com largura para a corrente dela.
- Antena com área livre em todas as camadas, como a folha de dados pede.
- Furos e espaçamentos dentro das regras do fabricante.
- Pontos de teste para cada tensão, terra, gravação e serial.
- Polaridade e pino 1 marcados na serigrafia.

## Rede elétrica e baterias de lítio
Se o projeto liga na tomada ou usa bateria de lítio, diga isso no começo da entrega, prefira fonte pronta certificada e módulo de carga com proteção, e recomende revisão de uma pessoa qualificada antes de montar.
