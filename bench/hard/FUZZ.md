# T8: verificador v2 por fuzzer gerado (2026-12-04)

**O que é.** Para cada tarefa, um modelo escreve UMA vez um fuzzer (`fuzz/<gerador>/<tarefa>.mjs`) a partir só da especificação, do esqueleto e dos testes visíveis (sem referência e sem testes ocultos). Se a especificação cita um oráculo local (`node:sqlite`, `RegExp`, `node:zlib`) o teste é diferencial; senão, propriedades e modelo ingênuo. O fuzzer roda sobre cada candidato; falha = contraexemplo mínimo, que vai como `feedback` para o próximo nível da cascata (`runCascade`).
**Reproduzir:** `node bench/hard/fuzz-gen.mjs --model sonnet|haiku` (gera, custa API), `node bench/hard/fuzz-eval.mjs --gen sonnet|haiku` (roda nas 96 soluções, sem custo), `FUZZ_GEN=sonnet npx tsx bench/hard/analyze-cascade.ts` (cascata com a mesma `runCascade`; `FUZZ_NOGEN=1` tira o custo único de geração).

## Qualidade do veredito (n = 8 incorretas, 88 corretas; rótulo = testes ocultos do PR #6)

| gerador | falsos aceites | falsos rejeites | referência passa no fuzzer | custo de geração (9 tarefas) |
|---|---|---|---|---|
| **Sonnet 5.5** | **2/96 = 2,1%** (h6 sonnet-0 e -1: os dois não rodam nos testes ocultos) | **8/88 = 9,1%** | 9/9 | US$ 2,26 (US$ 0,25/tarefa) |
| Haiku 5.5 | 6/96 = 6,3% | 10/88 = 11,4% | 8/9 (h2) | US$ 0,97 (US$ 0,12/tarefa) |
| (anterior, T4 melhor funil) | 2,1% | 58% | — | US$ 0,3 |

Meta do HANDOFF: falsos aceites < 3% e falsos rejeites < 25%. **Atingida com o gerador Sonnet.**

Os 8 falsos rejeites do Sonnet estão todos no mini SQL (h9): o fuzzer acha divergências reais do SQLite que os testes ocultos não cobrem (`SELECT nope FROM t1` em tabela vazia deve lançar erro; `x BETWEEN -1 = 0 AND ...`; contagem de linhas num `LEFT JOIN`). O rótulo "correta" vem de testes ocultos que são só uma amostra, então esses "falsos rejeites" são provavelmente bugs reais. Não dá para afirmar isso sem um segundo oráculo; ficam contados como falsos rejeites por honestidade.

## Cascata Haiku→Sonnet→Opus (simulada sobre as 96 execuções reais, mesma `runCascade` do app)

| verificador | sucesso | US$/tarefa (com geração) | US$/tarefa (só executores) | níveis usados | falsos aceites |
|---|---|---|---|---|---|
| só visíveis | 89% | 0,037 | 0,037 | 1,00 | 11% |
| visível + juiz/gerados/trapaça (T4) | 94% | 0,308 | — | 1,76 | — |
| **visível + fuzz Sonnet** | **99%** | 0,685 | 0,434 | 1,24 | 1% |
| visível + fuzz Haiku | 91% | 0,148 | 0,040 | 1,02 | 9% |
| oráculo (testes ocultos) | 100% | 0,142 | 0,142 | 1,14 | 0% |
| Opus direto | 100% | 0,589 | 0,589 | 1,00 | 0% |

## Conclusão honesta
- **Qualidade do verificador: meta atingida** (fuzz Sonnet). Custo: **meta NÃO atingida**. Gerar o fuzzer para uma tarefa nova custa US$ 0,25, 7× o executor Haiku (US$ 0,037); somado às escaladas que o fuzzer provoca (h9 vai a Opus), a cascata sai a US$ 0,69, mais cara que Opus direto (0,59) com a mesma taxa de sucesso.
- O fuzzer Haiku é barato (0,12/tarefa) mas deixa passar 6%: quase não melhora sobre "só visíveis" (91% contra 89%).
- Onde vale: tarefas em que um oráculo local existe (SQL, regex, compressão, parsers) e o fuzzer é reutilizado (regressão do projeto: o custo de geração se paga em ≥ 3 usos), ou executor caro (a partir de ~US$ 0,5 por tentativa). Não vale como porteiro universal de toda tarefa pequena.
- **Recomendação de política (Commander)**: nível leve sem fuzz por padrão; gerar fuzz (Sonnet) só quando (a) o Haiku já falhou uma vez no teste visível, ou (b) a tarefa cita oráculo local, ou (c) há fuzz reaproveitável no projeto. Isso é hipótese: ainda não medida como política.

## Ameaças à validade
- n = 8 incorretas (IC enorme); os rótulos dependem de testes ocultos que não cobrem tudo (ver h9).
- Regra "falha só por tempo = aviso" decidida **pós-hoc** depois de ver que a referência também trava num caso do h2; e o fuzzer do h2 foi **regenerado uma vez** com a dica sobre travamento do oráculo (pós-hoc; o custo da 1ª geração entra no total).
- A validação "a referência passa no fuzzer" usa a solução de referência, que não existe numa tarefa real; em uso real, o equivalente é o fuzzer ter passado em ≥ 1 candidato de nível superior ou no próprio oráculo.
- Soluções vêm de agentes Claude via CLI do PR #6, não do Armes; o gerador (Sonnet/Haiku) é da mesma família dos executores.
- Cascata simulada por enumeração das execuções gravadas (tentativas independentes), não executada de ponta a ponta.
