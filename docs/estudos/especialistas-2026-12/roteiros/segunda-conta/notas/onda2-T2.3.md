Tarefa T2.3 (plano, linhas 1732-1777). Leia também: 2.6, 2.7, seção 3 inteira, 4.1 e 4.2, 5.11, 7. A tela (T2.4) já foi escrita contra a
seção 4: não mude nome de rota, campo nem evento. `Conversa` está sendo completada pela T2.1a ao mesmo tempo: compile contra os métodos
que já existem e, no que só ela implementa, teste com um dublê; diga no relatório o que ficou para conferir depois.
Cuidados: a chave nunca aparece em resposta, evento, banco ou log; migração de banco antigo sem as colunas novas; no Windows, excluir o
projeto com processo vivo e com o SQLite aberto; nenhum `new Llm(` fica sem o limite mensal.
Notas da T1.7: excluir projeto precisa chamar `RepositorioSqlite.removerProjeto` (src/conversa/trabalho.ts); o do registro não apaga trabalhos.
Notas da T2.6 (bancada no limite do mês), que passam para você:
1. `decidirCartaoPosExecucao` em src/projects/manager.ts (perto da linha 4581): Continuar e Pedir correção marcam o cartão como respondido
   antes de `startBench` conferir o saldo. Chame `checkCap` antes de gravar `picked`; sem saldo, 409 e o cartão continua aberto. Escreva
   o teste (test/limite-bancada.test.ts tem a montagem).
2. `projeto` em LlmCall e AgentDriverSpec: a `Session` não preenche, e aí o gasto de bancada entra em `gastos_mes` sem projeto. Faça
   chegar (você pode tocar em src/core/session.ts só para isso).
Da T1.1 (pronta): `PUT /api/settings/models` já aceita `limites.mensalUsd` (1 a 10.000; null volta a 30) e `conversa: { chefe?: { modelo,
esforco? } | null, segundoRevisor?: { ligado?, modelo?, esforco? } | null }` pelo `ajustes.setModelos`; `ajustes.view` traz `limites.mensalUsd` e
`modelos.conversa`. Ninguém testou por HTTP: teste.
