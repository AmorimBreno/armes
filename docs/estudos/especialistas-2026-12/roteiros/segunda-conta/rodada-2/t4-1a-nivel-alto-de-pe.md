# T4.1a: nível Alto de pé

## Pedido

Você programa no Armes (C:/Users/breno/Projects/armes, branch main). Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/base.md (regras comuns) e os arquivos que ele manda ler.

Tarefa T4.1a, primeira metade da T4.1: o nível Alto de pé (seção 5.6 do plano e a parte de web e tela da 5.10). A lista do que entra é a parte "T4.1a: Alto de pé" (itens 1 a 25) das notas. No plano: grep -n "#### T4.1" docs/PLANO-IMPLEMENTACAO-NIVEIS.md. O contrato, as provas, o uso real, o MCP e o nível Extra são da segunda metade, de outro agente, depois de você.

ESTADO: um agente começou esta tarefa hoje e parou no meio pelo limite de uso. O que ele fez está na pasta, SEM COMMIT: `git diff src/conversa` (conferencia, delegacao, demo, ferramentas, ferramentas/web, historico, niveis, recibo, revisao, sinais, tipos, trabalho). Ele mudou as peças e ainda não ligou em src/conversa/conversa.ts, que é o que quebra o typecheck agora (conversa.ts:1050 chama revisarMudanca, que saiu de Revisao). Não refaça: leia o diff inteiro, marque quais dos 25 itens já estão prontos e continue. A transcrição dele, se precisar entender uma escolha: `node C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/ler.mjs "C:/Users/breno/.claude/projects/C--Users-breno-Projects-armes/a8547aec-b098-447c-ab8b-38a3da9dfb08/subagents/workflows/wf_68978d99-621/agent-a9779d3ac8cbed65f.jsonl" 40 1500` (passos do fim, largura).

Seus arquivos: src/conversa/*.ts (menos condutor.ts, ultracode.ts), src/conversa/ferramentas/*, test/niveis-alto-extra.test.ts (novo, com as marcas do demo que a seção 7.3 lista para o Alto), test/conversa.test.ts, test/niveis-conferencia.test.ts, test/niveis-revisao*.test.ts e test/altos-revisao.test.ts. Para o item 7 (suspender ao fechar), também src/projects/manager.ts, só nos pontos de `close()` e do que ele chama: outro agente mexe agora em src/projects/conversa-projeto.ts, src/projects/store.ts e src/server/*; não toque neles. Se precisar de algo lá, diga no relatório. Um terceiro mexe em design/catalogo.

Prioridade: primeiro deixe compilar (conversa.ts ligada à Revisao), depois o Alto funcionando de ponta a ponta no demo, depois os itens menores. Grave cada passo. Baixo e Médio não podem mudar de comportamento além do que os itens pedem.

Ao terminar: npm run typecheck limpo e, com VAGAS=5, os testes que cobrem o que mudou, incluindo todos os test/niveis-*.test.ts, conversa, altos-*, historico-longo, web e recibo, se existirem (ls test). No relatório, diga item por item (1 a 25) se está pronto, e liste todos os arquivos que mudou.

## Entrega do agente

**T4.1a: o nível Alto funciona de ponta a ponta no demo.** Dos 25 itens, dois ficaram parciais (10 e 18). Há 8 testes antigos falhando em 5 arquivos fora da minha lista, com patch pronto. Sem commit.

**Testes**
- `npm run typecheck` limpo; depois dele não mudei mais nada em src.
- Rodada final, VAGAS=5: 27 arquivos, 562 testes, 8 falhas. Todas vêm de comportamento que os itens pedem.
- Patch: `C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/T4.1a/fora/testes-fora-da-lista.patch`. `git apply --check` passa. Rodei cópias corrigidas dos 5 arquivos: 123 de 123. Eles são niveis, niveis-limites, sinais-recibo, conversa-falhas e especialistas-cabecalho.
- `scripts/suite-paralela.mjs` sai com código 0 mesmo com falha: leia o resumo, não o código.

**Itens**
- Prontos, com teste: 1, 2, 4, 5, 6, 7, 8, 9, 11, 14, 15, 16, 19, 20, 22, 23, 24, 25.
- 12 pronto: tirei os tetos antigos; sem teste próprio. 17 já estava resolvido no commit 7ebd9b0. 3 e 21 são informativos; 13 fica fora.
- 10 parcial: recibo e entrega com vírgula. Ainda com ponto: `medicao.ts:284`, `ultracode.ts:137`, `src/projects/{manager,chefe,global,artefatos-demo}.ts`, `src/core/{session,falhas}.ts`.
- 18 parcial: ações, fala na conversa e botão "Mudar o contrato" prontos. Falta a mensagem levar `m.contrato`; deixei para a T4.1b, que é quem o mostra.

**Desvios e limites**
- 7: `close()` para as bancadas, e a próxima abertura oferece "Retomar". O chat global e a sessão raiz (`src/server/server.ts`) não são suspensos.
- 25: "Mandar de novo" leva só os caminhos das imagens, não as imagens.
- A revisão do app roda mesmo que o Chefe já tenha chamado o revisor por `delegar`.
- `web_buscar` entra no trabalho e no teto do projeto, mas não na tela de Medições.
- `registro.ts` ganhou a coluna `fila` em `conversa_historico`, criada sozinha em banco antigo.

**Para outras tarefas**
- Tela: `design/catalogo/components/app/global-chat.js:648` diz "Descartada ao parar" também quando foi o app que fechou.
- A sessão da bancada parada no fechamento ainda registra "Você interrompeu a execução".

**Não conferi:** o app Electron aberto, modelo de verdade e a suíte inteira.

**Arquivos mudados** (com os do agente anterior)
- `C:/Users/breno/Projects/armes/src/conversa/`: conferencia, conversa, delegacao, demo, entrega, ferramentas, ferramentas/web, historico, niveis, recibo, registro, revisao, sinais, tipos (só `pastaIncerta`), trabalho (.ts)
- `C:/Users/breno/Projects/armes/src/projects/manager.ts`: só `close()` e o que ele chama
- `C:/Users/breno/Projects/armes/test/`: niveis-alto-extra (novo, 35 testes), niveis-conferencia, altos-revisao (.test.ts)
- Não são meus: `agentes/`, `bench/prompts/`, `desktop/tools/smoke.mjs`, `src/projects/artefatos.ts`, `src/server/{artefatos-api,server}.ts`.
