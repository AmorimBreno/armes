# T4: funil de verificação contra os testes ocultos

**Conclusão: a meta não foi atingida.** Nenhum funil medido ficou com falsos aceites abaixo de 3% sem rejeitar boa parte das soluções corretas. O verificador é barato (≈1% do custo dos executores), mas o que ele mede ainda não é bom o bastante para a cascata superar a de verificador perfeito.

## Como foi medido
- Base: as 96 execuções reais do PR #6 (`bench/hard/data/solutions`), com resultado nos testes ocultos como verdade: 88 corretas e **8 incorretas**.
- Verificadores avaliados sobre essas soluções guardadas (os executores não rodaram de novo):
  1. testes visíveis (já eram o verificador do PR #6);
  2. **testes escritos pelo agente** (Claude Haiku 4.5, via OpenRouter) a partir só da especificação e do esqueleto; testes que a solução de referência reprova são descartados (`valid na referência`);
  3. **juiz de outra família** (DeepSeek v4.1 flash, sem raciocínio) com a especificação e o código;
  4. heurística de trapaça (`src/core/loop/cheat.ts`).
- Reproduzir: `npx tsx bench/hard/funnel-eval.ts` (e `JUDGE_V=2` para o juiz v2), depois `npx tsx bench/hard/funnel-cascade.ts v1|v2`. Dados em `data/funnel/`.
- Custo do verificador: US$ 0,24 (v1) a US$ 0,30 (v2) para as 96 soluções, contra US$ 26,62 dos executores (**0,9% a 1,1%**, abaixo da meta de 30%).

## Falsos aceites e falsos rejeites (n = 8 incorretas, 88 corretas)

| funil | falsos aceites | falsos rejeites |
|---|---|---|
| só visíveis | 8/8 (8,3% do total) | 0/88 |
| visíveis + testes gerados | 8/8 | 3/88 (3%) |
| visíveis + trapaça | 4/8 (4,2% do total) | 14/88 (16%) |
| visíveis + juiz v1 | 0/8 | **88/88 (100%)** |
| visíveis + juiz v2 (pós-hoc) | 4/8 | 42/88 (48%) |
| visíveis + gerados + juiz v2 + trapaça | 2/8 (2,1% do total) | 51/88 (58%) |

- **Testes gerados pelo agente não pegaram nenhum dos 8 defeitos.** Os defeitos estão nos detalhes que a especificação só determina de forma sutil (semântica do SQLite, semver); um teste escrito a partir do texto tende a cobrir o que o texto destaca.
- **Juiz v1 reprovou tudo**, inclusive todas as soluções do Opus. A versão de "aprovar só se não achar defeito" faz um modelo sem raciocínio sempre achar algo.
- **Juiz v2 foi escrito depois de ver o resultado da v1** (pós-hoc): só reprova com contraexemplo concreto. Melhorou, mas ainda reprova 48% das boas (Sonnet 23 de 32, Opus 11 de 32, Haiku 12 de 32) e deixa passar metade das ruins.
- **Heurística de trapaça** pega 4 das 8, mas bloqueia 16% das corretas: o alvo é código moldado aos testes, e boas soluções também repetem literais.

## Cascata Haiku → Sonnet → Opus com cada funil (simulada sobre as execuções reais)

| verificador | sucesso | US$/tarefa | economia vs Opus direto (US$ 0,589) | níveis usados |
|---|---|---|---|---|
| só visíveis | 89,4% | 0,037 | 94% | 1,00 |
| visíveis + trapaça | 92,2% | 0,181 | 69% | 1,21 |
| visíveis + gerados + juiz v2 | 91,0% | 0,231 | 61% | 1,71 |
| visíveis + gerados + juiz v2 + trapaça | 94,4% | 0,308 | 48% | 1,76 |
| visíveis + gerados + juiz v1 | 100% | 0,768 | **−30%** (pior que Opus) | 3,00 |
| oráculo (testes ocultos) | 100% | 0,142 | 76% | 1,14 |

O funil melhora o acerto da cascata de 89% para 92% a 94%, mas com custo de 2 a 5 vezes maior que o do "só visíveis", e fica longe do oráculo (100% por US$ 0,142). O último nível aceita o que vier, por isso nenhum funil passa de 100%.

## Ameaças à validade
- **Só 8 soluções incorretas**: os intervalos de confiança são enormes (4/8 de falsos aceites tem IC 95% de ~22% a 78%). Nada aqui prova que um funil é melhor que outro por pouco.
- Juiz v2 e a escolha do DeepSeek sem raciocínio são pós-hoc; um juiz com raciocínio foi tentado e não devolveu JSON dentro de 12 mil tokens (custo e tempo inviáveis), então não foi medido.
- Juiz e gerador de testes viram só texto de especificação; nenhum teve execução do código além dos testes gerados.
- As soluções vêm de agentes Claude (CLI do PR #6), não do Armes em si.
- **Não implementado**: fuzz diferencial com oráculo local (a ideia do handoff, por exemplo `node:sqlite` na tarefa de SQL). Os testes ocultos do PR #6 já fazem isso, então um fuzz gerado seria a versão que o Armes realmente teria e é o próximo passo mais promissor, já que os defeitos estão onde a especificação é sutil.

## O que entrou no código
- `src/core/loop/judge.ts`: juiz v1 e v2, parse tolerante, resposta ilegível reprova.
- `src/core/loop/verifier.ts`: interface `Verifier` com nível de custo (`free`, `cheap`, `medium`, `expensive`), `runVerifiers` (do mais barato ao mais caro, para no primeiro que reprova) e adaptador do funil existente.
- Testes: `test/verifier.test.ts`.
