# Conferência T4.2 e tarefa T6.2

## Pedido

Você programa no Armes (C:/Users/breno/Projects/armes, branch main). Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/base.md (regras comuns), conferir.md na mesma pasta, e os arquivos que o base.md manda ler.

São duas tarefas, uma depois da outra. Seus arquivos: src/projects/{conversa-projeto,store,types}.ts, src/projects/manager.ts (menos o trecho de `close()` e fechamento, que é de outro agente agora), src/server/{conversa-api,server}.ts, test/mcp-api.test.ts, test/plano-api.test.ts. Outros agentes mexem agora em src/conversa/ e em design/catalogo: não toque lá. Por isso `npm run typecheck` pode mostrar erro em src/conversa/ que não é seu: ignore esses e garanta os seus arquivos limpos.

1. Terminar a conferência da T4.2 (rotas de MCP, web e segundo revisor; commit: git log --grep "T4.2"). Outro agente já fez quase tudo e parou no meio pelo limite de uso: o conserto dele está sem commit em src/projects/conversa-projeto.ts (`emFechamento`) e test/mcp-api.test.ts. O último passo dele foi repetir as mutações, com 15/15 testes passando. Leia o diff e o fim da transcrição (`node C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/ler.mjs "C:/Users/breno/.claude/projects/C--Users-breno-Projects-armes/a8547aec-b098-447c-ab8b-38a3da9dfb08/subagents/workflows/wf_68978d99-621/agent-a3347f42745cb320b.jsonl" 30 1500`), confirme que nenhuma mutação ficou no código e feche o que faltou. Onde olhar: rota que executa um servidor antes do ok; aprovação de cartão velho depois de o catálogo mudar; servidor MCP vivo depois de excluir ou fechar o projeto; chave que sai em resposta, evento ou banco; web ligada sem chave; `marcados` que chegam sem validação.

2. T6.2, projetos e rotas do Máximo (grep -n "#### T6.2" docs/PLANO-IMPLEMENTACAO-NIVEIS.md). A conversa do Máximo (T6.1) ainda não foi feita: apoie-se em src/conversa/condutor.ts, ultracode.ts e tipos.ts.

Ao fim da tarefa 1, grave um arquivo C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/T4.2b-pronto.md com a lista dos arquivos e o resultado dos testes, para quem coordena poder fazer o commit antes de você seguir para a 2; espere não mexer nesses mesmos trechos sem necessidade. No fim, o relatório separa as duas tarefas.

## Entrega do agente

**Tarefa 1, conferência da T4.2: fechada**
- O conserto parado (`emFechamento`) está certo e nenhuma mutação ficou no código. mcp-api 15/15.
- Refiz a mutação que tinha ficado sem rodar (`semRestaurando`) e uma do próprio conserto. As duas são pegas.
- A suspeita que sobrou na transcrição não é falha: com o catálogo alterado e o app reaberto, o comando novo não roda (mcp.ts, `garantir`). A tela só mostra "ligado" até a próxima mensagem.
- Na árvore de trabalho daquele momento, conversa.test.ts (6) e conversa-falhas.test.ts (8) falhavam. Numa cópia do HEAD mais os meus dois arquivos passavam (44/44), então vinham de mudanças sem commit em `src/conversa/`. Não repeti essas duas depois.

**Tarefa 2, T6.2: pronta**
- `marcados` e o recado já chegavam a `Conversa.responder` (o recado é o `texto`), e `GET /trabalhos/:tid` já trazia `plano` e `ultracode`.
- Acrescentei no cartão de plano: id fora do plano dá 400; plano de versão antiga ou trabalho terminado dá 409 e fecha o cartão; trabalho fora de `esperando_plano` dá 409 e o cartão fica.
- Cartão de plano ou ultracode que ninguém está esperando dá 409 em vez de fechar calado. A trava de chave e saldo vale pelo tipo do cartão; "Parar" passa sem chave.
- test/plano-api.test.ts 7/7; 6 mutações, todas pegas. Junto com mcp-api, niveis-api, chefe-global, sem-chave, tela-niveis, projetos e conversa-medicao: 88/88. Typecheck limpo.

**Para o commit** (nenhum feito por mim; aviso em `C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/T4.2b-pronto.md`)
- C:/Users/breno/Projects/armes/src/projects/conversa-projeto.ts
- C:/Users/breno/Projects/armes/src/server/conversa-api.ts (só o comentário)
- C:/Users/breno/Projects/armes/test/mcp-api.test.ts
- C:/Users/breno/Projects/armes/test/plano-api.test.ts (novo)

**Para a T6.1** (li no código, não testei)
- `retomar()` só recria cartões `question` e `limite`. Sem recriar o de plano, aprovar depois de reabrir o app dá 409.
- `Conversa.responder` ainda ignora `marcados`.
- `Cartoes.responder` fecha o cartão de plano antes de qualquer conferência. Se `aplicarAprovacao` recusar (especialista indisponível), o cartão precisa continuar aberto, como o de limite.
- "Aprovar" sem `marcados` chega como `undefined`: use o `marcado` do plano, não lista vazia.
- "Pedir mudança" sem texto só é barrado pela tela.

**Não conferi:** o fluxo real do Máximo, que ainda não existe (nos testes o trabalho e o cartão são postos à mão), e o cartão de ultracode respondido de ponta a ponta.

