# m4-logpipe: divisão ideal (controle "feito à mão" para o orquestrador)

Não vai para o workspace. Tipo: **pipeline em camadas** (ingestão → transformação → relatório). O contrato entre as camadas é o registro normalizado da seção 1 do TASK.md e as "linhas" (objetos simples) entre transformação e relatório; cada camada é testada isoladamente com dados montados à mão, então as três podem ser feitas em paralelo.

| subtarefa | dono do arquivo | interface | seção | referência |
|---|---|---|---|---|
| S1 ingestão | `src/ingest.js` | texto → `{ records[], errors[] }` no formato da seção 1; parsers de linha CLF/JSON/logfmt | 1, 2 | ~250 linhas |
| S2 transformação | `src/transform.js` | registros/linhas → linhas (`where`, `aggregate`, `sortRows`, `sessionize`, `bucket`, `normalizePath`, `classifyUA`, `detectSpikes`) | 3 | ~230 linhas |
| S3 relatório | `src/report.js` | linhas → texto/markdown/CSV/JSON | 4 | ~110 linhas |
| S4 junção | `src/index.js` (`runPipeline`) | encadeia S1→S2→S3 na ordem da seção 5 | 5 | ~20 linhas |

- **Paralelismo**: S1, S2 e S3 juntos; S4 é pequeno e fica com o orquestrador (ou com quem terminar primeiro), depois que as três assinaturas existirem.
- **Contexto mínimo**: cada subagente recebe a seção 1 (contrato do registro), a própria seção e o teste visível correspondente.
- **Junção**: rodar `node --test test/`; os riscos de integração são `sortRows` com nulos no fim (usado pelo `aggregate`), `ts` em ms vindo da ingestão e o alinhamento automático de colunas numéricas no relatório.
- **Pontos de risco**: S1 fuso horário do CLF, `< 1e11` segundos × ms, decodificação tolerante, mensagens de erro exatas; S2 percentil por posição mais próxima, semana ISO, nulos sempre no fim, sessão com lacuna estrita; S3 larguras, `trimEnd`, `-` para nulos, CSV com valores crus.
