# R3: usar o app como o dono usaria

**Resultado:** 1 problema grave, 9 importantes e 13 menores. O pior: resposta escrita na caixa do chat, com um cartão aberto, não chega ao cartão.

Usei o demo com cliques e digitação de verdade. JavaScript só serviu para rolar a página, abrir recibos e ler texto. A primeira parte rodou no commit 40a152c; a segunda (de "Fechar e reabrir" em diante), no 5f5848d. Os números de linha são desses commits, e outros agentes já estão mudando `conversa.ts` e `cartoes.ts`.

**Capturas:** pasta `C:\Users\breno\.claude\projects\C--Users-breno-Projects-armes\6937bfac-667d-4522-acf4-102f912b97af\tool-results\`, arquivo `mcp-Claude_Browser-blob-<ID>.jpg`. Abaixo vai só o ID. Caminhos de código a partir de `C:\Users\breno\Projects\armes\`; `app/` quer dizer `design/catalogo/components/app/`.

## Grave

**1. Com um cartão aberto, o que se escreve na caixa do chat não responde ao cartão.** `src/conversa/conversa.ts:322-334` (`receber`): só a conversa direta com especialista é tratada como resposta. Pergunta, plano e lista caem em trabalho novo.
- **Plano:** no Máximo, com o plano aberto, escrevi "quero também pagar com Pix". Virou outro trabalho, cobrado (US$ 0,04). O plano ficou igual, e quem clicar em Aprovar aprova sem o Pix.
- **Pergunta:** com `[demo:pergunta]`, escrevi "prefiro o caminho B". O recibo disse "Concluído", US$ 0,10, e a pergunta continuou aberta. Depois tive de responder de novo no cartão.
- **Agravante:** o cartão aberto fica sempre no fim. A resposta nova entra acima dele e às vezes fora da vista.
- **Capturas:** 1798247638698-ovxrze, 1798247655490-wikfer, 1798248322724-wu4dd8.
- **Conserto:** com pergunta aberta, a mensagem é a resposta; com plano aberto, é "Pedir mudança". Se houver dúvida, perguntar "é sobre este plano ou um pedido novo?". Rolar até a resposta.

## Importantes

**2. O limite do mês trava o trabalho, mas o aviso bom quase nunca aparece.** `src/tecnicas/limite-mensal.ts:94` (`atingido` = gasto >= limite), `app/global-chat.js:273`.
- O app para antes de estourar, então o gasto fica logo abaixo do limite: parou em US$ 29,95 de 30.
- Nesse estado não há faixa, nem link "Mudar o limite", nem botão desligado. Cada clique em "Continuar" gera outro "Não comecei: O limite do mês não cobre mais um passo."
- O chat diz "O limite de gasto do mês foi atingido"; Configurações diz "Ainda dá para gastar US$ 0,05".
- Ficam dois "Continuar" iguais, sem dizer de qual trabalho. A mensagem recusada não ganha "Tentar de novo".
- Baixando o limite para US$ 20, tudo aparece certo (1798248075208-quousg).
- **Reproduzir:** `ARMES_DEMO_GASTO_MES=29.7` e `[demo:sem-fim]`. Capturas 1798248021913-6e93rf, 1798248036097-gcp2fv.
- **Conserto:** tratar "não cobre mais um passo" como limite atingido na tela, e citar o pedido ao lado do Continuar.

**3. Alto com defeito grave recusado pelo Chefe: "Não concluído" e nenhum botão.** `src/conversa/trabalho.ts`, `acoesPossiveis`, caso `nao_concluido`.
- O mesmo defeito aparece três vezes, logo abaixo de "Feito: gravei … e conferi o conteúdo."
- **Reproduzir:** `[demo:achado:grave] [demo:recusa]`. Captura 1798247513039-5hauw4.
- **Conserto:** oferecer "Consertar" e "Entregar como está"; mostrar o defeito uma vez.

**4. Defeito grave achado e consertado: a tela não diz qual era nem que foi consertado.** `src/conversa/recibo.ts`, `itensDaRevisao`.
- Só aparece "Apontou 1 problema." O texto do defeito só sai quando ele é recusado.
- **Reproduzir:** Alto, `[demo:achado:grave]`. Capturas 1798247488325-4z3d1v, 1798247493881-73nl34.
- **Conserto:** listar "Achou: … Consertado."

**5. Muitos itens iguais: a lista do que falhou some na hora da pergunta.** `src/conversa/conversa.ts:270` e `:298` só mandam o trabalho com algo rodando; `app/core-link.js:506` então o apaga.
- O cartão diz "Metade do que rodou, ou mais, falhou. Veja o motivo antes de seguir.", e não há motivo na tela. A lista aparece enquanto roda e volta depois de clicar em Parar.
- **Reproduzir:** `[demo:itens:30] [demo:item-falha:2] [demo:item-falha:3]`. Capturas 1798247880262-b28k4r (sem lista), 1798247912628-df2s8g (com lista, depois de Parar).
- **Conserto:** mandar também o trabalho que espera resposta.

**6. O painel Agentes contradiz o recibo e mostra texto interno.** `conversa.ts:2141` calcula o estado sem olhar o recibo; `:1064` usa o texto interno como título.
- Recibo "Não concluído" × painel "Concluído"; recibo "Concluído" × painel "Parcial"; plano ainda sem ok × painel "Concluído, 0 turnos".
- Título: "[Armes, continuar] O trabalho parou, e o usuário pediu para continuar. Pedido do usuário: …". Também "Encerrou com relatar_revisao.".
- **Capturas:** 1798248239438-m3g0ie, 1798247524018-cftg08, 1798247530897-k0ifrx.
- **Conserto:** usar o estado do recibo e o pedido original como título.

**7. Marquei Segurança no plano, aprovei, e ela nunca trabalhou, sem aviso.** `src/conversa/condutor.ts:285`, `:460`, `ajudantes` (~`:761`).
- O contrato diz "Quem ajuda o Chefe: Segurança: este pedido não tem trabalho da área dele". O recibo não a cita.
- **Capturas:** 1798247723479-nt577p, 1798247748697-qrwu6v.
- **Conserto:** trocar o motivo por "você pediu" e pôr no recibo quem foi marcado e não foi chamado.

**8. Depois da resposta ao plano, a conversa parece trazer outro plano.** `app/global-chat.js:1058`, `ordemRespondidas` só reposiciona perguntas.
- Depois de "Você escolheu: Parar" (ou Aprovar) vêm "Chefe propôs o plano" e "Mando o plano.". Com a lista de itens acontece o mesmo.
- Ao recusar, ainda sai "Parado. O que já foi gravado continua na pasta.", quando o cartão garantia "Nada foi construído ainda" (`conversa.ts:424`).
- **Capturas:** 1798248194044-ythlcg, 1798247739218-0o4rne.
- **Conserto:** incluir plano e lista na reordenação; ao recusar, dizer "Plano recusado. Nada foi gravado."

**9. O cartão de limite de correções não diz o que cada botão faz.** `trabalho.ts`, caso `esperando_resposta`.
- "Continuar / Continuar no Médio / Entregar como está / Parar", sem custo e sem a diferença entre os dois últimos. "Entregar como está" repete o recibo inteiro, e parece gasto dobrado.
- **Reproduzir:** `[demo:quebra]` num projeto com teste. Capturas 1798247796685-ba4qzj, 1798247814503-vqxymf.
- **Conserto:** uma linha por botão; não repetir o recibo.

**10. "Concluído" verde quando nada foi conferido ou o pedido não foi feito.** `recibo.ts`, `itensDosTestes`.
- "Concluído. Nada foi conferido.", sem motivo, sob "conferi o conteúdo" (1798247424254-ev2apw).
- Neguei o `npm install`: "Não instalei as dependências: o comando não foi liberado." e, embaixo, "Concluído".
- Lista com 2 de 8 falhos também sai verde (1798247860857-okkeji).
- **Conserto:** dizer por que não conferiu; permissão negada ou item falho não sai verde.

## Menores

11. **"Mudar o limite" abre o topo de Modelos.** O campo fica 2.021 px abaixo, numa seção chamada "Teto de gasto" (1798248085783-xvzu8o). Conserto: levar ao campo.
12. **"Orquestrador do chat" não muda nada no chat simples.** Escolhi Claude Haiku e o recibo seguiu com Gemini 4 Carbon (1798248424259-5zq7z6, 1798248456643-xckuwk). A seção também usa "nível pesado, médio, leve", que se confunde com os cinco níveis. Conserto: esconder, ou dizer que só vale nas bancadas; trocar "nível" por "peso".
13. **Segundo revisor desligado, e o menu do Máximo ainda diz "dois revisores"** (1798248372509-klpkis; `src/conversa/niveis.ts:97`).
14. **Cartões de permissão.** Não dizem o que acontece com "Não" nem que, sem resposta em 5 minutos, vale "Não" (`src/agent/permissions.ts:81`; li no código, não esperei). Um usa "Sempre neste projeto / Só desta vez / Não", outro "Permitir / Negar", com o motivo "instala ou baixa pacotes: npm install" (1798248291972-iff3d8).
15. **Cartão do MCP.** Descrições das ferramentas em inglês, e não avisa que baixa um programa da internet (1798248262765-rtopmb).
16. **Menu de nível.** Nenhuma noção de custo, e jargão: "Turnos do Chefe até 120", "leitores", "o uso real" (1798248273353-52283g).
17. **Cartão do plano.** 22 especialistas "não precisa" entre o plano e o Aprovar (cartão com 2.066 px em 1280 e 3.840 px em 380). "Revisor de código: este pedido não tem trabalho da área dele", embora sempre revise. Desmarcar o Implementador não muda "Quem faz" nem o custo antes do ok (1798248214808-i20e84, 1798247701608-wto6ca). Conserto: recolher esse grupo.
18. **Versões do plano.** "Versão 2", depois "versão 4", e o contrato logo abaixo "versão 2" (1798247739218-0o4rne).
19. **Estados que se contradizem durante o trabalho.** "Escrevendo a resposta" × "Conferindo" (1798248444129-mgcdwp). "Resta no mês US$ 29,04" com US$ 0,44 gastos de 30, que se corrige ao terminar (1798247613138-rd09he). No Máximo, "propôs o plano · falhou" em vermelho quando o app só pediu para completar (1798247597151-cv028f).
20. **Parar é dito quatro vezes.** "Parado.", "Parado", "Você pediu para parar.", "Parei o que estava rodando.", mais "dá para desfazer pelo painel Git" mesmo num trabalho só de leitura (1798248129362-o0l1sb).
21. **Textos.** "2 itens da lista de 30 não deu certo" (`recibo.ts:254`). "Não sei se já falhava antes" logo depois de eu liberar o teste de antes (1798247806859-d67ulp). "Mudar" e "Mudar o contrato" fazem a mesma coisa (1798247555832-y9kjq3).
22. **Visual em 1280.** Modelo com nome longo sai da caixa em Configurações (1798248424259-5zq7z6). Na pergunta, a opção recomendada parece já escolhida, com Confirmar apagado (1798248310304-wzz4g2).
23. **380 px.** A barra lateral não recolhe sozinha e o chat fica ilegível (1798248176099-02xdc5); em Configurações o seletor passa do cartão (1798248404433-lp5km1). Só vale para o navegador: o app de desktop tem largura mínima de 1100.

## Olhei e está certo

- Criar projeto e um pedido em cada nível; mudar de nível no meio; "só nesta".
- Contrato e Mudar.
- Plano: pedir mudança pelo recado, desmarcar, aprovar, recusar. Continuar depois de recusar traz o plano de volta sem cobrar.
- Parar uma lista de itens e continuar; continuar depois de aumentar o limite.
- Fechar e reabrir: o cartão da lista voltou, o trabalho cortado ganhou "Continuar" e a mensagem da fila ganhou "Mandar de novo".
- Limite do mês realmente atingido: faixa, links e botões desligados.
- MCP até "Não ligar"; ligar e desligar o segundo revisor; uso do mês igual no rodapé e em Configurações.

## Não conferi

- "Continuar" e "Continuar no Médio" no cartão de limite; "Continuar" do trabalho cortado e "Mandar de novo" depois de reabrir.
- Efeito de "Terminar mais simples": só vi o aviso, com uma marca que não termina sozinha.
- Fechamento normal do app: encerrei o demo à força.
- MCP ligado de verdade, app de desktop, modelos reais.
- Cobertura parcial: 380 px só no claro; contrato, limite, itens e recibo grave em 1280 só no escuro.
- Não rodei testes automáticos.

**Limpeza:** aba fechada, tamanho da janela devolvido, demo encerrado e porta 5293 livre. Não mudei nada no projeto. Os dados do demo ficaram em `C:\Users\breno\AppData\Local\Temp\claude\s\993450019931\scratchpad\R3\`; lá criei um `package.json` de teste dentro do projeto de demonstração.
