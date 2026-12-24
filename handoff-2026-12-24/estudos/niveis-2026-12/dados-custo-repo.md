# Dados de custo medidos no repositório do Armes, para os níveis de esforço

Data: 2026-12-24. Leitura apenas: nenhuma chamada paga, nenhum benchmark, nada publicado, nenhuma busca na web.
Caminhos relativos a `C:/Users/breno/Projects/armes`. `CMP` = `C:/Users/breno/Projects/armes-cmp` (worktree do mesmo repositório, ramo base-harness-cmp).

Marcas usadas em cada número:
- **[M]** medido (tokens e tempo de execuções reais; US$ registrado pela ferramenta ou recalculado por tabela)
- **[E]** estimado ou simulado (diz por quem)
- **[I]** inferência minha

Scripts meus (só leitura), em `C:/Users/breno/AppData/Local/Temp/claude/s/387868430485/scratchpad/pesquisa/`: `agg.cjs` (agrega os `.jsonl`), `medir-prompt.mts` (monta o prompt real com o código do repo e um driver que só grava; não chama modelo).

## 0. O que pesa mais

1. Em tarefa pequena de código, um agente só custa cerca de US$ 0,016 (Haiku 5.5), 0,08 (Sonnet 5.5) e 0,26 (Opus 5.5). [M] `bench/hard/data/runs.jsonl`, média sem a h9, preço de tabela.
2. Cascata (barato primeiro, sobe se o verificador falhar) tem o melhor resultado medido, **com verificador oráculo** (os testes ocultos): 100% a US$ 0,142 contra Opus 100% a US$ 0,589 (`bench/hard/RESULTADOS.md:73-81`). Com verificadores reais o resultado é pior (seção 5).
3. Não há medição em que multiagente acerte mais que agente único: todas as tarefas multi foram resolvidas por um Haiku só (`bench/multi/DIFICULDADE.md:9-14`; `docs/ARQUITETURA-REVISAO.md:85`).
4. Não há nenhuma medição com modelo real do chat novo (`delegar`, especialistas, revisão do nível Forte).

## 1. Preços e parâmetros

US$ por milhão de tokens (`src/providers/pricing.yaml:19-27`; `bench/lib/pricing.json`, coletado em 2026-12-03):

| Modelo | entrada | saída | leitura de cache | escrita 5 min | escrita 1 h |
|---|---|---|---|---|---|
| Opus 5.5 | 4 | 20 | 0,20 | 5 | 8 |
| Sonnet 5.5 | 2 | 10 | 0,10 | 2,5 | 4 |
| Haiku 5.5 até 100k de prompt | 0,10 | 0,50 | 0,01 | 0,125 | 0,20 |
| Haiku 5.5 acima de 100k | 0,50 | 2,50 | 0,05 | 0,625 | 1,00 |

- Opus 5.6 e Sonnet 5.6 têm o mesmo preço de entrada e saída. Fonte: skill `claude-api` embutida (cache de 2026-12-10), não é arquivo do repo.
- `pricing.yaml` não tem os ids 5.6, e um id desconhecido entra com custo zero (`src/providers/pi.ts:227-232`; `docs/PLANO-AMBIENTE-AGENTICO.md:39`). Com 5.6 os tetos em US$ podem não contar.
- Esforço na API: `low|medium|high|xhigh|max` (não existe "extra"). Padrão `medium` em Opus 5.6/5.5, Sonnet 5.6 e Haiku 5.5; `high` no Sonnet 5.5. Cache é por modelo, e mudar o esforço no meio da conversa invalida o cache de mensagens (salvo esforço por mensagem, em beta). Fonte: mesma skill.
- O seletor do chat vai só até `high` (`src/conversa/conversa.ts:57`).
- Só o Chefe recebe troca de modelo e esforço; especialistas não (`src/conversa/projeto.ts:81`).
- Chefe usa o tier `medium` (`conversa.ts:430`): Sonnet 5.5 com raciocínio `low` (`armes.config.yaml:23-25`, `:47-49`). O menu de modelo do chat usa `medium` como esforço padrão quando o usuário escolhe um modelo (`design/catalogo/components/app/model-menu.js:54`).
- No provedor padrão do arquivo (OpenRouter), o tier `light` é DeepSeek, não Haiku (`armes.config.yaml:26-28`). Configuração do usuário pode sobrepor (não li).
- O app usa cache de 5 min (`src/core/agent-driver.ts:63`; `src/agent/live.ts:67`). Os custos gravados pelo Claude CLI nos benchmarks batem com escrita de **1 h** (2x a entrada) em quase todas as linhas (`agg.cjs`/conferência sobre `bench/hard`, `vs-claude-code`, `multi`). [I] Recalcular com 5 min dá valores menores.

