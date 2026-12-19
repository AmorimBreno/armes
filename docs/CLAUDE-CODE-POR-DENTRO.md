# Claude Code por dentro: o que a CLI faz nas tarefas difíceis (e o que o Armes deve copiar)

> **Nota (superado):** registro histórico de 2026-12-06. Recomendações daqui medidas como negativas ou sobreajustadas no bench — como mostrar orçamento restante a cada turno (v10 multiplicou o custo por 2,8 ao quebrar o cache), texto de oráculo específico às tarefas do bench, poda de histórico (+28% a +45% de custo), classificador prévio de dificuldade (AUC 0,50), verificador genérico v19 e juiz só textual (58% de falsos rejeites) — foram superadas pelas medições atuais e por [`docs/PLANO-FLUXO-DESENVOLVIMENTO.md`](PLANO-FLUXO-DESENVOLVIMENTO.md).

Medido em 2026-12-06 com a CLI real (`claude` 2.1.337, Haiku 5.5, mesmos flags do braço `cc:` do runner) em h2-regex, h6-depsolve e h9-sql, passando por um proxy local de captura (`bench/vs-claude-code/capture/`). **n=1 por tarefa**: é estudo de comportamento, não estimativa de taxa de acerto. Gasto de API: ~US$ 0,18 (teto 3). Dados: `docs/cc-captura/` (prompt de sistema, ferramentas, sequências de chamadas). Os corpos brutos não foram commitados (contêm o e-mail da conta).

## Como foi capturado
`api.anthropic.com` está em `NO_PROXY` no ambiente, então a CLI fala direto com a API. `capture/run-captured.sh` sobe `capture/mitm.mjs` (proxy HTTPS local com CA própria, passada por `NODE_EXTRA_CA_CERTS`), tira `api.anthropic.com` de `NO_PROXY` só para o processo filho e grava cada `POST /v1/messages` como a CLI o envia (corpo gzip descompactado, credenciais redigidas). `capture/run-task.mjs <tarefa> <modelo> <porta> <saída>` roda uma tarefa difícil e corrige com o teste oculto. Funciona igual no PC do Breno (aí sem o passo do NO_PROXY).

## Ressalvas
- A captura foi na **nuvem** (`cc_entrypoint=remote_projects`). O prompt de sistema veio com blocos do ambiente (proxy, git, regras de commit) que no PC não existirão; o núcleo (identidade, "Harness", "Context management") é da CLI.
- `CLAUDE_EFFORT=medium` e `MAX_THINKING_TOKENS=31999` vêm do ambiente e também valiam nas rodadas anteriores do bench.

## O que a requisição tem
1. **Prompt de sistema curto: ~8,6 mil caracteres em 4 blocos** (cabeçalho de cobrança com `cc_version`/`cc_prompt_id`, "You are a Claude agent…", bloco principal com cache `ttl 1h, scope global`, bloco final com cache `1h`). Nada de listas longas de regras por ferramenta no sistema; as regras de uso ficam **na descrição de cada ferramenta** (Bash 3,9 mil caracteres, Grep 3,2 mil, Read 1,9 mil). O trecho que mais afeta comportamento, "Context management": *"quando tiver informação para agir, aja"*; *"se suspeitar que um passo vai falhar, tente antes de reportar"*; *"termine tudo que não depende da parte travada"*; *"termine o turno só quando o pedido estiver feito"*; *"setting up the project so you can build and test it … is part of the work"*.
2. **Ferramentas: 6 + um placeholder** (`Bash, Edit, Glob, Grep, Read, Write`; ~11,8 mil caracteres de esquema no total). Parâmetros notáveis: Bash tem `timeout`, `run_in_background`, `description`; Read tem `offset/limit/pages`; Edit exige Read antes e falha se a string não for única. `DeferredToolPlaceholder` mantém o carregamento adiado de ferramentas ligado (ferramentas extras só entram sob demanda).
3. **Parâmetros**: `thinking: {type: adaptive, display: updates}`, `output_config.effort: medium`, `max_tokens: 128000`, `context_management: clear_thinking keep all`, `stream: true`, betas incluindo `interleaved-thinking`, `context-management`, `effort`, `extended-cache-ttl`.
4. **Conversa guardada no servidor ("thread")**: a primeira chamada manda `thread: {type: create}`; as seguintes mandam `thread: {type: continue, previous_message_id}` e **só a mensagem nova** (o `tool_result`), não o histórico. O cache de 1 h vira detalhe do servidor. (Isso é desta versão/ambiente; em outras versões a CLI reenvia o histórico com breakpoints.)
5. **Lembretes injetados a cada turno**: uma mensagem `system` com `<total_tokens>N tokens left</total_tokens>` e `USD budget: $gasto/$teto; $restante remaining`. O modelo vê o orçamento restante em todo turno. Também há blocos `<system-reminder>` no primeiro `user` (contexto da conta, regras de atribuição) e um bloco `system` de ambiente (diretório, git, SO).
6. O prompt do usuário entra como o **terceiro bloco de texto** do primeiro `user`, depois dos reminders.

## O que o CC fez nas 3 tarefas (Haiku)
| tarefa | resultado | turnos | US$ | thinking / saída | o que fez |
|---|---|---|---|---|---|
| h2-regex | passa | 6 | 0,034 | 33,7 mil / 43,6 mil tokens | lê tudo em 1 Bash, escreve o motor (17 mil caracteres) de uma vez, compara com `RegExp` nativo em ~50 padrões (script em `/tmp/scratch-*`), corrige, reconfirma |
| h6-depsolve | **falha** (oculto) | 9 | 0,020 | 14,0 mil / 22,5 mil | escreve o solver, roda visível, checa exemplos do enunciado, **fuzz contra oráculo de força bruta**, teste de desempenho próprio; entregou sem o CDCL que o oculto exige |
| h9-sql | passa | 26 | 0,122 | 63,6 mil / 91,6 mil | usa `node:sqlite` como **oráculo**, fuzz diferencial em 8 sementes, acha divergências, corrige (`%`, `ABS`, colunas soltas), 8 ciclos |

