# T2.1a trabalho, limites e cartões

## Pedido

Você vai fazer a tarefa T2.1a da implementação dos cinco níveis do Armes (C:/Users/breno/Projects/armes). É a tarefa central: o Chefe roda por nível, salva o trabalho e para direito em cada limite.

Leia, nesta ordem:
1. C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/onda2/comum.md (e as regras que ele aponta)
2. C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/onda2/T2.1a.md
3. As linhas do plano que os dois citam.

Situação: T1.7 (trabalho.ts, registro.ts) e T1.6 estão em commit. T1.2 (src/tecnicas/limite-mensal.ts, src/core/llm.ts, src/core/falhas.ts) e T1.13 (sinais.ts, recibo.ts) estão na pasta, com testes passando, e os donos só estão fechando detalhes: use as assinaturas de lá e não mude esses arquivos. A T2.2 (delegacao, ferramentas, modelos, projeto) e a T2.3 (projetos e servidor) correm ao lado.

Grave o código cedo e em passos que compilam, porque uma parada pelo limite de uso pode acontecer: nada importante só na sua cabeça. Não abra subagentes, não faça commit.

Pronto quando: tudo o que o "Entrega" da T2.1a lista está feito; test/niveis-limites.test.ts cobre os casos da lista; conversa.test.ts, conversa-falhas.test.ts, conversa-medicao.test.ts, niveis.test.ts, costuras.test.ts e altos-revisao.test.ts passam; typecheck limpo. Termine com o relatório curto pedido nas regras, incluindo os pontos de entrada que deixou para a T2.1b e a T2.1c.

## Mensagens do coordenador, em ordem

12-25T04:37
Para a T2.1a, um acréscimo pequeno: ao criar o contexto de um trabalho, crie `ctx.dominios` (um Set só, do começo ao fim do trabalho, também ao retomar) e ponha nele os domínios dos endereços que o usuário escreveu no pedido, com `dominioDe`, de src/conversa/ferramentas/web.ts (em commit). Sem isso, a permissão por domínio se perde a cada chamada. Só o texto do usuário conta: endereço vindo de arquivo, página ou modelo, não. Um teste para isso basta.

---


Para a T2.1a, um acréscimo pequeno: ao criar o contexto de um trabalho, crie `ctx.dominios` (um Set só, do começo ao fim do trabalho, também ao retomar) e ponha nele os domínios dos endereços que o usuário escreveu no pedido, com `dominioDe`, de src/conversa/ferramentas/web.ts (em commit). Sem isso, a permissão por domínio se perde a cada chamada. Só o texto do usuário conta: endereço vindo de arquivo, página ou modelo, não. Um teste para isso basta.

---

12-25T04:41
Para a T2.1a, mais um detalhe pedido pela tela: em `estado().trabalho` e no evento `trabalho`, mande também `simplificar: true` quando o usuário já pediu "Terminar mais simples"; sem isso, o botão reaparece ao recarregar.

---


Para a T2.1a, mais um detalhe pedido pela tela: em `estado().trabalho` e no evento `trabalho`, mande também `simplificar: true` quando o usuário já pediu "Terminar mais simples"; sem isso, o botão reaparece ao recarregar.

## Entrega do agente

Não entregou: parou pelo limite de uso.
