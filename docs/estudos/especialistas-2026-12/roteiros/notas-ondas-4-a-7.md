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

## T6.1b: Máximo de conferir a entregar, e ultracode

Etapas `conferir`, `corrigir` e `entregar`; dois revisores de fabricantes diferentes; conferente; ultracode de leitura (5.9), do Alto para
cima. `CartaoUltracode.projecaoUsd` é o custo do que falta.

## T7.2: documentação

Para "o que não foi conferido", some a `segunda-conta/notas/onda7-T7.2.md`:

- No modo autônomo, passam sem perguntar comandos que podem usar a rede por dentro (`make install`, `mvn install`, `gradlew build`,
  `cargo build`, `psql`, script do projeto que abre conexão). A análise do comando não vê o que eles executam.
- Sem chave, responder cartão de menu, de plano ou de fase das bancadas antigas ainda pode começar execução simulada.
- Nenhum servidor MCP real foi aberto; as dependências dos pacotes deles não foram auditadas (o `npx` não as fixa).
- Mortes do app de verdade (queda de energia, processo encerrado) só foram simuladas com uma segunda instância sobre o mesmo banco.
- Docker, FFmpeg, Blender, Playwright, Next, SvelteKit e Vue não rodaram: as receitas dos guias que dependem deles vêm da
  documentação oficial. Cada guia diz o que foi rodado.
