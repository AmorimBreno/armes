# Onda 0A: verificação

Scripts e saídas em `revisao/onda0a/` (p1, p2, p3, p5, p8, p14, p17, p18, p20, p21, p22, p23, p24 `.mts`/`.log`), rodados contra `copia` (381e5d9) pela porta pública.
p21 e p24 usam só a porta pública. Os demais cenários de implementação partem de `b.fase` gravado no store (como o próprio teste do Gemini faz); todo o resto passa por `startBench`/`send`/`decide`.

## Tabela

| Item | Estado | Evidência | O que falta |
|---|---|---|---|
| ECON-17a | parcial | `snapshot` injetável em `manager.ts:278`; `test/fluxo-chefe.test.ts` usa send/decide/startBench | teste do INC-21 "sem fases" usa `api`, que agora tem fases (`bancadas/api/bancada.yaml:13`): o caminho sem fases ficou sem teste e está quebrado; INC-20 só cobre `concluir_fase` |
| INC-01 | feito | `manager.ts:1874-1890`, `orquestracao.ts:82` ; 5 casos passam (confirmado também pelo coordenador) | — |
| CHEF-21 | parcial | `cartoes.ts`, `manager.ts:4078`, reconcile `:2134-2148` (executado com e sem fases) | "Aceitar assim" fecha a bancada inteira; cartão de nível rebaixa Produto concluído; faixa de custo não é exigida; espera de contrato/fila sem cartão |
| INC-21 | errado | `manager.ts:3640-3665, 3834-3855` | retomada automática sem fases trava; parada depois de `concluir_fase` fica `idle` sem cartão; TAREFA do chat para sem cartão |
| ECON-22 | feito | executado (p22): heavy US$ 0,89 termina; US$ 3,33 para com cartão `usd`; limite do usuário 0,30 para e 10 libera; medium 1,14 termina, 1,50 para | corta só depois do turno que estoura (normal) |
| INC-04 | errado | `session.ts:1395-1440`, `manager.ts:3602-3612` | `concluir_tarefa` fura o check; "Aceitar assim" falsifica o progresso; "sem prova" nunca sai nas bancadas com fases |
| INC-05 | parcial | `fases.ts:224-239`, cobrança `manager.ts:1604-1618` | veredito contraditório ou citado aprova |
| INC-06 | errado | `fases.ts:376-394, 404-416` ok na sessão viva; `migracoes.ts:117-128` grava estado `pendente`, que `fases.ts:187` não conhece | estado antigo/novo só com `feita` não abre igual: tarefas não feitas são puladas depois de reabrir o app |
| INC-07 | parcial | `loop/comando.ts` | recusa real classificada como falha; `npm test \|\| true` e `echo npm test` passam como prova |
| INC-20 | errado | `fases.ts:1167` ok para `concluir_fase`; `fases.ts:1326` não passa a marca | `concluir_tarefa`, a ferramenta que o pedido manda usar, encerra sem cutucada, check nem portões; "inconclusiva" nunca é gravada |
| INC-13/27/26 | parcial | 4+11 turnos terminam; ajuste com fala literal refaz; resumo e fala vão ao Planner (executado) | snapshot existe no git sombra mas não há como restaurar; aviso automático é consumido como ajuste |
| INC-14/15/55 | feito | executado: troca de sessão, fala longa, resumo inteiro, duas aprovações listadas | decisões antigas somem sem aviso (3 de 8) |
| INC-17/19 | errado | `manager.ts:2382-2440` | sucesso/veredito lidos antes de o resultado ser aplicado: invertidos |
| INC-36 | feito (parcialmente executado) | `manager.ts:3372-3375, 4046-4060` | — |

## Achados

0. **CRÍTICO, executado (p20). Reabrir o app faz pular todas as tarefas que faltam.** `definir_tarefas` grava `feita:false` sem `estado` (`manager.ts`, `definirTarefas`); a cada início, `reconcile` (`manager.ts:2121`) chama `migrarEstadoFasesLegado`, que deriva `estado:"pendente"` (`migracoes.ts:128`). `passoInicial` só procura `"aberta"` (`fases.ts:187`). Resultado: 3 tarefas registradas, reinício, Iniciar → nenhuma execução, cartão "a fase Implementação está pronta para a sua aprovação", aprovar → "todas as fases aprovadas". **Prova só pela porta pública (p21):** API cria 3 tarefas, faz a Rota 1, o app fecha no meio da Rota 2, reabre, "Retomar" → roda só a Rota 2; a Rota 3 nunca executa, a etapa aparece feita, bancada `done` e o chefe diz "o projeto chegou ao fim". Vale para API, Front-end e toda bancada com tarefas. `resumoDasTarefas` nem lista as `pendente`. Correção: migrar para `aberta` (e tratar `pendente` já gravado como `aberta`).

