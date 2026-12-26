# Revisão crítica: arquitetura, resultados e avaliação do Armes

> **Histórico (26/12/2026).** O fluxo de bancadas, o Commander e o grafo de workflows saíram do app (etapa E7). O que este documento diz deles não vale mais; o chat atual está em [API.md](API.md) e [PLANO-VERSAO-SIMPLES.md](PLANO-VERSAO-SIMPLES.md).

> **Nota (superado):** registro histórico de 2026-12-07 (na antiga branch `base-harness`; o branch ativo confirmado pelo dono é `main`, decisão D1). Recomendações deste documento medidas como negativas ou sem ganho no bench — como verificador independente genérico no fim (v19 dobrou o custo sem discriminar), juiz só textual (58% de falsos rejeites), poda de histórico (+28% a +45% de custo), mostrar orçamento a cada turno (v10: 2,8× o custo) e classificador prévio de dificuldade (AUC 0,50) — foram superadas pelas medições atuais e por [`docs/PLANO-FLUXO-DESENVOLVIMENTO.md`](PLANO-FLUXO-DESENVOLVIMENTO.md).

Data: 2026-12-07. Análise somente leitura; este é o único arquivo escrito. Dados até o commit `a2156e7` da `base-harness` e `6b5bd91` da `base-harness-cmp` (essa branch só existe no PC). A bateria da comparação justa que está rodando agora não entrou.

Marcas de evidência:

- **[lido]**: está no código, num doc ou num dado do repositório (com caminho).
- **[calculado]**: recalculado a partir dos `.jsonl` de `bench/vs-claude-code/data/` (método no apêndice).
- **[reproduzido]**: rodei e vi acontecer.
- **[inferido]**: conclusão desta análise, ainda não testada.
- **[resumo]**: veio do resumo de pesquisa sobre harnesses ou de `docs/ESTUDOS-ANALISE.md`; não li as fontes.

## Resumo

1. **A meta "90% nas 9 difíceis" hoje mede só duas tarefas.** Em v12, v14 e Pi medium as outras 7 estão no teto (21 de 21). Com 3 réplicas, chegar a 90% é acertar h6 e h9 em pelo menos 4 de 6 tentativas. O v12 acerta 1 de 6; v14 e Pi medium acertam 2 de 6. [calculado]
2. **Os números ainda não separam os braços.** v12 tem 81% (IC 95% de 63% a 92%), v14 85% (68% a 94%), Pi medium 85% (68% a 94%) e CC 9 de 9 (70% a 100%). Fisher do CC contra o v12 dá p = 0,30. Com 27 execuções por braço, a chance de detectar 81% contra 90% é de cerca de 6%. O CC também falhou h6 na captura de 06/12, então o CC conhecido nas difíceis é 11 de 12, não 100%. [calculado, lido]
3. **Toda falha recente passa no teste visível**: 29 de 29 em v12 a v16 e Pi medium, e 110 de 116 em todas as execuções do PC. O gargalo é verificar, não implementar. [calculado]
4. **O Armes para cedo onde é preciso verificar.** Em h9, as 3 execuções do v12 pararam entre 8 e 10 turnos e falharam. O CC passou com 31 turnos, e o v13, mandado montar um oráculo, passou 3 de 3 com 15 a 28. Turno a mais sozinho não basta (v7 e v8 falharam com 27 a 38); o que conta é checar contra um oráculo. Em h6, as 38 falhas do PC são todas travamento ou estouro de memória do solver (busca exponencial), nunca resposta errada. [calculado]
5. **O ambiente do Armes no bench atrapalha justamente a verificação.** O bash morre aos 25 s, a saída é cortada em 3.000 caracteres, /tmp é proibido enquanto o prompt e o lembrete mandam usar /tmp, o prompt não diz o diretório atual, um bloco `<estado>` falso entra a cada turno e o `edit_file` corrompe `$&` e `$$`. A regra de parada aceita qualquer bash como verificação, inclusive um comando bloqueado ou que estourou o tempo. O Armes é o único braço com bloqueios. [lido, reproduzido]
6. **Há sobreajuste.** O texto ORACLE cita "RegExp, SQLite, semver" e o lembrete do `requireOwnCheck` cita `node:sqlite`. São exatamente as três tarefas que discriminam. [lido]
7. **O app não roda o que o bench mede.** O nó `task` usa Haiku com raciocínio minimal, 12 turnos, descrições curtas e nenhuma regra de parada. [lido]
8. **Economia já é boa.** Pela mesma tabela de preços, o v12 custa US$ 0,019 por tarefa resolvida, o Pi medium US$ 0,023 e o CC da nuvem US$ 0,032. De 60% a 70% do custo é saída (raciocínio); o cache funciona. [calculado]
9. **Multiagente ainda não tem tarefa que precise dele.** Nas 6 tarefas multi, o agente único já faz 100%. [lido]
10. **A regra de leitura da comparação justa não consegue dar "conclusivo".** A permutação por tarefa só chega a p < 0,01 se 8 ou mais tarefas diferirem no mesmo sentido. Com as 3 que discriminam hoje, o menor p possível é 0,25. [lido, calculado]

