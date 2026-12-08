# Comparação Armes × Claude Code: relatório de rodadas (fase B)

Tudo **real** (agentes Claude via CLI `claude -p`, custo informado pela CLI, equivalente em API). Nada simulado. Pi e Armes via OpenRouter rodaram no PC na rodada 7 (abaixo). Modo `multi` do Armes ainda não existe (fase A): só `single` foi medido. Dados brutos: `bench/vs-claude-code/data/runs.jsonl`. Tabelas geradas por `node bench/vs-claude-code/analyze.mjs`.

## Como foi medido
- Tarefas: 9 difíceis do PR #6 (`bench/hard`, teste oculto) + 30 exercícios do Aider polyglot (Python 8, JS 7, Go 8, Rust 7; semente `armes-2026-12-03`, lista em `bench/industria/polyglot-30.json`, solução de referência validada em cada um). Java ficou fora (gradle precisa do Maven Central, bloqueado pelo proxy).
- Braços: `cc:<modelo>` = Claude Code real com prompt padrão, ferramentas Bash/Read/Edit/Write/Glob/Grep; `armes:<modelo>:<variante>` = agente do Armes (`src/agent/live.ts`) falando com o Claude pela CLI sem ferramentas nativas (`src/agent/claude-cli.ts`, chamadas de ferramenta em blocos `<tool_call>`).
- 1 réplica por célula nesta etapa; ICs de Wilson 95% são largos. Erro de API (limite de uso) repete e não conta.
- Ameaças à validade: (1) o Armes usa protocolo de ferramentas em texto, não tool use nativo, o que o desfavorece; (2) CC e Armes herdam `MAX_THINKING_TOKENS` do ambiente; (3) exercícios do Exercism têm risco de contaminação; (4) variantes v1/v2 têm n parcial porque o limite de uso da conta cortou as rodadas (ver abaixo); (5) polyglot é fácil: Haiku-CC 100%.

## Rodada 1: Armes v0 (configuração antiga) × CC
| braço | polyglot-30 | difíceis (9) | US$/run difíceis |
|---|---|---|---|
| cc:haiku | 100% | 100% | 0,077 |
| cc:sonnet | 100% | 100% | 0,160 |
| armes:haiku:v0 | 83% | 78% | 0,065 |
| armes:sonnet:v0 | 87% | 78% | 0,881 |

Causas encontradas (olhando as 15 falhas e os tokens):
1. **Para sem verificar**: o agente encerrava em 1 a 3 turnos sem rodar os testes (CC: ~4,5 turnos no polyglot).
2. **Cache ruim**: histórico mandado como um único bloco de texto; cache só reaproveita prefixo que termina em limite de bloco. Sonnet escrevia 169 mil tokens de cache por run contra 17 mil do CC.
3. **Contaminação**: a CLI carregava a memória do projeto nos dois lados. Desligada (`CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`) a partir da rodada 2.

## Rodada 2 e 3: correções
- **v1**: um bloco por mensagem; regra de parada (`verifyBeforeStop`): não deixa encerrar com código alterado e não testado ou último comando falho; prompt pede rodar testes.
- **v2**: também empurra o agente quando ele responde sem chamar nenhuma ferramenta (v1 tinha execuções de 1 turno e 0 chamadas).

Resultados parciais (n pequeno, ver `analyze.mjs`): polyglot Sonnet 87% (v0) → 76% (v1) → 94% (v2, n=17); Haiku 83% → 92% (v1) → 75% (v2, n=16). Nas difíceis o v2 acerta (Sonnet 4/4, Haiku 3/5), mas **custa muito mais**: Sonnet US$ 1,68/run contra 0,16 do CC (25 turnos contra 6; cache de escrita 276 mil tokens contra 17 mil).

## Rodadas 4 a 6 (Haiku, 2 réplicas por tarefa)
- **v3**: sem poda de resultados antigos. Medi turno a turno: o cache funciona (escrita por turno = conteúdo novo; leitura cresce). O custo alto do Sonnet na v2 vinha de 25 turnos de tentativas, não de cache quebrado. Efeito da v3 no sucesso: nenhum (85% polyglot).
- **v4**: falha de teste detectada pela saída mesmo com `exit 0`. Efeito: 87%, dentro do ruído.
- **Causa real achada lendo as respostas**: em 7 das falhas do polyglot o agente lia o esqueleto e os testes e **declarava pronto sem gravar nenhum arquivo**. **v5** não deixa encerrar sem ter gravado algo (`wrote`, em `src/agent/loop.ts`).