1. **CRÍTICO, executado (p1 P12, p18 G0). `concluir_tarefa` fura check, portões e regra de parada.** `fases.ts:1326` chama `encerrar(...)` sem `verificarAntesDeEncerrar`; `loop.ts` só roda `verifyBeforeStop`/`review` com essa marca. Check que sempre falha + grava + `concluir_tarefa` sem rodar nada → `t1: aprovada`, bancada `done` "Concluído", chefe avisado "Todas as fases concluídas", "o projeto chegou ao fim". Com segredo no arquivo: por texto o portão devolveu 3 vezes; por `concluir_tarefa`, zero, e a tarefa foi aprovada. Correção: passar `true` em `fases.ts:1326` e só gravar o estado depois do `review`.
2. **CRÍTICO, executado (p1 P1/P1b). "Aceitar assim" na conferência conclui a bancada inteira.** `manager.ts:4131-4137`: em bancada com fases marca todas as etapas e `state=done`. Conferência falha na 1ª fase (D1) ou na 1ª de 3 tarefas → D2/implementação/T2/T3 aparecem feitas sem terem rodado e o chefe diz que o projeto terminou. Correção: com fases, aceitar só o passo e seguir por `depoisDoPassoDaFase`.
3. **CRÍTICO, executado (p2, p18). Retomada automática de bancada sem fases trava para sempre.** `manager.ts:3834-3846` grava `state="running"` e chama `startBench`, que recusa "já está rodando"; o `.catch(() => {})` engole. Bancada presa em "Continuando de onde parou", sem cartão; Iniciar recusa, Parar não libera, Restaurar recusa; só reiniciar o app solta. Atinge bancadas criadas pelo usuário (nenhuma embutida é sem fases) em maxTurns, tempo e erro do provedor. Correção: `state="idle"` antes de chamar e não engolir o erro.
4. **ALTO, executado (p3 P4). Parada depois de `concluir_fase` fica `idle` sem cartão.** `manager.ts:3640` exige `!passo.concluiu`; `depoisDoPasso` devolve `parar` (`fases.ts:271`). Limite atingido durante a cutucada → "Parado", zero cartões. Correção: tratar toda execução não `done` sem `perguntou` como parada.
5. **ALTO, executado (p5). Aviso automático vira "ajuste" do plano.** `session.ts` `send` consome qualquer mensagem quando `esperandoAjuste`; `avisarChefe` usa o mesmo `send`. Clicar "Pedir ajuste" e uma bancada terminar antes de o usuário escrever → Planner (heavy) refaz com "Aviso do Armes: a bancada API terminou…" e o aviso se perde. Correção: ignorar mensagens que começam com `AVISO_DO_ARMES`.
6. **ALTO, executado (p3 P6). Parar apaga cartões de aprovação e pergunta de todas as bancadas.** `manager.ts:4505-4530`. Fase pronta esperando aprovação: Parar fecha o cartão com "—" e Iniciar roda a fase inteira de novo (pago). Em `1405cec` `stop()` só mexia nas sessões (só lido). Correção: não fechar cartões pós-execução.
7. **ALTO, executado (p3 P7). Métrica invertida.** `medir` roda no evento, antes de `onBenchEnd` aplicar o parecer: a verificação que reprovou é gravada `aprovado/sucesso=true` e a que aprovou, `corrigir/sucesso=false`; autor de tarefa reprovada conta como sucesso. Correção: medir no fim de `onBenchEnd`.
8. **ALTO, executado (p8, p14). Veredito contraditório aprova.** `fases.ts:226` pega a 1ª ocorrência: "Não posso dar VEREDITO: aprovado, o botão não funciona" e "VEREDITO: aprovado / CORRIGIR: - [login] não envia" → tarefa aprovada, sem aviso. Correção: exigir linha própria e tratar vereditos divergentes ou lista CORRIGIR como inconclusivo.
9. **ALTO, executado (p8, p18). Prova falsa de teste.** `echo npm test` satisfaz "verificação passando" com nível Equilibrada e vira evidência "echo npm test · pass"; `npm test || true`, `npm test | tail`, `npm test; echo done`, `npx vitest --version` e 0 testes também dão `passou` quando a saída não casa com a lista de falhas. `comando.ts:22`.
10. **MÉDIO, executado (p8). Recusa real não é `recusado`.** O núcleo devolve `erro: requer aprovação (...)` (`tools.ts:48`) e `erro: interrompido`; `RECUSA_RE` não conhece nenhum: dá `falhou`. O teste usa um texto que o app nunca produz ("permissão negada pelo usuário").
11. **MÉDIO, executado (p3 P13). Pergunta + conferência na mesma bancada.** Check falho não esgotado seguido de `perguntar` abre dois cartões; `pending` aponta para a conferência; aceitar nela conclui a bancada com a pergunta ainda aberta.
12. **MÉDIO, executado (p5). Snapshot do TAREFA não é restaurável.** `manager.ts:1495-1503` descarta o id; `restoreBench` exige snapshot da bancada; nenhuma rota lista o git sombra.
13. **MÉDIO, executado (p14). TAREFA do chat que estoura turnos** termina em texto "Execução encerrada", sem cartão.
14. **MÉDIO, executado (p14). Cartão de nível + reinício** rebaixa o Produto de `done` para `waiting` e, ao responder, `idle`.
15. **MÉDIO, só lido. "sem prova" e handoff** só existem no ramo sem fases (`manager.ts:3741-3830`); nas bancadas embutidas, todas com fases, o aviso ao chefe diz só "Todas as fases concluídas".