**Recomendação.** Parar de criar variantes de prompt sobre as 9 difíceis. Primeiro consertar a régua (Fase 0) e o ambiente (v17, sem nenhuma frase nova de prompt). Depois pôr a verificação em código, com um verificador independente no fim (Fase 2). A meta passaria a ser empatar com o CC em tarefas novas, com custo por tarefa resolvida menor (decisão do Breno, seção 8).

## 1. O que foi lido

- **`base-harness`**: `docs/PARIDADE.md`, `docs/CLAUDE-CODE-POR-DENTRO.md`, `docs/ESTUDOS-ANALISE.md`, `HANDOFF.md`, `HANDOFF-PROGRESSO.md`, `bench/vs-claude-code/` (`RODADAS.md`, `run.mjs`, `tasks.mjs`, `armes-config.ts`, `armes-agent.ts`, `data/*.jsonl`), `bench/multi/DIFICULDADE.md`, `bench/routing/RESULTADOS.md`, `bench/hard/tasks/h6-depsolve/`, `docs/cc-captura/`, `src/agent/` (`loop.ts`, `live.ts`, `tools.ts`, `permissions.ts`, `prefix.ts`, `router.ts`), `src/core/session.ts`, `src/core/tool-events.ts`, `src/commander/` (`multi.ts`, `similarity.ts`, `rules.ts`) e `armes.config.yaml`.
- **`base-harness-cmp`** (só no PC, lida com `git show`, sem mexer na pasta): `docs/PLANO-COMPARACAO.md`, `bench/vs-claude-code/cmp/` (`run.mjs`, `env.mjs`, `cc-or.mjs`, `analise.mjs`, `armes-multi.ts`), as capturas de `docs/cc-captura-pc/n3/`, `data/cmp-teste.jsonl` e uma transcrição de n1.
- **Não li**: os 3 PDFs de `docs/estudos` (usei o resumo de `ESTUDOS-ANALISE.md`) e as fontes do resumo de pesquisa sobre harnesses.

## 2. Arquitetura

### 2.1 O que está certo e deve ficar

- **Um loop só**, pequeno (194 linhas), usado pelo bench e pelo app (`src/agent/loop.ts`). [lido]
- **Regras de parada em código** já existem (`verifyBeforeStop`, `requireOwnCheck`). É a direção que os três artigos apontam: regra em código soma melhor que regra em prosa. [lido; resumo]
- **Prefixo pequeno.** O sistema do Armes tem 399 caracteres, contra cerca de 12,8 mil do CC no PC e 2,8 mil do Pi (capturas de n3). O CC carrega cerca de 43 mil tokens fixos (`PARIDADE.md`), o que custa uns US$ 0,005 de escrita de cache por tarefa que o Armes não paga. [lido; calculado]
- **O cache funciona.** A leitura de cache fica em 83% a 84% em v5 e v12, igual ao Pi sem raciocínio (83%) com número de turnos parecido. O Pi medium chega a 93% porque faz mais turnos, não por defeito do Armes. A poda que quebrava o prefixo está desligada desde a v3. [calculado; lido]
- **Política de permissões com auditoria** (`permissions.ts`). O problema não é ter política, e sim a do bench ser mais restritiva que a dos outros braços (2.2).