| Haiku | polyglot-30 (n=60) | difíceis (n=17-18) | US$/run polyglot | US$/run difíceis |
|---|---|---|---|---|
| cc | 100% [89–100] (n=30) | 100% [70–100] (n=9) | 0,004 | 0,077 |
| armes v4 | 87% [76–93] | 72% [49–88] | 0,011 | 0,062 |
| **armes v5** | **100% [94–100]** | 76% [53–90] | 0,009 | 0,058 |

Nas difíceis o v5 passa 7 de 9 tarefas em todas as réplicas; **h6-depsolve** (semver) e **h9-sql** (semântica SQLite) falham sempre (0/2 e 0/2), onde o CC-Haiku passa. Hipóteses a testar: o CC deixa o modelo raciocinar/explorar mais antes de entregar (11 turnos, cache de leitura 750 mil tokens), e o protocolo de ferramentas em texto desfavorece o Armes.

## Situação (honesta)
**Polyglot: Armes v5 empata com o Claude Code (100%), com custo ~2x (0,009 contra 0,004 por run).** Difíceis: Armes ainda abaixo (76% contra 100%), custo por run ligeiramente menor porque entrega mais cedo. (texto antigo da rodada 3 abaixo)

O Armes **não** está no nível do Claude Code: no polyglot, CC faz 100% e o melhor Armes fica entre 75% e 94% (n pequeno), e nas difíceis o Armes acerta mas custa 5 a 10 vezes mais. Variância entre v1 e v2 é grande demais para concluir qual é melhor sem mais réplicas.

## Limites de gasto e de uso
- Gasto acumulado: US$ 32,60 (486 execuções). Teto combinado: US$ 40.
- A conta bateu o limite de 5 h e depois o semanal; boa parte de v1/v2 foi cortada. Medições mais amplas dependem do reset do limite.

## Próximos passos propostos
1. Investigar o custo do cache no Armes (hipótese: a CLI marca breakpoint só no último bloco e cada turno regrava resultados grandes de ferramentas; testar poda/truncamento mais agressivo e comparar `cacheWrite` por turno).
2. Completar v2 (e Haiku/Sonnet) até 3 réplicas por célula; só então Opus nas tarefas que separam.
3. Pi e Armes via OpenRouter no PC; família B (produto) e C (sessão longa) com usuário simulado.

## Rodada 7 (no PC, via OpenRouter, tool use nativo): Armes v5 × Pi básico, Haiku 5.5, 3 réplicas
Rodada feita no PC do Breno, com a chave do OpenRouter própria do Armes (`ARMES_OPENROUTER_KEY`, lida do `.env` e passada só ao processo filho). Dados: `data/pc-runs.jsonl`. Armes = `armesor:haiku:v5` (mesmo `runAgentLoop` e variante v5, mas com tool use nativo pelo pi-ai/OpenRouter, sem o protocolo `<tool_call>` em texto). Pi = `pi:haiku` (CLI 1.2.0, `--no-extensions --no-skills --no-context-files --no-mcp --thinking off`, agentDir vazio). Modelo `anthropic/claude-haiku-5.5`. Tarefas: 9 difíceis + 15 do polyglot-30 (Python 8, JS 7). **Go e Rust ficaram de fora: não há toolchain no PC (16 das 30 tarefas).** Gasto total: US$ 0,69 (144 execuções), fora do teto da API da nuvem.

| braço | polyglot (Py+JS, n=45) | difíceis (n=27) IC 95% | US$/run difíceis | turnos difíceis | s/run difíceis |
|---|---|---|---|---|---|
| Claude Code Haiku (nuvem, rodadas 4-6) | 100% (n=30, todas as linguagens) | 100% (n=9) | 0,077 | ~11 | |
| Armes v5, protocolo em texto (nuvem) | 100% (n=60) | 76% (n=17) | 0,058 | | |
| **Armes v5, tool use nativo (PC)** | **100%** | **56% [37–72]** (15/27) | 0,008 | 9,2 | 44 |
| **Pi básico (PC)** | **100%** | **78% [59–89]** (21/27) | 0,012 | 7,5 | 74 |

Por tarefa difícil (passou/réplicas): h1 3/3 e 3/3; h2-regex 0/3 (Armes) e 3/3 (Pi); h3 2/3 e 3/3; h4 3/3 e 3/3; h5 2/3 e 3/3; **h6-depsolve 0/3 e 0/3**; h7 3/3 e 3/3; h8-crdt 1/3 e 3/3; h9-sql 1/3 e 0/3.

