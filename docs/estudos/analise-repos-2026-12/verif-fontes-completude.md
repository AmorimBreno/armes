# Parecer adversarial: fidelidade às fontes e completude do PLANO-MESTRE

- Data: 17/12/2026. Plano lido inteiro (`PLANO-MESTRE.md`, 1.179 linhas). Clones conferidos em `C:/Users/breno/AppData/Local/Temp/claude/s/007149021170/scratchpad/repos/` (superpowers 522986d, ECC bf100d5, claude-mem 780b749, andrej-karpathy-skills 2c60614, graphify 27692dd). Armes no commit `1405cec`.
- Convenção: "L" = linha do `PLANO-MESTRE.md`. Caminhos dos clones são relativos à raiz de cada repositório. "Inferência" marca o que não foi conferido em execução. Os textos dos clones foram tratados como dados.
- Status: completo (seções 1 a 6).

## 1. Resumo do parecer

1. 56 afirmações conferidas nos clones: **47 procedem, 6 exageram, 3 erradas**. Erradas: o HARD-GATE "absoluto" do superpowers (no v7.1.0 é proporcional), o `strategic-compact` como poda automática (é contra) e "sem números inventados" atribuído ao karpathy.
2. As exageradas são de atribuição (ContextBudget, continuous-learning, karpathy na suposição visível) ou de força de evidência (GateGuard no DESC-07, De-Sloppify no VERI-10, skill-comply no ECON-14). Nenhuma sustenta sozinha um item das Ondas 0 e 1.
3. O caso mais sério é o DESC-07: a fonte citada mostra resultado **nulo** para a pergunta de contrato externo. E o VERI-10 propõe proibições na descrição contra o que a própria fonte (e o VERI-16) diz.
4. Veredictos: 67 itens ou linhas examinados, **47 manter, 18 ajustar, 1 remover** (linha do HARD-GATE no §8), **1 mudar-de-onda** (banco e linha de base do verificador atual do VERI-13 para a 1A).
5. Completude: as 120 propostas dos dims estão no plano e as 64 INC têm destino; 4 perdem parte da correção (INC-56, 58, 62, 63). A lacuna real está fora do consolidado: defeitos do Armes achados pelos relatórios por repositório (cartões ECC contraditórios, importador que regrava e sanitizador que corta em silêncio, lista de bloqueio do ECC aplicada às técnicas do usuário) não viraram INC nem item.
6. Faltam 8 técnicas baratas e de valor alto: fato em vez de ordem no resultado de ferramenta; regras locais de CSS nas descrições de gravar/editar; seis estados por tela; reversão como bloqueio e lint de migração; varredura de importados no padrão `pi-core`; verificação adversarial só dos graves; reconciliação como prova de AC; tipos sensíveis na memória.
7. Licenças: o plano não trata MIT, Apache-2.0, `NOTICE` nem a falta de `LICENSE` no karpathy, e propõe portes que viram obra derivada (`grader.py`, `cache.py`). Proposta: LIC-01 na 0C (seção 6.3).

---

## 2. Afirmações conferidas nos clones

56 afirmações: 47 procedem, 6 exageram, 3 estão erradas. "Procede (citação)" = o fato existe, mas o arquivo ou a linha citados no plano estão errados.

### 2.1 superpowers (17)