### 2.2 Defeitos do ambiente que o modelo vê

No bench, o CC roda com Bash, Read, Edit e Write liberados (`run.mjs:52-54`) e usa /tmp à vontade (`/tmp/scratch-regex`, `/tmp/fuzz-scratch` na captura). O Pi não tem política. O Armes é o único braço com bloqueios. [lido]

| # | Defeito | Onde | Como Pi e CC fazem | Por que pesa |
|---|---|---|---|---|
| A1 | bash morto aos 25 s | `permissions.ts:69` (`timeoutMs: 25_000`) | CC: 120 s por padrão, até 600 s, com parâmetro por chamada (`docs/cc-captura/tools-haiku.json`). Pi: sem limite padrão | fuzz com muitas sementes e teste de desempenho (h6) morrem antes de mostrar algo útil |
| A2 | saída do bash cortada em 3.000 caracteres (1.350 do começo e 1.350 do fim) | `armes-config.ts:11` (`truncateChars: 3000`), `loop.ts:166-169` | Pi: 2.000 linhas ou 50 KB, e grava o resto em arquivo. CC: limite bem maior (o padrão público é 30 mil caracteres; não está na captura) [inferido] | o erro do meio de uma saída TAP some; a própria descrição rica do bash avisa que "uma falha pode estar escondida no meio" |
| A3 | /tmp proibido, mas pedido | `permissions.ts:456-465` nega tudo fora da pasta e só libera `/dev/*`. O texto ORACLE (`armes-config.ts:7`), a descrição do bash (`live.ts:49`) e o lembrete do `requireOwnCheck` (`loop.ts:148`) mandam usar /tmp | CC monta oráculo e fuzz em /tmp | o agente é mandado escrever a verificação num lugar onde não pode |
| A4 | código inline com `String.fromCharCode`, `\x41`, `eval(` ou `constructor(` é negado em `node -e` | `permissions.ts:351-372` | sem esse bloqueio | é o jeito mais comum de gerar strings aleatórias num fuzz rápido (impacto menor: em arquivo passa) |
| A5 | prompt sem diretório atual, sistema operacional e data | `live.ts:80` | Pi manda `<cwd>`; CC manda um bloco de ambiente | na transcrição de n1 da comparação, 2 de 6 chamadas foram bloqueadas porque o agente supôs `/workspace` |
| A6 | bloco `<estado>` falso a cada turno ("git: branch lab/overnight, N arquivos modificados", "processos: node 10xx", "todo") | `prefix.ts:37-38`, ligado em `live.ts:81` | nenhum | foi feito para o estudo de cache e ficou ligado nas medições de qualidade; põe fatos falsos no contexto e só no braço Armes |
| A7 | `edit_file` usa `String.replace` com o texto novo como padrão: `$&`, `` $` ``, `$'` e `$$` viram outra coisa; troca a primeira ocorrência sem checar se o trecho é único | `tools.ts:173-179` | CC falha se o trecho não for único e tem `replace_all` | corrupção silenciosa em código com `$` (regex, templates). O texto novo `"$&!" + "$$"` foi gravado como `"a = 1;!" + "$"` [reproduzido] |
| A8 | sem cabeçalho `x-session-id` | adaptador do Armes | Pi manda | efeito medido pequeno (cache igual ao do Pi); custo zero de corrigir |

### 2.3 A regra de parada tem furos

- Qualquer bash zera o "alterou e não testou" (`loop.ts:164`), até um `ls` ou um `cat`. [lido]
- Um bash negado pela política devolve "erro: bloqueado pela política", que não casa com a expressão de falha. Conta como verificação que passou. [lido]
- Um bash que estoura o tempo termina com `[tempo esgotado]` e `[exit null]`. A expressão só reconhece `[exit 1-9]`, então o estouro também conta como sucesso e o detector de repetição não vê nada. É o modo de falha de h6. [lido; o efeito é inferido]
- `wrote` e `ownCheck` são marcados pela chamada, não pelo resultado: um `write_file` em /tmp que foi bloqueado conta como verificação própria (`loop.ts:162`). [lido]