16. **ALTO, executado (p24). "Pedir ajuste" no cartão "Retomar a execução interrompida?" trava a bancada.** O cartão de retomada herdou as opções do plano (`manager.ts:2236`: Aprovar / Pedir ajuste; antes havia Rejeitar). Na bancada, `pedirAjusteAprovacao` marca a sessão da bancada (`manager.ts:4021-4036`), mas a próxima mensagem vai para a sessão do chat. Cartão fechado, bancada `waiting` sem cartão nenhum; só Parar libera. Correção: opções próprias para a retomada (Retomar / Encerrar).
17. **MÉDIO, executado (p23). Espera de contrato não vira cartão por desenho.** Em `startBench` (`manager.ts:4271-4288`) a espera é checada antes de existir execução: grava `esperandoContrato`, uma nota de sistema e volta com `waiting:true` e `state: idle`. CHEF-21/INC-21 só abrem cartão em `onBenchEnd`, depois de uma execução terminar, então essa parada está fora do motor. E `reavaliarEsperasDeContrato` (`manager.ts:5424-5436`) só apaga a marca quando o contrato chega: não reinicia a bancada (só lido). Correção: cartão com "Iniciar <produtora> agora" / "Seguir sem o contrato".
18. **MÉDIO, executado (p23). "Continuar de onde parou" que não pode iniciar falha calado.** `manager.ts:4108-4110` (e 4127, 4208, 5472) engole o erro de `startBench`: com o teto do projeto atingido, o cartão fecha, a bancada fica `idle` e nenhuma mensagem aparece.
19. **BAIXO, executado.** Das 8 decisões longas (400 caracteres) o chefe recebe 3, sem indicação de que faltam (`manager.ts:1803-1812`). Bloco duplicado: a nota diz "bancada não iniciada", embora a primeira tenha sido iniciada.

## Observações positivas (executado)
Parecer vazio e prosa sem veredito → inconclusivo, tarefa reprovada, nos três lugares. Tarefa reprovada no teto aparece como reprovada e a independente termina. Erro 401 no autor e no verificador → cartão de parada, que sobrevive ao reinício. `perguntar` com arquivo alterado não recebe cutucada. Cartões parada/conferência/portão/nível sobrevivem ao reinício e aceitam resposta, com e sem fases.

## Não conferido
- Tela: cartão genérico para `kind` inventado só lido em `global-chat.js:399-434` (o código trata); app desktop não aberto.
- INC-36: o registro de permissões em `aprovacoes` só lido (meu cenário não chegou a pedir permissão).
- Falha de cada teste do ECON-17a no commit 1405cec não reexecutada.
- Erro 429/5xx com a retomada real (só maxTime e o código comum do ramo); parecer estruturado contraditório (`relatar_parecer`) só lido.
- [MEDIR] do INC-07(b): não vi técnica correspondente; não aprofundei.
- Handoff em bancada com fases e pacote de revisão: citados, fora da fatia.
