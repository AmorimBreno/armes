# Revisão onda1a (Onda 1A + seção 6)

Suíte lida em `scratchpad/suite.log`: 854 passam, 1 pulado, exit 0. Provas: `revisao/onda1a-prova.mts`, `onda1a-prova2.mts`, `onda1a-stat.mjs` (rodados contra `scratchpad/copia`, provedor falso, US$ 0).

| Item | Estado | Evidência | O que falta |
|---|---|---|---|
| ECON-01 | errado | `src/projects/manager.ts:2364-2460`, `src/tecnicas/metricas.ts` | esquema existe, mas custo do provedor é gravado como tabela; veredito atrasado uma rodada; grupo "usuário" e vários campos nunca gravados; conversa do chefe fora; tela não mostra |
| ECON-03 | errado | `manager.ts:906`, `src/tecnicas/retrabalho.ts:336-490` | ajuste contado em dobro; custo por pergunta sempre 0; classifica mensagem sem entrega anterior; sem tela; sem rótulos do dono |
| ECON-17b | parcial | `test/fuzz-fluxo.test.ts` | mil sequências só nas funções puras; gerente em 10 voltas e com git real; nenhuma violação plantada; sem fixtures do parser |
| ECON-12 | errado | `src/ajustes/index.ts:557`, `src/tecnicas/ledger.ts` | porta só vale se o cliente mandar `promover:true`; nenhum ledger.yaml; CI não acusa perfil-v17 (versão 17) sem entrada; NEGATIVOS escrito à mão |
| ECON-15 | parcial | `test/fiacao.test.ts` | sem varredura de exports, sem campo volátil plantado, sem teto de tokens, sem prompt × gravarEm; teste de bytes é tautológico |
| ECON-13 | ausente | `bench/micro/` não existe | tudo (inclusive a parte sem custo e a doutrina em TECNICAS.md) |
| CHEF-03 | ausente | `bench/chefe/` não existe | casos, grader, linha de base |
| ECON-02 | parcial | `src/tecnicas/custos.ts`, rota `/custos` | papéis trocados; `custo:comparar` não existe; chefe não usa; sem tela; guarda só em teste |
| ECON-20 | ausente | `bench/app/` não existe | bateria, roteiro, pacotes (execução paga pendente é legítima) |
| ECON-19a | ausente | `bench/intencao/` não existe | tudo |
| VERI-13a | ausente | `bench/verificadores/` não existe | tudo; `tierAlvo: "medium"` fixo em `manager.ts:3190` sem resultado |
| Seção 6 (KPIs/regra) | parcial | fórmulas do plano certas | nenhuma fórmula em código; KPIs sem tela |