### 2.4 O app e o bench são produtos diferentes

O nó `task` do app chama o mesmo `runAgentLoop`, mas com outra configuração (`src/core/session.ts:927-940`, `src/core/tool-events.ts:24`, `armes.config.yaml:47-49`). [lido]

| | bench v12 | app (nó `task`) |
|---|---|---|
| modelo leve | Haiku, raciocínio medium | Haiku, raciocínio minimal |
| teto de turnos | 80 | 12 |
| descrições de ferramenta | ricas | curtas |
| regras de parada | `verifyBeforeStop` 4 | nenhuma |
| truncagem do bash | 3.000 caracteres | 12.000 caracteres |

Os 81% não valem para o Armes que o Breno vai usar. Toda melhoria aceita no bench precisa virar padrão do app no mesmo commit, com um perfil único lido pelos dois. [inferido]

### 2.5 Multiagente e Commander

- O `runMulti` divide o trabalho, roda até 4 ramos isolados com executor leve, junta, verifica e faz 1 reparo (`src/commander/multi.ts`). [lido]
- Nas 6 tarefas multi, o agente único (Haiku no CC) passa 6 de 6 (`bench/multi/DIFICULDADE.md`). Ali o multiagente só pode empatar em acerto e perder em custo e tempo. [lido]
- No m1 da comparação justa, o Armes multi passou com 4 subagentes, 38 turnos e US$ 0,061. O CC no modo multi passou com 21 turnos e US$ 0,063, e decidiu não abrir nenhum subagente. [lido em `cmp-teste.jsonl`]
- O classificador de dificuldade tem AUC 0,50 (`bench/routing/RESULTADOS.md:102`); o Commander já começa no nível leve. [lido]
- O verificador T4 rejeita 58% das soluções certas. O T8 (fuzz gerado da especificação) baixou isso para 9,1%, com os mesmos 2,1% de falsos aceites, mas ficou caro (`HANDOFF-PROGRESSO.md:11,16`). [lido]

## 3. Metodologia

### 3.1 O que os números dizem

Difíceis, agente único, Haiku. Custo pela tabela única do `cmp/env.mjs` (US$ por milhão de tokens: entrada 0,10, saída 0,50, cache lido 0,01, cache escrito 0,125). [calculado]

| braço | acertos | taxa | IC 95% (Wilson) | custo por execução | custo por tarefa resolvida | turnos |
|---|---|---|---|---|---|---|
| CC (nuvem, 1 por tarefa) | 9/9 | 100% | 70% a 100% | 0,032 | 0,032 | 11,2 |
| Pi medium | 23/27 | 85% | 68% a 94% | 0,020 | 0,023 | 10,6 |
| v14 (raciocínio high) | 23/27 | 85% | 68% a 94% | 0,024 | 0,028 | 10,5 |
| v12 (padrão) | 22/27 | 81% | 63% a 92% | 0,015 | 0,019 | 8,6 |
| v13 (v12 + ORACLE) | 22/27 | 81% | 63% a 92% | 0,018 | 0,022 | 11,0 |
| Pi sem raciocínio | 41/54 | 76% | 63% a 85% | 0,012 | 0,016 | 7,2 |
| v5 | 31/54 | 57% | 44% a 70% | 0,008 | 0,014 | 9,6 |

- Fisher bilateral: CC contra v12, p = 0,30; CC contra v14, p = 0,55; Pi medium contra v12, p = 1,0; v14 contra v12, p = 1,0. A única diferença com p < 0,05 é v12 contra v5 (p = 0,047). [calculado]
- Poder: com 27 contra 27, a chance de detectar 81% contra 90% é de cerca de 6%. Juntando todas as tarefas, seriam umas 240 execuções por braço para 80% de poder. [calculado]
- O CC conhecido nas difíceis, somando a captura, é 11 de 12 (IC de 65% a 99%). [calculado; lido]
- Maldição do vencedor: o v14 foi o melhor de 16 variantes medidas nas mesmas 9 tarefas, então o valor dele tende a estar inflado. [inferido]

