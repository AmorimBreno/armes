# Progresso do HANDOFF (PR #7)

> **Nota (histórico / regra de git atualizada — D1):** o branch ativo confirmado pelo dono é **`main`** (a antiga branch `base-harness` foi encerrada após o merge de 08/12). O plano vigente está em [`docs/PLANO-FLUXO-DESENVOLVIMENTO.md`](docs/PLANO-FLUXO-DESENVOLVIMENTO.md).

Registro histórico do progresso em `base-harness` antes do merge na `main`. Plano da época: `HANDOFF.md` (v2/v3).

| Tarefa | Estado | Resultado principal | Depende do Breno |
|---|---|---|---|
| T0 Integrar a base | feito (na branch local) | `typecheck` verde e 46/46 testes. Havia 1 falha no Windows (`test/agent.test.ts` usava `/tmp` e caminhos com `\`); corrigido em `src/agent/scenarios.ts` e `session.ts`. | Decidir como entregar (PR de `local/bench-prs345`) |
| T1 Cache | feito, medido (real) | Causa raiz achada e corrigida (abaixo). 3 sessões reais, Haiku 4.5, tarefa `orders`: `cacheRead` de 0 para 363k a 491k tokens por sessão. | Repetir no OpenRouter só se quiser outro modelo |
| T2 Roteador leve-primeiro | feito, medido (simulado sobre dados reais) | Política `light-first` é o padrão. hh: 100% de acerto por US$ 0,065/tarefa, contra 98,9% por US$ 0,87 do roteador v1. | — |
| T3 Cascata única | feito em parte | `runCascade(task, tiers, run, verify, stopRules)` em `src/commander/cascade.ts`: repassa resumo e falhas ao próximo nível, custo por nível (com verificador), paradas por orçamento, repetição e tentativas. As cascatas de `commander` e `agent/router` agora usam ela. 6 testes novos, 52/52 passam. | Falta: ligar ao workflow de 2 fases (`src/core/session.ts`) e reproduzir o número do #6, que exige `bench/hard` (PR #6, não está nesta branch) |
| T4 Verificador forte | feito, meta NÃO atingida | Interface `Verifier` + juiz de outra família + avaliação em 96 execuções reais. Melhor funil: 2,1% de falsos aceites, mas com 58% de falsos rejeites; a cascata fica em 94% por US$ 0,31 (oráculo: 100% por US$ 0,14). Verificador custa ~1% do executor. Detalhes em `bench/hard/FUNIL.md`. | Próximo passo sugerido: fuzz diferencial gerado por oráculo local |
| T5 Sandbox e permissões | feito em parte | `src/agent/permissions.ts` (allow/ask/deny por ferramenta, realpath contra links, análise do bash, rede off, segredos fora do ambiente, limites, auditoria SQLite) integrado ao `Workspace`. Todos os casos adversariais barrados e 18 comandos legítimos permitidos; 0,18 ms por chamada. `docs/PERMISSOES.md`. **Não é sandbox de SO.** | Falta: diálogo de aprovação na UI e pausa do grafo (`onAsk`); teste em Linux |
| T6 Windows no bench | feito, CI não executado | `prepare-run.sh` virou `prepare-run.mjs`; cenários e simulador sem `rm/cp/sed/cat/ln` (`src/agent/fsutil.ts`); `run-all.mjs` sem `npx` nem `/tmp`; `.gitattributes`; `.github/workflows/windows.yml`. Local: typecheck, 143 testes e bench `--faux` passam. | Abrir o PR para o Actions rodar o job; `bash` (Git for Windows) segue necessário para a ferramenta `bash` do agente |
| T7 Fechar a cascata única | feito (2026-12-03) | Passo de agente aceita `cascade: {tiers, verify, maxAttempts}`; `Session.cascadeStep` usa a mesma `runCascade` do bench (tentativas aparecem como "Implementer #2", juiz como "Verifier", tudo passa pelo StopGuard, repetição e orçamento). `workflows/plan-implement-cascade.yaml` (opt-in; o padrão não muda porque o juiz de texto reprova muitas corretas, ver T8). `bench/hard/analyze-cascade.ts` reproduz os números do PR #6 com a mesma função: Haiku 89% a US$ 0,037; cascata com verificador forte 100% a US$ 0,142; idênticos a `analyze.mjs`. 5 testes novos em `test/cascade-step.test.ts`. | — |
| T13 Paridade com o Claude Code | feito (2026-12-03) | `docs/PARIDADE.md`: tabela de recursos, lacunas priorizadas e fatos da CLI `claude -p` (custo, `modelUsage`, `subagent_stats`). | Decisão 8 do HANDOFF (recursos que ele não quer) |
| T8 Verificador v2 (fuzz gerado) | feito (2026-12-04), qualidade ok, custo não | Fuzzer por tarefa gerado uma vez (Sonnet) a partir só da especificação, com oráculo local quando existe: **2,1% falsos aceites e 9,1% falsos rejeites** (antes 2,1% e 58%); cascata 99% mas US$ 0,685/tarefa contra Opus direto 0,589 (geração US$ 0,25/tarefa). Gerador Haiku: US$ 0,12/tarefa, 6% falsos aceites. Política proposta: fuzz só sob risco (Haiku falhou, oráculo citado, fuzz reaproveitável). `bench/hard/FUZZ.md`. | — |
| T9 Motor de grafo | feito (2026-12-04) | `src/core/graph/` (8 nós, validador estático com 24 testes, checkpoint SQLite, retomada), Session sobre o grafo, `docs/GRAFO.md`; 430/430 testes. | — |
| T12 Provedores | feito (2026-12-04) | `src/providers/` (OpenRouter, Anthropic, OpenAI-compatível, Ollama, claude-cli), papel→modelo, fallback, preços em tabela; 32 testes; cache_control só testado com HTTP falso (pendente no PC). `docs/PROVEDORES.md`. | Chave no PC |
| T15 Permissões | feito (2026-12-04) | 134/134 adversariais barrados, 0/58 falsos bloqueios, protocolo `ask` com timeout; limites honestos em `docs/PERMISSOES.md`. | Diálogo na UI (conta B) |
| T10 Subagentes | em andamento | `src/commander/multi.ts` (divisão, ramos isolados, junção, métricas 4.6; 9 testes) e `bench/multi/run.ts` (single x multi com agentes Claude reais). Falta: tarefas decomponíveis e a rodada. | — |
| T16 Núcleo de eventos + L1 | feito (2026-12-06), só com provedor falso | `protocol: 1` em `/api/info`, nó `task` com `tools` (loop de ferramentas no app, evento `tool`), permissão `ask` ponta a ponta (`/api/permission`, modos default/acceptEdits/plan/autonomous), sessões e retomada, fila de mensagens, parar mata o bash. 43 testes novos, 482/482. `docs/NUCLEO.md`. Divergências do contrato avisadas no topo de `DIVISAO-CONTAS.md`. | Conta B: `default: return s` no reducer da UI; rodar com modelo real no PC |
| T18 Suíte de comparação | em andamento (conta A) | `bench/vs-claude-code/` com runner, adaptador via CLI e `bench/industria/polyglot-30.json` validado (commit `8ee1fed`). Falta modo single/multi completo, usuário simulado, checklist 4.5, adaptador Pi. | Chave de API no PC para a rodada final |
| T8 em diante | **replanejadas em 2026-12-03** | Nova numeração T7 a T27 em `HANDOFF.md` (todo teste em `single` e `multi`; benchmarks da indústria em T28; fases A infraestrutura, B comparação com Claude Code, C interface, D bancadas). Antigas T9, T12, T14 (bancadas) foram para T25 a T27. | Decisões da seção 8 do `HANDOFF.md` |

## T1: causa raiz do `cacheRead = 0`

Nas 9 execuções reais anteriores (`bench/runs/live`) o `cacheWrite` era alto e o `cacheRead` era 0 em todas. Então o `cache_control` chegava ao provedor (ele escrevia cache), mas nunca era reaproveitado. A hipótese "OpenRouter não repassa `cache_control`" está descartada.

Causa: o pi-ai (`openai-completions.js`, `applyAnthropicCacheControl`) marca só 3 pontos: o prompt do sistema, a última ferramenta e a **última mensagem**. Em `src/agent/live.ts` o bloco dinâmico (hora, turno, etc.) era anexado como mensagem avulsa só naquele pedido. Logo, o breakpoint da última mensagem caía num trecho que nunca se repetia, e o pedido seguinte não encontrava nada para ler. Sistema e ferramentas sozinhos provavelmente ficam abaixo do mínimo cacheável do Haiku 4.5 (4096 tokens **[M]**).

Correção: no modo `stablePrefix` o bloco dinâmico passa a fazer parte do histórico, e cada pedido começa com os bytes do anterior. O custo é de ~60 tokens por turno.

Teste: `test/cache-prefix.test.ts` com provedor falso (falha no código antigo, passa no novo).

Medição real (Haiku 4.5, config `armes`, `bench/runs/cache-fix/`):

| execução | turnos | input | cacheRead | cacheWrite | US$ | fração lida do cache |
|---|---|---|---|---|---|---|
| 1 | 35 | 6.321 | 490.798 | 56.555 | 0,234 | 88,6% |
| 2 | 37 | 6.701 | 474.928 | 57.723 | 0,233 | 88,1% |
| 3 | 29 | 6.698 | 362.661 | 58.987 | 0,229 | 84,7% |

Fração = `cacheRead / (cacheRead + input + cacheWrite)`. Gasto total: US$ 0,70.

Limites:
- Não há braço "antes" com a mesma tarefa e o mesmo teto de gasto. O `orders-armes` anterior custou US$ 0,217 com 22 turnos e `cacheRead` 0; as novas rodadas fizeram 29 a 37 turnos pelo mesmo preço. Isso sugere economia por turno, mas não é uma comparação controlada. Falta rodar o braço antigo.
- Duas das três sessões pararam por orçamento (`maxUsd` 0,2, valor que já estava no diff não commitado de `bench/run-live.ts`), então as notas (89,7 / 94,9 / 100) não servem como medida de qualidade.
- Só uma tarefa e um modelo.
- A medição foi direto na API do pi-ai com a chave do OpenRouter que já estava no ambiente.

## T2: roteador leve-primeiro

- `src/commander/router.ts`: nova `policy` (`light-first` padrão, `classify` = política antiga, `fixed`). No `light-first` só uma regra forte de heavy (arquitetura, planejamento) pula o nível leve; o resto começa em `light` e a cascata escala.
- A política antiga ficou em `CLASSIFY_ROUTER`; `bench/routing/evaluate*.ts` e o teste antigo usam ela, para os baselines continuarem iguais.
- Removido o desempate "nível mais alto" do prompt v1 (`llm-classifier.ts`). Atenção: isso altera o prompt v1 histórico, mas os resultados gravados não mudam porque o avaliador lê saídas salvas.
- `armes.config.yaml` e `ArmesConfig` ganharam o bloco `routing.policy`.
- Medição (`npx tsx bench/routing/evaluate2.ts`, reutiliza os runs gravados, custo novo de API zero), conjunto hh:

| política | acerto | US$/tarefa |
|---|---|---|
| sempre-Opus | 98,9% | 0,870 |
| roteado v1 | 98,9% | 0,870 |
| roteado v2 c=0,5 | 98,9% | 0,673 |
| **light-first + cascata** | **100%** | **0,065** |
| light-first sem cascata | 88,5% | 0,024 |

Ameaças à validade: só 28% das células Sonnet e 7% das Opus são medidas; o resto é estimado por monotonicidade. O "100%" depende disso. Nenhuma tarefa hh dispara a regra forte de heavy, então `light-first + cascata` é igual a `light + cascata` aqui.

## Pendências que só o Breno pode fazer
- Revisar o diff e decidir se abre PR (nada foi commitado).
- O diff antigo não commitado (`bench/run-all.mjs`, `bench/run-live.ts`, `src/agent/tools.ts`) e as pastas `bench/runs/live*` continuam como estavam.


## Divisão entre as contas (2026-12-03, 21:50 UTC)
Conta A (nuvem) = **base**; conta B (desktop do Breno) = **front-end**. Pastas, contrato e sincronização: `DIVISAO-CONTAS.md`. Cada conta escreve **só na própria seção** abaixo. Commits com prefixo `base:` (A) e `front:` (B), direto na `base-harness`, `git pull --rebase` antes de cada push, nunca na `main`.

## Registro da conta A (base, nuvem)
Escrever aqui: tarefa, data, commit, resultado real, o que falta. Estado em 2026-12-03 21:50 UTC: T7 e T13 feitas; T18 e T28 iniciadas e paradas (retomar); T8 a T12 e T16 em andamento; T14, T15, T17 e L1 a L10 não começadas (passaram da conta B para a A). T15: núcleo feito pela conta A (commits `84896ce` a `cab86aa`, 355/355 testes); falta a integração com a UI/grafo (evento e rota, ver `DIVISAO-CONTAS.md` 4.2).

## Entregas da base para o front (conta A escreve; conta B lê ao começar cada sessão)
Uma linha por entrega: `data | commit | evento ou rota | forma final (se mudou da proposta da seção 4 de DIVISAO-CONTAS.md) | como testar`.

| data | commit | evento/rota | forma final | como testar |
|---|---|---|---|---|
| (vazio) | | | | |

## Registro da conta B (front-end, desktop)
Escrever aqui: tarefa, data, commit, resultado, o que falta, e **escolhas de stack** (a pesquisa de `docs/ui/PESQUISA-STACK.md` é só proposta). Ordem: T19 (entrevista) → T20 (mapa de telas e mockups aprovados pelo Breno) → T21 (implementar). Comece por `DIVISAO-CONTAS.md` e pelo prompt da seção 6 dele.

## Pedidos de contrato (qualquer conta escreve; a dona da pasta responde)
Uma linha por pedido. Quem responde só muda o estado e acrescenta a forma final. Estados: aberto, aceito, feito, recusado. A conta A lê os pedidos abertos primeiro em cada thread.

| data | de | para | o que a tela precisa | evento/rota proposto | estado |
|---|---|---|---|---|---|
| (vazio) | | | | | |

## Perguntas para o Breno (qualquer conta acrescenta; ele responde na thread do projeto ou na entrevista)
Ver a seção 8 do `HANDOFF.md` (10 decisões abertas). A conta B fecha as decisões 4, 5, 8 e 12 na entrevista (T19). Acrescente novas abaixo, uma linha cada.

## Fase B (conta B, T18/T22 em andamento)
Runner `bench/vs-claude-code/` (CC e Armes via CLI), polyglot-30 em `bench/industria/`. Até 2026-12-06: Armes ainda abaixo do CC (polyglot 75–94% contra 100%; nas difíceis acerta mas custa 5–10x mais). US$ 27,95 de US$ 40 gastos. Causas e rodadas em `bench/vs-claude-code/RODADAS.md`. A regra `verifyBeforeStop` foi portada para `src/agent/loop.ts`. Pendente: Pi e multi, réplicas, famílias B e C.

## Fase B no PC (2026-12-06, conta A rodando no PC do Breno)
Pi básico e Armes v5 com **tool use nativo via OpenRouter** (Haiku 5.5, 3 réplicas, 9 difíceis + 15 do polyglot Py/JS; US$ 0,69). Polyglot: ambos 100% (empate com o Claude Code). Difíceis: **Pi 78% [59–89], Armes 56% [37–72]**, Claude Code 100% (n=9). O protocolo em texto não era a causa principal: o Armes ainda encerra cedo. Detalhes e ameaças à validade na rodada 7 de `bench/vs-claude-code/RODADAS.md`. Novo: adaptadores `armes-agent.ts --provider openrouter` e `pi-agent.mjs`, braços `armesor:` e `pi:` no `run.mjs`, runner ajustado para Windows. Chave: `ARMES_OPENROUTER_KEY` no `.env` da pasta do armes (nunca commitada). Pendente: Go e Rust no PC (16 tarefas), Sonnet, `reasoning`, investigar encerramento precoce.

Rodada 8 (PC, 2026-12-06): variantes v6 a v12 do Armes nas 9 difíceis (Haiku, 3 réplicas): v5 57% -> **v6 raciocínio medium 74%**, **v11 descrições de ferramenta 70%**, v7/v8/v10 sem ganho (56%). v12 (v6+v11) = **81%** (22/27), novo padrão do Armes via OpenRouter, acima do Pi (76%). Detalhes: `bench/vs-claude-code/RODADAS.md`. Pendente: h6-depsolve e h9-sql, Sonnet, Go/Rust, multi.

Rodada 9 (PC, 2026-12-07): meta de 90% nas difíceis **não atingida**. Armes v12 81%; v13 (oráculo/fuzz) 81% (resolve h9, perde h2); v14 (high) 85%; v15 81%; v16 (high+oráculo) 78%; Pi com thinking medium 85% (US$ 0,032/run). v12 segue o padrão (melhor acerto por dólar). Correção: o `--thinking off` do Pi não desligava o raciocínio (nível low). Pendente: cascata Haiku para Sonnet nas falhas, mais réplicas, h6 (CDCL) e h9. Detalhes na rodada 9 do RODADAS.md.
