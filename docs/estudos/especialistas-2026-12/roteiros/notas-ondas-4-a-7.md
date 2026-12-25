# Notas para as ondas 4 a 7

Juntadas dos relatórios das ondas 1 a 3 pelo coordenador em 25/12/2026. Valem junto com a tarefa no plano
(`docs/PLANO-IMPLEMENTACAO-NIVEIS.md`, seção 6). Onde uma nota contradiz o plano, vale a nota.

A T4.1 e a T6.1 foram divididas em duas partes em fila, porque cada uma era grande demais para um agente só.

## T4.1a: Alto de pé

Seções 5.6 e 5.10 (web e tela). `NIVEIS_PRONTOS` ganha `alto`.

1. `revisarFim` e `fecharConferencias` passam a usar a classe `Revisao` (T3.1). `pedeRevisao(ctx)`, em conferencia.ts, é a
   condição única de entrada. `conferir` devolve `falha` { texto, assinatura }; `fecharConferencias` devolve { notas, testes, portao }.
2. `gravesAbertos` (revisao.ts) e `gravesEmAberto` (recibo.ts) fazem o mesmo: fique com um.
3. `Delegacao.executar(..., { automatico: true, encerrarCom, reservaMes })` devolve `relato` cru, sem validar o conteúdo. Quem
   passa `reservaMes` é quem a solta.
4. `viuTela`, em conversa.ts, só conta captura feita pelo Chefe. Some as dos especialistas (`feito.capturas` da entrega), sempre
   depois da última gravação e de endereço local.
5. Web e tela já entram pela `CaixaDeFerramentas`; falta conferir que `h.web`, `h.desktop` e `ctx.dominios` chegam até lá e que as
   ferramentas aparecem na lista do Chefe e dos especialistas que as declaram.
6. Botão `revisar-diff` do Baixo e do Médio, sem mudar o nível do trabalho.
7. **Fechar o núcleo com trabalho andando.** `ProjectManager.close()` só espera processos: o laço continua com o banco fechado e gera
   "database is not open". Crie `Conversa.suspender()`: para o laço no próximo ponto seguro, salva e deixa o trabalho como
   interrompido, para ao reabrir aparecer o aviso com **Continuar**. `parar()` não serve, porque marca como parado pela pessoa. O
   manager chama `suspender()` de todas as conversas, com prazo curto, antes de fechar o banco, e para também as bancadas.
8. **Terminar mais simples, depois Parar, depois Continuar:** Continuar limpa `simplificar`. Quem clica em Continuar quer o trabalho
   inteiro de volta; o botão de simplificar segue à mão.
9. Recibo (sinais.ts e recibo.ts): `testesDeAntes: []` quer dizer que o projeto não tinha comando de teste antes, então a falha é
   nova, e não "não sei se já falhava antes". Comando que saiu com 0 sem rodar teste nenhum precisa de frase própria; hoje sai "O
   comando não chegou ao fim".
10. Dinheiro em texto do núcleo sai com vírgula (US$ 30,09), como na tela.
11. `test/altos-revisao.test.ts:414` ("ajuste direto") falha às vezes com ENOENT: o `ate` lê o arquivo enquanto Desfazer restaura a
    pasta. Faça a leitura do teste tolerar o arquivo ausente.
12. Sem `ctx.regras`, delegacao.ts ainda usa os tetos de antes dos níveis (8 delegações, US$ 3). Se nada mais chama sem nível, tire.
13. Desempenho percebido (página lenta para abrir) não é de nenhum revisor. Fica fora, e o recibo não promete.

14. Como ligar a revisão (relato da T3.1): trocar `revisarMudanca` por `rodar`/`rodarDupla` mais `textoDaRevisao(revisoes)`, que devolve null
    sem achado. `Revisao` já põe o resultado em `trabalho.revisoes` e acerta `ctx.revisado`, `houveRevisao`, `revisaoParcial` e
    `semRevisao`. Quem chama decide se deve revisar (`pedeRevisao`, `soTextoEstiloDocs`, testes verdes) e se já houve passada 2 antes de
    `rodar("correcao")`, em que `patch` é só o diff do conserto. `ferramentaResponderRevisao({ revisoes, registrar })` entra no conjunto do
    Chefe, e `faltaResponder` devolve uma vez. Demo: o roteiro dos revisores encerra com `relatar_revisao`. Depois, apagar `revisarMudanca`.