### 3.2 Por tarefa

| tarefa | CC | Pi medium | v12 | v13 | v14 |
|---|---|---|---|---|---|
| h1, h3, h4, h7, h8 | 1/1 | 3/3 | 3/3 | 3/3 | 3/3 |
| h5 | 1/1 | 3/3 | 3/3 | 2/3 | 3/3 |
| h2 (turnos médios) | 1/1 (23) | 3/3 (22) | 3/3 (11) | 1/3 (12) | 3/3 (13) |
| h6 | 1/1, e 0/1 na captura | 1/3 | 1/3 | 1/3 | 2/3 |
| h9 (turnos médios) | 1/1 (31) | 1/3 (24) | 0/3 (9) | 3/3 (20) | 0/3 (12) |

- **h6.** Das 38 falhas no PC, 34 são o teste oculto sem imprimir nada até ser morto aos 240 s e 4 são o processo abortado (`exitCode 134`, estouro de memória, depois de 112 s a 163 s). O solver faz busca exponencial; o enunciado sugere CDCL. Não é ruído de carga da máquina: nenhuma falha bateu no limite de 3 s ou 4 s do teste ("lento"). [calculado; lido]
- **h9.** Nas falhas de v12 a v16 e do Pi medium, sempre 2 dos 3 testes ocultos passam. É um erro de semântica que só um oráculo pega; o CC usa `node:sqlite` e fuzz diferencial (`CLAUDE-CODE-POR-DENTRO.md:25`). As do v12 pararam entre 8 e 10 turnos. Turnos a mais não bastam: v7 e v8 falharam com 27 a 38 turnos, e houve acertos curtos (v5 com 10, v15 com 14). [calculado; lido]
- **h2.** Ninguém falha de forma consistente. O v13 e o v16 caíram para 1 de 3 justamente com o texto ORACLE. [calculado]

### 3.3 Sobreajuste às 9 tarefas

- O texto ORACLE cita "RegExp, SQLite, semver" (h2, h9 e h6) e o lembrete do `requireOwnCheck` cita `node:sqlite`, o oráculo de h9. Os dois nasceram da leitura das falhas nessas tarefas (`CLAUDE-CODE-POR-DENTRO.md:48`). O 3 de 3 do v13 em h9 mostra que mandar usar `node:sqlite` resolve h9; não mostra que o Armes verifica melhor. [lido; inferido]
- As 16 variantes foram escolhidas olhando as mesmas 9 tarefas, sem conjunto separado até n1 a n6. [lido]
- O mesmo autor escreveu enunciados, referências e testes (`DIFICULDADE.md`, ameaças à validade). [lido]
- Os ganhos não somam: o ORACLE ajudou h9 no v13 e derrubou h2 e h5. É o padrão do AHE (isolados +11,1 pp, juntos +7,3 pp). [calculado; resumo]

### 3.4 Problemas comuns a todos os braços

- O prompt das tarefas manda rodar `node --test test/` (`tasks.mjs:20`), que falha no Node 22 com "Cannot find module .../test" e exit 1. Todo agente começa com um comando de teste quebrado e gasta turnos descobrindo o certo. [reproduzido no Node 22.23.5]
- O CC do PC é a CLI 2.1.172; a da nuvem (captura e `bench/multi`) é a 2.1.337. O prompt de sistema tem 8,6 mil caracteres na captura da nuvem e 12,8 mil na do PC (que é o prompt do Agent SDK). Comparar o CC da nuvem com o Armes do PC mistura versão, ambiente e provedor. [lido]
- O custo informado por cada ferramenta não é comparável. No PC a CLI do CC cobra como Opus (cerca de 50 vezes o real), e o custo registrado de v13, v14, v16 e Pi medium fica de 9% a 61% acima do custo pela tabela, sem explicação ainda. O runner da comparação justa já resolve isso ao calcular pela tabela. [lido; calculado]
- `userTurns` e `userCorrections` são fixos em 1 e 0 (`run.mjs:99`). O critério "menos repetições do usuário" não é medido. [lido]

