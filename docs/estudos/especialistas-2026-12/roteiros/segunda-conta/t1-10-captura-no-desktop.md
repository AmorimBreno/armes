# T1.10 captura no desktop

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Sua tarefa é a T1.10 do plano (Desktop: capturar endereço, extrair site, decodificar imagem), inteira. Arquivos só seus: desktop/src/captura.cjs, src/conversa/ferramentas/desktop.ts, test/captura-chat.test.ts. Contratos em src/conversa/tipos.ts (CapacidadesDesktop e vizinhos). É a parte mais sensível a segurança: a exceção para localhost não pode expor a API do núcleo, e página pública não pode alcançar endereço local, nem por redirecionamento, subpedido, iframe, WebSocket, DNS que muda (rebinding) ou IPv6 mapeado. `enderecoPermitido` é função pura, testável sem Electron. Quem passa `portaDoNucleo` é a T1.14, em desktop/src/main.cjs, que outro agente está escrevendo agora. Se houver Electron instalado em desktop/node_modules, faça um teste rápido e manual da captura de uma página local servida por você, com a janela oculta, e diga no relatório o que viu; se não houver, diga que não conferiu.

## Mensagens do coordenador, em ordem

12-24T23:31
O limite de uso que interrompeu você foi liberado: continue a T1.10 (captura no desktop) de onde parou. O git status não mostra desktop/src/captura.cjs nem src/conversa/ferramentas/desktop.ts ainda. A T1.14 já mexeu em desktop/src/main.cjs e core.cjs: não mude esses, só diga no relatório como captura.iniciar é chamada. Faça a tarefa, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T1.10 (captura no desktop) de onde parou. O git status não mostra desktop/src/captura.cjs nem src/conversa/ferramentas/desktop.ts ainda. A T1.14 já mexeu em desktop/src/main.cjs e core.cjs: não mude esses, só diga no relatório como captura.iniciar é chamada. Faça a tarefa, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---

12-25T04:32
O limite de uso renovou: feche a T1.10. desktop/src/captura.cjs e src/conversa/ferramentas/desktop.ts já estão na pasta, mas não vi teste seu. main.cjs já passa `portaDoNucleo` (função que lê a porta a cada pedido) a captura.iniciar. Termine pela lista do plano, teste e entregue o relatório final curto.

---


O limite de uso renovou: feche a T1.10. desktop/src/captura.cjs e src/conversa/ferramentas/desktop.ts já estão na pasta, mas não vi teste seu. main.cjs já passa `portaDoNucleo` (função que lê a porta a cada pedido) a captura.iniciar. Termine pela lista do plano, teste e entregue o relatório final curto.

## Entrega do agente

Não entregou: parou pelo limite de uso.