Padrões comuns:
- **Reconhecimento em 1 chamada** (`find` + `cat` de tudo, `node --version`, `which sqlite3`), depois escreve a solução inteira de uma vez.
- **Escreve os próprios testes fora do repositório** (`/tmp/scratch-*`), com **oráculo local** (RegExp, node:sqlite, força bruta) e fuzz por sementes. Não toca nos testes visíveis.
- **Narra um texto curto entre chamadas** dizendo o que vai checar a seguir ("Next I'll check…"), o que ancora o plano.
- **Raciocínio é a maior parte da saída**: 65% a 77% dos tokens de saída são thinking, e o gasto de saída domina o custo. Sem TodoWrite e sem subagentes nestas tarefas (ferramentas nem foram oferecidas; ver adiante).
- Aprendeu com falhas do ambiente na hora (`node --test test/` falha no Node 22; trocou pelo arquivo).
- **h6 mostra o limite**: mesmo com fuzz e checagem de desempenho, o solver não tem aprendizado de cláusulas (CDCL), que o enunciado sugere; falhou no teste oculto (motivo exato da falha não confirmado: o rerun do oculto passou de 2 min). Verificar mais não substitui o enunciado dizer "CDCL / tempo limite": o CC acertou a h6 nas rodadas anteriores (100% em n=9), então 1 falha aqui é variância, não regra.

## Diferenças em relação ao Armes (variante v5)
| tema | Claude Code | Armes v5 |
|---|---|---|
| raciocínio | adaptativo, effort medium, 14 a 64 mil tokens de thinking por tarefa | nenhum (`reasoning` não é definido em `armes-config.ts`) |
| verificação | cria oráculo e fuzz próprios, 5 a 8 ciclos de checagem, em scratch | encerra quando o teste visível passa (`verifyBeforeStop` só exige rodar teste e ter gravado algo) |
| prompt de sistema | ~8,6 mil caracteres, com regra "aja quando tiver informação", "teste antes de reportar", "termine tudo que não depende do travado" | 2 frases |
| descrição das ferramentas | longa, com regras de uso (Read antes de Edit, Bash vs ferramentas dedicadas) | curta |
| orçamento | modelo vê tokens e US$ restantes a cada turno | não vê |
| conversa | thread no servidor, só o delta trafega | reenvia histórico, trunca resultados em 3000 caracteres |
| turnos | 6 a 26 | média 9,2 (falhas entregam cedo) |

## Recomendações, por impacto esperado
1. **Ligar raciocínio no Armes e medir** (`reasoning: medium` no `armes-config.ts`, variante v6). É a diferença mais óbvia (65 a 77% da saída do CC é thinking, o Armes usa zero) e já estava na lista de próximos passos. Custo esperado: sobe por run, mas CC custa US$ 0,02 a 0,12 nessas tarefas, ainda barato.
2. **Fazer o Armes escrever o próprio oráculo/fuzz antes de entregar** (variante v7): instrução de sistema "para reimplementar comportamento existente (RegExp, SQLite, semver), ache um oráculo local e faça fuzz diferencial em /tmp antes de encerrar", e a regra `verifyBeforeStop` exigir pelo menos 1 script de verificação fora de `test/visible`. É exatamente o que separa o CC nas h2/h9, onde o visível não pega o erro (11 das 12 falhas do Armes passavam no visível).
3. **Copiar o bloco "Context management" do prompt do CC** (adaptado ao português): "aja quando tiver informação", "tente antes de reportar falha", "só encerre quando o pedido estiver feito". Barato de testar isoladamente (v6b) e deve reduzir encerramento precoce.
4. **Injetar orçamento restante por turno** (tokens e US$) como mensagem de sistema pequena. Dá ao modelo noção de quanto pode gastar verificando, e serve ao Commander para decidir escalar. Custo: ~40 tokens por turno, fora do prefixo em cache.
5. **Descrições de ferramenta com regras de uso** e Read obrigatório antes de Edit, como no CC (reduz edições erradas). Impacto menor, esforço pequeno.
6. **Narração curta entre chamadas** ("o que vou checar a seguir") no prompt; o CC faz isso e mantém o plano visível. Impacto incerto, testar junto da 3.
7. **Reconhecimento em lote**: instruir 1 Bash com `find`+`cat`+versões em vez de vários Reads, como o CC faz no turno 1 (economiza 2 a 4 turnos).
8. **Não copiar agora**: thread no servidor (só a Anthropic oferece), TodoWrite e subagentes (não apareceram; as 6 ferramentas das tarefas bastaram), cabeçalho de cobrança.

## Como repetir
```
cd bench/vs-claude-code/capture
# CA local (uma vez): openssl req -x509 ... (ver comentários em mitm.mjs); CA_DIR com ca.crt, srv.key, srv.crt e bundle.crt (= ca.crt + bundle do ambiente)
node run-task.mjs h9 haiku 18101 /tmp/cap/runs/h9-haiku
node sequencia.mjs   # imprime a sequência de ferramentas de cada run
```
Para testar as recomendações: criar v6/v7 em `armes-config.ts` e rodar `node bench/vs-claude-code/run.mjs --arms armes:haiku:v6 --sets hard --reps 3` (no PC, via `armesor:`).
