# Revisão: Ondas 1C e 1D (381e5d9)

EXEC = executado; LIDO = só lido. Linha sem arquivo = src/projects/manager.ts. Provas em revisao/onda1cd-scripts (mig-velho, mig-novo, mig-novo2, provas, tec), saídas em revisao/onda1cd-tmp. Nada alterado no repositório; nenhuma chamada paga.

## 1. Tabela

| Item | Estado | Evidência | O que falta |
|---|---|---|---|
| CONT-03 | errado | 3381, 2110; decisoes.ts:447-490 (EXEC decisoes, geral) | resposta trocada volta ao reabrir; respostas sem tema se apagam; `resolverTema`/`validarTema`/`precisaConfirmar` sem uso em produção |
| DESC-04 | parcial | 2735, cartão e plano sincronizado (LIDO); registro por projeto (EXEC dois) | tema não validado; não vi o ajuste na bancada dona ao mudar a suposição |
| DESC-03 | parcial | 2870 recusa tema já decidido (LIDO); fases.ts:1073 | `perguntarEstrito` nunca ligado: `muda` e tema vazios passam (EXEC geral); `avisoProcesso` calculado e ignorado |
| CONT-01 | parcial | 1485, 1546, session.ts:1231 (LIDO) | corte sem aviso na tela (só `.block` é usado); conversa do chefe não recebe, só TAREFA |
| CONT-02 | parcial | 1893, session.ts:1233 (EXEC decisoes) | seção de artefatos sempre vazia; cortes avulsos continuam em 1490, 1800, 3258, 4565, 5755 |
| INC-49 | solto | migracoes.ts:41 sem chamador (EXEC p4) | migrar ao abrir; tirar `planFileOf` 5746 |
| CONT-04 | solto | 3735-3770 inalcançável com fases (EXEC handoff) | gravar handoff no fim das fases |
| CONT-05 | solto | 1945 exige handoff, que nunca existe (EXEC handoff) | depende de CONT-04 |
| CHEF-17 | parcial | 4434, 5478 (EXEC rest2) | estado só no snapshot "antes"; `guardaPlano` é só campo (verificacao.ts:51) |
| ECON-05b | parcial | session.ts:1661 (LIDO) | cartão "desde a sua última mensagem" não existe |
| DESC-16a | parcial | 2789 (LIDO) | só disponível no Produto; sem confirmar bancada escolhida; sem Desfazer |
| CONT-21 | errado | migracoes.ts:122-128, 2121 (EXEC) | dois travamentos/perdas; aviso pré-produto nunca sai |
| ECON-23 | parcial | demo.ts, onda1-e2e.test.ts (LIDO; suíte passou) | e2e da onda testa rotas, não a execução das bancadas pelo demo |
| ECON-19b | ausente | bench/continuidade/ não existe | |
| CHEF-14 | ausente | 1786 (LIDO) | nem técnica desligada existe |
| ECON-04 | parcial | 1483, llm.ts:246 (LIDO) | [MEDIR] nasceu ligado, sem chave para desligar |
| CHEF-13 | parcial | 881 (EXEC pausa) | pausa some ao reabrir; teto de segurança 12 mantido (previsto) |
| ECON-06 | parcial | 3188, verificacao.ts:412 (LIDO) | escolha feita; experimentos sem ledger e tier efetivo não conferidos |
| VERI-07a | errado | 4620-4638, verificacao.ts:22-28 (EXEC nivel, tec) | cartão promete revisão de código inexistente; reabrir desfaz o Produto |
| DESC-01a | parcial | 611 (LIDO) | oferta a projeto existente não existe; "Pular" o Produto inteiro não achado |
| CHEF-16a | feito | chefe.ts rotuloEstadoBancada (LIDO) | tela é de outro revisor |
| CHEF-15a | errado | 2080-2107, 4203 (EXEC direto, direto3) | ver achado 7 |
| CHEF-23 | feito | server.ts:237, fiacao.test.ts:140 (LIDO) | tela é de outro revisor |
| UI-02 (núcleo) | n/v | | dados dos cartões existem; tela é de outro revisor |

Contagem (24 linhas): feito 2, parcial 12, solto 3, errado 4, ausente 2, n/v 1.

## 2. Achados