Leitura honesta:
- **Polyglot Py+JS: os três empatam em 100%**; o polyglot não separa os braços. Custo por run ~US$ 0,002 nos dois do PC.
- **Difíceis: nem o tool use nativo salvou o Armes.** Ficou em 56%, pior que o protocolo em texto da nuvem (76%, mas n=17 e outras réplicas; IC se sobrepõem) e pior que o Pi básico (78%). A hipótese de que o protocolo em texto era o culpado não se confirma: em todas as 12 falhas do Armes o agente encerrou por conta própria ("concluiu") e 11 delas passavam no teste visível: ele entrega assim que o teste visível passa, e os testes ocultos pegam o resto (h2-regex, h3, h5, h8, h6, h9). O Pi, nessas mesmas tarefas, acerta quase sempre. Falta confirmar olhando as conversas se o Pi testa mais casos.
- **Pi básico usa mais tempo e um pouco mais de custo por run, mas acerta mais.** Ainda abaixo do Claude Code (100%, n=9) em h6 e h9; ambos os braços do PC erram h6-depsolve sempre.
- Ameaças à validade: n=3 por célula, ICs largos; Haiku 5.5 no OpenRouter versus Haiku na CLI do Claude Code (mesmo modelo, mas prompt e ferramentas do CC diferem); `--thinking off` no Pi e sem raciocínio no Armes, enquanto o CC usa o raciocínio padrão; Pi não tem a regra `verifyBeforeStop`; só Haiku; Sonnet e Opus não rodaram; Go e Rust fora; modo `multi` não existe.
- Próximos passos: (1) tentar `reasoning: low` no Armes; (2) investigar por que o Armes encerra após passar só o teste visível (o Pi parece ler/testar mais casos); (3) Sonnet, com ok do Breno (custo estimado US$ 2 a 4 para o mesmo lote); (4) instalar Go e Rust para fechar o polyglot-30.

## Rodada 8 (PC, OpenRouter): variantes do Armes para as 9 difíceis, Haiku 5.5, 3 réplicas por variante
Motivo: na rodada 7 o Armes v5 ficou em 56% e o Pi em 78%. Lendo as transcrições (`TRANSCRIPT_DIR`, adaptadores gravam as conversas), o Pi faz ~8 scripts de verificação próprios por tarefa (h2-regex: 7 a 10) e o Armes ~2, e encerra quando o teste visível passa. Base com 6 réplicas: **Armes v5 57% (31/54), Pi 76% (41/54)**. Cada variante muda uma coisa em relação ao v5 (`bench/vs-claude-code/armes-config.ts`), dados em `data/pc-variants.jsonl`:

| variante | o que muda | acerto (n=27) | US$/run | turnos |
|---|---|---|---|---|
| v5 (base, n=54) | | 57% | 0,008 | 9,2 |
| **v6** | raciocínio `medium` (o CC usa effort medium) | **74%** (20/27) | 0,015 | 7,9 |
| **v11** | descrições de ferramenta com regras de uso (Read antes de editar, edit único, bash para rodar scripts próprios) | **70%** (19/27) | 0,009 | 10,6 |
| v7 | prompt de oráculo+fuzz próprio + o loop não deixa encerrar sem ter escrito verificação própria (`requireOwnCheck`) | 56% | 0,009 | 12,8 |
| v8 | bloco "Context management" do CC em português + narração curta | 56% | 0,008 | 11,8 |
| v10 | orçamento restante (US$ e turnos) injetado a cada turno (`showBudget`) | 56% | 0,023 | 11,1 |
| **v12** | v6 + v11 | **81%** (22/27) | 0,015 | 8,6 |

Leitura honesta:
- Só o **raciocínio medium** (v6) e as **descrições de ferramenta** (v11) subiram o acerto (+17 e +13 pontos; com n=27 contra 54 os ICs se sobrepõem, então é indicativo). Prompts de oráculo/fuzz (v7), bloco do CC (v8) e orçamento (v10) **não ajudaram** em Haiku sem raciocínio; o v10 dobrou o custo.
- h6-depsolve (0/21 em todas as variantes) e h9-sql (0 ou 1 em 3) continuam falhando; h2-regex só passa com raciocínio (v6 2/3).
- **v12 (v6 + v11) completo após recarga da chave: 81% (22/27)**, acima do v6 (74%), do Pi (76%, n=54) e do v5 (57%); US$ 0,015 por execução. Passa h2, h3, h4, h5, h7, h8 em 3/3, h1 3/3, h6 1/3; h9-sql 0/3. Ainda abaixo do Claude Code (100%, n=9). Virou o padrão do braço `armesor` do runner. (Na primeira tentativa a chave ficou sem créditos, erro 402; as 11 execuções válidas foram aproveitadas e as 16 restantes rodadas depois.)
- Ameaças à validade: n=27 por variante; só Haiku; o CC usa raciocínio adaptativo (effort medium) e o Pi rodou com `--thinking off`, então a comparação com o Pi continua sem raciocínio dos dois lados; erro 402 repetido pelo runner não conta como resultado.

