# T2.2 delegação e ferramentas

## Pedido

Você vai fazer a tarefa T2.2 da implementação dos cinco níveis do Armes (C:/Users/breno/Projects/armes): a delegação aos especialistas por nível e a caixa de ferramentas do chat com as peças da onda 1 ligadas.

Leia, nesta ordem:
1. C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/onda2/comum.md (e as regras que ele aponta)
2. C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/onda2/T2.2.md (tem as notas de quem fez cada peça)
3. As linhas do plano que os dois citam.

Situação: em commit estão T1.1, T1.5 (ferramentas/processos.ts), T1.6 (especialistas, entrega, delegacao), T1.7, T1.8 (skills.ts), T1.11/T3.4 (imagem.ts, tela.ts), T1.13/T3.2. Quase fechadas, na pasta, com testes passando: T1.2 (src/tecnicas/limite-mensal.ts, src/core/llm.ts), T1.3/T3.3 (ferramentas/arquivos.ts, web.ts), T1.4 (src/agent/permissions.ts, a opção de rede "perguntar"), T1.9 (src/tecnicas/mcp.ts). Use as assinaturas de lá e não mude esses arquivos. Se a T1.4 ainda não tiver fechado quando você chegar no `bash` com rede, deixe essa parte por último. A T2.1a (conversa.ts, niveis.ts, cartoes.ts, equipe.ts, eventos.ts, demo.ts) e a T2.3 (projetos e servidor) correm ao lado; outro agente está em src/agent/tools.ts corrigindo só o Parar do bash.

Grave o código cedo e em passos que compilam, porque uma parada pelo limite de uso pode acontecer: nada importante só na sua cabeça. Não abra subagentes, não faça commit.

Pronto quando: tudo o que o "Entrega" da T2.2 lista está feito; test/niveis-delegacao.test.ts cobre os casos da lista; os testes antigos da conversa (conversa, conversa-falhas, conversa-medicao, niveis, costuras, altos-revisao, especialistas-cabecalho) passam, fora o que depender de um arquivo da T2.1a no meio de uma mudança; typecheck limpo. Termine com o relatório curto pedido nas regras.

## Mensagens do coordenador, em ordem

12-25T04:37
Para a T2.2: as ferramentas de arquivo e web estão em commit. `ferramentasDeArquivo(aoLer, { prazoMs })` (aoLer vem primeiro e serve para preencher `feito.lidos`). Em ferramentas.ts, `o.ctx.dominios ?? new Set()` cria um conjunto novo a cada chamada e perde a permissão: a T2.1a vai criar `ctx.dominios` no começo do trabalho; se ele faltar (teste antigo), guarde o conjunto criado no próprio ctx. `usar_skill` já descreve pasta e `#2` em `arquivo`: não precisa mexer em descricoes.ts por isso.

---


Para a T2.2: as ferramentas de arquivo e web estão em commit. `ferramentasDeArquivo(aoLer, { prazoMs })` (aoLer vem primeiro e serve para preencher `feito.lidos`). Em ferramentas.ts, `o.ctx.dominios ?? new Set()` cria um conjunto novo a cada chamada e perde a permissão: a T2.1a vai criar `ctx.dominios` no começo do trabalho; se ele faltar (teste antigo), guarde o conjunto criado no próprio ctx. `usar_skill` já descreve pasta e `#2` em `arquivo`: não precisa mexer em descricoes.ts por isso.

---

12-25T04:38
Para a T2.2: a T1.2 fechou. Só embrulhe com `llm.contarNoMes` o motorista do modo demo (ou outro que não venha de `agentDriver`): o que vem de `llm.agentDriver` já conta sozinho, e embrulhar cobraria duas vezes. O erro do limite do mês não traz valores de propósito ("US$ 500" seria lido como erro 500 e repetiria a chamada): não ponha o valor no erro.

---


Para a T2.2: a T1.2 fechou. Só embrulhe com `llm.contarNoMes` o motorista do modo demo (ou outro que não venha de `agentDriver`): o que vem de `llm.agentDriver` já conta sozinho, e embrulhar cobraria duas vezes. O erro do limite do mês não traz valores de propósito ("US$ 500" seria lido como erro 500 e repetiria a chamada): não ponha o valor no erro.

## Entrega do agente

Não entregou: parou pelo limite de uso.
