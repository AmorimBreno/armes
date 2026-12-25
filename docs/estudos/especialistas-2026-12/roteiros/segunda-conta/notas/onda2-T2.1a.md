Tarefa T2.1a (plano, linhas 1651-1671). Depois dela vêm T2.1b (conferências e recibo) e T2.1c (prefixo e conversa longa), no mesmo
conversa.ts: deixe os pontos de entrada delas claros e não as faça. Leia também: tabela dos níveis (13-66), 2.6, 2.7, 2.12, seção 3
(o que é salvo), 5.1, 5.2 (com 5.2.1), 5.5, 5.11 e 7.3. Use de verdade: src/tecnicas/limite-mensal.ts (T1.2), src/conversa/trabalho.ts
e registro.ts (T1.7), sinais.ts e recibo.ts (T1.13), historico.ts (T1.12).
Cuidados: sem h.trabalhos (testes antigos, anfitrião simples) a conversa continua funcionando em memória; o trabalho é salvo antes de
qualquer espera por cartão; Parar no meio de um cartão, de uma ferramenta e de um especialista solta tudo; nenhuma chamada de modelo
depois do limite do mês; Continuar duas vezes seguidas não roda dois trabalhos.

Notas de quem fez trabalho.ts e registro.ts (T1.7), já conferidas e no commit 11d651b:
- `doSalvo(c, { id, raiz, trabalho? })`. As delegações voltam de `contadores.delegacoes`: quem salva copia `ctx.delegacoes` para lá.
- `new Relogio(tempoAtivoMs, agora)` já nasce contando. `limiteBatido` recebe as regras sem multiplicar pelas cotas; `limitesBatidos`
  dá todos, para o texto do cartão; `comCotas(regras, cotas)`.
- Ponha o estado final antes de `limiteBatido`: em trabalho `concluido` só conta delegação recusada. Mesma falha repetida e mês não saem
  dos contadores: marque `t.limite`. Antes de `acoesPossiveis`, ponha `t.limite` e o recibo; ao continuar, limpe `limite`, `cartao` e
  `interrompido`. Cartão aberto = `esperando_resposta`; o `nao_concluido` fica no recibo.
- `recuperar` devolve também os interrompidos de aberturas anteriores: use id de mensagem fixo por trabalho, para não repetir o aviso.
- `areaSensivel` ali é booleano; o de sinais.ts devolve lista. `custoEspecialistas` não é salvo; veja se ainda faz falta.
- `subir-nivel` segue a seção 4.3: em tempo ou turnos, só com item "não concluído" no recibo.
