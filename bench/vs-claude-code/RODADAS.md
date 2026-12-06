# Comparação Armes × Claude Code: relatório de rodadas (fase B)

Tudo **real** (agentes Claude via CLI `claude -p`, custo informado pela CLI, equivalente em API). Nada simulado. Pi não rodou (precisa de OPENROUTER_API_KEY no PC: **pendente**). Modo `multi` do Armes ainda não existe (fase A): só `single` foi medido. Dados brutos: `bench/vs-claude-code/data/runs.jsonl`. Tabelas geradas por `node bench/vs-claude-code/analyze.mjs`.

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