### 3.5 A regra de leitura da comparação justa

O `permTask` (`cmp/analise.mjs:23`) inverte o sinal da diferença de taxa de cada tarefa. Com k tarefas que diferem, o menor p bilateral possível é 2/2^k: 0,25 com 3 tarefas, 0,0625 com 5, e só fica abaixo de 0,01 com 8 ou mais tarefas diferindo no mesmo sentido. Como hoje só 2 ou 3 tarefas discriminam, a comparação vai dizer "sem diferença detectável" mesmo que o CC seja melhor. Mais réplicas não resolvem, porque o teste conta tarefas, não execuções. [lido; calculado]

O princípio está certo: a tarefa é a unidade de generalização. O ajuste é separar duas perguntas:

- **"X é melhor nesta tarefa?"** Responde-se com réplicas dentro da tarefa (Fisher por tarefa, ou CMH estratificado por tarefa). Por exemplo, 0 de 10 contra 6 de 10 dá p = 0,011.
- **"X generaliza?"** Responde-se com muitas tarefas que discriminam e que nunca foram usadas para ajustar. Precisa de tarefas novas, não de réplicas.

### 3.6 O que a comparação não mede

- Uso real: conversa com o usuário, pedido ambíguo, base de código grande para navegar, front-end e design. As 9 difíceis são implementações do zero de algoritmos conhecidos, com especificação explícita. [lido; inferido]
- Os critérios do Breno para superar o CC (menos repetições do usuário, qualidade de design, nenhum botão morto) não aparecem em nenhuma métrica. [lido na memória do projeto e no `HANDOFF.md`]
- Um modelo só. O diferencial do Armes, a cascata entre modelos, fica fora da comparação de agente único.
- O tempo de parede não entra na decisão.

## 4. Hipóteses para a diferença entre Armes e CC

Ordenadas por impacto esperado e custo de testar. "Impacto" é em tentativas de h6 e h9 e em generalização para tarefas novas.

| # | Hipótese | Evidência | Impacto | Custo de testar |
|---|---|---|---|---|
| H1 | O CC não é 100%; a distância real é de 1 a 2 tentativas em h6 e h9 | CC falhou h6 na captura; conhecido 11/12 | muda a meta | baixo: 10 réplicas do CC em h2, h6 e h9 no PC (cerca de US$ 2) |
| H2 | O ambiente impede a verificação que o CC faz (A1 a A7) | 2.2; em h9 o v12 para com 9 turnos, o CC usa 31 | alto | baixo: v17 |
| H3 | A regra de parada aceita "verificações" que não verificam | 2.3 | médio a alto | baixo: v18 |
| H4 | Falta um verificador independente no fim | 29 de 29 falhas passam no visível; o T8 já gera fuzz com 9,1% de falsos rejeites | alto | médio: v19 |
| H5 | Falta medir desempenho num caso grande e adversarial quando o enunciado fala em limite de tempo | 38 de 38 falhas de h6 são travamento ou memória | médio (só tarefas com desempenho) | baixo, mas com risco de sobreajuste |
| H6 | Mais raciocínio resolve | v14 contra v12: p = 1,0, com custo 54% maior | baixo | já medido |
| H7 | O contexto grande do CC ensina boas práticas | v8 (bloco "Context management" do CC sobre v5) ficou em 56%, igual à v5 | baixo | já medido |

## 5. Plano priorizado

Cada fase tem um experimento mínimo e um critério de decisão. Desenho padrão: 10 réplicas nas tarefas que discriminam (h2, h6, h9 e toda tarefa nova com taxa entre 10% e 90%) e 3 nas tarefas de teto, como guarda contra regressão. Ordem embaralhada, mesmo PC, mesma tabela de custo.

### Fase 0: régua (antes de qualquer variante nova). Cerca de US$ 5.

