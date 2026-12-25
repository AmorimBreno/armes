# T1.5 processos em segundo plano

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Sua tarefa é a T1.5 do plano (Processos em segundo plano), inteira. Arquivos só seus: src/conversa/ferramentas/processos.ts, test/processos.test.ts. Leia também as linhas 978-993 do plano (o que é só memória e quando os processos são encerrados). Além da classe Processos e de encerrarOrfaos(db, o?), exporte `ferramentaProcesso(p: Processos): FerramentaDaConversa` e `rodarEmSegundoPlano(p: Processos, args, ctx: CtxFerramenta): Promise<string>` (o ramo `segundo_plano` do bash; quem monta o bash é outra tarefa). A tabela conversa_processos é criada por você na conexão que receber (DatabaseSync). Os testes criam processos de verdade: garanta que nenhum sobra depois deles, nem quando um teste falha, e nunca encerre processo que o teste não criou.

## Mensagens do coordenador, em ordem

12-24T23:30
O limite de uso que interrompeu você foi liberado: continue a T1.5 (processos em segundo plano) de onde parou. O git status não mostra arquivo seu ainda. Faça a tarefa, rode o typecheck e os seus testes, confira que nenhum processo de teste ficou vivo (só os que você abriu), e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T1.5 (processos em segundo plano) de onde parou. O git status não mostra arquivo seu ainda. Faça a tarefa, rode o typecheck e os seus testes, confira que nenhum processo de teste ficou vivo (só os que você abriu), e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---

12-25T04:32
O limite de uso renovou: feche a T1.5, com prioridade alta. Rodei test/processos.test.ts agora: só falha "comando que sai na hora volta com a saída e o código, sem linha no banco". Você ia aplicar duas edições com node: confira se entraram. Compare com a lista de entrega e de testes da T1.5 no plano, complete só o que faltar, confira que nenhum processo seu ficou vivo e entregue o relatório final curto.

---


O limite de uso renovou: feche a T1.5, com prioridade alta. Rodei test/processos.test.ts agora: só falha "comando que sai na hora volta com a saída e o código, sem linha no banco". Você ia aplicar duas edições com node: confira se entraram. Compare com a lista de entrega e de testes da T1.5 no plano, complete só o que faltar, confira que nenhum processo seu ficou vivo e entregue o relatório final curto.

---

12-25T04:36
T1.5 aceita e em commit. Mais uma tarefa pequena, porque você já tem o contexto: corrija em src/agent/tools.ts o vazamento que você apontou em `bashAsync` (Parar e tempo esgotado usam só `taskkill /T` e podem deixar vivo um servidor aberto por `npm run dev` ou por `x &`). Primeiro reproduza com um teste que falha (test/bash-parar.test.ts); depois reaproveite as funções de processos.ts, movendo o que for comum para um arquivo que src/agent possa importar sem depender de src/conversa (por exemplo src/agent/arvore-processos.ts), sem duplicar. O Parar não pode ficar mais lento para quem chama: a varredura pode terminar depois de a chamada voltar. Ninguém mais mexe em src/agent/tools.ts agora; permissions.ts é da T1.4. Rode os testes antigos de ferramentas e de laço que cobrem o bash e entregue um relatório de até 12 linhas.

---


T1.5 aceita e em commit. Mais uma tarefa pequena, porque você já tem o contexto: corrija em src/agent/tools.ts o vazamento que você apontou em `bashAsync` (Parar e tempo esgotado usam só `taskkill /T` e podem deixar vivo um servidor aberto por `npm run dev` ou por `x &`). Primeiro reproduza com um teste que falha (test/bash-parar.test.ts); depois reaproveite as funções de processos.ts, movendo o que for comum para um arquivo que src/agent possa importar sem depender de src/conversa (por exemplo src/agent/arvore-processos.ts), sem duplicar. O Parar não pode ficar mais lento para quem chama: a varredura pode terminar depois de a chamada voltar. Ninguém mais mexe em src/agent/tools.ts agora; permissions.ts é da T1.4. Rode os testes antigos de ferramentas e de laço que cobrem o bash e entregue um relatório de até 12 linhas.

## Entrega do agente

T1.5 pronta. O typecheck passa e `test/processos.test.ts` dá 13 de 13 (17 a 25 s o arquivo). As duas edições de ontem tinham entrado. A falha que você viu era do teste: ele exigia ordem entre stdout e stderr, que são dois canais.

**Arquivos** (só estes dois, sem commit)
- C:/Users/breno/Projects/armes/src/conversa/ferramentas/processos.ts
- C:/Users/breno/Projects/armes/test/processos.test.ts

**Exporta:** `Processos` (construtor `{ projeto, db?, prazoMs?, esperaMs?, ler? }`), `encerrarOrfaos(db, o?)`, `ferramentaProcesso(p)`, `rodarEmSegundoPlano(p, args, ctx)`, `lerSistema` e `arvore`.

**O que os testes cobrem**
- **Encerramento:** `npm run dev` com filho; shell que sai e deixa dois servidores; `parar` com o PowerShell bloqueado; saída do núcleo sem `close()`.
- **Queda do núcleo:** `encerrarOrfaos` encerra pai e filho. Mesmo pid com outra hora não é tocado. Sem a lista do sistema, ninguém é tocado e as linhas ficam.
- **Início:** o quinto é recusado; política, usuário, modo planejar e Parar impedem; `npx` pergunta até no autônomo.
- **Saída e erros:** código e saída na hora; saída circular com acento; id desconhecido; pasta inexistente.
- **Segredos:** a chave não chega ao ambiente do processo; segredo no comando não vai para o banco.

**Desvios do plano**
- `taskkill /T` no pid do shell não basta: com `npm run dev` ou `x &`, o Git Bash quebra a ligação com o pai e o servidor sobrevive. Encerro também o grupo do Git Bash. **`bashAsync` (`src/agent/tools.ts`) usa só o `/T` e deve ter o mesmo vazamento no Parar; não testei lá.**
- A tabela guarda uma linha por processo da árvore, não uma por comando.

**Não conferi ou fica de fora**
- Linux e macOS: o código existe, mas não rodou.
- A linha só entra no banco depois de ler a hora no PowerShell (cerca de 1 s; até 10 s com a máquina carregada). Queda do núcleo nesse intervalo deixa órfão sem registro.
- Programa que se desliga do pai de propósito escapa.
- `encerrarOrfaos` não distingue outro núcleo vivo no mesmo banco: encerraria os processos dele.

**Para outros donos**
- `HostConversa` (`tipos.ts`) não tem conexão do banco nem `Processos`. A T2.2 precisa de um dos dois para montar a caixa.
- T2.3: chamar `encerrarOrfaos` na subida, antes de abrir conversas, e limpar a tabela ao excluir projeto.

**Processos:** achei e encerrei quatro que sobraram de um experimento meu de ontem. Busca final pelas marcas dos testes e do experimento: zero vivos.