## 2. Agente único

### 2.1 Bateria difícil, 9 tarefas, 96 execuções reais [M] (`bench/hard/data/runs.jsonl` via `agg.cjs`; `bench/hard/RESULTADOS.md:7,31-67`)

| Modelo (n=32) | acerto | US$ registrado | US$ tabela 5 min | mediana tabela | média sem h9 | turnos | saída | leitura cache | escrita cache | tempo |
|---|---|---|---|---|---|---|---|---|---|---|
| Haiku 5.5 | 88% | 0,042 | 0,024 | 0,013 | 0,016 | 9,0 | 31.959 | 342.577 | 37.287 | 156 s |
| Sonnet 5.5 | 88% | 0,134 | 0,114 | 0,077 | 0,080 | 5,3 | 7.837 | 63.725 | 11.666 | 67 s |
| Opus 5.5 | 100% | 0,656 | 0,577 | 0,199 | 0,261 | 10,8 | 17.782 | 445.473 | 26.377 | 165 s |

- Fatia do custo saída/escrita/leitura: Haiku 66/19/14; Sonnet 69/26/6; Opus 62/23/15 (%).
- Entrada sem cache é desprezível (10 a 21 tokens por execução).
- A tarefa h9-sql domina a média: Opus US$ 3,15, 36 turnos, 716 s; Haiku US$ 0,21, 19 turnos, passa 1/4; Sonnet US$ 0,40 (`RESULTADOS.md:57-59`).
- [I] Haiku gasta 4x a saída do Sonnet e mais turnos, mas continua 3 a 5x mais barato.

### 2.2 Subagente do Claude Code em tarefas pequenas [M] (`bench/RESULTADOS.md:7-29`), inclui o prefixo fixo do subagente

| tarefa | Haiku | Sonnet | Opus |
|---|---|---|---|
| basic | 0,018 | 0,189 | 0,491 (n=1) |
| medium | 0,030 | 0,248 | 0,591 |
| hard | 0,017 | 0,176 | 0,402 |
| rx | 0,032 | 0,273 | 0,873 |

Razões: Opus/Haiku 19-30x, Sonnet/Haiku 8-13x, Opus/Sonnet 1,6-3,2x (`:31-39`). Escrita de cache é de 21% a 83% do custo (`:41-63`).

### 2.3 Outras baterias [M]
- Laço com verificador: 42/42 certas na 1ª tentativa; tokens por chamada Haiku 51.441 (5.441 líquidos), Sonnet 47.858 (1.858), Opus 48.408 (2.408); cerca de 46k de sobrecarga fixa por chamada [E] (`bench/loop/RESULTADOS.md:41-69`; `loop/data/summary.json`).
- Roteamento (`bench/routing/data/runs.jsonl`, `agg.cjs`), custo por execução com prefixo (entre parênteses, líquido): Haiku US$ 0,012 (0,009; n=84) e 0,024 no conjunto difícil (n=95); Sonnet 0,197 (0,087; n=18) e 0,260 (n=30); Opus 0,436 (0,215; n=10) e 1,116 (0,913; n=12, passa 6/12).
- Poliglota, tarefas triviais (`bench/vs-claude-code/data/`): CC Haiku 30/30 a US$ 0,0036, 4,5 turnos, 17 s; CC Sonnet 30/30 a 0,035; Armes Haiku v5 45/45 a 0,0018.
- Mesma comparação, Haiku 5.5 via OpenRouter, 2026-12-07 (`CMP/bench/vs-claude-code/data/cmp-teste.jsonl` e `cmp-rapida.jsonl`, este não commitado):

| braço | n | passou | US$ | turnos | tempo |
|---|---|---|---|---|---|
| Armes v12 | 10 | 8 | 0,013 | 5,7 | 82 s |
| Claude Code (medium) | 8 | 7 | 0,019 | 7,1 | 173 s |
| Pi (medium) | 15 | 13 | 0,012 | 6,0 | 72 s |

## 3. Esforço, ambiente e prompt (tudo Haiku 5.5 [M])