## Rodada 9 (PC): tentando chegar a 90% nas 9 difíceis (Haiku 5.5, 3 réplicas, n=27 por variante)
Falhas do v12 (81%): **h6-depsolve** estoura o tempo no teste oculto (busca exponencial); **h9-sql** passa 2 de 3 testes ocultos e falha no fuzz diferencial contra o SQLite (ex.: `-0.5 % x.id`, módulo com decimal). Mais turnos/orçamento não é o gargalo: o Armes usa 8 a 11 dos 80 turnos e encerra sozinho. Dados: `data/pc-variants.jsonl`, `data/pc-pi.jsonl`.

| variante | o que muda sobre o v12 | acerto | US$/run | h6 | h9 |
|---|---|---|---|---|---|
| v12 | (base: raciocínio medium + descrições de ferramenta) | 81% (22/27) | 0,015 | 1/3 | 0/3 |
| v13 | + oráculo/fuzz próprios (prompt + `requireOwnCheck`) | 81% (22/27) | 0,020 | 1/3 | **3/3** (h2 cai para 1/3) |
| **v14** | raciocínio **high** | **85%** (23/27) | 0,029 | **2/3** | 0/3 |
| v15 | + reler o enunciado e listar requisitos | 81% (22/27) | 0,018 | 1/3 | 1/3 |
| v16 | v14 + v13 (high + oráculo/fuzz) | 78% (21/27) | 0,041 | 1/3 | 1/3 (h2 1/3) |
| Pi, `--thinking medium` | | **85%** (23/27) | 0,032 | 1/3 | 1/3 |

Leitura honesta:
- **Nenhuma variante chegou a 90% (24/27).** O melhor, v14 (high), tem 85%, a um acerto de diferença do v12 (ruído em n=27) e com o dobro do custo; **o padrão continua v12**.
- Os ganhos não se somam: o oráculo/fuzz resolveu o h9 isoladamente (3/3) mas derrubou o h2 (1/3), e combinado com high (v16) piorou (78%). Hipótese: o aviso de "verifique por conta própria" desvia o modelo quando o raciocínio já consome o orçamento de atenção; não testada.
- **Pi com medium: 85%, a US$ 0,032 por execução, empata com o melhor Armes (85%) e é ~2x mais caro que o v12.** O Armes v12 (81%, US$ 0,015) é o melhor acerto por dólar.
- **Correção de uma afirmação anterior:** o Pi da rodada 7 foi rodado com `--thinking off`, mas o raciocínio **não desligou**: nas 30 transcrições todos os 211 turnos mostram `providerThinkingLevel: low` e há blocos de thinking. O Pi de 76% já tinha raciocínio baixo; a comparação "sem raciocínio" da rodada 7 estava errada. O nível agora vai no nome do braço (`pi:haiku:medium`).
- h6-depsolve (CDCL/aprendizado de cláusulas) e h9-sql continuam sendo o que falta; o Claude Code (100%, n=9, nuvem, effort medium) segue acima, mas com n pequeno e ambiente diferente.
- Não medido (teto de gasto): cascata Haiku para Sonnet só nas falhas; reps adicionais para separar 81% de 85%.
- Gasto: rodada 9 ~US$ 2,7 no OpenRouter do Armes (teto 3) mais US$ 0,86 do Pi medium (teto 1).

## Rodada 10 (PC, 2026-12-08): v17 depois de ligar `profile.ts` (commit 41030a2)

Armes v17 via OpenRouter, Haiku 5.5, h2/h6/h9, 3 réplicas, `data/pc-v17-perfil.jsonl`. **6/9 (67%)**: h2 3/3, h6 1/3, h9 2/3; US$ 0,50 no total (média US$ 0,055 por execução, h9 #0 custou US$ 0,275). Referência anterior da v17: 21/30 (70%). Sem regressão distinguível (n=9, IC largo). Só mede o caminho do bench (`live.ts` com o perfil); o `toolTask` do app não foi medido com modelo real.
