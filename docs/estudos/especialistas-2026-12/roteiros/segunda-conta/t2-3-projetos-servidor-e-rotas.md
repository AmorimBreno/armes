# T2.3 projetos, servidor e rotas

## Pedido

Você vai fazer a tarefa T2.3 da implementação dos cinco níveis do Armes (C:/Users/breno/Projects/armes): projetos, servidor e rotas para os níveis Baixo e Médio, com o limite mensal ligado em tudo que gasta.

Leia, nesta ordem:
1. C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/onda2/comum.md (e as regras que ele aponta)
2. C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/onda2/T2.3.md
3. As linhas do plano que os dois citam.

Situação: T1.1 (ajustes e modelos), T1.7 (trabalho.ts) e T1.14 (fechar o app) estão em commit. T1.2 (src/tecnicas/limite-mensal.ts, src/core/llm.ts), T1.5 (src/conversa/ferramentas/processos.ts), T1.10 (src/conversa/ferramentas/desktop.ts) e T2.6 (src/core/session.ts, src/projects/cartoes.ts) estão na pasta, quase fechadas: use as assinaturas de lá e não mude esses arquivos, fora o que T2.3.md permite em session.ts. A T2.1a (src/conversa/conversa.ts e vizinhos) e, daqui a pouco, a T2.2 correm ao lado.

Grave o código cedo e em passos que compilam, porque uma parada pelo limite de uso pode acontecer. Não abra subagentes, não faça commit. Nenhum teste pode usar chave de verdade nem rede paga: servidor em modo demo ou makeLlm falso.

Pronto quando: tudo o que o "Entrega" da T2.3 lista está feito; test/niveis-api.test.ts cobre os casos da lista que não dependem do comportamento novo de Conversa (os outros, escritos e marcados com `todo` e o motivo); os testes antigos de projetos, servidor, chat global e limite-bancada passam; typecheck limpo. Termine com o relatório curto pedido nas regras.

## Mensagens do coordenador, em ordem

12-25T04:36
Para a T2.3: acrescentei ao contrato `HostConversa.bancoDeProcessos?: DatabaseSync` (tipos.ts) e ele já é repassado por projeto.ts. Preencha em conversa-projeto.ts com a conexão do ProjectStore, a mesma do RepositorioSqlite. Na subida do servidor, chame `encerrarOrfaos(db)` (src/conversa/ferramentas/processos.ts, em commit) antes de abrir qualquer conversa. Limite conhecido e aceito: dois núcleos vivos no mesmo banco não são distinguidos.

---


Para a T2.3: acrescentei ao contrato `HostConversa.bancoDeProcessos?: DatabaseSync` (tipos.ts) e ele já é repassado por projeto.ts. Preencha em conversa-projeto.ts com a conexão do ProjectStore, a mesma do RepositorioSqlite. Na subida do servidor, chame `encerrarOrfaos(db)` (src/conversa/ferramentas/processos.ts, em commit) antes de abrir qualquer conversa. Limite conhecido e aceito: dois núcleos vivos no mesmo banco não são distinguidos.

---

12-25T04:38
Para a T2.3: a T1.2 fechou. Chame `mes.limiteMudou()` também ao pôr e ao tirar a chave, senão a tela só troca da conta simulada para a real (ou de volta) no próximo gasto.

---


Para a T2.3: a T1.2 fechou. Chame `mes.limiteMudou()` também ao pôr e ao tirar a chave, senão a tela só troca da conta simulada para a real (ou de volta) no próximo gasto.

---

12-25T04:41
Para a T2.3: a tela (T2.4) está em commit e espera do servidor: `ask.limite` repassado; na mensagem, `nivel, soNesta, trabalho, recibo, acoes`, tirando `acoes` quando a ação for aceita (senão os botões religam); eventos `trabalho`, `uso-mes` e `mcp` com os campos soltos ao lado de `type` e `ts`; `"niveis"` em `/api/versao`. test/tela-niveis.test.ts mostra os formatos. Quando as suas rotas estiverem de pé, confira no navegador com scripts/demo-navegador.ts, numa porta sua: botões do recibo, respostas do cartão `limite`, salvar Chefe e limites, criar projeto com nível e o uso do mês em Geral > Uso. O que depender da T2.1a, deixe anotado no relatório.

---


Para a T2.3: a tela (T2.4) está em commit e espera do servidor: `ask.limite` repassado; na mensagem, `nivel, soNesta, trabalho, recibo, acoes`, tirando `acoes` quando a ação for aceita (senão os botões religam); eventos `trabalho`, `uso-mes` e `mcp` com os campos soltos ao lado de `type` e `ts`; `"niveis"` em `/api/versao`. test/tela-niveis.test.ts mostra os formatos. Quando as suas rotas estiverem de pé, confira no navegador com scripts/demo-navegador.ts, numa porta sua: botões do recibo, respostas do cartão `limite`, salvar Chefe e limites, criar projeto com nível e o uso do mês em Geral > Uso. O que depender da T2.1a, deixe anotado no relatório.

## Entrega do agente

Não entregou: parou pelo limite de uso.