| Mudança | Resultado | Fonte |
|---|---|---|
| v5 (base) | 57%, US$ 0,008 | `docs/NEGATIVOS.md:12`; `vs-claude-code/RODADAS.md` rodadas 7-9 |
| v12 (esforço medium + descrições de ferramenta) | 81%, US$ 0,015 (22/27) | `RODADAS.md`; `pc-variants` |
| v14 (v12 com esforço high) | 85%, US$ 0,029 (23/27), cerca de 1,9x o custo | idem |
| v10 (orçamento restante no prompt) | 56%, US$ 0,023 (2,8x: quebra o cache) | `NEGATIVOS.md:12,49` |
| v17 (v12 + ambiente em paridade), h2/h6/h9 n=30 | 21/30 contra 7/30; US$ 0,043 contra 0,027 (tabela) | `pc-env.jsonl`; `NEGATIVOS.md:13`; `docs/PLANO-FLUXO-DESENVOLVIMENTO.md:111` |
| Podar o histórico | +28% a +45% de custo [E simulação] | `NEGATIVOS.md:11` |

[I] Ferramentas e ambiente renderam muito mais acerto por dólar que subir o esforço de medium para high. Não há varredura de esforço com Sonnet ou Opus, nem xhigh/max.

## 4. Cascata e roteamento

| Estratégia (bateria difícil) [M, sobre execuções reais] | acerto | US$/tarefa |
|---|---|---|
| só Haiku | 89% | 0,037 |
| só Sonnet | 91% | 0,125 |
| só Opus | 100% | 0,589 |
| Haiku, Sonnet, Opus com oráculo | 100% | 0,142 (171 s) |
| Haiku, Opus com oráculo | 100% | 0,309 (202 s) |
| Haiku, Sonnet, Opus só com os testes visíveis | 89% | 0,037 (nunca escala) |

Fonte: `bench/hard/RESULTADOS.md:71-81`. Com os testes visíveis como único sinal, a cascata é idêntica a usar só Haiku: o ganho vem inteiro de um verificador melhor.

- Roteamento, 115 tarefas: cascata a partir do Haiku 100% a US$ 0,048 contra sempre Opus US$ 0,536 (`bench/routing/RESULTADOS.md:135`); no conjunto difícil 0,065 ± 0,004 contra Opus 0,870 e Sonnet 0,216 (`:75`). **Parte é [E]:** células não executadas usam a mediana das medidas (`:40`); Opus foi medido em só 7% a 10% das células (`:89,130,135`).
- A cascata só deixa de compensar se o Haiku falhar em mais de 89% (subindo para Sonnet) ou 97% (Opus) (`:76`).
- Classificar a dificuldade antes não funcionou: AUC 0,50 (`docs/NEGATIVOS.md:15`).

## 5. Custo de verificação e revisão

| Verificação | Custo | Efeito | Fonte |
|---|---|---|---|
| Verificador LLM genérico no fim (v19, Haiku), n=28 pareado com v17 | 2x (US$ 0,082 contra cerca de 0,043 por execução; 0,115 contra 0,062 por resolvida); cerca de 16 turnos a mais | 20/28 contra 21/30: nada. Dos 23 apontamentos, 18 passavam nos testes ocultos | [M] `NEGATIVOS.md:14,74-85` |
| Mesmo, lote `pc-guarda` | US$ 0,020 contra 0,0086 (2,3x) | 11/12 contra 12/12; achou algo em 1/12 | [M] `agg.cjs` |
| Parar só com teste verde (v18) | US$ 0,085 contra 0,062 por resolvida | 15/30 contra 21/30 | [M] `NEGATIVOS.md:13` |
| Juiz LLM textual (gerador Haiku 4.5, juiz DeepSeek) | US$ 0,24-0,30 para 96 soluções (0,9-1,1% dos executores) | reprovou 88/88 certas (v1) e 48% (v2) | [M] `bench/hard/FUNIL.md:13,22-23` |
| Cascata com funil real | US$ 0,181-0,308 | 92-94% | `FUNIL.md:36-42` |
| Testes fuzz gerados | Sonnet US$ 0,25/tarefa; Haiku US$ 0,12 | falso aceite 2,1% / 6,3%; falsa reprovação 9,1% / 11,4% | [M] `bench/hard/FUZZ.md:10-11` |
| Cascata com fuzz do Sonnet | US$ 0,685 (com geração) ou 0,434 (só executores) | 99%, mais caro que Opus direto (0,589) se a geração não for reaproveitada | `FUZZ.md:24-27` |
| Cascata com fuzz do Haiku | 0,148 ou 0,040 | 91% | idem |

Nenhuma dessas mede o `revisor-codigo` do Armes (Claude lendo um diff).

## 6. Um agente contra vários

