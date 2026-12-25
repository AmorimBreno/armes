# T1.7 trabalho salvo e registro

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Sua tarefa é a T1.7 do plano (Trabalho salvo e registro), inteira. Arquivos só seus: src/conversa/trabalho.ts, src/conversa/registro.ts, test/trabalho.test.ts. Leia no plano: 583-607 (quem escreve em quê), 941-1011 (o que é salvo), 1081-1092 (botões por situação), 1137-1196 (limites, ações e tempo ativo). acoesPossiveis devolve BotaoTrabalho[] (tipo em tipos.ts). O construtor de RepositorioSqlite recebe a DatabaseSync já aberta. Quem vai usar tudo isso é a T2.1a (linhas 1651-1670): leia para acertar a forma.

## Mensagens do coordenador, em ordem

12-24T23:31
O limite de uso que interrompeu você foi liberado: continue a T1.7 de onde parou. É uma das tarefas que mais seguram as outras. Seus arquivos estão na pasta (src/conversa/trabalho.ts, registro.ts, test/trabalho.test.ts). Confira o que está escrito, termine, rode o typecheck e os testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T1.7 de onde parou. É uma das tarefas que mais seguram as outras. Seus arquivos estão na pasta (src/conversa/trabalho.ts, registro.ts, test/trabalho.test.ts). Confira o que está escrito, termine, rode o typecheck e os testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

## Entrega do agente

T1.7 pronta. O typecheck está limpo, os 26 testes novos passam (menos de 1 s) e os 61 antigos também (conversa, conversa-falhas, conversa-medicao, niveis, costuras). Sem commit.

**Arquivos** (em C:/Users/breno/Projects/armes)
- `src/conversa/trabalho.ts`: tudo o que o plano pede, mais `limitesBatidos` (todos, para o texto do cartão) e `comCotas(regras, cotas)`. `RepositorioMemoria` é o mesmo SQLite, em `:memory:`.
- `src/conversa/registro.ts`: colunas novas, com migração de banco antigo; `uso` com cache; `abrir` com nível e esforço; `prefixo` e `salvarPrefixo`. Sem registro, o campo fica ausente, nunca zero.
- `test/trabalho.test.ts` cobre: contexto ida e volta; salvar, listar, recuperar e remover nos dois repositórios; reabrir de arquivo; linha corrompida; versão futura (o original fica intacto); relógio com pausa dentro de pausa e hora do sistema para trás; cada limite, a ordem e as cotas; ações por estado, limite e nível acima; registro novo e antigo.

**Para a T2.1a**
- `doSalvo(c, { id, raiz, trabalho? })` tem um segundo parâmetro além do plano. As delegações voltam de `contadores.delegacoes`; quem salva precisa copiar `ctx.delegacoes` para lá.
- `new Relogio(tempoAtivoMs, agora)` já nasce contando. `limiteBatido` recebe as regras sem multiplicar pelas cotas.
- Ponha o estado final antes de `limiteBatido`: em trabalho `concluido` só conta delegação recusada. Mesma falha repetida e mês não saem dos contadores: marque `t.limite`.
- Antes de `acoesPossiveis`, ponha `t.limite` e o recibo; ao continuar, limpe `limite`, `cartao` e `interrompido`. Cartão aberto = `esperando_resposta`; o `nao_concluido` fica no recibo.
- `recuperar` devolve também os interrompidos de aberturas anteriores: use id de mensagem fixo por trabalho, para não repetir o aviso.
- `areaSensivel` aqui é booleano; o de `sinais.ts` devolve lista.

**Interpretações do plano, para você confirmar**
- `subir-nivel`: a 4.3 exige teste quebrado, falha repetida ou delegação recusada; a 5.2 e a 5.5 dizem qualquer limite. Segui a 4.3: em tempo ou turnos, só aparece se o recibo tiver item "não concluído".
- `mudar-contrato` não aparece com cartão aberto. `revisar-diff` some depois de uma revisão feita.

**Lacunas em arquivos de outros donos**
- `testesDeAntes` não existe em `MsgCtx`: a T2.1b deve gravar em `ctx.trabalho.ctx.testesDeAntes`; `paraSalvar` preserva.
- `custoEspecialistas` não é salvo e volta a zero ao retomar. O teto antigo de US$ 3 recomeçaria, se ainda existir.
- `prefixo` é uma coluna só, de texto: a T2.1c precisa guardar a impressão dentro dela.
- Quem exclui projeto precisa chamar `RepositorioSqlite.removerProjeto`; o do registro não apaga trabalhos.

**Não conferido:** uso dentro da `Conversa` (ninguém importa `trabalho.ts` ainda) e um `armes.db` real de usuário; a migração foi testada com o esquema antigo recriado. Não achei defeito fora da tarefa.