1. Trocar `node --test test/` por `node --test` no prompt das tarefas e refazer a linha de base dos três braços.
2. Fixar a versão do CC na comparação: instalar a mesma versão da nuvem numa pasta do bench, sem mexer na CLI global, e gravar a versão em cada linha.
3. Separar os conjuntos: as 9 difíceis viram conjunto de desenvolvimento; n1 a n6 e as próximas viram conjunto de teste, nunca usado para escolher variante.
4. Estatística: diferença por tarefa com IC e teste estratificado (CMH ou regressão logística com efeito de tarefa) para a pergunta "nesta tarefa"; permutação por tarefa só para a pergunta "generaliza".
5. Métrica principal: taxa no conjunto de teste e custo por tarefa resolvida. Secundárias: turnos e tempo.
6. Medir o CC com 10 réplicas em h2, h6 e h9 (H1).

**Decisão:** se o CC ficar em 8 de 10 ou menos em h6 ou h9, a distância nas difíceis é do modelo e da tarefa, não do harness; a meta passa a ser não perder do CC.

### Fase 1: v17, paridade de ambiente. Cerca de US$ 2.

v17 = v12 com A1 a A8 corrigidos e nenhuma frase nova de prompt:

- pasta de rascunho dentro do espaço de trabalho (por exemplo `.scratch/`, que a avaliação ignora), com todos os textos apontando para ela em vez de /tmp;
- bash com 120 s por padrão e parâmetro `timeout_ms` até 600 s;
- saída até 30 mil caracteres; acima disso, grava a saída completa num arquivo e devolve o caminho;
- diretório atual, sistema e data no prompt; sem `<estado>`;
- `edit_file` com substituição literal, erro se o trecho não for único e opção `replace_all`;
- `x-session-id`;
- no perfil do bench, revisar o bloqueio de código inline de A4 (é decisão de segurança; no app pode ficar como está).

**Decisão:** aceitar a v17 se h6 + h9 melhorar com IC da diferença acima de zero e nenhuma tarefa de teto perder 2 acertos ou mais. Se não melhorar, o ambiente não era o gargalo e a Fase 2 vem direto.

### Fase 2: verificação em código. Cerca de US$ 5.

- **v18 = v17 + regra de parada pelo resultado.** "Verificado" só quando o último comando de teste (o do projeto ou um script próprio) rodou depois da última edição e passou. Recusa da política e estouro de tempo contam como falha. Mesmo teto de lembretes de hoje (4).
- **v19 = v18 + verificador independente no fim.** Quando o agente quer encerrar, um subagente só de leitura (mesmo Haiku, contexto limpo, só o enunciado e o código) escreve e roda testes de propriedade ou fuzz na pasta de rascunho, com oráculo local quando o enunciado sugerir um, e devolve as divergências. Se houver, o turno volta ao agente principal com a lista. Nenhum nome de tarefa ou de biblioteca no prompt. O gerador de fuzz do T8 é o ponto de partida.

**Decisão:** aceitar a v19 só se ganhar em h6 + h9 **e** nas tarefas novas, e se o custo por tarefa resolvida ficar abaixo do CC. Se só a v18 ganhar, ficar com ela (mais barata).

### Fase 3: economia e cascata

- Saída é de 60% a 70% do custo. A alavanca é turnos vezes raciocínio, não o tamanho do prefixo. Testar raciocínio por fase: low para ler e editar, medium para planejar e verificar. [inferido]
- Cascata: Haiku com a melhor versão da Fase 2; sobe para Sonnet só quando o verificador independente reprova depois de N tentativas. Comparar com CC Haiku e CC Sonnet pelo custo por tarefa resolvida (critério T24 do `HANDOFF.md`).

### Fase 4: multiagente útil

- Usar o `runMulti` como (a) o verificador independente da Fase 2 e (b) exploradores só de leitura que devolvem resumo, com um único escritor. É como o CC e o resumo de pesquisa usam subagentes: para isolar contexto. [resumo; inferido]
- Antes de medir, criar tarefas em que o agente único falha por contexto, como um repositório grande para navegar ou partes independentes que passam de 100 mil tokens. Sem isso, o multiagente só pode perder.
- Em m5 e m6, medir só os testes que falham no ponto de partida, como o próprio `DIFICULDADE.md` sugere.