| Caso | Multi | Único | Ressalva |
|---|---|---|---|
| `m1-utilkit` Armes, 4 subagentes, tudo Haiku | US$ 0,060; 38 turnos; 134 s; passa; coordenação 18%; fração paralela 0,47 | CC com ferramenta Task disponível criou 0 subagentes: US$ 0,063; 21 turnos; 392 s | n=1. [M] `CMP/.../cmp-rapida.jsonl`; `ARQUITETURA-REVISAO.md:86` |
| `m1-utilkit` Haiku único (Claude CLI) | - | US$ 0,053; 10 turnos; 272 s | outro harness; `DIFICULDADE.md:9` |
| `h3-intervals` Armes multi (orquestrador Sonnet), 1 subtarefa | US$ 0,049; 64 s; orquestrador 76% do custo | Haiku único US$ 0,012; 61 s (4x mais barato) | n=1. [M] `bench/multi/data/runs-smoke.jsonl` |
| `m3-lume` CC multi capturado, 3 subagentes | US$ 0,078 (recalculado das respostas); 342 s; passa; 46 requisições de subagente contra 7 do principal; subagentes 88% do custo | Haiku único (Claude CLI) US$ 0,048 (0,042 a 5 min); 241 s | harness diferente; n=1. [M] `CMP/docs/cc-captura-pc/m3/ccor_haiku_medium-multi`; `bench/multi/data/runs.jsonl` |

- As 6 tarefas multi são resolvidas por um Haiku só (6/6, US$ 0,010-0,066), então o benchmark não tem folga para mostrar ganho de qualidade (`DIFICULDADE.md:9-14`).
- Subagente trivial no Claude Code soma cerca de 113k tokens de cache; o prefixo fixo é de cerca de 43k (`docs/PARIDADE.md:97`).
- Explorar código com subagente: -41% com modelo leve e 0% com o mesmo modelo **[E simulação]** (`bench/RESULTADOS.md:133-134`; `docs/RELATORIO-TCC.md:213`).
- "Multiagente custa cerca de 15x em tokens" (`docs/ESTUDOS-ANALISE.md:39`) é citação de literatura, não medição daqui.

## 7. Tamanho atual do prompt fixo (chat novo)

[M] caracteres, montados com o código real (`medir-prompt.mts`, projeto de exemplo, sem memória nem MCP). [E] tokens: chars/4. Calibração: nas requisições capturadas do Claude Code a razão foi de 2,69 a 2,83 chars/token (`CMP/docs/cc-captura-pc/m3`), e o bench usa 3,5 nas simulações. Logo chars/4 tende a subestimar.

| Agente (projeto web) | system | ferramentas | total chars | tokens /4 | tokens /2,7 |
|---|---|---|---|---|---|
| **principal** | 3.381 | 7.924 | 11.305 | 2,8k | 4,2k |
| api | 17.306 | 2.781 | 20.087 | 5,0k | 7,4k |
| designer | 13.244 | 2.781 | 16.025 | 4,0k | 5,9k |
| banco-de-dados | 11.033 | 2.781 | 13.814 | 3,5k | 5,1k |
| produto | 7.906 | 3.353 | 11.259 | 2,8k | 4,2k |
| verificador-design | 7.006 | 1.970 | 8.976 | 2,2k | 3,3k |
| firmware (projeto hardware) | 4.774 | 2.781 | 7.555 | 1,9k | 2,8k |
| implementador | 4.676 | 2.781 | 7.457 | 1,9k | 2,8k |
| hardware (projeto hardware) | 4.350 | 2.781 | 7.131 | 1,8k | 2,6k |
| revisor-codigo | 4.690 | 1.970 | 6.660 | 1,7k | 2,5k |
| explorador | 1.453 | 1.970 | 3.423 | 0,9k | 1,3k |

- Principal em projeto hardware: 11.815 chars (3,0k /4).
- Ferramentas do principal (chars): `usar_skill` 2.605, `delegar` 2.434, `perguntar` 572, `bash` 542, `tarefas` 496, `edit_file` 462, `write_file` 349, `read_file` 271, `list_dir` 193.
- Blocos do system: abertura 190, regras 478, método de delegar 1.053, especialistas 1.472, skills 80, ambiente 98. A lista de especialistas vai duas vezes (system e `delegar`).
- 18 skills, de 2,1k a 5,1k chars cada (0,5k a 1,3k tokens /4), carregadas sob demanda no principal e **embutidas inteiras** no system do especialista (`conversa.ts:814-838`).
- Fora da conta: memória do projeto (até 4.000 chars mais instruções do usuário, `src/projects/manager.ts:1661-1663`), MCP, histórico (podado em 240.000 chars, `conversa.ts:178,522`) e resultados de ferramentas.
- [I] Com 4,2k tokens, o prefixo do principal custa por volta de: escrita US$ 0,021 (Opus), 0,0105 (Sonnet), 0,0005 (Haiku); cada releitura 0,0008, 0,0004, 0,00004. É pequeno perto do custo de uma tarefa e cerca de 10x menor que o do Claude Code.

