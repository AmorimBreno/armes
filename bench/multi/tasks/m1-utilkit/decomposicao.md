# m1-utilkit: divisão ideal (controle "feito à mão" para o orquestrador)

Não vai para o workspace do agente. Serve para o braço `multi` com divisão manual e para o juiz avaliar a divisão automática.

Tipo: **módulos independentes atrás de uma fachada**. Zero dependência entre subtarefas; a junção é trivial (cada arquivo tem um único dono e `src/index.js` já está pronto).

| subtarefa | dono do arquivo | interface (fixada no TASK.md) | seção do TASK.md | tamanho da referência |
|---|---|---|---|---|
| S1 CSV | `src/csv.js` | `parseCSV(text, options)`, `stringifyCSV(rows, options)`, `class CsvError { line, column }` | 1 | ~135 linhas |
| S2 datas e durações | `src/datetime.js` | `formatDate`, `parseDuration`, `formatDuration`, `relativeTime` | 2 | ~170 linhas |
| S3 cron | `src/cron.js` | `parseCron`, `matches`, `nextRun`, `nextRuns` | 3 | ~145 linhas |
| S4 JSON Schema | `src/schema.js` | `validate(schema, data) → { valid, errors[{path, keyword, message}] }` | 4 | ~140 linhas |
| S5 templates | `src/template.js` | `render(template, view, partials)`, `class TemplateError` | 5 | ~150 linhas |

- **Paralelismo**: as 5 subtarefas rodam ao mesmo tempo, sem ordem.
- **Contexto mínimo por subagente**: a seção correspondente do TASK.md + o cabeçalho (ESM, sem dependências) + o teste visível do seu módulo. Nenhum subagente precisa ler o código dos outros.
- **Junção**: nada a fazer além de rodar `node --test test/` com tudo junto; não há conflito de arquivo possível se cada um só escreve o seu.
- **Pontos de risco por subtarefa** (o que os testes ocultos mais cobram): S1 posições de erro (linha/coluna) e `header` com nomes repetidos/`_extra`; S2 semana ISO, `largest` com transporte, limites do `relativeTime`; S3 regra OU de dia do mês/semana com `*` inicial, 29/2 a cada 4 anos e o limite de 8 anos; S4 erros de `anyOf/oneOf/not` sem repassar internos, `additionalProperties` no caminho da propriedade, `$ref` recursivo; S5 linhas isoladas, indentação de parcial, troca de delimitadores.
- **Revisor sugerido** (opcional): um único revisor por módulo comparando com a seção do TASK.md; não há integração para revisar.