15. delegacao.ts: se um comando do revisor muda a pasta, `oQueOLeitorMudou` põe `ctx.revisado = false`, mas `executar` e `Revisao.guardar`
    voltam para true. O que ele gravou não pode contar como revisado. E, com `encerrarCom`, o aviso de que um leitor mudou a pasta não
    chega ao Chefe, porque `ResultadoDelegacao` não tem campo para ele.
16. `bashSoLe` (conferencia.ts) trata como leitura comandos que gravam (lista no item 2 da T6.1a). Conserte já aqui: por eles o Chefe
    grava sem passar pela vez de escrever.
17. conversa.ts, por volta da linha 726: o texto do Chefe decide se fala de skills olhando o índice de todos, e não `skills("chefe")`.
18. Tela: as ações `revisar-diff` e `mudar-contrato` (com texto) chegam por `/trabalhos/:id/acao` e hoje são recusadas em conversa.ts, por
    volta da linha 267. O pedido de mudança do contrato aparece na conversa por conta do núcleo: a tela não cria a mensagem. A mensagem
    leva `m.contrato` junto de `m.trabalho`. No recibo, o botão se chama "Mudar o contrato".
19. O custo de `web_buscar` entra na conta do mês e não no custo do trabalho nem no teto do projeto: some nos três.
20. `podarHistorico` não corta conversa com uma só fala da pessoa: se o resumo falhar nesse caso, o histórico segue acima do limite.
21. Estado novo que o Chefe precise saber (contrato, etapa): uma chave em `LINHAS`, em prompt.ts, e o valor em `estadoDoArmes`, em conversa.ts.
    Para ler mensagens do histórico sem o bloco, `semEstado`.

22. A regra que troca a revisão por "limite do mês", do Alto para cima, em `revisarFim`, não tem teste: escreva.
23. recibo.ts, `itensDaRevisao`: achado importante trazido pela releitura (passada 2) e não respondido não aparece, porque `semResposta` só
    olha `passada === 1`. E `gravesEmAberto` perde o grave do segundo marco: mais um motivo para ficar só com `gravesAbertos`.
24. **Decisão: `pastaIncerta` passa a ser salvo.** O aviso de que a pasta pode ter mudado com o app fechado fica só em memória e se perde se o
    app fechar de novo. Acrescente o campo opcional a `TrabalhoSalvo`, em tipos.ts. Esta mudança em tipos.ts está autorizada.
25. **Decisão: a fila não roda sozinha ao reabrir, e a pessoa fica sabendo.** Mensagem que estava na fila quando o app fechou deixa de aparecer
    como "na fila": ganha o estado de não rodou, com o motivo em uma frase e um jeito simples de mandar de novo. Rodar sozinha ao abrir
    seria surpresa, porque pode gastar e gravar.

## T4.1b: Extra de pé

Seções 5.7 e 5.10 (MCP). `NIVEIS_PRONTOS` ganha `extra`.

1. `aplicarUsoReal`: chame de novo se alguém escrever depois. `lerContrato(..., { aPedido: true })` quando a mudança vem do Mudar.
2. `h.mcp(ids)`, em projeto.ts, é síncrono e `McpProjeto.ferramentas(quem)` é assíncrono; `ferramentaPedirMcp` precisa de `decidir` e
   `ligou`, e não vem na caixa: entra em `proprias` do Chefe. Servidor ligado no meio do trabalho já é achado por `exec`, mas as
   ferramentas dele precisam ser acrescentadas a `conjunto.tools`.
3. O `edit_file` antigo compara o texto exato, então trecho de várias linhas com `\n` falha em arquivo CRLF. O chat precisa aceitar
   (o conserto cabe na camada do chat, sem mudar `src/agent/profile.ts`).
4. O MCP de cada especialista vem de duas listas, o campo `mcp` do cabeçalho e o `para` do catálogo. Vale a interseção, e o teste
   confere que nenhuma das duas cita o que a outra não tem.
5. Todo id em `especialistas` do manifesto de skills externas existe em `agentes/` ou é `chefe`.

6. `h.mcpChat`, `h.web` e `h.segundoRevisor` já chegam preenchidos (T4.2). Faltam `ferramentaPedirMcp`, o cartão `mcp` com opções
   ['Ligar', 'Não ligar'] (a primeira é a que liga) e repassar `marcados` em `responder`.
7. `McpProjeto` guarda um só "cartão visto" por servidor: com o cartão do Chefe e o da lista abertos para o mesmo servidor, responder um
   invalida o outro. Um cartão por servidor de cada vez.
8. Trocar o projeto de "conversa" para "bancadas" não fecha a conversa: servidores MCP e processos seguem abertos. Feche.

## T6.1a: Máximo até construir