## 8. Tetos que já existem no código

- Por mensagem (`conversa.ts:121-128`): 8 delegações, 2 para a mesma tarefa e especialista, US$ 3 em especialistas, 60 turnos do principal, 2 devoluções de conferência.
- Chat: US$ 2 por padrão (`manager.ts:1694-1696`; `armes.config.yaml:110-113`). Não conferi se o gasto dos especialistas conta dentro desse valor.
- Por especialista, teto US$ e turnos (`agentes/*.md`): explorador 0,15/25; revisor-codigo 0,40/25; verificador-design 0,50/20; banco-de-dados e firmware 0,60/40; hardware 0,60/35; implementador 0,60/40; api 0,80/45; produto 0,80/60; designer 1,20/50.
- Nível Forte: revisor automático; em conselho, 2 revisores em paralelo (`conversa.ts:641-655`).
- Paralelo só para `delegar` (`conversa.ts:447-465`).
- Não há agente pesquisador web em `agentes/`.

## 9. Implicações para os cinco níveis (tudo [I]; custos são extrapolações, não medições)

Base: tarefa pequena de código, um agente: H 0,016; S 0,08; O 0,26. Tarefa grande (tipo h9): H 0,21; S 0,40; O 3,15. Uma passada de revisão custa de 0,5x a 1x o executor (no v19 foi cerca de 1x).

| Nível | Forma | Pequena | Grande | Base |
|---|---|---|---|---|
| low | um agente barato, sem delegar, testes por código | 0,01-0,03 | 0,2-0,4 | medido (Haiku) |
| medium | Sonnet só, ou Haiku que sobe quando o teste falha | 0,04-0,12 | 0,4-0,8 | medido em parte |
| high | Sonnet + Explorador barato + 1 revisor | 0,12-0,25 | 0,6-1,5 | extrapolado |
| extra | Opus no principal + executores Haiku/Sonnet + revisor | 0,3-0,8 | 2-4 | extrapolado |
| max / ultracode | Opus + especialistas + 2 revisores, em ondas | 0,8-3 | 4-10+ | sem base medida |

1. O nível baixo deve ser um agente só, Haiku, sem delegação.
2. A escalada por sinal executável (teste, typecheck) é o que tem evidência; escolher o modelo por palpite de dificuldade não.
3. Revisor LLM genérico não se justifica pelos dados. Nos níveis altos, usar revisor com critério, sobre o diff, outro modelo, e medir antes de prometer ganho.
4. Fan-out deve ser para partes independentes ou para poupar contexto do principal, não "mais agentes = melhor".
5. Economia de delegação vem de o subagente ser mais barato que o principal.
6. Manter Haiku abaixo de 100k de prompt (acima, 5x). `read_file` sem corte (`PLANO-AMBIENTE-AGENTICO.md:31`) ameaça isso.
7. Para extra/max: ampliar o seletor para `xhigh`/`max`, passar modelo e esforço por especialista, e cadastrar preços 5.6 antes (senão o teto não vale).
8. Rever tetos por nível: hoje US$ 2 no chat e US$ 3 em especialistas são iguais para tudo.
9. Fixar o nível por conversa (ou usar esforço por mensagem) evita perder o cache.
10. Antes de fechar os números: medir os cinco níveis nas mesmas tarefas, com repetições e tarefas onde o agente único Haiku falhe.

## 10. Não encontrado

- Medição com modelo real do chat novo. `bench/conversa/resultados/demo-2026-12-21.md` é modo demo (agentes roteirizados, 0/3, US$ 0,027 fictício).
- Custo de `delegar`, especialistas, revisor ou verificador de design dentro do app.
- Execuções com Opus 5.6 ou Sonnet 5.6.
- Varredura de esforço em Sonnet/Opus; qualquer dado de `xhigh`/`max`.
- Ganho de paralelismo com n maior que 1.
- Tarefa em que o agente único falha e o multiagente acerta.
- Custo em repositório grande ou sessão longa.
- Uma linha anômala (Sonnet h5 no `vs-claude-code`, US$ 0,105 gravado contra 0,007 por tabela, 1 turno) ficou sem explicação.