## Achados
1. ALTO, executado. Custo do provedor gravado como "tabela" (`manager.ts:2419-2421, 2454`). Provedor cobrou 0,45 (costSource provider) -> custo 0,45, custoTabela 0,45, fonteCusto "table", custoProvedor vazio, totalProvedorUsd 0; o resumo diz "US$ 0.4500 (tabela: US$ 0.4500)". `llm.ts:224-232` descarta costSource. Correção: levar costSource no TurnUsage/Usage e calcular a tabela pelos tokens.
2. ALTO, executado. Veredito da verificação atrasado uma rodada (`manager.ts:2395-2403`; `onBenchEnd` só grava `parecerVeredito` depois do await do snapshot). Juiz reprova e depois aprova -> gravado "aprovado"/sucesso e depois "corrigir"/fracasso. Todo `done` sem juiz vira "aprovado". Contamina taxa de sucesso das técnicas e custo por entrega. Correção: medir depois de onBenchEnd.
3. ALTO, executado. semAlteracoes nunca entra: mesma corrida (`manager.ts:2430` × `3727`). Bancada marcada "sem alterações" -> métrica false, sucesso, conta como entrega.
4. ALTO, executado. Conversa com o chefe fora da régua: tela US$ 0,07, `/custos` 0 e "ainda não há medições". Só evento `run` chama medir (2354). TAREFA: 0,46 na tela, 0,45 no relatório.
5. ALTO, executado. KPI: 1 clique em "Pedir ajuste" no plano do chat -> 2 (`retrabalho.ts:348-368` compara a hora de criação do cartão com a da resposta, tolerância 5 s). Três pedidos iniciais sem entrega -> 3 "correções".
6. ALTO, executado. Custo por pergunta respondida = 0 sempre que há pergunta respondida e medição (`retrabalho.ts:447-461`): o gatilho "resposta" nunca é gravado (`manager.ts:2405-2413`).
7. ALTO, executado. Ledger contornável: `{ativa:true}` liga técnica [MEDIR] sem ledger; só `{promover:true}` dá 409, e a tela nunca manda isso (`design/catalogo/components/app/settings-view.js:329`).
8. ALTO, lido. Grupo "usuário" e cacheEscritaPrimeiroTurno, imagens, tokensEstimados, ajustesPedidos, classeFalha, fase, tier nunca preenchidos; leem como 0/false, não como "não medido" (`metricas.ts` DEFAULT 0 e `rowToExecucao`).
9. ALTO, executado. Papéis: designer vira "implementador"; Planner e Implementer do TAREFA viram "chefe"; `commander` de custo 0 entra como agente. "atribuído 100%" esconde isso (`manager.ts:2448`).
10. MÉDIO, executado. Rodadas do verificador: 2 passadas reais -> 5 (soma de `rodada` + linha do commander, `custos.ts:232-233`). Turnos +1 por execução (`turns ?? 1`, já era assim em 1405cec).
11. MÉDIO, executado. Fuzz passa `snapshots:`; a opção é `snapshot` (`manager.ts:278, 371`): o falso recebe 0 chamadas e roda git real (25 s). Contraria "sem git real". tsconfig não confere testes.
12. MÉDIO, executado. Reabrir o app na aprovação: agente de antes some de `metricas_agentes` (50% atribuído, metade dos tokens). Custo total da execução certo.
13. MÉDIO, executado, já existia. Gasto em chamada que falhou/retentativa some (0,05 cobrado -> 0): ninguém lê `failedCostUsd` (chain) nem `apiErrorCostUsd` (loop) em session.ts.
14. MÉDIO, lido. `docs/NEGATIVOS.md`: orçamentos e regras de parada/decisão preenchidos depois, com "Assinatura humana: Breno" escrita no commit do modelo. A nota do topo avisa que não houve pré-registro, mas não que esses campos são reconstrução. "2,1% (2/8) de falsos aceites": 2/8 = 25%; 2,1% é sobre as 96. Demais números conferem com as fontes.
15. BAIXO, executado. Interações bloqueantes contam o menu inicial (projeto novo já nasce com 1). `messages(pid, 500)` corta projeto longo (lido).
16. BAIXO, lido. Plano diz "Nada foi implementado" (linha 3) e o commit diz "ondas 0 a 3" implementadas; nenhum documento lista ECON-13, 19a, 20, CHEF-03 e VERI-13a como pendentes.

## Contas
Clopper-Pearson unilateral 95%: 0/20 = 13,91%; 1/30 = 14,86% (plano certo). Wilson 15/30 = 33-67; 21/30 = 52-83 (certo). Tabela 6.4: 89, 36, 44, 29 certos; 40x5 = 8,4 a 18,8 (certo). Nenhum código calcula isso.
Cache: `input` inclui leitura+escrita e a taxa não dobra (lido e coerente com as provas). Custo por execução = soma dos turnos, sem dobrar.

## Não conferido
Painel do provedor, custo real, desktop aberto, claude-cli, precisão do classificador em mensagens reais (as 30 do teste são do próprio autor).

Nota: o cartão de nível nunca recebe custo medido (`manager.ts:4640` não passa `custo`); diz sempre "Custo ainda não medido", o que é honesto, mas não usa a faixa de ECON-02 nem quando há amostra.