| # | Afirmação do plano | Onde no plano | Arquivo:linha no clone | Veredito | Correção |
|---|---|---|---|---|---|
| S1 | Disjuntor de rodadas com decisão registrada; até 5 rodadas por tarefa | INC-06 (L331); §8 (L1055) | `skills/subagent-driven-development/references/fix-loop.md:20-21, 59-77` | procede | — |
| S2 | O próprio superpowers reduziu os laços de spec e plano de 5 para 3 | §8 (L1055) | `RELEASE-NOTES.md:710` (v5.0.4) | procede | — |
| S3 | `task-done` só registra a conclusão com saída 0 | EXEC-07 (L711); Ap. A (L1135) | `skills/executing-plans/scripts/task-done:44-61` | procede | Nota: o script é chamado pelo próprio agente, não exige diff não vazio e não confere "depois da última edição" (roda na hora). Essas duas exigências são do Armes; dizer isso no item. |
| S4 | Revisor final caiu de 33 para 6 turnos com pacote | VERI-04 (L528) | `docs/superpowers/specs/2026-06-09-sdd-task-scoped-review-dispatch-design.md:87` (não está em `references/final-review.md`) | procede (citação) | Trocar a citação para o arquivo de spec; `final-review.md:15-25` só descreve o pacote. |
| S5 | Um despacho real tinha 99% de histórico colado | EXEC-05 (L705) | `skills/subagent-driven-development/SKILL.md:225-229` (o número não está em `scripts/task-brief`) | procede (citação) | Citar o SKILL.md. |
| S6 | Brainstorming: enchimento 41 → 23; porquê 15/35 → 6/35 | DESC-03 (L654) | `RELEASE-NOTES.md:146` (41 → 23) e `:9` (15/35 → 6/35); nada disso está em `brainstorming/SKILL.md:17-44, 148-150` | procede (citação) | Citar as release notes. Esclarecer que 15/35 → 6/35 mede o agente perguntando o porquê quando ele já era óbvio (menos pergunta óbvia), com Sonnet 5.5 no Claude Code. A regra "só pergunte o que muda o que se constrói; processo é decisão sua" está em `SKILL.md:135-142`. |
| S7 | "Rulings, not stalls": decidir e registrar com custo se errado | DESC-04 (L660) | `skills/subagent-driven-development/SKILL.md:19-25` | procede | — |
| S8 | Só quatro paradas; uma sessão ficou quase 9 h parada numa pergunta decidível | DESC-18 (L666) | `SKILL.md:27-31`; `RELEASE-NOTES.md:361` | procede | — |
| S9 | Revisor barato (Haiku) pegou 0 de 10 defeitos plantados | ECON-06 (L642); §8 (L1054); D9 (L1102) | `docs/superpowers/specs/2026-06-10-strict-cost-sdd-design.md:205-212` | procede | Precisar: 0 de 10 na severidade correta (1 achado rebaixado, 9 perdidos ou racionalizados), n=5, com controlador Sonnet. |
| S10 | O HARD-GATE é absoluto, "para todo pedido"; pedido pequeno pagaria a cerimônia inteira | §8 (L1056) | `skills/brainstorming/SKILL.md:22-27, 42-46, 243-259, 306-317` | **errada** | No v7.1.0 o gate é proporcional: tarefa clara é feita direto; mudança que cabe numa mensagem é aprovada vendo a própria mudança, sem documento nem plano; há exceções (spike, opt-out). É o mesmo desenho que o plano adota no caminho `direto` (cartão "Aplicar / Ajustar") e que o CHEF-15 credita ao superpowers (L837). Remover a linha do §8 ou reescrevê-la como "aprovação humana antes de construir é mantida, na forma proporcional". |
| S11 | Builder check: uma passada, três pilhas (já respondida / menor / do usuário) | DESC-10 (L726); E1 (L133) | `skills/brainstorming/SKILL.md:287-304`; `builder-check-prompt.md` existe; `RELEASE-NOTES.md:234` | procede | Nota: a fonte pula o builder check em mudança pequena (`SKILL.md:276-278`) e leva as perguntas do usuário num lote único (`:300`); o plano usa `perguntar` uma por vez (decisão 3), o que é adaptação legítima, mas deve ser dita. |
| S12 | 11 de 12 sondas rodavam só o arquivo de teste da tarefa | VERI-03 (L510) | `RELEASE-NOTES.md:321` | procede | — |
| S13 | Micro-teste de redação e doutrina "forma × falha" | ECON-13 (L472) | `skills/writing-skills/SKILL.md:248-265, 295-305` | procede | — |
| S14 | Freio depois de 3 correções falhas | EXEC-13 (L540) | `skills/systematic-debugging/SKILL.md:191-212` | procede | A fonte manda parar e discutir com o humano (`:210`); o plano transforma em suposição ou `plano_impossivel` e cartão na 5ª: adaptação ok, mas registrar a diferença. |
| S15 | v5.0.1: passo que só existia em prosa era pulado | DESC-08 (L684) | `RELEASE-NOTES.md:808-813` (#677) | procede | — |
| S16 | `writing-plans`: 1 rodada de correção contra 2 a 4 | DESC-11 (L699) | `RELEASE-NOTES.md:500-507` | procede | É uma frase de release note, sem n nem faixa; o ganho é atribuído ao conjunto (restrições globais, interfaces e tamanho certo da tarefa). Tratar como indício, não como medição. |
| S17 | Finalização: verde na árvore atual antes do menu; menu fixo; o que não é seu não se apaga | CHEF-19 (L847) | `skills/finishing-a-development-branch/SKILL.md:14-21, 29-41, 92-120` | procede | — |

### 2.2 ECC (21)

| # | Afirmação do plano | Onde no plano | Arquivo:linha no clone | Veredito | Correção |
|---|---|---|---|---|---|
| E1 | Entrada recusada em vez de truncada; aprovação presa a hash e época; autoaprovação por tempo em `:163` | INC-01 (L307); DESC-09 (L672); §8 (L1064) | `skills/operator-approval-loop/SKILL.md:42, 44-49, 163-170` | procede | Contexto: a skill trata aprovação de mensagens a terceiros; a transposição para cartões de fase é do Armes. |
| E2 | "NOT RUN" não é zero achados; veredito = código de saída; sem comando é lacuna | INC-04 (L315); VERI-14 (L817) | `skills/verification-loop/SKILL.md:86-91, 115-118`; `skills/module-regression/SKILL.md:21, 82` | procede | — |
| E3 | `orch-review` falha fechado e exige prova no esquema | INC-05 (L323); VERI-02 (L758) | `workflows/orch-review.workflow.js:22-23, 85-92, 152-174, 280-283` | procede | Omissão relevante: o mesmo arquivo tem a etapa de verificação cética de cada achado CRITICAL/HIGH (`:242-276`) e o dedupe por trecho de evidência (`:219-240`); ver seção 4. |
| E4 | Regex de gatilho de segurança; diff marcado como dado não confiável | VERI-08 (L557-558) | `workflows/orch-review.workflow.js:58-61, 121, 182-189` | procede | — |
| E5 | Denominadores explícitos de cache; "não medido" nunca é motivo para aposentar | ECON-01 (L442) | `skills/prompt-caching-strategy/SKILL.md:178-182`; `skills/skill-stocktake/SKILL.md:121` | procede | — |
| E6 | Contrato de erro (causa, retentativa segura, condição de parada); typecheck em lote com 10 diagnósticos e 4.000 caracteres | EXEC-18 (L564) | `skills/agent-harness-construction/SKILL.md:41-46`; `scripts/hooks/stop-format-typecheck.js:29-33` | procede | A linha certa do contrato de erro é 41-46 (33-39 é "observation design"). |
| E7 | Os detectores de slop vêm da lista do De-Sloppify | VERI-10 (L546) | `skills/autonomous-loops/SKILL.md:324-382` | exagera | A lista ECC é: teste do sistema de tipos, checagem redundante, tratamento de erro superdefensivo, `console.log`, código comentado. Só os dois últimos estão no VERI-10; o resto vem do cartão 08. E a mesma seção (`:336-341`) desaconselha instrução negativa no implementador, que é exatamente a "variante de descrição" do VERI-10 (ver seção 3). |
| E8 | Escopo do diff contra o impacto declarado | VERI-09 (L552) | `skills/change-impact/SKILL.md:30, 81` | procede | — |
| E9 | Modo de falha "o agente apaga os testes"; limite junto do critério de pronto | EXEC-10 (L534) | `skills/loop-design-check/SKILL.md:105, 121` | procede | — |
| E10 | AC-NNN observáveis, sem verbo vago, revisão `[revised]`, regra de negócio nunca inferida do código | DESC-06 (L678); DESC-03 (L654) | `skills/intent-driven-development/SKILL.md:25-30, 234, 334-399` | procede | A fonte usa prioridade Required/Important/Optional e escolhe profundidade por risco (Quick Capture × Full Brief, `:26`); o plano não usa a profundidade por risco na descoberta (só no nível de verificação). |
| E11 | TBD só com método de validação; fase GROUND; perguntas em lote | DESC-08 (L684); DESC-01 (L732); §8 (L1057) | `commands/plan-prd.md:23, 39-46, 48-54` | procede | — |
| E12 | No GateGuard nenhum teste passou sem o fato decisivo, e esses fatos eram contratos externos | DESC-07 (L688, L690) | `docs/gateguard/question-effectiveness.md:318-323, 378, 463-464` | exagera | Omite o resultado mais pertinente da mesma fonte: acrescentar uma pergunta de "contrato externo" **não ajudou** (`:493-546`, o braço com gate caiu de 25/48 para 23/48 e a pergunta virou opcional); o gate "dispara e não vira pergunta" (`:315-319`); e o corpus foi escrito por quem conhecia a taxonomia (`:235, 498-499, 541`). A associação fato decisivo × sucesso é observacional (`:380`). |
| E13 | Meta de cobertura de 80% | §8 (L1062) | `rules/common/code-review.md:37` | procede | — |
| E14 | Substituição explícita e revisada; busca normal exclui substituídas; evento ao substituir | CONT-03 (L578) | `skills/unified-memory/SKILL.md:93-95, 170`; `skills/context-and-decisions/SKILL.md:43` | procede | — |
| E15 | Conformidade pelo rastro: "porte em TS da lógica de cascata do grader", classificação grátis | ECON-14 (L797-799) | `skills/skill-comply/SKILL.md:15`; `scripts/grader.py:1, 119-128` | exagera | A fonte classifica os eventos com LLM (Haiku) de propósito ("LLM, não regex"); só a ordem temporal e o rebaixamento em cascata são determinísticos. No Armes a classificação pode ser grátis só para passos expressáveis em evento tipado (ferramenta + caminho + resultado); passos semânticos ficam de fora ou custam. |
| E16 | GateGuard nega a primeira edição até o agente apresentar fatos | §8 (L1050) | `skills/gateguard/SKILL.md:3, 26-33` | procede | O motivo mais forte para não trazer está na própria fonte e o plano não usa: em 336 execuções o benefício não foi estabelecido e o custo foi de 35% a 45% a mais (`docs/gateguard/question-effectiveness.md:310-312, 551-556`), contra o "+2,25" do SKILL.md, medido em 2 tarefas (`SKILL.md:37-46`). |
| E17 | Checklist imposto na ferramenta, não no prompt | CHEF-02 (L918) | `agents/chief-of-staff.md:112, 141` | procede | A fonte é um agente de triagem de e-mail e chat, não um orquestrador de projeto; o "esquece 20% das vezes" é afirmação sem medição. |
| E18 | Escalar sem progresso em duas checagens; retomar só depois de verificar | INC-21 (L371); CHEF-13 (L636) | `agents/loop-operator.md:30, 42-43` | procede | — |
| E19 | Lições com 3+ ocorrências e aprovação humana (continuous-learning-v2) | ECON-16 (L922); Ap. A (L1178) | `skills/continuous-learning-v2/agents/observer.md:152`; `agents/observer-loop.sh:407, 434`; `SKILL.md:331-333` | exagera | O "3+" está no observador, não no SKILL.md citado. A fonte grava instintos sozinha e tem autopromoção (2+ projetos, confiança ≥ 0,8): a aprovação humana é do Armes (e do `hookify`), não do continuous-learning. |
| E20 | `strategic-compact` "em modo automático" como exemplo de poda contínua | §8 (L1048) | `skills/strategic-compact/SKILL.md:3, 10, 22-29, 82-91` | **errada** | A skill é contra a compactação automática: sugere compactação manual em fronteira de fase e é a fonte do próprio CONT-16. Tirar o ECC dessa linha do §8. |
| E21 | Porte classificado por sinais e dito em uma linha; dois portões humanos | CHEF-15 (L837); CHEF-04 (L831) | `skills/orch-pipeline/SKILL.md:39-54, 76-85` | procede | É uma classificação prévia de porte (antes de executar), o tipo de previsão que mediu AUC 0,50 no Armes; ver o veredito de CHEF-15. |

### 2.3 claude-mem (8)

| # | Afirmação do plano | Onde no plano | Arquivo:linha no clone | Veredito | Correção |
|---|---|---|---|---|---|
| C1 | `ContextBudget`: orçamento por seção, nunca cortar item ao meio | INC-14 (L363); CONT-02 (L589-590) | `src/services/context/ContextBudget.ts:3-9, 20-31, 44-73` | exagera | É um teto global único (10.000 caracteres, imposto pelo limite de saída de hook do Claude Code) com uma ordem fixa de descarte, menor perda primeiro; não há orçamento por seção. "Item inteiro, nunca pela metade" procede. O orçamento por seção é desenho do Armes. |
| C2 | Evidência das ferramentas acima da declaração do modelo | EXEC-06 (L522) | `src/services/worker/agents/ResponseProcessor.ts:380-389, 1136-1137` | procede | `files_modified` vem só dos eventos; `files_read` junta evidência e declaração. |
| C3 | No handoff, a seção de tentativas falhas é a principal | CONT-04 (L599) | `plugin/skills/handoff/SKILL.md:32` | procede | — |
| C4 | Tipos de observação | CONT-14 (L866) | `plugin/modes/code.json:7-43` | procede | A fonte também tem `security_alert`, `security_note`, `sensitive` e conceitos como `gotcha` e `trade-off` (`:49-103`); os de segurança e sensível conversam com o R10 e a redação de segredos. |
| C5 | Busca em três camadas: índice, linha do tempo, detalhes | CONT-15 (L871) | `src/servers/mcp-server.ts:770, 813, 844` (descrição em ~`:722-763`) | procede | — |
| C6 | Estados de progresso com uma definição só | CHEF-16 (L852) | `src/services/work-view/progress-states.mjs:1-6` | procede | — |
| C7 | Rubrica com evidência, nota pela pior instância, veredito por regra; achado sem citação rejeitado | VERI-13 (L745-746); INC-24 (L410); VERI-02 (L758) | `plugin/skills/design-is/SKILL.md:20, 129, 157-159, 163-167` | procede | A escala da fonte é 0 a 3 (o plano diz "1 a 5") e o desempate vai para a nota mais baixa (`:157`), detalhe que o plano não traz. |
| C8 | Custo medido × estimado; unidade = custo por resultado concluído | ECON-01 (L442); INC-17 (L379) | `plugin/skills/agent-cost-report/SKILL.md:34, 44` | procede | — |

### 2.4 graphify (6)

| # | Afirmação do plano | Onde no plano | Arquivo:linha no clone | Veredito | Correção |
|---|---|---|---|---|---|
| G1 | Hash SHA-256 por arquivo com atalho por `stat`, guarda de corrida de 2 s, versão do extrator | CONT-17 (L876-877) | `graphify/cache.py:37-41, 247-327, 613-616` | procede | — |
| G2 | Consultas tersas `arquivo:linha`, cruzadas com busca textual | CONT-18 (L881-882) | `graphify/terse.py:1-18, 490-524` | procede | A fonte mediu que o grafo subnotifica chamadores (3 arquivos no grafo contra ~9 no `rg`, `:13-18`): reforça "ausência de aresta = desconhecido". |
| G3 | Nós mais conectados | CONT-18 (L882) | `graphify/analyze.py:1, 123-160` | procede | — |
| G4 | Lembrete em toda leitura custava mais que as consultas | CONT-18 (L882) | `graphify/cli.py:1299-1304` | procede | Afirmação em comentário, sem número publicado. Omissão: `cli.py:28-31` (#2202) diz que lembrete escrito como ordem, no resultado de ferramenta, parece injeção e é ignorado; escrever como fato (ver seção 4). |
| G5 | Travessia reversa; lista vazia distinguível de erro | CONT-19 (L887) | `graphify/affected.py:85-100, 388, 510-527` | procede | — |
| G6 | "71,5x menos tokens" medido em outro corpus | §8 (L1063) | `docs/how-it-works.md:56-62` | procede | A própria tabela mostra cerca de 1x com 6 arquivos. |

### 2.5 andrej-karpathy-skills (4)

| # | Afirmação do plano | Onde no plano | Arquivo:linha no clone | Veredito | Correção |
|---|---|---|---|---|---|
| K1 | Suposição visível vem do karpathy | DESC-04 (L660); Ap. A (L1144) | `CLAUDE.md:9-15` | exagera | A fonte manda declarar suposições, mas também "se incerto, pergunte" e "se não está claro, pare" (`:12, :15`). Trocar pergunta por suposição registrada é do superpowers (S7), não do karpathy. Citar karpathy só para "declarar a suposição". |
| K2 | Mudança cirúrgica; remover só os órfãos que a própria mudança criou | VERI-09 (L552); VERI-18 (L914) | `CLAUDE.md:29-43` | procede | — |
| K3 | Critério de sucesso verificável (P4) | DESC-06 (L678) | `CLAUDE.md:45-61` | procede | `:50-52` é também a regra de primeiro movimento por tipo (correção = teste que reproduz; refatoração = verde antes e depois), que o EXEC-08 não cita. |
| K4 | Tradeoffs "sem números inventados" vêm do karpathy | VERI-17 (L793) | `CLAUDE.md:9`; `EXAMPLES.md:73-91` | **errada** | O exemplo "certo" do próprio karpathy traz números não medidos (latência de ~500 ms, horas de esforço). A regra "sem número inventado" é crítica do relatório (`karpathy-skills.md:109-110`), não da fonte. Corrigir a atribuição. |

---

## 3. Veredictos por item do plano

Examinados 67 itens ou linhas do plano (os que alguma afirmação da seção 2 ou a busca de completude tocou): **47 manter, 18 ajustar, 1 remover, 1 mudar-de-onda**. O item novo LIC-01 (seção 6) fica fora da contagem. Item não listado aqui não foi examinado por esta lente.

### 3.1 Itens que mudam

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| §8 · HARD-GATE (L1056) | **remover** | S10: no v7.1.0 o gate já é proporcional; a linha atribui à fonte o contrário do que ela diz, e o "lugar" indicado (CHEF-15) é a própria técnica da fonte | Apagar a linha. Se quiser registrar, no §2: "aprovação humana antes de construir, na forma proporcional do brainstorming (`SKILL.md:22-27, 42-46, 243-259`)". |
| VERI-13 | **mudar-de-onda** (parte) | É o único instrumento que diz se o porteiro já ligado (verificador de design LLM, que hoje decide "corrigir/aprovar" sozinho) discrimina; o único número conhecido para juiz que lê texto é 58% de falso rejeite. Medir o que já está em produção vem antes de trocar formato (princípio "medir antes de promover") | Mover para a 1A o banco rotulado de **design** e a linha de base do verificador **atual** (formato e tier de hoje; depende só de INC-24). Ficam na 2B as comparações com `relatar_parecer`, com as medidas de VERI-11 e o banco de código. Na rubrica: escala 0 a 3 como na fonte (`design-is/SKILL.md:20`) ou dizer por que 1 a 5; acrescentar "empate vai para a nota mais baixa" (`:157`). |
| DESC-07 | ajustar | E12: o "Problema" usa o GateGuard como prova causal; a mesma fonte mostra que a pergunta de contrato externo **não ajudou** (25/48 → 23/48, virou opcional, `question-effectiveness.md:493-546`) e que o gate dispara sem virar pergunta (`:315`) | Reescrever o "Problema" sem a frase causal e citar o resultado nulo. Manter checklist e gate (custo zero), com efeito **[MEDIR]** em ECON-19 (fato decisivo obtido) e uma métrica nova: itens fechados como `suposição` que o usuário corrigiu depois (o modo de falha "gate satisfeito sem perguntar"). |
| VERI-10 | ajustar | E7: só `console.log` e código comentado vêm da lista De-Sloppify; e a fonte citada desaconselha instrução negativa ao implementador (`autonomous-loops/SKILL.md:336-341`), como o superpowers (`writing-skills/SKILL.md:259`) e o próprio plano no VERI-16 (L910). A variante "4 proibições nas descrições" contradiz a origem | Origem: "ECC De-Sloppify (`console.log`, código comentado); cartão 08 do Armes (o resto)". Variante de descrição: reescrever em forma positiva (o que fazer, ex.: erro capturado é registrado ou repassado) ou retirar. Se ficar, o A/B mede também o efeito colateral (handlers e `catch` legítimos removidos, `void` intencional apontado). |
| EXEC-13 | ajustar | O bloco anexado à saída da ferramenta é uma sequência de ordens ("parar de remendar, ler o erro inteiro..."). O graphify reescreveu lembretes desse canal como fatos, porque ordem dentro de resultado de ferramenta é lida como injeção e ignorada (`graphify/cli.py:28-31`, issue #2202; já registrado em `graphify-conceito.md:128, 381`) | Escrever o bloco como fato: "3ª falha seguida de `<comando>` depois de editar A e B; o mesmo erro nas 3: `<linha>`". O [MEDIR] compara a forma de fato com a de ordem. A mesma regra vale para toda cutucada que volta no resultado de ferramenta (EXEC-07, ECON-10, VERI-17; ver 4.1). |
| CHEF-15 | ajustar | E21 procede, mas a fonte só dispensa a conversa quando tudo o que importa já está no pedido (`brainstorming/SKILL.md:22-27`). O plano deixa `direto` ao juízo do chefe, que não lê código, e o "Pronto quando" se contenta com a família "triagem" existir; o próprio §8 (L1058) lembra a AUC 0,50 da pré-classificação | Validar em código: `caminho: direto` exige `falta` vazio (senão vira `curto`). "Pronto quando": acurácia da família triagem medida e registrada no ledger (ECON-12), com teto de erro "foi `direto` quando faltava algo" fixado pelo dono. |
| ECON-14 | ajustar | E15: a fonte classifica os eventos com LLM de propósito (`skill-comply/SKILL.md:15`); só a ordem e a cascata são determinísticas | Restringir a "conformidade grátis" a passos que são evento tipado (ferramenta + caminho + resultado); passos semânticos ficam de fora ou ganham classificador light orçado e [MEDIR]. Se o `grader.py` for traduzido, aplicar LIC-01. |
| ECON-16 | ajustar | E19: o "3+" está em `agents/observer.md:152`; a fonte grava e autopromove instintos (`SKILL.md:331-333`) | Origem: "ECC continuous-learning-v2 (limiar de 3+, `observer.md:152`); aprovação humana: Armes e `hookify`". Corrigir a linha do Apêndice A (L1178). |
| DESC-04 | ajustar | K1: o karpathy manda declarar a suposição, mas também perguntar quando incerto e parar quando não está claro (`CLAUDE.md:12, 15`), o oposto da decisão 3 | Origem: "superpowers SDD `SKILL.md:19-25` (decidir e registrar em vez de parar); karpathy só para 'declarar a suposição'". Corrigir L1144 do Apêndice A. |
| VERI-17 | ajustar | K4: o karpathy não traz "sem números inventados"; o exemplo "certo" dele tem números não medidos (`EXAMPLES.md:73-91`) | Origem: "ECC `brand-voice`; crítica do relatório (`karpathy-skills.md:109-110`)". |
| DESC-03 | ajustar | S6: 41 → 23 e 15/35 → 6/35 estão nas release notes, não no SKILL.md; e 15/35 → 6/35 mede **menos** pergunta de porquê óbvio (Sonnet 5.5, Claude Code) | Citar `RELEASE-NOTES.md:9, 146` e `brainstorming/SKILL.md:135-142`; dizer modelo e harness da medida. |
| VERI-04 | ajustar | S4: o 33 → 6 está na spec, não em `references/final-review.md` | Citar `docs/superpowers/specs/2026-06-09-sdd-task-scoped-review-dispatch-design.md:87`. |
| EXEC-05 | ajustar | S5: o "99% de histórico" está no SKILL.md, não em `scripts/task-brief` | Citar `skills/subagent-driven-development/SKILL.md:225-229`. |
| INC-14+15+55 | ajustar | C1: `ContextBudget` é teto único com ordem de descarte, não orçamento por seção | Origem: "claude-mem `ContextBudget.ts:44-73` (teto único, descarta na ordem de menor perda, item inteiro); o orçamento por seção é desenho do Armes". |
| CONT-02 | ajustar | C1 (o mesmo) | A mesma correção na origem; o limite de 10 mil caracteres é do hook do Claude Code (`ContextBudget.ts:3-9`) e não serve de referência de tamanho. |
| §8 · poda contínua (L1048) | ajustar | E20: `strategic-compact` é contra a compactação automática e é fonte do próprio CONT-16 | Tirar o ECC da coluna "onde está"; fica o claude-mem. |
| §8 · GateGuard (L1050) | ajustar | E16 procede, mas o motivo usado ("A/B de outro harness") é mais fraco que o da própria fonte | Motivo: "em 336 execuções pagas o benefício não se confirmou e o custo subiu 35% a 45% (`question-effectiveness.md:310-312, 551-556`); o +2,25 do SKILL.md vem de 2 tarefas (`SKILL.md:37-46`)". |
| 0B · INC-08+54+02 | ajustar | O item só revisa a **atribuição** dos cartões. O **conteúdo** de dois deles contradiz o próprio "Evite" (conferido no Armes: `bancadas/ecc/skills/02-authz-object-level-bola.md:24` × `:36-42`, com predicado tautológico em `:41`; `07-safe-db-migrations.md:25` × `:33-36`), e o 08 põe como "proibição absoluta" (`08-code-review-anti-slop.md:13, 18`) o que o ECC lista como falso positivo (`agents/code-reviewer.md:99-101`). ECON-07 entregaria esse texto ao modelo | Acrescentar ao item: corrigir 02 (predicado do ator no `WHERE`), 07 (expand, backfill e contract em migrações separadas), 08 item 5 (aceitar `void` explícito com comentário) e 05 (prova RED), conforme `ecc-arquitetura-catalogo.md` §8.1; teste de CI que compila os blocos "CORRETO"; revisão humana "o CORRETO obedece ao Evite?". |
| ECON-07 | ajustar | Hoje depende só da atribuição; entregar o corpo antes de corrigir o conteúdo ensina o padrão errado | "Depende:" acrescentar 0B (conteúdo corrigido) e 0C (importador que não sobrescreve; seção 5). |
| 0C · fiação | ajustar | Trata só a lista de bloqueio duplicada (INC-60); os defeitos do importador e do sanitizador (seção 5) ficam sem item | Acrescentar: recusar em vez de cortar (`src/workbench/ecc-sanitizer.ts:257-258`); um único limite de linhas; `--sync-manifest` só compara (gravar exige `--write`); `--import` desativado ou recusando destino com cartões; a lista de bloqueio do ECC deixa de valer para técnicas do usuário (`src/tecnicas/registry.ts:70`). |

### 3.2 Itens mantidos (afirmações conferidas procedem)

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| INC-01, DESC-09, §8 · autoaprovação (L1064) | manter | E1 | — |
| INC-04, VERI-14 | manter | E2 | — |
| INC-05, VERI-02 | manter | E3, C7 | — |
| INC-06, §8 · tetos de rodadas (L1055) | manter | S1, S2 | — |
| INC-17+19, ECON-01 | manter | C8, E5 | — |
| INC-21, CHEF-13 | manter | E18 | — |
| INC-24 | manter | C7 (critério explícito por avaliação) | — |
| VERI-03 | manter | S12 | — |
| EXEC-06 | manter | C2 | — |
| EXEC-07 | manter | S3 | — (a regra de 4.1 vale para a cutucada) |
| EXEC-10 | manter | E9 | — |
| EXEC-18 | manter | E6 | — |
| VERI-08 | manter | E4 | — |
| VERI-09, VERI-18 | manter | E8, K2 | — |
| CONT-03 | manter | E14 | — |
| CONT-04 | manter | C3 | — |
| CONT-14 | manter | C4 | — (ver 4.8) |
| CONT-15 | manter | C5 | — |
| CHEF-16 | manter | C6 | — |
| CONT-17 | manter | G1 | — (ver 6.3, item 4) |
| CONT-18 | manter | G2, G3, G4 | — |
| CONT-19 | manter | G5 | — |
| §8 · 71,5x (L1063) | manter | G6 | — |
| ECON-06, §8 · tier light (L1054) | manter | S9 | — |
| DESC-18 | manter | S8 | — |
| DESC-06 | manter | E10, K3 | — |
| DESC-08 | manter | S15, E11 | — |
| DESC-11 | manter | S16 | — |
| DESC-10, §8 · revisão de spec (L1060) | manter | S11; a própria fonte trocou o revisor de spec pelo builder check (`RELEASE-NOTES.md:234`) | — |
| DESC-01, §8 · perguntas em lote e GROUND (L1057) | manter | E11 | — |
| CHEF-02 | manter | E17 | — |
| CHEF-04 | manter | E21 | — |
| CHEF-19 | manter | S17 | — |
| ECON-13 | manter | S13 | — |
| EXEC-08 | manter | Origem conferida (`orch-pipeline/SKILL.md:25-31`); o karpathy traz o mesmo primeiro movimento por tipo (`CLAUDE.md:50-52`) | Opcional: acrescentar o karpathy à origem. |
| §8 · cobertura de 80% (L1062) | manter | E13 | — |

## 4. Técnicas que faltam

Critério: técnica de valor alto para o objetivo do dono (guiar com menos correções, tirar dúvidas, verificar de verdade, gastar pouco medindo), registrada em algum relatório da pasta, conferida no clone e que o plano não traz nem descarta com motivo no §8. Conferi antes que as 120 propostas dos `dim-*.md` estão todas no plano (como item ou fundidas); as faltas abaixo vêm dos relatórios por repositório e do `00-indice-resumos.md`. Todas respeitam a decisão 1 (nada externo) e a execução zero (reimplementar em TS, sem rodar nada dos clones).

### 4.1 Texto que volta no resultado de ferramenta: fato, não ordem
- **Fonte:** graphify `graphify/cli.py:29-32`: lembretes em tom de ordem dentro do resultado de ferramenta são lidos como injeção e ignorados; a correção foi declarar fatos (issue #2202). Registrado em `graphify-conceito.md:128, 280, 381`; nenhum dim levou.
- **Onde pesa no plano:** o bloco do EXEC-13 (L539), a cutucada do EXEC-07 (L710), o aviso do ECON-10 (L569), os avisos do VERI-17 (L792). É o canal que o Armes mediu como o que funciona (+13); a redação errada pode anular o ganho.
- **Destino:** princípio no §2 ("texto anexado a resultado descreve o fato; a regra de uso fica na descrição da ferramenta") e um par fato × ordem nos micro-testes do ECON-13. Custo zero.

### 4.2 Regras locais e checáveis de CSS e componente nas descrições de gravar e editar da Front-end
- **Fonte:** ECC `skills/make-interfaces-feel-better/SKILL.md:107` (nunca `transition: all`, propriedades explícitas) e `skills/taste-application/SKILL.md:87` (regra local e checável funciona melhor que regra global); proposta pronta em `ecc-skills-frontend-qualidade.md` §8.24 (só `var(--...)` em CSS, animar só transform e opacity, `button` com `type`, input com label, nada de `div` clicável).
- **No plano:** o canal de descrição só recebe as proibições do cartão 08 (variante do VERI-10). Nenhum motivo para deixar de fora a classe de mudança que o Armes mediu como positiva.
- **Destino:** técnica `tool-perfil` da Front-end na 1B, **[MEDIR]** no bench de produto, com as violações da auditoria do VERI-11 como métrica. Custo: cerca de 200 tokens cacheados por agente (estimativa do relatório).

### 4.3 Contrato de seis estados por tela e "não testado não é não se aplica"
- **Fonte:** ECC `skills/frontend-design-direction/SKILL.md:56-68`: carregando, vazio, erro, parcial, sucesso e permissão, cada um com gatilho, retorno visível e próxima ação segura; estado que não pôde ser testado conta como não testado, nunca como "não se aplica". Proposta de relevância alta em `ecc-skills-frontend-qualidade.md` §8.3.
- **No plano:** "estados" aparece só como palavra no F3 (L131) e nos critérios do layout (L409); nenhum gate exige os estados por tela e o VERI-11 não os mede.
- **Destino:** `exige` da fase de detalhes (DESC-08) e regra no `relatar_parecer` (VERI-02): item "não testado" nunca conta como aprovado. Custo quase zero.

### 4.4 Reversão como bloqueio e lint estático de migrações
- **Fonte:** ECC `skills/change-impact/SKILL.md:60` (ordem de implantação, janela de compatibilidade, recuperação de dados, comando de reversão, efeitos irreversíveis) e `:70` (em migração, interface que quebra e autenticação, a falta de qualquer desses itens bloqueia; a reversão nunca é executada no lugar do humano). Lint proposto em `ecc-skills-frontend-qualidade.md` §8.27 (índice sem `CONCURRENTLY`, `NOT NULL` sem `DEFAULT`, DDL e DML no mesmo arquivo, migração aplicada editada).
- **No plano:** nenhuma ocorrência de reversão ou janela de compatibilidade; o checklist da D2 do Banco (L719) cobre retenção, multiusuário, histórico e volume. A bancada Banco não tem verificador (`bancadas/banco-de-dados/bancada.yaml:21-30`).
- **Destino:** campo na D2 de API e Banco (DESC-02); lint como portão free do G0 do Banco (VERI-03); o VERI-14 acusa migração sem reversão declarada. Custo zero de modelo.

### 4.5 Varredura do conteúdo importado no padrão `pi-core`, recusando em vez de cortar
- **Fonte:** ECC `scripts/build-pi-core.js:14-30, 255-330`: o build falha com URL chamável fora de lista permitida, formas de baixar e executar (`curl|sh`, `npx -y`, `pkg@versão`), segredo, caminho absoluto de pasta de usuário e link simbólico; exceção só com motivo registrado. Proposta em `ecc-arquitetura-catalogo.md` §8.4.
- **No plano:** nada. O sanitizador do Armes só remove comentários e chaves executáveis e corta em silêncio (`src/workbench/ecc-sanitizer.ts:257-258`); serve também às skills do usuário (`src/tecnicas/registry.ts:83-84`). É a peça que sustenta o princípio de execução zero do dono.
- **Destino:** 0C, junto da correção do importador (seção 5.2). Custo zero.

### 4.6 Verificação adversarial só dos achados graves e deduplicação pela evidência
- **Fonte:** ECC `workflows/orch-review.workflow.js:219-240` (chave de deduplicação = trecho de evidência, mais estável que título e linha) e `:242-276` (cada achado crítico ou alto vai a um verificador que tenta refutá-lo; só cai com refutação confiante; o que não se verifica continua bloqueando).
- **No plano:** ausente, e sem linha no §8. O dim de verificação tinha justificado a forma reduzida ("no máximo para achado grave, e só depois de VERI-13", `dim-verificacao-antislop.md:397`); o plano perdeu as duas coisas. É a única técnica dos cinco repositórios desenhada para cortar falso positivo de juiz LLM, o problema que o Armes mediu (58%).
- **Destino:** opção **[MEDIR]** do VERI-02/VERI-06 (só `grave`, depois do VERI-13, medida pelo falso rejeite no banco), ou linha no §8 com o motivo. Custo: uma chamada por achado grave.

### 4.7 Reconciliação em vez de asserção como prova de critério de aceite
- **Fonte:** ECC `skills/loop-design-check/SKILL.md:56`: ancorar o critério de pronto num fato externo (amostra dourada, total de origem, conferência contábil) antes das asserções do próprio autor.
- **No plano:** `verificacao` aceita comando, teste nomeado, documento ou manual (DESC-11, L698; DESC-06, L677). Em tarefa de dados (importação, relatório, cálculo), "os testes passam" é asserção de quem implementou.
- **Destino:** tipo `reconciliacao { fonte, esperado }` em `verificacao` (DESC-11) e em "Verificação" do AC (DESC-06). Custo zero.

### 4.8 Tipos de observação sensíveis na memória
- **Fonte:** claude-mem `plugin/modes/code.json:49-64` (`security_alert`, `security_note`, `sensitive`).
- **No plano:** o R10 (L1084) manda redigir segredo antes de gravar, mas o CONT-14 não tem tipo nem marca para o que é sensível.
- **Destino:** tipo `sensivel` no CONT-14, que nunca entra no `<estado_projeto>` nem no handoff, só por consulta explícita. Custo zero.

### 4.9 De valor médio, não conferidos nos clones nesta revisão
Apontados em `ecc-skills-frontend-qualidade.md` e sem item nem motivo no plano: contrato de direção visual com catálogo nomeado (§8.6), tokens de movimento (§8.8), cartões de front-end no lugar dos de back-end (§8.20; o 0B só tira os errados), tokens como arquivo importável e conferido (§8.21; o VERI-11 só compara com as CSS vars). Ficam como candidatos ao ECON-07 e ao VERI-11, sem prioridade.

## 5. Inconsistências sem item

### 5.1 As 64 do consolidado
A tabela do §7 (L969-1034) dá destino às 64 e as duas refutadas estão anotadas (L1036). Conferi o texto de cada item de destino contra a "Correção" de cada INC em `inconsistencias-armes.md`: 60 ficam cobertas por inteiro (inclusive as com "Completa em —"); 4 perdem uma parte no caminho.

| INC | Parte que fica sem item | Evidência (Armes `1405cec`) | Destino sugerido |
|---|---|---|---|
| INC-56 | As marcas `rascunho`/`aprovada` das seções do plano: o modelo pede a marca (`bancadas/front-end/modelo-plano.md:4`), nenhum pedido manda marcar e nenhum item faz o Armes escrevê-la; o EXEC-07 só escreve o `- [x]` das tarefas | conferido `modelo-plano.md:4` | DESC-09: ao aprovar o cartão (hash conferido), o Armes grava a marca da seção |
| INC-62 | Os três parágrafos velhos de `docs/BANCADAS.md` (`:41`, `:54`, `:56`) e o comentário falso "o mesmo da config" em `src/projects/manager.ts:172`; o item 0C (L430) só promete a tabela gerada dos YAMLs | conferido `manager.ts:172` | item de docs da 0C: listar os parágrafos e o comentário |
| INC-63 | O comentário "padrão 12" em `src/core/graph/types.ts:65` (o item cita só os três `.md`) | conferido `types.ts:65` | item de docs da 0C |
| INC-58 | Limpar `.scratch/saida-N.txt` no fim (o item só põe `.scratch/` no `.gitignore`) | `inconsistencias-armes.md`, INC-58 | item de fiação da 0C |

### 5.2 Fora do consolidado: defeitos do Armes achados pelos relatórios por repositório
O consolidado juntou só os cinco relatórios `armes-*.md` (`inconsistencias-armes.md:4`). Os relatórios por repositório também conferiram o Armes e acharam defeitos que nunca viraram INC; o §7 não os rastreia e nenhum item os corrige. Os que o plano já cobre por outro caminho ficaram de fora desta lista (cortes avulsos de decisões, `claudemem-captura.md` §8.0, somem no CONT-02; estados com texto cru, no CHEF-16; juiz LLM como porteiro e captura só em desktop, no VERI-11; Visão sem dono, no DESC-01).

| # | Inconsistência | Evidência | Conferido por mim? | Destino sugerido |
|---|---|---|---|---|
| 1 | Cartões ECC com exemplo "CORRETO" que viola o próprio "Evite": o 02 busca por id e decide com `if`, com predicado tautológico no DELETE; o 07 chama de "expand" um bloco que faz backfill sem lote e `SET NOT NULL`; o 08 põe como proibição absoluta a promessa sem `await`, que o ECC trata como falso positivo quando é `void` intencional; o 05 não exige ver o teste falhar | `bancadas/ecc/skills/02-authz-object-level-bola.md:24` × `:36-42` (`:41`); `07-safe-db-migrations.md:25` × `:33-36`; `08-code-review-anti-slop.md:13, 18`; ECC `agents/code-reviewer.md:99-101`; `ecc-arquitetura-catalogo.md` §3.5.3 | sim (02, 07, 08); 05 não | 0B (ver 3.1), antes do ECON-07 |
| 2 | `--sync-manifest` regrava o cartão em silêncio quando o texto sanitizado difere | `scripts/import-ecc.mjs:222-225` | sim | 0C: só comparar e falhar; gravar com `--write` |
| 3 | `--import` contra o layout atual do ECC sobrescreve cartões curados com arquivos errados, e o `--verify` seguinte passa porque compara com o hash recém-gravado | `ecc-arquitetura-catalogo.md` §3.5.4 item 1 (simulação do analista sobre `import-ecc.mjs:55-66, 351-363`) | não (não refiz a simulação) | 0C: desativar ou recusar destino com cartões; modo só leitura de diferença com o upstream |
| 4 | Três limites de linha (95 ao importar e sincronizar; 110 ao verificar e no sanitizador): cartão de 100 linhas passa na verificação e é cortado na sincronização seguinte | `import-ecc.mjs:222` (95); `:323` e `ecc-sanitizer.ts:236` segundo o relatório | em parte | 0C: um número só |
| 5 | Corte silencioso em vez de recusa, inclusive nas skills do usuário; o fim cortado é onde ficam "Evite" e o contraexemplo | `src/workbench/ecc-sanitizer.ts:257-258`; `src/tecnicas/registry.ts:83-84` | sim | 0C: recusar com erro (e 4.5) |
| 6 | A lista de bloqueio do ECC vale para qualquer técnica do usuário: um arquivo `architect.md` dele é recusado com um motivo do ECC | `src/tecnicas/registry.ts:70` (`isBlockedEccArtifact` dentro de `readInside`) | sim | 0C: lista só para a importação do ECC |
| 7 | Aviso de copyright do ECC trocado em `bancadas/ecc/LICENSE` e cartões sem âncora de origem (skill e commit) | `bancadas/ecc/LICENSE`; `ecc-arquitetura-catalogo.md` §3.5.4 itens 8 e 9 | sim (LICENSE) | LIC-01 (seção 6) |
| 8 | Cartão 09 (MADR) curado e não ligado a nenhuma bancada | `grep 09-madr bancadas/*/bancada.yaml`: nenhuma | sim | 0B: ligar a quem decide arquitetura ou tirar do manifesto |
| 9 | Números divergentes entre os guias de animação e as fontes (stagger, escala de pressão, fade com movimento reduzido, alvo de toque 44 × 24 px) e fonte da internet proibida, o que empurra para a pilha do sistema | `ecc-skills-frontend-qualidade.md` §8.0 itens 7 e 8 | não | pergunta ao dono (9.2) ou tokens fixados no plano da Front-end |

## 6. Licenças

### 6.1 O que os clones declaram
| Repositório | Arquivo de licença | Titular / aviso | Observação |
|---|---|---|---|
| superpowers | `LICENSE` (MIT, 21 linhas) | Jesse Vincent, 2025 | — |
| ECC | `LICENSE` (MIT, 21 linhas) | Affaan Mustafa, 2026 | — |
| claude-mem | `LICENSE` (Apache-2.0, 202 linhas) + `NOTICE` | Alex Newman, 2026 | O `NOTICE` existe e, pela Apache-2.0 §4(d), tem de acompanhar obra derivada. |
| graphify | `LICENSE` (Apache-2.0) + `LICENSE-MIT` + `NOTICE` | Safi Shamsi e contribuidores, 2026 | O `NOTICE` diz que o projeto foi relicenciado e que partes anteriores continuam sob MIT: porte de código antigo pode carregar as duas licenças. |
| andrej-karpathy-skills | **nenhum arquivo** | autor declarado só como `forrestchang` (`.claude-plugin/plugin.json:5-7`) | "MIT" aparece só como declaração em `README.md:169-171`, `.claude-plugin/plugin.json:8` e no cabeçalho de `skills/karpathy-guidelines/SKILL.md:4`, sem linha de copyright nem o texto de permissão que a própria MIT exige reproduzir. |

No Armes (conferido no `1405cec`): não há `LICENSE`, `NOTICE` nem `THIRD_PARTY*` na raiz e o `package.json` não tem campo `license`. Os cartões do ECC já vêm com `bancadas/ecc/LICENSE` (MIT), mas a linha de copyright de lá ("ECC contributors, 2025-2026" + Armes) **não reproduz** o aviso do `LICENSE` atual do ECC (Affaan Mustafa, 2026). Não conferido se o aviso era outro na data da importação.

### 6.2 Como o plano trata
- O plano não menciona MIT, Apache-2.0, `NOTICE` nem a falta de arquivo no karpathy. A única licença tratada é a do axe-core (MPL-2.0, D22 e R11).
- O princípio "ideias e formatos copiados, nunca executáveis" (L92) cobre a política de execução zero, não a de direitos autorais. Vários itens vão além da ideia e viram obra derivada:
  - **ECON-14**: "porte em TS da lógica de cascata do grader" (`skills/skill-comply/scripts/grader.py`, MIT): tradução de código é obra derivada; exige o aviso MIT junto do arquivo portado.
  - **CONT-17**: porte da lógica de `graphify/cache.py` (hash, `stat`, guarda "racily clean") para `src/mapa/hash.ts` e `incremental.ts`: obra derivada de código Apache-2.0 (e talvez de partes MIT anteriores ao relicenciamento). Exige cópia da licença, os avisos do `NOTICE` e marca de "arquivo alterado" (§4(a), (b), (d)). A cláusula de patente da Apache-2.0 também passa a valer.
  - **CONT-02**: "à moda do `ContextBudget`" (Apache-2.0): se o algoritmo for traduzido (ordem de descarte, busca binária do prefixo), mesma situação; se for só a ideia, nada a fazer.
  - **CONT-14 e CONT-15**: tipos de `plugin/modes/code.json` e o texto das descrições de busca em camadas (Apache-2.0): nomes de tipos dificilmente são protegidos; texto de descrição copiado é.
  - **VERI-08** (regex "adaptado do ECC"), **VERI-10**, **VERI-17** (listas de banimento do `brand-voice`) e **VERI-11** (listas de checagem de UI): fragmentos e listas MIT. Risco baixo, mas o aviso MIT custa uma linha.
  - **VERI-18**: "tarefas derivadas dos exemplos do karpathy" (`EXAMPLES.md`): conteúdo com MIT só declarada; usar como inspiração está ok, copiar exemplos não tem base de licença formal.
  - **DESC-10**: o plano já diz "parafraseado" para o `builder-check-prompt.md`; é o tratamento certo e deveria ser a regra geral.
- O Armes é distribuído como instalador (`.github/workflows/release.yml`). Avisos MIT e Apache precisam viajar com o binário, não só com o repositório. Não conferido o que o instalador empacota.
- Os relatórios da pasta já tinham levantado o tema e o plano não o levou: `ecc-arquitetura-catalogo.md` §3.5.4 item 8 (aviso do ECC trocado), `karpathy-skills.md` §10 (sem `LICENSE`; não copiar as citações de terceiros do README) e `ecc-commands-hooks-rules.md` §10.

### 6.3 Ajuste exato proposto
1. Novo item na Onda 0C, **LIC-01 "Proveniência e avisos de terceiros"** (P, zero de custo): `THIRD_PARTY_NOTICES.md` na raiz e no instalador, com uma seção por repositório (licença, titular, commit) e o texto integral de MIT e Apache-2.0, mais o conteúdo dos `NOTICE` do claude-mem e do graphify. Todo arquivo portado leva cabeçalho "Adaptado de `<repo>@<commit>:<arquivo>` (licença X); alterado pelo Armes". Teste de CI: todo arquivo com "Adaptado de" tem entrada correspondente no `THIRD_PARTY_NOTICES.md`.
2. Corrigir `bancadas/ecc/LICENSE` para reproduzir o aviso atual do ECC (ou registrar o commit de origem e o aviso daquela época).
3. Regra escrita no §2 (princípios): "ideia e formato: livre; texto ou código traduzido: obra derivada com aviso; karpathy: só ideia, nada literal (sem `LICENSE` no commit 2c60614)".
4. Para CONT-17 e CONT-02, decidir antes de escrever o código se é porte (com Apache-2.0 e `NOTICE`) ou implementação limpa a partir da descrição; registrar a decisão no item.
5. Pergunta ao dono (9.2): qual a licença do próprio Armes. Não é exigência das licenças de origem (MIT e Apache-2.0 aceitam obra fechada), mas define o que o `THIRD_PARTY_NOTICES` precisa dizer.