### Em paralelo: o app usa o que o bench mede

Um perfil único de agente (modelo, raciocínio, ferramentas, regras de parada, ambiente), lido pelo bench e pelo nó `task` do app, com um teste que falha se os dois divergirem.

## 6. O que cortar ou simplificar

1. **Variantes de prompt sobre as 9 difíceis.** v7, v8 e v10 ficaram iguais à v5 (56% contra 57%); v13 a v16 ficaram dentro do ruído da v12. [calculado]
2. **Textos ORACLE, REQ e CTX e a menção a `node:sqlite` no lembrete.** São específicos das tarefas ou não mostraram efeito.
3. **`showBudget`.** A v10 ficou em 56%, sem efeito.
4. **`<estado>` sintético nas medições de qualidade.** Fica só no experimento de cache.
5. **Poda de resultados antigos no padrão base.** Já está desligada desde a v3; tirar do padrão para não voltar por engano. Quando for preciso, compactar perto do limite da janela, como o Pi.
6. **Truncagem de 3.000 caracteres.** Trocar por 30 mil com arquivo completo; a economia era mínima, porque cache lido custa US$ 0,01 por milhão.
7. **Classificador de dificuldade (AUC 0,50).** Tirar do caminho do Commander; ficar com "começa no leve e sobe por sinal de verificação".
8. **Verificador T4 como gatilho de escala** (58% de falsos rejeites). Substituir pelo verificador da Fase 2.
9. **Polyglot nas decisões.** Todos os braços fazem 100%; fica só como teste de fumaça.
10. **CC da nuvem contra Armes do PC.** Só comparar no mesmo ambiente.
11. **Dividir, rodar ramos e juntar como modo multi padrão.** Congelar até existir tarefa que precise.

## 7. Limites desta análise

- O n é pequeno em tudo, inclusive nas contas daqui.
- Não rodei nenhum agente. Os defeitos de ambiente estão no código, mas o tamanho do efeito de cada um é inferido.
- A bateria da comparação justa em andamento pode mudar o quadro, por exemplo se o CC do PC também falhar h6 e h9 com frequência.

## 8. Decisões para o Breno

1. **Meta.** Trocar "90% nas 9 difíceis" por "empatar com o CC nas tarefas novas (IC 95% da diferença acima de -5 pontos) com custo por tarefa resolvida menor", usando as 9 difíceis como conjunto de desenvolvimento. Recomendado.
2. **Versão do CC.** Fixar a versão da comparação numa pasta do bench, sem mexer na CLI global.
3. **Orçamento.** Fases 0 a 2 custam cerca de US$ 12. O saldo era US$ 29,54 e a comparação justa tem teto de US$ 20, então a Fase 0 vem primeiro e parte dela pode sair da bateria em andamento.

## Apêndice: método

- Fontes: `bench/vs-claude-code/data/runs.jsonl` (CC da nuvem), `pc-runs.jsonl`, `pc-variants.jsonl` e `pc-pi.jsonl` (PC), com `source = hard` e `mode = single`.
- IC de Wilson a 95%. Fisher exato bilateral (soma das probabilidades menores ou iguais à observada). Poder por simulação: 4.000 sorteios de Binomial(27; 0,90) contra Binomial(27; 0,81), Fisher a 5%. Tamanho para 80% de poder pela aproximação normal.
- Custo pela tabela: tokens de entrada, saída, cache lido e cache escrito vezes os preços por milhão do `cmp/env.mjs`. Custo por tarefa resolvida = custo total dividido pelos acertos.
- Falhas de h6 classificadas pelo campo `tail` (últimos 600 caracteres da saída do teste oculto): só "TAP version 13" significa processo morto aos 240 s pelo `nodeTest` (`tasks.mjs:7`); `exitCode: 134` significa processo abortado (estouro de memória do V8, inferido).
- A reprodução do `edit_file` usou o mesmo `String.replace` de `tools.ts:178`; a do `node --test test/` usou uma pasta com `test/visible.test.js` no Node 22.23.5.
