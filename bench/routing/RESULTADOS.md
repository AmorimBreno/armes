# Medição do roteador do Commander — resultados

Gerado em 2026-12-03 por `npx tsx bench/routing/evaluate.ts` (dados em `data/results.json`, `data/runs.jsonl`) e `node bench/routing/charts.mjs` (gráficos em `charts/`).
Preços: tabela oficial https://platform.claude.com/docs/en/about-claude/pricing, lida em 2026-12-03 (`data/pricing.json`). Haiku 5.5 US$0,10/0,50 por Mtok (entrada/saída), Sonnet 5.5 US$2/10, Opus 5.5 US$4/20.

## Resumo honesto

- **84 tarefas** (14 classes), 82 com rótulo. Rótulo = menor modelo que passa o verificador (Haiku→light, Sonnet→medium, Opus→heavy). **Distribuição: 73 light, 8 medium, 1 heavy.** hx-a08 e hx-c05 nenhum modelo resolveu (suspeita de defeito do verificador; fora da acurácia).
- Os rótulos são dominados por *light*: Haiku 5.5 resolveu 73/82 (89%). Por isso **o benchmark mede pouco a capacidade de separar medium de heavy** (1 exemplo heavy, 8 medium). Intervalos de confiança são largos.
- **Medido:** todos os classificadores superestimam muito (por desenho, "na dúvida, o nível mais alto"): acurácia 6–13%, subestimação ≤1%, superestimação 85–94%. O LLM classifier manda 51 das 73 tarefas light para heavy.
- **Resultado central (medido + estimado):** neste conjunto, *sempre-light com cascata* (começa no Haiku e escala se o verificador falhar) resolve 100% (82/82) por US$0,042/tarefa, contra US$0,25 do roteado e US$0,36 de sempre-heavy. O roteador, como configurado, **custou mais do que ajudou**; a cascata é o componente que gera valor.
- O custo do próprio roteador é desprezível: ~US$0,00006 por classificação (estimado a partir de tokens × preço Haiku, API direta).

## Classificadores (n=82, IC 95% Wilson)

| Classificador | Acurácia | Subestima | Superestima |
|---|---|---|---|
| regras | 13% [8–22] (11/82) | 1% (1/82) | 85% [76–91] |
| similaridade TF-IDF kNN (LOO) | 10% [5–18] | 1% | 89% [80–94] |
| LLM Haiku (saída estruturada) | 6% [3–13] (5/82) | 0% | 94% [87–97] |
| completo regras+sim+LLM | 10% [5–18] | 1% | 89% |
| completo sem viés conservador | 12% [7–21] | 1% | 87% |
| baseline sempre-light | 89% [80–94] | 11% | 0% |
| baseline sempre-medium | 10% | 1% | 89% |

Regras decidem 52/82; quando decidem, acertam 21% [12–34]. Nos 8 medium as regras acertaram 8/8 (só nos exemplos que as inspiraram, risco de sobreajuste). Embeddings neurais não foram possíveis (rede bloqueada); usamos TF-IDF, que não ajudou: tarefas parecidas em texto têm níveis diferentes.

## Pipeline (medido onde `measuredCellFraction`=1; senão estimado)

| Estratégia | Resolvidas | Custo total US$ | US$/tarefa | Tentativas | Fração medida |
|---|---|---|---|---|---|
| sempre-light | 73/82 (89%) | 0,96 | 0,012 | 1,00 | 100% |
| light + cascata | 82/82 | 3,43 | 0,042 | 1,12 | 100% |
| roteado | 81/82 | 20,06 | 0,245 | 1,00 | 18% |
| roteado + cascata | 82/82 | 20,81 | 0,254 | 1,01 | 19% |
| sempre-medium | 81/82 | 14,34 | 0,175 | 1,00 | 20% |
| sempre-heavy | 81/82 | 29,16 | 0,356 | 1,00 | 10% |
| oráculo | 82/82 | 3,00 | 0,037 | 1,00 | 100% |

Células (tarefa, nível) não executadas são **estimadas**: passa se nível ≥ rótulo; custo = mediana das células medidas do mesmo modelo e tipo. Custos incluem o prefixo fixo (~44k tokens) do subagente; a coluna `totalNetCostUsd` em `results.json` exclui o prefixo da 1ª chamada (ex.: sempre-light US$0,74). Quanto à cascata: 1 falha de primeira tentativa, 1 resgatada.

Teste de monotonicidade (Sonnet em 5 tarefas difíceis que o Haiku passou: hx-a04, hx-b01, hx-b03, hx-a05, hx-c07): 5/5 passaram. Única não monotônica conhecida: bug-08 (Sonnet passa, Opus e Haiku falham).

## Ameaças à validade

1. Tarefas escritas por Claude, pequenas e autocontidas (JS/Python); fáceis para o Haiku. Não representam bases reais grandes.
2. Rótulos fracos (8 tarefas julgadas por Opus cego, aprovado ≥75% dos critérios; só Haiku foi julgado), todas light.
3. Verificadores corrigidos depois de ver falhas (hx-b04: exigia idempotência de `unregister` e `get` com None que o enunciado não pedia; design-04, test-01). Com isso, hx-b04 passou nos três modelos. hx-a08 e hx-c05 seguem sem solução.
4. Subagentes herdam contexto do pai e têm todas as ferramentas (um deles postou por engano no chat do projeto; outros chamaram `read_documentation`); custo inclui sobrecarga do harness.
5. Tokens/custo do classificador LLM em `classifier-llm.json` são **estimados** (caracteres/4), não medidos.
6. Poucos exemplos medium/heavy (8/1): IC por nível muito largos; heavy não é avaliável.
7. Regras congeladas antes dos rótulos (commit 48227a0), mas escritas por quem já conhecia o estilo das tarefas.
8. Uma execução por célula; variância entre execuções não medida.
9. Duração por execução descartada (timestamps do subagente não confiáveis).

## Melhorias sugeridas

- Padrão **light-first + cascata** com roteador só para elevar o ponto de partida quando a evidência é forte (regras de alta precisão), em vez de padrão medium/heavy.
- Calibrar o classificador LLM com exemplos (few-shot) e remover o desempate "nível mais alto"; reavaliar.
- Conjunto mais difícil (repositórios reais, tarefas longas) para ter medium/heavy suficientes; múltiplas repetições por célula.
- Medir o custo do classificador em API direta; embeddings neurais quando houver rede.

Arquivos: `tasks/`, `data/{runs.jsonl,results.json,classifier-llm.json,judge-haiku.json,pricing.json}`, `charts/*.svg`, `AUTHORING.md`; código em `src/commander/`.