Seção 5.8, etapas `entender` a `construir`, com marcos. Entrega do condutor: `segunda-conta/t5-1-e-t5-2-condutor-e-ultracode.md`; notas da tela:
`segunda-conta/notas/onda6-T6.1.md`.

1. `TrabalhoSalvo.andamento` (marco atual, partes prontas, falhas) e `ItemUltracode.tentativas` já vão no JSON por tipos locais: passe
   os dois para tipos.ts. `ItemContrato.marco` também falta: sem ele, no marco 1 as provas do marco 2 falham.
2. `bashSoLe` (conferencia.ts) aceita como leitura `git diff --output=x`, `sort -o`, `tree -o`, `uniq a b`, `find -fls`, `find -ok rm` e
   `rg --pre`. É a porta do `bash` antes do ok do plano: conserte, com teste para cada um.
3. Duas falhas desligam o especialista, e isso barraria a tentativa no modelo pesado: a segunda tentativa de uma parte não conta para
   o desligamento até terminar.
4. Arquivo que o plano esqueceu fica bloqueado depois do ok. Deixe o Chefe gravar nele e registre no recibo como "fora do plano".
5. `critico-plano` e `conferente` não entram na lista que exige motivo: quem os chama é o app, não o Chefe.
6. `ask.plano` precisa da `aprovacao` depois do ok, para o cartão mostrar "Entrou" e "Não entrou".

7. `validarAchados` descarta achado cujo `arquivo` não existe. Em projeto vazio, sem arquivo em `plano/`, a crítica do plano some inteira:
   grave o plano num arquivo antes de chamar o crítico, ou aceite o plano como lugar.
8. O `critico-plano` com lista vazia escreve em `nao_conferido` uma linha do que conferiu. O `conferente` devolve `vale: true` para defeito
   real que já existia, com motivo que começa por "Já existia:", e para dúvida, com "Não deu para decidir:". O recibo mostra o motivo.

## T6.1b: Máximo de conferir a entregar, e ultracode

Etapas `conferir`, `corrigir` e `entregar`; dois revisores de fabricantes diferentes; conferente; ultracode de leitura (5.9), do Alto para
cima. `CartaoUltracode.projecaoUsd` é o custo do que falta.

A reserva de modelo do segundo revisor é a do arquivo dele. Se o modelo do outro fabricante cair, os dois podem acabar no mesmo
fabricante sem aviso: a reserva dele precisa ser de outro fabricante também, ou ele sai como falhou, com o motivo.

`precisaSegundaPassada(r)` olha só `r` e continua verdadeira para uma revisão já relida. Com marcos, considere apenas as revisões
posteriores à última releitura `ok`.

## T6.3: tela

- Defeitos que já existiam e agora entram: em 380 px, `.gm-act` e `.ce-files` passam da largura do chat quando o nome do arquivo é
  comprido; em settings-view.js, a função `act` descarta sem aviso a mudança feita enquanto a anterior ainda salva; com o painel lateral
  aberto em 1280 px, "simulado" sai cortado no rodapé.

- O `designer` grava as direções visuais em HTML, em `artefatos/`, e diz o caminho na entrega. A pessoa precisa abrir isso pelo chat: veja
  se o cartão de arquivo já abre HTML de `artefatos/` (docs/ARTEFATOS.md) e, se não abre, ligue o que já existe.

## T7.1: cenários

- `scripts/demo-navegador.ts` deixa a pasta temporária para trás quando é parado: há mais de 200 `armes-demo-navegador-*` na pasta
  temporária do Windows. Apague a própria ao sair, também por sinal.
- `desktop/scripts/pack.mjs`: acrescente `desktop/.env*` à lista do que não vai no pacote.

## T7.2: documentação

Para "o que não foi conferido", some a `segunda-conta/notas/onda7-T7.2.md`:

- No modo autônomo, passam sem perguntar comandos que podem usar a rede por dentro (`make install`, `mvn install`, `gradlew build`,
  `cargo build`, `psql`, script do projeto que abre conexão). A análise do comando não vê o que eles executam.
- Sem chave, responder cartão de menu, de plano ou de fase das bancadas antigas ainda pode começar execução simulada.
- Nenhum servidor MCP real foi aberto; as dependências dos pacotes deles não foram auditadas (o `npx` não as fixa).
- Mortes do app de verdade (queda de energia, processo encerrado) só foram simuladas com uma segunda instância sobre o mesmo banco.
- Docker, FFmpeg, Blender, Playwright, Next, SvelteKit e Vue não rodaram: as receitas dos guias que dependem deles vêm da
  documentação oficial. Cada guia diz o que foi rodado.