1. CRÍTICO, EXEC (mig-novo2 p3-retomar e p3-parar). Tarefa por fazer de projeto antigo é pulada e marcada como feita. migracoes.ts:122-128 grava `estado:"pendente"`; fases.ts:186, 278, 410 só reconhecem `"aberta"`. Banco do 1405cec com t1 feita, t2 rodando, t3 por fazer: após t2 abre "fase pronta"; ao aprovar, t3 fica `feita:true` sem execução. Correção: migrar para `aberta` e converter bancos que já têm `pendente`.
2. CRÍTICO, EXEC (mig-novo p1; mig-novo2 p2-parar). Projeto antigo na fase Infraestrutura da Front-end trava sem aviso. A fase saiu da bancada e 2121 chama `migrarEstadoFasesLegado` sem as fases válidas. Aprovar o cartão deixa a bancada parada, sem cartão; iniciar de novo responde ok e nada roda. Correção: passar as fases da definição e avançar para a próxima existente.
3. ALTO, EXEC (decisoes). Resposta trocada volta a valer ao reabrir. 3381 grava em `b.decisions` e no registro; 2110 "migra" de novo a cada abertura, com tema `geral`. "Google" trocado por "E-mail e senha": depois de reabrir as duas ficam ativas e vão ao pedido do Banco. Correção: migrar uma só vez e parar de gravar no formato antigo.
4. ALTO, EXEC (geral). Perguntas sem tema são aceitas e cada resposta apaga a anterior. Três respostas, uma ativa; a API recebeu uma de três. decisoes.ts:447-490. Correção: `geral` não substitui.
5. ALTO, EXEC (handoff). Entrega entre bancadas e portão não existem na prática. 3656-3668 retorna antes de 3735. API concluída com pendência bloqueante: zero handoffs, sem plano/entregas, chefe recebe "decida o próximo passo". Correção: salvar handoff no ramo com fases e em `decidirDescoberta`.
6. ALTO, EXEC (nivel, tec). Cartão de nível promete revisão independente de código que nunca roda. 4636-4638 não passa as técnicas ativas; a técnica `revisor-codigo` não existe em lugar nenhum, então a política real é `nenhum` em Equilibrada e Forte. API, Banco etc. ficam sem revisor em todos os níveis. Correção: criar a técnica ou tirar a promessa.
7. ALTO, EXEC (direto, direto3). Ajuste direto: cartão "Ajuste direto aplicado. Nenhum arquivo alterado" sai antes de o agente agir; "Desfazer" com a bancada rodando/esperando (erro 409 engolido, 4206) ou após reabrir (mapa em memória, 366) não faz nada e não avisa. Reaberto: arquivo continuou lá. Sem reabrir e com a bancada concluída, Desfazer funcionou. Se a descoberta não acabou, roda a fase Referências em vez do ajuste. Correção: cartão no fim da execução, snapshot gravado no cartão.
8. ALTO, EXEC (mig-novo p4, mig-novo2 p4-parar). Plano antigo `src/PLANO-<id>.md` ignorado: a bancada recomeça da descoberta com "plano ainda não existe"; o aviso de projeto anterior ao Produto nunca aparece.
9. MÉDIO, EXEC (nivel). Reabrir com o cartão de nível aberto tira o Produto de concluído: vira esperando, depois parado; iniciá-lo reabre a aprovação (2136, 4146).
10. MÉDIO, EXEC (decisoes). "login" não é reconhecido como "autenticacao": a pergunta volta em outra bancada.
11. MÉDIO, EXEC (pausa). "Pausar" some ao reabrir.
12. MÉDIO, EXEC (rest2). Restaurar snapshot "depois" devolve arquivos mas não fases, e zera os passos na tela.
13. MÉDIO, LIDO. Guarda do plano não implementada.
14. BAIXO, EXEC (pausa). Projeto sem nível escolhido aparece como "equilibrada", mas roda a regra antiga.

Funcionou (EXEC): decisão da Front-end chega ao pedido da API; restaurar snapshot "antes" volta fase, passos e arquivos e mantém decisões do usuário; pergunta aberta no banco antigo é respondida e segue; retomada da execução interrompida; filas de código e de perguntas sobrevivem ao reinício; dois projetos ao mesmo tempo não misturam planos nem decisões.

## 3. Não conferido
- Bancos de formatos anteriores ao 1405cec; reinício no meio de `verificar` e `checar` (só autor, pergunta, cartão de fase, nível, direto e filas).
- Verificação nas telas; afinidade de roteamento com provedor real; taxas de cache.
- DESC-16a, ECON-06, CHEF-16a, CHEF-23 e CONT-01 só por leitura.
